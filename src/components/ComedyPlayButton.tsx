import React from 'react';
import { motion } from 'motion/react';
import { triggerHaptic } from '../utils/haptics';
import { AnimatedPlayPauseIcon, SPRING_TAP } from './MotionPrimitives';

export interface ComedyPlayButtonProps {
  isPlaying: boolean;
  isBuffering?: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'yellow' | 'red' | 'white' | 'pink';
  disabled?: boolean;
  className?: string;
  title?: string;
  ariaLabel?: string;
}

/**
 * Clean native circular Play/Pause button with tactile spring press physics
 * and smooth Play/Pause icon crossfade.
 */
export const ComedyPlayButton: React.FC<ComedyPlayButtonProps> = ({
  isPlaying,
  isBuffering = false,
  onClick,
  size = 'md',
  variant = 'yellow',
  disabled = false,
  className = '',
  title,
  ariaLabel,
}) => {
  const sizeConfig = {
    sm: { button: 'w-10 h-10', icon: 'w-4 h-4' },
    md: { button: 'w-14 h-14', icon: 'w-6 h-6' },
    lg: { button: 'w-16 h-16 sm:w-18 sm:h-18', icon: 'w-7 h-7' },
    xl: { button: 'w-20 h-20 sm:w-24 sm:h-24', icon: 'w-9 h-9' },
  }[size];

  const variantClasses =
    variant === 'white'
      ? 'bg-white text-black hover:bg-neutral-200 active:bg-neutral-300'
      : variant === 'pink'
      ? 'bg-[#EC4899] text-white hover:bg-[#DB2777] active:bg-[#BE185D]'
      : 'bg-[#FACC15] text-black hover:bg-[#EAB308] active:bg-[#CA8A04]';

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    triggerHaptic(12);
    onClick(e);
  };

  const buttonTitle = title || (isPlaying ? (isBuffering ? 'Connecting...' : 'Pause') : 'Play');
  const buttonAriaLabel = ariaLabel || buttonTitle;

  return (
    <motion.button
      type="button"
      whileTap={disabled ? undefined : { scale: 0.94 }}
      transition={SPRING_TAP}
      onClick={handleClick}
      disabled={disabled}
      aria-label={buttonAriaLabel}
      aria-pressed={isPlaying}
      title={buttonTitle}
      className={`rounded-full flex items-center justify-center shrink-0 cursor-pointer select-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] will-change-transform ${
        sizeConfig.button
      } ${variantClasses} ${disabled ? 'opacity-50 cursor-not-allowed' : ''} ${className}`}
    >
      <AnimatedPlayPauseIcon
        isPlaying={isPlaying}
        isBuffering={isPlaying && isBuffering}
        iconClassName={sizeConfig.icon}
      />
    </motion.button>
  );
};
