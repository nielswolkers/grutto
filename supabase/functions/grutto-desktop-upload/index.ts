import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";

const GITHUB_JWKS = createRemoteJWKSet(
  new URL("https://token.actions.githubusercontent.com/.well-known/jwks"),
);
const ALLOWED_FILES = new Set(["Grutto-macOS.dmg", "Grutto-Windows.exe"]);
const REPOSITORY = "nielswolkers/grutto";
const WORKFLOW_REF =
  "nielswolkers/grutto/.github/workflows/desktop-release.yml@refs/heads/app";
const MAX_FILE_SIZE = 50 * 1024 * 1024;

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const fileName = request.headers.get("x-file-name") ?? "";
  if (!ALLOWED_FILES.has(fileName)) return new Response("Unsupported installer", { status: 400 });

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (!Number.isFinite(contentLength) || contentLength <= 0 || contentLength > MAX_FILE_SIZE) {
    return new Response("Installer exceeds the 50 MB limit or has invalid size", { status: 413 });
  }

  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return new Response("Missing GitHub OIDC token", { status: 401 });

  try {
    const { payload } = await jwtVerify(token, GITHUB_JWKS, {
      issuer: "https://token.actions.githubusercontent.com",
      audience: "grutto-desktop-upload",
    });
    if (
      payload.repository !== REPOSITORY ||
      payload.ref !== "refs/heads/app" ||
      payload.workflow_ref !== WORKFLOW_REF
    ) return new Response("GitHub workflow identity not allowed", { status: 403 });
  } catch {
    return new Response("Invalid GitHub OIDC token", { status: 401 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return new Response("Storage service is not configured", { status: 500 });

  const mimeType = fileName.endsWith(".dmg") ? "application/x-apple-diskimage" : "application/x-msdownload";
  const uploadUrl = `${supabaseUrl}/storage/v1/object/grutto-downloads/${encodeURIComponent(fileName)}`;
  const upload = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
      "Content-Type": mimeType,
      "x-upsert": "true",
    },
    body: request.body,
  });

  if (!upload.ok) {
    console.error("Storage upload failed:", upload.status, await upload.text());
    return new Response("Storage upload failed", { status: 502 });
  }
  return Response.json({ ok: true, file: fileName, size: contentLength });
});
