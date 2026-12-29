import React from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Play, Pause, Loader2 } from 'lucide-react';

/**
 * Shared native motion curves & spring physics (GPU transform + opacity only).
 */
export const EASE_SNAPPY: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const SPRING_PILL = {
  type: 'spring' as const,
  stiffness: 450,
  damping: 32,
};

export const SPRING_TAP = {
  type: 'spring' as const,
  stiffness: 520,
  damping: 30,
  mass: 0.7,
};

export const SPRING_SHEET = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 36,
  mass: 0.9,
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
      : { wrap: 'h-3.5 gap-[2px]', bar: 'w-[2.5px] h-3.5' };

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
                    duration: 0.2,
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
 * Crossfade + subtle scale swap between Play, Pause, and Buffering spinner
 * so state changes feel tactile rather than abruptly blinking.
 */
export const AnimatedPlayPauseIcon: React.FC<AnimatedPlayPauseIconProps> = ({
  isPlaying,
  isBuffering = false,
  iconClassName = 'w-5 h-5',
}) => {
  const iconState = isBuffering ? 'buffering' : isPlaying ? 'pause' : 'play';

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={iconState}
        initial={{ opacity: 0, scale: 0.72 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.72 }}
        transition={{ duration: 0.14, ease: EASE_SNAPPY }}
        className="inline-flex items-center justify-center will-change-transform"
      >
        {iconState === 'buffering' ? (
          <Loader2 className={`${iconClassName} animate-spin`} />
        ) : iconState === 'pause' ? (
          <Pause className={`${iconClassName} fill-current`} />
        ) : (
          <Play className={`${iconClassName} fill-current ml-0.5`} />
        )}
      </motion.span>
    </AnimatePresence>
  );
};
