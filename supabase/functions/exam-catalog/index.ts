// deno-lint-ignore-file no-explicit-any
import { selectCompletePapers } from "./catalog.ts";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

const BIOLOGY_THEMES: Record<string, string[]> = {
  VWO: ["Bloedsomloop", "Gaswisseling", "Uitscheiding", "Zenuwstelsel", "Zintuigen", "Hormonen", "Voeding en vertering", "Afweer", "Ecologie", "Erfelijkheid", "DNA", "Evolutie", "Fotosynthese", "Energie", "Kringlopen", "Mens & Milieu"],
  HAVO: ["Stofwisseling", "DNA", "Mens en Milieu", "Stikstofkringloop", "Voeding en Vertering", "Bloedsomloop", "Gaswisseling", "Uitscheiding", "Bescherming & Afweer"],
};

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUBJECT_SLUGS: Record<string, string> = {
  "Aardrijkskunde": "Aardrijkskunde",
  "Bedrijfseconomie": "Bedrijfseconomie",
  "Biologie": "Biologie",
  "Duits": "Duits",
  "Economie": "Economie",
  "Engels": "Engels",
  "Filosofie": "Filosofie",
  "Frans": "Frans",
  "Geschiedenis": "Geschiedenis",
  "Grieks": "Grieks",
  "Latijn": "Latijn",
  "Maatschappijwetenschappen": "Maatschappijwetenschappen",
  "Natuurkunde": "Natuurkunde",
  "Nederlands": "Nederlands",
  "Scheikunde": "Scheikunde",
  "Spaans": "Spaans",
  "Wiskunde A": "Wiskunde-A",
  "Wiskunde B": "Wiskunde-B",
  "Wiskunde C": "Wiskunde-C",
};

function textOnly(value: string): string {
  return value.replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ").trim();
}

function safeUrl(href: string, base: string): string | null {
  try {
    const url = new URL(href.replace(/&amp;/gi, "&"), base);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    if (!(host === "alleexamens.nl" || host.endsWith(".alleexamens.nl")
      || host === "examenblad.nl" || host.endsWith(".examenblad.nl")
      || host === "biologiepagina.nl" || host.endsWith(".biologiepagina.nl")
      || host === "natuurkundeuitgelegd.nl" || host.endsWith(".natuurkundeuitgelegd.nl"))) return null;
    return url.toString();
  } catch { return null; }
}

async function fetchPage(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: { "User-Agent": "GruttoExamTrainer/1.0 (+https://grutto.app)", "Accept": "text/html" },
    redirect: "follow",
  });
  const finalHost = new URL(response.url || url).hostname.toLowerCase();
  if (!response.ok || !(finalHost === "alleexamens.nl" || finalHost.endsWith(".alleexamens.nl")
    || finalHost === "examenblad.nl" || finalHost.endsWith(".examenblad.nl")
    || finalHost === "biologiepagina.nl" || finalHost.endsWith(".biologiepagina.nl")
    || finalHost === "natuurkundeuitgelegd.nl" || finalHost.endsWith(".natuurkundeuitgelegd.nl"))) {
    throw new Error("Bron tijdelijk niet beschikbaar: " + url);
  }
  return (await response.text()).slice(0, 7_000_000);
}


function normalizeOfficialLabel(value: string): string {
  return textOnly(value)
    .replace(/\u00ad/g, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("nl-NL");
}

function officialSubjectLabel(subject: string): string {
  const aliases: Record<string, string> = {
    "Grieks": "Griekse taal en cultuur",
    "Latijn": "Latijnse taal en cultuur",
  };
  return aliases[subject] || subject;
}

function findOfficialSubjectPage(rosterHtml: string, rosterUrl: string, level: string, subject: string): string | null {
  const expected = normalizeOfficialLabel(officialSubjectLabel(subject) + " " + level);
  const anchors = [...rosterHtml.matchAll(/<a\b[^>]*href\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>([\s\S]*?)<\/a>/gi)];
  for (const anchor of anchors) {
    const label = normalizeOfficialLabel(anchor[3] || "");
    if (label !== expected) continue;
    return safeUrl(anchor[1] || anchor[2] || "", rosterUrl);
  }
  return null;
}

function officialTimevakNumber(period: string): 1 | 2 | null {
  const match = normalizeOfficialLabel(period).match(/(?:tijdvak|cse)\s*(ii|i|2|1)\b/);
  if (!match) return null;
  return match[1] === "ii" || match[1] === "2" ? 2 : 1;
}

function durationFromOfficialTimevak(pageHtml: string, timevak: 1 | 2): number | null {
  const clean = normalizeOfficialLabel(pageHtml)
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/(\d{1,2})\s*:\s*(\d{2})/g, "$1:$2");
  const heading = "cse " + timevak + "e tijdvak";
  const start = clean.indexOf(heading);
  if (start < 0) return null;
  const nextHeading = clean.indexOf("cse ", start + heading.length);
  const section = clean.slice(start, nextHeading >= 0 ? nextHeading : start + 1400);
  const match = section.match(/\b(\d{1,2}):(\d{2})\s*(?:-|tot)\s*(\d{1,2}):(\d{2})\b/);
  if (!match) return null;
  const startMinutes = Number(match[1]) * 60 + Number(match[2]);
  const endMinutes = Number(match[3]) * 60 + Number(match[4]);
  const duration = endMinutes - startMinutes;
  return duration >= 45 && duration <= 300 ? duration : null;
}

const officialSubjectPageCache = new Map<string, Promise<{ url: string; html: string } | null>>();

async function loadOfficialSubjectPage(year: number, level: string, subject: string) {
  const key = [year, level, subject].join("|");
  let pending = officialSubjectPageCache.get(key);
  if (!pending) {
    pending = (async () => {
      const rosterUrl = "https://www.examenblad.nl/" + year + "/examenrooster";
      const rosterHtml = await fetchPage(rosterUrl);
      const subjectUrl = findOfficialSubjectPage(rosterHtml, rosterUrl, level, subject);
      if (!subjectUrl) return null;
      const html = await fetchPage(subjectUrl);
      return { url: subjectUrl, html };
    })();
    officialSubjectPageCache.set(key, pending);
    pending.catch(() => {
      if (officialSubjectPageCache.get(key) === pending) officialSubjectPageCache.delete(key);
    });
  }
  return pending;
}

async function resolveOfficialExamDuration(paper: any): Promise<{ duration_minutes: number | null; duration_source_url: string | null }> {
  const year = Number(paper.exam_year);
  const timevak = officialTimevakNumber(String(paper.period || ""));
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || !timevak) {
    return { duration_minutes: null, duration_source_url: null };
  }
  try {
    const officialPage = await loadOfficialSubjectPage(year, String(paper.level), String(paper.subject));
    if (!officialPage) {
      console.warn("Geen officiële Examenblad-vakpagina gevonden:", year, paper.level, paper.subject);
      return { duration_minutes: null, duration_source_url: null };
    }
    const duration = durationFromOfficialTimevak(officialPage.html, timevak);
    if (!duration) {
      console.warn("Geen officiële examenduur gevonden op Examenblad:", year, paper.level, paper.subject, paper.period);
    }
    return { duration_minutes: duration, duration_source_url: officialPage.url };
  } catch (error) {
    console.warn("Officieel Examenblad-rooster niet beschikbaar:", year, paper.level, paper.subject, error);
    return { duration_minutes: null, duration_source_url: null };
  }
}

function parseAlleExamens(html: string, level: string, subject: string, pageUrl: string) {
  const headings = [...html.matchAll(/<h[1-5][^>]*>([\s\S]*?)<\/h[1-5]>/gi)]
    .map((match) => ({ index: match.index ?? 0, label: textOnly(match[1]) }));
  const anchors = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  const grouped = new Map<string, any>();
  let headingIndex = 0;
  let currentYear = 0;
  let currentPeriod = "";
  for (const anchor of anchors) {
    const position = anchor.index ?? 0;
    while (headingIndex < headings.length && headings[headingIndex].index < position) {
      const label = headings[headingIndex].label;
      const match = label.match(/(20\d{2})\s*[-–]?\s*(?:tijdvak|tv)\s*([ivx123]+)/i);
      if (match) {
        currentYear = Number(match[1]);
        currentPeriod = "Tijdvak " + match[2].toUpperCase();
      }
      headingIndex += 1;
    }
    const label = textOnly(anchor[2]);
    const normalized = label.toLowerCase();
    let kind = "";
    if (/opgaven/.test(normalized)) kind = "questions";
    else if (/correctie|antwoorden/.test(normalized)) kind = "marking";
    else if (/uitwerkbijlage|bijlage/.test(normalized)) kind = "appendix";
    else if (/normering|omzettingstabel/.test(normalized)) kind = "norming";
    else if (/alles in één|alles in een/.test(normalized)) kind = "bundle";
    if (!kind) continue;
    const url = safeUrl(anchor[1], pageUrl);
    if (!url) continue;
    const key = currentYear + "|" + currentPeriod;
    const item = grouped.get(key) || {
      id: level.toLowerCase() + "-" + subject.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + key.replace(/[^a-z0-9]+/gi, "-"),
      level, subject, exam_year: currentYear || null, period: currentPeriod || "Onbekend tijdvak",
      source_name: "AlleExamens.nl", source_page_url: pageUrl,
      question_url: null, marking_url: null, appendix_url: null, norming_url: null, bundle_url: null,
    };
    if (kind === "questions" && !item.question_url) item.question_url = url;
    if (kind === "marking" && !item.marking_url) item.marking_url = url;
    if (kind === "appendix" && !item.appendix_url) item.appendix_url = url;
    if (kind === "norming" && !item.norming_url) item.norming_url = url;
    if (kind === "bundle" && !item.bundle_url) item.bundle_url = url;
    grouped.set(key, item);
  }
  return [...grouped.values()].filter((item) => item.question_url || item.bundle_url)
    .sort((a, b) => (b.exam_year || 0) - (a.exam_year || 0) || a.period.localeCompare(b.period));
}

function parseTopicAnchors(html: string, baseUrl: string, sourceName: string, subject: string, level: string, mode: "physics" | "biology") {
  const headings = [...html.matchAll(/<h[2-6][^>]*>([\s\S]*?)<\/h[2-6]>/gi)]
    .map((match) => ({ index: match.index ?? 0, label: textOnly(match[1]) }));
  const anchors = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  const items: any[] = [];
  let headingIndex = 0;
  let currentHeading = "";
  let currentSubtopic = "";
  for (const anchor of anchors) {
    const position = anchor.index ?? 0;
    while (headingIndex < headings.length && headings[headingIndex].index < position) {
      currentHeading = headings[headingIndex].label;
      currentSubtopic = "";
      headingIndex += 1;
    }
    const rawHref = anchor[1];
    const label = textOnly(anchor[2]);
    if (!label || !rawHref) continue;
    const url = safeUrl(rawHref, baseUrl);
    if (!url) continue;

    if (mode === "physics") {
      const parsed = new URL(url);
      const path = parsed.pathname.toLowerCase();
      const isLessonSubtopic = path.endsWith("/videolessen.php") && parsed.searchParams.has("video");
      const isExplicitTopic = path.endsWith("/examenopgaven.php")
        && (parsed.searchParams.has("onderwerp") || parsed.searchParams.has("vaardigheid"))
        && !parsed.searchParams.has("examenopgave");
      if (isLessonSubtopic || isExplicitTopic) {
        currentSubtopic = label;
        continue;
      }
      if (!/examenopgaven\.php\?examenopgave=/i.test(url)) continue;
      const levelMatch = label.match(/\(([hv])\)/i);
      const itemLevel = levelMatch ? (levelMatch[1].toLowerCase() === "h" ? "HAVO" : "VWO") : level;
      if (itemLevel !== level) continue;
      items.push({
        id: "natuurkundeuitgelegd-" + url.split("?")[1].replace(/[^a-z0-9]+/gi, "-") + "-" + (currentSubtopic || currentHeading).replace(/[^a-z0-9]+/gi, "-"),
        subject, level: itemLevel, title: label.replace(/\s*\([hv]\)\s*$/i, "").trim(),
        topic: currentSubtopic || currentHeading || "Natuurkunde",
        section: currentHeading || "Natuurkunde",
        source_name: sourceName, source_url: url, source_page_url: baseUrl, kind: "existing_exam_task",
      });
    } else {
      const path = new URL(url).pathname.toLowerCase();
      const isThematic = /toets|test|thema|examen/.test((label + " " + path).toLowerCase());
      if (!isThematic) continue;
      items.push({
        id: "biologiepagina-" + url.replace(/[^a-z0-9]+/gi, "-"),
        subject, level, title: label, topic: currentHeading || label,
        source_name: sourceName, source_url: url, source_page_url: baseUrl,
        kind: /examenvwo|examen\.htm/i.test(path) ? "exam_archive" : "topic_practice",
      });
    }
  }

  const deduped = new Map<string, any>();
  for (const item of items) {
    const key = item.source_url + "|" + (item.section || "") + "|" + (item.topic || "");
    if (!deduped.has(key)) deduped.set(key, item);
  }
  return [...deduped.values()].slice(0, mode === "physics" ? 1000 : 150);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const json = (body: any, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...CORS, "Content-Type": "application/json" },
  });

  try {
    const body = await req.json();
    const level = String(body.level || "").toUpperCase();
    const subject = String(body.subject || "").trim();
    if (!["HAVO", "VWO"].includes(level) || !SUBJECT_SLUGS[subject]) {
      return json({ error: "Kies een geldig havo- of vwo-vak." }, 400);
    }

    const slug = SUBJECT_SLUGS[subject];
    const archiveUrl = "https://www.alleexamens.nl/examens/" + level + "/" + slug + "/";
    const sources: any[] = [];
    let papers: any[] = [];
    let catalogWarning: string | null = null;

    try {
      const html = await fetchPage(archiveUrl);
      papers = parseAlleExamens(html, level, subject, archiveUrl);
      sources.push({ name: "AlleExamens.nl", url: archiveUrl, kind: "exam_archive" });
    } catch (error) {
      catalogWarning = "Het examenarchief kon nu niet worden opgehaald. Probeer het later opnieuw.";
      console.error("AlleExamens catalog error:", error);
    }

    let topicQuestions: any[] = [];
    let themeResources: any[] = [];

    if (subject === "Natuurkunde") {
      const indexUrl = "https://natuurkundeuitgelegd.nl/examenindex.php";
      try {
        const html = await fetchPage(indexUrl);
        topicQuestions = parseTopicAnchors(html, indexUrl, "NatuurkundeUitgelegd", subject, level, "physics");
        sources.push({ name: "NatuurkundeUitgelegd", url: indexUrl, kind: "topic_index" });
      } catch (error) {
        console.error("NatuurkundeUitgelegd index error:", error);
      }
    }

    if (subject === "Biologie") {
      const indexUrl = level === "VWO"
        ? "https://biologiepagina.nl/Vwo6/examenvwo.htm"
        : "https://biologiepagina.nl/Havo5/examen.htm";
      try {
        const html = await fetchPage(indexUrl);
        themeResources = parseTopicAnchors(html, indexUrl, "Biologiepagina", subject, level, "biology");
        sources.push({ name: "Biologiepagina", url: indexUrl, kind: "theme_and_exam_index" });
      } catch (error) {
        console.error("Biologiepagina index error:", error);
      }
      if (!themeResources.length) {
        themeResources = (BIOLOGY_THEMES[level] || []).map((topic) => ({
          id: "biologiepagina-" + level.toLowerCase() + "-" + topic.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          subject, level, title: topic, topic,
          source_name: "Biologiepagina", source_url: indexUrl,
          source_page_url: indexUrl, kind: "topic_index_fallback",
        }));
      }
    }

    const syllabusUrl = subject === "Biologie"
      ? "https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-" + level.toLowerCase() + "-2027-versie-2.pdf"
      : subject === "Natuurkunde"
        ? (level === "VWO"
          ? "https://www.examenblad.nl/system/files/exam-document/2025-10/syllabus-natuurkunde_vwo-2027_versie-2.pdf"
          : "https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-natuurkunde-havo-2027-versie-2.pdf")
        : "https://www.examenblad.nl/2027/" + level.toLowerCase() + "/vakken/";
    sources.push({ name: "Examenblad / CvTE 2027", url: syllabusUrl, kind: "official_syllabus" });

    const topicRows = [
      ...topicQuestions.flatMap((item) =>
        (item.topics?.length ? item.topics : [item.topic || item.title]).map((topic: any) => ({
          level, subject, topic, section: item.section || null, source_name: item.source_name,
          source_url: item.source_url, source_page_url: item.source_page_url, kind: item.kind,
        }))
      ),
      ...themeResources.map((item) => ({ level, subject, topic: item.title, section: item.topic || null, source_name: item.source_name, source_url: item.source_url, source_page_url: item.source_page_url, kind: item.kind })),
    ];
    if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY && topicRows.length) {
      try {
        const persisted = await fetch(SUPABASE_URL + "/rest/v1/exam_topics?on_conflict=level,subject,topic,source_url", {
          method: "POST",
          headers: {
            apikey: SUPABASE_SERVICE_ROLE_KEY,
            Authorization: "Bearer " + SUPABASE_SERVICE_ROLE_KEY,
            "Content-Type": "application/json",
            Prefer: "resolution=merge-duplicates",
          },
          body: JSON.stringify(topicRows),
        });
        if (!persisted.ok) console.error("Exam topics not persisted:", persisted.status, (await persisted.text()).slice(0, 300));
      } catch (error) { console.error("Exam topics persistence failed:", error); }
    }

    const selectedPapers = selectCompletePapers(papers);
    const officialPapers = await Promise.all(selectedPapers.map(async (paper) => ({
      ...paper,
      ...(await resolveOfficialExamDuration(paper)),
    })));

    return json({
      level, subject, papers: officialPapers,
      topic_questions: topicQuestions,
      theme_resources: themeResources,
      sources, warning: catalogWarning,
      synced_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("exam-catalog:", error);
    return json({ error: "De examenbank kon niet worden geladen." }, 500);
  }
});
