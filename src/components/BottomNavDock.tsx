import React from 'react';
import { motion } from 'motion/react';
import { Radio, Archive, Shuffle, Disc3, Heart } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

export type ActiveTab = 'radio' | 'archive' | 'player';

interface BottomNavDockProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onPlayShuffle: () => void;
  isPlaying: boolean;
  hasTrack: boolean;
  className?: string;
}

/**
 * Floating Pill Bottom Navigation Dock
 * Directly matching the floating bottom dock from the reference design.
 * Features round tactile buttons with solid Arcade Yellow active state.
 */
export const BottomNavDock: React.FC<BottomNavDockProps> = ({
  activeTab,
  onSelectTab,
  onPlayShuffle,
  isPlaying,
  hasTrack,
  className = '',
}) => {
  return (
    <nav
      aria-label="Bottom Navigation"
      className={`fixed bottom-5 inset-x-0 mx-auto w-fit z-50 pointer-events-auto ${className}`}
    >
      <div className="flex items-center gap-2 p-1.5 rounded-full bg-[#141414]/95 backdrop-blur-xl border border-white/10 shadow-[0_12px_32px_rgba(0,0,0,0.8)]">
        {/* 1. Live Radio / Explore */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            onSelectTab('radio');
          }}
          className={`w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center transition-all duration-150 cursor-pointer ${
            activeTab === 'radio'
              ? 'bg-[#facc15] text-black shadow-md'
              : 'text-neutral-400 hover:text-white hover:bg-white/5'
          }`}
          title="24/7 Live Radio"
          aria-label="24/7 Live Radio"
        >
          <Radio className="w-5 h-5" />
        </button>

        {/* 2. Episode Archive Vault */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            onSelectTab('archive');
          }}
          className={`w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center transition-all duration-150 cursor-pointer ${
            activeTab === 'archive'
              ? 'bg-[#facc15] text-black shadow-md'
              : 'text-neutral-400 hover:text-white hover:bg-white/5'
          }`}
          title="Episode Archive Vault"
          aria-label="Episode Archive Vault"
        >
          <Archive className="w-5 h-5" />
        </button>

        {/* 3. True Random Shuffle */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(12);
            onPlayShuffle();
          }}
          className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/5 transition-all duration-150 cursor-pointer active:scale-95"
          title="Shuffle Any Episode"
          aria-label="Shuffle Any Episode"
        >
          <Shuffle className="w-5 h-5" />
        </button>

        {/* 4. Full Player View (Phone 3 in reference) */}
        {hasTrack && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onSelectTab('player');
            }}
            className={`w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center relative transition-all duration-150 cursor-pointer ${
              activeTab === 'player'
                ? 'bg-[#ef4444] text-white shadow-md'
                : 'text-neutral-400 hover:text-white hover:bg-white/5'
            }`}
            title="Now Playing Media Player"
            aria-label="Now Playing Media Player"
          >
            <Disc3 className={`w-5 h-5 ${isPlaying ? 'animate-spin' : ''}`} style={{ animationDuration: '3s' }} />
            {isPlaying && (
              <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#facc15] ring-2 ring-[#141414]" />
            )}
          </button>
        )}
      </div>
    </nav>
  );
};
