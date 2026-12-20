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
  Star,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { AnimatePresence, motion } from "framer-motion";
import PomodoroFullscreenTasks from "@/components/studie/PomodoroFullscreenTasks";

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

interface FavoritePreset {
  id: string;
  name: string;
  settings: Settings;
}

const FAVORITES_STORAGE_KEY = "grutto-pomodoro-favorites-v1";

function normalizeSettings(value: Partial<Settings> | undefined): Settings {
  const focusBlocks = safeCount(value?.focusBlocks, DEFAULT_SETTINGS.focusBlocks, 1, 12);
  return {
    focus: safeMinutes(value?.focus, DEFAULT_SETTINGS.focus),
    shortBreak: safeMinutes(value?.shortBreak, DEFAULT_SETTINGS.shortBreak),
    longBreak: safeMinutes(value?.longBreak, DEFAULT_SETTINGS.longBreak),
    focusBlocks,
    longBreaks: Math.min(
      safeCount(value?.longBreaks, DEFAULT_SETTINGS.longBreaks, 0, 6),
      Math.max(0, focusBlocks - 1),
    ),
  };
}

function describeSettings(settings: Settings) {
  return `${settings.focus}/${settings.shortBreak}/${settings.longBreak} min · ${settings.focusBlocks} focusblokken · ${settings.longBreaks} lange pauzes`;
}

function loadFavoritePresets(): FavoritePreset[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];

    const saved = JSON.parse(raw);
    if (!Array.isArray(saved)) return [];

    return saved
      .filter((item): item is { id: string; settings: Partial<Settings> } =>
        Boolean(item && typeof item.id === "string" && item.settings && typeof item.settings === "object"),
      )
      .map((item) => {
        const settings = normalizeSettings(item.settings);
        return {
          id: item.id,
          settings,
          name: typeof (item as { name?: unknown }).name === "string"
            ? (item as { name: string }).name
            : describeSettings(settings),
        };
      });
  } catch {
    return [];
  }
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
        ? Math.floor(saved.remainingSeconds)
        : settings[phase] * 60;
    const remainingSeconds =
      isRunning && endAt !== null
        ? Math.ceil((endAt - Date.now()) / 1000)
        : phase === "focus" ? savedRemaining : Math.max(0, savedRemaining);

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
          ? phase === "focus"
            ? Math.floor(saved.focusStartRemainingSeconds)
            : Math.max(0, Math.floor(saved.focusStartRemainingSeconds))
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
  onSettingsRequestHandled: () => void;
  studyElapsedSeconds: number;
}

export default function PomodoroTimer({
  onFocusStart,
  onFocusPause,
  onStartSession,
  onEndSession,
  courses,
  settingsRequest,
  onSettingsRequestHandled,
  studyElapsedSeconds,
}: PomodoroTimerProps) {
  const [timer, setTimer] = useState<TimerState>(loadTimerState);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsMode, setSettingsMode] = useState<"start" | "edit">("edit");
  const [isStartingSession, setIsStartingSession] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [draftSettings, setDraftSettings] = useState<Settings>(() => ({ ...timer.settings }));
  const [favoritePresets, setFavoritePresets] = useState<FavoritePreset[]>(loadFavoritePresets);
  const [selectedFavoriteId, setSelectedFavoriteId] = useState<string | null>(null);
  const timerRef = useRef(timer);
  const onFocusPauseRef = useRef(onFocusPause);
  const onEndSessionRef = useRef(onEndSession);
  const completedDeadlineRef = useRef<number | null>(null);

  useEffect(() => {
    onFocusPauseRef.current = onFocusPause;
  }, [onFocusPause]);

  useEffect(() => {
    setSelectedSubject((current) =>
      current && courses.includes(current) ? current : (courses[0] ?? "")
    );
  }, [courses]);

  useEffect(() => {
    onEndSessionRef.current = onEndSession;
  }, [onEndSession]);

  useEffect(() => {
    if (settingsRequest <= 0) return;
    setDraftSettings({ ...timerRef.current.settings });
    setSelectedFavoriteId(null);
    setSettingsMode("start");
    setSettingsOpen(true);
    onSettingsRequestHandled();
  }, [settingsRequest, onSettingsRequestHandled]);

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
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favoritePresets));
    } catch {
      // Favourites remain available in memory if browser storage is unavailable.
    }
  }, [favoritePresets]);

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

      // Focus never ends by itself. Keep the shared study session running and
      // let the clock show overtime until the user chooses "Neem pauze".
      if (current.phase === "focus") {
        completedDeadlineRef.current = deadline;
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
            endAt: null,
            isRunning: false,
            cycle: nextCompletedBlocks,
            sessionFocusBlocksCompleted: nextCompletedBlocks,
            completedFocusSessions: previous.completedFocusSessions + 1,
          };
        }

        const nextDuration = previous.settings.focus * 60;
        return {
          ...previous,
          phase: "focus",
          remainingSeconds: nextDuration,
          phaseDurationSeconds: nextDuration,
          focusStartElapsedSeconds: null,
          focusStartRemainingSeconds: nextDuration,
          endAt: null,
          isRunning: false,
          completedLongBreaks: previous.completedLongBreaks + (previous.phase === "longBreak" ? 1 : 0),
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
        toast.success("Pauze afgelopen", {
          description: "Klaar voor het volgende focusblok?",
        });
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 250);
    return () => window.clearInterval(intervalId);
  }, [timer.isRunning, timer.endAt]);

  const displayRemainingSeconds =
    timer.phase === "focus" && timer.focusStartElapsedSeconds !== null
      ? timer.focusStartRemainingSeconds -
        Math.max(0, studyElapsedSeconds - timer.focusStartElapsedSeconds)
      : timer.remainingSeconds;

  const progress = useMemo(() => {
    if (timer.phaseDurationSeconds <= 0) return 0;
    return Math.min(
      1,
      Math.max(0, (timer.phaseDurationSeconds - displayRemainingSeconds) / timer.phaseDurationSeconds),
    );
  }, [timer.phaseDurationSeconds, displayRemainingSeconds]);

  const timeLabel =
    displayRemainingSeconds < 0
      ? `+${formatTime(Math.abs(displayRemainingSeconds))}`
      : formatTime(displayRemainingSeconds);
  const circumference = 2 * Math.PI * 112;
  const phaseColor = timer.phase === "focus" ? "stroke-green-500" : "stroke-amber-500";
  const phaseTextColor = timer.phase === "focus" ? "text-green-600 dark:text-green-400" : "text-amber-600 dark:text-amber-400";

  const toggleTimer = async () => {
    if (timer.isRunning && timer.endAt !== null) {
      const pausedAt = Date.now();
      const remaining = Math.ceil((timer.endAt - pausedAt) / 1000);
      setTimer((current) => ({
        ...current,
        isRunning: false,
        endAt: null,
        // Negative focus time preserves overtime while paused; breaks never go negative.
        remainingSeconds: current.phase === "focus" ? remaining : Math.max(0, remaining),
      }));
      if (timer.phase === "focus") await onFocusPause(pausedAt);
      return;
    }

    if (timer.remainingSeconds <= 0 && timer.phase !== "focus") return;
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
    if (timer.phase !== "focus") {
      selectPhase("focus");
      return;
    }

    const pausedAt = Date.now();
    const completedBlocks = timer.sessionFocusBlocksCompleted + 1;
    const finished = completedBlocks >= timer.settings.focusBlocks;
    const useLongBreak =
      !finished && shouldTakeLongBreak(completedBlocks, timer.settings);

    if (timer.isRunning && !finished) void onFocusPause(pausedAt);
    if (timer.endAt !== null) completedDeadlineRef.current = timer.endAt;

    if (finished) {
      setTimer((current) => ({
        ...current,
        sessionFocusBlocksCompleted: completedBlocks,
        completedFocusSessions: current.completedFocusSessions + 1,
        cycle: completedBlocks,
        remainingSeconds: 0,
        endAt: null,
        isRunning: false,
        focusStartElapsedSeconds: null,
      }));
      toast.success("Pomodoro-sessie afgerond", {
        description: `Alle ${timer.settings.focusBlocks} focusblokken zijn voltooid.`,
      });
      void onEndSession();
      return;
    }

    const nextPhase: Phase = useLongBreak ? "longBreak" : "shortBreak";
    const nextDuration = timer.settings[nextPhase] * 60;
    setTimer((current) => ({
      ...current,
      phase: nextPhase,
      remainingSeconds: nextDuration,
      phaseDurationSeconds: nextDuration,
      focusStartElapsedSeconds: null,
      focusStartRemainingSeconds: nextDuration,
      endAt: null,
      isRunning: false,
      cycle: completedBlocks,
      sessionFocusBlocksCompleted: completedBlocks,
      completedFocusSessions: current.completedFocusSessions + 1,
    }));
    toast.success("Focusblok afgerond", {
      description: useLongBreak
        ? "Tijd voor een lange pauze."
        : "Mooi werk. Tijd voor een korte pauze.",
    });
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
    setSelectedFavoriteId(null);
    setSettingsMode("edit");
    setSettingsOpen(true);
  };

  const saveFavoritePreset = () => {
    const settings = normalizeSettings(draftSettings);
    const existing = favoritePresets.find(
      (favorite) => JSON.stringify(favorite.settings) === JSON.stringify(settings),
    );
    if (existing) {
      toast.info("Deze instellingen staan al bij je favorieten");
      return;
    }

    const favorite: FavoritePreset = {
      id: `pomodoro-${Date.now()}-${favoritePresets.length + 1}`,
      name: describeSettings(settings),
      settings,
    };
    setFavoritePresets((current) => [...current, favorite]);
    setSelectedFavoriteId(favorite.id);
    toast.success("Pomodoro-favoriet opgeslagen");
  };

  const applyFavoritePreset = (favorite: FavoritePreset) => {
    setDraftSettings({ ...favorite.settings });
    setSelectedFavoriteId(favorite.id);
    toast.success("Favoriet toegepast");
  };

  const deleteFavoritePreset = (favoriteId: string) => {
    setFavoritePresets((current) => current.filter((favorite) => favorite.id !== favoriteId));
    setSelectedFavoriteId((current) => current === favoriteId ? null : current);
    toast.success("Favoriet verwijderd");
  };

  const saveSettings = async () => {
    const normalizedSettings = normalizeSettings(draftSettings);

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

  if (isFullscreen) {
    return (
      <div className="pomodoro-winter-scene fixed inset-0 z-[100] isolate grid grid-cols-1 overflow-y-auto lg:h-screen lg:grid-cols-[minmax(0,1fr)_29rem] lg:overflow-hidden">
        <div className="pomodoro-winter-scene__backdrop" aria-hidden="true">
          <div className="pomodoro-winter-scene__aurora pomodoro-winter-scene__aurora--one" />
          <div className="pomodoro-winter-scene__aurora pomodoro-winter-scene__aurora--two" />
          <div className="pomodoro-winter-scene__moon" />
          <div className="pomodoro-winter-scene__stars" />
          <div className="pomodoro-winter-scene__mountains" />
          <svg className="pomodoro-winter-scene__cabin" viewBox="0 0 760 390" role="presentation">
            <defs>
              <linearGradient id="winter-cabin-wall" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#654f4a" />
                <stop offset="1" stopColor="#2c3440" />
              </linearGradient>
              <linearGradient id="winter-window-glow" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#ffe9a7" />
                <stop offset="1" stopColor="#d97835" />
              </linearGradient>
              <filter id="winter-window-blur" x="-100%" y="-100%" width="300%" height="300%">
                <feGaussianBlur stdDeviation="17" />
              </filter>
            </defs>
            <path d="M0 346 Q140 300 260 340 T520 328 T760 345 V390 H0Z" fill="#dce8e7" opacity=".8" />
            <g opacity=".78" fill="#102b3b">
              <path d="M30 345 L92 210 L154 345Z"/><path d="M92 345 L155 175 L218 345Z"/>
              <path d="M575 352 L642 185 L709 352Z"/><path d="M655 352 L708 225 L760 352Z"/>
            </g>
            <g>
              <path d="M205 190 L385 70 L565 190 V346 H205Z" fill="url(#winter-cabin-wall)" stroke="#d7e2e0" strokeWidth="5" />
              <path d="M172 196 L385 50 L598 196 L572 207 L385 81 L198 207Z" fill="#263849" stroke="#f0f4ed" strokeWidth="7" strokeLinejoin="round" />
              <path d="M194 194 L385 63 L577 194" fill="none" stroke="#fffaf0" strokeWidth="11" strokeLinecap="round" />
              <path d="M385 82 L385 344" stroke="#1c2b38" strokeWidth="5" opacity=".45" />
              <rect x="250" y="224" width="91" height="81" rx="4" fill="#1c2c3a" stroke="#d4c3a2" strokeWidth="7" />
              <rect className="pomodoro-winter-scene__window-glow" x="260" y="234" width="71" height="61" rx="2" fill="url(#winter-window-glow)" />
              <path d="M295 234 V295 M260 264 H331" stroke="#694c3c" strokeWidth="5" />
              <rect x="431" y="224" width="91" height="81" rx="4" fill="#1c2c3a" stroke="#d4c3a2" strokeWidth="7" />
              <rect className="pomodoro-winter-scene__window-glow" x="441" y="234" width="71" height="61" rx="2" fill="url(#winter-window-glow)" />
              <path d="M476 234 V295 M441 264 H512" stroke="#694c3c" strokeWidth="5" />
              <rect x="353" y="247" width="65" height="99" rx="5" fill="#342d32" stroke="#a88b70" strokeWidth="5" />
              <circle cx="404" cy="296" r="4" fill="#edc780" />
              <path d="M470 102 V32 H510 V123" fill="#4a4b50" stroke="#d8e3e3" strokeWidth="5" />
              <path className="pomodoro-winter-scene__smoke" d="M491 25 C458 1 526 -10 495 -36 C477 -51 520 -66 507 -85" fill="none" stroke="#e7eeee" strokeWidth="8" strokeLinecap="round" opacity=".45" />
              <path d="M185 198 Q385 63 586 198" fill="none" stroke="#f7f9f4" strokeWidth="9" strokeLinecap="round" />
              <g className="pomodoro-winter-scene__garland">
                <path d="M223 167 Q385 224 550 167" fill="none" stroke="#315b47" strokeWidth="8" />
                <circle cx="250" cy="177" r="7" fill="#f5cb73"/><circle cx="285" cy="190" r="7" fill="#d85e53"/>
                <circle cx="320" cy="198" r="7" fill="#f5cb73"/><circle cx="356" cy="203" r="7" fill="#75b7a0"/>
                <circle cx="393" cy="203" r="7" fill="#f5cb73"/><circle cx="430" cy="198" r="7" fill="#d85e53"/>
                <circle cx="466" cy="190" r="7" fill="#f5cb73"/><circle cx="502" cy="177" r="7" fill="#75b7a0"/>
              </g>
            </g>
            <g fill="#f1f5ee" opacity=".95">
              <path d="M40 345 L92 235 L144 345Z"/><path d="M102 345 L155 200 L207 345Z"/>
              <path d="M590 352 L642 214 L694 352Z"/><path d="M671 352 L708 250 L747 352Z"/>
            </g>
            <g fill="#e9f1ef" opacity=".8">
              <path d="M0 365 Q155 327 300 365 T600 362 T760 366 V390 H0Z"/>
            </g>
          </svg>
          <div className="pomodoro-winter-scene__snowfall pomodoro-winter-scene__snowfall--far" />
          <div className="pomodoro-winter-scene__snowfall pomodoro-winter-scene__snowfall--near" />
          <div className="pomodoro-winter-scene__foreground" />
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={exitFullscreen}
          className="absolute left-4 top-4 z-[120] h-10 w-10 rounded-full"
          aria-label="Volledig scherm sluiten"
          title="Volledig scherm sluiten"
        >
          <Minimize2 className="h-4 w-4" />
        </Button>

        <main className="relative z-10 flex min-h-[70vh] items-center justify-center px-5 pb-8 pt-16 sm:px-10 lg:h-full lg:min-h-0">
          <div className="flex flex-col items-center justify-center gap-8">
            <div
              className="relative flex h-[17.16rem] w-[17.16rem] items-center justify-center sm:h-[18.876rem] sm:w-[18.876rem]"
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

              <div className="relative flex flex-col items-center justify-center gap-2">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={timer.phase}
                    initial={{ opacity: 0, y: 7, filter: "blur(4px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -5, filter: "blur(3px)" }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className={"flex items-center justify-center gap-2 text-xl font-semibold " + phaseTextColor}
                  >
                    {phaseIcon}
                    {PHASE_LABELS[timer.phase]}
                  </motion.div>
                </AnimatePresence>
                <span className="text-[52px] font-semibold tracking-tight tabular-nums text-foreground sm:text-[62px]">
                  {timeLabel}
                </span>
                <span className="grid min-h-5 place-items-center text-sm font-medium uppercase tracking-[0.16em] text-muted-foreground">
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

            <div className="flex items-center justify-center gap-3 sm:gap-5">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={toggleTimer}
                className="h-12 w-12 rounded-full"
                aria-label={timer.isRunning ? "Pauzeren" : "Starten"}
                title={timer.isRunning ? "Pauzeren" : "Starten"}
              >
                {timer.isRunning ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={resetTimer}
                className="h-12 w-12 rounded-full"
                aria-label="Terugzetten"
                title="Terugzetten"
              >
                <RotateCcw className="h-5 w-5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={skipPhase}
                className="h-12 w-12 rounded-full"
                aria-label="Overslaan"
                title="Overslaan"
              >
                <SkipForward className="h-5 w-5" />
              </Button>
            </div>
          </div>
        </main>

        <PomodoroFullscreenTasks />
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 space-y-7">
      <div className="space-y-4">
      <div className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="h-fit w-full min-w-0 self-start overflow-hidden rounded-3xl border-border/80 shadow-sm">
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
                  {settingsMode === "start" && (
                    <div className="space-y-2 border-t border-border pt-4">
                      <p className="text-sm font-semibold">Favorieten</p>
                      {favoritePresets.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Sla je instellingen op met Favoriet om ze hier snel terug te kiezen.
                        </p>
                      ) : (
                        <div className="max-h-36 space-y-2 overflow-y-auto pr-1">
                          {favoritePresets.map((favorite) => (
                            <div
                              key={favorite.id}
                              className={"flex items-center gap-2 rounded-xl border p-2 transition-colors " + (
                                selectedFavoriteId === favorite.id
                                  ? "border-primary bg-primary/5"
                                  : "border-border"
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => applyFavoritePreset(favorite)}
                                className="min-w-0 flex-1 text-left"
                              >
                                <span className="block truncate text-sm font-medium">{favorite.name}</span>
                                <span className="block text-xs text-muted-foreground">
                                  Focus {favorite.settings.focus} min · korte pauze {favorite.settings.shortBreak} min · lange pauze {favorite.settings.longBreak} min
                                </span>
                              </button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => deleteFavoritePreset(favorite.id)}
                                disabled={isStartingSession}
                                className="h-8 w-8 shrink-0 rounded-full text-muted-foreground hover:text-destructive"
                                aria-label={`Favoriet ${favorite.name} verwijderen`}
                                title="Favoriet verwijderen"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={saveFavoritePreset}
                      disabled={isStartingSession}
                      className="rounded-full"
                    >
                      <Star className="mr-2 h-4 w-4" />
                      Favoriet
                    </Button>
                    <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => setSettingsOpen(false)} disabled={isStartingSession}>
                      Annuleren
                    </Button>
                    <Button type="button" onClick={saveSettings} disabled={isStartingSession || (settingsMode === "start" && !selectedSubject)}>
                      {isStartingSession ? "Starten..." : settingsMode === "start" ? "Start Pomodoro" : "Opslaan"}
                    </Button>
                    </div>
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

          <CardContent className="flex flex-col px-5 py-3 sm:px-6 sm:py-3">
            <motion.div
              layout
              transition={{ layout: { duration: 0.38, ease: [0.22, 1, 0.36, 1] } }}
              className="grid w-full min-w-0 grid-cols-1 items-center justify-items-center gap-3 sm:grid-cols-[14.52rem_minmax(0,1fr)] sm:justify-items-stretch sm:gap-4"
            >
              <div className="flex w-full min-w-0 items-center justify-center sm:w-auto sm:justify-start">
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
                    {timer.phase === "focus" ? "Neem pauze" : "Volgende"}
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
                onClick={enterFullscreen}
                className="h-9 w-9 rounded-full"
                aria-label="Scherm vergroten"
                title="Scherm vergroten"
              >
                <Maximize2 className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="h-fit min-w-0">
          <Card className="h-fit w-full min-w-0 rounded-3xl border-border/80 shadow-sm">
            <CardContent className="flex flex-col p-6">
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
