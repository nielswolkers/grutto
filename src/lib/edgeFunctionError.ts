/**
 * Extracts the JSON error returned by a Supabase Edge Function.
 * supabase-js often exposes only "Edge Function returned a non-2xx status code"
 * on FunctionsHttpError; the actual response body is available on error.context.
 */
export async function getEdgeFunctionErrorMessage(
  error: unknown,
  fallback = "Grutto AI kon niet antwoorden.",
): Promise<string> {
  const candidate = error as {
    message?: unknown;
    context?: unknown;
  } | null;

  const response = candidate?.context as Response | undefined;
  if (response && typeof response.clone === "function") {
    const copy = response.clone();
    const payload = await copy.json().catch(async () => {
      const raw = await response.clone().text().catch(() => "");
      return raw ? { error: raw.slice(0, 500) } : null;
    });

    const serverMessage = typeof payload?.error === "string"
      ? payload.error
      : typeof payload?.message === "string"
        ? payload.message
        : null;

    if (serverMessage) return serverMessage;
    if (response.status) return `${fallback} (HTTP ${response.status}).`;
  }

  return typeof candidate?.message === "string" && candidate.message.trim()
    ? candidate.message
    : fallback;
}
