import { cloudflareChat, compactMessages, providerError, readUsage, textOnlyMessages, CloudflareError } from "./cloudflare-ai.ts";
function assert(value: unknown, message: string) { if (!value) throw new Error(message); }
Deno.test("lossless history compaction preserves all turns and tool-call ids", () => {
  const input = [{ role: "assistant", content: '{ "intro": "Earlier preference" }', tool_calls: [{ id: "call-1" }] }, { role: "tool", content: '{ "cards": [{ "term": "ATP", "definition": "Energy" }] }', tool_call_id: "call-1" }];
  const result = compactMessages(input);
  assert(result.length === 2 && result[0].tool_calls[0].id === "call-1" && result[1].tool_call_id === "call-1", "history contract lost");
  assert(JSON.parse(result[1].content).cards[0].definition === "Energy", "context lost");
});
Deno.test("quota and rate-limit failures are distinct and never trigger fallback", () => {
  assert(providerError(429, '{"errors":[{"message":"daily neuron limit reached"}]}').code === "daily_budget_exceeded", "quota not recognized");
  assert(providerError(429, '{"errors":[{"message":"too many requests"}]}').code === "rate_limited", "rate-limit not recognized");
  assert(providerError(403, '{}').status === 403, "access denial widened");
  assert(readUsage({}).neurons === null && readUsage({ neurons: 12.5 }).neurons === 12.5, "unknown usage fabricated");
});
Deno.test("recognized image text remains complete; raw images fail explicitly", async () => {
  const messages = await textOnlyMessages([{ role: "user", content: [{ type: "text", text: "Photo OCR: F = m a" }] }]);
  assert(messages[0].content.includes("F = m a"), "OCR lost");
  try { await textOnlyMessages([{ content: [{ type: "image_url", image_url: { url: "data:image/png;base64,AA==" } }] }]); throw new Error("raw image accepted"); }
  catch (e) { assert(e instanceof CloudflareError && e.code === "ocr_required", "wrong image error"); }
});
Deno.test("Cloudflare-only transport preserves tool schemas, JSON and multiple tool rounds", async () => {
  const original = globalThis.fetch;
  const names = ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "GRUTTO_AI_PROVIDER", "LOVABLE_API_KEY", "CLOUDFLARE_API_KEY"];
  const previous = names.map((name) => Deno.env.get(name));
  names.forEach((name, i) => Deno.env.set(name, i === 0 ? "a".repeat(32) : i === 1 ? "cloudflare-test-token" : i === 2 ? "cloudflare" : "must-not-be-used"));
  const tools = [{ type: "function", function: { name: "list_study_sets", parameters: { type: "object", properties: {} } } }];
  let rounds = 0;
  globalThis.fetch = async (url, options) => {
    assert(String(url) === "https://api.cloudflare.com/client/v4/accounts/" + "a".repeat(32) + "/ai/v1/chat/completions", "wrong direct Cloudflare endpoint");
    assert((options?.headers as Record<string, string>)?.Authorization === "Bearer cloudflare-test-token", "direct Cloudflare token not used");
    assert(!(options?.headers as Record<string, string>)?.["X-Connection-Api-Key"], "Lovable connector header must not be used");
    const payload = JSON.parse(String(options?.body));
    assert(payload.model === "@cf/zai-org/glm-4.7-flash" && payload.response_format.type === "json_object", "wrong model/JSON");
    assert(JSON.stringify(payload.tools) === JSON.stringify(tools), "tool schema changed");
    rounds++;
    return new Response(JSON.stringify({ choices: [{ message: rounds === 1 ? { tool_calls: [{ id: "call-1", type: "function", function: { name: "list_study_sets", arguments: "{}" } }] } : { content: '{"intro":"ATP"}' }, finish_reason: "stop" }], usage: { neurons: 3, prompt_tokens: 4, completion_tokens: 5 } }));
  };
  try {
    const first = await cloudflareChat({ messages: [{ role: "user", content: "Read cards" }], tools });
    const second = await cloudflareChat({ messages: [{ role: "assistant", ...first.choices[0].message }, { role: "tool", tool_call_id: "call-1", content: '{"term":"ATP"}' }], tools });
    assert(rounds === 2 && JSON.parse(second.choices[0].message.content).intro === "ATP", "multiple rounds failed");
  } finally { globalThis.fetch = original; names.forEach((name, i) => previous[i] === undefined ? Deno.env.delete(name) : Deno.env.set(name, previous[i]!)); }
});


Deno.test("PDF and office attachments use Cloudflare Markdown Conversion directly", async () => {
  const original = globalThis.fetch;
  const names = ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "GRUTTO_AI_PROVIDER"];
  const previous = names.map((name) => Deno.env.get(name));
  names.forEach((name, i) => Deno.env.set(name, i === 0 ? "b".repeat(32) : i === 1 ? "cloudflare-test-token" : "cloudflare"));
  let called = false;
  globalThis.fetch = async (url, options) => {
    assert(String(url) === "https://api.cloudflare.com/client/v4/accounts/" + "b".repeat(32) + "/ai/tomarkdown", "wrong direct Markdown Conversion endpoint");
    assert((options?.headers as Record<string, string>)?.Authorization === "Bearer cloudflare-test-token", "Markdown Conversion did not use Cloudflare token");
    called = true;
    return new Response(JSON.stringify({ success: true, result: [{ format: "text", data: "PDF-inhoud: snelheid is afstand gedeeld door tijd." }] }));
  };
  try {
    const converted = await textOnlyMessages([{
      role: "user",
      content: [{ type: "file", file: { filename: "formuleblad.pdf", file_data: "data:application/pdf;base64,JVBERi0xLjQ=" } }],
    }]);
    assert(called, "Cloudflare Markdown Conversion was not called");
    assert(String(converted[0].content).includes("snelheid is afstand"), "converted PDF text missing from model context");
  } finally {
    globalThis.fetch = original;
    names.forEach((name, i) => previous[i] === undefined ? Deno.env.delete(name) : Deno.env.set(name, previous[i]!));
  }
});
