// Direct Cloudflare Workers AI REST API. No Lovable AI gateway or connector key is used.
export const CLOUDFLARE_MODEL = "@cf/zai-org/glm-4.7-flash";
export const CLOUDFLARE_EMBEDDING_MODEL = "@cf/baai/bge-m3";
const EMBEDDING_DIMENSIONS = 1024;
const API_BASE = "https://api.cloudflare.com/client/v4";
export type Usage = { prompt_tokens: number; completion_tokens: number; neurons: number | null; cached_prompt_tokens?: number };
export class CloudflareError extends Error {
  constructor(message: string, public status: number, public code: string, public details?: string) { super(message); }
}
export function providerError(status: number, raw: string): CloudflareError {
  let details = "Cloudflare kon het verzoek niet verwerken.";
  try { const j = JSON.parse(raw); details = String(j.errors?.[0]?.message || j.error?.message || j.error || details); } catch { /* never echo raw/private input */ }
  const quota = /daily|neuron|quota|allocation|budget|usage limit/i.test(details);
  if (quota && (status === 400 || status === 402 || status === 429)) return new CloudflareError("Het dagelijkse Cloudflare AI-budget is bereikt. Het gratis budget wordt om 00:00 UTC vernieuwd.", 429, "daily_budget_exceeded");
  if (status === 429) return new CloudflareError("Cloudflare ontvangt tijdelijk te veel verzoeken. Probeer het later opnieuw.", 429, "rate_limited");
  if (status === 401 || status === 403) return new CloudflareError("De Cloudflare-verbinding heeft geen toegang. Controleer de verbinding en Workers AI-rechten voor dit account.", status, "provider_access_denied");
  return new CloudflareError("Cloudflare AI kon niet antwoorden.", status >= 400 && status < 600 ? status : 502, "provider_error", details.slice(0, 500));
}
function config() {
  const account = Deno.env.get("CLOUDFLARE_ACCOUNT_ID");
  const token = Deno.env.get("CLOUDFLARE_API_TOKEN");
  const provider = Deno.env.get("GRUTTO_AI_PROVIDER") || "cloudflare";
  if (provider !== "cloudflare") throw new CloudflareError("Grutto AI ondersteunt uitsluitend Cloudflare. Controleer GRUTTO_AI_PROVIDER.", 500, "provider_configuration");
  if (!account || !/^[a-f0-9]{32}$/i.test(account) || !token) {
    throw new CloudflareError("Cloudflare is nog niet volledig ingesteld. Voeg CLOUDFLARE_ACCOUNT_ID en CLOUDFLARE_API_TOKEN toe aan Supabase Edge Function Secrets.", 500, "provider_configuration");
  }
  return { account, headers: { Authorization: `Bearer ${token}` } };
}
export function compactMessages(messages: any[]): any[] {
  // Lossless JSON whitespace compaction; never drop old turns, tools, ids or factual context.
  return messages.map((m) => {
    if (typeof m.content !== "string") return m;
    try { return { ...m, content: JSON.stringify(JSON.parse(m.content)) }; } catch { return m; }
  });
}
export function readUsage(value: any): Usage {
  return {
    prompt_tokens: Number(value?.prompt_tokens) || 0,
    completion_tokens: Number(value?.completion_tokens) || 0,
    neurons: typeof value?.neurons === "number" && Number.isFinite(value.neurons) ? value.neurons : null,
    cached_prompt_tokens: Number(value?.prompt_tokens_details?.cached_tokens) || 0,
  };
}
export async function cloudflareEmbeddings(input: string | string[]): Promise<number[][]> {
  const values = (Array.isArray(input) ? input : [input]).map((value) => String(value || "").trim());
  if (!values.length || values.some((value) => !value)) {
    throw new CloudflareError("Lege tekst kan niet worden omgezet naar een kennisbankembedding.", 400, "empty_embedding_input");
  }
  if (values.length > 64) throw new CloudflareError("Te veel teksten tegelijk voor de kennisbankindexering.", 400, "embedding_batch_too_large");
  const { account, headers } = config();
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/accounts/${account}/ai/v1/embeddings`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ model: CLOUDFLARE_EMBEDDING_MODEL, input: values }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new CloudflareError("De meertalige kennisbankzoekdienst reageerde niet op tijd.", 504, "embedding_timeout");
  }
  if (!response.ok) {
    const error = providerError(response.status, await response.text());
    console.error(JSON.stringify({ event: "cloudflare_embedding_error", status: error.status, code: error.code }));
    throw error;
  }
  const json = await response.json();
  const rows = json.data ?? json.result?.data ?? json.result?.embeddings;
  if (!Array.isArray(rows) || rows.length !== values.length) {
    throw new CloudflareError("Cloudflare gaf geen volledige embedding-uitvoer voor de kennisbank.", 502, "embedding_response_invalid");
  }
  return rows.map((row: any) => {
    const vector = Array.isArray(row) ? row : row.embedding;
    if (!Array.isArray(vector) || vector.length !== EMBEDDING_DIMENSIONS
      || vector.some((value: any) => typeof value !== "number" || !Number.isFinite(value))) {
      throw new CloudflareError("De kennisbankembedding heeft een ongeldige vectorvorm.", 502, "embedding_dimensions_invalid");
    }
    return vector as number[];
  });
}
export async function cloudflareChat(input: { messages: any[]; tools?: any[]; tool_choice?: any; max_completion_tokens?: number; sessionAffinity?: string }) {
  const { sessionAffinity, ...chatInput } = input;
  const { account, headers } = config();
  const startedAt = performance.now();
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/accounts/${account}/ai/v1/chat/completions`, {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
        ...(sessionAffinity ? { "x-session-affinity": sessionAffinity } : {}),
      },
      body: JSON.stringify({ ...chatInput, messages: compactMessages(chatInput.messages), model: CLOUDFLARE_MODEL,
        max_completion_tokens: chatInput.max_completion_tokens || 8192, chat_template_kwargs: { enable_thinking: false },
        response_format: { type: "json_object" }, stream: false, store: false }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch { throw new CloudflareError("Cloudflare antwoordde niet op tijd. Probeer het opnieuw; je opgeslagen gesprek blijft behouden.", 504, "provider_timeout"); }
  if (!response.ok) {
    const error = providerError(response.status, await response.text());
    console.error(JSON.stringify({ event: "cloudflare_error", status: error.status, code: error.code }));
    throw error;
  }
  const json = await response.json();
  if (json.success === false) throw providerError(502, JSON.stringify(json));
  const result = json.choices ? json : json.result;
  const message = result?.choices?.[0]?.message;
  const usage = readUsage(result?.usage);
  console.info(JSON.stringify({
    event: "cloudflare_usage",
    model: CLOUDFLARE_MODEL,
    latency_ms: Math.round(performance.now() - startedAt),
    ...usage,
    daily_free_neurons: 10_000,
  }));
  if (!message || (!message.content && !message.tool_calls?.length)) throw new CloudflareError("Cloudflare gaf geen volledig antwoord. Probeer het opnieuw met een gerichtere vraag.", 502, "empty_completion");
  if (result.choices[0].finish_reason === "length") throw new CloudflareError("Het AI-antwoord werd afgebroken. Eerdere acties kunnen al zijn opgeslagen; controleer je taken en agenda voordat je opnieuw probeert.", 502, "completion_truncated");
  return { ...result, usage };
}
export function providerErrorResponse(error: unknown, cors: Record<string, string>) {
  if (!(error instanceof CloudflareError)) return null;
  return new Response(JSON.stringify({ error: error.message, code: error.code, ...(error.details ? { details: error.details } : {}) }),
    { status: error.status, headers: { ...cors, "Content-Type": "application/json" } });
}
export async function documentText(dataUrl: string, name: string): Promise<string> {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/\s]+={0,2})$/.exec(dataUrl);
  if (!match) throw new CloudflareError("De bijlage heeft geen geldig bestandsformaat.", 400, "invalid_attachment");
  if (match[1].startsWith("image/")) throw new CloudflareError("Deze foto bevat geen herkende tekst. Voeg de foto opnieuw toe via Grutto, of typ onleesbare formules en tekeningen zelf uit.", 422, "ocr_required");
  const binary = atob(match[2]);
  if (binary.length > 20 * 1024 * 1024) throw new CloudflareError("De bijlage is groter dan 20 MB.", 413, "attachment_too_large");
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const form = new FormData();
  form.append("files", new Blob([bytes], { type: match[1] }), name || "bijlage");
  form.append("conversionOptions", JSON.stringify({ output: { format: "text" } }));
  const { account, headers } = config();
  const response = await fetch(`${API_BASE}/accounts/${account}/ai/tomarkdown`, { method: "POST", headers, body: form, signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw providerError(response.status, await response.text());
  const json = await response.json();
  const item = json.result?.[0];
  if (!json.success || !item || item.format === "error" || !item.data?.trim()) throw new CloudflareError("Er kon geen betrouwbare tekst uit dit document worden gehaald. Upload een leesbare versie of kopieer de tekst.", 422, "document_conversion_failed");
  return String(item.data);
}
export async function textOnlyMessages(messages: any[]): Promise<any[]> {
  const converted = [];
  for (const message of messages) {
    if (!Array.isArray(message.content)) { converted.push(message); continue; }
    const parts: string[] = [];
    for (const part of message.content) {
      if (part.type === "text") parts.push(part.text);
      else if (part.type === "file") parts.push(`[Document ${part.file.filename}; tekstherkenning kan figuren en formules missen]\n` + await documentText(part.file.file_data, part.file.filename));
      else if (part.type === "image_url") throw new CloudflareError("De foto moet eerst in Grutto naar tekst worden omgezet. Controleer de herkenning van handschrift, formules en figuren.", 422, "ocr_required");
      else throw new CloudflareError("Niet ondersteunde bijlage. Kopieer de tekst uit het bestand.", 422, "invalid_attachment");
    }
    converted.push({ ...message, content: parts.join("\n\n") });
  }
  return converted;
}

let budgetCache: { expires: number; value: { status: string; neurons?: number } } | null = null;
export async function monitorDailyBudget() {
  if (budgetCache && budgetCache.expires > Date.now()) return budgetCache.value;
  const { account, headers } = config();
  let value: { status: string; neurons?: number; reason?: string } = { status: "unavailable" };
  try {
    const now = new Date();
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
    const queryEnd = now.toISOString();
    const query = `query WorkersAiDailyNeuronUsage {
      viewer {
        accounts(filter: { accountTag: "${account}" }) {
          aiInferenceAdaptiveGroups(
            limit: 1,
            filter: { datetime_geq: "${dayStart}", datetime_leq: "${queryEnd}" }
          ) {
            sum { totalNeurons }
          }
        }
      }
    }`;
    const response = await fetch(`${API_BASE}/graphql`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      value = { status: "unavailable", reason: "analytics_http_" + response.status };
    } else {
      const json = await response.json();
      const rows = json.data?.viewer?.accounts?.[0]?.aiInferenceAdaptiveGroups;
      // Analytics can lag and are sampled; missing data is never proof of zero usage.
      if (json.errors?.length) {
        value = { status: "unavailable", reason: String(json.errors[0]?.message || "analytics_graphql_error").slice(0, 240) };
      } else if (rows?.length && typeof rows[0]?.sum?.totalNeurons === "number") {
        value = { status: "reported", neurons: rows[0].sum.totalNeurons };
      } else {
        value = { status: "unavailable", reason: "no_analytics_rows" };
      }
    }
  } catch (error) {
    value = { status: "unavailable", reason: error instanceof Error ? error.message.slice(0, 200) : "analytics_request_failed" };
  }
  budgetCache = { expires: Date.now() + 300_000, value };
  console.info(JSON.stringify({ event: "cloudflare_daily_budget", ...value, daily_free_neurons: 10_000, resets_at_utc: "00:00", authoritative: false }));
  return value;
}
