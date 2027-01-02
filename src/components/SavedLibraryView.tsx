import React, { useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Episode, SavedMoment } from '../types';
import { useAudio } from '../context/AudioContext';
import {
  formatCompactDuration,
  formatDate,
  formatSeconds,
  stripShowPrefix,
  cleanText,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import {
  LiveEqualizer,
  SLIDE_TRANSITION,
  SPRING_PILL,
  SPRING_TAP,
} from './MotionPrimitives';
import {
  Heart,
  Bookmark,
  Play,
  Share2,
  Trash2,
  Check,
  ListMusic,
  HardDriveDownload,
  FileText,
} from 'lucide-react';

interface SavedLibraryViewProps {
  episodes: Episode[];
  onOpenEpisode: (episode: Episode) => void;
  onOpenPlayer: () => void;
  onOpenQueueSheet: (tab: 'queue' | 'moments') => void;
  onShowToast?: (message: string, onUndo?: () => void) => void;
}

type SavedSubTab = 'liked' | 'bits';

/**
 * Real unified "Saved" destination combining Liked Episodes & Saved Bits
 * with horizontal swipe switching and one-handed thumb controls.
 */
export const SavedLibraryView: React.FC<SavedLibraryViewProps> = ({
  episodes,
  onOpenEpisode,
  onOpenPlayer,
  onOpenQueueSheet,
  onShowToast,
}) => {
  const {
    currentEpisode,
    isPlaying,
    isBuffering,
    favoriteIds,
    toggleFavorite,
    savedMoments,
    deleteMoment,
    buildMomentShareUrl,
    playEpisode,
    togglePlay,
    queue,
    offlineDownloadedIds,
    openStorageModal,
  } = useAudio();

  const [subTab, setSubTab] = useState<SavedSubTab>('liked');
  const [direction, setDirection] = useState<1 | -1>(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const switchSubTab = (next: SavedSubTab) => {
    if (next === subTab) return;
    setDirection(next === 'bits' ? 1 : -1);
    triggerHaptic(8);
    setSubTab(next);
  };

  const episodeById = useMemo(() => {
    const map = new Map<string, Episode>();
    for (const ep of episodes) map.set(ep.id, ep);
    return map;
  }, [episodes]);

  const likedEpisodes = useMemo(() => {
    return episodes.filter((ep) => favoriteIds.has(ep.id));
  }, [episodes, favoriteIds]);

  const handlePlayMoment = (moment: SavedMoment) => {
    const ep = episodeById.get(moment.episodeId);
    if (!ep) return;
    triggerHaptic(10);
    playEpisode(ep, moment.timestampSeconds, 'archive');
    onOpenPlayer();
  };

  const handleShareMoment = async (moment: SavedMoment) => {
    const ep = episodeById.get(moment.episodeId) || ({
      id: moment.episodeId,
      showId: 'comedy-button',
      title: moment.episodeTitle,
    } as Episode);
    const shareUrl = buildMomentShareUrl(ep, moment.timestampSeconds);
    try {
      await navigator.clipboard.writeText(shareUrl);
      triggerHaptic(10);
      setCopiedId(moment.id);
      window.setTimeout(() => setCopiedId((c) => (c === moment.id ? null : c)), 1800);
      onShowToast?.(`Copied bit link @ ${formatSeconds(moment.timestampSeconds)}`);
    } catch {
      onShowToast?.('Could not copy link');
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || e.changedTouches.length === 0) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0 && subTab === 'liked') switchSubTab('bits');
      if (dx > 0 && subTab === 'bits') switchSubTab('liked');
    }
  };

  return (
    <div className="w-full space-y-4 select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-0">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Saved</h1>
          <p className="text-xs font-medium text-neutral-400 tabular-nums mt-0.5">
            {likedEpisodes.length} liked · {savedMoments.length} bits
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={() => {
              triggerHaptic(8);
              onOpenQueueSheet('queue');
            }}
            className="min-h-[44px] px-3 rounded-xl bg-[#0E0E0E] border border-[#1F1F22] hover:bg-[#161616] text-xs font-semibold text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer tabular-nums"
            aria-label="Open Up Next Queue"
          >
            <ListMusic className="w-4 h-4 text-[#FFD400]" />
            <span>Queue{queue.length > 0 ? ` (${queue.length})` : ''}</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={() => {
              triggerHaptic(8);
              openStorageModal();
            }}
            className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-[#0E0E0E] border border-[#1F1F22] hover:bg-[#161616] text-xs font-semibold text-neutral-200 inline-flex items-center justify-center gap-1 cursor-pointer tabular-nums"
            aria-label="Offline Downloads"
            title="Offline Downloads"
          >
            <HardDriveDownload className="w-4 h-4 text-neutral-300" />
            {offlineDownloadedIds.size > 0 && (
              <span>{offlineDownloadedIds.size}</span>
            )}
          </motion.button>
        </div>
      </div>

      {/* Segmented Tabs with Shared-Element Pill */}
      <div className="px-4 sm:px-0">
        <div
          role="tablist"
          aria-label="Saved Library Sections"
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0E0E0E] border border-[#1F1F22]"
        >
          {(
            [
              { id: 'liked', label: 'Liked Episodes', count: likedEpisodes.length, icon: Heart },
              { id: 'bits', label: 'Saved Bits', count: savedMoments.length, icon: Bookmark },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchSubTab(tab.id)}
                className={`relative min-h-[42px] px-3 rounded-lg text-xs font-bold tracking-tight flex items-center justify-center gap-1.5 transition-colors cursor-pointer tabular-nums ${
                  active ? 'text-black' : 'text-neutral-400 hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="saved-tab-pill"
                    transition={SPRING_PILL}
                    className="absolute inset-0 rounded-lg bg-[#FFD400]"
                  />
                )}
                <Icon className={`w-3.5 h-3.5 relative z-10 ${active ? 'fill-current' : ''}`} />
                <span className="relative z-10">
                  {tab.label} ({tab.count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Swipeable List Area */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="touch-pan-y overflow-x-hidden"
      >
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={subTab}
            custom={direction}
            initial={{ opacity: 0, x: direction * 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -20 }}
            transition={SLIDE_TRANSITION}
            className="will-change-transform"
          >
            {subTab === 'liked' ? (
              likedEpisodes.length === 0 ? (
                <div className="mx-4 sm:mx-0 py-14 px-6 rounded-2xl bg-[#0E0E0E] border border-[#1F1F22] text-center space-y-2">
                  <Heart className="w-7 h-7 text-neutral-600 mx-auto" />
                  <p className="text-sm font-bold text-white">No Liked Episodes Yet</p>
                  <p className="text-xs text-neutral-400 max-w-xs mx-auto leading-relaxed">
                    Swipe left on any episode in the Archive or double-tap the Now Playing artwork to save your favourites here.
                  </p>
                </div>
              ) : (
                <div className="border-y border-[#1F1F22] divide-y divide-[#1F1F22] bg-black">
                  {likedEpisodes.map((ep) => {
                    const isCurrent = currentEpisode?.id === ep.id;
                    const isEpPlaying = isCurrent && isPlaying;
                    const cleanTitle = stripShowPrefix(ep.title);
                    const cleanDesc = cleanText(ep.description || '');
                    const badgeLabel = ep.episodeNumber
                      ? `#${ep.episodeNumber}`
                      : ep.isSpecial || ep.isBonus
                      ? 'SPEC'
                      : 'EP';

                    return (
                      <div
                        key={ep.id}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-[#0E0E0E] active:bg-[#161616] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(10);
                            if (isCurrent) {
                              togglePlay();
                            } else {
                              playEpisode(ep, 0, 'archive');
                            }
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div
                            className={`w-[50px] h-[44px] rounded-lg border flex flex-col items-center justify-center shrink-0 font-mono-numbers ${
                              isCurrent
                                ? 'bg-[#FFD400]/12 border-[#FFD400] text-[#FFD400]'
                                : 'bg-[#0E0E0E] border-[#1F1F22] text-neutral-300'
                            }`}
                          >
                            {isEpPlaying ? (
                              <LiveEqualizer
                                isPlaying={!isBuffering}
                                colorClass="bg-[#FFD400]"
                                size="sm"
                              />
                            ) : (
                              <span className="text-xs font-bold">{badgeLabel}</span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <h3
                              className={`text-sm font-bold tracking-tight line-clamp-1 ${
                                isCurrent ? 'text-[#FFD400]' : 'text-white'
                              }`}
                            >
                              {cleanTitle}
                            </h3>
                            {cleanDesc && (
                              <p className="text-xs text-neutral-400 line-clamp-1 mt-0.5">
                                {cleanDesc}
                              </p>
                            )}
                            <p className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                              {formatDate(ep.pubDate)}
                              {ep.duration ? ` · ${formatCompactDuration(ep.duration, ep.durationSeconds)}` : ''}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.92 }}
                            transition={SPRING_TAP}
                            onClick={() => {
                              triggerHaptic(8);
                              onOpenEpisode(ep);
                            }}
                            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-neutral-400 hover:text-white hover:bg-[#161616] flex items-center justify-center cursor-pointer"
                            aria-label={`Show notes for ${cleanTitle}`}
                          >
                            <FileText className="w-4 h-4" />
                          </motion.button>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.92 }}
                            transition={SPRING_TAP}
                            onClick={() => {
                              triggerHaptic(10);
                              toggleFavorite(ep.id);
                              onShowToast?.(`Removed ${cleanTitle} from Saved`, () => {
                                toggleFavorite(ep.id);
                              });
                            }}
                            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-[#FFD400] hover:bg-[#161616] flex items-center justify-center cursor-pointer"
                            aria-label={`Remove ${cleanTitle} from Saved`}
                          >
                            <Heart className="w-4 h-4 fill-current" />
                          </motion.button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : savedMoments.length === 0 ? (
              <div className="mx-4 sm:mx-0 py-14 px-6 rounded-2xl bg-[#0E0E0E] border border-[#1F1F22] text-center space-y-2">
                <Bookmark className="w-7 h-7 text-neutral-600 mx-auto" />
                <p className="text-sm font-bold text-white">No Saved Bits Yet</p>
                <p className="text-xs text-neutral-400 max-w-xs mx-auto leading-relaxed">
                  Tap <strong className="text-white">Save Bit</strong> in Now Playing to drop a yellow marker pin on the waveform and bookmark hilarious timestamps.
                </p>
              </div>
            ) : (
              <div className="border-y border-[#1F1F22] divide-y divide-[#1F1F22] bg-black">
                {savedMoments.map((moment) => {
                  const isCopied = copiedId === moment.id;
                  return (
                    <div
                      key={moment.id}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-[#0E0E0E] active:bg-[#161616] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => handlePlayMoment(moment)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="w-[54px] h-[44px] rounded-lg bg-[#0E0E0E] border border-[#FFD400]/45 flex flex-col items-center justify-center shrink-0">
                          <Play className="w-3 h-3 text-[#FFD400] fill-current" />
                          <span className="text-[10px] font-bold text-[#FFD400] font-mono-numbers mt-0.5">
                            {formatSeconds(moment.timestampSeconds)}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-white truncate">
                            {moment.note || stripShowPrefix(moment.episodeTitle)}
                          </p>
                          <p className="text-xs text-neutral-400 truncate mt-0.5">
                            {stripShowPrefix(moment.episodeTitle)}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          transition={SPRING_TAP}
                          onClick={() => handleShareMoment(moment)}
                          className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                            isCopied
                              ? 'bg-[#FFD400] text-black'
                              : 'text-neutral-400 hover:text-white hover:bg-[#161616]'
                          }`}
                          aria-label="Copy timestamp share link"
                        >
                          {isCopied ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                        </motion.button>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          transition={SPRING_TAP}
                          onClick={() => {
                            triggerHaptic(10);
                            deleteMoment(moment.id);
                            onShowToast?.('Deleted saved bit');
                          }}
                          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-neutral-400 hover:text-white hover:bg-[#161616] flex items-center justify-center cursor-pointer"
                          aria-label="Delete saved bit"
                        >
                          <Trash2 className="w-4 h-4" />
                        </motion.button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};
