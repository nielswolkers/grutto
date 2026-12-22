// Keep every complete exam in the archive, not only the newest one.
export function selectCompletePapers<T extends { question_url?: string | null; marking_url?: string | null }>(papers: T[]): T[] {
  return papers.filter((paper) => paper.question_url && paper.marking_url);
}