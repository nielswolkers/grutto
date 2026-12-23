import { useState } from 'react';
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
  const [aiEnableAnimationId, setAiEnableAnimationId] = useState(0);
  const [showAiEnableBorderGlow, setShowAiEnableBorderGlow] = useState(false);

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

  useMagEffect(() => {
    autoSync();
  }, []);

  useMagEffect(() => {
    const handlePreferenceChange = (event: Event) => {
      const enabled = (event as CustomEvent<{ enabled?: boolean }>).detail?.enabled;
      if (typeof enabled !== "boolean") return;
      setGruttoAiEnabled(enabled);
      if (enabled) setAiEnableAnimationId((current) => current + 1);
      else setShowAiEnableBorderGlow(false);
    };
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === "grutto_ai_enabled" || event.key === null) {
        let enabled = true;
        try {
          enabled = localStorage.getItem("grutto_ai_enabled") !== "false";
        } catch {
          enabled = true;
        }
        setGruttoAiEnabled(enabled);
        if (enabled) setAiEnableAnimationId((current) => current + 1);
        else setShowAiEnableBorderGlow(false);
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
    const timeout = window.setTimeout(() => setShowAiEnableBorderGlow(false), 2200);
    return () => window.clearTimeout(timeout);
  }, [aiEnableAnimationId]);

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <main data-grutto-ai-disabled={gruttoAiEnabled ? undefined : "true"} className="min-w-0 flex-1 p-8">
        <Outlet context={{ deviceId, setCurrentContext }} />
      </main>

      {/* One shared Grutto AI launcher and assistant panel on every protected page. */}
      {gruttoAiEnabled && <GlobalGruttoAI />}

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
              <filter id="grutto-ai-enable-border-blur" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="3" />
              </filter>
            </defs>
            <g className="grutto-ai-border-trace grutto-ai-border-trace--soft">
              <path pathLength="1" d="M50 99 C34 99 1 99 1 82 L1 9 Q1 1 9 1 L50 1" />
              <path pathLength="1" d="M50 99 C66 99 99 99 99 82 L99 9 Q99 1 91 1 L50 1" />
            </g>
            <g className="grutto-ai-border-trace grutto-ai-border-trace--sharp">
              <path pathLength="1" d="M50 99 C34 99 1 99 1 82 L1 9 Q1 1 9 1 L50 1" />
              <path pathLength="1" d="M50 99 C66 99 99 99 99 82 L99 9 Q99 1 91 1 L50 1" />
            </g>
          </svg>
        </div>
      )}
    </div>
  );
}
