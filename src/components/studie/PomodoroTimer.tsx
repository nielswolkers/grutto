import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Coffee,
  Flame,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Timer as TimerIcon,
} from "lucide-react";
import { toast } from "sonner";
import { AnimatePresence, motion } from "framer-motion";

type Phase = "focus" | "shortBreak" | "longBreak";
type Settings = Record<Phase, number>;

interface TimerState {
  phase: Phase;
  settings: Settings;
  remainingSeconds: number;
  phaseDurationSeconds: number;
  endAt: number | null;
  isRunning: boolean;
  completedFocusSessions: number;
  cycle: number;
}

interface PomodoroTimerProps {
  studySessionActive: boolean;
  studySessionPaused: boolean;
  studySessionIsPomodoro: boolean;
  onFocusStart: () => Promise<boolean>;
  onFocusPause: () => Promise<boolean>;
  onFocusStop: () => Promise<boolean>;
}

const STORAGE_KEY = "grutto-pomodoro-v1";
const DEFAULT_SETTINGS: Settings = {
  focus: 25,
  shortBreak: 5,
  longBreak: 15,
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

function loadTimerState(): TimerState {
  const fallback: TimerState = {
    phase: "focus",
    settings: { ...DEFAULT_SETTINGS },
    remainingSeconds: 25 * 60,
    phaseDurationSeconds: 25 * 60,
    endAt: null,
    isRunning: false,
    completedFocusSessions: 0,
    cycle: 0,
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
    const settings: Settings = {
      focus: safeMinutes(saved.settings?.focus, DEFAULT_SETTINGS.focus),
      shortBreak: safeMinutes(saved.settings?.shortBreak, DEFAULT_SETTINGS.shortBreak),
      longBreak: safeMinutes(saved.settings?.longBreak, DEFAULT_SETTINGS.longBreak),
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
      completedFocusSessions:
        saved.dateKey === localDayKey() &&
        typeof saved.completedFocusSessions === "number"
          ? Math.max(0, Math.floor(saved.completedFocusSessions))
          : 0,
      cycle:
        typeof saved.cycle === "number"
          ? Math.min(3, Math.max(0, Math.floor(saved.cycle)))
          : 0,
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
  shortBreak: "Korte pauze",
  longBreak: "Lange pauze",
};

const PHASE_DESCRIPTIONS: Record<Phase, string> = {
  focus: "Eén taak. Volledige aandacht.",
  shortBreak: "Even loskomen en opladen.",
  longBreak: "Goed gewerkt. Neem wat meer rust.",
};

export default function PomodoroTimer({
  studySessionActive,
  studySessionPaused,
  studySessionIsPomodoro,
  onFocusStart,
  onFocusPause,
  onFocusStop,
}: PomodoroTimerProps) {
  const [timer, setTimer] = useState<TimerState>(loadTimerState);
  const timerRef = useRef(timer);
  const completedDeadlineRef = useRef<number | null>(null);
  const hadPomodoroStudySessionRef = useRef(studySessionIsPomodoro);
  const onFocusStopRef = useRef(onFocusStop);

  useEffect(() => {
    timerRef.current = timer;
  }, [timer]);

  useEffect(() => {
    onFocusStopRef.current = onFocusStop;
  }, [onFocusStop]);

  // Keep the Pomodoro countdown aligned with the shared Study session.
  useEffect(() => {
    if (studySessionIsPomodoro) hadPomodoroStudySessionRef.current = true;

    const blockedByTraditionalTimer = studySessionActive && !studySessionIsPomodoro;
    const pausedInStudy = studySessionPaused && studySessionIsPomodoro && timer.phase === "focus";
    const stoppedInStudy =
      hadPomodoroStudySessionRef.current &&
      !studySessionActive &&
      timer.phase === "focus" &&
      timer.isRunning &&
      completedDeadlineRef.current !== timer.endAt;

    if (!(blockedByTraditionalTimer || pausedInStudy || stoppedInStudy) || !timer.isRunning) return;

    const remaining = timer.endAt === null
      ? timer.remainingSeconds
      : Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));

    setTimer((current) => current.isRunning
      ? { ...current, isRunning: false, endAt: null, remainingSeconds: remaining }
      : current
    );
  }, [
    studySessionActive,
    studySessionPaused,
    studySessionIsPomodoro,
    timer.phase,
    timer.isRunning,
    timer.endAt,
    timer.remainingSeconds,
  ]);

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

      if (completedDeadlineRef.current === deadline) return;
      const current = timerRef.current;
      if (current.endAt !== deadline || !current.isRunning) return;

      completedDeadlineRef.current = deadline;
      setTimer((previous) => {
        if (previous.endAt !== deadline || !previous.isRunning) return previous;

        if (previous.phase === "focus") {
          const nextCycle = previous.cycle + 1;
          const nextPhase: Phase = nextCycle >= 4 ? "longBreak" : "shortBreak";
          const nextDuration = previous.settings[nextPhase] * 60;

          return {
            ...previous,
            phase: nextPhase,
            remainingSeconds: nextDuration,
            phaseDurationSeconds: nextDuration,
            endAt: null,
            isRunning: false,
            cycle: nextCycle >= 4 ? 0 : nextCycle,
            completedFocusSessions: previous.completedFocusSessions + 1,
          };
        }

        const nextDuration = previous.settings.focus * 60;
        return {
          ...previous,
          phase: "focus",
          remainingSeconds: nextDuration,
          phaseDurationSeconds: nextDuration,
          endAt: null,
          isRunning: false,
        };
      });

      if (current.phase === "focus") {
        void onFocusStopRef.current();
        if (current.cycle + 1 >= 4) {
          toast.success("Vier focusblokken afgerond", {
            description: "Tijd voor een lange pauze.",
          });
        } else {
          toast.success("Focusblok afgerond", {
            description: "Mooi werk. Tijd voor een korte pauze.",
          });
        }
      } else {
        toast.success("Pauze afgelopen", {
          description: "Klaar voor het volgende focusblok?",
        });
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 250);
    return () => window.clearInterval(intervalId);
  }, [timer.isRunning, timer.endAt]);

  const progress = useMemo(() => {
    if (timer.phaseDurationSeconds <= 0) return 0;
    return Math.min(
      1,
      Math.max(0, (timer.phaseDurationSeconds - timer.remainingSeconds) / timer.phaseDurationSeconds),
    );
  }, [timer.phaseDurationSeconds, timer.remainingSeconds]);

  const timeLabel = formatTime(timer.remainingSeconds);
  const circumference = 2 * Math.PI * 112;
  const phaseColor = timer.phase === "focus" ? "stroke-amber-500" : "stroke-green-500";
  const phaseTextColor = timer.phase === "focus"
    ? "text-amber-700 dark:text-amber-400"
    : "text-green-600 dark:text-green-400";

  const toggleTimer = async () => {
    if (timer.isRunning && timer.endAt !== null) {
      const remaining = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
      if (timer.phase === "focus" && studySessionIsPomodoro) {
        const paused = await onFocusPause();
        if (!paused) return;
      }
      setTimer((current) => ({
        ...current,
        isRunning: false,
        endAt: null,
        remainingSeconds: remaining,
      }));
      return;
    }

    if (timer.remainingSeconds <= 0) return;
    if (studySessionActive && !studySessionIsPomodoro) {
      toast.error("Beëindig eerst de gewone studietimer voordat je Pomodoro start.");
      return;
    }
    if (timer.phase === "focus") {
      const started = await onFocusStart();
      if (!started) return;
    }

    completedDeadlineRef.current = null;
    setTimer((current) => ({
      ...current,
      isRunning: true,
      endAt: Date.now() + current.remainingSeconds * 1000,
    }));
  };

  const resetTimer = async () => {
    const shouldStopStudySession = timer.phase === "focus" && studySessionIsPomodoro;
    completedDeadlineRef.current = null;
    const seconds = timer.settings[timer.phase] * 60;
    setTimer((current) => ({
      ...current,
      isRunning: false,
      endAt: null,
      remainingSeconds: seconds,
      phaseDurationSeconds: seconds,
    }));
    if (shouldStopStudySession) await onFocusStop();
  };

  const selectPhase = async (phase: Phase) => {
    const shouldStopStudySession = timer.phase === "focus" && studySessionIsPomodoro;
    completedDeadlineRef.current = null;
    const seconds = timer.settings[phase] * 60;
    setTimer((current) => ({
      ...current,
      phase,
      isRunning: false,
      endAt: null,
      remainingSeconds: seconds,
      phaseDurationSeconds: seconds,
    }));
    if (shouldStopStudySession) await onFocusStop();
  };

  const skipPhase = () => {
    const nextPhase: Phase = timer.phase === "focus" ? "shortBreak" : "focus";
    void selectPhase(nextPhase);
  };

  const updateDuration = (phase: Phase, value: string) => {
    const parsed = Number(value);
    const minutes = Number.isFinite(parsed)
      ? Math.min(120, Math.max(1, Math.round(parsed)))
      : 1;
    setTimer((current) => ({
      ...current,
      settings: { ...current.settings, [phase]: minutes },
    }));
  };

  const phaseIcon =
    timer.phase === "focus" ? (
      <Flame className="h-4 w-4" />
    ) : (
      <Coffee className="h-4 w-4" />
    );

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.8fr)]">
        <Card className="overflow-hidden rounded-3xl border-border/80 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-2">
            <h2 className="text-xl font-semibold text-foreground">Pomodoro</h2>

          </div>

          <CardContent className="px-5 py-2 sm:px-7 sm:py-2">
            <motion.div
              layout
              transition={{ layout: { duration: 0.38, ease: [0.22, 1, 0.36, 1] } }}
              className="flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-7"
            >
              <div
                className="relative flex h-52 w-52 shrink-0 items-center justify-center"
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
                    strokeWidth="10"
                    className="text-muted"
                  />
                  <motion.circle
                    cx="120"
                    cy="120"
                    r="112"
                    fill="none"
                    strokeWidth="12"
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
                <div className="relative flex flex-col items-center">
                  <span className="text-[42px] font-semibold tracking-tight tabular-nums text-foreground sm:text-[50px]">
                    {timeLabel}
                  </span>
                  <span className="mt-3 grid min-h-4 place-items-center text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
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

              <div className="flex w-full flex-col items-center justify-center gap-1.5 sm:w-44 sm:items-stretch">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={timer.phase}
                    initial={{ opacity: 0, y: 7, filter: "blur(4px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -5, filter: "blur(3px)" }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className="flex min-h-12 flex-col items-center text-center sm:items-start sm:text-left"
                  >
                    <div className={"mb-1 flex items-center gap-2 text-sm font-semibold " + phaseTextColor}>
                      {phaseIcon}
                      {PHASE_LABELS[timer.phase]}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {PHASE_DESCRIPTIONS[timer.phase]}
                    </p>
                  </motion.div>
                </AnimatePresence>

                <div className="flex w-full items-center justify-center sm:justify-start">
                  <div className="inline-flex rounded-full bg-muted p-1" role="tablist" aria-label="Timerfase">
                    {(["focus", "shortBreak"] as const).map((phase) => {
                      const selected = phase === "focus"
                        ? timer.phase === "focus"
                        : timer.phase !== "focus";
                      const targetPhase: Phase = phase === "focus"
                        ? "focus"
                        : timer.phase === "longBreak" ? "longBreak" : "shortBreak";

                      return (
                        <button
                          key={phase}
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          onClick={() => void selectPhase(targetPhase)}
                          className={
                            "relative isolate rounded-full px-3 py-1.5 text-xs font-medium transition-colors duration-200 " +
                            (selected
                              ? "text-foreground"
                              : "text-muted-foreground hover:text-foreground")
                          }
                        >
                          {selected && (
                            <motion.span
                              layoutId="pomodoro-phase-pill"
                              className="absolute inset-0 -z-10 rounded-full bg-background shadow-sm"
                              transition={{ type: "spring", stiffness: 420, damping: 34 }}
                            />
                          )}
                          <span className="relative z-10">
                            {phase === "focus" ? "Focus" : "Pauze"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex w-full flex-row flex-wrap items-center justify-center gap-1.5 sm:flex-col sm:items-stretch">
                  <Button
                    size="lg"
                    onClick={() => void toggleTimer()}
                    className="h-9 min-w-32 rounded-xl px-5 text-sm shadow-sm transition-all duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97]"
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={timer.isRunning ? "pause" : "start"}
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -5 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        className="inline-flex items-center"
                      >
                        {timer.isRunning ? (
                          <Pause className="mr-2 h-4 w-4" />
                        ) : (
                          <Play className="mr-2 h-4 w-4" />
                        )}
                        {timer.isRunning ? "Pauzeren" : "Start"}
                      </motion.span>
                    </AnimatePresence>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void resetTimer()}
                    className="h-8 rounded-xl transition-all duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97]"
                    aria-label="Timer resetten"
                  >
                    <RotateCcw className="mr-2 h-4 w-4" />
                    Reset
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={skipPhase}
                    className="h-9 rounded-xl transition-all duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97]"
                  >
                    Volgende
                    <SkipForward className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              </div>
            </motion.div>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card className="rounded-3xl border-border/80 shadow-sm">
            <CardContent className="p-6">
              <div className="mb-5 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <TimerIcon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-xl font-semibold text-foreground">Instellingen</h2>
                  <p className="text-xs text-muted-foreground">Pas je blokken aan</p>
                </div>
              </div>

              <div className="space-y-4">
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
                        value={timer.settings[phase]}
                        onChange={(event) => updateDuration(phase, event.target.value)}
                        className="h-9 w-20 text-right tabular-nums"
                      />
                      <span className="w-7 text-sm text-muted-foreground">min</span>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-5 border-t border-border/70 pt-4 text-xs leading-relaxed text-muted-foreground">
                Tijden zijn instelbaar van 1 tot 120 minuten. Een wijziging geldt voor de volgende ronde.
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-3xl border-border/80 shadow-sm">
            <CardContent className="p-6">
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
                <span className="text-sm text-muted-foreground">Dagdoel</span>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {Math.min(timer.completedFocusSessions, 4)} / 4
                </span>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={4}
                aria-valuenow={Math.min(timer.completedFocusSessions, 4)}
              >
                <motion.div
                  className="h-full rounded-full bg-primary"
                  initial={false}
                  animate={{
                    width: Math.min(100, (timer.completedFocusSessions / 4) * 100) + "%",
                  }}
                  transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
                />
              </div>
              <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
                {timer.completedFocusSessions >= 4
                  ? "Je hebt je dagdoel gehaald. Lekker bezig!"
                  : "Rond vier focusblokken af om je dagdoel te behalen."}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
