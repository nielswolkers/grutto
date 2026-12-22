function textOnly(value: string): string {
  return value
    .replace(/<script[\\s\\S]*?<\\/script>/gi, " ")
    .replace(/<style[\\s\\S]*?<\\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\\d+);/g, (_match, value) => String.fromCharCode(Number(value)))
    .replace(/&#x([\\da-f]+);/gi, (_match, value) => String.fromCharCode(parseInt(value, 16)))
    .replace(/\\s+/g, " ")
    .trim();
}

export function normalizeOfficialLabel(value: string): string {
  return textOnly(value)
    .replace(/\\u00ad/g, "")
    .normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .replace(/\\s+/g, " ")
    .trim()
    .toLocaleLowerCase("nl-NL");
}

function safeOfficialUrl(href: string, baseUrl: string): string | null {
  try {
    const url = new URL(href.replace(/&amp;/gi, "&"), baseUrl);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || !(host === "examenblad.nl" || host.endsWith(".examenblad.nl"))) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function expectedOfficialSubjectLabel(subject: string, level: string): string {
  const aliases: Record<string, string> = {
    Grieks: "Griekse taal en cultuur",
    Latijn: "Latijnse taal en cultuur",
  };
  return normalizeOfficialLabel((aliases[subject] || subject) + " " + level);
}

/** Finds an exact subject page link on an official Examenblad index or category page. */
export function findOfficialSubjectPage(
  pageHtml: string,
  pageUrl: string,
  level: string,
  subject: string,
): string | null {
  const expected = expectedOfficialSubjectLabel(subject, level);
  const anchors = [...pageHtml.matchAll(/<a\\b[^>]*href\\s*=\\s*(?:"([^"]+)"|'([^']+)')[^>]*>([\\s\\S]*?)<\\/a>/gi)];
  for (const anchor of anchors) {
    if (normalizeOfficialLabel(anchor[3] || "") !== expected) continue;
    const url = safeOfficialUrl(anchor[1] || anchor[2] || "", pageUrl);
    if (url) return url;
  }
  return null;
}

/** Returns official Examenblad subject-category pages linked from /{year}/{level}/vakken. */
export function findOfficialCategoryPages(
  indexHtml: string,
  indexUrl: string,
  year: number,
  level: string,
): string[] {
  const prefix = `/${year}/${level.toLowerCase()}/vakken/`;
  const anchors = [...indexHtml.matchAll(/<a\\b[^>]*href\\s*=\\s*(?:"([^"]+)"|'([^']+)')[^>]*>/gi)];
  const urls = anchors
    .map((anchor) => safeOfficialUrl(anchor[1] || anchor[2] || "", indexUrl))
    .filter((url): url is string => Boolean(url))
    .filter((url) => {
      const parsed = new URL(url);
      return parsed.pathname.toLowerCase().startsWith(prefix)
        && parsed.pathname.replace(/\\/$/, "").toLowerCase() !== prefix.slice(0, -1);
    });
  return [...new Set(urls)];
}

/** Reads the official start/end time for a requested CSE time slot. */
export function durationFromOfficialTimevak(pageHtml: string, timevak: 1 | 2): number | null {
  const clean = normalizeOfficialLabel(pageHtml)
    .replace(/[\\u2010-\\u2015\\u2212]/g, "-")
    .replace(/\\b(\\d{1,2})\\.(\\d{2})\\b/g, "$1:$2");

  const headings = [...clean.matchAll(/\\bcse\\s+(1e|2e|i{1,2}|[12])\\s+tijdvak\\b/g)]
    .map((match) => ({
      index: match.index ?? 0,
      number: /^(?:2e|ii|2)$/.test(match[1]) ? 2 : 1,
    }));
  const targetIndex = headings.findIndex((heading) => heading.number === timevak);
  if (targetIndex < 0) return null;

  const start = headings[targetIndex].index;
  const next = headings[targetIndex + 1]?.index;
  const section = clean.slice(start, next ?? start + 3000);
  const match = section.match(/\\b(\\d{1,2}):([0-5]\\d)\\s*(?:uur\\s*)?(?:-|tot)\\s*(\\d{1,2}):([0-5]\\d)\\b/i);
  if (!match) return null;

  const startMinutes = Number(match[1]) * 60 + Number(match[2]);
  const endMinutes = Number(match[3]) * 60 + Number(match[4]);
  const duration = endMinutes - startMinutes;
  return duration >= 45 && duration <= 300 ? duration : null;
}
