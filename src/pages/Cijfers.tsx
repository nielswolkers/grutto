import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChevronRight, CheckCircle2, UserX, Clock3, CalendarDays, RefreshCw, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HorizontalScrollFade } from "@/components/ui/horizontal-scroll-fade";
import { loadYears, getConnection, autoSync, numericGrade, classOf, type SchoolYear, type GradeRow } from "@/lib/magister";
import { useMagisterConnect } from "@/components/magister/MagisterConnectFlow";

function formatGradeDate(value?: string) {
  if (!value) return "Datum onbekend";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  const time = date.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
  const dateDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const today = new Date();
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const dayDifference = Math.round((todayDay - dateDay) / 86400000);

  if (dayDifference === 0) return "vandaag om " + time;
  if (dayDifference === 1) return "gisteren om " + time;

  const dayLabel = date.toLocaleDateString("nl-NL", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(date.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
  });
  return dayLabel + ", " + time;
}

function LatestGradeCard({
  grade,
  index,
  yearId,
  onOpen,
}: {
  grade: GradeRow;
  index: number;
  yearId: number;
  onOpen: (course: string, yearId: number) => void;
}) {
  const featured = index === 0;
  const course = grade.course || "Overig";
  const secondary = grade.subtitle || grade.title || "Cijfer";
  return (
    <button
      type="button"
      onClick={() => onOpen(course, yearId)}
      aria-label={"Open cijfers voor " + course + ", " + (grade.grade || "feedback")}
      className={
        "flex w-full min-w-0 items-center justify-between gap-3 rounded-2xl border p-4 text-left transition " +
        (featured
          ? "border-primary bg-primary text-primary-foreground shadow-sm"
          : "border-border bg-card hover:border-primary/30 hover:bg-secondary/40")
      }
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold leading-5">{course}</span>
        <span className={"mt-1 block truncate text-sm " + (featured ? "text-primary-foreground/85" : "text-muted-foreground")}>
          {secondary}
        </span>
        <span className={"mt-1 block text-xs " + (featured ? "text-primary-foreground/80" : "text-muted-foreground")}>
          {formatGradeDate(grade.date)}
        </span>
        {grade.pta && (
          <span className={"mt-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold " + (featured ? "bg-white/15 text-white" : "bg-primary/10 text-primary")}>
            PTA
          </span>
        )}
      </span>
      <span className="flex shrink-0 flex-col items-end justify-center">
        {grade.grade ? (
          <span className="text-xl font-bold tabular-nums">{grade.grade}</span>
        ) : (
          <MessageSquare className="h-5 w-5" />
        )}
        {grade.weight && (
          <span className={"mt-0.5 text-xs " + (featured ? "text-primary-foreground/85" : "text-muted-foreground")}>
            {grade.weight}x
          </span>
        )}
      </span>
    </button>
  );
}

export default function Cijfers() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [years, setYears] = useState<SchoolYear[]>([]);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [syncing, setSyncing] = useState(false);
  const connect = useMagisterConnect();

  const refresh = async () => {
    const [conn, ys] = await Promise.all([getConnection(), loadYears()]);
    setConnected(!!conn);
    setYears(ys);
  };
  useEffect(() => {
    refresh();
    const h = () => refresh();
    window.addEventListener("magister-updated", h);
    return () => window.removeEventListener("magister-updated", h);
  }, []);

  const yearId = Number(params.get("jaar")) || years[0]?.id;
  const year = years.find((y) => y.id === yearId) ?? years[0];

  const averages = useMemo(() => (year?.course_averages ?? [])
    .map((a) => ({ course: a.course, average: numericGrade(a.average), shown: a.average }))
    .filter((a) => a.average !== null)
    .sort((a, b) => a.course.localeCompare(b.course)), [year]);

  const courses = useMemo(() => {
    const set = new Set<string>([...(year?.grades ?? []).map((g) => g.course || "Overig"), ...averages.map((a) => a.course)]);
    return [...set].sort((a, b) => a.localeCompare(b)).map((c) => ({ course: c, average: year?.course_averages.find((a) => a.course === c)?.average }));
  }, [year, averages]);

  const latestGrades = useMemo(() => (year?.grades ?? [])
    .slice()
    .sort((a, b) => {
      const aDate = a.date ? Date.parse(a.date) : 0;
      const bDate = b.date ? Date.parse(b.date) : 0;
      return (Number.isFinite(bDate) ? bDate : 0) - (Number.isFinite(aDate) ? aDate : 0);
    }), [year]);

  if (connected === null) return <div className="p-8 text-muted-foreground">Laden…</div>;

  if (!connected || !years.length) return (
    <div className="flex min-h-[70vh] items-center justify-center p-6">
      <div className="max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
        <p className="text-lg font-medium">Magister is nog niet gekoppeld aan Grutto. Verbind met Magister om je cijfers weer te geven.</p>
        <Button onClick={connect.start} disabled={connect.busy} className="mt-6 rounded-full bg-primary px-6 text-primary-foreground hover:bg-primary/90">Verbinden met Magister</Button>
      </div>
      {connect.element}
    </div>
  );

  const attendance = year?.attendance;
  const attendancePercentage = attendance
    ? Math.max(0, Math.min(100, Number(attendance.percentage) || 0))
    : 0;
  const sync = async () => {
    setSyncing(true);
    await autoSync();
    setSyncing(false);
  };
  const openCourse = (course: string, selectedYearId: number) => {
    navigate("/cijfers/vak/" + encodeURIComponent(course) + "?jaar=" + selectedYearId);
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-6 p-6">
      <div className="flex items-center justify-between gap-3">
        <HorizontalScrollFade className="flex min-w-0 gap-1 overflow-x-auto overscroll-x-contain rounded-full bg-muted p-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {years.map((y) => (
            <button key={y.id} onClick={() => setParams({ jaar: String(y.id) })}
              className={"shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition " + (y.id === year?.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}>
              {classOf(y.label)}
            </button>
          ))}
        </HorizontalScrollFade>
        <button aria-label="Synchroniseren" onClick={sync} disabled={syncing} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition hover:bg-secondary">
          <RefreshCw size={16} className={syncing ? "animate-spin" : ""} />
        </button>
      </div>

      <div className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="mb-3 text-xl font-semibold">Gemiddeldes</h2>
            {averages.length ? (
              <div className="h-[320px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={averages} margin={{ top: 8, right: 8, left: -20, bottom: 40 }}>
                    <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="course" interval={0} angle={-30} textAnchor="end" height={60} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                    <YAxis domain={[1, 10]} ticks={[1, 5, 10]} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                    <ReferenceLine y={5.5} stroke="hsl(var(--destructive))" strokeDasharray="10 6" strokeWidth={2} />
                    <Tooltip cursor={{ fill: "hsl(var(--muted))" }} formatter={(_v, _n, p: any) => [p.payload.shown, "Gemiddelde"]} />
                    <Bar dataKey="average" fill="hsl(var(--primary))" radius={[10, 10, 4, 4]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : <p className="py-10 text-center text-sm text-muted-foreground">Nog geen gemiddeldes voor dit jaar.</p>}
          </section>

          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">Gemiddelde per vak</h2>
              <span className="text-xs text-muted-foreground">{courses.length} vakken</span>
            </div>
            {courses.length ? (
              <div className="divide-y divide-border">
                {courses.map(({ course, average }) => {
                  const n = numericGrade(average);
                  return (
                    <button key={course} onClick={() => navigate("/cijfers/vak/" + encodeURIComponent(course) + "?jaar=" + year?.id)}
                      className="flex w-full items-center gap-4 rounded-xl px-3 py-3 text-left transition hover:bg-secondary/50">
                      <span className={"flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-base font-semibold tabular-nums " + (n === null ? "bg-muted text-muted-foreground" : n >= 5.5 ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive")}>{average ?? "—"}</span>
                      <span className="min-w-0 flex-1 truncate text-base font-medium">{course}</span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
                    </button>
                  );
                })}
              </div>
            ) : <p className="py-8 text-center text-sm text-muted-foreground">Nog geen vakgemiddeldes voor dit jaar.</p>}
          </section>

          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">Aanwezigheid</h2>
                <p className="mt-1 text-sm text-muted-foreground">Dit schooljaar</p>
              </div>
              {attendance && attendance.total_lessons > 0 && (
                <div className="rounded-2xl bg-primary/10 px-4 py-2 text-right">
                  <p className="text-3xl font-bold tracking-tight text-primary tabular-nums">
                    {attendancePercentage}<span className="ml-0.5 text-lg">%</span>
                  </p>
                  <p className="text-xs font-medium text-primary/80">Aanwezig</p>
                </div>
              )}
            </div>
            {attendance && attendance.total_lessons > 0 ? (
              <>
                <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: attendancePercentage + "%" }} />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {attendance.present} van {attendance.total_lessons - attendance.excused} lessen aanwezig
                </p>
                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <MiniStat icon={<CheckCircle2 size={15} />} label="Aanwezig" value={attendance.present} />
                  <MiniStat icon={<UserX size={15} />} label="Afwezig" value={attendance.absent} />
                  <MiniStat icon={<Clock3 size={15} />} label="Te laat" value={attendance.late} />
                  <MiniStat icon={<CalendarDays size={15} />} label="Geoorloofd" value={attendance.excused} />
                </div>
              </>
            ) : <p className="rounded-xl bg-muted/50 px-4 py-6 text-center text-sm text-muted-foreground">Geen aanwezigheidsgegevens ontvangen.</p>}
          </section>
        </div>

        <aside className="h-[520px] min-w-0 xl:sticky xl:top-6 xl:h-[calc(100vh-3rem)] xl:max-h-[820px]">
          <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <h2 className="text-xl font-semibold">Laatste cijfers</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Nieuwste resultaten bovenaan</p>
              </div>
              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-primary">
                {latestGrades.length}
              </span>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 [scrollbar-width:thin]">
              {latestGrades.length ? latestGrades.map((grade, index) => (
                <LatestGradeCard
                  key={grade.column_id + "-" + index}
                  grade={grade}
                  index={index}
                  yearId={year.id}
                  onOpen={openCourse}
                />
              )) : (
                <div className="flex h-full min-h-40 flex-col items-center justify-center rounded-xl bg-muted/40 px-5 text-center">
                  <p className="font-medium">Nog geen cijfers</p>
                  <p className="mt-1 text-sm text-muted-foreground">Nieuwe resultaten verschijnen hier automatisch bovenaan.</p>
                </div>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function MiniStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-muted/40 px-2 py-3 text-center">
      <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        <span>{label}</span>
      </div>
      <p className="mt-1 text-base font-semibold tabular-nums text-foreground">{value}</p>
    </div>
  );
}
