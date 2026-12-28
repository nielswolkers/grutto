const SUPABASE_URL = "https://xkdzglssefrlzkbnzerd.supabase.co";
const ALLOWED_FILES = new Set(["Grutto-macOS.dmg", "Grutto-Windows.exe"]);

async function serveInstaller(filename: string, method: "GET" | "HEAD") {
  if (!ALLOWED_FILES.has(filename)) {
    return new Response("Not found", { status: 404 });
  }

  const sourceUrl = `${SUPABASE_URL}/storage/v1/object/public/grutto-downloads/${encodeURIComponent(filename)}`;
  const upstream = await fetch(sourceUrl, {
    method,
    headers: { "Accept-Encoding": "identity" },
    cf: { cacheEverything: true, cacheTtl: 3600 },
  });

  if (!upstream.ok) {
    return new Response(upstream.status === 404 ? "Installer not found yet" : "Download temporarily unavailable", {
      status: upstream.status === 404 ? 404 : 502,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const headers = new Headers();
  headers.set("Content-Type", filename.endsWith(".dmg") ? "application/x-apple-diskimage" : "application/x-msdownload");
  headers.set("Content-Disposition", `attachment; filename="${filename}"`);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cache-Control", "public, max-age=300, s-maxage=3600");
  const contentLength = upstream.headers.get("content-length");
  if (contentLength) headers.set("Content-Length", contentLength);

  return new Response(method === "HEAD" ? null : upstream.body, {
    status: 200,
    headers,
  });
}

export async function onRequestGet(context: { params: { filename: string } }) {
  return serveInstaller(context.params.filename, "GET");
}

export async function onRequestHead(context: { params: { filename: string } }) {
  return serveInstaller(context.params.filename, "HEAD");
}
