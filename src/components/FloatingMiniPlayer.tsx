import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAudio } from '../context/AudioContext';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import { formatSeconds } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { Play, Pause, Loader2, RotateCw, ListMusic } from 'lucide-react';

interface FloatingMiniPlayerProps {
  visible: boolean;
  onExpandPlayer: () => void;
  onOpenQueue: () => void;
}

/**
 * Persistent compact Floating Mini-Player sitting cleanly above BottomNavDock
 * whenever an episode is loaded and the user is browsing Radio or Archive.
 */
export const FloatingMiniPlayer: React.FC<FloatingMiniPlayerProps> = ({
  visible,
  onExpandPlayer,
  onOpenQueue,
}) => {
  const {
    currentEpisode,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    playMode,
    queue,
    togglePlay,
    skip,
  } = useAudio();

  const shouldShow = visible && Boolean(currentEpisode);
  const isXButton = Boolean(
    currentEpisode && (currentEpisode.showId === 'x-button' || currentEpisode.id.startsWith('xb-'))
  );
  const progressPct =
    duration > 0 && isFinite(duration)
      ? Math.max(0, Math.min(100, (currentTime / duration) * 100))
      : 0;

  return (
    <AnimatePresence>
      {shouldShow && currentEpisode && (
        <motion.div
          data-no-swipe="true"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="fixed bottom-[82px] sm:bottom-[92px] left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-lg"
        >
          <div className="relative overflow-hidden rounded-2xl bg-[#141414]/95 backdrop-blur-xl border border-white/15 shadow-[0_12px_36px_rgba(0,0,0,0.85)]">
            {/* Hairline live progress track along top edge */}
            <div className="h-[2.5px] w-full bg-white/10">
              <div
                className={`h-full transition-[width] duration-300 ${
                  isXButton ? 'bg-[#ec4899]' : 'bg-[#facc15]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex items-center gap-2.5 px-2.5 py-2">
              {/* Tap track info area to expand Full Player */}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onExpandPlayer();
                }}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                aria-label={`Open player for ${currentEpisode.title}`}
              >
                <div className="w-10 h-10 rounded-xl overflow-hidden border border-white/10 shrink-0 bg-neutral-900">
                  <img
                    src={getArtworkUrl(currentEpisode.imageUrl)}
                    alt={currentEpisode.title}
                    onError={handleImageError}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-black text-white uppercase tracking-tight truncate group-hover:text-neutral-200">
                    {currentEpisode.title}
                  </p>
                  <p className="text-[11px] font-mono text-neutral-400 truncate mt-0.5">
                    <span className={isXButton ? 'text-[#f472b6]' : 'text-[#facc15]'}>
                      {playMode === 'radio' ? 'LIVE' : isXButton ? 'X Button' : 'Comedy Button'}
                    </span>
                    {' · '}
                    <span>{formatSeconds(currentTime)}</span>
                    {duration > 0 ? ` / ${formatSeconds(duration)}` : ''}
                  </p>
                </div>
              </button>

              {/* Compact 44px thumb controls */}
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    skip(30);
                  }}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-neutral-300 hover:text-white hover:bg-white/10 flex items-center justify-center relative transition-colors cursor-pointer active:scale-95"
                  title="Forward 30s"
                  aria-label="Forward 30 seconds"
                >
                  <RotateCw className="w-4 h-4" />
                  <span className="absolute inset-0 flex items-center justify-center text-[8px] font-mono font-bold mt-0.5 pointer-events-none">
                    30
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onOpenQueue();
                  }}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-neutral-300 hover:text-white hover:bg-white/10 flex items-center justify-center relative transition-colors cursor-pointer active:scale-95"
                  title="Up Next Queue & Saved Moments"
                  aria-label="Open Up Next Queue"
                >
                  <ListMusic className="w-4 h-4" />
                  {queue.length > 0 && (
                    <span
                      className={`absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono font-black flex items-center justify-center ${
                        isXButton ? 'bg-[#ec4899] text-white' : 'bg-[#facc15] text-black'
                      }`}
                    >
                      {queue.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(12);
                    togglePlay();
                  }}
                  className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-transform active:scale-95 cursor-pointer shadow-md ${
                    isXButton
                      ? 'bg-[#ec4899] hover:bg-[#db2777] text-white'
                      : 'bg-[#ef4444] hover:bg-[#dc2626] text-white'
                  }`}
                  title={isPlaying ? 'Pause' : 'Play'}
                  aria-label={isPlaying ? 'Pause playback' : 'Resume playback'}
                >
                  {isBuffering ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
