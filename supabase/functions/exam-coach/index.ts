// deno-lint-ignore-file no-explicit-any
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
const MODEL = "google/gemini-2.5-flash";
const ALLOWED_HOSTS = ["alleexamens.nl", "examenblad.nl", "natuurkundeuitgelegd.nl", "biologiepagina.nl"];

function isAllowedHost(host: string) {
  const clean = host.toLowerCase();
  return ALLOWED_HOSTS.some((domain) => clean === domain || clean.endsWith("." + domain));
}
function validateSourceUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:" || !isAllowedHost(url.hostname)) throw new Error("Deze examenbron is niet toegestaan.");
  return url;
}
async function fetchSource(rawUrl: string) {
  let url = validateSourceUrl(rawUrl);
  let response: Response | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    response = await fetch(url.toString(), {
      redirect: "manual",
      headers: { "User-Agent": "GruttoExamTrainer/1.0 (+https://grutto.app)", "Accept": "application/pdf,text/html,application/xhtml+xml,*/*" },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error("De examenbron stuurde een ongeldige doorverwijzing.");
      url = validateSourceUrl(new URL(location, url).toString());
      continue;
    }
    break;
  }
  if (!response || !response.ok) throw new Error("Examenbron niet bereikbaar (" + (response?.status || "netwerk") + ").");
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > 10 * 1024 * 1024) throw new Error("Een examenbestand is groter dan 10 MB.");
  if (!bytes.length) throw new Error("De examenbron is leeg.");
  const isPdf = contentType.includes("pdf") || (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46);
  if (isPdf) {
    return { kind: "pdf", name: url.pathname.split("/").pop() || "examen.pdf", dataUrl: "data:application/pdf;base64," + bytesToBase64(bytes) };
  }
  const html = new TextDecoder().decode(bytes);
  const links = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  const answerAnchor = links.find((match) => /antwoord|uitwerk|oplossing|correctievoorschrift/i.test(match[2].replace(/<[^>]+>/g, " ").trim()));
  let answerUrl: string | null = null;
  if (answerAnchor) {
    try { answerUrl = validateSourceUrl(new URL(answerAnchor[1].replace(/&amp;/gi, "&"), url).toString()).toString(); } catch { answerUrl = null; }
  }
  const plain = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/td|\/th)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+/g, " ").replace(/\n\s+/g, "\n")
    .trim().slice(0, 60000);
  if (plain.length < 60) throw new Error("Er kon geen leesbare examenvraag uit deze bron worden opgehaald.");
  return { kind: "text", name: url.hostname + " - examenbron", text: plain, url: url.toString(), answerUrl };
}
function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const size = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += size) binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + size, bytes.length)));
  return btoa(binary);
}
function parseJson(raw: string) {
  let text = raw.trim().replace(/^\x60{3}json\s*/i, "").replace(/^\x60{3}\s*/i, "").replace(/\x60{3}\s*$/i, "").trim();
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start >= 0 && end > start) text = text.slice(start, end + 1);
  return JSON.parse(text);
}
function sourceContentPart(source: any) {
  if (source.kind === "pdf") return { type: "file", file: { filename: source.name, file_data: source.dataUrl } };
  return { type: "text", text: "[Leesbare bron: " + source.url + "]\n" + source.text };
}


const FORMULA_OUTPUT_GUIDANCE = String.raw`
FORMULENOTATIE: gebruik volledige, correcte wiskundige en natuurwetenschappelijke notatie wanneer die inhoudelijk helpt. Forceer geen formules als gewone uitleg duidelijker is.
Gebruik in tekstvelden van de JSON \\(...\\) voor inline formules en \\[...\\] voor een formule op een eigen regel.
Gebruik echte LaTeX-notatie voor breuken, machten, subscripts en superscripts, wortels, Griekse letters, vectoren, stelsels, vergelijkingen, integralen, sommaties, differentiaalnotatie en wetenschappelijke eenheden.
Gebruik voor scheikundige formules en reactievergelijkingen mhchem-notatie, bijvoorbeeld \\( \\ce{2H2 + O2 -> 2H2O} \\).
Voorbeelden: \\[F = m \\cdot a\\] en \\(E_k = \\frac{1}{2}mv^2\\).
Zet een formule niet in code fences of backticks. Beschrijf symbolen en tussenstappen in gewone Nederlandse tekst.
BELANGRIJK: je antwoord is JSON. Verdubbel iedere LaTeX-backslash in JSON-stringwaarden, bijvoorbeeld \\frac, \\( en \\[. Na JSON-parsing moet normale LaTeX overblijven.
`;
function calculateCeGrade(score: number, maximum: number, nTerm: number): number {
  const s = Math.max(0, Math.min(maximum, score));
  const l = maximum;
  const n = Math.max(0, Math.min(2, nTerm));
  const ratio = s / l;
  let grade: number;
  if (n > 1) {
    const lowBoundary = (n - 1) / 9;
    const highBoundary = (5.5 - n) / 4.5;
    if (ratio < lowBoundary) grade = 1 + (18 * ratio);
    else if (ratio > highBoundary) grade = 10 - (4.5 * (1 - ratio));
    else grade = 9 * ratio + n;
  } else if (n < 1) {
    const lowBoundary = (1 - n) / 4.5;
    const highBoundary = (n + 8) / 9;
    if (ratio < lowBoundary) grade = 1 + (4.5 * ratio);
    else if (ratio > highBoundary) grade = 10 - (18 * (1 - ratio));
    else grade = 9 * ratio + n;
  } else {
    grade = 9 * ratio + 1;
  }
  return Math.round(Math.max(1, Math.min(10, grade)) * 10) / 10;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const json = (body: any, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
  try {
    const body = await req.json();
    const validModes = ["find", "review", "explain", "source-page", "grade-exam"];
    const mode = validModes.includes(String(body.mode)) ? String(body.mode) : "explain";
    const questionUrl = String(body.question_url || "").trim();
    const markingUrl = String(body.marking_url || "").trim();
    const normingUrl = String(body.norming_url || "").trim();
    const durationUrl = String(body.duration_url || "").trim();
    if (!questionUrl) return json({ error: "De oorspronkelijke examenopgave ontbreekt." }, 400);
    if (questionUrl.length > 1200 || markingUrl.length > 1200 || normingUrl.length > 1200 || durationUrl.length > 1200) return json({ error: "Ongeldige bronverwijzing." }, 400);

    // Used by the screenshot renderer. PDF bytes stay behind the authenticated Edge Function.
    if (mode === "source-page") {
      const source = await fetchSource(questionUrl);
      if (source.kind === "pdf") return json({ kind: "pdf", data_url: source.dataUrl, name: source.name });
      return json({ kind: "text", text: source.text, source_url: source.url });
    }

    if (!LOVABLE_API_KEY) return json({ error: "De AI-verbinding is niet ingesteld." }, 500);
    const questionSource = await fetchSource(questionUrl);
    const resolvedMarkingUrl = markingUrl || (questionSource as any).answerUrl || "";
    const markingSource = resolvedMarkingUrl ? await fetchSource(resolvedMarkingUrl) : null;
    // Some official archives provide the cover only in their combined bundle.
    // Fetch it separately so the duration can be read from the actual front page,
    // without changing which PDF supplies the exam questions.
    let durationSource: any = null;
    if (mode === "find" && durationUrl && durationUrl !== questionUrl) {
      try {
        durationSource = await fetchSource(durationUrl);
      } catch (error) {
        console.warn("Official exam bundle unavailable for duration check:", error);
      }
    }
    const normingHost = normingUrl ? new URL(normingUrl).hostname.toLowerCase() : "";
    const normingIsOfficial = ["alleexamens.nl", "examenblad.nl"].some((domain) => normingHost === domain || normingHost.endsWith("." + domain));
    const normingSource = normingUrl && normingIsOfficial ? await fetchSource(normingUrl) : null;
    const topic = String(body.topic || "").slice(0, 180);
    const questionNumber = String(body.question_number || "").slice(0, 80);
    const studentAnswer = String(body.student_answer || "").slice(0, 12000);
    const studentAnswerImage = typeof body.student_answer_image === "string" ? body.student_answer_image : "";
    const questionTitle = String(body.question_title || "").slice(0, 180);

    if (studentAnswerImage) {
      if (mode !== "review") return json({ error: "Een antwoordfoto kan alleen bij gericht oefenen worden nagekeken." }, 400);
      if (studentAnswerImage.length > 3_200_000) return json({ error: "De antwoordfoto is te groot. Maak de foto opnieuw of kies een kleinere afbeelding." }, 413);
      if (!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(studentAnswerImage)) {
        return json({ error: "De antwoordfoto heeft een ongeldig afbeeldingsformaat." }, 400);
      }
    }

    if (mode === "grade-exam") {
      const host = resolvedMarkingUrl ? new URL(resolvedMarkingUrl).hostname.toLowerCase() : "";
      const officialMarking = ["alleexamens.nl", "examenblad.nl"].some((domain) => host === domain || host.endsWith("." + domain));
      if (!markingSource || !officialMarking) {
        return json({ error: "Voor een volledig oefenexamen is het officiële correctievoorschrift nodig." }, 400);
      }
      const rawItems = Array.isArray(body.items) ? body.items.slice(0, 120) : [];
      if (!rawItems.length) return json({ error: "Er zijn geen antwoorden om na te kijken." }, 400);
      const examItems = rawItems.map((item: any) => ({
        id: String(item.id || "").slice(0, 160),
        number: String(item.number || "").slice(0, 80),
        title: String(item.title || "").slice(0, 180),
        domain: String(item.domain || "").slice(0, 180),
        answer: String(item.answer || "").slice(0, 12000),
        known_max_points: item.max_points !== null && item.max_points !== undefined && Number.isFinite(Number(item.max_points)) ? Number(item.max_points) : null,
      })).filter((item: any) => item.id && item.number);
      if (!examItems.length) return json({ error: "De antwoordenlijst bevat geen geldige vraagonderdelen." }, 400);
      const contentParts: any[] = [
        { type: "text", text: [
          "NAKIJKEN VAN EEN VOLLEDIG CENTRAAL EINDEXAMEN.",
          "Gebruik uitsluitend de originele examenvraag en het officiële correctievoorschrift dat als bronbestand is meegegeven.",
          "Beoordeel elk antwoord afzonderlijk en neutraal, exact volgens het correctievoorschrift en de algemene N-term/score-regels daarin.",
          "Accepteer inhoudelijk gelijkwaardige formuleringen als het voorschrift dat toestaat. Volg doorwerkregels, eenheid-/significantie-eisen en maximale scores. Trek geen punten dubbel af.",
          "Verzin nooit beoordelingspunten of scorepunten. Gebruik known_max_points als bovengrens; als het voorschrift een andere maximumscore duidelijk aangeeft, meld dit in feedback maar wijk niet stilzwijgend af.",
          "Antwoorden tijdens het examen zijn niet voorzien van feedback; geef nu pas de eindbeoordeling.",
          FORMULA_OUTPUT_GUIDANCE,
          "Vul ontbrekende antwoorden als 0 punten in. Geef voor ieder aangeleverd item een resultaat met hetzelfde id.",
           "Geef de exacte officiële N-term alleen terug wanneer je deze letterlijk in het meegegeven officiële normeringsdocument kunt aanwijzen. Kopieer in n_term_evidence het korte letterlijke tekstfragment waarin zowel 'N-term' als het bijbehorende getal zichtbaar zijn. Als dat fragment ontbreekt, onduidelijk is of niet uit de bron komt, zet zowel n_term als n_term_evidence op null. Raad of verzin de N-term niet.",
           "JSON-schema: {\"results\":[{\"id\":\"...\",\"score\":0,\"max_points\":2,\"feedback\":\"...\",\"confidence\":\"hoog|gemiddeld|laag\"}],\"n_term\":number|null,\"n_term_evidence\":string|null,\"norming_note\":\"...\"}.",
          "Items en antwoorden: " + JSON.stringify(examItems),
        ].join("\n") },
        sourceContentPart(questionSource),
        sourceContentPart(markingSource),
      ];
      if (normingSource) contentParts.push({ type: "text", text: "[Officiële normeringsbron]" }, sourceContentPart(normingSource));
      const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + LOVABLE_API_KEY },
        body: JSON.stringify({
          model: MODEL,
          messages: [
            { role: "system", content: "Je bent een uiterst nauwkeurige, neutrale CE-corrector. Volg uitsluitend het officiële correctievoorschrift. Output uitsluitend geldig JSON. Geef geen coulance buiten het voorschrift en trek geen punten dubbel af." },
            { role: "user", content: contentParts },
          ],
          response_format: { type: "json_object" },
          stream: false,
        }),
      });
      if (response.status === 429) return json({ error: "De AI is tijdelijk druk. Probeer het zo opnieuw." }, 429);
      if (response.status === 402) return json({ error: "De AI-tegoedlimiet is bereikt." }, 402);
      if (!response.ok) {
        console.error("exam-coach grade gateway:", response.status, (await response.text()).slice(0, 500));
        return json({ error: "Het examen kon niet worden nagekeken." }, 502);
      }
      const result = await response.json();
      let payload: any;
      try { payload = parseJson(result.choices?.[0]?.message?.content || "{}"); }
      catch { return json({ error: "De AI gaf geen controleerbaar eindresultaat." }, 502); }
      const returned = new Map<string, any>((Array.isArray(payload.results) ? payload.results : []).map((item: any) => [String(item.id), item]));
      const grades = examItems.map((item: any) => {
        const row = returned.get(item.id);
        const max = item.known_max_points ?? (row?.max_points !== null && row?.max_points !== undefined && Number.isFinite(Number(row.max_points)) ? Number(row.max_points) : null);
        const score = item.answer.trim() === ""
          ? 0
          : row && row.score !== null && row.score !== undefined && Number.isFinite(Number(row.score))
            ? Number(row.score)
            : null;
        const valid = max !== null && Number.isFinite(Number(max)) && Number(max) > 0
          && score !== null && Number(score) >= 0 && Number(score) <= Number(max);
        return {
          id: item.id,
          score: valid ? Number(score) : null,
          max_points: max,
          feedback: String(row?.feedback || (valid ? "" : "Geen betrouwbare puntentoekenning mogelijk voor dit onderdeel.")).slice(0, 1200),
          confidence: ["hoog", "gemiddeld", "laag"].includes(row?.confidence) ? row.confidence : "laag",
        };
      });
      const complete = grades.every((row: any) => row.score !== null && row.max_points !== null);
      const earned = grades.reduce((sum: number, row: any) => sum + (row.score ?? 0), 0);
      const maximum = grades.reduce((sum: number, row: any) => sum + (row.max_points ?? 0), 0);
      const parsedNTerm = payload.n_term !== null && payload.n_term !== undefined && payload.n_term !== ""
        ? Number(payload.n_term) : NaN;
      const evidence = String(payload.n_term_evidence || "").replace(/,/g, ".");
      const evidenceMatch = evidence.match(/n[\s-]?term[^0-9]{0,30}([0-2](?:\.[0-9])?)/i);
      const evidenceValue = evidenceMatch ? Number(evidenceMatch[1]) : NaN;
      const officialNTerm = normingSource && Number.isFinite(parsedNTerm)
        && parsedNTerm >= 0 && parsedNTerm <= 2
        && Number.isFinite(evidenceValue) && Math.abs(evidenceValue - parsedNTerm) < 0.001
        ? parsedNTerm : null;
      const usedStandardFallback = officialNTerm === null && body.use_standard_n_term === true;
      const nTerm = officialNTerm ?? (usedStandardFallback ? 1 : null);
      const grade = complete && maximum > 0 && nTerm !== null ? calculateCeGrade(earned, maximum, nTerm) : null;
      return json({
        results: grades,
        complete,
        earned_points: earned,
        total_points: maximum,
        n_term: nTerm,
        grade,
        norming_note: String(payload.norming_note || (usedStandardFallback
          ? "Geen officiële N-term gevonden. Er is voorlopig N=1,0 toegepast; dit cijfer is indicatief en niet de officiële normering van dit examen."
          : nTerm === null
            ? "De officiële N-term kon niet worden vastgesteld. Het puntentotaal is wel berekend; er wordt geen officieel genormeerd cijfer verzonnen."
            : "Cijfer berekend volgens de officiële CE-normeringsformule inclusief grensrelaties.")),
        grade_basis: usedStandardFallback ? "standard_fallback" : "official_norming",
        source_note: "AI-nakijking op basis van het officiële correctievoorschrift; controleer bij twijfel altijd het originele voorschrift.",
      });
    }

    let task: string;
    if (mode === "find") {
      task = [
        "DOEL: haal bestaande, genummerde examenvragen uit de aangeleverde originele examenopgave.",
        "De leerling wil een oefenmix over: " + (topic || "een representatieve mix van de inhoud van dit examen") + ".",
        topic ? "Neem uitsluitend vraagonderdelen op die aantoonbaar dit onderwerp/deze deelvaardigheid toetsen. Gebruik geen opgaven uit andere thema's om de lijst aan te vullen; geef liever minder of nul resultaten." : "Bij een volledig examen: neem alle vraagonderdelen uit het volledige examen op.",
        "Bekijk de volledige vraag-PDF/bron en gebruik indien aanwezig het officiële correctievoorschrift.",
        "Geef uitsluitend vraagonderdelen terug die aantoonbaar in de aangeleverde bron staan. Verzin, herschrijf of genereer GEEN examenvragen.",
        "Gebruik de exacte vraag- en deelvraagnummering zoals in de bron (bijv. 4, 4a, 4b).",
        "Geef per gevonden vraag een korte eigen label/titel, het relevante onderwerp, maximumscore als die letterlijk uit de bron of correctievoorschrift blijkt, en paginanummer als dat betrouwbaar zichtbaar is.",
        "Sla een item over als het vraagnummer of de koppeling met het onderwerp niet zeker is. Verzin geen paginanummers of punten.",
        "Antwoord als JSON: {\"questions\":[{\"number\":\"4a\",\"title\":\"...\",\"domain\":\"...\",\"max_points\":2|null,\"page\":12|null,\"crop\":{\"x\":0,\"y\":0,\"width\":1000,\"height\":500}|null,\"reason\":\"...\"}],\"note\":\"...\",\"duration_minutes\":180|null,\"total_max_points\":80|null}. Geef crop alleen als de begrenzing van dit vraagonderdeel duidelijk herkenbaar is; gebruik genormaliseerde coordinaten 0-1000 op de pagina, met wat witruimte rondom de volledige opgave inclusief figuren/tabellen. Anders null.",
        topic ? "Neem alle gevonden vraagonderdelen van uitsluitend dit gekozen onderwerp/deze deelvaardigheid op." : "Haal alle vraagonderdelen uit het volledige examen, niet slechts een selectie. Maximaal 120 vraagonderdelen.",
        topic ? "Examenduur en totaal aantal scorepunten hoeven bij gerichte oefening niet te worden vastgesteld." : "Lees de officiële examenduur UITSLUITEND van het officiële voorblad. Controleer ook het afzonderlijk meegegeven 'alles in één'-bundelbestand als dat aanwezig is; de losse opgaven-PDF kan het voorblad missen. Herken zowel tekst als begin-/eindtijden. Als er bijvoorbeeld '13.30–16.30 uur' of '13:30 uur tot 16:30 uur' staat, bereken exact 180 minuten. Herken ook 'Examenduur: 2,5 uur', '150 minuten' en 'Je hebt drie uur de tijd'. Geef uitsluitend een expliciet uit de officiële bron afleidbare duur terug. Als het voorblad ontbreekt of de duur niet letterlijk leesbaar is, geef null; nooit gokken.",
        "Geef bij elk onderdeel de exacte maximumscore uit het officiële correctievoorschrift, ook wanneer het 0 is; verzin niets.",
         "Bereken total_max_points door de officiële maximumscores van alle gevonden vraagonderdelen op te tellen en controleer dit met het officiële correctievoorschrift. Als niet alle onderdelen of maximumscores betrouwbaar zijn vast te stellen, geef null.",
        "Antwoord JSON met extra velden duration_minutes:number|null en total_max_points:number|null.",
      ].join("\n");
    } else if (mode === "explain") {
      task = [
        "Je bent Grutto's vakdocent. Leg uitsluitend deze BESTAANDE examenopgave uit; genereer geen enkele nieuwe vraag.",
        "Opgave: " + (questionNumber || "niet opgegeven") + (questionTitle ? " — " + questionTitle : "") + ".",
        "Vraag van de leerling: " + String(body.student_question || "").slice(0, 4000),
        "Gebruik de originele vraag en eventuele antwoordbron. Leg concepten en oplossingsstappen uit in eigen woorden.",
        "Geef geen cijfer, punten, officiële beoordelingscriteria of verzonnen correctievoorschrift.",
        "Gebruik in je JSON exact deze veldnamen: score (null), max_points (null), verdict, criteria (lege array), explanation, next_step, confidence en source_note.",
      ].join("\n");
    } else {
      task = [
        "Je bent Grutto's vakdocent en beoordelaar voor een BESTAANDE vraag uit een Nederlands centraal examen.",
        "Gebruik de oorspronkelijke examenvraag en het meegegeven uitwerkingenmodel/correctievoorschrift. Bij een officieel CE-correctievoorschrift volg je de officiële scorepunten exact. Bij een inhoudelijk uitwerkingenmodel van een vaksite vergelijk je de redenering stap voor stap met dat model en geef je een transparante AI-inschatting op een schaal van 0 tot 10 (max_points=10), tenzij het model zelf expliciete scorepunten bevat. Noem zo'n inschatting nooit een officiële CE-score.",
        "Dit is de echte vraag: " + (questionNumber || "niet opgegeven") + (questionTitle ? " — " + questionTitle : "") + ".",
        studentAnswerImage
          ? "De leerling heeft een foto van het handgeschreven antwoord meegestuurd. Lees de volledige foto zorgvuldig, inclusief tussenstappen, berekeningen, symbolen, eenheden en eventuele tekeningen. Beoordeel alleen wat daadwerkelijk leesbaar op de foto staat; vul onleesbare delen niet zelf in. Als de foto onvoldoende leesbaar is, zeg dat duidelijk en geef geen verzonnen punten."
          : "Beoordeel het antwoord van de leerling: " + (studentAnswer || "(geen antwoord opgegeven)") + ".",
        "Als een officieel correctievoorschrift aanwezig is: gebruik uitsluitend de daarin genoemde scorepunten en criteria. Als alleen een vakinhoudelijk uitwerkingenmodel aanwezig is: beoordeel inhoudelijke juistheid, volledigheid, redenering en relevante tussenstappen neutraal aan de hand van dat model; geef een AI-inschatting op 10 punten (max_points=10) wanneer geen expliciete puntenschaal bestaat. Als geen uitwerkingenmodel of correctievoorschrift beschikbaar is, zet score en max_points op null.",
        "Leg de oplossingsstappen uit in eigen woorden. Maak precies duidelijk welke onderdelen overeenkomen met het model, welke ontbreken of onjuist zijn en waarom. Wees neutraal: accepteer inhoudelijk equivalente formuleringen en rekenfouten alleen volgens de beoordelingsregels.",
        "Beantwoord ook deze vraag van de leerling als die is ingevuld: " + String(body.student_question || "").slice(0, 4000) + ".",
        "Maak geen nieuwe examenvragen en geef geen alternatieve, verzonnen vraagstellingen.",
        "Gebruik Nederlandse vaktaal. Wees precies, constructief en niet te streng bij inhoudelijk equivalente formuleringen die het officiële voorschrift toestaat.",
        "Antwoord als JSON: {\"score\":number|null,\"max_points\":number|null,\"verdict\":\"...\",\"criteria\":[{\"criterion\":\"...\",\"earned\":number|null,\"available\":number|null,\"feedback\":\"...\"}],\"explanation\":\"...\",\"next_step\":\"...\",\"confidence\":\"hoog|gemiddeld|laag\",\"source_note\":\"...\"}. Bij een gewoon uitwerkingenmodel zonder puntenschema is max_points exact 10.",
      ].join("\n");
    }

    task = task + "\n\n" + FORMULA_OUTPUT_GUIDANCE;
    const contentParts: any[] = [{ type: "text", text: task }, sourceContentPart(questionSource)];
    if (durationSource) {
      contentParts.push({
        type: "text",
        text: "EXTRA OFFICIEEL EXAMENBUNDELBESTAND: gebruik dit uitsluitend om de examenduur op het voorblad te controleren. Haal de vragen uitsluitend uit het hierboven genoemde opgavenbestand.",
      });
      contentParts.push(sourceContentPart(durationSource));
    }
    if (markingSource) contentParts.push(sourceContentPart(markingSource));
    if (mode === "review" && studentAnswerImage) {
      contentParts.push({
        type: "text",
        text: "FOTO VAN HET ANTWOORD VAN DE LEERLING: beoordeel de handgeschreven uitwerking in de volgende afbeelding volgens hetzelfde officiële correctievoorschrift of uitwerkingenmodel. Neem ook zichtbare tussenstappen mee.",
      });
      contentParts.push({
        type: "image_url",
        image_url: { url: studentAnswerImage },
      });
    }
    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + LOVABLE_API_KEY },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: "Je werkt uitsluitend met aangeleverde originele examenbestanden. Examenvragen mogen nooit door jou worden opgesteld, aangevuld of verzonnen. Als iets niet in de bron staat, zeg dat eerlijk. Bewaar de vraagnummering en herkomst. Output uitsluitend geldig JSON." },
          { role: "user", content: contentParts },
        ],
        response_format: { type: "json_object" },
        stream: false,
      }),
    });
    if (response.status === 429) return json({ error: "De AI is tijdelijk druk. Probeer het zo opnieuw." }, 429);
    if (response.status === 402) return json({ error: "De AI-tegoedlimiet is bereikt." }, 402);
    if (!response.ok) {
      const detail = await response.text();
      console.error("exam-coach gateway:", response.status, detail.slice(0, 500));
      return json({ error: "De AI kon de examenbron niet analyseren." }, 502);
    }
    const result = await response.json();
    const raw = result.choices?.[0]?.message?.content || "{}";
    let payload: any;
    try { payload = parseJson(raw); }
    catch { return json({ error: "De AI gaf geen controleerbaar antwoord. Probeer de bron opnieuw." }, 502); }

    if (mode === "find") {
      const hasVerifiedMarking = Boolean(markingSource);
      const questions = Array.isArray(payload.questions) ? payload.questions
        .filter((item: any) => item && typeof item.number === "string" && item.number.length <= 30)
        .slice(0, 120).map((item: any) => ({
          number: item.number,
          title: String(item.title || "Examenvraag " + item.number).slice(0, 160),
          domain: String(item.domain || topic || "").slice(0, 160),
          max_points: hasVerifiedMarking && item.max_points !== null && item.max_points !== undefined && Number.isFinite(Number(item.max_points)) ? Number(item.max_points) : null,
          page: item.page !== null && item.page !== undefined && Number.isFinite(Number(item.page)) ? Number(item.page) : null,
          crop: item.crop && [item.crop.x, item.crop.y, item.crop.width, item.crop.height].every((value: any) => Number.isFinite(Number(value))) && Number(item.crop.width) > 0 && Number(item.crop.height) > 0
            ? { x: Number(item.crop.x), y: Number(item.crop.y), width: Number(item.crop.width), height: Number(item.crop.height) }
            : null,
          reason: String(item.reason || "").slice(0, 500),
          score_basis: hasVerifiedMarking ? (["alleexamens.nl", "examenblad.nl"].some((host) => new URL(resolvedMarkingUrl).hostname === host || new URL(resolvedMarkingUrl).hostname.endsWith("." + host)) ? "official" : "worked_solution") : "none",
        })) : [];
      const duration = Number(payload.duration_minutes);
      return json({
        questions, note: String(payload.note || ""), source_url: questionUrl, marking_url: resolvedMarkingUrl || null,
        duration_minutes: Number.isFinite(duration) && duration >= 45 && duration <= 300 ? duration : null,
        total_max_points: payload.total_max_points !== null && payload.total_max_points !== undefined && payload.total_max_points !== ""
          && Number.isFinite(Number(payload.total_max_points)) ? Number(payload.total_max_points) : null,
      });
    }
    const officialMarkingSource = resolvedMarkingUrl ? ["alleexamens.nl", "examenblad.nl"].some((host) => new URL(resolvedMarkingUrl).hostname === host || new URL(resolvedMarkingUrl).hostname.endsWith("." + host)) : false;
    const hasEmbeddedModelAnswer = questionSource.kind === "text"
      && /uitwerking|modelantwoord|antwoordmodel|correcte uitwerking|oplossing stap/i.test(String(questionSource.text || ""));
    const hasModelAnswer = Boolean(markingSource) || hasEmbeddedModelAnswer;
    const scoreAllowed = mode === "review" && hasModelAnswer
      && payload.score !== null && payload.score !== undefined && Number.isFinite(Number(payload.score))
      && payload.max_points !== null && payload.max_points !== undefined && Number.isFinite(Number(payload.max_points))
      && Number(payload.max_points) > 0 && Number(payload.score) >= 0 && Number(payload.score) <= Number(payload.max_points);
    return json({
      score: scoreAllowed ? Number(payload.score) : null,
      max_points: scoreAllowed ? Number(payload.max_points) : null,
      score_basis: scoreAllowed ? (officialMarkingSource ? "official" : "worked_solution") : "none",
      verdict: String(payload.verdict || ""),
      criteria: Array.isArray(payload.criteria) ? payload.criteria.slice(0, 12) : [],
      explanation: String(payload.explanation || ""),
      next_step: String(payload.next_step || ""),
      confidence: ["hoog", "gemiddeld", "laag"].includes(payload.confidence) ? payload.confidence : "laag",
      source_note: String(payload.source_note || (!hasModelAnswer ? "Er is geen uitwerkingenmodel of correctievoorschrift gevonden. Daarom wordt geen puntenscore verzonnen." : officialMarkingSource ? "Beoordeeld aan de hand van het officiële correctievoorschrift." : "AI-inschatting op basis van het beschikbare uitwerkingenmodel; dit is geen officiële CE-score.")),
      source_url: questionUrl,
      marking_url: resolvedMarkingUrl || null,
    });
  } catch (error) {
    console.error("exam-coach:", error);
    return json({ error: error instanceof Error ? error.message : "De examenopgave kon niet worden verwerkt." }, 400);
  }
});
