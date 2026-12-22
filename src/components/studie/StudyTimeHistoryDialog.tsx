import { useEffect, useMemo, useState } from "react";
import {
  format,
  isSameMonth,
  parseISO,
} from "date-fns";
import { nl } from "date-fns/locale";
import { BarChart3, BookOpen, Clock3, Loader2, Timer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Calendar } from "@/components/ui/calendar";

interface StudySessionHistoryRow {
  id: string;
  started_at: string;
  ended_at?: string | null;
  duration_minutes?: number | null;
  subject_name?: string | null;
  is_active?: boolean | null;
  is_paused?: boolean | null;
  elapsed_seconds?: number | null;
  last_resumed_at?: string | null;
  is_pomodoro?: boolean | null;
}

interface StudyTimeHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
}

const dayKey = (date: Date) => format(date, "yyyy-MM-dd");

const getSessionSeconds = (session: StudySessionHistoryRow, now: number) => {
  const savedSeconds = Math.max(0, Number(session.elapsed_seconds) || 0);

  if (session.is_active) {
    if (session.is_paused) return savedSeconds;
    const resumedAt = new Date(session.last_resumed_at || session.started_at).getTime();
    const liveSeconds = Number.isFinite(resumedAt)
      ? Math.max(0, Math.floor((now - resumedAt) / 1000))
      : 0;
    return savedSeconds + liveSeconds;
  }

  return Math.max(savedSeconds, Math.max(0, Number(session.duration_minutes) || 0) * 60);
};

const formatDuration = (seconds: number) => {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  if (hours > 0) return minutes > 0 ? `${hours}u ${minutes}m` : `${hours}u`;
  if (minutes > 0) return `${minutes} min`;
  return safeSeconds > 0 ? `<1 min` : "0 min";
};

export default function StudyTimeHistoryDialog({
  open,
  onOpenChange,
  userId,
}: StudyTimeHistoryDialogProps) {
  const [sessions, setSessions] = useState<StudySessionHistoryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<Date>(new Date());
  const [visibleMonth, setVisibleMonth] = useState<Date>(new Date());
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!open || !userId) return;

    let cancelled = false;
    const loadHistory = async () => {
      setLoading(true);
      setErrorMessage(null);
      setSelectedDay(new Date());
      setVisibleMonth(new Date());

      try {
        const allRows: StudySessionHistoryRow[] = [];
        const pageSize = 1000;
        let offset = 0;

        // Supabase's REST endpoint paginates large result sets; keep loading
        // until every session belonging to this user has been retrieved.
        while (true) {
          const { data, error } = await supabase
            .from("study_sessions")
            .select("*")
            .eq("user_id", userId)
            .order("started_at", { ascending: false })
            .range(offset, offset + pageSize - 1);

          if (error) throw error;
          const page = (data || []) as StudySessionHistoryRow[];
          allRows.push(...page);
          if (page.length < pageSize) break;
          offset += pageSize;
          if (cancelled) return;
        }

        if (!cancelled) setSessions(allRows);
      } catch (error) {
        console.error("Kon studiehistorie niet laden:", error);
        if (!cancelled) {
          setSessions([]);
          setErrorMessage("Je studiehistorie kon niet worden geladen. Probeer het opnieuw.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [open, userId]);

  useEffect(() => {
    if (!open) return;
    const interval = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(interval);
  }, [open]);

  const secondsByDay = useMemo(() => {
    const totals = new Map<string, number>();
    sessions.forEach((session) => {
      const startedAt = new Date(session.started_at);
      if (!Number.isFinite(startedAt.getTime())) return;
      const key = dayKey(startedAt);
      totals.set(key, (totals.get(key) || 0) + getSessionSeconds(session, now));
    });
    return totals;
  }, [sessions, now]);

  const studyDates = useMemo(
    () => [...secondsByDay.keys()].map((key) => parseISO(key)),
    [secondsByDay],
  );

  const selectedDayKey = dayKey(selectedDay);
  const selectedDaySessions = useMemo(
    () => sessions.filter((session) => {
      const date = new Date(session.started_at);
      return Number.isFinite(date.getTime()) && dayKey(date) === selectedDayKey;
    }),
    [sessions, selectedDayKey],
  );

  const allTimeSeconds = useMemo(
    () => sessions.reduce((total, session) => total + getSessionSeconds(session, now), 0),
    [sessions, now],
  );

  const monthSeconds = useMemo(
    () => sessions.reduce((total, session) => {
      const date = new Date(session.started_at);
      return Number.isFinite(date.getTime()) && isSameMonth(date, visibleMonth)
        ? total + getSessionSeconds(session, now)
        : total;
    }, 0),
    [sessions, visibleMonth, now],
  );

  const selectedDaySeconds = secondsByDay.get(selectedDayKey) || 0;
  const studiedDays = [...secondsByDay.values()].filter((seconds) => seconds > 0).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[90vh] w-[calc(100vw-2rem)] max-w-6xl flex-col gap-0 overflow-hidden p-0 sm:rounded-2xl">
        <DialogHeader className="shrink-0 border-b border-border px-6 py-5 pr-14 text-left">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-xl">Studiestatistieken</DialogTitle>
              <DialogDescription className="mt-1">
                Je volledige studiegeschiedenis, per dag en per studiesessie.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[370px_minmax(0,1fr)]">
          <aside className="min-h-0 overflow-y-auto border-b border-border p-4 sm:p-5 lg:border-b-0 lg:border-r">
            <div className="mb-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-border bg-card p-3">
                <p className="text-xs text-muted-foreground">Totaal gestudeerd</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">{formatDuration(allTimeSeconds)}</p>
              </div>
              <div className="rounded-2xl border border-border bg-card p-3">
                <p className="text-xs text-muted-foreground">Actieve studiedagen</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">{studiedDays}</p>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-2">
              <Calendar
                mode="single"
                month={visibleMonth}
                onMonthChange={setVisibleMonth}
                selected={selectedDay}
                onSelect={(date) => date && setSelectedDay(date)}
                locale={nl}
                modifiers={{ studied: studyDates }}
                modifiersClassNames={{ studied: "bg-primary/10 font-semibold text-primary" }}
                className="w-full"
              />
            </div>
            <div className="mt-3 flex items-center gap-2 px-1 text-xs text-muted-foreground">
              <span className="h-2.5 w-2.5 rounded-full bg-primary/30 ring-1 ring-primary/40" />
              Dagen waarop je hebt gestudeerd
            </div>
          </aside>

          <section className="flex min-h-0 flex-col overflow-hidden">
            <div className="grid shrink-0 grid-cols-2 gap-3 border-b border-border p-4 sm:grid-cols-3 sm:p-5">
              <div className="rounded-2xl bg-muted/60 p-3">
                <p className="text-xs text-muted-foreground">Deze maand</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">{formatDuration(monthSeconds)}</p>
              </div>
              <div className="rounded-2xl bg-muted/60 p-3">
                <p className="text-xs text-muted-foreground">Geselecteerde dag</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">{formatDuration(selectedDaySeconds)}</p>
              </div>
              <div className="col-span-2 rounded-2xl bg-muted/60 p-3 sm:col-span-1">
                <p className="text-xs text-muted-foreground">Sessies op deze dag</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">{selectedDaySessions.length}</p>
              </div>
            </div>

            <div className="shrink-0 px-5 pb-3 pt-5">
              <h3 className="font-semibold capitalize">
                {format(selectedDay, "EEEE d MMMM yyyy", { locale: nl })}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Alle geregistreerde sessies op deze dag
              </p>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5 sm:px-5">
              {loading ? (
                <div className="flex h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Studiehistorie laden…
                </div>
              ) : errorMessage ? (
                <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive">
                  {errorMessage}
                  <div className="mt-3">
                    <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => {
                      setSessions([]);
                      setErrorMessage(null);
                      setLoading(true);
                      void (async () => {
                        try {
                          const { data, error } = await supabase
                            .from("study_sessions")
                            .select("*")
                            .eq("user_id", userId)
                            .order("started_at", { ascending: false });
                          if (error) throw error;
                          setSessions((data || []) as StudySessionHistoryRow[]);
                        } catch (retryError) {
                          console.error("Opnieuw laden van studiehistorie mislukt:", retryError);
                          setErrorMessage("Opnieuw laden is niet gelukt. Sluit de pop-up en probeer het later opnieuw.");
                        } finally {
                          setLoading(false);
                        }
                      })();
                    }}>
                      Opnieuw proberen
                    </Button>
                  </div>
                </div>
              ) : selectedDaySessions.length === 0 ? (
                <div className="flex min-h-40 flex-col items-center justify-center rounded-2xl border border-dashed border-border px-6 py-8 text-center">
                  <Calendar className="mb-3 h-8 w-8 text-muted-foreground/60" />
                  <p className="font-medium">Geen studiesessies op deze dag</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Kies een gemarkeerde dag in de agenda om je logs terug te bekijken.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {selectedDaySessions.map((session) => {
                    const startedAt = new Date(session.started_at);
                    const duration = getSessionSeconds(session, now);
                    const isLive = Boolean(session.is_active);
                    const endLabel = isLive
                      ? session.is_paused ? "Gepauzeerd" : "Bezig"
                      : session.ended_at && Number.isFinite(new Date(session.ended_at).getTime())
                        ? format(new Date(session.ended_at), "HH:mm")
                        : "Afgerond";

                    return (
                      <article key={session.id} className="rounded-2xl border border-border bg-card p-4">
                        <div className="flex items-start gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                            {session.is_pomodoro ? <Timer className="h-5 w-5" /> : <BookOpen className="h-5 w-5" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate font-semibold">{session.subject_name || "Studietijd"}</p>
                              {session.is_pomodoro && (
                                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">Pomodoro</span>
                              )}
                              {isLive && (
                                <span className="rounded-full bg-green-500/10 px-2 py-0.5 text-[10px] font-medium text-green-700 dark:text-green-400">
                                  {session.is_paused ? "Gepauzeerd" : "Actief"}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                              <span className="inline-flex items-center gap-1">
                                <Clock3 className="h-3 w-3" />
                                {format(startedAt, "HH:mm")} – {endLabel}
                              </span>
                            </div>
                          </div>
                          <p className="shrink-0 text-sm font-semibold tabular-nums">{formatDuration(duration)}</p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
