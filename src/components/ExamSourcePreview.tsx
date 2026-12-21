import { useEffect, useRef, useState } from "react";
import { Loader2, RotateCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type SourcePayload = { kind: "pdf"; data_url: string; name: string } | { kind: "text"; text: string; source_url: string };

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
  if (error || data?.error) throw new Error(data?.error || error?.message || "De opgave kon niet worden geladen.");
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
        // Force PDF.js to use its standard canvas/image decode pipeline.
        // This avoids browser ImageDecoder/OffscreenCanvas paths that can render
        // some embedded exam-page images as blank surfaces.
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
  const clean = text.toLocaleLowerCase("nl-NL").replace(/\s+/g, " ").replace(/,/g, ".");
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
    // Some official PDFs insert an untitled cover or divider page. Read the
    // first three pages, but accept a duration only when it is explicitly
    // printed in that official front matter.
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

export function ExamSourcePreview({ url, page, crop, number }: {
  url: string;
  page: number | null;
  number: string;
  crop?: { x: number; y: number; width: number; height: number } | null;
}) {
  const previewRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [textSource, setTextSource] = useState("");
  const [imageSource, setImageSource] = useState("");
  const [pageCount, setPageCount] = useState(0);
  const [displayPageNumber, setDisplayPageNumber] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    setTextSource("");
    setImageSource("");
    setPageCount(0);
    setDisplayPageNumber(0);

    const render = async () => {
      try {
        const loadedSource = await loadPdfDocument(url);
        if (cancelled) return;
        if (!(loadedSource as any).getPage) {
          setTextSource((loadedSource as SourcePayload).text || "");
          setLoading(false);
          return;
        }
        const pdf = loadedSource as any;
        const total = Number(pdf.numPages || 1);
        setPageCount(total);
        const pageNumber = Math.max(1, Math.min(total, Number(page || 1)));
        const availableWidth = Math.max(320, previewRef.current?.clientWidth || 900);
        const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
        const renderPageCanvas = async (pdfPage: any) => {
          const base = pdfPage.getViewport({ scale: 1 });
          const cssScale = Math.min(1.55, (availableWidth - 28) / base.width);
          const viewport = pdfPage.getViewport({ scale: cssScale * pixelRatio });
          const pageCanvas = window.document.createElement("canvas");
          pageCanvas.width = Math.ceil(viewport.width);
          pageCanvas.height = Math.ceil(viewport.height);
          const pageContext = pageCanvas.getContext("2d", { alpha: false });
          if (!pageContext) throw new Error("De examenpagina kan niet worden voorbereid.");
          pageContext.fillStyle = "#ffffff";
          pageContext.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          await pdfPage.render({
            canvasContext: pageContext,
            viewport,
            background: "#ffffff",
          }).promise;
          return pageCanvas;
        };

        // AI can confuse printed page numbers with PDF indices. If the selected
        // page is almost blank, render adjacent pages and select the readable one.
        let resolvedPageNumber = pageNumber;
        let pdfPage = await pdf.getPage(resolvedPageNumber);
        let pageCanvas = await renderPageCanvas(pdfPage);
        const sampleCanvas = window.document.createElement("canvas");
        sampleCanvas.width = 128;
        sampleCanvas.height = 128;
        const sampleContext = sampleCanvas.getContext("2d", { willReadFrequently: true });
        if (!sampleContext) throw new Error("De examenafbeelding kon niet worden gecontroleerd.");
        const countInk = (sourceCanvas: HTMLCanvasElement, left: number, top: number, width: number, height: number) => {
          sampleContext.clearRect(0, 0, sampleCanvas.width, sampleCanvas.height);
          sampleContext.drawImage(sourceCanvas, left, top, width, height, 0, 0, sampleCanvas.width, sampleCanvas.height);
          const pixels = sampleContext.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height).data;
          let ink = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i] < 238 || pixels[i + 1] < 238 || pixels[i + 2] < 238) ink++;
          }
          return ink;
        };
        let pageInk = countInk(pageCanvas, 0, 0, pageCanvas.width, pageCanvas.height);
        if (pageInk < 32 && total > 1) {
          let best = { pageNumber: resolvedPageNumber, pdfPage, canvas: pageCanvas, ink: pageInk };
          for (const candidateNumber of [pageNumber - 1, pageNumber + 1]) {
            if (candidateNumber < 1 || candidateNumber > total) continue;
            const candidatePage = await pdf.getPage(candidateNumber);
            const candidateCanvas = await renderPageCanvas(candidatePage);
            const candidateInk = countInk(candidateCanvas, 0, 0, candidateCanvas.width, candidateCanvas.height);
            if (candidateInk > best.ink) {
              best = { pageNumber: candidateNumber, pdfPage: candidatePage, canvas: candidateCanvas, ink: candidateInk };
            }
          }
          if (best.ink >= Math.max(32, pageInk * 2)) {
            resolvedPageNumber = best.pageNumber;
            pdfPage = best.pdfPage;
            pageCanvas = best.canvas;
            pageInk = best.ink;
          }
        }
        if (cancelled) return;
        setDisplayPageNumber(resolvedPageNumber);

        let cropLeft = 0;
        let cropTop = 0;
        let cropWidth = pageCanvas.width;
        let cropHeight = pageCanvas.height;
        let usedCrop = false;
        if (crop && [crop.x, crop.y, crop.width, crop.height].every(Number.isFinite)
          && crop.width > 0 && crop.height > 0) {
          const left = Math.max(0, Math.min(1000, crop.x)) / 1000;
          const top = Math.max(0, Math.min(1000, crop.y)) / 1000;
          const right = Math.max(left, Math.min(1000, crop.x + crop.width) / 1000);
          const bottom = Math.max(top, Math.min(1000, crop.y + crop.height) / 1000);
          const paddingX = Math.round(pageCanvas.width * 0.018);
          const paddingY = Math.round(pageCanvas.height * 0.018);
          cropLeft = Math.max(0, Math.floor(left * pageCanvas.width) - paddingX);
          cropTop = Math.max(0, Math.floor(top * pageCanvas.height) - paddingY);
          const cropRight = Math.min(pageCanvas.width, Math.ceil(right * pageCanvas.width) + paddingX);
          const cropBottom = Math.min(pageCanvas.height, Math.ceil(bottom * pageCanvas.height) + paddingY);
          cropWidth = Math.max(1, cropRight - cropLeft);
          cropHeight = Math.max(1, cropBottom - cropTop);
          usedCrop = true;
        }

        // AI crop coordinates are only hints. If the crop itself contains
        // too little real ink, discard it unconditionally and show the full page.
        if (pageInk < 2) {
          throw new Error("De bron leverde geen leesbare inhoud op de opgegeven pagina of de aangrenzende pagina's.");
        }
        if (usedCrop) {
          const cropInk = countInk(pageCanvas, cropLeft, cropTop, cropWidth, cropHeight);
          if (cropInk < 36) {
            cropLeft = 0;
            cropTop = 0;
            cropWidth = pageCanvas.width;
            cropHeight = pageCanvas.height;
          }
        }

        if (cropWidth < 8 || cropHeight < 8) {
          throw new Error("De herkende opgave-afbeelding is leeg. Probeer de bron opnieuw te laden.");
        }

        // Rasterize the selected page region into a standalone PNG. The UI
        // displays an <img>, not a live canvas, so React/layout cannot reset it.
        const outputCanvas = window.document.createElement("canvas");
        outputCanvas.width = cropWidth;
        outputCanvas.height = cropHeight;
        const outputContext = outputCanvas.getContext("2d", { alpha: false });
        if (!outputContext) throw new Error("De examenafbeelding kan niet worden opgebouwd.");
        outputContext.fillStyle = "#ffffff";
        outputContext.fillRect(0, 0, cropWidth, cropHeight);
        outputContext.drawImage(pageCanvas, cropLeft, cropTop, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);

        const png = outputCanvas.toDataURL("image/png");
        if (!png.startsWith("data:image/png;base64,") || png.length < 500) {
          throw new Error("De examenpagina kon niet als afbeelding worden opgeslagen.");
        }
        if (!cancelled) {
          setImageSource(png);
          setLoading(false);
        }
      } catch (reason: any) {
        if (!cancelled) {
          setError(reason?.message || "De originele examenvraag kon niet worden weergegeven.");
          setLoading(false);
        }
      }
    };
    void render();
    return () => { cancelled = true; };
  }, [url, page, crop?.x, crop?.y, crop?.width, crop?.height, reloadKey]);

  return (
    <div className="flex h-full min-h-[420px] flex-col overflow-hidden rounded-xl border bg-muted/20">
      <div className="flex items-center justify-between border-b bg-background/80 px-3 py-2 text-xs text-muted-foreground">
        <span>Originele opgave · vraag {number}</span>
        {pageCount > 0 && <span>Pagina {displayPageNumber || Math.max(1, Math.min(pageCount, Number(page || 1)))} / {pageCount}</span>}
      </div>
      {loading && <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Opgave als afbeelding laden…</div>}
      {error && <div className="p-4"><Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert><Button className="mt-3" size="sm" variant="outline" onClick={() => { pdfCache.delete(url); setImageSource(""); setLoading(true); setError(""); setPageCount(0); setReloadKey((value) => value + 1); }}><RotateCw className="mr-2 h-3.5 w-3.5" /> Opnieuw laden</Button></div>}
      {textSource && !loading && <div className="max-h-[720px] overflow-auto bg-background p-6 font-serif text-[15px] leading-7 text-foreground"><p className="mb-3 text-xs font-sans text-muted-foreground">Bronpagina weergegeven als leesbare opgave.</p><div className="whitespace-pre-wrap">{textSource}</div></div>}
      <div ref={previewRef} className={loading || error || textSource || !imageSource ? "hidden" : "flex flex-1 justify-center overflow-auto bg-muted/30 p-3"}>
        {imageSource && <img src={imageSource} alt={"Afbeelding van de originele examenpagina, vraag " + number} className="h-auto max-w-full rounded-sm bg-white shadow-sm" />}
      </div>
    </div>
  );
}
