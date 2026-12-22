import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChevronRight, ChevronDown, CheckCircle2, UserX, Clock3, CalendarDays, RefreshCw, MessageSquare, ArrowUpRight, Share2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HorizontalScrollFade } from "@/components/ui/horizontal-scroll-fade";
import { loadYears, getConnection, autoSync, numericGrade, formatGradeIncrease, classOf, type SchoolYear, type GradeRow } from "@/lib/magister";
import { useMagisterConnect } from "@/components/magister/MagisterConnectFlow";
import GradeShareDialog from "@/components/GradeShareDialog";
import { PageTitle } from "@/components/PageTitle";

function isMagisterCode(value?: string) {
  return !!value && /^[a-z]{2,6}\d{2,8}$/i.test(value.trim());
}

function formatFullGradeDate(value?: string) {
  if (!value) return "Niet beschikbaar";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("nl-NL", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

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
  yearLabel,
  onOpen,
}: {
  grade: GradeRow;
  index: number;
  yearLabel: string;
  onOpen: (grade: GradeRow, yearLabel: string) => void;
}) {
  const featured = index === 0;
  const course = grade.course || "Overig";
  const showCourse = !isMagisterCode(course);
  const secondary = [grade.subtitle, grade.title].find((value) => value && !isMagisterCode(value)) || "Cijfer";
  const cardStyle = featured
    ? "border-primary bg-primary text-primary-foreground shadow-sm"
    : "border-border bg-card hover:border-primary/30 hover:bg-secondary/40";

  return (
    <div className={"group flex w-full min-w-0 items-center gap-3 rounded-2xl border p-4 transition " + cardStyle}>
      <button
        type="button"
        onClick={() => onOpen(grade, yearLabel)}
        aria-label={"Open cijfers voor " + course}
        className="min-w-0 flex-1 text-left"
      >
        {showCourse && (
          <span className="flex min-w-0 items-center gap-2">
            <span className="block truncate text-[15px] font-semibold leading-5">{course}</span>
          </span>
        )}
        <span className={"mt-1 block truncate text-sm " + (featured ? "text-primary-foreground/85" : "text-muted-foreground")}>
          {secondary}
        </span>
        <span className="mt-1 block text-xs text-muted-foreground" style={featured ? { color: "hsl(var(--primary-foreground) / 0.8)" } : undefined}>
          {formatGradeDate(grade.date)}
        </span>
        {typeof grade.grade_increase === "number" && grade.grade_increase > 0 && (
          <span className={"mt-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold " + (featured ? "bg-white/15 text-white" : "bg-primary/10 text-primary")}>
            <ArrowUpRight className="mr-0.5 h-3 w-3" aria-hidden="true" />+{formatGradeIncrease(grade.grade_increase)}
          </span>
        )}
      </button>

      <div className="flex shrink-0 flex-col items-end justify-center">
        <button
          type="button"
          onClick={() => onOpen(grade, yearLabel)}
          aria-label={"Open cijfer " + (grade.grade || "feedback") + " voor " + course}
          className="text-xl font-bold tabular-nums"
        >
          {grade.grade || <MessageSquare className="h-5 w-5" />}
        </button>
        {(grade.weight || grade.pta) && (
          <span className={"mt-0.5 inline-flex items-center gap-1 text-xs " + (featured ? "text-primary-foreground/85" : "text-muted-foreground")}>
            {grade.weight && <span>{grade.weight}x</span>}
            {grade.pta && (
              <span className={"rounded-full px-1.5 py-0.5 text-[9px] font-semibold " + (featured ? "bg-white/15 text-white" : "bg-primary/10 text-primary")}>
                PTA
              </span>
            )}
          </span>
        )}
      </div>
    </div>
  );
}

export default function Cijfers() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [years, setYears] = useState<SchoolYear[]>([]);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [syncing, setSyncing] = useState(false);
  const connect = useMagisterConnect();
  const [gradeToShare, setGradeToShare] = useState<GradeRow | null>(null);
  const [selectedGrade, setSelectedGrade] = useState<{ grade: GradeRow; yearLabel: string } | null>(null);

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

  if (connected === null) return (
    <div className="space-y-6 p-8">
      <PageTitle className="-ml-8 -mt-8">Cijfers</PageTitle>
      <p className="text-muted-foreground">Laden…</p>
    </div>
  );

  if (!connected || !years.length) return (
    <div className="w-full max-w-[1440px] p-6">
      <PageTitle className="-ml-6 -mt-6 mb-6">Cijfers</PageTitle>
      <div className="flex min-h-[70vh] items-center justify-center">
      <div className="max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
        <p className="text-lg font-medium">Magister is nog niet gekoppeld aan Grutto. Verbind met Magister om je cijfers weer te geven.</p>
        <Button onClick={connect.start} disabled={connect.busy} className="mt-6 rounded-full bg-primary px-6 text-primary-foreground hover:bg-primary/90">Verbinden met Magister</Button>
      </div>
      {connect.element}
      </div>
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
  return (
    <div className="w-full max-w-full space-y-6 p-6">
      <div className="-mt-6 -mr-6 flex items-start justify-between">
        <div className="min-w-0">
          <PageTitle className="-ml-6">Cijfers</PageTitle>
        </div>
        <div className="mr-24 inline-flex min-h-[46px] flex-shrink-0 items-center overflow-visible rounded-full border bg-muted p-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-9 min-w-[76px] justify-between gap-2 rounded-full px-3 text-muted-foreground hover:bg-background/70 hover:text-foreground"
                aria-label="Schooljaar selecteren"
              >
                <span>{classOf(year.label)}</span>
                <ChevronDown className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[128px] rounded-xl">
              <DropdownMenuRadioGroup
                value={String(year.id)}
                onValueChange={(value) => setParams({ jaar: value })}
              >
                {years.map((y) => (
                  <DropdownMenuRadioItem key={y.id} value={String(y.id)} className="rounded-lg">
                    {classOf(y.label)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 flex-shrink-0 rounded-full text-muted-foreground hover:bg-background/70 hover:text-foreground"
            aria-label="Synchroniseren"
            onClick={sync}
            disabled={syncing}
          >
            <RefreshCw className={syncing ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
          </Button>
        </div>
      </div>

      <div className="-ml-6 grid w-full max-w-[1440px] min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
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
            <h2 className="mb-3 text-xl font-semibold">Gemiddelde per vak</h2>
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
            <h2 className="mb-5 text-xl font-semibold">Aanwezigheid</h2>
            {attendance && attendance.total_lessons > 0 ? (
              <>
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                  <div
                    className="relative flex h-32 w-32 shrink-0 items-center justify-center rounded-full p-[10px]"
                    style={{
                      background: `conic-gradient(hsl(var(--primary)) 0%, hsl(var(--primary)) ${attendancePercentage}%, hsl(var(--muted)) ${attendancePercentage}%, hsl(var(--muted)) 100%)`,
                    }}
                    role="img"
                    aria-label={`Aanwezigheid: ${attendancePercentage} procent`}
                  >
                    <div className="flex h-full w-full flex-col items-center justify-center rounded-full bg-card shadow-inner">
                      <span className="text-2xl font-bold tracking-tight tabular-nums text-primary">{attendancePercentage}%</span>
                      <span className="text-[11px] font-medium text-muted-foreground">aanwezig</span>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {attendance.present} van {attendance.total_lessons - attendance.excused} lessen aanwezig
                  </p>
                </div>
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
            <div className="shrink-0 border-b border-border px-5 py-4">
              <h2 className="text-xl font-semibold">Laatste cijfers</h2>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 [scrollbar-width:thin]">
              {latestGrades.length ? latestGrades.map((grade, index) => (
                <LatestGradeCard
                  key={grade.column_id + "-" + index}
                  grade={grade}
                  index={index}
                  yearLabel={year.label}
                  onOpen={(selected, label) => setSelectedGrade({ grade: selected, yearLabel: label })}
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
      <Dialog open={!!selectedGrade} onOpenChange={(open) => !open && setSelectedGrade(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto rounded-2xl">
          {selectedGrade && (
            <>
              <DialogHeader className="pr-6">
                <DialogTitle>{selectedGrade.grade.title?.trim() || "Cijfer voor " + (selectedGrade.grade.course || "vak")}</DialogTitle>
                <p className="text-sm text-muted-foreground">{selectedGrade.grade.course || "Vak onbekend"}</p>
              </DialogHeader>

              <div className="flex flex-col items-center gap-2 py-3">
                <span className="text-5xl font-bold tabular-nums">{selectedGrade.grade.grade?.trim() || "—"}</span>
                {typeof selectedGrade.grade.grade_increase === "number" && selectedGrade.grade.grade_increase > 0 && (
                  <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                    <ArrowUpRight className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                    +{formatGradeIncrease(selectedGrade.grade.grade_increase)} verhoging
                  </span>
                )}
              </div>

              <div className="space-y-2 text-sm">
                {([
                  ["Ondertitel", selectedGrade.grade.subtitle?.trim() || "Niet beschikbaar"],
                  ["Weging", selectedGrade.grade.weight ? selectedGrade.grade.weight + "x" : "Niet beschikbaar"],
                  ["Datum", formatFullGradeDate(selectedGrade.grade.date)],
                  ["Periode", selectedGrade.grade.period || "Niet beschikbaar"],
                  ["PTA", selectedGrade.grade.pta ? "Ja" : "Nee"],
                  ["Voldoende", selectedGrade.grade.passed == null ? "Onbekend" : selectedGrade.grade.passed ? "Ja" : "Nee"],
                  ["Leerjaar / schooljaar", selectedGrade.yearLabel || "Niet beschikbaar"],
                ] as [string, string][]).map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-4 rounded-xl bg-secondary/40 px-4 py-2.5">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="text-right font-medium">{value}</span>
                  </div>
                ))}
              </div>

              <Button
                type="button"
                className="w-full rounded-full"
                onClick={() => {
                  setGradeToShare(selectedGrade.grade);
                  setSelectedGrade(null);
                }}
              >
                <Share2 className="mr-2 h-4 w-4" />
                Deel cijfer
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
      {gradeToShare && (
        <GradeShareDialog
          grade={gradeToShare}
          open={!!gradeToShare}
          onClose={() => setGradeToShare(null)}
        />
      )}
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
