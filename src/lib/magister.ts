import { supabase } from "@/integrations/supabase/client";

// Types mirror the MagImp desktop (Tauri) commands in src-tauri/src/lib.rs.
export type GradeRow = {
  course: string; title: string; grade: string; weight: string;
  subtitle?: string; date?: string; period?: string; pta?: boolean; passed?: boolean | null; column_id?: number;
  /** Positive change from the previously stored value for this exact Magister grade. */
  grade_increase?: number;
};
export type CourseAverage = { course: string; average: string };
export type Attendance = { total_lessons: number; absent: number; sick: number; unauthorized: number; late: number; excused: number; present: number; percentage: number };
export type SchoolYear = { id: number; label: string; begin: string; end: string; grades: GradeRow[]; course_averages: CourseAverage[]; courses?: string[]; attendance: Attendance };
export type YearInfo = { id: number; class_label: string; period: string; begin: string };

function uniqueCourseNames(names: Array<string | null | undefined>): string[] {
  const unique = new Map<string, string>();
  for (const raw of names) {
    const name = raw?.trim();
    if (!name) continue;
    const key = name.toLocaleLowerCase("nl-NL");
    if (!unique.has(key)) unique.set(key, name);
  }
  return [...unique.values()].sort((a, b) => a.localeCompare(b, "nl-NL"));
}

async function ensureMagisterSubjects(userId: string, courses: string[]) {
  if (courses.length === 0) return;

  const { data: existing, error: readError } = await supabase
    .from("subjects")
    .select("id, name, source, sort_order")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true });
  if (readError) throw readError;

  const byName = new Map<string, Array<{ id: string; source: string | null }>>();
  for (const subject of existing ?? []) {
    const key = subject.name.trim().toLocaleLowerCase("nl-NL");
    const rows = byName.get(key) ?? [];
    rows.push({ id: subject.id, source: subject.source });
    byName.set(key, rows);
  }

  const toInsert: Array<{ user_id: string; name: string; emoji: string; sort_order: number; source: string }> = [];
  const toMarkMagister: string[] = [];
  for (const course of courses) {
    const key = course.toLocaleLowerCase("nl-NL");
    const matches = byName.get(key);
    if (matches?.length) {
      // Preserve explicitly-created Studiesets subjects as manual. Only
      // reclassify old timer-generated rows when Magister confirms that course.
      toMarkMagister.push(...matches.filter((row) => row.source === "legacy_timer").map((row) => row.id));
    } else {
      toInsert.push({
        user_id: userId,
        name: course,
        emoji: "📚",
        sort_order: (existing?.length ?? 0) + toInsert.length,
        source: "magister",
      });
      byName.set(key, [{ id: "", source: "magister" }]);
    }
  }

  if (toMarkMagister.length > 0) {
    const { error } = await supabase
      .from("subjects")
      .update({ source: "magister" })
      .in("id", toMarkMagister);
    if (error) throw error;
  }

  if (toInsert.length > 0) {
    const { error } = await supabase.from("subjects").insert(toInsert);
    if (error) throw error;
  }
}

export function formatGradeIncrease(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

function strictNumericGrade(value?: string): number | null {
  const normalized = value?.trim().replace(",", ".");
  if (!normalized || !/^\d+(?:\.\d+)?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 10 ? parsed : null;
}

export function numericGrade(value: string | undefined | null): number | null {
  if (!value) return null;
  const match = value.replace(",", ".").match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const number = Number(match[0]);
  return Number.isFinite(number) && number <= 10 ? number : null;
}

/** Class name from MagImp labels like "5va · 2024–2025". */
export const classOf = (label: string) => label.split(" · ")[0];

async function tauri() {
  const { invoke, isTauri } = await import("@tauri-apps/api/core");
  if (!isTauri()) throw new Error("Magister koppelen werkt alleen in de Grutto desktop-app.");
  return invoke;
}
export async function isDesktop() {
  try { const { isTauri } = await import("@tauri-apps/api/core"); return isTauri(); } catch { return false; }
}

export async function magisterLogin() {
  const invoke = await tauri();
  return invoke<{ refresh_token: string | null; years: YearInfo[] }>("magister_login");
}
export async function magisterFetch(refreshToken: string, yearIds: number[] | null) {
  const invoke = await tauri();
  return invoke<{ refresh_token: string | null; years: SchoolYear[] }>("magister_fetch", { refreshToken, yearIds });
}

export async function getConnection() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("magister_connections").select("*").eq("user_id", user.id).maybeSingle();
  return data;
}

export async function saveImport(refreshToken: string | null, yearIds: number[], years: SchoolYear[]) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Niet ingelogd");

  // Read the persisted grades before replacing them. Only a unique match on
  // Magister's column ID plus course is treated as the same grade.
  const previousGradesByYear = new Map<number, GradeRow[]>();
  if (years.length) {
    const { data: previousYears, error: readError } = await supabase
      .from("magister_years")
      .select("year_id, grades")
      .eq("user_id", user.id)
      .in("year_id", years.map((year) => year.id));
    if (readError) throw readError;

    for (const previousYear of previousYears ?? []) {
      previousGradesByYear.set(
        Number(previousYear.year_id),
        Array.isArray(previousYear.grades) ? previousYear.grades as GradeRow[] : [],
      );
    }
  }

  const yearsWithGradeChanges = years.map((year) => {
    const previousGrades = previousGradesByYear.get(year.id) ?? [];
    const grades = year.grades.map((grade) => {
      if (typeof grade.column_id !== "number" || grade.column_id <= 0) return grade;

      const matches = previousGrades.filter((previous) =>
        previous.column_id === grade.column_id && previous.course === grade.course
      );
      // Ambiguous or missing matches are deliberately not guessed.
      if (matches.length !== 1) return grade;

      const previous = matches[0];
      const oldValue = strictNumericGrade(previous.grade);
      const newValue = strictNumericGrade(grade.grade);
      if (oldValue === null || newValue === null) return grade;

      if (newValue > oldValue) {
        const increase = Math.round((newValue - oldValue) * 100) / 100;
        return increase > 0 ? { ...grade, grade_increase: increase } : grade;
      }

      // Keep the notification after later syncs when the grade itself is unchanged.
      if (newValue === oldValue && Number(previous.grade_increase) > 0) {
        return { ...grade, grade_increase: Number(previous.grade_increase) };
      }

      return grade;
    });

    return { ...year, grades };
  });

  // Subjects offered to the study timer and auto-created for flashcards
  // must come only from the most recent school year included in this import.
  // Grade history for every selected year is still persisted above.
  const latestSchoolYear = [...yearsWithGradeChanges].sort((a, b) =>
    b.begin.localeCompare(a.begin)
  )[0];
  const importedCourses = uniqueCourseNames(latestSchoolYear ? [
    ...(latestSchoolYear.courses ?? []),
    ...latestSchoolYear.grades.map((grade) => grade.course),
    ...latestSchoolYear.course_averages.map((average) => average.course),
  ] : []);

  const now = new Date().toISOString();
  const { error } = await supabase.from("magister_connections").upsert({
    user_id: user.id,
    refresh_token: refreshToken,
    selected_year_ids: yearIds,
    courses: importedCourses,
    last_synced_at: now,
    updated_at: now,
  });
  if (error) throw error;
  if (yearsWithGradeChanges.length) {
    const { error: e2 } = await supabase.from("magister_years").upsert(yearsWithGradeChanges.map((y) => ({
      user_id: user.id, year_id: y.id, label: y.label, begin_date: y.begin, end_date: y.end,
      grades: y.grades as any, course_averages: y.course_averages as any,
      courses: uniqueCourseNames([...(y.courses ?? []), ...y.grades.map((grade) => grade.course), ...y.course_averages.map((average) => average.course)]) as any,
      attendance: y.attendance as any, synced_at: now,
    })), { onConflict: "user_id,year_id" });
    if (e2) throw e2;
  }
  await ensureMagisterSubjects(user.id, importedCourses);
  window.dispatchEvent(new Event("subjects-updated"));
  window.dispatchEvent(new Event("magister-updated"));
}

export async function loadYears(): Promise<SchoolYear[]> {
  const { data } = await supabase.from("magister_years").select("*").order("begin_date", { ascending: false });
  return (data ?? []).map((r: any) => ({
    id: Number(r.year_id), label: r.label, begin: r.begin_date ?? "", end: r.end_date ?? "",
    grades: r.grades ?? [], course_averages: r.course_averages ?? [],
    courses: Array.isArray(r.courses) ? r.courses : [],
    attendance: r.attendance ?? {},
  }));
}

export async function disconnectMagister() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  // Disconnect credentials/settings while preserving the user's imported grade history.
  const { error } = await supabase.from("magister_connections").delete().eq("user_id", user.id);
  if (error) throw error;
  window.dispatchEvent(new Event("magister-updated"));
}

let syncing = false;
/** Re-sync stored classes on app start/reload (desktop only). */
export async function autoSync() {
  if (syncing || !(await isDesktop())) return;
  syncing = true;
  try {
    const conn = await getConnection();
    if (!conn?.refresh_token) return;
    const ids = (conn.selected_year_ids ?? []).map(Number);
    const res = await magisterFetch(conn.refresh_token, ids.length ? ids : null);
    await saveImport(res.refresh_token ?? conn.refresh_token, ids, res.years);
  } catch (e) { console.warn("Magister sync mislukt", e); }
  finally { syncing = false; }
}
