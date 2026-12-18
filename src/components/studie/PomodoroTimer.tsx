import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CheckCircle2,
  Coffee,
  Flame,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Timer as TimerIcon,
} from "lucide-react";
import { toast } from "sonner";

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

export default function PomodoroTimer() {
  const [timer, setTimer] = useState<TimerState>(loadTimerState);
  const timerRef = useRef(timer);
  const completedDeadlineRef = useRef<number | null>(null);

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
  const phaseColor = timer.phase === "focus" ? "stroke-primary" : "stroke-amber-500";
  const phaseTextColor = timer.phase === "focus" ? "text-primary" : "text-amber-600 dark:text-amber-400";

  const toggleTimer = () => {
    if (timer.isRunning && timer.endAt !== null) {
      const remaining = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
      setTimer((current) => ({
        ...current,
        isRunning: false,
        endAt: null,
        remainingSeconds: remaining,
      }));
      return;
    }

    if (timer.remainingSeconds <= 0) return;
    completedDeadlineRef.current = null;
    setTimer((current) => ({
      ...current,
      isRunning: true,
      endAt: Date.now() + current.remainingSeconds * 1000,
    }));
  };

  const resetTimer = () => {
    completedDeadlineRef.current = null;
    const seconds = timer.settings[timer.phase] * 60;
    setTimer((current) => ({
      ...current,
      isRunning: false,
      endAt: null,
      remainingSeconds: seconds,
      phaseDurationSeconds: seconds,
    }));
  };

  const selectPhase = (phase: Phase) => {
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
      <header className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            <TimerIcon className="h-4 w-4" />
            Grutto Focus
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Pomodoro</h1>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            Werk in gerichte blokken, neem op tijd pauze en houd je voortgang bij.
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-sm">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Vandaag afgerond</p>
            <p className="text-lg font-semibold tabular-nums">
              {timer.completedFocusSessions}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                {timer.completedFocusSessions === 1 ? "focusblok" : "focusblokken"}
              </span>
            </p>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.8fr)]">
        <Card className="overflow-hidden rounded-3xl border-border/80 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-6 py-5">
            <div>
              <p className="text-sm font-semibold text-foreground">Focus timer</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Jouw ritme, jouw tempo</p>
            </div>
            <div className="inline-flex rounded-full bg-muted p-1" role="tablist" aria-label="Timerfase">
              {(["focus", "shortBreak", "longBreak"] as Phase[]).map((phase) => (
                <button
                  key={phase}
                  type="button"
                  role="tab"
                  aria-selected={timer.phase === phase}
                  onClick={() => selectPhase(phase)}
                  className={
                    "rounded-full px-3 py-2 text-xs font-medium transition-colors " +
                    (timer.phase === phase
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground")
                  }
                >
                  {phase === "focus" ? "Focus" : phase === "shortBreak" ? "Kort" : "Lang"}
                </button>
              ))}
            </div>
          </div>

          <CardContent className="flex flex-col items-center px-5 pb-8 pt-8 sm:px-8">
            <div className={"mb-2 flex items-center gap-2 text-sm font-semibold " + phaseTextColor}>
              {phaseIcon}
              {PHASE_LABELS[timer.phase]}
            </div>
            <p className="mb-6 text-sm text-muted-foreground">
              {PHASE_DESCRIPTIONS[timer.phase]}
            </p>

            <div className="relative flex h-64 w-64 items-center justify-center sm:h-72 sm:w-72" role="timer" aria-label={timeLabel}>
              <svg viewBox="0 0 240 240" className="absolute inset-0 h-full w-full -rotate-90">
                <circle
                  cx="120"
                  cy="120"
                  r="112"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="7"
                  className="text-muted"
                />
                <circle
                  cx="120"
                  cy="120"
                  r="112"
                  fill="none"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - progress)}
                  className={phaseColor + " transition-[stroke-dashoffset] duration-500"}
                />
              </svg>
              <div className="relative flex flex-col items-center">
                <span className="text-6xl font-semibold tracking-tight tabular-nums text-foreground sm:text-7xl">
                  {timeLabel}
                </span>
                <span className="mt-3 text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
                  {timer.isRunning ? "Bezig" : "Gepauzeerd"}
                </span>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Button
                size="lg"
                onClick={toggleTimer}
                className="h-12 min-w-40 rounded-xl px-7 text-base shadow-sm"
              >
                {timer.isRunning ? (
                  <Pause className="mr-2 h-4 w-4" />
                ) : (
                  <Play className="mr-2 h-4 w-4" />
                )}
                {timer.isRunning ? "Pauzeren" : "Start"}
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={resetTimer}
                className="h-12 rounded-xl"
                aria-label="Timer resetten"
              >
                <RotateCcw className="mr-2 h-4 w-4" />
                Reset
              </Button>
              <Button
                size="lg"
                variant="ghost"
                onClick={skipPhase}
                className="h-12 rounded-xl"
              >
                Volgende
                <SkipForward className="ml-2 h-4 w-4" />
              </Button>
            </div>

            <div className="mt-9 w-full max-w-sm border-t border-border/70 pt-6">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">Focuscyclus</span>
                <span className="text-xs font-semibold text-foreground">
                  {timer.cycle} van 4 afgerond
                </span>
              </div>
              <div className="flex gap-2">
                {[0, 1, 2, 3].map((step) => (
                  <div
                    key={step}
                    className={
                      "h-2 flex-1 rounded-full " +
                      (step < timer.cycle ? "bg-primary" : "bg-muted")
                    }
                  />
                ))}
              </div>
              <p className="mt-3 text-center text-xs text-muted-foreground">
                Na vier afgeronde focusblokken volgt automatisch een lange pauze.
              </p>
            </div>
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
                  <h2 className="font-semibold text-foreground">Instellingen</h2>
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
                  <h2 className="font-semibold text-foreground">Jouw voortgang</h2>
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
                <div
                  className="h-full rounded-full bg-primary transition-all duration-500"
                  style={{
                    width: Math.min(100, (timer.completedFocusSessions / 4) * 100) + "%",
                  }}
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
