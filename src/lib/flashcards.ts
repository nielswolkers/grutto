export type FlashcardResult = "good" | "repeat";

export function getFlashcardSummary(results: Record<string, FlashcardResult>) {
  return Object.values(results).reduce(
    (summary, result) => {
      summary[result] += 1;
      return summary;
    },
    { good: 0, repeat: 0 },
  );
}

export function getRetryCardIds(cardIds: string[], results: Record<string, FlashcardResult>) {
  return cardIds.filter((id) => results[id] === "repeat");
}

/** Parse one card per line, including Quizlet's tab-separated export format. */
export function parseCardImport(text: string): { term: string; definition: string }[] {
  return text.split(/\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const separator = line.includes("\t") ? "\t" : line.includes(" = ") ? " = " : line.includes(" - ") ? " - " : ",";
    const index = line.indexOf(separator);
    return index < 0
      ? { term: line, definition: "" }
      : { term: line.slice(0, index).trim(), definition: line.slice(index + separator.length).trim() };
  });
}
