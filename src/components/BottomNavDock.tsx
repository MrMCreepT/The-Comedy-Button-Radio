import React from 'react';
import { motion, MotionValue, useTransform } from 'motion/react';
import { Radio, Archive, Bookmark } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { SPRING_PILL, SPRING_TAP } from './MotionPrimitives';

export type ActiveTab = 'radio' | 'archive' | 'saved';

interface BottomNavDockProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  savedCount?: number;
  playerProgress: MotionValue<number>;
  isPlayerOpen: boolean;
  className?: string;
}

/**
 * Thumb-first 3-tab solid OLED bottom bar (`Radio`, `Archive`, `Saved`).
 * Smoothly fades out inside the first 25% of the Mini-Player -> Now Playing drag morph.
 */
export const BottomNavDock: React.FC<BottomNavDockProps> = ({
  activeTab,
  onSelectTab,
  savedCount = 0,
  playerProgress,
  isPlayerOpen,
  className = '',
}) => {
  // Fade out completely inside the first 25% of Now Playing sheet travel
  const navOpacity = useTransform(playerProgress, [0, 0.25], [1, 0]);
  const navY = useTransform(playerProgress, [0, 0.25], [0, 18]);

  const tabs: Array<{
    id: ActiveTab;
    label: string;
    ariaLabel: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'radio', label: 'Radio', ariaLabel: 'Live Radio', icon: Radio },
    { id: 'archive', label: 'Archive', ariaLabel: 'Episode Archive', icon: Archive },
    {
      id: 'saved',
      label: 'Saved',
      ariaLabel: 'Saved Episodes and Bits',
      icon: Bookmark,
      badge: savedCount > 0 ? savedCount : undefined,
    },
  ];

  return (
    <motion.nav
      aria-label="Bottom Navigation"
      style={{ opacity: navOpacity, y: navY }}
      className={`fixed bottom-0 inset-x-0 z-50 bg-[#0A0A0A] border-t border-[#1F1F22] pb-[env(safe-area-inset-bottom)] select-none will-change-transform ${
        isPlayerOpen ? 'pointer-events-none' : ''
      } ${className}`}
    >
      <div className="max-w-4xl mx-auto h-16 px-2 grid grid-cols-3 items-center">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <motion.button
              key={tab.id}
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              onClick={() => {
                triggerHaptic(8);
                onSelectTab(tab.id);
              }}
              className={`relative h-full min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer will-change-transform ${
                isActive ? 'text-[#FFD400]' : 'text-neutral-500 hover:text-neutral-200'
              }`}
              aria-label={tab.ariaLabel}
              aria-current={isActive ? 'page' : undefined}
            >
              {isActive && (
                <motion.span
                  layoutId="bottom-nav-active-bar"
                  transition={SPRING_PILL}
                  className="absolute top-0 w-9 h-[2px] rounded-full bg-[#FFD400]"
                />
              )}
              <span className="relative">
                <Icon className="w-5 h-5" />
                {tab.badge !== undefined && (
                  <span className="absolute -top-1.5 -right-3 min-w-[16px] h-4 px-1 rounded-full bg-[#161616] border border-[#2A2A2E] text-[9px] font-bold text-neutral-200 tabular-nums flex items-center justify-center">
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </span>
              <span className="text-[11px] font-semibold tracking-tight leading-none">
                {tab.label}
              </span>
            </motion.button>
          );
        })}
      </div>
    </motion.nav>
  );
};
