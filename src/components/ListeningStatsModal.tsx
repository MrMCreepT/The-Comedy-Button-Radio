import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ListeningStats,
  loadListeningStats,
  getYearInReviewSummary,
} from '../utils/listeningStats';
import { triggerHaptic } from '../utils/haptics';
import {
  Trophy,
  Flame,
  Clock,
  CheckCircle2,
  Copy,
  Check,
  X,
  Calendar,
  Radio,
} from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';
import { SPRING_PILL, SPRING_SHEET, SPRING_TAP } from './MotionPrimitives';

interface ListeningStatsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const STATS_TABS: { id: 'overview' | 'eras' | 'shareCard'; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'eras', label: 'Eras' },
  { id: 'shareCard', label: 'Share Card' },
];

export const ListeningStatsModal: React.FC<ListeningStatsModalProps> = ({ isOpen, onClose }) => {
  const [stats, setStats] = useState<ListeningStats>(loadListeningStats());
  const [activeTab, setActiveTab] = useState<'overview' | 'eras' | 'shareCard'>('overview');
  const [copied, setCopied] = useState(false);
  const modalRef = useModalA11y<HTMLDivElement>({ isOpen, onClose });

  React.useEffect(() => {
    if (isOpen) {
      setStats(loadListeningStats());
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const summary = getYearInReviewSummary(stats);

  const handleCopyShare = async () => {
    triggerHaptic(12);
    const shareText = `My Comedy Button Year-in-Review:
Total Listened: ${summary.totalHours} hours
Daily Streak: ${summary.currentStreak} days (Best: ${summary.longestStreak})
Fan Rank: ${summary.archetype}
Top Era: ${summary.topEraName}
• Anthony Era (1-210): ${summary.breakdown.anthony.pct}%
• Four Horsemen (211-399): ${summary.breakdown.horsemen.pct}%
• Kristin Era (400+): ${summary.breakdown.kristin.pct}%
Tune in 24/7 at The Comedy Button Radio!`;

    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareText);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      // Fallback ignored
    }
  };

  const eraRows = [
    {
      name: 'Classic 5 (Anthony Era)',
      range: 'Episodes 1 to 210',
      pct: summary.breakdown.anthony.pct,
      hours: summary.breakdown.anthony.hours,
      barColor: 'bg-[#FACC15]',
    },
    {
      name: 'The Four Horsemen Era',
      range: 'Episodes 211 to 399',
      pct: summary.breakdown.horsemen.pct,
      hours: summary.breakdown.horsemen.hours,
      barColor: 'bg-white',
    },
    {
      name: 'Kristin Van De Yar Era',
      range: 'Episodes 400+',
      pct: summary.breakdown.kristin.pct,
      hours: summary.breakdown.kristin.hours,
      barColor: 'bg-zinc-400',
    },
    {
      name: 'Bonus & Live Streams',
      range: 'Specials & 24/7 Radio',
      pct: summary.breakdown.bonus.pct,
      hours: summary.breakdown.bonus.hours,
      barColor: 'bg-zinc-600',
    },
  ];

  return (
    <AnimatePresence>
      <motion.div
        data-no-swipe="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        className="fixed inset-0 z-[80] flex items-end justify-center bg-black/75 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="stats-modal-title"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={SPRING_SHEET}
          className="w-full max-w-xl bg-[#0B0B0C] border-t border-x border-[#242426] rounded-t-2xl text-white flex flex-col max-h-[88vh] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Grab Handle */}
          <div className="pt-2.5 pb-1 flex justify-center shrink-0">
            <div className="w-9 h-1 rounded-full bg-white/20" />
          </div>

          {/* Clean Header */}
          <div className="px-5 pt-2 pb-3.5 border-b border-[#242426] flex items-center justify-between shrink-0">
            <h2 id="stats-modal-title" className="text-base font-bold text-white tracking-tight">
              Listening Stats
            </h2>
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-[#141416] border border-[#242426] hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Close Listening Stats"
            >
              <X className="w-4 h-4" />
            </motion.button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            {/* Shared-Element Segmented Tab Selector */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#141416] rounded-xl border border-[#242426]">
              {STATS_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      setActiveTab(tab.id);
                    }}
                    className={`relative min-h-[36px] px-2 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      isActive ? 'text-black' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="stats-modal-tab-pill"
                        transition={SPRING_PILL}
                        className="absolute inset-0 rounded-lg bg-[#FACC15]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* TAB 1: OVERVIEW */}
            {activeTab === 'overview' && (
              <div className="space-y-3">
                <div className="p-4 rounded-xl bg-[#141416] border border-[#242426] flex items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <span className="text-[11px] font-semibold text-[#FACC15]">Listener Rank</span>
                    <h4 className="text-lg font-bold text-white truncate">{summary.archetype}</h4>
                    <p className="text-xs text-zinc-400">
                      Top Era: <span className="text-white font-semibold">{summary.topEraName}</span>
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-[#0B0B0C] border border-[#242426] flex items-center justify-center text-[#FACC15] shrink-0">
                    <Trophy className="w-5 h-5" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3.5 rounded-xl bg-[#141416] border border-[#242426] space-y-1">
                    <div className="flex items-center gap-1.5 text-zinc-400">
                      <Clock className="w-3.5 h-3.5 text-zinc-400" />
                      <span className="text-xs font-medium">Total Listened</span>
                    </div>
                    <div className="text-xl font-bold text-white tabular-nums">
                      {summary.totalHours}{' '}
                      <span className="text-xs font-normal text-zinc-400">hrs</span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#141416] border border-[#242426] space-y-1">
                    <div className="flex items-center gap-1.5 text-zinc-400">
                      <Flame className="w-3.5 h-3.5 text-[#FACC15]" />
                      <span className="text-xs font-medium">Current Streak</span>
                    </div>
                    <div className="text-xl font-bold text-[#FACC15] tabular-nums">
                      {summary.currentStreak}{' '}
                      <span className="text-xs font-normal text-zinc-400">days</span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#141416] border border-[#242426] space-y-1">
                    <div className="flex items-center gap-1.5 text-zinc-400">
                      <CheckCircle2 className="w-3.5 h-3.5 text-zinc-400" />
                      <span className="text-xs font-medium">Completed</span>
                    </div>
                    <div className="text-xl font-bold text-white tabular-nums">
                      {summary.episodesCompleted}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#141416] border border-[#242426] space-y-1">
                    <div className="flex items-center gap-1.5 text-zinc-400">
                      <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                      <span className="text-xs font-medium">Longest Streak</span>
                    </div>
                    <div className="text-xl font-bold text-white tabular-nums">
                      {summary.longestStreak}{' '}
                      <span className="text-xs font-normal text-zinc-400">days</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: ERA BREAKDOWN */}
            {activeTab === 'eras' && (
              <div className="rounded-xl bg-[#141416] border border-[#242426] divide-y divide-[#242426] overflow-hidden">
                {eraRows.map((era) => {
                  const scale = Math.min(1, Math.max(0, era.pct / 100));
                  return (
                    <div key={era.name} className="p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h5 className="text-xs font-semibold text-white truncate">{era.name}</h5>
                          <p className="text-[11px] text-zinc-400">{era.range}</p>
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          <span className="text-xs font-bold text-white">{era.pct}%</span>
                          <p className="text-[11px] text-zinc-500">{era.hours} hrs</p>
                        </div>
                      </div>
                      <div className="w-full h-1.5 bg-[#242426] rounded-full overflow-hidden">
                        <div
                          className={`h-full w-full ${era.barColor} rounded-full origin-left transition-transform duration-300`}
                          style={{ transform: `scaleX(${scale})` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* TAB 3: SHARE CARD */}
            {activeTab === 'shareCard' && (
              <div className="space-y-3.5">
                <div className="p-4 rounded-xl bg-[#141416] border border-[#242426] space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-[#FACC15] flex items-center justify-center text-black">
                        <Radio className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-[11px] font-bold text-[#FACC15] block leading-tight">
                          The Comedy Button
                        </span>
                        <h4 className="text-xs font-semibold text-white">Year-in-Review</h4>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#0B0B0C] border border-[#242426] text-zinc-200 font-semibold text-[11px]">
                      {summary.archetype}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-lg bg-[#0B0B0C] border border-[#242426]">
                      <p className="text-[11px] text-zinc-400">Total Hours</p>
                      <p className="text-lg font-bold text-white tabular-nums">
                        {summary.totalHours} hrs
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-[#0B0B0C] border border-[#242426]">
                      <p className="text-[11px] text-zinc-400">Daily Streak</p>
                      <p className="text-lg font-bold text-[#FACC15] tabular-nums">
                        {summary.currentStreak} days
                      </p>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-[#0B0B0C] border border-[#242426] space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400">Top Era</span>
                      <span className="font-semibold text-white">{summary.topEraName}</span>
                    </div>
                    <div className="w-full h-1.5 bg-[#242426] rounded-full overflow-hidden flex">
                      <div
                        className="bg-[#FACC15] h-full"
                        style={{ flex: Math.max(0, summary.breakdown.anthony.pct) }}
                      />
                      <div
                        className="bg-white h-full"
                        style={{ flex: Math.max(0, summary.breakdown.horsemen.pct) }}
                      />
                      <div
                        className="bg-zinc-400 h-full"
                        style={{ flex: Math.max(0, summary.breakdown.kristin.pct) }}
                      />
                      <div
                        className="bg-zinc-600 h-full"
                        style={{ flex: Math.max(0, summary.breakdown.bonus.pct) }}
                      />
                    </div>
                  </div>
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_TAP}
                  onClick={handleCopyShare}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-black font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Copied Summary</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy Shareable Summary</span>
                    </>
                  )}
                </motion.button>
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
