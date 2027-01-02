import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, PanInfo, useDragControls } from 'motion/react';
import { SHOW_NOTES_TOPICS } from '../utils/showNotesFilter';
import { triggerHaptic } from '../utils/haptics';
import { SPRING_SHEET, SPRING_TAP } from './MotionPrimitives';
import { X, RotateCcw, Check } from 'lucide-react';

export type ArchiveFilterType = 'all' | 'unplayed' | 'favorites' | 'downloaded' | 'specials';
export type ArchiveSortBy = 'newest' | 'oldest' | 'longest' | 'shortest';
export type ArchiveEra = 'all' | 'anthony' | 'kristin' | 'finale';

type SheetDetent = 'peek' | 'half' | 'full';

interface ArchiveFilterSheetProps {
  isOpen: boolean;
  onClose: () => void;
  selectedEra: ArchiveEra;
  onChangeEra: (era: ArchiveEra) => void;
  sortBy: ArchiveSortBy;
  onChangeSort: (sort: ArchiveSortBy) => void;
  filterType: ArchiveFilterType;
  onChangeFilterType: (filter: ArchiveFilterType) => void;
  selectedTopic: string;
  onChangeTopic: (topic: string) => void;
  activeFilterCount: number;
  resultCount: number;
  onResetAll: () => void;
}

const DETENT_HEIGHTS: Record<SheetDetent, string> = {
  peek: '44dvh',
  half: '68dvh',
  full: '90dvh',
};

/**
 * Multi-detent draggable bottom sheet (peek / half / full) with velocity throw-to-dismiss
 * and crisp matte dark OLED surfaces (zero backdrop-blur glassmorphism).
 */
export const ArchiveFilterSheet: React.FC<ArchiveFilterSheetProps> = ({
  isOpen,
  onClose,
  selectedEra,
  onChangeEra,
  sortBy,
  onChangeSort,
  filterType,
  onChangeFilterType,
  selectedTopic,
  onChangeTopic,
  activeFilterCount,
  resultCount,
  onResetAll,
}) => {
  const [detent, setDetent] = useState<SheetDetent>('half');
  const dragControls = useDragControls();
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isOpen) {
      setDetent('half');
      window.setTimeout(() => closeBtnRef.current?.focus(), 60);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const vy = info.velocity.y;
    const dy = info.offset.y;

    // Velocity throw downward or heavy downward drag
    if (vy > 520) {
      if (detent === 'full') {
        triggerHaptic(8);
        setDetent('half');
      } else {
        triggerHaptic(10);
        onClose();
      }
      return;
    }

    // Velocity throw upward
    if (vy < -520) {
      triggerHaptic(8);
      setDetent(detent === 'peek' ? 'half' : 'full');
      return;
    }

    // Offset thresholds
    if (dy > 110) {
      if (detent === 'full') {
        triggerHaptic(8);
        setDetent('half');
      } else if (detent === 'half' && dy < 200) {
        triggerHaptic(6);
        setDetent('peek');
      } else {
        triggerHaptic(10);
        onClose();
      }
    } else if (dy < -80) {
      triggerHaptic(8);
      setDetent(detent === 'peek' ? 'half' : 'full');
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[75] flex flex-col justify-end select-none"
          role="dialog"
          aria-modal="true"
          aria-label="Filter and Sort Archive"
        >
          {/* Matte Dark Scrim (strictly no backdrop-blur) */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/84"
          />

          {/* Multi-Detent Draggable Sheet */}
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0, height: DETENT_HEIGHTS[detent] }}
            exit={{ y: '100%' }}
            transition={SPRING_SHEET}
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.12, bottom: 0.5 }}
            onDragEnd={handleDragEnd}
            className="relative z-10 w-full max-w-2xl mx-auto rounded-t-3xl bg-[#0E0E0E] border-t border-x border-[#1F1F22] flex flex-col overflow-hidden will-change-transform"
          >
            {/* Drag Handle & Header */}
            <div
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                dragControls.start(e);
              }}
              className="px-4 pt-2.5 pb-3 border-b border-[#1F1F22] touch-none cursor-grab active:cursor-grabbing shrink-0"
            >
              <div className="flex justify-center pb-2.5" aria-hidden="true">
                <div className="w-10 h-1 rounded-full bg-white/25" />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold tracking-tight text-white">
                    Filter & Sort
                  </h2>
                  <p className="text-[11px] font-medium text-neutral-400 tabular-nums mt-0.5">
                    {resultCount} matching episode{resultCount === 1 ? '' : 's'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {activeFilterCount > 0 && (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      transition={SPRING_TAP}
                      onClick={() => {
                        triggerHaptic(8);
                        onResetAll();
                      }}
                      className="min-h-[44px] px-3 rounded-xl bg-[#161616] border border-[#242428] text-xs font-bold text-[#FFD400] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset</span>
                    </motion.button>
                  )}

                  <motion.button
                    ref={closeBtnRef}
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={SPRING_TAP}
                    onClick={onClose}
                    className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-[#161616] border border-[#242428] text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
                    aria-label="Close Filter Sheet"
                  >
                    <X className="w-4 h-4" />
                  </motion.button>
                </div>
              </div>
            </div>

            {/* Scrollable Filter Sections */}
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-5">
              {/* 1. Sort Order */}
              <section className="space-y-2">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Sort Order
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'newest', label: 'Newest First' },
                      { id: 'oldest', label: 'Oldest First' },
                      { id: 'longest', label: 'Longest First' },
                      { id: 'shortest', label: 'Shortest First' },
                    ] as const
                  ).map((opt) => {
                    const active = sortBy === opt.id;
                    return (
                      <motion.button
                        key={opt.id}
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        transition={SPRING_TAP}
                        onClick={() => {
                          triggerHaptic(6);
                          onChangeSort(opt.id);
                        }}
                        className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold flex items-center justify-between transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FFD400] border-[#FFD400] text-black'
                            : 'bg-[#161616] border-[#242428] text-neutral-200 hover:text-white'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="w-3.5 h-3.5 stroke-[2.8]" />}
                      </motion.button>
                    );
                  })}
                </div>
              </section>

              {/* 2. Era */}
              <section className="space-y-2">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Era
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'all', label: 'All Eras' },
                      { id: 'anthony', label: 'Anthony (1–177)' },
                      { id: 'kristin', label: 'Kristin (178–499)' },
                      { id: 'finale', label: 'Final Era (500+)' },
                    ] as const
                  ).map((era) => {
                    const active = selectedEra === era.id;
                    return (
                      <motion.button
                        key={era.id}
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        transition={SPRING_TAP}
                        onClick={() => {
                          triggerHaptic(6);
                          onChangeEra(era.id);
                        }}
                        className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold flex items-center justify-between transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FFD400] border-[#FFD400] text-black'
                            : 'bg-[#161616] border-[#242428] text-neutral-200 hover:text-white'
                        }`}
                      >
                        <span className="truncate">{era.label}</span>
                        {active && <Check className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />}
                      </motion.button>
                    );
                  })}
                </div>
              </section>

              {/* 3. Status */}
              <section className="space-y-2">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Playback Status
                </h3>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'all', label: 'All Episodes' },
                      { id: 'unplayed', label: 'Unplayed' },
                      { id: 'favorites', label: 'Favourites' },
                      { id: 'downloaded', label: 'Downloaded' },
                      { id: 'specials', label: 'Specials & Bonus' },
                    ] as const
                  ).map((st) => {
                    const active = filterType === st.id;
                    return (
                      <motion.button
                        key={st.id}
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        transition={SPRING_TAP}
                        onClick={() => {
                          triggerHaptic(6);
                          onChangeFilterType(st.id);
                        }}
                        className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FFD400] border-[#FFD400] text-black'
                            : 'bg-[#161616] border-[#242428] text-neutral-300 hover:text-white'
                        }`}
                      >
                        {st.label}
                      </motion.button>
                    );
                  })}
                </div>
              </section>

              {/* 4. Topics */}
              <section className="space-y-2 pb-2">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Show Notes Topics
                </h3>
                <div className="flex flex-wrap gap-2">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    transition={SPRING_TAP}
                    onClick={() => {
                      triggerHaptic(6);
                      onChangeTopic('all');
                    }}
                    className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                      selectedTopic === 'all'
                        ? 'bg-[#FFD400] border-[#FFD400] text-black'
                        : 'bg-[#161616] border-[#242428] text-neutral-300 hover:text-white'
                    }`}
                  >
                    All Topics
                  </motion.button>
                  {SHOW_NOTES_TOPICS.map((topic) => {
                    const active = selectedTopic === topic.id;
                    return (
                      <motion.button
                        key={topic.id}
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        transition={SPRING_TAP}
                        onClick={() => {
                          triggerHaptic(6);
                          onChangeTopic(topic.id);
                        }}
                        className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FFD400] border-[#FFD400] text-black'
                            : 'bg-[#161616] border-[#242428] text-neutral-300 hover:text-white'
                        }`}
                      >
                        {topic.shortLabel}
                      </motion.button>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Sticky Bottom Thumb CTA */}
            <div className="px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))] border-t border-[#1F1F22] bg-[#0A0A0A] shrink-0">
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                transition={SPRING_TAP}
                onClick={() => {
                  triggerHaptic(10);
                  onClose();
                }}
                className="w-full min-h-[48px] rounded-xl bg-[#FFD400] hover:bg-[#EAB308] text-black text-sm font-extrabold tracking-tight cursor-pointer tabular-nums"
              >
                Show {resultCount} Episode{resultCount === 1 ? '' : 's'}
              </motion.button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
