import { ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type SourcePayload =
  | { kind: "pdf"; data_url: string; name: string }
  | { kind: "text"; text: string; source_url: string };

const pdfCache = new Map<string, Promise<any>>();

function base64ToBytes(dataUrl: string) {
  const base64 = dataUrl.includes(",") ? dataUrl.slice(dataUrl.indexOf(",") + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function loadSource(url: string): Promise<SourcePayload> {
  const { data, error } = await supabase.functions.invoke("exam-coach", {
    body: { mode: "source-page", question_url: url },
  });
  if (error || data?.error) {
    throw new Error(data?.error || error?.message || "De opgave kon niet worden geladen.");
  }
  // Keep the original tolerant contract: non-PDF source responses are handled
  // as text by the duration reader, rather than blocking the training flow.
  return data as SourcePayload;
}

async function loadPdfDocument(url: string) {
  let pending = pdfCache.get(url);
  if (!pending) {
    pending = (async () => {
      const source = await loadSource(url);
      if (source.kind !== "pdf") return source;
      return getDocument({
        data: base64ToBytes(source.data_url),
        isOffscreenCanvasSupported: false,
        isImageDecoderSupported: false,
      }).promise;
    })();
    pdfCache.set(url, pending);
    pending.catch(() => pdfCache.delete(url));
  }
  return pending;
}

function parseOfficialDuration(text: string): number | null {
  // PDF text layers can split clock values into several adjacent text runs
  // (for example "13." + "30") and use typographic dash characters.
  const clean = text.toLocaleLowerCase("nl-NL")
    .replace(/[\u00a0\u202f]/g, " ")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/(\d{1,2})\s*[.:]\s*(\d{2})/g, "$1.$2")
    .replace(/\s+/g, " ")
    .replace(/,/g, ".");
  // Dutch CE covers commonly print the duration only as a sitting interval,
  // e.g. "13.30 - 16.30 uur". Calculate from those printed endpoints.
  const interval = clean.match(/\b(\d{1,2})[.:](\d{2})\s*(?:uur|u)?\s*(?:-|–|—|tot)\s*(\d{1,2})[.:](\d{2})(?:\s*(?:uur|u))?\b/);
  if (interval) {
    const start = Number(interval[1]) * 60 + Number(interval[2]);
    const end = Number(interval[3]) * 60 + Number(interval[4]);
    const duration = end - start;
    if (duration >= 45 && duration <= 300) return duration;
  }
  const hourInterval = clean.match(/\b(\d{1,2})\s*(?:uur)?\s*(?:-|–|—|tot)\s*(\d{1,2})\s*uur\b/);
  if (hourInterval) {
    const duration = (Number(hourInterval[2]) - Number(hourInterval[1])) * 60;
    if (duration >= 45 && duration <= 300) return duration;
  }
  const number = "(\\d{1,3}(?:\\.\\d+)?)";
  const durationToken = "(\\d{1,3}(?:\\.\\d+)?|een|anderhalf|twee|tweeënhalf|twee en een half|drie|vier)";
  const composite = clean.match(/(?:examenduur|(?:dit|het) examen\s+(?:duurt|neemt)|(?:je hebt|u hebt))\s*(\d{1,2})\s*uur\s*(?:en\s*)?(\d{1,2})\s*minuten/);
  if (composite) {
    const duration = Number(composite[1]) * 60 + Number(composite[2]);
    if (duration >= 45 && duration <= 300) return duration;
  }
  const toMinutes = (raw: string, unit: string) => {
    const words: Record<string, number> = {
      een: 1, anderhalf: 1.5, twee: 2, tweeënhalf: 2.5,
      "twee en een half": 2.5, drie: 3, vier: 4,
    };
    const value = words[raw] ?? Number(raw);
    if (!Number.isFinite(value)) return null;
    const minutes = /uur|uren|\bu\b|\bh\b/.test(unit) ? value * 60 : value;
    return minutes >= 45 && minutes <= 300 ? Math.round(minutes) : null;
  };
  const patterns: Array<{ regex: RegExp; unitGroup: number; valueGroup: number }> = [
    { regex: new RegExp("examenduur\\s*[:\\-]?\\s*" + number + "\\s*(uur|uren|u|minuten|min)\\b", "i"), valueGroup: 1, unitGroup: 2 },
    { regex: new RegExp("(?:dit|het) examen\\s+(?:duurt|neemt)\\s+" + number + "\\s*(uur|uren|minuten|min)\\b", "i"), valueGroup: 1, unitGroup: 2 },
    { regex: new RegExp("(?:je hebt|u hebt)\\s+(?:voor dit examen\\s+)?" + durationToken + "\\s+uur\\s+(?:de\\s+)?tijd", "i"), valueGroup: 1, unitGroup: 0 },
    { regex: new RegExp("voor dit examen.{0,90}?" + number + "\\s*(uur|uren|minuten|min)\\s+(?:de\\s+)?tijd", "i"), valueGroup: 1, unitGroup: 2 },
    { regex: new RegExp("(?:tijdsduur|duur)\\s*[:\\-]\\s*" + number + "\\s*(uur|uren|minuten|min)\\b", "i"), valueGroup: 1, unitGroup: 2 },
  ];
  for (const pattern of patterns) {
    const match = clean.match(pattern.regex);
    if (match) {
      const unit = pattern.unitGroup === 0 ? "uur" : match[pattern.unitGroup];
      const result = toMinutes(match[pattern.valueGroup], unit);
      if (result) return result;
    }
  }
  return null;
}

export async function readOfficialExamDuration(url: string): Promise<number | null> {
  try {
    const source = await loadPdfDocument(url);
    if (!(source as any).getPage) {
      return parseOfficialDuration((source as SourcePayload).text || "");
    }
    const pdf = source as any;
    if (!pdf.numPages) return null;
    // The selected exam PDF starts with its own cover. A small amount of
    // front matter may follow, so inspect the first three pages only; a timer
    // is still returned solely when an explicit official duration is printed.
    for (let pageNumber = 1; pageNumber <= Math.min(3, pdf.numPages); pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = (content.items || [])
        .map((item: any) => typeof item.str === "string" ? item.str : "")
        .filter(Boolean)
        .join(" ");
      const duration = parseOfficialDuration(text);
      if (duration) return duration;
    }
    return null;
  } catch (error) {
    console.warn("Kon de officiële examenduur niet uit het voorblad lezen:", error);
    return null;
  }
}

/**
 * Original Examentrainer source viewer.
 *
 * The first working implementation displayed the official source URL directly
 * in an iframe. Keep that simple path: do not download/repackage the PDF through
 * exam-coach, do not require a source-page Edge Function mode, and do not render
 * screenshots. The separate link remains available when a source blocks framing.
 */
export function ExamSourcePreview({ url, page, number }: {
  url: string;
  page: number | null;
  number: string;
  crop?: { x: number; y: number; width: number; height: number } | null;
}) {
  const sourceUrl = (() => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:") return "";
      if (page && /\\.pdf$/i.test(parsed.pathname)) {
        parsed.hash = "page=" + Math.max(1, Number(page));
      }
      return parsed.toString();
    } catch {
      return "";
    }
  })();

  return (
    <div className="flex h-full min-h-[420px] flex-col overflow-hidden rounded-xl border bg-muted/20">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b bg-background/80 px-3 py-2 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">Oorspronkelijke examenbron · vraag {number}</span>
        {sourceUrl && (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 font-medium text-foreground hover:underline"
          >
            Open origineel <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
      {sourceUrl ? (
        <iframe
          title={"Originele examenvraag " + number}
          src={sourceUrl}
          className="min-h-[420px] w-full flex-1 bg-white"
        />
      ) : (
        <div className="p-4 text-sm text-muted-foreground">
          De officiële bronlink is ongeldig. Open de examenbron opnieuw vanuit het overzicht.
        </div>
      )}
    </div>
  );
}
