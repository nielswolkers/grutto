export interface GradeShareData {
  course?: string | null;
  title?: string | null;
  grade?: string | null;
  weight?: string | null;
  subtitle?: string | null;
  date?: string | null;
  period?: string | null;
  pta?: boolean | null;
  passed?: boolean | null;
  grade_increase?: number | null;
}

const GRADE_SHARE_MARKER = "[[GRUTTO_GRADE_SHARE_V1:";
const GRADE_SHARE_PATTERN = /\[\[GRUTTO_GRADE_SHARE_V1:([^\]]+)\]\]/;

export function serializeGradeShare(grade: GradeShareData): string {
  return `\n\n${GRADE_SHARE_MARKER}${encodeURIComponent(JSON.stringify(grade))}]]`;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

export function parseGradeShareMessage(content?: string | null): GradeShareData | null {
  if (!content) return null;

  const marker = content.match(GRADE_SHARE_PATTERN);
  if (marker?.[1]) {
    try {
      const parsed = JSON.parse(decodeURIComponent(marker[1]));
      if (!parsed || typeof parsed !== "object") return null;
      const grade = parsed as Record<string, unknown>;
      if (!asOptionalString(grade.course) && !asOptionalString(grade.grade)) return null;
      return {
        course: asOptionalString(grade.course),
        title: asOptionalString(grade.title),
        grade: asOptionalString(grade.grade),
        weight: asOptionalString(grade.weight),
        subtitle: asOptionalString(grade.subtitle),
        date: asOptionalString(grade.date),
        period: asOptionalString(grade.period),
        pta: typeof grade.pta === "boolean" ? grade.pta : undefined,
        passed: typeof grade.passed === "boolean" ? grade.passed : null,
        grade_increase: typeof grade.grade_increase === "number" && Number.isFinite(grade.grade_increase)
          ? grade.grade_increase
          : undefined,
      };
    } catch (error) {
      // Continue below and recover the visible grade fields from the readable
      // block instead of leaving the serialization marker in the post.
      console.warn("Kon verborgen cijfergegevens niet uitlezen; val terug op de tekst:", error);
    }
  }

  // Older group shares only stored a readable text block. Keep those messages
  // clickable by recovering the fields that were included in that block.
  if (!/^\s*📊\s*Gedeeld cijfer/im.test(content)) return null;
  const readLine = (label: string) => content.match(new RegExp(`^${label}:\\s*(.+)$`, "im"))?.[1]?.trim();
  const course = readLine("Vak");
  const grade = readLine("Cijfer");
  if (!course && !grade) return null;
  const rawWeight = readLine("Weging");
  return {
    course,
    grade,
    subtitle: readLine("Onderdeel"),
    date: readLine("Datum"),
    weight: rawWeight?.replace(/x$/i, "").trim(),
    pta: /^PTA$/im.test(content),
  };
}

export function stripGradeShareMetadata(content?: string | null): string {
  return (content || "").replace(GRADE_SHARE_PATTERN, "").trim();
}
