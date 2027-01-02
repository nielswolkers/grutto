import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity, AlertTriangle, ArrowRight, ArrowUpRight, Award,
  BookOpen, CalendarDays, CheckCircle2, ChevronRight, Clock3, Flame,
  GraduationCap, Loader2, Target, TrendingDown, TrendingUp,
} from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, ComposedChart, Line,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { PageTitle } from "@/components/PageTitle";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { loadImportedCalendarTests } from "@/lib/importedCalendars";
import { isTestTitle, type TestCandidate } from "@/lib/upcomingTests";

type PeriodKey = "week" | "month" | "school";
type ForecastRange = "7" | "30" | "month";
type StudySession = {
  id: string;
  started_at: string;
  ended_at?: string | null;
  duration_minutes?: number | null;
  elapsed_seconds?: number | null;
  is_active?: boolean | null;
  is_paused?: boolean | null;
  last_resumed_at?: string | null;
  subject_id?: string | null;
  subject_name?: string | null;
  is_pomodoro?: boolean | null;
};
type Subject = { id: string; name: string; emoji?: string | null; color?: string | null };
type SchoolYear = {
  label?: string;
  begin_date?: string | null;
  end_date?: string | null;
  grades?: GradeRow[] | null;
  course_averages?: CourseAverage[] | null;
};
type GradeRow = {
  course?: string;
  title?: string;
  subtitle?: string;
  grade?: string;
  weight?: string;
  date?: string;
  pta?: boolean;
  grade_increase?: number;
};
type CourseAverage = { course?: string; average?: string };
type ExamSession = {
  id: string;
  subject: string;
  status: string;
  started_at: string;
  completed_at?: string | null;
  earned_points?: number | null;
  total_points?: number | null;
  mode?: string | null;
};
type ExamProgress = {
  subject: string;
  domain_code: string;
  domain_title: string;
  attempts: number;
  scored_attempts: number;
  earned_points: number;
  total_points: number;
  last_practiced_at?: string | null;
};
type ExamGoal = {
  subject: string;
  topic: string;
  target_percentage: number;
  target_date?: string | null;
};
type TaskRow = {
  id: string;
  title: string;
  due_date: string;
  due_time?: string | null;
  completed: boolean;
  completed_at?: string | null;
  priority?: string | null;
  repeat_type?: string | null;
};
type CalendarRow = {
  id: string;
  title: string;
  start_time: string;
  end_time?: string;
  event_type?: string | null;
  color?: string | null;
};
type InsightRecord = {
  id: string;
  title: string;
  description: string;
  kind: "positive" | "warning" | "neutral";
  destination: string;
  action: string;
};
type AnalyticsData = {
  studySessions: StudySession[];
  subjects: Subject[];
  profileGoalMinutes: number;
  schoolYears: SchoolYear[];
  examSessions: ExamSession[];
  examProgress: ExamProgress[];
  examGoals: ExamGoal[];
  tasks: TaskRow[];
  calendarEvents: CalendarRow[];
  importedTests: TestCandidate[];
};

const db = supabase as any;
const PAGE_SIZE = 1000;
const LOOKBACK_DAYS = 450;
const MIN_ACTIVE_DAY_SECONDS = 15 * 60;
const FORECAST_WEIGHTS = [0.4, 0.3, 0.2, 0.1];
const PIE_COLORS = ["hsl(var(--primary))", "#6487D8", "#D7A34B", "#8B78C6", "#36A38A", "#94A3B8"];

function localDateKey(value: string | Date): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return read("year") + "-" + read("month") + "-" + read("day");
}

function keyToUtcDate(key: string): Date {
  const parts = key.split("-").map(Number);
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}

function addDays(key: string, days: number): string {
  const date = keyToUtcDate(key);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function daysBetween(start: string, end: string): number {
  return Math.round((keyToUtcDate(end).getTime() - keyToUtcDate(start).getTime()) / 86400000);
}

function weekday(key: string): number {
  return keyToUtcDate(key).getUTCDay();
}

function formatDate(key: string, options?: Intl.DateTimeFormatOptions): string {
  if (!key) return "—";
  return new Intl.DateTimeFormat("nl-NL", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...options,
  }).format(keyToUtcDate(key));
}

function formatLongDate(value: string): string {
  const key = localDateKey(value);
  if (!key) return "Datum onbekend";
  return formatDate(key, { weekday: "long", year: "numeric" });
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0) return minutes > 0 ? hours + "u " + minutes + "m" : hours + "u";
  return minutes + " min";
}

function formatHours(seconds: number): string {
  const hours = seconds / 3600;
  return new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 1 }).format(hours) + "u";
}

function formatPercent(value: number): string {
  return new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 1 }).format(value) + "%";
}

function formatSignedPercent(value: number): string {
  const prefix = value > 0 ? "+" : "";
  return prefix + formatPercent(value);
}

function normaliseName(value: string): string {
  return value.toLocaleLowerCase("nl-NL").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function numericGrade(value?: string | null): number | null {
  const raw = String(value || "").trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(raw)) return null;
  const number = Number(raw);
  return Number.isFinite(number) && number >= 0 && number <= 10 ? number : null;
}

function sessionSeconds(session: StudySession, now: number): number {
  const elapsed = Math.max(0, Number(session.elapsed_seconds) || 0);
  if (session.is_active) {
    if (session.is_paused) return elapsed;
    const resumedAt = new Date(session.last_resumed_at || session.started_at).getTime();
    return elapsed + (Number.isFinite(resumedAt) ? Math.max(0, Math.floor((now - resumedAt) / 1000)) : 0);
  }
  return Math.max(elapsed, Math.max(0, Number(session.duration_minutes) || 0) * 60);
}

async function fetchAllUserRows<T>(
  table: string,
  userId: string,
  orderColumn: string,
  since?: string,
): Promise<T[]> {
  const rows: T[] = [];
  let offset = 0;
  while (true) {
    let query = db.from(table).select("*").eq("user_id", userId).order(orderColumn, { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (since) query = query.gte("started_at", since);
    const { data, error } = await query;
    if (error) throw error;
    const page = (data || []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  return rows;
}

function academicYearStart(today: string, schoolYears: SchoolYear[]): string {
  const active = schoolYears.find((year) => {
    const start = localDateKey(year.begin_date || "");
    const end = localDateKey(year.end_date || "");
    return !!start && !!end && start <= today && end >= today;
  });
  if (active?.begin_date) return localDateKey(active.begin_date);
  const parts = today.split("-").map(Number);
  const year = parts[1] >= 8 ? parts[0] : parts[0] - 1;
  return year + "-08-01";
}

function getPeriod(period: PeriodKey, today: string, schoolYears: SchoolYear[]) {
  if (period === "week") {
    const day = weekday(today);
    const mondayOffset = day === 0 ? -6 : 1 - day;
    return { start: addDays(today, mondayOffset), end: today, label: "Deze week" };
  }
  if (period === "month") {
    return { start: today.slice(0, 7) + "-01", end: today, label: "Deze maand" };
  }
  return { start: academicYearStart(today, schoolYears), end: today, label: "Dit schooljaar" };
}

function getPreviousPeriod(period: PeriodKey, current: { start: string; end: string }, today: string, schoolYears: SchoolYear[]) {
  if (period === "school") {
    const currentStart = current.start;
    const previousYear = schoolYears
      .map((year) => ({
        start: localDateKey(year.begin_date || ""),
        end: localDateKey(year.end_date || ""),
      }))
      .filter((year) => year.start && year.end && year.end < currentStart)
      .sort((a, b) => b.start.localeCompare(a.start))[0];
    if (!previousYear) return null;
    const elapsed = Math.max(0, daysBetween(current.start, current.end));
    const previousEnd = addDays(previousYear.start, Math.min(elapsed, Math.max(0, daysBetween(previousYear.start, previousYear.end))));
    return { start: previousYear.start, end: previousEnd };
  }
  if (period === "month") {
    const currentDay = Number(today.slice(8, 10));
    const previousMonthDate = keyToUtcDate(current.start);
    previousMonthDate.setUTCDate(0);
    const previousMonth = previousMonthDate.toISOString().slice(0, 7);
    const daysInPreviousMonth = new Date(Date.UTC(previousMonthDate.getUTCFullYear(), previousMonthDate.getUTCMonth() + 1, 0)).getUTCDate();
    return { start: previousMonth + "-01", end: previousMonth + "-" + String(Math.min(currentDay, daysInPreviousMonth)).padStart(2, "0") };
  }
  const elapsedDays = daysBetween(current.start, current.end) + 1;
  const previousEnd = addDays(current.start, -1);
  return { start: addDays(previousEnd, -(elapsedDays - 1)), end: previousEnd };
}

function dayTotals(sessions: StudySession[], now: number): Map<string, number> {
  const totals = new Map<string, number>();
  sessions.forEach((session) => {
    const key = localDateKey(session.started_at);
    if (!key) return;
    totals.set(key, (totals.get(key) || 0) + sessionSeconds(session, now));
  });
  return totals;
}

function currentStreak(totals: Map<string, number>, today: string): number {
  let cursor = (totals.get(today) || 0) >= MIN_ACTIVE_DAY_SECONDS ? today : addDays(today, -1);
  let streak = 0;
  while ((totals.get(cursor) || 0) >= MIN_ACTIVE_DAY_SECONDS) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

function weightedForecast(
  targetDay: string,
  totals: Map<string, number>,
  firstTrackedDay: string,
): { value: number; samples: number[] } | null {
  const samples = [1, 2, 3, 4].map((weeksAgo) => {
    const sampleDay = addDays(targetDay, -7 * weeksAgo);
    return sampleDay >= firstTrackedDay ? totals.get(sampleDay) || 0 : null;
  });
  if (samples.some((sample) => sample === null)) return null;
  const values = samples as number[];
  const value = values.reduce((sum, sample, index) => sum + sample * FORECAST_WEIGHTS[index], 0);
  return { value, samples: values };
}

function buildForecast(
  sessions: StudySession[],
  now: number,
  today: string,
  horizonEnd: string,
) {
  const totals = dayTotals(sessions, now);
  const datedSessions = sessions.map((session) => localDateKey(session.started_at)).filter(Boolean).sort();
  const firstTrackedDay = datedSessions[0] || today;
  const historyDays = Math.max(0, daysBetween(firstTrackedDay, today));
  const activeDaysLast28 = Array.from({ length: 28 }, (_, index) => addDays(today, -(index + 1)))
    .filter((key) => (totals.get(key) || 0) >= MIN_ACTIVE_DAY_SECONDS).length;
  const hasEnoughHistory = historyDays >= 28 && activeDaysLast28 >= 4;
  const predictions: Array<{ date: string; seconds: number; samples: number[] }> = [];
  if (hasEnoughHistory) {
    for (let cursor = addDays(today, 1); cursor <= horizonEnd; cursor = addDays(cursor, 1)) {
      const forecast = weightedForecast(cursor, totals, firstTrackedDay);
      if (!forecast) {
        predictions.length = 0;
        break;
      }
      predictions.push({ date: cursor, seconds: forecast.value, samples: forecast.samples });
    }
  }

  const available = hasEnoughHistory && (horizonEnd <= today || predictions.length === daysBetween(today, horizonEnd));
  const recentDaily = Array.from({ length: 28 }, (_, index) => totals.get(addDays(today, -(index + 1))) || 0);
  const averageDaily = recentDaily.reduce((sum, value) => sum + value, 0) / recentDaily.length;
  const errors: number[] = [];
  if (historyDays >= 56) {
    for (let index = 0; index < 28; index += 1) {
      const target = addDays(today, -(index + 1));
      const forecast = weightedForecast(target, totals, firstTrackedDay);
      if (forecast) errors.push(Math.abs((totals.get(target) || 0) - forecast.value));
    }
  }
  const meanAbsoluteError = errors.length ? errors.reduce((sum, value) => sum + value, 0) / errors.length : null;
  const errorRatio = meanAbsoluteError !== null && averageDaily > 0 ? meanAbsoluteError / averageDaily : null;
  let confidence: "Hoog" | "Gemiddeld" | "Laag" | "Onvoldoende gegevens" = "Onvoldoende gegevens";
  if (available) {
    if (historyDays >= 56 && errorRatio !== null && errorRatio <= 0.3) confidence = "Hoog";
    else if (historyDays >= 28 && errorRatio !== null && errorRatio <= 0.65) confidence = "Gemiddeld";
    else confidence = "Laag";
  }
  return { available, predictions, confidence, historyDays, activeDaysLast28, meanAbsoluteError };
}

function periodSeconds(totals: Map<string, number>, start: string, end: string): number {
  let total = 0;
  for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) total += totals.get(cursor) || 0;
  return total;
}

function subjectForSession(session: StudySession, subjectsById: Map<string, Subject>): string {
  if (session.subject_id) {
    const subject = subjectsById.get(session.subject_id);
    if (subject?.name) return subject.name;
  }
  const raw = String(session.subject_name || "").trim();
  if (!raw || normaliseName(raw) === "pomodoro") return "Niet toegewezen";
  return raw;
}

function subjectTotals(
  sessions: StudySession[],
  subjects: Subject[],
  now: number,
  fromDay?: string,
  toDay?: string,
) {
  const byId = new Map(subjects.map((subject) => [subject.id, subject]));
  const totals = new Map<string, number>();
  sessions.forEach((session) => {
    const day = localDateKey(session.started_at);
    if (!day || (fromDay && day < fromDay) || (toDay && day > toDay)) return;
    const subject = subjectForSession(session, byId);
    totals.set(subject, (totals.get(subject) || 0) + sessionSeconds(session, now));
  });
  return [...totals.entries()].map(([name, seconds]) => ({ name, seconds })).sort((a, b) => b.seconds - a.seconds);
}

function buildStudyChart(
  sessions: StudySession[],
  now: number,
  start: string,
  end: string,
  period: PeriodKey,
) {
  const totals = dayTotals(sessions, now);
  if (period !== "school") {
    const rows = [];
    for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) {
      rows.push({ label: formatDate(cursor, { weekday: "short" }), minutes: Math.round((totals.get(cursor) || 0) / 60) });
    }
    return rows;
  }
  const grouped = new Map<string, number>();
  for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) {
    const month = cursor.slice(0, 7);
    grouped.set(month, (grouped.get(month) || 0) + (totals.get(cursor) || 0));
  }
  return [...grouped.entries()].map(([month, seconds]) => ({
    label: formatDate(month + "-01", { month: "short" }),
    minutes: Math.round(seconds / 60),
  }));
}

function parseUpcomingEvents(
  calendarEvents: CalendarRow[],
  importedTests: TestCandidate[],
  today: string,
): Array<{ id: string; title: string; date: string; type: string }> {
  const candidates = [
    ...calendarEvents.map((event) => ({
      id: event.id,
      title: event.title || "Agenda-item",
      date: localDateKey(event.start_time),
      type: event.event_type || "",
    })),
    ...importedTests.map((event) => ({
      id: event.id,
      title: event.title || "Agenda-item",
      date: localDateKey(event.start_time),
      type: event.event_type || "",
    })),
  ];
  const seen = new Set<string>();
  return candidates
    .filter((event) => event.date && event.date >= today && event.date <= addDays(today, 30))
    .filter((event) => isTestTitle(event.title) || ["toets", "proefwerk", "schoolexamen", "project"].includes(normaliseName(event.type)))
    .sort((a, b) => a.date.localeCompare(b.date))
    .filter((event) => {
      const key = normaliseName(event.title) + "|" + event.date;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function buildInsights(args: {
  total: number;
  previousTotal: number | null;
  activeDays: number;
  goalDays: number;
  overdueTasks: TaskRow[];
  examProgress: ExamProgress[];
  examGoals: ExamGoal[];
  upcoming: Array<{ title: string; date: string }>;
  subjectSeconds14: Map<string, number>;
  subjects: Subject[];
  today: string;
}): InsightRecord[] {
  const insights: Array<InsightRecord & { rank: number }> = [];
  if (args.previousTotal !== null && args.previousTotal > 0) {
    const delta = (args.total - args.previousTotal) / args.previousTotal * 100;
    const absolute = Math.abs(args.total - args.previousTotal);
    if (delta >= 10 && absolute >= 1800) {
      insights.push({
        id: "study-up",
        title: "Je studietijd neemt toe",
        description: "Je hebt " + formatSignedPercent(delta) + " meer studietijd geregistreerd dan in de vergelijkbare vorige periode.",
        kind: "positive",
        destination: "/studie",
        action: "Bekijk studiegeschiedenis",
        rank: 20,
      });
    } else if (delta <= -10 && absolute >= 1800) {
      insights.push({
        id: "study-down",
        title: "Je studietijd is afgenomen",
        description: "Je hebt " + formatPercent(Math.abs(delta)) + " minder studietijd geregistreerd dan in de vergelijkbare vorige periode.",
        kind: "warning",
        destination: "/studie",
        action: "Bekijk studiegeschiedenis",
        rank: 55,
      });
    }
  }
  if (args.activeDays >= 4) {
    insights.push({
      id: "consistency",
      title: "Goede studieconsistentie",
      description: "Je hebt op " + args.activeDays + " dagen minimaal 15 minuten gestudeerd in de geselecteerde periode.",
      kind: "positive",
      destination: "/studie",
      action: "Bekijk studieactiviteit",
      rank: 18,
    });
  }
  if (args.goalDays >= 3) {
    insights.push({
      id: "daily-goal",
      title: "Je haalt je dagelijkse studiedoel",
      description: "Je hebt je ingestelde dagdoel op " + args.goalDays + " dagen behaald in deze periode.",
      kind: "positive",
      destination: "/studie",
      action: "Bekijk je doelen",
      rank: 16,
    });
  }
  if (args.overdueTasks.length > 0) {
    insights.push({
      id: "overdue",
      title: "Je hebt openstaande achterstallige taken",
      description: "Er staan " + args.overdueTasks.length + " taken open waarvan de deadline is verstreken.",
      kind: "warning",
      destination: "/taken",
      action: "Bekijk achterstallige taken",
      rank: 90 + Math.min(args.overdueTasks.length, 10),
    });
  }

  const goalMatches = args.examGoals.flatMap((goal) => {
    const match = args.examProgress.find((row) =>
      normaliseName(row.subject) === normaliseName(goal.subject)
      && (normaliseName(row.domain_title) === normaliseName(goal.topic)
        || normaliseName(row.domain_code) === normaliseName(goal.topic)),
    );
    if (!match || Number(match.scored_attempts) < 2 || Number(match.total_points) <= 0) return [];
    const score = Number(match.earned_points) / Number(match.total_points) * 100;
    if (score >= Number(goal.target_percentage)) return [];
    return [{ goal, score }];
  }).sort((a, b) => a.score - b.score);
  if (goalMatches[0]) {
    const weak = goalMatches[0];
    insights.push({
      id: "exam-target",
      title: "Een examendoel vraagt aandacht",
      description: weak.goal.subject + " · " + weak.goal.topic + ": " + formatPercent(weak.score) + " behaald, tegenover je doel van " + formatPercent(Number(weak.goal.target_percentage)) + ".",
      kind: "warning",
      destination: "/examentraining",
      action: "Ga naar Examentrainer",
      rank: 80,
    });
  }

  const subjectNames = args.subjects.map((subject) => subject.name);
  const matchingAssessment = args.upcoming.find((event) =>
    subjectNames.some((name) => normaliseName(event.title).includes(normaliseName(name))),
  );
  if (matchingAssessment) {
    const matchedSubject = args.subjects.find((subject) => normaliseName(matchingAssessment.title).includes(normaliseName(subject.name)));
    const studied = matchedSubject ? args.subjectSeconds14.get(matchedSubject.name) || 0 : 0;
    const daysUntil = daysBetween(args.today, matchingAssessment.date);
    if (matchedSubject && studied < 45 * 60) {
      insights.push({
        id: "assessment-prep",
        title: "Een toets komt dichterbij",
        description: matchingAssessment.title + " is over " + daysUntil + " dagen. Je hebt de afgelopen 14 dagen minder dan 45 minuten voor dit vak geregistreerd.",
        kind: "warning",
        destination: "/studie",
        action: "Plan studietijd",
        rank: 72,
      });
    }
  }

  return insights.sort((a, b) => b.rank - a.rank).slice(0, 3);
}

function MetricCard({
  title,
  value,
  detail,
  icon,
  trend,
}: {
  title: string;
  value: string;
  detail: string;
  icon: ComponentType<{ className?: string }>;
  trend?: "up" | "down" | "neutral";
}) {
  const Icon = icon;
  return (
    <Card className="rounded-2xl shadow-none">
      <CardContent className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{title}</p>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
          </div>
          <div className="rounded-xl bg-muted p-2.5 text-muted-foreground">
            <Icon className="h-5 w-5" />
          </div>
        </div>
        {trend && (
          <div className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">
            {trend === "up" ? <TrendingUp className="h-3.5 w-3.5 text-emerald-600" /> : trend === "down" ? <TrendingDown className="h-3.5 w-3.5 text-amber-600" /> : <Activity className="h-3.5 w-3.5" />}
            <span>{detail}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SectionHeading({ title, description, icon }: { title: string; description: string; icon: ComponentType<{ className?: string }> }) {
  const Icon = icon;
  return (
    <div className="mb-4 flex items-start gap-3">
      <div className="rounded-xl bg-muted p-2 text-muted-foreground"><Icon className="h-5 w-5" /></div>
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}

export default function Inzicht() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [period, setPeriod] = useState<PeriodKey>("month");
  const [forecastRange, setForecastRange] = useState<ForecastRange>("month");
  const [refreshKey, setRefreshKey] = useState(0);
  const [now, setNow] = useState(Date.now());

  const refresh = useCallback(() => setRefreshKey((value) => value + 1), []);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase.channel("inzicht-live-" + user.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "study_sessions", filter: "user_id=eq." + user.id }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks", filter: "user_id=eq." + user.id }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "exam_sessions", filter: "user_id=eq." + user.id }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "exam_progress", filter: "user_id=eq." + user.id }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "magister_years", filter: "user_id=eq." + user.id }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "calendar_events", filter: "user_id=eq." + user.id }, refresh)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user?.id, refresh]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!user?.id) {
        setData(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setErrorMessage("");
      try {
        const lookback = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString();
        const results = await Promise.all([
          db.from("profiles").select("study_goal_minutes").eq("user_id", user.id).maybeSingle(),
          db.from("subjects").select("id,name,emoji,color").eq("user_id", user.id).order("sort_order"),
          db.from("magister_years").select("*").eq("user_id", user.id).order("begin_date", { ascending: false }),
          fetchAllUserRows<StudySession>("study_sessions", user.id, "started_at", lookback),
          fetchAllUserRows<ExamSession>("exam_sessions", user.id, "started_at"),
          fetchAllUserRows<ExamProgress>("exam_progress", user.id, "updated_at"),
          fetchAllUserRows<ExamGoal>("exam_goals", user.id, "updated_at"),
          fetchAllUserRows<TaskRow>("tasks", user.id, "due_date"),
          fetchAllUserRows<CalendarRow>("calendar_events", user.id, "start_time"),
        ]);
        const queryErrors = results.slice(0, 3).map((result: any) => result.error).filter(Boolean);
        if (queryErrors.length) throw queryErrors[0];
        const importedTests = await loadImportedCalendarTests(user.id).catch((error) => {
          console.warn("Geïmporteerde agenda-items konden niet worden geladen:", error);
          return [] as TestCandidate[];
        });
        if (cancelled) return;
        setData({
          profileGoalMinutes: Math.max(0, Number(results[0].data?.study_goal_minutes) || 0),
          subjects: (results[1].data || []) as Subject[],
          schoolYears: (results[2].data || []) as SchoolYear[],
          studySessions: results[3] as StudySession[],
          examSessions: results[4] as ExamSession[],
          examProgress: results[5] as ExamProgress[],
          examGoals: results[6] as ExamGoal[],
          tasks: results[7] as TaskRow[],
          calendarEvents: results[8] as CalendarRow[],
          importedTests,
        });
      } catch (error) {
        console.error("Inzicht kon niet worden geladen:", error);
        if (!cancelled) setErrorMessage("Je inzichten konden niet worden geladen. Probeer het opnieuw.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [user?.id, refreshKey]);

  const today = localDateKey(new Date(now));
  const currentPeriod = useMemo(
    () => getPeriod(period, today, data?.schoolYears || []),
    [period, today, data?.schoolYears],
  );
  const previousPeriod = useMemo(
    () => getPreviousPeriod(period, currentPeriod, today, data?.schoolYears || []),
    [period, currentPeriod, today, data?.schoolYears],
  );

  const totalsByDay = useMemo(
    () => dayTotals(data?.studySessions || [], now),
    [data?.studySessions, now],
  );
  const totalSeconds = periodSeconds(totalsByDay, currentPeriod.start, currentPeriod.end);
  const previousSeconds = previousPeriod
    ? periodSeconds(totalsByDay, previousPeriod.start, previousPeriod.end)
    : null;
  const changePercent = previousSeconds && previousSeconds > 0
    ? (totalSeconds - previousSeconds) / previousSeconds * 100
    : null;
  const activeDays = Array.from({ length: Math.max(0, daysBetween(currentPeriod.start, currentPeriod.end) + 1) }, (_, index) =>
    addDays(currentPeriod.start, index),
  ).filter((key) => (totalsByDay.get(key) || 0) >= MIN_ACTIVE_DAY_SECONDS).length;
  const goalDays = data?.profileGoalMinutes
    ? Array.from({ length: Math.max(0, daysBetween(currentPeriod.start, currentPeriod.end) + 1) }, (_, index) =>
      addDays(currentPeriod.start, index),
    ).filter((key) => (totalsByDay.get(key) || 0) >= data.profileGoalMinutes * 60).length
    : 0;
  const activeSessionCount = (data?.studySessions || []).filter((session) => {
    const day = localDateKey(session.started_at);
    return day >= currentPeriod.start && day <= currentPeriod.end && sessionSeconds(session, now) > 0;
  }).length;
  const activeDaySeconds = Array.from({ length: Math.max(0, daysBetween(currentPeriod.start, currentPeriod.end) + 1) }, (_, index) =>
    totalsByDay.get(addDays(currentPeriod.start, index)) || 0,
  ).filter((seconds) => seconds >= MIN_ACTIVE_DAY_SECONDS);
  const averageActiveDay = activeDaySeconds.length ? totalSeconds / activeDaySeconds.length : 0;
  const longestSession = (data?.studySessions || [])
    .filter((session) => {
      const day = localDateKey(session.started_at);
      return day >= currentPeriod.start && day <= currentPeriod.end;
    })
    .reduce((longest, session) => Math.max(longest, sessionSeconds(session, now)), 0);
  const pomodoroCount = (data?.studySessions || []).filter((session) => {
    const day = localDateKey(session.started_at);
    return day >= currentPeriod.start && day <= currentPeriod.end && session.is_pomodoro === true;
  }).length;
  const streak = currentStreak(totalsByDay, today);
  const studyChart = useMemo(
    () => buildStudyChart(data?.studySessions || [], now, currentPeriod.start, currentPeriod.end, period),
    [data?.studySessions, now, currentPeriod.start, currentPeriod.end, period],
  );
  const distribution = useMemo(
    () => subjectTotals(data?.studySessions || [], data?.subjects || [], now, currentPeriod.start, currentPeriod.end).slice(0, 6),
    [data?.studySessions, data?.subjects, now, currentPeriod.start, currentPeriod.end],
  );
  const distributionTotal = distribution.reduce((sum, row) => sum + row.seconds, 0);

  const examSessions = (data?.examSessions || []).filter((session) =>
    session.status === "completed" && session.earned_points !== null && session.earned_points !== undefined
    && Number(session.total_points) > 0,
  );
  const examEarned = examSessions.reduce((sum, session) => sum + Number(session.earned_points || 0), 0);
  const examAvailable = examSessions.reduce((sum, session) => sum + Number(session.total_points || 0), 0);
  const examPercentage = examAvailable > 0 ? examEarned / examAvailable * 100 : null;
  const domainRows = (data?.examProgress || [])
    .filter((row) => Number(row.total_points) > 0 && Number(row.scored_attempts) > 0)
    .map((row) => ({
      ...row,
      percentage: Number(row.earned_points) / Number(row.total_points) * 100,
    }))
    .sort((a, b) => a.percentage - b.percentage);
  const completedTasksInPeriod = (data?.tasks || []).filter((task) => {
    const completedDay = task.completed_at ? localDateKey(task.completed_at) : "";
    return task.completed && completedDay >= currentPeriod.start && completedDay <= currentPeriod.end;
  }).length;
  const overdueTasks = (data?.tasks || []).filter((task) => !task.completed && task.due_date < today && !task.repeat_type);
  const nextTasks = (data?.tasks || [])
    .filter((task) => !task.completed && task.due_date >= today && task.due_date <= addDays(today, 7))
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  const upcoming = useMemo(
    () => parseUpcomingEvents(data?.calendarEvents || [], data?.importedTests || [], today),
    [data?.calendarEvents, data?.importedTests, today],
  );
  const currentYear = useMemo(() => {
    const active = (data?.schoolYears || []).find((year) => {
      const start = localDateKey(year.begin_date || "");
      const end = localDateKey(year.end_date || "");
      return !!start && !!end && start <= today && end >= today;
    });
    return active || (data?.schoolYears || [])[0] || null;
  }, [data?.schoolYears, today]);
  const currentAverages = (currentYear?.course_averages || [])
    .map((row) => ({ course: String(row.course || "Overig"), average: numericGrade(row.average) }))
    .filter((row) => row.average !== null)
    .sort((a, b) => (b.average || 0) - (a.average || 0));
  const latestGrades = (currentYear?.grades || [])
    .filter((grade) => numericGrade(grade.grade) !== null)
    .slice()
    .sort((a, b) => {
      const aDate = a.date ? Date.parse(a.date) : 0;
      const bDate = b.date ? Date.parse(b.date) : 0;
      return (Number.isFinite(bDate) ? bDate : 0) - (Number.isFinite(aDate) ? aDate : 0);
    })
    .slice(0, 5);

  const subjectSeconds14 = useMemo(() => {
    const entries = subjectTotals(data?.studySessions || [], data?.subjects || [], now, addDays(today, -13), today);
    return new Map(entries.map((entry) => [entry.name, entry.seconds]));
  }, [data?.studySessions, data?.subjects, now, today]);

  const insightCards = useMemo(() => buildInsights({
    total: totalSeconds,
    previousTotal: previousSeconds,
    activeDays,
    goalDays,
    overdueTasks,
    examProgress: data?.examProgress || [],
    examGoals: data?.examGoals || [],
    upcoming: upcoming.slice(0, 10),
    subjectSeconds14,
    subjects: data?.subjects || [],
    today,
  }), [totalSeconds, previousSeconds, activeDays, goalDays, overdueTasks, data?.examProgress, data?.examGoals, upcoming, subjectSeconds14, data?.subjects, today]);

  const monthStart = today.slice(0, 7) + "-01";
  const monthEndDate = keyToUtcDate(monthStart);
  monthEndDate.setUTCMonth(monthEndDate.getUTCMonth() + 1, 0);
  const monthEnd = monthEndDate.toISOString().slice(0, 10);
  const forecastEnd = forecastRange === "7"
    ? addDays(today, 7)
    : forecastRange === "30"
      ? addDays(today, 30)
      : monthEnd;
  const forecast = useMemo(
    () => buildForecast(data?.studySessions || [], now, today, forecastEnd),
    [data?.studySessions, now, today, forecastEnd],
  );
  const monthlyForecast = useMemo(
    () => buildForecast(data?.studySessions || [], now, today, monthEnd),
    [data?.studySessions, now, today, monthEnd],
  );
  const monthActualSeconds = periodSeconds(totalsByDay, monthStart, today);
  const monthPredictedSeconds = monthlyForecast.available
    ? monthlyForecast.predictions.reduce((sum, day) => sum + day.seconds, 0)
    : null;
  const projectedMonthSeconds = monthPredictedSeconds === null
    ? null
    : monthActualSeconds + monthPredictedSeconds;
  const selectedForecastSeconds = forecast.available
    ? forecast.predictions.reduce((sum, day) => sum + day.seconds, 0)
    : null;
  const forecastDistribution = useMemo(() => {
    if (!forecast.available || selectedForecastSeconds === null) return [];
    const recent = subjectTotals(
      data?.studySessions || [],
      data?.subjects || [],
      now,
      addDays(today, -27),
      today,
    );
    const total = recent.reduce((sum, row) => sum + row.seconds, 0);
    if (!total) return [];
    return recent.slice(0, 5).map((row) => ({
      name: row.name,
      seconds: selectedForecastSeconds * row.seconds / total,
    }));
  }, [forecast.available, selectedForecastSeconds, data?.studySessions, data?.subjects, now, today]);

  const forecastChart = useMemo(() => {
    const rows = [];
    const maxDate = Math.min(daysBetween(monthStart, monthEnd), 31);
    for (let index = 0; index <= maxDate; index += 1) {
      const date = addDays(monthStart, index);
      const isFuture = date > today;
      const estimate = isFuture && monthlyForecast.available
        ? monthlyForecast.predictions.find((row) => row.date === date)?.seconds
        : null;
      rows.push({
        date: formatDate(date),
        actual: date <= today ? Math.round((totalsByDay.get(date) || 0) / 60) : null,
        forecast: estimate === undefined || estimate === null ? null : Math.round(estimate / 60),
      });
    }
    return rows;
  }, [monthStart, monthEnd, today, totalsByDay, monthlyForecast]);

  const subjectExamRows = useMemo(() => {
    const grouped = new Map<string, { earned: number; total: number; attempts: number }>();
    (data?.examProgress || []).forEach((row) => {
      const current = grouped.get(row.subject) || { earned: 0, total: 0, attempts: 0 };
      current.earned += Number(row.earned_points) || 0;
      current.total += Number(row.total_points) || 0;
      current.attempts += Number(row.scored_attempts) || 0;
      grouped.set(row.subject, current);
    });
    return [...grouped.entries()]
      .filter(([, value]) => value.total > 0)
      .map(([subject, value]) => ({ subject, percentage: value.earned / value.total * 100, attempts: value.attempts }))
      .sort((a, b) => a.percentage - b.percentage);
  }, [data?.examProgress]);

  const todayLabel = formatDate(today, { weekday: "long", year: "numeric" });
  const comparisonText = changePercent === null
    ? "Nog geen vergelijkbare periode"
    : formatSignedPercent(changePercent) + " tegenover de vorige periode";

  if (!user?.id) return null;

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-7 pb-10">
      <div className="mb-3 flex flex-col items-start gap-3 sm:mb-6 sm:flex-row sm:items-center sm:justify-between sm:gap-0">
        <PageTitle>Inzicht</PageTitle>
        <div className="relative sm:mr-24">
          <div className="relative inline-flex min-w-[220px] sm:min-w-[240px] max-w-full overflow-hidden rounded-full border bg-muted p-1 transition-all duration-300 ease-out">
            <div
              className="absolute bottom-1 top-1 rounded-full bg-background shadow-sm transition-all duration-300 ease-out"
              style={{
                width: "calc((100% - 8px) / 3)",
                left: "4px",
                transform: "translateX(" + (["week", "month", "school"] as PeriodKey[]).indexOf(period) * 100 + "%",
              }}
            />
            {([
              ["week", "Week"],
              ["month", "Maand"],
              ["school", "Schooljaar"],
            ] as Array<[PeriodKey, string]>).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={period === key}
                onClick={() => setPeriod(key)}
                className={"relative z-10 flex-1 rounded-full px-3 py-2 text-sm font-medium transition-colors " + (
                  period === key ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="pointer-events-none absolute right-0 top-[calc(100%+0.3rem)] whitespace-nowrap text-xs text-muted-foreground">
            {currentPeriod.label} · {formatDate(currentPeriod.start)} – {formatDate(currentPeriod.end)}
          </p>
        </div>
      </div>

      {errorMessage && (
        <Card className="rounded-2xl border-destructive/30">
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <p className="text-sm text-destructive">{errorMessage}</p>
            <Button variant="ghost" size="sm" onClick={refresh} className="h-9 rounded-full px-3 text-muted-foreground hover:bg-background/70 hover:text-foreground">Opnieuw proberen</Button>
          </CardContent>
        </Card>
      )}

      {loading && !data && (
        <div className="flex min-h-[260px] items-center justify-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" /> Je inzichten worden samengesteld…
        </div>
      )}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              title="Totale studietijd"
              value={formatDuration(totalSeconds)}
              detail={comparisonText}
              icon={Clock3}
            />
            <MetricCard
              title="Actieve studiedagen"
              value={String(activeDays)}
              detail="Dagen met minimaal 15 minuten studie"
              icon={CalendarDays}
            />
            <MetricCard
              title="Dagdoel behaald"
              value={data.profileGoalMinutes > 0 ? goalDays + " dagen" : "Niet ingesteld"}
              detail={data.profileGoalMinutes > 0 ? "Doel: " + data.profileGoalMinutes + " minuten per dag" : "Stel een studiedoel in via je account"}
              icon={Target}
            />
            <MetricCard
              title="Huidige studiereeks"
              value={streak + " dagen"}
              detail="Op basis van minimaal 15 minuten per dag"
              icon={Flame}
            />
          </div>

          <section>
            <SectionHeading title="Studieactiviteit" description="Hoeveel tijd je in deze periode hebt geregistreerd." icon={Activity} />
            <div className="grid gap-4 xl:grid-cols-[1.65fr_1fr]">
              <Card className="rounded-2xl shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Studietijd per dag</CardTitle>
                  <CardDescription>{period === "school" ? "Opgeteld per maand" : "Geregistreerde minuten per dag"}</CardDescription>
                </CardHeader>
                <CardContent className="pt-2">
                  {studyChart.some((row) => row.minutes > 0) ? (
                    <div className="h-[260px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={studyChart} margin={{ top: 8, right: 10, bottom: 0, left: -18 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickFormatter={(value) => Math.round(value / 60) + "u"} />
                          <Tooltip
                            formatter={(value: number) => [formatDuration(value * 60), "Studietijd"]}
                            contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--popover))" }}
                          />
                          <Bar dataKey="minutes" fill="hsl(var(--primary))" radius={[5, 5, 0, 0]} maxBarSize={34} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex h-[260px] items-center justify-center text-center text-sm text-muted-foreground">
                      Nog geen studietijd geregistreerd in deze periode.
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="rounded-2xl shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Waar gaat je tijd naartoe?</CardTitle>
                  <CardDescription>Studietijd verdeeld over vakken</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 pt-2">
                  {distribution.length ? (
                    <>
                      <div className="space-y-3">
                        {distribution.map((row, index) => {
                          const percent = distributionTotal > 0 ? row.seconds / distributionTotal * 100 : 0;
                          return (
                            <div key={row.name} className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-sm">
                                <span className="truncate font-medium">{row.name}</span>
                                <span className="shrink-0 tabular-nums text-muted-foreground">{formatPercent(percent)}</span>
                              </div>
                              <div className="h-2 overflow-hidden rounded-full bg-muted">
                                <div className="h-full rounded-full" style={{ width: percent + "%", backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }} />
                              </div>
                              <p className="text-xs text-muted-foreground">{formatDuration(row.seconds)}</p>
                            </div>
                          );
                        })}
                      </div>
                      <p className="text-xs text-muted-foreground">Niet toegewezen tijd wordt apart getoond wanneer een sessie niet betrouwbaar aan een vak kan worden gekoppeld.</p>
                    </>
                  ) : (
                    <div className="flex h-[210px] items-center justify-center text-center text-sm text-muted-foreground">
                      Er is nog geen studieactiviteit per vak beschikbaar.
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <MetricCard title="Studiesessies" value={String(activeSessionCount)} detail="In de geselecteerde periode" icon={BookOpen} />
              <MetricCard title="Gemiddelde studiedag" value={formatDuration(averageActiveDay)} detail="Alleen dagen met minimaal 15 minuten" icon={Clock3} />
              <MetricCard title="Pomodoro-sessies" value={String(pomodoroCount)} detail={"Langste sessie: " + formatDuration(longestSession)} icon={Target} />
            </div>
          </section>

          <section>
            <SectionHeading title="Vooruitblik" description="Een schatting van je toekomstige, in Grutto geregistreerde studietijd." icon={TrendingUp} />
            <Card className="overflow-hidden rounded-2xl shadow-none">
              <CardHeader className="gap-3 pb-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <CardTitle className="text-base">Verwachte studietijd</CardTitle>
                  <CardDescription>Gebaseerd op je laatste vier vergelijkbare weekdagen, met meer gewicht voor recent gedrag.</CardDescription>
                </div>
                <div className="inline-flex min-h-[46px] flex-wrap items-center gap-1 rounded-full border bg-muted p-1">
                  {([
                    ["7", "7 dagen"],
                    ["30", "30 dagen"],
                    ["month", "Maandeinde"],
                  ] as Array<[ForecastRange, string]>).map(([key, label]) => (
                    <Button key={key} size="sm" variant="ghost" className={"h-9 rounded-full px-3 " + (forecastRange === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:bg-background/70 hover:text-foreground")} onClick={() => setForecastRange(key)}>
                      {label}
                    </Button>
                  ))}
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl bg-muted/60 p-4">
                    <p className="text-xs text-muted-foreground">Verwacht deze maand</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums">{projectedMonthSeconds === null ? "—" : formatDuration(projectedMonthSeconds)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">Werkelijk tot vandaag + voorspelling</p>
                  </div>
                  <div className="rounded-xl bg-muted/60 p-4">
                    <p className="text-xs text-muted-foreground">Verwacht komende periode</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums">{selectedForecastSeconds === null ? "—" : formatDuration(selectedForecastSeconds)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{forecastRange === "month" ? "Tot het einde van deze maand" : "Vanaf morgen, op basis van vergelijkbare dagen"}</p>
                  </div>
                  <div className="rounded-xl bg-muted/60 p-4">
                    <p className="text-xs text-muted-foreground">Voorspellingsbetrouwbaarheid</p>
                    <p className="mt-1 text-2xl font-semibold">{forecast.confidence}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {forecast.meanAbsoluteError === null ? "Nog geen backtest mogelijk" : "Gemiddelde afwijking: " + formatDuration(forecast.meanAbsoluteError) + " per dag"}
                    </p>
                  </div>
                </div>

                {monthlyForecast.available ? (
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={forecastChart} margin={{ top: 8, right: 10, bottom: 0, left: -18 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                        <XAxis dataKey="date" tickLine={false} axisLine={false} interval="preserveStartEnd" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                        <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickFormatter={(value) => Math.round(value / 60) + "u"} />
                        <Tooltip
                          formatter={(value: number, name: string) => [formatDuration(value * 60), name === "actual" ? "Geregistreerd" : "Voorspeld"]}
                          labelFormatter={(label) => "Dag " + label}
                          contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--popover))" }}
                        />
                        <Bar dataKey="actual" name="Geregistreerd" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={20} />
                        <Bar dataKey="forecast" name="Voorspeld" fill="hsl(var(--primary) / 0.3)" stroke="hsl(var(--primary) / 0.55)" strokeDasharray="4 2" radius={[4, 4, 0, 0]} maxBarSize={20} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed p-6 text-center">
                    <Clock3 className="mx-auto h-6 w-6 text-muted-foreground" />
                    <p className="mt-2 font-medium">Nog onvoldoende studiegeschiedenis</p>
                    <p className="mt-1 text-sm text-muted-foreground">Voor een betrouwbare berekening zijn minimaal vier weken historie en vier actieve studiedagen in de afgelopen 28 dagen nodig.</p>
                  </div>
                )}

                {forecast.available && forecastDistribution.length > 0 && (
                  <div className="border-t pt-4">
                    <div className="mb-3">
                      <h3 className="text-sm font-semibold">Verwachte verdeling per vak</h3>
                      <p className="text-xs text-muted-foreground">Verdeeld volgens je geregistreerde vakverdeling van de afgelopen 28 dagen.</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {forecastDistribution.map((row) => (
                        <div key={row.name} className="flex items-center justify-between gap-3 text-sm">
                          <span className="truncate">{row.name}</span>
                          <span className="shrink-0 font-medium tabular-nums">{formatDuration(row.seconds)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">Dit is een statistische schatting van je Grutto-timergebruik, geen voorspelling van al je daadwerkelijke studieactiviteiten. Historische afwijkingen kunnen groot zijn.</p>
              </CardContent>
            </Card>
          </section>

          <section>
            <SectionHeading title="Schoolresultaten" description="Je actuele Magister-gemiddelden en recente cijfers." icon={GraduationCap} />
            <Card className="rounded-2xl shadow-none">
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
                <div>
                  <CardTitle className="text-base">Gemiddelden per vak</CardTitle>
                  <CardDescription>{currentYear?.label || "Actuele Magister-periode"}</CardDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={() => navigate("/cijfers")} className="h-9 rounded-full px-3 text-muted-foreground hover:bg-background/70 hover:text-foreground">
                  Cijfers openen <ChevronRight className="h-4 w-4" />
                </Button>
              </CardHeader>
              <CardContent>
                {currentAverages.length ? (
                  <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
                    {currentAverages.map((row) => (
                      <button key={row.course} type="button" onClick={() => navigate("/cijfers")} className="rounded-lg py-1 text-left transition-colors hover:bg-muted/50">
                        <div className="flex items-center justify-between gap-3">
                          <span className="truncate text-sm font-medium">{row.course}</span>
                          <span className={"text-sm font-semibold tabular-nums " + ((row.average || 0) >= 5.5 ? "text-foreground" : "text-amber-600")}>{(row.average || 0).toLocaleString("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                          <div className={"h-full rounded-full " + ((row.average || 0) >= 5.5 ? "bg-primary" : "bg-amber-500")} style={{ width: Math.max(0, Math.min(100, (row.average || 0) * 10)) + "%" }} />
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl bg-muted/40 p-5 text-center">
                    <p className="text-sm font-medium">Geen actuele Magister-gemiddelden beschikbaar</p>
                    <p className="mt-1 text-xs text-muted-foreground">Koppel Magister of synchroniseer je huidige schooljaar om cijfers in Inzicht te zien.</p>
                    <Button variant="ghost" size="sm" onClick={() => navigate("/cijfers")} className="mt-3 h-9 rounded-full px-3 text-muted-foreground hover:bg-background/70 hover:text-foreground">Naar Cijfers</Button>
                  </div>
                )}
                {latestGrades.length > 0 && (
                  <div className="mt-5 border-t pt-4">
                    <h3 className="mb-3 text-sm font-semibold">Recente cijfers</h3>
                    <div className="space-y-2">
                      {latestGrades.map((grade, index) => (
                        <div key={String(grade.course) + "-" + String(grade.date) + "-" + index} className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{grade.course || "Overig"} · {grade.subtitle || grade.title || "Toets"}</p>
                            <p className="text-xs text-muted-foreground">{grade.date ? formatLongDate(grade.date) : "Datum onbekend"}{grade.pta ? " · PTA" : ""}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {Number(grade.grade_increase) > 0 && <span className="flex items-center text-xs text-emerald-600"><ArrowUpRight className="h-3.5 w-3.5" />{Number(grade.grade_increase).toLocaleString("nl-NL")}</span>}
                            <span className="text-lg font-semibold tabular-nums">{grade.grade}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <p className="mt-4 text-xs text-muted-foreground">Individuele cijfers komen uit Magister. Historische gemiddelde-snapshots zijn nog niet beschikbaar; daarom wordt hier geen fictieve gemiddelde-trendlijn getoond.</p>
              </CardContent>
            </Card>
          </section>

          <section>
            <SectionHeading title="Examenvoorbereiding" description="Je voortgang op basis van nagekeken en opgeslagen examenpogingen." icon={Award} />
            <div className="grid gap-4 xl:grid-cols-[0.8fr_1.2fr]">
              <Card className="rounded-2xl shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Totale oefenprestatie</CardTitle>
                  <CardDescription>Gewogen op basis van behaalde punten</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-semibold tabular-nums">{examPercentage === null ? "—" : formatPercent(examPercentage)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{examSessions.length} gescoorde examensessies · {examEarned.toLocaleString("nl-NL")} / {examAvailable.toLocaleString("nl-NL")} punten</p>
                  <Button variant="ghost" size="sm" onClick={() => navigate("/examentraining")} className="mt-4 h-9 rounded-full px-3 text-muted-foreground hover:bg-background/70 hover:text-foreground">
                    Examentrainer openen <ArrowRight className="h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
              <Card className="rounded-2xl shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Voortgang per vak</CardTitle>
                  <CardDescription>Geaggregeerde domeinscores uit Examentrainer</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {subjectExamRows.length ? subjectExamRows.slice(0, 6).map((row) => (
                    <div key={row.subject} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="font-medium">{row.subject}</span>
                        <span className="tabular-nums text-muted-foreground">{formatPercent(row.percentage)} · {row.attempts} pogingen</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: Math.max(0, Math.min(100, row.percentage)) + "%" }} />
                      </div>
                    </div>
                  )) : (
                    <div className="py-5 text-center text-sm text-muted-foreground">Nog geen gescoorde examendomeinen beschikbaar.</div>
                  )}
                </CardContent>
              </Card>
            </div>
            {domainRows.length > 0 && (
              <Card className="mt-4 rounded-2xl shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Onderwerpen om te herhalen</CardTitle>
                  <CardDescription>Laagste opgeslagen domeinscores. Een doel wordt alleen getoond wanneer het bij het domein past.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2">
                  {domainRows.slice(0, 6).map((row) => {
                    const goal = (data.examGoals || []).find((item) =>
                      normaliseName(item.subject) === normaliseName(row.subject)
                      && (normaliseName(item.topic) === normaliseName(row.domain_title) || normaliseName(item.topic) === normaliseName(row.domain_code)),
                    );
                    return (
                      <div key={row.subject + "-" + row.domain_code} className="rounded-xl bg-muted/40 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{row.domain_title}</p>
                            <p className="text-xs text-muted-foreground">{row.subject} · {row.scored_attempts} gescoorde pogingen</p>
                          </div>
                          <Badge variant={row.percentage >= (goal?.target_percentage || 80) ? "secondary" : "outline"}>{formatPercent(row.percentage)}</Badge>
                        </div>
                        {goal && <p className="mt-2 text-xs text-muted-foreground">Doel: {goal.target_percentage}%</p>}
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            )}
          </section>

          <section>
            <SectionHeading title="Planning en aankomende toetsen" description="Wat komt eraan en welke taken vragen aandacht?" icon={CalendarDays} />
            <div className="grid gap-4 xl:grid-cols-2">
              <Card className="rounded-2xl shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Aankomende toetsen</CardTitle>
                  <CardDescription>Bekende agenda-items in de komende 30 dagen</CardDescription>
                </CardHeader>
                <CardContent>
                  {upcoming.length ? (
                    <div className="space-y-1">
                      {upcoming.slice(0, 6).map((event) => (
                        <button key={event.id} type="button" onClick={() => navigate("/agenda")} className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-muted/60">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{event.title}</p>
                            <p className="text-xs text-muted-foreground">{formatLongDate(event.date)}</p>
                          </div>
                          <Badge variant="outline">{daysBetween(today, event.date) === 0 ? "Vandaag" : "Over " + daysBetween(today, event.date) + " d."}</Badge>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="py-7 text-center text-sm text-muted-foreground">Geen aankomende toetsmomenten herkend in je agenda.</div>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => navigate("/agenda")} className="mt-2 h-9 rounded-full px-3 text-muted-foreground hover:bg-background/70 hover:text-foreground">
                    Agenda openen <ChevronRight className="h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
              <Card className="rounded-2xl shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Taken</CardTitle>
                  <CardDescription>Je geregistreerde taakvoortgang</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-muted/50 p-3">
                      <p className="text-xs text-muted-foreground">Afgerond in periode</p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums">{completedTasksInPeriod}</p>
                    </div>
                    <div className="rounded-xl bg-muted/50 p-3">
                      <p className="text-xs text-muted-foreground">Achterstallig</p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums">{overdueTasks.length}</p>
                    </div>
                  </div>
                  {nextTasks.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Komende 7 dagen</p>
                      {nextTasks.slice(0, 5).map((task) => (
                        <button key={task.id} type="button" onClick={() => navigate("/taken")} className="flex w-full items-center justify-between gap-3 rounded-lg p-2 text-left hover:bg-muted/60">
                          <span className="min-w-0 truncate text-sm">{task.title}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">{formatDate(task.due_date)}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">Geen openstaande taken met een deadline in de komende zeven dagen.</p>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => navigate("/taken")} className="h-9 rounded-full px-3 text-muted-foreground hover:bg-background/70 hover:text-foreground">
                    Taken openen <ChevronRight className="h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
            </div>
          </section>

          <section>
            <SectionHeading title="Jouw inzichten" description="Automatisch gevonden patronen en aandachtspunten op basis van je gegevens." icon={Target} />
            {insightCards.length ? (
              <div className="grid gap-3 lg:grid-cols-3">
                {insightCards.map((insight) => (
                  <Card key={insight.id} className="rounded-2xl shadow-none">
                    <CardContent className="flex h-full flex-col p-4">
                      <div className="flex items-center gap-2">
                        {insight.kind === "positive"
                          ? <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                          : insight.kind === "warning"
                            ? <AlertTriangle className="h-5 w-5 text-amber-600" />
                            : <Activity className="h-5 w-5 text-muted-foreground" />}
                        <h3 className="font-semibold">{insight.title}</h3>
                      </div>
                      <p className="mt-3 flex-1 text-sm leading-6 text-muted-foreground">{insight.description}</p>
                      <Button variant="ghost" size="sm" className="mt-3 h-9 w-fit rounded-full px-3 text-muted-foreground hover:bg-background/70 hover:text-foreground" onClick={() => navigate(insight.destination)}>
                        {insight.action} <ArrowRight className="h-4 w-4" />
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card className="rounded-2xl shadow-none">
                <CardContent className="flex items-center gap-3 p-5">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">Er zijn nog geen opvallende patronen</p>
                    <p className="text-xs text-muted-foreground">Zodra er meer studie-, examen- en planningsgegevens beschikbaar zijn, verschijnen hier persoonlijke inzichten.</p>
                  </div>
                </CardContent>
              </Card>
            )}
          </section>
        </>
      )}
    </div>
  );
}
