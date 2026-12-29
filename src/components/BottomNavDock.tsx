import React from 'react';
import { motion } from 'motion/react';
import { Radio, Archive, Shuffle, Disc3 } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { ShowId } from '../types';
import { SPRING_TAP } from './MotionPrimitives';

export type ActiveTab = 'radio' | 'archive' | 'player';

interface BottomNavDockProps {
  activeTab: ActiveTab;
  activeShow?: ShowId;
  isXButtonTrack?: boolean;
  onSelectTab: (tab: ActiveTab) => void;
  onPlayShuffle: () => void;
  isPlaying: boolean;
  hasTrack: boolean;
  className?: string;
}

/**
 * Solid edge-to-edge native docked bottom tab bar (#0B0B0C with 1px #242426 top border).
 */
export const BottomNavDock: React.FC<BottomNavDockProps> = ({
  activeTab,
  activeShow = 'comedy-button',
  isXButtonTrack = false,
  onSelectTab,
  onPlayShuffle,
  isPlaying,
  hasTrack,
  className = '',
}) => {
  const isXButton = activeShow === 'x-button';
  const activeColor = isXButton ? 'text-[#EC4899]' : 'text-[#FACC15]';
  const playerActiveColor = isXButtonTrack ? 'text-[#EC4899]' : 'text-[#FACC15]';

  return (
    <nav
      aria-label="Bottom Navigation"
      data-no-swipe="true"
      className={`fixed bottom-0 inset-x-0 z-50 bg-[#0B0B0C] border-t border-[#242426] pb-[env(safe-area-inset-bottom)] select-none ${className}`}
    >
      <div className="max-w-4xl mx-auto h-16 px-2 flex items-center justify-around">
        {/* 1. Live Radio */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_TAP}
          onClick={() => {
            triggerHaptic(8);
            onSelectTab('radio');
          }}
          className={`flex-1 h-full min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer will-change-transform ${
            activeTab === 'radio'
              ? activeColor
              : 'text-neutral-500 hover:text-neutral-200'
          }`}
          aria-label="Live Radio"
          aria-current={activeTab === 'radio' ? 'page' : undefined}
        >
          <Radio className="w-5 h-5" />
          <span className="text-[11px] font-semibold tracking-tight leading-none">
            Radio
          </span>
        </motion.button>

        {/* 2. Archive */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_TAP}
          onClick={() => {
            triggerHaptic(8);
            onSelectTab('archive');
          }}
          className={`flex-1 h-full min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer will-change-transform ${
            activeTab === 'archive'
              ? activeColor
              : 'text-neutral-500 hover:text-neutral-200'
          }`}
          aria-label="Episode Archive"
          aria-current={activeTab === 'archive' ? 'page' : undefined}
        >
          <Archive className="w-5 h-5" />
          <span className="text-[11px] font-semibold tracking-tight leading-none">
            Archive
          </span>
        </motion.button>

        {/* 3. Shuffle */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_TAP}
          onClick={() => {
            triggerHaptic(10);
            onPlayShuffle();
          }}
          className="flex-1 h-full min-h-[48px] flex flex-col items-center justify-center gap-1 text-neutral-500 hover:text-neutral-200 transition-colors cursor-pointer will-change-transform"
          aria-label="Shuffle Episode"
        >
          <Shuffle className="w-5 h-5" />
          <span className="text-[11px] font-semibold tracking-tight leading-none">
            Shuffle
          </span>
        </motion.button>

        {/* 4. Now Playing */}
        {hasTrack && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={() => {
              triggerHaptic(8);
              onSelectTab('player');
            }}
            className={`flex-1 h-full min-h-[48px] flex flex-col items-center justify-center gap-1 relative transition-colors cursor-pointer will-change-transform ${
              activeTab === 'player'
                ? playerActiveColor
                : 'text-neutral-500 hover:text-neutral-200'
            }`}
            aria-label="Now Playing"
            aria-current={activeTab === 'player' ? 'page' : undefined}
          >
            <span className="relative">
              <Disc3
                className={`w-5 h-5 ${isPlaying ? 'animate-spin' : ''}`}
                style={{ animationDuration: '4s' }}
              />
              {isPlaying && (
                <span
                  className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-[#0B0B0C] ${
                    isXButtonTrack ? 'bg-[#EC4899]' : 'bg-[#FACC15]'
                  }`}
                />
              )}
            </span>
            <span className="text-[11px] font-semibold tracking-tight leading-none">
              Playing
            </span>
          </motion.button>
        )}
      </div>
    </nav>
  );
};
