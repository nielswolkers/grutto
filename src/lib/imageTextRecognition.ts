/** Lazy browser-only OCR. Files stay on-device; only recognized text goes to the language model. */
export async function recognizeImageText(image: string | File): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng+nld");
  try {
    const { data } = await worker.recognize(image);
    if (!data.text.trim() || data.confidence < 45) throw new Error("De foto is onvoldoende leesbaar. Typ je antwoord of maak een scherpere foto. Controleer handschrift, formules en tekeningen zelf.");
    return `[Tekstherkenning van foto; controleer handschrift, formules en tekeningen. Betrouwbaarheid: ${Math.round(data.confidence)}%]\n${data.text.trim()}`;
  } finally { await worker.terminate(); }
}
