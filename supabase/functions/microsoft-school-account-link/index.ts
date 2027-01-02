import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

function decodeJwtPayload(token: string): Record<string, unknown> {
  try {
    const part = token.split(".")[1];
    if (!part) return {};
    const encoded = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=");
    return JSON.parse(atob(padded));
  } catch {
    return {};
  }
}

async function graphGetMe(accessToken: string) {
  const response = await fetch("https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName", {
    headers: { Authorization: "Bearer " + accessToken, Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = String(body?.error?.message || "");
    throw new Error((response.status === 403
      ? "Microsoft heeft geen toegang tot je basisprofiel gegeven. Controleer de User.Read-toestemming."
      : response.status === 401
        ? "De Microsoft-autorisatie is verlopen. Koppel je schoolaccount opnieuw."
        : "Microsoft kon het accountprofiel niet ophalen.") + (message ? ": " + message.slice(0, 240) : ""));
  }
  return body;
}

function tokenMatchesUser(user: any, claims: Record<string, unknown>, graphUser: any) {
  const identity = (Array.isArray(user.identities) ? user.identities : [])
    .find((entry: any) => entry.provider === "azure");
  if (!identity && user.app_metadata?.provider !== "azure") return false;

  const data = identity?.identity_data || {};
  const identityIds = [identity?.id, data.sub, data.oid, data.provider_id, data.user_id]
    .filter((value) => typeof value === "string" && value.length > 0);
  const tokenIds = [claims.oid, claims.sub]
    .filter((value) => typeof value === "string" && value.length > 0);
  if (identityIds.some((id) => tokenIds.includes(id) || id === graphUser.id)) return true;

  const signedInEmails = [user.email, data.email, data.preferred_username, data.upn]
    .filter((value) => typeof value === "string" && value.includes("@"))
    .map((value) => String(value).trim().toLowerCase());
  const graphEmails = [graphUser.mail, graphUser.userPrincipalName]
    .filter((value) => typeof value === "string" && value.includes("@"))
    .map((value) => String(value).trim().toLowerCase());
  return signedInEmails.some((email) => graphEmails.includes(email));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (req.method !== "POST") return json({ error: "Gebruik POST." }, 405);

  try {
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!jwt) return json({ error: "Je Grutto-sessie ontbreekt. Log opnieuw in." }, 401);
    const { data: authData, error: authError } = await admin.auth.getUser(jwt);
    const user = authData.user;
    if (authError || !user) return json({ error: "Je Grutto-sessie is ongeldig. Log opnieuw in." }, 401);

    const body = await req.json();
    const schoolId = String(body.school_id || "");
    const accessToken = String(body.access_token || "");
    if (!schoolId || !accessToken || accessToken.length > 12_000) {
      return json({ error: "School of Microsoft-toegangstoken ontbreekt." }, 400);
    }

    const claims = decodeJwtPayload(accessToken);
    const me = await graphGetMe(accessToken);
    if (!me?.id) return json({ error: "Microsoft heeft geen geldige accountidentiteit teruggegeven." }, 502);
    if (!tokenMatchesUser(user, claims, me)) {
      return json({ error: "Dit Microsoft-account hoort niet bij het Grutto-account waarop je bent ingelogd." }, 403);
    }

    const [{ data: school, error: schoolError }, { data: method, error: methodError }] = await Promise.all([
      admin.from("school_directory")
        .select("id,sector,institution_code,institution_name,city")
        .eq("id", schoolId)
        .maybeSingle(),
      admin.from("school_auth_methods")
        .select("provider,status,tenant_id")
        .eq("school_id", schoolId)
        .eq("provider", "azure")
        .maybeSingle(),
    ]);
    if (schoolError || !school) return json({ error: "De geselecteerde school is niet gevonden." }, 404);
    if (methodError || !method || method.status !== "active") {
      return json({
        error: "De Microsoft-schoolidentiteit voor deze instelling is nog niet door Grutto geactiveerd.",
        code: "school_identity_not_configured",
      }, 409);
    }

    const tokenTenantId = typeof claims.tid === "string" ? claims.tid : null;
    if (method.tenant_id && tokenTenantId && method.tenant_id.toLowerCase() !== tokenTenantId.toLowerCase()) {
      return json({ error: "Het Microsoft-account hoort bij een andere schoolomgeving dan de geselecteerde instelling." }, 403);
    }
    const schoolVerified = Boolean(method.tenant_id && tokenTenantId && method.tenant_id.toLowerCase() === tokenTenantId.toLowerCase());
    const linkedAt = new Date().toISOString();
    const externalEmail = String(me.mail || me.userPrincipalName || user.email || "").trim();
    const displayName = String(me.displayName || user.user_metadata?.full_name || "").trim();

    const { error: linkError } = await admin.from("school_account_links").upsert({
      user_id: user.id,
      school_id: school.id,
      provider: "azure",
      provider_subject: String(me.id),
      external_email: externalEmail || null,
      display_name: displayName || null,
      tenant_id: tokenTenantId,
      school_verified: schoolVerified,
      linked_at: linkedAt,
    }, { onConflict: "user_id,provider" });
    if (linkError) {
      if (linkError.code === "23505") {
        return json({ error: "Dit Microsoft-schoolaccount is al aan een ander Grutto-account gekoppeld." }, 409);
      }
      throw linkError;
    }

    const { error: educationError } = await admin.from("profile_education").upsert({
      user_id: user.id,
      school_name: school.institution_name,
      synced_at: linkedAt,
    }, { onConflict: "user_id" });
    if (educationError) console.warn("Schoolnaam kon niet aan het profiel worden toegevoegd:", educationError.message);

    return json({
      success: true,
      linked: true,
      school: school.institution_name,
      email: externalEmail || null,
      school_verified: schoolVerified,
      token_stored: false,
      calendar_access_requested: false,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Schoolaccount koppelen is mislukt.";
    console.error("Microsoft school account link failed:", message);
    return json({ error: message }, 502);
  }
});
