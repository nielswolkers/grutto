import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const RIO_BASE = "https://lod.onderwijsregistratie.nl/api/rio/v3";
const RIO_RESOURCE = "erkenningen?type=ERKENDE_ONDERWIJSINSTELLING";
const PAGE_SIZE = 100;
const MAX_PAGES = 400;
const RIO_SOURCE_UPDATED_AT = new Date().toISOString().slice(0, 10);

function asText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text && text !== "-" ? text : null;
}

function firstRecord(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    const first = value[0];
    return first && typeof first === "object" ? first as Record<string, unknown> : null;
  }
  return value && typeof value === "object" ? value as Record<string, unknown> : null;
}

function getFormalAddress(row: Record<string, unknown>): Record<string, unknown> | null {
  const embedded = row._embedded && typeof row._embedded === "object"
    ? row._embedded as Record<string, unknown>
    : {};
  const container = firstRecord(
    embedded.formeelInstellingsadres
      || embedded.formeleInstellingsadressen
      || embedded.formeelInstellingsadressen,
  );
  if (!container) return null;
  return firstRecord(
    container.formeelInstellingsadres
      || container.formeleInstellingsadres
      || container,
  );
}

function sectorFromRio(row: Record<string, unknown>): string {
  const wet = String(row.wet || "").toUpperCase();
  const address = getFormalAddress(row);
  const embedded = row._embedded && typeof row._embedded === "object"
    ? row._embedded as Record<string, unknown>
    : {};
  const subtype = firstRecord(
    embedded.onderwijsinstellingserkenning
      || embedded.onderwijsInstellingserkenning
      || embedded,
  );
  const soort = String(row.soort || subtype?.soort || "").toUpperCase();

  if (soort.includes("VAVO") || wet === "WVO_VAVO") return "VAVO";
  if (wet === "WPO" || wet === "WPO_BES") return "PO";
  if (wet === "WVO" || wet === "WVO_BES") return "VO";
  if (wet === "WEB" || wet === "WEB_BES" || wet === "WEB_WHW") return "MBO";
  if (wet === "WEC") {
    const special = String(row.hoofdSoOnderwijssoort || subtype?.hoofdSoOnderwijssoort || "").toUpperCase();
    return special ? "VSO" : "SO";
  }
  if (wet === "WHW") {
    if (soort.includes("UNIV")) return "WO";
    if (soort.includes("HBOS") || soort.includes("HBO")) return "HBO";
    return "HO";
  }
  if (wet === "WEO" || wet === "WNLQF" || wet === "WCTE") return "NFO";
  if (address) return "UNKNOWN";
  return "UNKNOWN";
}

function mapRecord(row: Record<string, unknown>) {
  const rawInstitutionCode = asText(row.code);
  const institutionName = asText(row.volledigeNaam) || asText(row.verkorteNaam);
  // RIO can publish a BRIN main-institution code with a two-digit location
  // suffix. Keep the main four-character code for school lookup and login mapping.
  const institutionCode = rawInstitutionCode
    ? (rawInstitutionCode.toUpperCase().match(/^(\\d{2}[A-Z]{2})(?:\\d{2})?$/)?.[1] || rawInstitutionCode.toUpperCase())
    : null;
  if (!institutionCode || !institutionName) return null;

  const formalAddress = getFormalAddress(row);
  const sector = sectorFromRio(row);
  const currentDate = new Date().toISOString();
  const educationStructure = [
    asText(row.wet),
    asText(row.soort),
    asText(row.bekostigingscode),
  ].filter(Boolean).join(" · ");

  return {
    sector,
    institution_code: institutionCode.toUpperCase(),
    institution_name: institutionName,
    province: null,
    street_name: asText(formalAddress?.straatnaam),
    house_number: [
      asText(formalAddress?.huisnummer),
      asText(formalAddress?.huisnummertoevoeging),
    ].filter(Boolean).join(" ") || null,
    postal_code: asText(formalAddress?.postcode),
    city: asText(formalAddress?.plaatsnaam),
    phone: null,
    website: null,
    education_structure: educationStructure || null,
    source_name: "DUO RIO LOD API v3",
    source_resource_id: RIO_RESOURCE,
    source_updated_at: RIO_SOURCE_UPDATED_AT,
    last_synced_at: currentDate,
    is_active: true,
    updated_at: currentDate,
  };
}

function extractRecords(payload: any): { rows: Record<string, unknown>[]; next: string | null } {
  if (Array.isArray(payload)) {
    return { rows: payload as Record<string, unknown>[], next: null };
  }
  const embedded = payload?._embedded;
  const collection = embedded && typeof embedded === "object"
    ? Object.values(embedded).find((value) => Array.isArray(value))
    : null;
  const rows = Array.isArray(collection) ? collection as Record<string, unknown>[] : [];
  const nextHref = payload?._links?.next?.href;
  return {
    rows,
    next: typeof nextHref === "string" && nextHref.trim() ? nextHref : null,
  };
}

async function fetchRioInstitutions(): Promise<Record<string, unknown>[]> {
  const allRows: Record<string, unknown>[] = [];
  let nextUrl: string | null = null;
  let page = 0;

  while (page < MAX_PAGES) {
    const url = nextUrl
      ? new URL(nextUrl, RIO_BASE).toString()
      : (() => {
          const endpoint = new URL(RIO_BASE + "/erkenningen");
          endpoint.searchParams.set("type", "ERKENDE_ONDERWIJSINSTELLING");
          endpoint.searchParams.set("datumGeldigOp", new Date().toISOString().slice(0, 10));
          endpoint.searchParams.set("page", String(page));
          endpoint.searchParams.set("pageSize", String(PAGE_SIZE));
          return endpoint.toString();
        })();

    const response = await fetch(url, {
      headers: {
        Accept: "application/hal+json, application/json",
        "User-Agent": "GruttoSchoolDirectory/2.0 (+https://grutto.app)",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) {
      throw new Error("DUO RIO LOD API v3 gaf HTTP " + response.status + " terug bij het ophalen van onderwijsinstellingen.");
    }

    const payload = await response.json();
    const extracted = extractRecords(payload);
    if (!extracted.rows.length && page === 0) {
      throw new Error("DUO RIO LOD API v3 gaf geen onderwijsinstellingen terug. Controleer het endpoint of de API-versie.");
    }
    allRows.push(...extracted.rows);

    if (extracted.next) {
      nextUrl = extracted.next;
      page += 1;
      continue;
    }

    // Some deployments return a plain array instead of a HATEOAS collection.
    // In that case page numbers are used as the documented pagination fallback.
    if (Array.isArray(payload) && extracted.rows.length === PAGE_SIZE) {
      nextUrl = null;
      page += 1;
      continue;
    }
    break;
  }

  if (allRows.length === 0) throw new Error("De DUO RIO-schooldirectory is leeg.");
  return allRows;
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
    // The RIO directory is public institution metadata. A global 24-hour
    // cache prevents anonymous clients from repeatedly pulling the full register.
    const { data: previous } = await db.from("school_directory_sync_status")
      .select("synced_at,vo_count,mbo_count,institution_count")
      .eq("id", true)
      .maybeSingle();
    const lastSync = previous?.synced_at ? Date.parse(previous.synced_at) : 0;
    if (lastSync && Date.now() - lastSync < 24 * 60 * 60 * 1000
      && Number(previous.institution_count || 0) > 0) {
      return new Response(JSON.stringify({
        success: true,
        cached: true,
        synced_at: previous.synced_at,
        institution_count: previous.institution_count,
        vo_count: previous.vo_count,
        mbo_count: previous.mbo_count,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const records = await fetchRioInstitutions();
    const byInstitution = new Map<string, NonNullable<ReturnType<typeof mapRecord>>>();
    for (const record of records) {
      const mapped = mapRecord(record);
      if (!mapped) continue;
      const key = mapped.sector + "|" + mapped.institution_code;
      byInstitution.set(key, mapped);
    }
    const mapped = [...byInstitution.values()];
    if (!mapped.length) throw new Error("RIO bevat geen records die naar schoolinstellingen konden worden vertaald.");

    const totals: Record<string, number> = { VO: 0, MBO: 0 };
    for (const row of mapped) {
      if (row.sector === "VO") totals.VO += 1;
      if (row.sector === "MBO") totals.MBO += 1;
    }

    for (let index = 0; index < mapped.length; index += 200) {
      const batch = mapped.slice(index, index + 200);
      const { error } = await db.from("school_directory")
        .upsert(batch, { onConflict: "sector,institution_code" });
      if (error) throw new Error("Opslaan van DUO RIO-schoolgegevens is mislukt: " + error.message);
    }

    // St Nicolaaslyceum (BRIN 14SE) publicly points its pupils to Microsoft 365.
    // Do not enable the provider until Grutto's Microsoft Entra application and
    // the school's tenant have actually been configured and verified.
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
      const scopes = [
        "email", "openid", "profile", "offline_access",
        "https://graph.microsoft.com/User.Read",
        "https://graph.microsoft.com/Calendars.Read",
      ];
      if (!existing) {
        const { error } = await db.from("school_auth_methods").insert({
          school_id: snl.id,
          provider: "azure",
          display_name: "Microsoft 365",
          status: "pending_setup",
          tenant_id: null,
          scopes,
          notes: "De school verwijst leerlingen naar Microsoft 365. Grutto moet eerst de Entra-app registreren en de tenant van de school officieel vaststellen.",
        });
        if (error) console.warn("Microsoft login-metadata voor St Nicolaaslyceum kon niet worden opgeslagen:", error.message);
      } else if (existing.status === "pending_setup") {
        await db.from("school_auth_methods").update({
          scopes,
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
      institution_count: mapped.length,
      source_updated_at: RIO_SOURCE_UPDATED_AT,
      last_error: null,
    }, { onConflict: "id" });
    if (statusError) throw statusError;

    return new Response(JSON.stringify({
      success: true,
      cached: false,
      synced_at: syncedAt,
      institution_count: mapped.length,
      vo_count: totals.VO,
      mbo_count: totals.MBO,
      sectors: mapped.reduce((acc: Record<string, number>, row) => {
        acc[row.sector] = (acc[row.sector] || 0) + 1;
        return acc;
      }, {}),
      source: "DUO RIO LOD API v3",
      source_updated_at: RIO_SOURCE_UPDATED_AT,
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
