import React from 'react';
import { motion } from 'motion/react';
import { ShowId } from '../types';
import { triggerHaptic } from '../utils/haptics';
import { ChevronLeft, ChevronRight, Gamepad2, Radio } from 'lucide-react';

interface ShowSwitcherBarProps {
  activeShow: ShowId;
  onSelectShow: (show: ShowId) => void;
  xButtonCount?: number;
  comedyButtonCount?: number;
}

/**
 * Tactile 2-Station Switcher Bar with swipe affordance.
 * Locked strictly to brand palette: Arcade Yellow (#facc15), Signal Red (#ef4444),
 * Crisp White (#ffffff), Deep Black (#0a0a0a / #141414).
 */
export const ShowSwitcherBar: React.FC<ShowSwitcherBarProps> = ({
  activeShow,
  onSelectShow,
  xButtonCount,
  comedyButtonCount,
}) => {
  const handleSelect = (show: ShowId) => {
    if (show === activeShow) return;
    triggerHaptic(12);
    onSelectShow(show);
  };

  return (
    <div className="w-full mb-5 select-none" data-no-swipe="true">
      <div className="flex items-center justify-between gap-2">
        {/* Segmented Station Switcher */}
        <div
          role="tablist"
          aria-label="Podcast Station Switcher"
          className="relative flex-1 grid grid-cols-2 p-1 rounded-full bg-[#141414] border border-white/10 shadow-lg"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeShow === 'comedy-button'}
            onClick={() => handleSelect('comedy-button')}
            className={`relative z-10 min-h-[44px] px-3 sm:px-4 rounded-full flex items-center justify-center gap-2 text-xs sm:text-sm font-black uppercase tracking-tight whitespace-nowrap transition-colors cursor-pointer ${
              activeShow === 'comedy-button'
                ? 'text-black'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            {activeShow === 'comedy-button' && (
              <motion.span
                layoutId="station-switcher-pill"
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className="absolute inset-0 rounded-full bg-[#facc15] shadow-[0_4px_16px_rgba(250,204,21,0.3)] -z-10"
              />
            )}
            <Radio className="w-4 h-4 shrink-0" />
            <span className="truncate">Comedy Button</span>
            {typeof comedyButtonCount === 'number' && comedyButtonCount > 0 && (
              <span
                className={`hidden sm:inline font-mono tabular-nums text-[10px] ${
                  activeShow === 'comedy-button' ? 'text-black/70' : 'text-neutral-500'
                }`}
              >
                {comedyButtonCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeShow === 'x-button'}
            onClick={() => handleSelect('x-button')}
            className={`relative z-10 min-h-[44px] px-3 sm:px-4 rounded-full flex items-center justify-center gap-2 text-xs sm:text-sm font-black uppercase tracking-tight whitespace-nowrap transition-colors cursor-pointer ${
              activeShow === 'x-button'
                ? 'text-white'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            {activeShow === 'x-button' && (
              <motion.span
                layoutId="station-switcher-pill"
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className="absolute inset-0 rounded-full bg-[#ec4899] shadow-[0_4px_16px_rgba(236,72,153,0.38)] -z-10"
              />
            )}
            <Gamepad2 className="w-4 h-4 shrink-0" />
            <span className="truncate">The X Button</span>
            {typeof xButtonCount === 'number' && xButtonCount > 0 && (
              <span
                className={`hidden sm:inline font-mono tabular-nums text-[10px] ${
                  activeShow === 'x-button' ? 'text-white/85' : 'text-neutral-500'
                }`}
              >
                {xButtonCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Subtle Swipe Hint & Pagination Dots */}
      <div className="flex items-center justify-between mt-2 px-2 text-[11px] font-mono text-neutral-500">
        <button
          type="button"
          onClick={() => handleSelect(activeShow === 'comedy-button' ? 'x-button' : 'comedy-button')}
          className="inline-flex items-center gap-1 hover:text-neutral-300 transition-colors cursor-pointer"
          aria-label="Switch podcast station"
        >
          {activeShow === 'comedy-button' ? (
            <>
              <span>Swipe left for The X Button</span>
              <ChevronRight className="w-3.5 h-3.5 text-[#ec4899]" />
            </>
          ) : (
            <>
              <ChevronLeft className="w-3.5 h-3.5 text-[#facc15]" />
              <span>Swipe right for Comedy Button</span>
            </>
          )}
        </button>

        <div className="flex items-center gap-1.5" aria-hidden="true">
          <span
            className={`h-1.5 rounded-full transition-all duration-200 ${
              activeShow === 'comedy-button' ? 'w-5 bg-[#facc15]' : 'w-1.5 bg-white/20'
            }`}
          />
          <span
            className={`h-1.5 rounded-full transition-all duration-200 ${
              activeShow === 'x-button' ? 'w-5 bg-[#ec4899]' : 'w-1.5 bg-white/20'
            }`}
          />
        </div>
      </div>
    </div>
  );
};
