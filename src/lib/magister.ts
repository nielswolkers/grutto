import { supabase } from "@/integrations/supabase/client";

const examDb = supabase as any;

// Types mirror the MagImp desktop (Tauri) commands in src-tauri/src/lib.rs.
export type GradeRow = {
  course: string; title: string; grade: string; weight: string;
  subtitle?: string; date?: string; period?: string; pta?: boolean; passed?: boolean | null; column_id?: number;
  /** Positive change from the previously stored value for this exact Magister grade. */
  grade_increase?: number;
};
export type CourseAverage = { course: string; average: string };
export type Attendance = { total_lessons: number; absent: number; sick: number; unauthorized: number; late: number; excused: number; present: number; percentage: number };
export type SchoolYear = { id: number; label: string; begin: string; end: string; grades: GradeRow[]; course_averages: CourseAverage[]; courses?: string[]; profile?: string | null; school_name?: string | null; attendance: Attendance };
export type YearInfo = { id: number; class_label: string; period: string; begin: string };
export type DutchSchoolProfile = "NT" | "NG" | "EM" | "CM";
export type MagisterExamLevel = "HAVO" | "VWO";

/** Infer the exam track only from explicit class/education labels returned by Magister. */
export function inferExamLevelFromMagisterLabel(value?: string | null): MagisterExamLevel | null {
  const label = (value ?? "").toLocaleLowerCase("nl-NL").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const isVwo = /\b(?:vwo|atheneum|gymnasium)\b/.test(label)
    || /\b[4-6]\s*v(?:wo|a|g)?\b/.test(label)
    || /\bv\s*[4-6]\b/.test(label);
  const isHavo = /\bhavo\b/.test(label)
    || /\b[4-5]\s*h(?:avo|a)?\b/.test(label)
    || /\bh\s*[4-5]\b/.test(label);

  // Mixed or incomplete labels are deliberately left unresolved.
  if (isVwo === isHavo) return null;
  return isVwo ? "VWO" : "HAVO";
}

/**
 * Prefer the school year active today. Fall back to the imported years only
 * when no active range is available, and never guess when labels conflict.
 */
export function inferExamLevelFromMagisterYears<T extends {
  label?: string | null;
  begin?: string | null;
  end?: string | null;
  begin_date?: string | null;
  end_date?: string | null;
}>(years: T[], today = localDateKey()): MagisterExamLevel | null {
  const currentYears = getCurrentSchoolYears(years, today);
  const candidates = currentYears.length > 0 ? currentYears : years;
  const levels = [...new Set(candidates
    .map((year) => inferExamLevelFromMagisterLabel(year.label))
    .filter((level): level is MagisterExamLevel => level !== null))];
  return levels.length === 1 ? levels[0] : null;
}

const NON_SUBJECT_MAGISTER_LABELS = new Set(["mentor", "coach", "coachuur", "lichamelijke opvoeding", "profielwerkstuk"]);

function isNonSubjectMagisterLabel(value: string): boolean {
  return NON_SUBJECT_MAGISTER_LABELS.has(value.trim().toLocaleLowerCase("nl-NL"));
}

function uniqueCourseNames(names: Array<string | null | undefined>): string[] {
  const unique = new Map<string, string>();
  for (const raw of names) {
    const name = raw?.trim();
    if (!name || isNonSubjectMagisterLabel(name)) continue;
    const key = name.toLocaleLowerCase("nl-NL");
    if (!unique.has(key)) unique.set(key, name);
  }
  return [...unique.values()].sort((a, b) => a.localeCompare(b, "nl-NL"));
}

function parseDutchSchoolProfile(value?: string | null): DutchSchoolProfile | null {
  const label = (value ?? "")
    .toLocaleLowerCase("nl-NL")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " en ")
    .replace(/[‐-‒–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (/\bnt\b/.test(label) || /\bnatuur en techniek\b/.test(label)) return "NT";
  if (/\bng\b/.test(label) || /\bnatuur en gezondheid\b/.test(label)) return "NG";
  if (/\bem\b/.test(label) || /\beconomie en maatschappij\b/.test(label)) return "EM";
  if (/\bcm\b/.test(label) || /\bcultuur en maatschappij\b/.test(label)) return "CM";
  return null;
}

/**
 * Prefer the explicit enrollment profile returned by Magister. Only infer
 * from subjects when the combination is sufficiently distinctive; ambiguous
 * course packages deliberately remain unlabelled rather than being guessed.
 */
export function inferDutchSchoolProfile(
  courses: string[],
  explicitProfiles: Array<string | null | undefined> = [],
): DutchSchoolProfile | null {
  const explicit = [...new Set(explicitProfiles
    .map(parseDutchSchoolProfile)
    .filter((value): value is DutchSchoolProfile => value !== null))];
  if (explicit.length === 1) return explicit[0];
  if (explicit.length > 1) return null;

  const normalized = courses.map((course) => course
    .toLocaleLowerCase("nl-NL")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[‐-‒–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim());
  const has = (pattern: RegExp) => normalized.some((course) => pattern.test(course));

  const hasPhysics = has(/^natuurkunde$/);
  const hasChemistry = has(/^scheikunde$/);
  const hasBiology = has(/^biologie$/);
  const hasMathB = has(/^wiskunde\s*b$/);
  const hasEconomics = has(/^economie$/);
  const hasHistory = has(/^geschiedenis$/);
  const hasGeography = has(/^aardrijkskunde$/);

  const candidates: DutchSchoolProfile[] = [];
  if (hasPhysics && hasChemistry && hasMathB && !hasBiology) candidates.push("NT");
  if (hasBiology && hasChemistry && !hasPhysics) candidates.push("NG");
  if (hasEconomics && hasHistory) candidates.push("EM");
  if (hasHistory && hasGeography && !hasEconomics && !hasPhysics && !hasChemistry && !hasBiology) candidates.push("CM");

  return candidates.length === 1 ? candidates[0] : null;
}

function dateKey(value?: string | null): string {
  const raw = value?.trim() ?? "";
  const isoDate = raw.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  if (isoDate) return isoDate;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0, 10) : "";
}

function localDateKey(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Keep only school-year records whose begin/end dates contain today's date. */
export function getCurrentSchoolYears<T extends {
  begin?: string | null;
  end?: string | null;
  begin_date?: string | null;
  end_date?: string | null;
}>(years: T[], today = localDateKey()): T[] {
  return years.filter((year) => {
    const begin = dateKey(year.begin ?? year.begin_date);
    const end = dateKey(year.end ?? year.end_date);
    return Boolean(begin && end && begin <= today && today <= end);
  });
}

/** Current-year Magister subjects plus manually managed subjects only. */
export function filterVisibleStudySubjects<T extends { name: string; source?: string | null }>(
  subjects: T[],
  currentMagisterCourses: string[] | null,
): T[] {
  if (currentMagisterCourses === null) return subjects;
  const currentNames = new Set(currentMagisterCourses.map((name) => name.trim().toLocaleLowerCase("nl-NL")));
  return subjects.filter((subject) =>
    !isNonSubjectMagisterLabel(subject.name) && (
      subject.source === "manual" ||
      (subject.source === "magister" && currentNames.has(subject.name.trim().toLocaleLowerCase("nl-NL")))
    )
  );
}

/**
 * Resolve the current school-year courses from saved Magister years.
 * A populated historical connection list is never used when year records exist.
 */
export async function getCurrentMagisterCourses(userId: string): Promise<string[] | null> {
  const { data: connection, error: connectionError } = await supabase
    .from("magister_connections")
    .select("courses")
    .eq("user_id", userId)
    .maybeSingle();
  if (connectionError) throw connectionError;
  if (!connection) return null;

  const { data: savedYears, error: yearsError } = await supabase
    .from("magister_years")
    .select("begin_date, end_date, courses, grades, course_averages")
    .eq("user_id", userId);
  if (yearsError) throw yearsError;

  const currentYears = getCurrentSchoolYears(savedYears ?? []);
  if (currentYears.length > 0) {
    return uniqueCourseNames(currentYears.flatMap((year: any) => [
      ...(Array.isArray(year.courses) ? year.courses : []),
      ...(Array.isArray(year.grades) ? year.grades.map((grade: any) => grade.course) : []),
      ...(Array.isArray(year.course_averages) ? year.course_averages.map((average: any) => average.course) : []),
    ]));
  }

  // Very old connections may predate magister_years persistence entirely.
  return (savedYears ?? []).length === 0 ? uniqueCourseNames(connection.courses ?? []) : [];
}

/**
 * Return only the course names from the currently imported Magister school year.
 * This intentionally does not depend on the Studiesets `subjects` table.
 * The connection-level `courses` field is a fallback because saveImport keeps
 * that field synchronized with the currently active Magister school year.
 */
export async function getCurrentMagisterExamCourses(userId: string): Promise<string[]> {
  const [yearsResult, connectionResult] = await Promise.all([
    supabase
      .from("magister_years")
      .select("begin_date, end_date, courses, grades, course_averages")
      .eq("user_id", userId),
    supabase
      .from("magister_connections")
      .select("courses")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  if (yearsResult.error) throw yearsResult.error;
  if (connectionResult.error) throw connectionResult.error;

  const currentYears = getCurrentSchoolYears(yearsResult.data ?? []);
  const currentYearCourses = uniqueCourseNames(currentYears.flatMap((year: any) => [
    ...(Array.isArray(year.courses) ? year.courses : []),
    ...(Array.isArray(year.grades) ? year.grades.map((grade: any) => grade.course) : []),
    ...(Array.isArray(year.course_averages) ? year.course_averages.map((average: any) => average.course) : []),
  ]));

  return currentYearCourses.length > 0
    ? currentYearCourses
    : uniqueCourseNames(connectionResult.data?.courses ?? []);
}

async function ensureMagisterSubjects(userId: string, courses: string[]) {
  if (courses.length === 0) return;

  const { data: existing, error: readError } = await supabase
    .from("subjects")
    .select("id, name, source, sort_order")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true });
  if (readError) throw readError;

  const byName = new Map<string, Array<{ id: string; name: string; source: string | null }>>();
  for (const subject of existing ?? []) {
    const key = subject.name.trim().toLocaleLowerCase("nl-NL");
    const rows = byName.get(key) ?? [];
    rows.push({ id: subject.id, name: subject.name, source: subject.source });
    byName.set(key, rows);
  }

  const currentCourseKeys = new Set(courses.map((course) => course.trim().toLocaleLowerCase("nl-NL")));
  const toArchive = (existing ?? [])
    .filter((subject) => subject.source === "magister" && !currentCourseKeys.has(subject.name.trim().toLocaleLowerCase("nl-NL")))
    .map((subject) => subject.id);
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
      byName.set(key, [{ id: "", name: course, source: "magister" }]);
    }
  }

  if (toMarkMagister.length > 0) {
    const { error } = await supabase
      .from("subjects")
      .update({ source: "magister" })
      .in("id", toMarkMagister);
    if (error) throw error;
  }

  // Keep old Magister rows (and any links from existing study sets) in the
  // database, but demote them from the active import source. They are hidden
  // from current-year subject pickers while their history remains intact.
  if (toArchive.length > 0) {
    const { error } = await supabase
      .from("subjects")
      .update({ source: "legacy_timer" })
      .in("id", toArchive);
    if (error) throw error;
  }

  if (toInsert.length > 0) {
    const { error } = await supabase.from("subjects").insert(toInsert);
    if (error) throw error;
  }
}

/**
 * Import the subjects stored in the user's Cijfers database for the school
 * year whose date range contains today. Historical school years are excluded.
 */
export async function fetchCurrentMagisterSubjects(userId: string): Promise<number> {
  const { data: savedYears, error } = await supabase
    .from("magister_years")
    .select("begin_date, end_date, courses, grades, course_averages")
    .eq("user_id", userId);

  if (error) throw error;

  const currentYears = getCurrentSchoolYears(savedYears ?? []);
  if (currentYears.length === 0) {
    throw new Error("Geen cijfers van het huidige schooljaar gevonden. Synchroniseer eerst je cijfers met Magister.");
  }

  const courses = uniqueCourseNames(currentYears.flatMap((year: any) => [
    ...(Array.isArray(year.courses) ? year.courses : []),
    ...(Array.isArray(year.grades) ? year.grades.map((grade: any) => grade.course) : []),
    ...(Array.isArray(year.course_averages) ? year.course_averages.map((average: any) => average.course) : []),
  ]));

  if (courses.length === 0) {
    throw new Error("Er zijn geen vakken gevonden in de cijfers van het huidige schooljaar.");
  }

  await ensureMagisterSubjects(userId, courses);
  window.dispatchEvent(new Event("subjects-updated"));
  return courses.length;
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
  return invoke<{ refresh_token: string | null; years: YearInfo[]; school_name: string | null }>("magister_login");
}
export async function magisterFetch(refreshToken: string, yearIds: number[] | null) {
  const invoke = await tauri();
  return invoke<{ refresh_token: string | null; years: SchoolYear[]; school_name: string | null }>("magister_fetch", { refreshToken, yearIds });
}

export async function getConnection() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("magister_connections").select("*").eq("user_id", user.id).maybeSingle();
  return data;
}

export async function saveImport(refreshToken: string | null, yearIds: number[], years: SchoolYear[], schoolName?: string | null) {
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

  // Subject options are based on the school year whose date range contains
  // today, not whichever historical year happens to sort last.
  // Grade history for every selected year is still persisted above.
  const currentSchoolYears = getCurrentSchoolYears(yearsWithGradeChanges);
  const importedCourses = uniqueCourseNames(currentSchoolYears.flatMap((year) => [
    ...(year.courses ?? []),
    ...year.grades.map((grade) => grade.course),
    ...year.course_averages.map((average) => average.course),
  ]));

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
      profile: y.profile ?? null,
      attendance: y.attendance as any, synced_at: now,
    })), { onConflict: "user_id,year_id" });
    if (e2) throw e2;
  }
  // Only reconcile Studiesets subjects when this import actually contains
  // the school year active today. Older-only grade imports must not replace it.
  if (currentSchoolYears.length > 0) {
    await ensureMagisterSubjects(user.id, importedCourses);

    const profileEducationDb = supabase as any;
    const { data: existingEducation, error: existingEducationError } = await profileEducationDb
      .from("profile_education")
      .select("school_name")
      .eq("user_id", user.id)
      .maybeSingle();
    if (existingEducationError) throw existingEducationError;

    const importedSchoolName = schoolName?.trim()
      || currentSchoolYears.map((year) => year.school_name?.trim()).find((value) => Boolean(value))
      || existingEducation?.school_name
      || null;
    const { error: educationError } = await profileEducationDb
      .from("profile_education")
      .upsert({
        user_id: user.id,
        school_name: importedSchoolName,
        education_profile: inferDutchSchoolProfile(
          importedCourses,
          currentSchoolYears.map((year) => year.profile ?? null),
        ),
        synced_at: now,
      }, { onConflict: "user_id" });
    if (educationError) throw educationError;
  }

  // The active Magister class determines which exam syllabus the student sees.
  // Existing exam preferences are retained; only the level is synchronized.
  const importedLevel = inferExamLevelFromMagisterYears(yearsWithGradeChanges);
  if (importedLevel) {
    const { data: existingExamProfile, error: profileReadError } = await examDb
      .from("exam_profiles")
      .select("exam_year, selected_subjects")
      .eq("user_id", user.id)
      .maybeSingle();
    if (profileReadError) throw profileReadError;

    const { error: profileWriteError } = await examDb.from("exam_profiles").upsert({
      user_id: user.id,
      level: importedLevel,
      exam_year: existingExamProfile?.exam_year ?? 2027,
      selected_subjects: existingExamProfile?.selected_subjects ?? [],
    }, { onConflict: "user_id" });
    if (profileWriteError) throw profileWriteError;
  }

  window.dispatchEvent(new Event("subjects-updated"));
  window.dispatchEvent(new Event("magister-updated"));
}

export async function loadYears(): Promise<SchoolYear[]> {
  const { data } = await supabase.from("magister_years").select("*").order("begin_date", { ascending: false });
  return (data ?? []).map((r: any) => ({
    id: Number(r.year_id), label: r.label, begin: r.begin_date ?? "", end: r.end_date ?? "",
    grades: r.grades ?? [], course_averages: r.course_averages ?? [],
    courses: Array.isArray(r.courses) ? r.courses : [],
    profile: r.profile ?? null,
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
    await saveImport(res.refresh_token ?? conn.refresh_token, ids, res.years, res.school_name);
  } catch (e) { console.warn("Magister sync mislukt", e); }
  finally { syncing = false; }
}
