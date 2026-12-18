import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Coffee,
  Flame,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Pencil,
  Square,
} from "lucide-react";
import { toast } from "sonner";
import { AnimatePresence, motion } from "framer-motion";

type Phase = "focus" | "shortBreak" | "longBreak";
type Settings = Record<Phase, number> & { focusBlocks: number; longBreaks: number };

interface TimerState {
  phase: Phase;
  settings: Settings;
  remainingSeconds: number;
  phaseDurationSeconds: number;
  endAt: number | null;
  isRunning: boolean;
  focusStartElapsedSeconds: number | null;
  focusStartRemainingSeconds: number;
  completedFocusSessions: number;
  cycle: number;
  sessionFocusBlocksCompleted: number;
  completedLongBreaks: number;
}

const STORAGE_KEY = "grutto-pomodoro-v1";
const DEFAULT_SETTINGS: Settings = {
  focus: 25,
  shortBreak: 5,
  longBreak: 15,
  focusBlocks: 4,
  longBreaks: 1,
};

const isPhase = (value: unknown): value is Phase =>
  value === "focus" || value === "shortBreak" || value === "longBreak";

function localDayKey() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function safeMinutes(value: unknown, fallback: number) {
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.min(120, Math.max(1, Math.round(number)))
    : fallback;
}

function safeCount(value: unknown, fallback: number, min: number, max: number) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : fallback;
}

function shouldTakeLongBreak(completedFocusBlocks: number, settings: Settings) {
  for (let breakIndex = 1; breakIndex <= settings.longBreaks; breakIndex += 1) {
    const breakAfterBlock = Math.round((breakIndex * settings.focusBlocks) / (settings.longBreaks + 1));
    if (breakAfterBlock === completedFocusBlocks) return true;
  }
  return false;
}

function loadTimerState(): TimerState {
  const fallback: TimerState = {
    phase: "focus",
    settings: { ...DEFAULT_SETTINGS },
    remainingSeconds: 25 * 60,
    phaseDurationSeconds: 25 * 60,
    endAt: null,
    isRunning: false,
    focusStartElapsedSeconds: null,
    focusStartRemainingSeconds: 25 * 60,
    completedFocusSessions: 0,
    cycle: 0,
    sessionFocusBlocksCompleted: 0,
    completedLongBreaks: 0,
  };

  if (typeof window === "undefined") return fallback;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;

    const saved = JSON.parse(raw) as Partial<TimerState> & {
      dateKey?: string;
      settings?: Partial<Settings>;
    };

    const phase = isPhase(saved.phase) ? saved.phase : "focus";
    const focusBlocks = safeCount(saved.settings?.focusBlocks, DEFAULT_SETTINGS.focusBlocks, 1, 12);
    const settings: Settings = {
      focus: safeMinutes(saved.settings?.focus, DEFAULT_SETTINGS.focus),
      shortBreak: safeMinutes(saved.settings?.shortBreak, DEFAULT_SETTINGS.shortBreak),
      longBreak: safeMinutes(saved.settings?.longBreak, DEFAULT_SETTINGS.longBreak),
      focusBlocks,
      longBreaks: Math.min(
        safeCount(saved.settings?.longBreaks, DEFAULT_SETTINGS.longBreaks, 0, 6),
        Math.max(0, focusBlocks - 1),
      ),
    };
    const endAt =
      typeof saved.endAt === "number" && Number.isFinite(saved.endAt)
        ? saved.endAt
        : null;
    const isRunning = Boolean(saved.isRunning && endAt !== null);
    const savedRemaining =
      typeof saved.remainingSeconds === "number" && Number.isFinite(saved.remainingSeconds)
        ? Math.max(0, Math.floor(saved.remainingSeconds))
        : settings[phase] * 60;
    const remainingSeconds =
      isRunning && endAt !== null
        ? Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
        : savedRemaining;

    return {
      phase,
      settings,
      remainingSeconds,
      phaseDurationSeconds:
        typeof saved.phaseDurationSeconds === "number" &&
        Number.isFinite(saved.phaseDurationSeconds) &&
        saved.phaseDurationSeconds > 0
          ? saved.phaseDurationSeconds
          : settings[phase] * 60,
      endAt,
      isRunning,
      focusStartElapsedSeconds:
        typeof saved.focusStartElapsedSeconds === "number" && Number.isFinite(saved.focusStartElapsedSeconds)
          ? Math.max(0, Math.floor(saved.focusStartElapsedSeconds))
          : null,
      focusStartRemainingSeconds:
        typeof saved.focusStartRemainingSeconds === "number" && Number.isFinite(saved.focusStartRemainingSeconds)
          ? Math.max(0, Math.floor(saved.focusStartRemainingSeconds))
          : savedRemaining,
      completedFocusSessions:
        saved.dateKey === localDayKey() &&
        typeof saved.completedFocusSessions === "number"
          ? Math.max(0, Math.floor(saved.completedFocusSessions))
          : 0,
      cycle:
        typeof saved.cycle === "number"
          ? Math.max(0, Math.floor(saved.cycle))
          : 0,
      sessionFocusBlocksCompleted: safeCount(saved.sessionFocusBlocksCompleted, 0, 0, 12),
      completedLongBreaks: safeCount(saved.completedLongBreaks, 0, 0, 6),
    };
  } catch {
    return fallback;
  }
}

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
}

const PHASE_LABELS: Record<Phase, string> = {
  focus: "Focus",
  shortBreak: "Pauze",
  longBreak: "Pauze",
};

interface PomodoroTimerProps {
  onFocusStart: () => Promise<{ startedAt: number; elapsedSeconds: number } | null>;
  onFocusPause: (pausedAt: number) => Promise<void>;
  onStartSession: (subjectName: string) => Promise<{ startedAt: number; elapsedSeconds: number } | null>;
  onEndSession: () => Promise<void>;
  courses: string[];
  settingsRequest: number;
  studyElapsedSeconds: number;
}

export default function PomodoroTimer({
  onFocusStart,
  onFocusPause,
  onStartSession,
  onEndSession,
  courses,
  settingsRequest,
  studyElapsedSeconds,
}: PomodoroTimerProps) {
  const [timer, setTimer] = useState<TimerState>(loadTimerState);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsMode, setSettingsMode] = useState<"start" | "edit">("edit");
  const [isStartingSession, setIsStartingSession] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [draftSettings, setDraftSettings] = useState<Settings>(() => ({ ...timer.settings }));
  const timerRef = useRef(timer);
  const onFocusPauseRef = useRef(onFocusPause);
  const onEndSessionRef = useRef(onEndSession);
  const completedDeadlineRef = useRef<number | null>(null);

  useEffect(() => {
    onFocusPauseRef.current = onFocusPause;
  }, [onFocusPause]);

  useEffect(() => {
    onEndSessionRef.current = onEndSession;
  }, [onEndSession]);

  useEffect(() => {
    if (settingsRequest <= 0) return;
    setDraftSettings({ ...timerRef.current.settings });
    setSettingsMode("start");
    setSettingsOpen(true);
  }, [settingsRequest]);

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  useEffect(() => {
    timerRef.current = timer;
  }, [timer]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...timer, dateKey: localDayKey() }),
      );
    } catch {
      // The timer remains usable when browser storage is unavailable.
    }
  }, [timer]);

  useEffect(() => {
    if (!timer.isRunning || timer.endAt === null) return;

    const deadline = timer.endAt;

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));

      if (remaining > 0) {
        setTimer((current) => {
          if (
            current.endAt !== deadline ||
            !current.isRunning ||
            current.remainingSeconds === remaining
          ) {
            return current;
          }
          return { ...current, remainingSeconds: remaining };
        });
        return;
      }

      const current = timerRef.current;
      if (current.endAt !== deadline || !current.isRunning) return;

      if (completedDeadlineRef.current === deadline) {
        if (current.phase !== "focus") {
          const overtimeSeconds = Math.max(0, Math.floor((Date.now() - deadline) / 1000));
          setTimer((previous) =>
            previous.endAt === deadline &&
            previous.isRunning &&
            previous.phase !== "focus" &&
            previous.remainingSeconds !== overtimeSeconds
              ? { ...previous, remainingSeconds: overtimeSeconds }
              : previous,
          );
        }
        return;
      }

      completedDeadlineRef.current = deadline;
      const completedBlocks = current.sessionFocusBlocksCompleted + 1;
      const sessionComplete = current.phase === "focus" && completedBlocks >= current.settings.focusBlocks;
      const startsLongBreak =
        current.phase === "focus" &&
        !sessionComplete &&
        shouldTakeLongBreak(completedBlocks, current.settings);

      if (current.phase === "focus" && !sessionComplete) {
        void onFocusPauseRef.current(deadline);
      }

      setTimer((previous) => {
        if (previous.endAt !== deadline || !previous.isRunning) return previous;

        if (previous.phase === "focus") {
          const nextCompletedBlocks = previous.sessionFocusBlocksCompleted + 1;
          const finished = nextCompletedBlocks >= previous.settings.focusBlocks;
          const useLongBreak = !finished && shouldTakeLongBreak(nextCompletedBlocks, previous.settings);

          if (finished) {
            return {
              ...previous,
              sessionFocusBlocksCompleted: nextCompletedBlocks,
              completedFocusSessions: previous.completedFocusSessions + 1,
              cycle: nextCompletedBlocks,
              remainingSeconds: 0,
              endAt: null,
              isRunning: false,
              focusStartElapsedSeconds: null,
            };
          }

          const nextPhase: Phase = useLongBreak ? "longBreak" : "shortBreak";
          const nextDuration = previous.settings[nextPhase] * 60;
          return {
            ...previous,
            phase: nextPhase,
            remainingSeconds: nextDuration,
            phaseDurationSeconds: nextDuration,
            focusStartElapsedSeconds: null,
            focusStartRemainingSeconds: nextDuration,
            endAt: deadline + nextDuration * 1000,
            isRunning: true,
            cycle: nextCompletedBlocks,
            sessionFocusBlocksCompleted: nextCompletedBlocks,
            completedFocusSessions: previous.completedFocusSessions + 1,
          };
        }

        return {
          ...previous,
          remainingSeconds: 0,
          endAt: deadline,
          isRunning: true,
          completedLongBreaks:
            previous.completedLongBreaks + (previous.phase === "longBreak" ? 1 : 0),
        };
      });

      if (current.phase === "focus") {
        if (sessionComplete) {
          toast.success("Pomodoro-sessie afgerond", {
            description: `Alle ${current.settings.focusBlocks} focusblokken zijn voltooid.`,
          });
          void onEndSessionRef.current();
        } else if (startsLongBreak) {
          toast.success("Focusblok afgerond", {
            description: "Tijd voor een lange pauze.",
          });
        } else {
          toast.success("Focusblok afgerond", {
            description: "Mooi werk. Tijd voor een korte pauze.",
          });
        }
      } else {
        toast.success("Pauzetijd voorbij", {
          description: "De pauzeteller loopt door. Start Focus zodra je er klaar voor bent.",
        });
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 250);
    return () => window.clearInterval(intervalId);
  }, [timer.isRunning, timer.endAt]);

  const displayRemainingSeconds =
    timer.phase === "focus" &&
    timer.isRunning &&
    timer.focusStartElapsedSeconds !== null
      ? Math.max(
          0,
          timer.focusStartRemainingSeconds -
            Math.max(0, studyElapsedSeconds - timer.focusStartElapsedSeconds),
        )
      : timer.remainingSeconds;

  const progress = useMemo(() => {
    if (timer.phaseDurationSeconds <= 0) return 0;
    return Math.min(
      1,
      Math.max(0, (timer.phaseDurationSeconds - displayRemainingSeconds) / timer.phaseDurationSeconds),
    );
  }, [timer.phaseDurationSeconds, displayRemainingSeconds]);

  const isBreakOvertime =
    timer.phase !== "focus" &&
    timer.isRunning &&
    timer.endAt !== null &&
    timer.endAt <= Date.now();
  const timeLabel = isBreakOvertime
    ? "+" + formatTime(timer.remainingSeconds)
    : formatTime(displayRemainingSeconds);
  const circumference = 2 * Math.PI * 112;
  const phaseColor = timer.phase === "focus" ? "stroke-green-500" : "stroke-amber-500";
  const phaseTextColor = timer.phase === "focus" ? "text-green-600 dark:text-green-400" : "text-amber-600 dark:text-amber-400";

  const toggleTimer = async () => {
    if (timer.phase !== "focus") {
      const focusStart = await onFocusStart();
      if (focusStart === null) return;

      const seconds = timer.settings.focus * 60;
      completedDeadlineRef.current = null;
      setTimer((current) => ({
        ...current,
        phase: "focus",
        remainingSeconds: seconds,
        phaseDurationSeconds: seconds,
        endAt: focusStart.startedAt + seconds * 1000,
        isRunning: true,
        focusStartElapsedSeconds: focusStart.elapsedSeconds,
        focusStartRemainingSeconds: seconds,
      }));
      return;
    }

    if (timer.isRunning && timer.endAt !== null) {
      const pausedAt = Date.now();
      const remaining = Math.max(0, Math.ceil((timer.endAt - pausedAt) / 1000));
      setTimer((current) => ({
        ...current,
        isRunning: false,
        endAt: null,
        remainingSeconds: remaining,
      }));
      if (timer.phase === "focus") await onFocusPause(pausedAt);
      return;
    }

    if (timer.remainingSeconds <= 0) return;
    const focusStart =
      timer.phase === "focus"
        ? await onFocusStart()
        : { startedAt: Date.now(), elapsedSeconds: studyElapsedSeconds };
    if (focusStart === null) return;

    completedDeadlineRef.current = null;
    setTimer((current) => ({
      ...current,
      isRunning: true,
      // Both clocks use the same start timestamp and shared elapsed baseline.
      endAt: focusStart.startedAt + current.remainingSeconds * 1000,
      focusStartElapsedSeconds:
        timer.phase === "focus" ? focusStart.elapsedSeconds : null,
      focusStartRemainingSeconds:
        timer.phase === "focus" ? current.remainingSeconds : current.focusStartRemainingSeconds,
    }));
  };

  const resetTimer = () => {
    const pausedAt = Date.now();
    if (timer.isRunning && timer.phase === "focus") void onFocusPause(pausedAt);
    completedDeadlineRef.current = null;
    const seconds = timer.settings[timer.phase] * 60;
    setTimer((current) => ({
      ...current,
      isRunning: false,
      endAt: null,
      remainingSeconds: seconds,
      phaseDurationSeconds: seconds,
      focusStartElapsedSeconds: null,
      focusStartRemainingSeconds: seconds,
    }));
  };

  const selectPhase = (phase: Phase) => {
    const pausedAt = Date.now();
    if (timer.isRunning && timer.phase === "focus" && phase !== "focus") void onFocusPause(pausedAt);
    completedDeadlineRef.current = null;
    const seconds = timer.settings[phase] * 60;
    setTimer((current) => ({
      ...current,
      phase,
      isRunning: false,
      endAt: null,
      remainingSeconds: seconds,
      phaseDurationSeconds: seconds,
      focusStartElapsedSeconds: null,
      focusStartRemainingSeconds: seconds,
    }));
  };

  const skipPhase = () => {
    const nextPhase: Phase = timer.phase === "focus" ? "shortBreak" : "focus";
    selectPhase(nextPhase);
  };

  const updateDuration = (phase: Phase, value: string) => {
    const parsed = Number(value);
    const minutes = Number.isFinite(parsed)
      ? Math.min(120, Math.max(1, Math.round(parsed)))
      : 1;
    setDraftSettings((current) => ({ ...current, [phase]: minutes }));
  };

  const updateCount = (field: "focusBlocks" | "longBreaks", value: string) => {
    const parsed = Number(value);
    setDraftSettings((current) => {
      const max = field === "focusBlocks" ? 12 : 6;
      const min = field === "focusBlocks" ? 1 : 0;
      const nextValue = Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : min;
      const updated = { ...current, [field]: nextValue };
      if (field === "focusBlocks") updated.longBreaks = Math.min(updated.longBreaks, Math.max(0, nextValue - 1));
      else updated.longBreaks = Math.min(nextValue, Math.max(0, current.focusBlocks - 1));
      return updated;
    });
  };

  const openSettings = () => {
    setDraftSettings({ ...timer.settings });
    setSettingsMode("edit");
    setSettingsOpen(true);
  };

  const saveSettings = async () => {
    const normalizedSettings: Settings = {
      ...draftSettings,
      focusBlocks: safeCount(draftSettings.focusBlocks, DEFAULT_SETTINGS.focusBlocks, 1, 12),
      longBreaks: Math.min(
        safeCount(draftSettings.longBreaks, DEFAULT_SETTINGS.longBreaks, 0, 6),
        Math.max(0, draftSettings.focusBlocks - 1),
      ),
    };

    if (settingsMode === "start") {
      setIsStartingSession(true);
      try {
        const session = await onStartSession(selectedSubject);
        if (!session) return;
        const seconds = normalizedSettings.focus * 60;
        completedDeadlineRef.current = null;
        setTimer((current) => ({
          ...current,
          phase: "focus",
          settings: normalizedSettings,
          remainingSeconds: seconds,
          phaseDurationSeconds: seconds,
          endAt: session.startedAt + seconds * 1000,
          isRunning: true,
          focusStartElapsedSeconds: session.elapsedSeconds,
          focusStartRemainingSeconds: seconds,
          sessionFocusBlocksCompleted: 0,
          completedLongBreaks: 0,
          cycle: 0,
        }));
        setSettingsOpen(false);
      } catch (error) {
        console.error("Failed to start Pomodoro session:", error);
        toast.error("Kon Pomodoro-sessie niet starten");
      } finally {
        setIsStartingSession(false);
      }
      return;
    }

    setTimer((current) => ({ ...current, settings: normalizedSettings }));
    setSettingsOpen(false);
    toast.success("Pomodoro-instellingen opgeslagen");
  };

  const endSession = async () => {
    if (timer.endAt !== null) completedDeadlineRef.current = timer.endAt;
    setTimer((current) => ({ ...current, isRunning: false, endAt: null }));
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    await onEndSession();
  };

  const enterFullscreen = () => {
    document.documentElement.requestFullscreen?.().catch(() => {
      toast.error("Volledig scherm is niet beschikbaar in deze browser");
    });
  };

  const exitFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  };

  const phaseIcon =
    timer.phase === "focus" ? (
      <Flame className="h-4 w-4" />
    ) : (
      <Coffee className="h-4 w-4" />
    );

  return (
    <div className={isFullscreen ? "fixed inset-0 z-[100] overflow-y-auto bg-background p-4 sm:p-8" : "mx-auto max-w-6xl space-y-7"}>
      <div className={isFullscreen ? "mx-auto flex min-h-full max-w-7xl flex-col justify-center gap-6 py-16" : "space-y-4"}>
      <div className="grid grid-cols-1 items-stretch gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.8fr)]">
        <Card className="h-full overflow-hidden rounded-3xl border-border/80 shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-1 sm:px-5">
            <h2 className="text-xl font-semibold text-foreground">Pomodoro</h2>
            <div className="flex items-center gap-2">
              <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
                <Button type="button" variant="outline" size="sm" onClick={openSettings} className="h-10 rounded-full px-3">
                  <Pencil className="mr-2 h-3.5 w-3.5" />
                  Bewerken
                </Button>
                <DialogContent className="sm:max-w-md">
                  <DialogHeader>
                    <DialogTitle>{settingsMode === "start" ? "Pomodoro starten" : "Pomodoro-instellingen"}</DialogTitle>
                    <DialogDescription>
                      Stel de duur en opbouw van je Pomodoro-sessie in. De instellingen worden bewaard voor volgende sessies.
                    </DialogDescription>
                  </DialogHeader>
                  {settingsMode === "start" && (
                    <div className="space-y-2">
                      <label htmlFor="pomodoro-subject" className="text-sm font-medium text-foreground">
                        Welk vak ga je studeren?
                      </label>
                      <select
                        id="pomodoro-subject"
                        value={selectedSubject}
                        onChange={(event) => setSelectedSubject(event.target.value)}
                        className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <option value="" disabled>Kies een vak</option>
                        {courses.map((course) => (
                          <option key={course} value={course}>{course}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="space-y-4 py-2">
                    {([
                      ["focus", "Focusduur"],
                      ["shortBreak", "Korte pauze"],
                      ["longBreak", "Lange pauze"],
                    ] as [Phase, string][]).map(([phase, label]) => (
                      <div key={phase} className="flex items-center justify-between gap-4">
                        <label htmlFor={"pomodoro-" + phase} className="text-sm font-medium text-foreground">
                          {label}
                        </label>
                        <div className="flex items-center gap-2">
                          <Input
                            id={"pomodoro-" + phase}
                            type="number"
                            min={1}
                            max={120}
                            step={1}
                            value={draftSettings[phase]}
                            onChange={(event) => updateDuration(phase, event.target.value)}
                            className="h-9 w-20 text-right tabular-nums"
                          />
                          <span className="w-7 text-sm text-muted-foreground">min</span>
                        </div>
                      </div>
                    ))}
                    <div className="border-t border-border pt-4">
                      <p className="mb-3 text-sm font-semibold">Sessie-opbouw</p>
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-4">
                          <label htmlFor="pomodoro-focus-blocks" className="text-sm font-medium text-foreground">Aantal focusblokken</label>
                          <Input id="pomodoro-focus-blocks" type="number" min={1} max={12} step={1} value={draftSettings.focusBlocks} onChange={(event) => updateCount("focusBlocks", event.target.value)} className="h-9 w-20 text-right tabular-nums" />
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <label htmlFor="pomodoro-long-breaks" className="text-sm font-medium text-foreground">Aantal lange pauzes</label>
                          <Input id="pomodoro-long-breaks" type="number" min={0} max={Math.min(6, Math.max(0, draftSettings.focusBlocks - 1))} step={1} value={draftSettings.longBreaks} onChange={(event) => updateCount("longBreaks", event.target.value)} className="h-9 w-20 text-right tabular-nums" />
                        </div>
                        <p className="text-xs text-muted-foreground">Lange pauzes worden gelijkmatig over de focusblokken verdeeld.</p>
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => setSettingsOpen(false)} disabled={isStartingSession}>
                      Annuleren
                    </Button>
                    <Button type="button" onClick={saveSettings} disabled={isStartingSession || (settingsMode === "start" && !selectedSubject)}>
                      {isStartingSession ? "Starten..." : settingsMode === "start" ? "Start Pomodoro" : "Opslaan"}
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={endSession}
                className="h-10 w-10 rounded-full bg-rose-50 text-rose-600 hover:bg-rose-100 hover:text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/70"
                aria-label="Studiesessie beëindigen"
                title="Studiesessie beëindigen"
              >
                <Square className="h-4 w-4 fill-current" />
              </Button>
            </div>
          </div>

          <CardContent className="flex flex-col px-5 py-6 sm:px-6 sm:py-6">
            <motion.div
              layout
              transition={{ layout: { duration: 0.38, ease: [0.22, 1, 0.36, 1] } }}
              className="grid w-full grid-cols-[13.2rem_minmax(0,1fr)] items-center justify-start gap-1 sm:grid-cols-[14.52rem_minmax(0,1fr)] sm:gap-4"
            >
              <div className="flex shrink-0 items-center justify-start">
                <div
                  className="relative flex h-[13.2rem] w-[13.2rem] items-center justify-center sm:h-[14.52rem] sm:w-[14.52rem]"
                  role="timer"
                  aria-label={timeLabel}
                >
                  <svg viewBox="0 0 240 240" className="absolute inset-0 h-full w-full -rotate-90">
                    <circle
                      cx="120"
                      cy="120"
                      r="112"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="13"
                      className="text-muted"
                    />
                    <motion.circle
                      cx="120"
                      cy="120"
                      r="112"
                      fill="none"
                      strokeWidth="15.6"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      className={phaseColor + " transition-colors duration-500"}
                      initial={false}
                      animate={{
                        strokeDashoffset: circumference * (1 - progress),
                        opacity: timer.isRunning ? 1 : 0.9,
                      }}
                      transition={{
                        strokeDashoffset: { duration: 0.9, ease: [0.22, 1, 0.36, 1] },
                        opacity: { duration: 0.35, ease: "easeOut" },
                      }}
                    />
                  </svg>

                  <div className="relative flex flex-col items-center justify-center gap-1">
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={timer.phase}
                        initial={{ opacity: 0, y: 7, filter: "blur(4px)" }}
                        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                        exit={{ opacity: 0, y: -5, filter: "blur(3px)" }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        className={"flex items-center justify-center gap-1.5 text-[18px] font-semibold " + phaseTextColor}
                      >
                        {phaseIcon}
                        {PHASE_LABELS[timer.phase]}
                      </motion.div>
                    </AnimatePresence>

                    <span className="text-[40px] font-semibold tracking-tight tabular-nums text-foreground sm:text-[48px]">
                      {timeLabel}
                    </span>
                    <span className="grid min-h-4 place-items-center text-[13px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span
                          key={timer.isRunning ? "running" : "paused"}
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.2, ease: "easeOut" }}
                          className="col-start-1 row-start-1"
                        >
                          {timer.isRunning ? "Bezig" : "Gepauzeerd"}
                        </motion.span>
                      </AnimatePresence>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex min-w-0 flex-col items-stretch justify-center gap-2 sm:max-w-48">
                <div className="flex flex-row flex-wrap items-center justify-start gap-1.5 sm:flex-col sm:items-stretch">
                  <Button
                    size="lg"
                    onClick={toggleTimer}
                    className="h-11 min-w-32 rounded-xl px-5 text-sm shadow-sm transition-all duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97]"
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={timer.phase !== "focus" ? "start-focus" : timer.isRunning ? "pause" : "start"}
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -5 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        className="inline-flex items-center"
                      >
                        {timer.phase === "focus" && timer.isRunning ? (
                          <Pause className="mr-2 h-4 w-4" />
                        ) : (
                          <Play className="mr-2 h-4 w-4" />
                        )}
                        {timer.phase !== "focus"
                          ? "Focus starten"
                          : timer.isRunning ? "Pauzeren" : "Start"}
                      </motion.span>
                    </AnimatePresence>
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={resetTimer}
                    className="h-11 rounded-xl transition-all duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97]"
                    aria-label="Timer resetten"
                  >
                    <RotateCcw className="mr-2 h-4 w-4" />
                    Reset
                  </Button>
                  <Button
                    size="lg"
                    variant="ghost"
                    onClick={skipPhase}
                    className="h-11 rounded-xl transition-all duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97]"
                  >
                    Volgende
                    <SkipForward className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              </div>
            </motion.div>
            <div className="mt-2 flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={isFullscreen ? exitFullscreen : enterFullscreen}
                className="h-9 w-9 rounded-full"
                aria-label={isFullscreen ? "Volledig scherm sluiten" : "Scherm vergroten"}
                title={isFullscreen ? "Terug naar normaal scherm" : "Scherm vergroten"}
              >
                {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="h-full">
          <Card className="h-full rounded-3xl border-border/80 shadow-sm">
            <CardContent className="flex h-full flex-col p-6">
              <div className="mb-4 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                  <Flame className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-xl font-semibold text-foreground">Jouw voortgang</h2>
                  <p className="text-xs text-muted-foreground">Kleine stappen tellen op</p>
                </div>
              </div>
              <div className="mb-2 flex items-baseline justify-between">
                <span className="text-sm text-muted-foreground">Focusblokken</span>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {Math.min(timer.sessionFocusBlocksCompleted, timer.settings.focusBlocks)} / {timer.settings.focusBlocks}
                </span>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={timer.settings.focusBlocks}
                aria-valuenow={Math.min(timer.sessionFocusBlocksCompleted, timer.settings.focusBlocks)}
              >
                <motion.div
                  className="h-full rounded-full bg-primary"
                  initial={false}
                  animate={{
                    width: Math.min(100, (timer.sessionFocusBlocksCompleted / timer.settings.focusBlocks) * 100) + "%",
                  }}
                  transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
                />
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                <span>Lange pauzes</span>
                <span className="font-semibold tabular-nums">{Math.min(timer.completedLongBreaks, timer.settings.longBreaks)} / {timer.settings.longBreaks}</span>
              </div>
              <p className="mt-auto pt-4 text-xs leading-relaxed text-muted-foreground">
                {timer.sessionFocusBlocksCompleted >= timer.settings.focusBlocks
                  ? "Je Pomodoro-sessie is afgerond. Goed gewerkt!"
                  : `Rond alle ${timer.settings.focusBlocks} focusblokken af om je sessie te voltooien.`}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
      </div>
    </div>
  );
}
