import { ExternalLink } from "lucide-react";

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
