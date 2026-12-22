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
      if (typeof enabled === "boolean") setGruttoAiEnabled(enabled);
    };
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === "grutto_ai_enabled" || event.key === null) {
        try {
          setGruttoAiEnabled(localStorage.getItem("grutto_ai_enabled") !== "false");
        } catch {
          setGruttoAiEnabled(true);
        }
      }
    };
    window.addEventListener("grutto-ai-enabled-change", handlePreferenceChange);
    window.addEventListener("storage", handleStorageChange);
    return () => {
      window.removeEventListener("grutto-ai-enabled-change", handlePreferenceChange);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);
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
    </div>
  );
}
