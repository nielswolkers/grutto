// Generates flashcards using GLM from documents or locally recognized image text.
import { cloudflareChat, textOnlyMessages, providerErrorResponse } from "../_shared/cloudflare-ai.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const verifier = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: auth, error: authError } = await verifier.auth.getUser(req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") || "");
    if (authError || !auth.user) return new Response(JSON.stringify({ error: "Log in om een studieset te importeren." }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const { fileBase64, mimeType, fileName, extractedText } = await req.json();
    if (!fileBase64 || !mimeType) {
      return new Response(JSON.stringify({ error: "Missing fileBase64 or mimeType" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const prompt = `Je krijgt een document of afbeelding met studiemateriaal${fileName ? ` (bestand: ${fileName})` : ""}.
Genereer een Nederlandse studieset (flashcards) op basis van de inhoud.
- Maak een flashcard voor ELK term/definitie paar dat in het document staat. Sla niets over. Er is GEEN maximum aantal kaarten — als het document 200 hoofdsteden bevat, maak dan 200 kaarten.
- Eén kaart per uniek paar. Geen samenvattingen of groeperingen.
- Kies één passende emoji.
- Geef een korte titel (max 60 tekens) en een 1-zins beschrijving.
Antwoord UITSLUITEND met JSON in dit formaat:
{"title":"...","description":"...","emoji":"📚","cards":[{"term":"...","definition":"..."}]}`;

    const source = typeof extractedText === "string" && extractedText.trim()
      ? { type: "text", text: "Herkende bijlagetekst; controleer onzekerheden en verzin geen inhoud:\n" + extractedText }
      : { type: "file", file: { filename: fileName || "bijlage", file_data: `data:${mimeType};base64,${fileBase64}` } };
    const data = await cloudflareChat({ messages: await textOnlyMessages([
      { role: "user", content: [{ type: "text", text: prompt }, source] },
    ]) });
    const content = data?.choices?.[0]?.message?.content ?? "{}";
    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch {
      const m = content.match(/\{[\s\S]*\}/);
      parsed = m ? JSON.parse(m[0]) : {};
    }

    return new Response(JSON.stringify(parsed), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const providerResponse = providerErrorResponse(err, corsHeaders);
    if (providerResponse) return providerResponse;
    return new Response(JSON.stringify({ error: "Importeren kon niet worden voltooid." }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
