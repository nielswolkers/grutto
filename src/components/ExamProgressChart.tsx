import { useMemo } from "react";
import {
  CartesianGrid, Legend, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";

type ExamActivitySession = {
  subject: string;
  updated_at?: string | null;
  started_at?: string | null;
  mode?: string | null;
  answers?: Record<string, any> | null;
};

const SUBJECT_COLORS = [
  "#16a34a", "#2563eb", "#f59e0b", "#ef4444", "#8b5cf6",
  "#0891b2", "#db2777", "#65a30d", "#ea580c", "#0d9488",
];

function localDateKey(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

export function ExamProgressChart({
  sessions,
  subjects,
}: {
  sessions: ExamActivitySession[];
  subjects: string[];
}) {
  const chart = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(today);
      date.setDate(today.getDate() - (6 - index));
      return { key: localDateKey(date), label: date.toLocaleDateString("nl-NL", { day: "numeric", month: "short" }) };
    });
    const allowed = new Set(subjects);
    const aggregates = new Map<string, { earned: number; available: number }>();

    const add = (subject: string, timestamp: string | null | undefined, earned: unknown, available: unknown) => {
      if (!allowed.has(subject) || !timestamp) return;
      const score = Number(earned);
      const maximum = Number(available);
      if (!Number.isFinite(score) || !Number.isFinite(maximum) || maximum <= 0 || score < 0) return;
      const key = localDateKey(timestamp);
      if (!days.some((day) => day.key === key)) return;
      const aggregateKey = key + "|" + subject;
      const previous = aggregates.get(aggregateKey) || { earned: 0, available: 0 };
      previous.earned += score;
      previous.available += maximum;
      aggregates.set(aggregateKey, previous);
    };

    sessions.forEach((session) => {
      const answers = session.answers || {};
      Object.entries(answers).forEach(([id, answer]: [string, any]) => {
        if (id === "__meta" || !answer?.review) return;
        add(session.subject, answer.reviewed_at || session.updated_at || session.started_at, answer.review.score, answer.review.max_points);
      });
      const fullResults = answers.__meta?.examResult?.results;
      if (Array.isArray(fullResults)) {
        fullResults.forEach((result: any) => add(
          session.subject,
          session.updated_at || session.started_at,
          result.score,
          result.max_points,
        ));
      }
    });

    const data = days.map((day) => {
      const row: Record<string, string | number | null> = { date: day.label };
      subjects.forEach((subject, index) => {
        const value = aggregates.get(day.key + "|" + subject);
        row["course_" + index] = value?.available ? Math.max(0, Math.min(100, Math.round(value.earned / value.available * 100))) : null;
      });
      return row;
    });
    return { data, hasData: aggregates.size > 0, series: subjects.map((subject, index) => ({ subject, key: "course_" + index, color: SUBJECT_COLORS[index % SUBJECT_COLORS.length] })) };
  }, [sessions, subjects]);

  if (!subjects.length) {
    return <div className="flex h-[220px] items-center justify-center rounded-xl bg-muted/30 text-sm text-muted-foreground">Voeg eerst vakken toe aan je Studiesets.</div>;
  }

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Nakijkscores per vak · afgelopen 7 dagen</p>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {chart.series.map((series) => (
            <span key={series.key} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: series.color }} />
              {series.subject}
            </span>
          ))}
        </div>
      </div>
      {chart.hasData ? (
        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart.data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
              <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} height={34} label={{ value: "Tijd", position: "insideBottom", offset: -3 }} />
              <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(value) => value + "%"} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} width={42} label={{ value: "Percentage", angle: -90, position: "insideLeft", offset: 4 }} />
              <Tooltip formatter={(value: number | null) => value === null ? ["Geen score", ""] : [value + "%", "Score"]} contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--background))" }} />
              {chart.series.map((series) => (
                <Line key={series.key} type="monotone" dataKey={series.key} name={series.subject} stroke={series.color} strokeWidth={2.5} dot={{ r: 3, strokeWidth: 0 }} activeDot={{ r: 5 }} connectNulls={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="flex h-[220px] items-center justify-center rounded-xl bg-muted/30 px-5 text-center text-sm text-muted-foreground">
          Je grafiek verschijnt zodra je in de afgelopen week echte examenopgaven hebt laten nakijken.
        </div>
      )}
    </div>
  );
}
