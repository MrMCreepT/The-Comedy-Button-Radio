import React from 'react';
import { Play, Pause, Loader2 } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

export interface ComedyPlayButtonProps {
  isPlaying: boolean;
  isBuffering?: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'red' | 'white' | 'pink';
  disabled?: boolean;
  className?: string;
  title?: string;
  ariaLabel?: string;
}

/**
 * Dark Neo-Brutalist Tactile Play/Pause Button.
 * Solid circular button filled with Signal Red (#ef4444), Hot Pink (#ec4899), or Pure White.
 * Features instant active:scale-95 micro-interaction without sluggish CSS curves or skeuomorphic borders.
 */
export const ComedyPlayButton: React.FC<ComedyPlayButtonProps> = ({
  isPlaying,
  isBuffering = false,
  onClick,
  size = 'md',
  variant = 'red',
  disabled = false,
  className = '',
  title,
  ariaLabel,
}) => {
  const sizeConfig = {
    sm: { button: 'w-10 h-10', icon: 'w-4 h-4' },
    md: { button: 'w-14 h-14', icon: 'w-6 h-6' },
    lg: { button: 'w-18 h-18 sm:w-20 sm:h-20', icon: 'w-8 h-8' },
    xl: { button: 'w-24 h-24 sm:w-28 sm:h-28', icon: 'w-11 h-11' },
  }[size];

  const variantClasses =
    variant === 'white'
      ? 'bg-white text-black hover:bg-neutral-200 active:bg-neutral-300 shadow-[0_4px_16px_rgba(255,255,255,0.2)]'
      : variant === 'pink'
      ? 'bg-[#ec4899] text-white hover:bg-[#db2777] active:bg-[#be185d] shadow-[0_4px_20px_rgba(236,72,153,0.45)]'
      : 'bg-[#ef4444] text-white hover:bg-[#dc2626] active:bg-[#b91c1c] shadow-[0_4px_20px_rgba(239,68,68,0.4)]';

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    triggerHaptic(14);
    onClick(e);
  };

  const buttonTitle = title || (isPlaying ? (isBuffering ? 'Connecting...' : 'Pause') : 'Play');
  const buttonAriaLabel = ariaLabel || buttonTitle;

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      aria-label={buttonAriaLabel}
      aria-pressed={isPlaying}
      title={buttonTitle}
      className={`rounded-full flex items-center justify-center shrink-0 cursor-pointer select-none border-2 border-black/80 transition-transform duration-75 active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#facc15] ${
        sizeConfig.button
      } ${variantClasses} ${disabled ? 'opacity-50 cursor-not-allowed' : ''} ${className}`}
    >
      {isPlaying && isBuffering ? (
        <Loader2 className={`${sizeConfig.icon} animate-spin`} />
      ) : isPlaying ? (
        <Pause className={`${sizeConfig.icon} fill-current`} />
      ) : (
        <Play className={`${sizeConfig.icon} fill-current ml-0.5`} />
      )}
    </button>
  );
};
