import { useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useEffect as useMagEffect } from 'react';
import { autoSync } from '@/lib/magister';
import { Sidebar } from '@/components/Sidebar';
import { useSpotifyPlayer } from '@/hooks/useSpotifyPlayer';
import { getStoredAccessToken } from '@/auth/spotifyAuth';
import { PlaybackBar } from '@/components/PlaybackBar';
import { NowPlayingExpanded } from '@/components/NowPlayingExpanded';
import GlobalGruttoAI from '@/components/GlobalGruttoAI';

interface ContextInfo {
  name: string;
  type: 'artist' | 'playlist';
}

export default function DashboardLayout() {
  const location = useLocation();
  const accessToken = getStoredAccessToken();
  const [isExpanded, setIsExpanded] = useState(false);
  const [currentContext, setCurrentContext] = useState<ContextInfo | null>(null);
  const [gruttoAiEnabled, setGruttoAiEnabled] = useState(() => {
    try {
      return localStorage.getItem("grutto_ai_enabled") !== "false";
    } catch {
      return true;
    }
  });
  const gruttoAiEnabledRef = useRef(gruttoAiEnabled);
  const [aiEnableAnimationId, setAiEnableAnimationId] = useState(0);
  const [showAiEnableBorderGlow, setShowAiEnableBorderGlow] = useState(false);

  // The Lesmateriaal action islands are rendered through portals outside <main>.
  // Mirror the AI preference on <html> so their alignment can react immediately too.
  useMagEffect(() => {
    const root = document.documentElement;
    if (gruttoAiEnabled) root.removeAttribute("data-grutto-ai-disabled");
    else root.setAttribute("data-grutto-ai-disabled", "true");
    return () => root.removeAttribute("data-grutto-ai-disabled");
  }, [gruttoAiEnabled]);

  const {
    currentTrack,
    isPlaying,
    position,
    duration,
    volume,
    shuffleEnabled,
    repeatMode,
    deviceId,
    togglePlay,
    nextTrack,
    previousTrack,
    toggleShuffle,
    toggleRepeat,
    setVolume: setPlayerVolume,
    seek,
  } = useSpotifyPlayer(accessToken);

  // Hide playbar on account, meldingen, and bestanden pages
  const hiddenPlaybarRoutes = ['/account', '/meldingen', '/materialen'];
  const shouldShowPlaybar = currentTrack && !hiddenPlaybarRoutes.some(route =>
    location.pathname === route || location.pathname.startsWith(route + '/')
  );
  const isFullHeightToolRoute = ["/whiteboard", "/taken"].includes(location.pathname);

  useMagEffect(() => {
    autoSync();
  }, []);

  useMagEffect(() => {
    const applyPreference = (enabled: boolean, animateEnable: boolean) => {
      const wasEnabled = gruttoAiEnabledRef.current;
      if (wasEnabled === enabled) return;
      gruttoAiEnabledRef.current = enabled;
      setGruttoAiEnabled(enabled);
      if (enabled && animateEnable) setAiEnableAnimationId((current) => current + 1);
      if (!enabled) setShowAiEnableBorderGlow(false);
    };

    const handlePreferenceChange = (event: Event) => {
      const enabled = (event as CustomEvent<{ enabled?: boolean }>).detail?.enabled;
      if (typeof enabled === "boolean") applyPreference(enabled, true);
    };
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === "grutto_ai_enabled" || event.key === null) {
        let enabled = true;
        try {
          enabled = localStorage.getItem("grutto_ai_enabled") !== "false";
        } catch {
          enabled = true;
        }
        // Cross-tab preference sync changes visibility, but does not replay the activation effect.
        applyPreference(enabled, false);
      }
    };
    window.addEventListener("grutto-ai-enabled-change", handlePreferenceChange);
    window.addEventListener("storage", handleStorageChange);
    return () => {
      window.removeEventListener("grutto-ai-enabled-change", handlePreferenceChange);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);

  useMagEffect(() => {
    if (aiEnableAnimationId === 0) return;
    setShowAiEnableBorderGlow(true);
    const timeout = window.setTimeout(() => setShowAiEnableBorderGlow(false), 4600);
    return () => window.clearTimeout(timeout);
  }, [aiEnableAnimationId]);

  return (
    <div className="flex min-h-[100dvh] bg-background">
      <Sidebar />
      <main
        data-grutto-ai-disabled={gruttoAiEnabled ? undefined : "true"}
        className={"min-h-[100dvh] min-w-0 flex-1 px-3 pt-4 sm:px-5 sm:pt-6 md:p-8 " + (
          shouldShowPlaybar && !isExpanded
            ? "pb-[calc(13rem+env(safe-area-inset-bottom))] " + (isFullHeightToolRoute ? "md:pb-0" : "md:pb-8")
            : isFullHeightToolRoute
              ? "pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0"
              : "pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-8"
        )}
        style={{
          "--mobile-bottom-reserve": shouldShowPlaybar && !isExpanded
            ? "calc(13rem + env(safe-area-inset-bottom))"
            : isFullHeightToolRoute
              ? "calc(4rem + env(safe-area-inset-bottom))"
              : "calc(7rem + env(safe-area-inset-bottom))",
        } as React.CSSProperties}
      >
        <Outlet context={{ deviceId, setCurrentContext }} />
      </main>

      {/* One shared Grutto AI launcher and assistant panel on every protected page. */}
      {gruttoAiEnabled && <GlobalGruttoAI activationKey={aiEnableAnimationId} />}

      {/* Playback Bar */}
      {shouldShowPlaybar && !isExpanded && (
        <PlaybackBar
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          position={position}
          duration={duration}
          onTogglePlay={togglePlay}
          onNext={nextTrack}
          onPrevious={previousTrack}
          onSeek={seek}
          onExpand={() => setIsExpanded(true)}
        />
      )}

      {/* Expanded Now Playing */}
      {currentTrack && isExpanded && (
        <NowPlayingExpanded
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          position={position}
          duration={duration}
          volume={volume}
          shuffleEnabled={shuffleEnabled}
          repeatMode={repeatMode}
          contextInfo={currentContext}
          onTogglePlay={togglePlay}
          onNext={nextTrack}
          onPrevious={previousTrack}
          onSeek={seek}
          onVolumeChange={setPlayerVolume}
          onToggleShuffle={toggleShuffle}
          onToggleRepeat={toggleRepeat}
          onCollapse={() => setIsExpanded(false)}
        />
      )}

      {showAiEnableBorderGlow && (
        <div key={aiEnableAnimationId} className="grutto-ai-enable-border-glow" aria-hidden="true">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <defs>
              <linearGradient id="grutto-ai-enable-border-gradient" x1="50" y1="100" x2="50" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#22c55e" />
                <stop offset="52%" stopColor="#2dd4bf" />
                <stop offset="100%" stopColor="#3b82f6" />
              </linearGradient>
            </defs>
            <g className="grutto-ai-border-trace">
              <path pathLength="1" vectorEffect="non-scaling-stroke" d="M50 100 L0 100 L0 0 L50 0" />
              <path pathLength="1" vectorEffect="non-scaling-stroke" d="M50 100 L100 100 L100 0 L50 0" />
            </g>
          </svg>
        </div>
      )}
    </div>
  );
}
