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

function graphDate(value: unknown): string | null {
  const raw = String(value || "").trim();
  if (!raw) return null;
  let normalized = raw;
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(normalized)) {
    normalized = normalized.replace(/\.(\d{3})\d+$/, ".$1") + "Z";
  }
  const timestamp = new Date(normalized);
  return Number.isNaN(timestamp.getTime()) ? null : timestamp.toISOString();
}

async function graphGet(url: string, accessToken: string) {
  const response = await fetch(url, {
    headers: {
      Authorization: "Bearer " + accessToken,
      Accept: "application/json",
      Prefer: 'outlook.timezone="UTC"',
    },
    signal: AbortSignal.timeout(20_000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = String(body?.error?.code || "");
    const message = String(body?.error?.message || "");
    const suffix = response.status === 403
      ? "Microsoft heeft geen toegang tot de agenda gegeven. Controleer of Calendars.Read is aangevraagd en door de gebruiker of beheerder is toegestaan."
      : response.status === 401
        ? "De Microsoft-autorisatie is verlopen. Log opnieuw in met je schoolaccount."
        : "Microsoft Graph kon de agenda niet ophalen.";
    throw new Error(suffix + (code ? " (" + code + ")" : "") + (message ? ": " + message.slice(0, 240) : ""));
  }
  return body;
}

async function getAllPages(url: string, accessToken: string, limit = 5) {
  const all: any[] = [];
  let next: string | null = url;
  let page = 0;
  while (next && page < limit) {
    const result = await graphGet(next, accessToken);
    if (Array.isArray(result.value)) all.push(...result.value);
    next = typeof result["@odata.nextLink"] === "string" ? result["@odata.nextLink"] : null;
    page += 1;
  }
  return all;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  if (req.method !== "POST") return json({ error: "Gebruik POST." }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "");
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

    const identities = Array.isArray(user.identities) ? user.identities : [];
    const hasAzureIdentity = identities.some((identity: any) => identity.provider === "azure")
      || user.app_metadata?.provider === "azure";
    if (!hasAzureIdentity) {
      return json({ error: "Dit Grutto-account heeft geen Microsoft-schoolidentiteit. Log opnieuw in via Microsoft." }, 403);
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
        error: "Microsoft-schoollogin voor deze school is nog niet door Grutto geactiveerd. De schooldirectory is wel beschikbaar.",
        code: "school_login_not_configured",
      }, 409);
    }

    const claims = decodeJwtPayload(accessToken);
    const tenantId = typeof claims.tid === "string" ? claims.tid : null;
    if (method.tenant_id && tenantId && method.tenant_id.toLowerCase() !== tenantId.toLowerCase()) {
      return json({ error: "Het Microsoft-account hoort bij een andere schoolomgeving dan de geselecteerde instelling." }, 403);
    }

    // The Graph /me request validates the token with Microsoft before any
    // account association is stored. The OAuth token is never persisted.
    const me = await graphGet("https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName", accessToken);
    if (!me?.id) return json({ error: "Microsoft heeft geen geldige accountidentiteit teruggegeven." }, 502);
    const externalEmail = String(me.mail || me.userPrincipalName || user.email || "").trim();
    const displayName = String(me.displayName || user.user_metadata?.full_name || "").trim();

    const schoolVerified = Boolean(method.tenant_id && tenantId && method.tenant_id.toLowerCase() === tenantId.toLowerCase());
    const linkedAt = new Date().toISOString();
    const { error: linkError } = await admin.from("school_account_links").upsert({
      user_id: user.id,
      school_id: school.id,
      provider: "azure",
      provider_subject: String(me.id),
      external_email: externalEmail || null,
      display_name: displayName || null,
      tenant_id: tenantId,
      school_verified: schoolVerified,
      linked_at: linkedAt,
    }, { onConflict: "user_id,provider" });
    if (linkError) {
      if (linkError.code === "23505") {
        return json({ error: "Dit Microsoft-schoolaccount is al aan een ander Grutto-account gekoppeld. Log in met dat account om verder te gaan." }, 409);
      }
      throw linkError;
    }

    const { error: educationError } = await admin.from("profile_education").upsert({
      user_id: user.id,
      school_name: school.institution_name,
      education_profile: school.sector,
      synced_at: linkedAt,
    }, { onConflict: "user_id" });
    if (educationError) console.warn("Schoolnaam kon niet aan het profiel worden toegevoegd:", educationError.message);

    const start = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000);
    const calendarUrl = new URL("https://graph.microsoft.com/v1.0/me/calendars");
    calendarUrl.searchParams.set("$top", "100");
    calendarUrl.searchParams.set("$select", "id,name,owner,isDefaultCalendar");
    const calendars = await getAllPages(calendarUrl.toString(), accessToken, 3);

    const allEvents: any[] = [];
    let calendarErrors = 0;
    for (const calendar of calendars) {
      if (!calendar?.id) continue;
      const eventsUrl = new URL("https://graph.microsoft.com/v1.0/me/calendars/" + encodeURIComponent(calendar.id) + "/calendarView");
      eventsUrl.searchParams.set("startDateTime", start.toISOString());
      eventsUrl.searchParams.set("endDateTime", end.toISOString());
      eventsUrl.searchParams.set("$top", "100");
      eventsUrl.searchParams.set("$select", "id,subject,start,end,isAllDay,bodyPreview,location,isCancelled");
      try {
        const events = await getAllPages(eventsUrl.toString(), accessToken, 5);
        for (const event of events) {
          if (!event?.id || event.isCancelled) continue;
          const startsAt = graphDate(event.start?.dateTime);
          const endsAt = graphDate(event.end?.dateTime);
          if (!startsAt || !endsAt) continue;
          allEvents.push({
            user_id: user.id,
            title: String(event.subject || "(Geen titel)").slice(0, 500),
            description: String(event.bodyPreview || "").slice(0, 4000) || null,
            start_time: startsAt,
            end_time: endsAt,
            all_day: event.isAllDay === true,
            location: String(event.location?.displayName || "").slice(0, 500) || null,
            color: "#2563eb",
            event_type: "anders",
            external_provider: "outlook",
            external_event_id: String(calendar.id) + ":" + String(event.id),
            external_calendar_name: String(calendar.name || "Outlook").slice(0, 200),
            updated_at: new Date().toISOString(),
          });
        }
      } catch (error) {
        calendarErrors += 1;
        console.warn("Outlook-calendar fetch failed:", error instanceof Error ? error.message : "unknown");
      }
    }

    let importedCount = 0;
    for (let index = 0; index < allEvents.length; index += 100) {
      const { data, error } = await admin.from("calendar_events")
        .upsert(allEvents.slice(index, index + 100), {
          onConflict: "user_id,external_provider,external_event_id",
        })
        .select("id");
      if (error) throw new Error("Outlook-afspraken konden niet in Grutto worden opgeslagen: " + error.message);
      importedCount += data?.length || 0;
    }

    await admin.from("school_account_links").update({ last_calendar_sync_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("provider", "azure");

    return json({
      success: true,
      linked: true,
      school: school.institution_name,
      email: externalEmail || null,
      school_verified: schoolVerified,
      imported_events: importedCount,
      calendars: calendars.length,
      calendar_errors: calendarErrors,
      range: { from: start.toISOString(), to: end.toISOString() },
      token_stored: false,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Microsoft-schoolaccount koppelen is mislukt.";
    console.error("Microsoft school calendar import failed:", message);
    return json({ error: message }, 502);
  }
});
