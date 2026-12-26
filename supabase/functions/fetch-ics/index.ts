const allowedOrigins = new Set([
  "https://gruttostudy.pages.dev",
  "https://grutto-2yd.pages.dev",
  "https://grutto.pages.dev",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

function corsHeaders(origin: string | null) {
  const allowedOrigin = origin && allowedOrigins.has(origin)
    ? origin
    : "https://gruttostudy.pages.dev";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "Cache-Control": "no-store",
  };
}

function isBlockedHost(hostname: string) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".test") ||
    host === "metadata.google.internal" ||
    host.includes(":")
  ) return true;

  // Reject IP-literal destinations entirely. Calendar feeds should use public DNS names.
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return true;
  return !host.includes(".") || host.length > 253;
}

function validateCalendarUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("Alleen beveiligde HTTPS-agenda-adressen zijn toegestaan.");
  if (url.username || url.password) throw new Error("Agenda-adressen met ingebedde inloggegevens zijn niet toegestaan.");
  if (url.port && url.port !== "443") throw new Error("Alleen HTTPS-verkeer via de standaardpoort is toegestaan.");
  if (isBlockedHost(url.hostname)) throw new Error("Dit agenda-adres is niet toegestaan.");
  return url;
}

function json(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  const headers = corsHeaders(req.headers.get("origin"));

  if (req.method === "OPTIONS") {
    const origin = req.headers.get("origin");
    if (origin && !allowedOrigins.has(origin)) return new Response(null, { status: 403, headers });
    return new Response(null, { headers });
  }
  if (req.method !== "POST") return json({ error: "Niet toegestaan" }, 405, headers);

  const origin = req.headers.get("origin");
  if (origin && !allowedOrigins.has(origin)) return json({ error: "Herkomst niet toegestaan." }, 403, headers);

  try {
    const body = await req.json();
    if (typeof body?.url !== "string" || body.url.length > 2048) {
      return json({ error: "Een geldig agenda-adres is vereist." }, 400, headers);
    }

    let url = validateCalendarUrl(body.url);
    let response: Response | null = null;

    // Validate every redirect target as well; never follow redirects automatically.
    for (let attempt = 0; attempt < 4; attempt++) {
      response = await fetch(url.toString(), {
        redirect: "manual",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; Grutto/1.0)",
          "Accept": "text/calendar, text/plain, application/octet-stream;q=0.9, */*;q=0.5",
        },
        signal: AbortSignal.timeout(10000),
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return json({ error: "De agenda-bron stuurde een ongeldige doorverwijzing." }, 502, headers);
        if (attempt === 3) return json({ error: "Te veel doorverwijzingen bij het ophalen van de agenda." }, 502, headers);
        url = validateCalendarUrl(new URL(location, url).toString());
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      return json({ error: "De agenda kon niet worden opgehaald." }, 502, headers);
    }

    const contentLength = Number(response.headers.get("content-length") || 0);
    if (contentLength > 5 * 1024 * 1024) {
      return json({ error: "Het agenda-bestand is groter dan 5 MB." }, 413, headers);
    }

    const content = await response.text();
    if (new TextEncoder().encode(content).byteLength > 5 * 1024 * 1024) {
      return json({ error: "Het agenda-bestand is groter dan 5 MB." }, 413, headers);
    }
    if (!content.trim()) return json({ error: "De agenda-bron is leeg." }, 422, headers);

    return json({ content }, 200, headers);
  } catch (error) {
    console.error("ICS fetch rejected:", error instanceof Error ? error.message : "unknown error");
    return json({ error: error instanceof Error ? error.message : "Agenda ophalen mislukt." }, 400, headers);
  }
});
