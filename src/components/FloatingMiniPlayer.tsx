import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAudio } from '../context/AudioContext';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import { formatSeconds, stripShowPrefix } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import {
  AnimatedPlayPauseIcon,
  EASE_SNAPPY,
  LiveEqualizer,
  SPRING_TAP,
} from './MotionPrimitives';
import { RotateCw, ListMusic } from 'lucide-react';

interface FloatingMiniPlayerProps {
  visible: boolean;
  onExpandPlayer: () => void;
  onOpenQueue: () => void;
}

/**
 * Edge-to-edge docked mini-player bar sitting flush directly above the bottom tab bar
 * with GPU-only progress scaling, live 3-bar equaliser, and tactile spring press physics.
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
  const progressRatio =
    duration > 0 && isFinite(duration)
      ? Math.max(0, Math.min(1, currentTime / duration))
      : 0;

  return (
    <AnimatePresence>
      {shouldShow && currentEpisode && (
        <motion.div
          data-no-swipe="true"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 14 }}
          transition={{ duration: 0.2, ease: EASE_SNAPPY }}
          className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-40 bg-[#141416] border-t border-[#242426] select-none will-change-transform"
        >
          {/* Hairline GPU-accelerated progress bar (transform scaleX only, never width) */}
          <div className="h-[2px] w-full bg-[#242426] overflow-hidden">
            <div
              className={`h-full w-full origin-left transition-transform duration-200 will-change-transform ${
                isXButton ? 'bg-[#EC4899]' : 'bg-[#FACC15]'
              }`}
              style={{ transform: `scaleX(${progressRatio})` }}
            />
          </div>

          <div className="max-w-4xl mx-auto px-3 sm:px-6 h-[60px] flex items-center gap-2.5">
            {/* Tap track info to raise Full Player bottom sheet */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.985 }}
              transition={SPRING_TAP}
              onClick={() => {
                triggerHaptic(8);
                onExpandPlayer();
              }}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group rounded-lg py-1"
              aria-label={`Open player for ${currentEpisode.title}`}
            >
              <div className="w-10 h-10 rounded-lg overflow-hidden border border-[#242426] shrink-0 bg-[#0B0B0C]">
                <img
                  src={getArtworkUrl(currentEpisode.imageUrl)}
                  alt={currentEpisode.title}
                  onError={handleImageError}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-bold text-white tracking-tight truncate group-hover:text-neutral-200">
                  {stripShowPrefix(currentEpisode.title)}
                </p>
                <div className="flex items-center gap-1.5 text-[11px] text-neutral-400 truncate mt-0.5 tabular-nums">
                  <LiveEqualizer
                    isPlaying={isPlaying && !isBuffering}
                    colorClass={isXButton ? 'bg-[#EC4899]' : 'bg-[#FACC15]'}
                    size="xs"
                    className="shrink-0"
                  />
                  <span className={isXButton ? 'text-[#EC4899] font-semibold' : 'text-[#FACC15] font-semibold'}>
                    {playMode === 'radio' ? 'Live' : isXButton ? 'The X Button' : 'Comedy Button'}
                  </span>
                  <span>·</span>
                  <span className="truncate">
                    {formatSeconds(currentTime)}
                    {duration > 0 ? ` / ${formatSeconds(duration)}` : ''}
                  </span>
                </div>
              </div>
            </motion.button>

            {/* Right controls: +30s, Queue, unified Yellow (or X Button Pink) Play/Pause */}
            <div className="flex items-center gap-1 shrink-0">
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TAP}
                onClick={() => {
                  triggerHaptic(8);
                  skip(30);
                }}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-neutral-300 hover:text-white hover:bg-white/5 flex items-center justify-center relative transition-colors cursor-pointer will-change-transform"
                title="Forward 30s"
                aria-label="Forward 30 seconds"
              >
                <RotateCw className="w-4 h-4" />
                <span className="absolute inset-0 flex items-center justify-center text-[8px] font-bold tabular-nums mt-0.5 pointer-events-none">
                  30
                </span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TAP}
                onClick={() => {
                  triggerHaptic(8);
                  onOpenQueue();
                }}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-neutral-300 hover:text-white hover:bg-white/5 flex items-center justify-center relative transition-colors cursor-pointer will-change-transform"
                title="Up Next Queue & Saved Moments"
                aria-label="Open Up Next Queue"
              >
                <ListMusic className="w-4 h-4" />
                {queue.length > 0 && (
                  <span
                    className={`absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold tabular-nums flex items-center justify-center ${
                      isXButton ? 'bg-[#EC4899] text-white' : 'bg-[#FACC15] text-black'
                    }`}
                  >
                    {queue.length}
                  </span>
                )}
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TAP}
                onClick={() => {
                  triggerHaptic(10);
                  togglePlay();
                }}
                className={`w-10 h-10 min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center transition-colors cursor-pointer will-change-transform ${
                  isXButton
                    ? 'bg-[#EC4899] hover:bg-[#DB2777] text-white'
                    : 'bg-[#FACC15] hover:bg-[#EAB308] text-black'
                }`}
                title={isPlaying ? 'Pause' : 'Play'}
                aria-label={isPlaying ? 'Pause playback' : 'Resume playback'}
              >
                <AnimatedPlayPauseIcon
                  isPlaying={isPlaying}
                  isBuffering={isBuffering}
                  iconClassName="w-4 h-4"
                />
              </motion.button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
