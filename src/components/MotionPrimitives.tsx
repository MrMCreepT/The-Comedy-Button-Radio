import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Loader2, Shuffle, RotateCcw } from 'lucide-react';

/**
 * Shared native motion curves & spring physics (GPU transform + opacity only).
 * Panels/transitions: stiffness 380-450, damping 32-38 (crisp, zero float).
 * Playful accents (Save Bit, Shuffle): damping 24-28.
 */
export const EASE_SNAPPY: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const SPRING_PILL = {
  type: 'spring' as const,
  stiffness: 450,
  damping: 34,
};

export const SPRING_TAP = {
  type: 'spring' as const,
  stiffness: 480,
  damping: 34,
  mass: 0.7,
};

export const SPRING_SHEET = {
  type: 'spring' as const,
  stiffness: 410,
  damping: 36,
  mass: 0.9,
};

export const SPRING_PLAYFUL = {
  type: 'spring' as const,
  stiffness: 440,
  damping: 26,
  mass: 0.8,
};

export const SLIDE_TRANSITION = {
  duration: 0.2,
  ease: EASE_SNAPPY,
};

interface LiveEqualizerProps {
  isPlaying: boolean;
  colorClass?: string;
  size?: 'xs' | 'sm';
  className?: string;
}

/**
 * Smooth 3-bar GPU-accelerated (scaleY only) live audio equaliser.
 * Animates organically while audio is actively playing, and smoothly
 * collapses to a flat resting state when paused.
 */
export const LiveEqualizer: React.FC<LiveEqualizerProps> = ({
  isPlaying,
  colorClass = 'bg-black',
  size = 'sm',
  className = '',
}) => {
  const prefersReducedMotion = useReducedMotion();

  const dimensions =
    size === 'xs'
      ? { wrap: 'h-3 gap-[2px]', bar: 'w-[2px] h-3' }
      : { wrap: 'h-3.5 gap-[2.5px]', bar: 'w-[2.5px] h-3.5' };

  const bars = [
    { keyframes: [0.3, 1, 0.45, 0.85, 0.3], duration: 0.78, resting: 0.22 },
    { keyframes: [0.65, 0.28, 1, 0.42, 0.65], duration: 0.64, resting: 0.22 },
    { keyframes: [0.35, 0.88, 0.3, 0.96, 0.35], duration: 0.72, resting: 0.22 },
  ];

  return (
    <span
      className={`inline-flex items-end ${dimensions.wrap} ${className}`}
      aria-hidden="true"
    >
      {bars.map((bar, i) => {
        const reducedActiveScale = i === 1 ? 0.9 : 0.6;
        return (
          <motion.span
            key={i}
            className={`${dimensions.bar} rounded-full origin-bottom will-change-transform ${colorClass}`}
            initial={false}
            animate={
              isPlaying
                ? prefersReducedMotion
                  ? { scaleY: reducedActiveScale }
                  : { scaleY: bar.keyframes }
                : { scaleY: bar.resting }
            }
            transition={
              isPlaying && !prefersReducedMotion
                ? {
                    duration: bar.duration,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }
                : {
                    duration: 0.18,
                    ease: EASE_SNAPPY,
                  }
            }
          />
        );
      })}
    </span>
  );
};

interface AnimatedPlayPauseIconProps {
  isPlaying: boolean;
  isBuffering?: boolean;
  iconClassName?: string;
}

/**
 * True smooth SVG morph between Play triangle (split into left/right halves)
 * and Pause twin bars, with buffering spinner fallback.
 * Uses GPU-friendly interpolated paths with matched vertex counts (4 vertices each).
 */
const PLAY_LEFT_HALF = 'M 6 4.5 L 13 8.25 L 13 15.75 L 6 19.5 Z';
const PLAY_RIGHT_HALF = 'M 13 8.25 L 20 12 L 20 12 L 13 15.75 Z';
const PAUSE_LEFT_BAR = 'M 5.5 4.5 L 10 4.5 L 10 19.5 L 5.5 19.5 Z';
const PAUSE_RIGHT_BAR = 'M 14 4.5 L 18.5 4.5 L 18.5 19.5 L 14 19.5 Z';

export const AnimatedPlayPauseIcon: React.FC<AnimatedPlayPauseIconProps> = ({
  isPlaying,
  isBuffering = false,
  iconClassName = 'w-5 h-5',
}) => {
  const prefersReducedMotion = useReducedMotion();

  if (isBuffering) {
    return (
      <span className="inline-flex items-center justify-center">
        <Loader2 className={`${iconClassName} animate-spin`} />
      </span>
    );
  }

  return (
    <motion.svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={`${iconClassName} will-change-transform`}
      initial={false}
      animate={{ rotate: isPlaying ? 0 : 0, scale: 1 }}
      aria-hidden="true"
    >
      <motion.path
        initial={false}
        animate={{ d: isPlaying ? PAUSE_LEFT_BAR : PLAY_LEFT_HALF }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : { type: 'spring', stiffness: 450, damping: 34 }
        }
      />
      <motion.path
        initial={false}
        animate={{ d: isPlaying ? PAUSE_RIGHT_BAR : PLAY_RIGHT_HALF }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : { type: 'spring', stiffness: 450, damping: 34 }
        }
      />
    </motion.svg>
  );
};

export interface UndoToastData {
  id: string;
  message: string;
  onUndo?: () => void;
}

interface UndoToastProps {
  toast: UndoToastData | null;
  hasMiniPlayer: boolean;
  onDismiss: () => void;
}

/**
 * Compact thumb-zone undo toast sliding up directly above the mini-player (or bottom nav).
 */
export const UndoToast: React.FC<UndoToastProps> = ({
  toast,
  hasMiniPlayer,
  onDismiss,
}) => {
  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.id}
          initial={{ opacity: 0, y: 18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.96 }}
          transition={SPRING_PLAYFUL}
          role="status"
          aria-live="polite"
          className={`fixed inset-x-0 z-[55] flex justify-center px-4 pointer-events-none will-change-transform ${
            hasMiniPlayer
              ? 'bottom-[calc(134px+env(safe-area-inset-bottom))]'
              : 'bottom-[calc(76px+env(safe-area-inset-bottom))]'
          }`}
        >
          <div className="pointer-events-auto flex items-center justify-between gap-3 w-full max-w-md px-4 py-2.5 rounded-xl bg-[#161616] border border-[#2A2A2E] text-white shadow-2xl">
            <span className="text-xs font-semibold tracking-tight truncate">
              {toast.message}
            </span>
            {toast.onUndo && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TAP}
                onClick={() => {
                  toast.onUndo?.();
                  onDismiss();
                }}
                className="min-h-[36px] px-3 rounded-lg bg-[#FFD400] text-black text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Undo</span>
              </motion.button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface ShuffleRollOverlayProps {
  isRolling: boolean;
  displayLabel: string;
  targetTitle?: string;
}

/**
 * Brisk slot-machine episode-number roll pill (e.g. #412 -> #089 -> #229)
 * rendered cleanly in the lower thumb zone before Shuffle starts playback.
 */
export const ShuffleRollOverlay: React.FC<ShuffleRollOverlayProps> = ({
  isRolling,
  displayLabel,
  targetTitle,
}) => {
  const [pulseKey, setPulseKey] = useState(0);

  useEffect(() => {
    if (isRolling) {
      setPulseKey((k) => k + 1);
    }
  }, [displayLabel, isRolling]);

  return (
    <AnimatePresence>
      {isRolling && (
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.94 }}
          transition={SPRING_PLAYFUL}
          className="fixed inset-x-0 bottom-[calc(138px+env(safe-area-inset-bottom))] z-[70] flex justify-center px-4 pointer-events-none will-change-transform"
        >
          <div className="px-5 py-3 rounded-2xl bg-[#0E0E0E] border border-[#FFD400]/60 flex items-center gap-3.5 shadow-2xl max-w-sm w-full">
            <span className="w-9 h-9 rounded-xl bg-[#FFD400] text-black flex items-center justify-center shrink-0">
              <Shuffle className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                Shuffling Archive
              </p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <motion.span
                  key={pulseKey}
                  initial={{ y: 6, opacity: 0.4 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.06, ease: EASE_SNAPPY }}
                  className="text-base font-extrabold text-[#FFD400] font-mono-numbers shrink-0"
                >
                  {displayLabel}
                </motion.span>
                {targetTitle && (
                  <span className="text-xs font-semibold text-white truncate">
                    {targetTitle}
                  </span>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
