import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  RefreshCw,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageTitle } from "@/components/PageTitle";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import {
  loadYears,
  autoSync,
  numericGrade,
  formatGradeIncrease,
  classOf,
  type SchoolYear,
  type GradeRow,
} from "@/lib/magister";

const fmt = (value?: string) => {
  if (!value) return "—";
  const date = parseDate(value);
  return date
    ? date.toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })
    : value;
};

function parseDate(value?: string | null): Date | null {
  const raw = value?.trim() ?? "";
  if (!raw) return null;
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function numericWeight(value?: string | null): number | null {
  const normalized = value?.trim().replace(",", ".") ?? "";
  const match = normalized.match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const weight = Number(match[0]);
  return Number.isFinite(weight) && weight >= 0 ? weight : null;
}

function effectiveWeight(grade: GradeRow): number {
  const weight = numericWeight(grade.weight);
  // A missing weight is treated as 1. An explicit 0 is intentionally excluded.
  return weight === null ? 1 : weight;
}

function weightedAverage(grades: GradeRow[]): { average: number | null; totalWeight: number } {
  let total = 0;
  let weightTotal = 0;
  for (const grade of grades) {
    const value = numericGrade(grade.grade);
    const weight = effectiveWeight(grade);
    if (value === null || weight <= 0) continue;
    total += value * weight;
    weightTotal += weight;
  }
  return {
    average: weightTotal > 0 ? total / weightTotal : null,
    totalWeight: weightTotal,
  };
}

function formatNumber(value: number, digits = 1): string {
  return value.toLocaleString("nl-NL", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatWeight(value?: string): string {
  const raw = value?.trim();
  if (!raw) return "—";
  if (/%|x$/i.test(raw)) return raw;
  return raw + "x";
}

function getSchoolYearChart(
  year: SchoolYear | undefined,
  rows: GradeRow[],
): Array<{ month: string; average: number }> {
  if (!year) return [];
  const start = parseDate(year.begin);
  const end = parseDate(year.end);
  if (!start || !end) return [];

  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (start > todayStart) return [];

  const chartEnd = end < todayStart ? end : todayStart;
  const firstMonth = new Date(start.getFullYear(), start.getMonth(), 1);
  const lastMonth = new Date(chartEnd.getFullYear(), chartEnd.getMonth(), 1);

  const datedGrades = rows
    .map((grade) => ({ grade, date: parseDate(grade.date) }))
    .filter((entry): entry is { grade: GradeRow; date: Date } =>
      Boolean(entry.date && entry.date >= start && entry.date <= chartEnd && numericGrade(entry.grade.grade) !== null)
    );

  const data: Array<{ month: string; average: number }> = [];
  const cursor = new Date(firstMonth);
  while (cursor <= lastMonth) {
    const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 23, 59, 59);
    const cutoff = monthEnd < chartEnd ? monthEnd : chartEnd;
    const accumulated = datedGrades
      .filter((entry) => entry.date <= cutoff)
      .map((entry) => entry.grade);
    const result = weightedAverage(accumulated);
    if (result.average !== null) {
      data.push({
        month: cursor.toLocaleDateString("nl-NL", { month: "short" }),
        average: Math.round(result.average * 100) / 100,
      });
    }
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return data;
}

function GradeCalculator({
  title,
  inputLabel,
  inputValue,
  onInputChange,
  weightValue,
  onWeightChange,
  resultLabel,
  result,
  resultNote,
  shortcut,
  shortcutLabel,
}: {
  title: string;
  inputLabel: string;
  inputValue: string;
  onInputChange: (value: string) => void;
  weightValue: string;
  onWeightChange: (value: string) => void;
  resultLabel: string;
  result: string;
  resultNote: string;
  shortcut?: () => void;
  shortcutLabel?: string;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <div className="border-b border-border px-5 py-4">
        <h2 className="text-xl font-semibold">{title}</h2>
      </div>
      <div className="space-y-4 p-5">
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor={title === "Wat moet ik halen?" ? "target-average" : "expected-grade"}>
            {inputLabel}
          </label>
          <input
            id={title === "Wat moet ik halen?" ? "target-average" : "expected-grade"}
            type="number"
            min="0"
            max="10"
            step="0.1"
            inputMode="decimal"
            value={inputValue}
            onChange={(event) => onInputChange(event.target.value)}
            className="h-11 w-full rounded-xl border border-input bg-background px-3 text-base tabular-nums outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
          />
          {shortcut && (
            <Button type="button" variant="outline" size="sm" onClick={shortcut} className="mt-2 h-8 rounded-full px-3 text-xs">
              {shortcutLabel}
            </Button>
          )}
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor={title === "Wat moet ik halen?" ? "target-weight" : "expected-weight"}>
            Weging van dit cijfer
          </label>
          <div className="relative">
            <input
              id={title === "Wat moet ik halen?" ? "target-weight" : "expected-weight"}
              type="number"
              min="0.1"
              max="1000"
              step="0.1"
              inputMode="decimal"
              value={weightValue}
              onChange={(event) => onWeightChange(event.target.value)}
              className="h-11 w-full rounded-xl border border-input bg-background px-3 pr-10 text-base tabular-nums outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">×</span>
          </div>
        </div>

        <div className="rounded-xl bg-primary/5 px-4 py-4">
          <p className="text-xs font-medium text-muted-foreground">{resultLabel}</p>
          <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums text-primary">{result}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{resultNote}</p>
        </div>
      </div>
    </section>
  );
}

export default function CijfersVak() {
  const { course = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const [years, setYears] = useState<SchoolYear[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [open, setOpen] = useState<GradeRow | null>(null);
  const [targetAverage, setTargetAverage] = useState("5.5");
  const [targetWeight, setTargetWeight] = useState("1");
  const [expectedGrade, setExpectedGrade] = useState("7.0");
  const [expectedWeight, setExpectedWeight] = useState("1");
  const back = useBackNavigation("/cijfers?jaar=" + (params.get("jaar") ?? ""));

  useEffect(() => {
    const refreshYears = () => {
      void loadYears().then(setYears);
    };
    refreshYears();
    window.addEventListener("magister-updated", refreshYears);
    return () => window.removeEventListener("magister-updated", refreshYears);
  }, []);

  const sync = async () => {
    setSyncing(true);
    try {
      await autoSync();
      setYears(await loadYears());
    } finally {
      setSyncing(false);
    }
  };

  const year = years.find((y) => y.id === Number(params.get("jaar"))) ?? years[0];
  const name = decodeURIComponent(course);
  const rows = useMemo(
    () => (year?.grades ?? [])
      .filter((grade) => (grade.course || "Overig") === name)
      .slice()
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
    [year, name],
  );
  const averageText = year?.course_averages.find((entry) => entry.course === name)?.average;
  const importedAverage = numericGrade(averageText);
  const gradeStats = useMemo(() => weightedAverage(rows), [rows]);
  const currentAverage = importedAverage ?? gradeStats.average;
  const numericRows = useMemo(
    () => rows.filter((grade) => numericGrade(grade.grade) !== null),
    [rows],
  );
  const passedCount = numericRows.filter((grade) => (numericGrade(grade.grade) ?? 0) >= 5.5).length;
  const passedPercentage = numericRows.length ? Math.round((passedCount / numericRows.length) * 100) : null;

  const defaultUpcomingWeight = useMemo(() => {
    const ptaWeights = rows
      .filter((grade) => grade.pta)
      .map((grade) => numericWeight(grade.weight))
      .filter((weight): weight is number => weight !== null && weight > 0);
    if (ptaWeights.length) return Math.min(...ptaWeights);

    const otherWeights = rows
      .map((grade) => numericWeight(grade.weight))
      .filter((weight): weight is number => weight !== null && weight > 0);
    return otherWeights.length ? Math.max(...otherWeights) : 1;
  }, [rows]);

  useEffect(() => {
    const value = String(defaultUpcomingWeight);
    setTargetWeight(value);
    setExpectedWeight(value);
  }, [defaultUpcomingWeight]);

  const chartData = useMemo(() => getSchoolYearChart(year, rows), [year, rows]);
  const isCurrentSchoolYear = chartData.length > 0;

  const parseInput = (value: string): number | null => {
    const normalized = value.trim().replace(",", ".");
    if (!normalized) return null;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const goal = parseInput(targetAverage);
  const goalWeight = parseInput(targetWeight);
  const requiredGrade = currentAverage !== null && gradeStats.totalWeight > 0 && goal !== null && goal >= 0 && goal <= 10 && goalWeight !== null && goalWeight > 0
    ? (goal * (gradeStats.totalWeight + goalWeight) - currentAverage * gradeStats.totalWeight) / goalWeight
    : null;

  const expected = parseInput(expectedGrade);
  const expectedWeightValue = parseInput(expectedWeight);
  const projectedAverage = currentAverage !== null && gradeStats.totalWeight > 0 && expected !== null && expected >= 0 && expected <= 10 && expectedWeightValue !== null && expectedWeightValue > 0
    ? (currentAverage * gradeStats.totalWeight + expected * expectedWeightValue) / (gradeStats.totalWeight + expectedWeightValue)
    : null;

  const requiredDisplay = requiredGrade === null
    ? "—"
    : formatNumber(requiredGrade <= 0 ? 0 : requiredGrade);
  const requiredNote = requiredGrade === null
    ? "Vul een gewenst gemiddelde en een positieve weging in. Er zijn cijfers met een weging nodig."
    : requiredGrade > 10
      ? "Je hebt meer dan een 10 nodig. Met één extra cijfer is dit gemiddelde niet haalbaar."
      : requiredGrade <= 0
        ? "Je staat al op dit gemiddelde: zelfs een 0,0 op dit cijfer houdt je op of boven je doel."
        : "Dit cijfer heb je minimaal nodig om op een " + formatNumber(goal ?? 0) + " uit te komen.";

  const projectedDisplay = projectedAverage === null ? "—" : formatNumber(projectedAverage);
  const projectedNote = projectedAverage === null
    ? "Vul het cijfer dat je verwacht en de bijbehorende weging in."
    : "Je nieuwe gemiddelde als je een " + formatNumber(expected ?? 0) + " haalt met weging " + formatNumber(expectedWeightValue ?? 0) + "×.";

  return (
    <div className="w-full max-w-full space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={back}
            aria-label="Terug"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-secondary"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <PageTitle>{name}</PageTitle>
          </div>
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
                <span>{year ? classOf(year.label) : "Klas"}</span>
                <ChevronDown className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[128px] rounded-xl">
              <DropdownMenuRadioGroup
                value={year ? String(year.id) : ""}
                onValueChange={(value) => setParams({ jaar: value })}
              >
                {years.map((schoolYear) => (
                  <DropdownMenuRadioItem key={schoolYear.id} value={String(schoolYear.id)} className="rounded-lg">
                    {classOf(schoolYear.label)}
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

      <div className="grid w-full max-w-full min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <main className="min-w-0 space-y-6">
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="mb-3">
              <h2 className="text-xl font-semibold">Maandelijks gemiddelde</h2>
            </div>
            {chartData.length ? (
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 10, right: 12, left: -18, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[1, 10]}
                      ticks={[1, 5.5, 10]}
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine y={5.5} stroke="hsl(var(--destructive))" strokeDasharray="6 5" />
                    <Tooltip
                      formatter={(value) => [typeof value === "number" ? formatNumber(value, 2) : "—", "Gemiddelde"]}
                      contentStyle={{
                        background: "hsl(var(--popover))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: 12,
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="average"
                      stroke="hsl(var(--primary))"
                      strokeWidth={3}
                      dot={{ r: 3, fill: "hsl(var(--primary))" }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex h-[220px] flex-col items-center justify-center rounded-xl bg-muted/30 px-5 text-center">
                <p className="font-medium">Nog geen maandhistorie</p>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  De grafiek toont de ontwikkeling binnen het geselecteerde schooljaar en verschijnt zodra er gedateerde cijfers beschikbaar zijn.
                </p>
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <p className="text-sm font-medium text-muted-foreground">Voldoende</p>
              <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">
                {passedPercentage === null ? "—" : passedPercentage + "%"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {numericRows.length ? passedCount + " van " + numericRows.length + " cijfers is 5,5 of hoger" : "Nog geen cijfers met een resultaat"}
              </p>
            </section>
            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <p className="text-sm font-medium text-muted-foreground">Huidig gemiddelde</p>
              <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">
                {currentAverage === null ? "—" : formatNumber(currentAverage)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {importedAverage !== null ? "Gemiddelde uit Magister" : "Berekend uit de cijfers en hun weging"}
              </p>
            </section>
          </div>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold">Alle cijfers</h2>
            <div className="divide-y divide-border border-y border-border">
              {rows.length ? rows.map((grade, index) => {
                const value = numericGrade(grade.grade);
                return (
                  <button
                    key={grade.column_id ?? (grade.date ?? "") + "-" + index}
                    type="button"
                    onClick={() => setOpen(grade)}
                    className="flex w-full min-w-0 items-center gap-4 py-4 text-left transition hover:bg-secondary/40"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{grade.title || "Toets"}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>{fmt(grade.date)}</span>
                        <span>·</span>
                        <span>Weging {formatWeight(grade.weight)}</span>
                        {grade.pta && <span className="rounded-full bg-orange-100 px-2 py-0.5 font-medium text-orange-600">PTA</span>}
                        {typeof grade.grade_increase === "number" && grade.grade_increase > 0 && (
                          <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />+{formatGradeIncrease(grade.grade_increase)}
                          </span>
                        )}
                      </p>
                    </div>
                    <span className={"shrink-0 rounded-xl px-3 py-1.5 font-semibold tabular-nums " + (
                      value === null ? "bg-muted text-muted-foreground" : value >= 5.5 ? "bg-primary/15 text-primary" : "bg-destructive/10 text-destructive"
                    )}>
                      {grade.grade || "—"}
                    </span>
                  </button>
                );
              }) : (
                <p className="py-8 text-center text-sm text-muted-foreground">Geen toetsen gevonden.</p>
              )}
            </div>
          </section>
        </main>

        <aside className="min-w-0 space-y-4 xl:sticky xl:top-6">
          <GradeCalculator
            title="Wat moet ik halen?"
            inputLabel="Gewenst gemiddelde"
            inputValue={targetAverage}
            onInputChange={setTargetAverage}
            weightValue={targetWeight}
            onWeightChange={setTargetWeight}
            resultLabel="Benodigd cijfer"
            result={requiredDisplay}
            resultNote={requiredNote}
            shortcut={() => setTargetAverage("5.5")}
            shortcutLabel="Een voldoende (5,5)"
          />
          <GradeCalculator
            title="Wat ga ik staan?"
            inputLabel="Cijfer dat je verwacht"
            inputValue={expectedGrade}
            onInputChange={setExpectedGrade}
            weightValue={expectedWeight}
            onWeightChange={setExpectedWeight}
            resultLabel="Nieuw gemiddelde"
            result={projectedDisplay}
            resultNote={projectedNote}
          />
          <p className="px-1 text-xs leading-relaxed text-muted-foreground">
            Beide berekeningen gebruiken alle bestaande cijfers met hun eigen weging. Ook lagere PTA-wegingsfactoren worden meegenomen; een weging van 0 telt niet mee.
          </p>
        </aside>
      </div>

      <Dialog open={!!open} onOpenChange={(value) => !value && setOpen(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              {open?.title || "Toets"}
              {open?.pta && <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-medium text-orange-600">PTA</span>}
              {typeof open?.grade_increase === "number" && open.grade_increase > 0 && (
                <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />+{formatGradeIncrease(open.grade_increase)}
                </span>
              )}
            </DialogTitle>
          </DialogHeader>
          {open && (
            <div className="space-y-2 text-sm">
              <p className="text-center text-5xl font-bold tabular-nums">{open.grade || "—"}</p>
              {([
                ["Ondertitel", open.subtitle],
                ["Vak", open.course],
                ["Weging", formatWeight(open.weight)],
                ["Datum", fmt(open.date)],
                ["Periode", open.period],
                ["PTA", open.pta ? "Ja" : "Nee"],
                ["Voldoende", open.passed == null ? undefined : open.passed ? "Ja" : "Nee"],
                ["Klas", year ? classOf(year.label) : undefined],
              ] as [string, string | undefined][]).filter(([, value]) => value).map(([label, value]) => (
                <div key={label} className="flex justify-between rounded-xl bg-secondary/40 px-4 py-2.5">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="font-medium">{value}</span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
