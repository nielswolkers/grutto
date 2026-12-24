import { Play, Pause, SkipBack, SkipForward } from 'lucide-react';
import { useSidebarState } from '@/contexts/SidebarContext';
import { useIsMobile } from '@/hooks/use-mobile';

interface PlaybackBarProps {
  currentTrack: Spotify.Track;
  isPlaying: boolean;
  position: number;
  duration: number;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (position: number) => void;
  onExpand: () => void;
}

export function PlaybackBar({
  currentTrack,
  isPlaying,
  position,
  duration,
  onTogglePlay,
  onNext,
  onPrevious,
  onSeek,
  onExpand,
}: PlaybackBarProps) {
  const { isCollapsed } = useSidebarState();
  const isMobile = useIsMobile();
  const progressPercent = duration > 0 ? (position / duration) * 100 : 0;
  const sidebarWidth = isCollapsed ? 72 : 256;

  function formatTime(ms: number) {
    const seconds = Math.floor(ms / 1000);
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  return (
    <div
      className="fixed bottom-0 max-md:bottom-[calc(64px+env(safe-area-inset-bottom))] right-0 bg-[#f5f5f7] text-[#1d1d1f] shadow-2xl z-40 border-t border-[#e5e5e7] transition-all duration-300"
      style={{ 
        left: isMobile ? 0 : sidebarWidth,
        fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif' 
      }}
    >
      <div className="px-3 py-2 md:px-4 md:py-2">
        <div className="flex items-center gap-4">
          {/* Desktop player layout */}
          <div className="hidden md:flex md:flex-1 md:min-w-0 md:items-center md:gap-4">
          {/* Track info */}
          <div className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer" onClick={onExpand}>
            <img
              src={currentTrack.album.images[0]?.url}
              alt={currentTrack.name}
              className="w-14 h-14 rounded-lg shadow-md"
            />
            <div className="flex-1 min-w-0">
              <h4 className="font-medium text-[#1d1d1f] truncate text-sm">{currentTrack.name}</h4>
              <p className="text-xs text-[#6e6e73] truncate">{currentTrack.artists[0].name}</p>
            </div>
          </div>

          {/* Center controls */}
          <div className="flex flex-col items-center flex-1 max-w-2xl">
            <div className="flex items-center gap-4 mb-2">
              <button
                onClick={(e) => { e.stopPropagation(); onPrevious(); }}
                className="text-[#6e6e73] hover:text-[#1d1d1f] transition"
              >
                <SkipBack className="w-5 h-5" fill="currentColor" />
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); onTogglePlay(); }}
                className="w-10 h-10 bg-[#1d1d1f] hover:scale-105 rounded-full flex items-center justify-center shadow-lg transition-all duration-200 relative overflow-hidden"
              >
                <div className={`absolute inset-0 flex items-center justify-center transition-all duration-200 ${isPlaying ? 'opacity-100 scale-100' : 'opacity-0 scale-50'}`}>
                  <Pause className="w-5 h-5 text-white" fill="white" />
                </div>
                <div className={`absolute inset-0 flex items-center justify-center transition-all duration-200 ${!isPlaying ? 'opacity-100 scale-100' : 'opacity-0 scale-50'}`}>
                  <Play className="w-5 h-5 text-white ml-0.5" fill="white" />
                </div>
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); onNext(); }}
                className="text-[#6e6e73] hover:text-[#1d1d1f] transition"
              >
                <SkipForward className="w-5 h-5" fill="currentColor" />
              </button>
            </div>

            {/* Progress bar */}
            <div className="flex items-center gap-2 w-full">
              <span className="text-xs text-[#6e6e73] min-w-[40px] text-right">{formatTime(position)}</span>
              <input
                type="range"
                min="0"
                max={duration}
                value={position}
                onChange={(e) => onSeek(parseInt(e.target.value))}
                onClick={(e) => e.stopPropagation()}
                className="flex-1 h-1 bg-[#d1d1d6] rounded-full appearance-none cursor-pointer hover:h-1.5 transition-all"
                style={{
                  background: `linear-gradient(to right, #1d1d1f 0%, #1d1d1f ${progressPercent}%, #d1d1d6 ${progressPercent}%, #d1d1d6 100%)`
                }}
              />
              <span className="text-xs text-[#6e6e73] min-w-[40px]">{formatTime(duration)}</span>
            </div>
          </div>

          {/* Right side spacer for balance */}
          <div className="flex-1"></div>
          </div>
        </div>
        {/* Compact player stays fully usable above the mobile navigation bar. */}
        <div className="flex min-w-0 items-center gap-2 md:hidden">
          <button type="button" onClick={onExpand} className="flex min-w-0 flex-1 items-center gap-2 text-left">
            <img src={currentTrack.album.images[0]?.url} alt="" className="h-10 w-10 shrink-0 rounded-md object-cover shadow-sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold text-[#1d1d1f]">{currentTrack.name}</span>
              <span className="block truncate text-[10px] text-[#6e6e73]">{currentTrack.artists[0].name}</span>
            </span>
          </button>
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" onClick={onPrevious} aria-label="Vorig nummer" className="flex h-8 w-8 items-center justify-center rounded-full text-[#55555a] active:bg-black/5"><SkipBack className="h-4 w-4" fill="currentColor" /></button>
            <button type="button" onClick={onTogglePlay} aria-label={isPlaying ? "Pauzeren" : "Afspelen"} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1d1d1f] text-white shadow-sm active:scale-95">
              {isPlaying ? <Pause className="h-4 w-4" fill="white" /> : <Play className="h-4 w-4 ml-0.5" fill="white" />}
            </button>
            <button type="button" onClick={onNext} aria-label="Volgend nummer" className="flex h-8 w-8 items-center justify-center rounded-full text-[#55555a] active:bg-black/5"><SkipForward className="h-4 w-4" fill="currentColor" /></button>
          </div>
        </div>
      </div>

      <style>{`
        input[type="range"]::-webkit-slider-thumb {
          appearance: none;
          width: 12px;
          height: 12px;
          border-radius: 50%;
          background: #1d1d1f;
          cursor: pointer;
          opacity: 0;
          transition: opacity 0.2s;
        }
        input[type="range"]:hover::-webkit-slider-thumb {
          opacity: 1;
        }
        input[type="range"]::-moz-range-thumb {
          width: 12px;
          height: 12px;
          border-radius: 50%;
          background: #1d1d1f;
          cursor: pointer;
          border: none;
          opacity: 0;
          transition: opacity 0.2s;
        }
        input[type="range"]:hover::-moz-range-thumb {
          opacity: 1;
        }
      `}</style>
    </div>
  );
}
