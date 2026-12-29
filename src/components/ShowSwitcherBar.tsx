import React from 'react';
import { motion } from 'motion/react';
import { ShowId } from '../types';
import { triggerHaptic } from '../utils/haptics';
import { SPRING_PILL, SPRING_TAP } from './MotionPrimitives';
import { Gamepad2, Radio } from 'lucide-react';

interface ShowSwitcherBarProps {
  activeShow: ShowId;
  onSelectShow: (show: ShowId) => void;
  xButtonCount?: number;
  comedyButtonCount?: number;
}

/**
 * Clean native segmented station switcher for Comedy Button & The X Button
 * with a shared-element spring pill glide (stiffness: 450, damping: 32).
 */
export const ShowSwitcherBar: React.FC<ShowSwitcherBarProps> = ({
  activeShow,
  onSelectShow,
  xButtonCount,
  comedyButtonCount,
}) => {
  const handleSelect = (show: ShowId) => {
    if (show === activeShow) return;
    triggerHaptic(10);
    onSelectShow(show);
  };

  return (
    <div className="w-full mb-4 select-none" data-no-swipe="true">
      <div
        role="tablist"
        aria-label="Podcast Station Switcher"
        className="relative grid grid-cols-2 p-1 rounded-xl bg-[#141416] border border-[#242426]"
      >
        <motion.button
          type="button"
          role="tab"
          aria-selected={activeShow === 'comedy-button'}
          whileTap={{ scale: 0.98 }}
          transition={SPRING_TAP}
          onClick={() => handleSelect('comedy-button')}
          className={`relative z-10 min-h-[40px] px-3 rounded-lg flex items-center justify-center gap-2 text-xs sm:text-sm font-bold tracking-tight whitespace-nowrap transition-colors cursor-pointer ${
            activeShow === 'comedy-button'
              ? 'text-black'
              : 'text-neutral-400 hover:text-white'
          }`}
        >
          {activeShow === 'comedy-button' && (
            <motion.span
              layoutId="station-switcher-pill"
              transition={SPRING_PILL}
              className="absolute inset-0 rounded-lg bg-[#FACC15] -z-10 will-change-transform"
            />
          )}
          <Radio className="w-4 h-4 shrink-0" />
          <span className="truncate">Comedy Button</span>
          {typeof comedyButtonCount === 'number' && comedyButtonCount > 0 && (
            <span
              className={`hidden sm:inline tabular-nums text-[11px] font-semibold ${
                activeShow === 'comedy-button' ? 'text-black/70' : 'text-neutral-500'
              }`}
            >
              {comedyButtonCount}
            </span>
          )}
        </motion.button>

        <motion.button
          type="button"
          role="tab"
          aria-selected={activeShow === 'x-button'}
          whileTap={{ scale: 0.98 }}
          transition={SPRING_TAP}
          onClick={() => handleSelect('x-button')}
          className={`relative z-10 min-h-[40px] px-3 rounded-lg flex items-center justify-center gap-2 text-xs sm:text-sm font-bold tracking-tight whitespace-nowrap transition-colors cursor-pointer ${
            activeShow === 'x-button'
              ? 'text-white'
              : 'text-neutral-400 hover:text-white'
          }`}
        >
          {activeShow === 'x-button' && (
            <motion.span
              layoutId="station-switcher-pill"
              transition={SPRING_PILL}
              className="absolute inset-0 rounded-lg bg-[#EC4899] -z-10 will-change-transform"
            />
          )}
          <Gamepad2 className="w-4 h-4 shrink-0" />
          <span className="truncate">The X Button</span>
          {typeof xButtonCount === 'number' && xButtonCount > 0 && (
            <span
              className={`hidden sm:inline tabular-nums text-[11px] font-semibold ${
                activeShow === 'x-button' ? 'text-white/85' : 'text-neutral-500'
              }`}
            >
              {xButtonCount}
            </span>
          )}
        </motion.button>
      </div>
    </div>
  );
};
