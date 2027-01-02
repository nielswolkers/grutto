import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const SOURCES = [
  {
    sector: "VO",
    resourceId: "0ef14f5e-89bf-4e92-b28e-8d323b7b8dbc",
    sourceUpdatedAt: "2026-12-03",
  },
  {
    sector: "MBO",
    resourceId: "1a946297-a7ca-48d5-9ae8-19ad73bf8176",
    sourceUpdatedAt: "2026-12-03",
  },
] as const;

function asText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text && text !== "-" ? text : null;
}

async function fetchAllRows(resourceId: string): Promise<Record<string, unknown>[]> {
  const allRows: Record<string, unknown>[] = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 10_000; offset += pageSize) {
    const url = new URL("https://onderwijsdata.duo.nl/api/3/action/datastore_search");
    url.searchParams.set("resource_id", resourceId);
    url.searchParams.set("limit", String(pageSize));
    url.searchParams.set("offset", String(offset));
    const response = await fetch(url.toString(), {
      headers: { Accept: "application/json", "User-Agent": "GruttoSchoolDirectory/1.0" },
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) throw new Error("DUO schoolgegevens tijdelijk niet beschikbaar (HTTP " + response.status + ").");
    const payload = await response.json();
    if (payload?.success !== true || !Array.isArray(payload?.result?.records)) {
      throw new Error("DUO gaf een ongeldige schooldirectory-response terug.");
    }
    const rows = payload.result.records as Record<string, unknown>[];
    allRows.push(...rows);
    if (rows.length < pageSize || allRows.length >= Number(payload.result.total || 0)) break;
  }
  return allRows;
}

function mapRecord(row: Record<string, unknown>, source: typeof SOURCES[number]) {
  const institutionCode = asText(row["INSTELLINGSCODE"]);
  const institutionName = asText(row["INSTELLINGSNAAM"]);
  if (!institutionCode || !institutionName) return null;

  const website = asText(row["INTERNETADRES"]);
  const structure = source.sector === "VO"
    ? asText(row["ONDERWIJSSTRUCTUUR"])
    : asText(row["MBO INSTELLINGSSOORT - NAAM"] || row["MBO INSTELLINGSSOORT-NAAM"]);

  return {
    sector: source.sector,
    institution_code: institutionCode.toUpperCase(),
    institution_name: institutionName,
    province: asText(row["PROVINCIE"]),
    street_name: asText(row["STRAATNAAM"]),
    house_number: asText(row["HUISNUMMER-TOEVOEGING"]),
    postal_code: asText(row["POSTCODE"]),
    city: asText(row["PLAATSNAAM"]),
    phone: asText(row["TELEFOONNUMMER"]),
    website,
    education_structure: structure,
    source_name: "DUO Open Onderwijsdata",
    source_resource_id: source.resourceId,
    source_updated_at: source.sourceUpdatedAt,
    last_synced_at: new Date().toISOString(),
    is_active: true,
    updated_at: new Date().toISOString(),
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Gebruik POST." }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    // The directory contains public DUO institution metadata only. Writes are
    // service-role-only and globally throttled so anonymous users cannot use
    // this endpoint to repeatedly scrape DUO.
    const { data: previous } = await db.from("school_directory_sync_status")
      .select("synced_at,vo_count,mbo_count")
      .eq("id", true)
      .maybeSingle();
    const lastSync = previous?.synced_at ? Date.parse(previous.synced_at) : 0;
    if (lastSync && Date.now() - lastSync < 24 * 60 * 60 * 1000) {
      return new Response(JSON.stringify({
        success: true,
        cached: true,
        synced_at: previous.synced_at,
        vo_count: previous.vo_count,
        mbo_count: previous.mbo_count,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const totals: Record<string, number> = { VO: 0, MBO: 0 };
    for (const source of SOURCES) {
      const records = await fetchAllRows(source.resourceId);
      const mapped = records
        .map((row) => mapRecord(row, source))
        .filter((row): row is NonNullable<typeof row> => row !== null);

      for (let index = 0; index < mapped.length; index += 200) {
        const batch = mapped.slice(index, index + 200);
        const { error } = await db.from("school_directory")
          .upsert(batch, { onConflict: "sector,institution_code" });
        if (error) throw new Error("Opslaan van DUO-schoolgegevens is mislukt: " + error.message);
      }
      totals[source.sector] = mapped.length;
    }

    // St Nicolaaslyceum (BRIN 14SE) publicly points its pupils to Microsoft 365.
    // The method is deliberately pending until Grutto's Microsoft Entra app is
    // configured; the school/tenant relationship has not yet been verified.
    const { data: snl } = await db.from("school_directory")
      .select("id")
      .eq("sector", "VO")
      .eq("institution_code", "14SE")
      .maybeSingle();
    if (snl?.id) {
      const { data: existing } = await db.from("school_auth_methods")
        .select("id,status")
        .eq("school_id", snl.id)
        .eq("provider", "azure")
        .maybeSingle();
      if (!existing) {
        const { error } = await db.from("school_auth_methods").insert({
          school_id: snl.id,
          provider: "azure",
          display_name: "Microsoft 365",
          status: "pending_setup",
          tenant_id: null,
          scopes: ["email", "openid", "profile", "offline_access", "https://graph.microsoft.com/User.Read", "https://graph.microsoft.com/Calendars.Read"],
          notes: "De school verwijst leerlingen naar Microsoft 365. Grutto moet de Microsoft Entra-app en tenantkoppeling nog configureren.",
        });
        if (error) console.warn("Microsoft login-metadata voor St Nicolaaslyceum kon niet worden opgeslagen:", error.message);
      } else if (existing.status === "pending_setup") {
        await db.from("school_auth_methods").update({
          scopes: ["email", "openid", "profile", "offline_access", "https://graph.microsoft.com/User.Read", "https://graph.microsoft.com/Calendars.Read"],
          updated_at: new Date().toISOString(),
        }).eq("id", existing.id);
      }
    }

    const syncedAt = new Date().toISOString();
    const { error: statusError } = await db.from("school_directory_sync_status").upsert({
      id: true,
      synced_at: syncedAt,
      vo_count: totals.VO,
      mbo_count: totals.MBO,
      source_updated_at: "2026-12-03",
      last_error: null,
    }, { onConflict: "id" });
    if (statusError) throw statusError;

    return new Response(JSON.stringify({
      success: true,
      cached: false,
      synced_at: syncedAt,
      vo_count: totals.VO,
      mbo_count: totals.MBO,
      source: "DUO Open Onderwijsdata",
      source_updated_at: "2026-12-03",
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Schooldirectory synchroniseren is mislukt.";
    console.error("school-directory sync failed:", message);
    await db.from("school_directory_sync_status").upsert({
      id: true,
      last_error: message.slice(0, 500),
    }, { onConflict: "id" }).then(() => undefined).catch(() => undefined);
    return new Response(JSON.stringify({ error: message }), {
      status: 502,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
