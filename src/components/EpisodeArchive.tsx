import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Episode, PodcastMeta } from '../types';
import { useAudio } from '../context/AudioContext';
import {
  SHOW_NOTES_TOPICS,
  episodeMatchesTopic,
} from '../utils/showNotesFilter';
import { downloadEpisodeForOffline } from '../utils/offlineStorage';
import { EpisodeCard } from './EpisodeCard';
import {
  ArchiveFilterSheet,
  ArchiveEra,
  ArchiveFilterType,
  ArchiveSortBy,
} from './ArchiveFilterSheet';
import {
  Search,
  SlidersHorizontal,
  Shuffle,
  X,
  RotateCcw,
} from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { EASE_SNAPPY, SPRING_TAP } from './MotionPrimitives';

interface EpisodeArchiveProps {
  episodes: Episode[];
  meta: PodcastMeta | null;
  loading: boolean;
  onOpenEpisode: (episode: Episode) => void;
  onPlayTrueRandom?: () => void;
  onShowToast?: (message: string, onUndo?: () => void) => void;
  hasMiniPlayer?: boolean;
  autoFocusSearchToken?: number;
}

interface ArchiveSection {
  key: string;
  label: string;
  railLabel: string;
  eraTag: string;
  episodes: Episode[];
}

function getYearFromDate(pubDate?: string): string {
  if (!pubDate) return 'Archive';
  const d = new Date(pubDate);
  const y = d.getFullYear();
  return Number.isFinite(y) && y > 2000 ? String(y) : 'Archive';
}

function getEraLabelForYear(year: string): string {
  const num = parseInt(year, 10);
  if (!Number.isFinite(num)) return 'Specials';
  if (num <= 2015) return 'Anthony Era';
  if (num <= 2021) return 'Kristin Era';
  return 'Final Era';
}

/**
 * Thumb-First 562-Episode Archive:
 * - Zero top search/dropdown/chip clutter; discovery controls live in a slim docked bottom toolbar
 *   directly above the mini-player (Search input right above mobile keyboard + Filter sheet + Shuffle)
 * - Near edge-to-edge rows grouped under sticky Year / Era headers (no outer card padding)
 * - Right-edge draggable Fast-Scroll Index Rail with floating indicator bubble shifted LEFT of the thumb
 *   (e.g. `EP 229 · 2016`) and throttled haptic ticks on era boundary crossings
 */
export const EpisodeArchive: React.FC<EpisodeArchiveProps> = ({
  episodes,
  loading,
  onOpenEpisode,
  onPlayTrueRandom,
  onShowToast,
  hasMiniPlayer = false,
  autoFocusSearchToken = 0,
}) => {
  const {
    currentEpisode,
    isPlaying,
    isBuffering,
    playEpisode,
    warmEpisode,
    togglePlay,
    toggleFavorite,
    isFavorite,
    isListened,
    toggleListened,
    isOfflineSaved,
    refreshOfflineIds,
    removeOfflineEpisode,
    offlineDownloadedIds,
    addToQueue,
    removeFromQueue,
    isInQueue,
  } = useAudio();

  const [downloadingEpisodes, setDownloadingEpisodes] = useState<Record<string, number>>({});
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [openMenuEpisodeId, setOpenMenuEpisodeId] = useState<string | null>(null);

  // Discovery State
  const [search, setSearch] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [filterType, setFilterType] = useState<ArchiveFilterType>('all');
  const [selectedEra, setSelectedEra] = useState<ArchiveEra>('all');
  const [sortBy, setSortBy] = useState<ArchiveSortBy>('newest');

  const searchInputRef = useRef<HTMLInputElement>(null);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());
  const railRef = useRef<HTMLDivElement>(null);

  // Fast-Scroll Rail State
  const [isScrubbingRail, setIsScrubbingRail] = useState(false);
  const [railBubble, setRailBubble] = useState<{ label: string; yPx: number } | null>(null);
  const [activeRailKey, setActiveRailKey] = useState<string | null>(null);
  const lastRailSectionKeyRef = useRef<string | null>(null);
  const lastRailHapticMsRef = useRef<number>(0);

  // Auto-open bottom search when arriving from Radio's thumb-zone Search CTA
  useEffect(() => {
    if (autoFocusSearchToken > 0) {
      setIsSearchOpen(true);
      window.setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }, [autoFocusSearchToken]);

  useEffect(() => {
    if (isSearchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [isSearchOpen]);

  useEffect(() => {
    if (!openMenuEpisodeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuEpisodeId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openMenuEpisodeId]);

  const handleDownloadOffline = async (ep: Episode) => {
    if (downloadingEpisodes[ep.id] !== undefined) return;

    if (isOfflineSaved(ep.id)) {
      await removeOfflineEpisode(ep.id);
      onShowToast?.('Removed offline download');
      return;
    }

    try {
      setDownloadingEpisodes((prev) => ({ ...prev, [ep.id]: 0 }));
      await downloadEpisodeForOffline(ep, (progress) => {
        setDownloadingEpisodes((prev) => ({ ...prev, [ep.id]: progress }));
      });
      await refreshOfflineIds();
      onShowToast?.('Downloaded for offline playback');
    } catch (err: any) {
      console.error('Failed to download episode offline:', err);
      setDownloadError(`Could not save offline: ${err.message || 'Network error'}`);
      setTimeout(() => setDownloadError(null), 4000);
    } finally {
      setDownloadingEpisodes((prev) => {
        const next = { ...prev };
        delete next[ep.id];
        return next;
      });
    }
  };

  // Filter & Sort Pipeline
  const filteredEpisodes = useMemo(() => {
    let result = [...episodes];

    if (search.trim()) {
      const q = search.toLowerCase().trim();
      result = result.filter((ep) => {
        const titleMatch =
          ep.title.toLowerCase().includes(q) ||
          (ep.episodeNumber && ep.episodeNumber.toString() === q);
        const notesMatch = (ep.description || '').toLowerCase().includes(q);
        return titleMatch || notesMatch;
      });
    }

    if (selectedTopic !== 'all') {
      result = result.filter((ep) => episodeMatchesTopic(ep, selectedTopic, 'all'));
    }

    if (filterType === 'unplayed') {
      result = result.filter((ep) => !isListened(ep.id));
    } else if (filterType === 'favorites') {
      result = result.filter((ep) => isFavorite(ep.id));
    } else if (filterType === 'downloaded') {
      result = result.filter((ep) => isOfflineSaved(ep.id));
    } else if (filterType === 'specials') {
      result = result.filter((ep) => ep.isBonus || ep.isSpecial || !ep.episodeNumber);
    }

    if (selectedEra !== 'all') {
      if (selectedEra === 'anthony') {
        result = result.filter((ep) => ep.episodeNumber && ep.episodeNumber <= 177);
      } else if (selectedEra === 'kristin') {
        result = result.filter(
          (ep) => ep.episodeNumber && ep.episodeNumber > 177 && ep.episodeNumber < 500
        );
      } else if (selectedEra === 'finale') {
        result = result.filter((ep) => ep.episodeNumber && ep.episodeNumber >= 500);
      }
    }

    result.sort((a, b) => {
      if (sortBy === 'newest') return new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime();
      if (sortBy === 'oldest') return new Date(a.pubDate).getTime() - new Date(b.pubDate).getTime();
      if (sortBy === 'longest') return (b.durationSeconds || 0) - (a.durationSeconds || 0);
      if (sortBy === 'shortest') return (a.durationSeconds || 0) - (b.durationSeconds || 0);
      return 0;
    });

    return result;
  }, [
    episodes,
    search,
    selectedTopic,
    filterType,
    selectedEra,
    sortBy,
    isListened,
    isFavorite,
    isOfflineSaved,
    offlineDownloadedIds,
  ]);

  // Group into Year / Era sections (or 50-episode blocks when sorting by duration)
  const sections = useMemo<ArchiveSection[]>(() => {
    if (filteredEpisodes.length === 0) return [];

    if (sortBy === 'longest' || sortBy === 'shortest') {
      const grouped: ArchiveSection[] = [];
      const blockSize = 50;
      for (let i = 0; i < filteredEpisodes.length; i += blockSize) {
        const slice = filteredEpisodes.slice(i, i + blockSize);
        const startRank = i + 1;
        const endRank = Math.min(filteredEpisodes.length, i + blockSize);
        grouped.push({
          key: `block-${startRank}`,
          label: `${sortBy === 'longest' ? 'Longest' : 'Shortest'} #${startRank}–${endRank}`,
          railLabel: `#${startRank}`,
          eraTag: `${slice.length} eps`,
          episodes: slice,
        });
      }
      return grouped;
    }

    const byYear = new Map<string, Episode[]>();
    for (const ep of filteredEpisodes) {
      const year = getYearFromDate(ep.pubDate);
      const list = byYear.get(year);
      if (list) list.push(ep);
      else byYear.set(year, [ep]);
    }

    return Array.from(byYear.entries()).map(([year, list]) => ({
      key: `year-${year}`,
      label: year,
      railLabel: year.length === 4 ? `'${year.slice(2)}` : 'SP',
      eraTag: getEraLabelForYear(year),
      episodes: list,
    }));
  }, [filteredEpisodes, sortBy]);

  const activeFilterCount =
    (selectedEra !== 'all' ? 1 : 0) +
    (filterType !== 'all' ? 1 : 0) +
    (selectedTopic !== 'all' ? 1 : 0) +
    (sortBy !== 'newest' ? 1 : 0);

  const hasAnyFilterOrSearch = activeFilterCount > 0 || Boolean(search.trim());

  const handleResetAllFilters = useCallback(() => {
    triggerHaptic(8);
    setSearch('');
    setSelectedTopic('all');
    setFilterType('all');
    setSelectedEra('all');
    setSortBy('newest');
    setOpenMenuEpisodeId(null);
  }, []);

  // Fast-scroll rail pointer scrubber
  const scrubRailToClientY = useCallback(
    (clientY: number) => {
      const rail = railRef.current;
      if (!rail || sections.length === 0) return;
      const rect = rail.getBoundingClientRect();
      if (rect.height <= 0) return;

      const ratio = Math.max(0, Math.min(0.999, (clientY - rect.top) / rect.height));
      const sectionIdx = Math.min(sections.length - 1, Math.floor(ratio * sections.length));
      const section = sections[sectionIdx];
      const intraSectionRatio = ratio * sections.length - sectionIdx;
      const epIdx = Math.min(
        section.episodes.length - 1,
        Math.floor(intraSectionRatio * section.episodes.length)
      );
      const sampleEp = section.episodes[epIdx] || section.episodes[0];

      const epTag = sampleEp?.episodeNumber ? `EP ${sampleEp.episodeNumber}` : 'SPEC';
      const yearStr = getYearFromDate(sampleEp?.pubDate);
      const bubbleLabel =
        sortBy === 'longest' || sortBy === 'shortest'
          ? `${epTag} · ${section.railLabel}`
          : `${epTag} · ${yearStr}`;

      const clampedY = Math.max(rect.top + 16, Math.min(rect.bottom - 16, clientY));
      setRailBubble({ label: bubbleLabel, yPx: clampedY });
      setActiveRailKey(section.key);

      // Throttled haptic tick when crossing era/year boundaries
      if (lastRailSectionKeyRef.current !== section.key) {
        lastRailSectionKeyRef.current = section.key;
        const now = Date.now();
        if (now - lastRailHapticMsRef.current >= 75) {
          lastRailHapticMsRef.current = now;
          triggerHaptic(6);
        }
      }

      const sectionEl = sectionRefs.current.get(section.key);
      if (sectionEl) {
        const elRect = sectionEl.getBoundingClientRect();
        const sectionTopDoc = elRect.top + window.scrollY;
        const targetScrollY = Math.max(
          0,
          sectionTopDoc + intraSectionRatio * Math.max(0, sectionEl.offsetHeight - 160) - 8
        );
        window.scrollTo({ top: targetScrollY, behavior: 'auto' });
      }
    },
    [sections, sortBy]
  );

  const handleRailPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setIsScrubbingRail(true);
    scrubRailToClientY(e.clientY);
  };

  const handleRailPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRail) return;
    scrubRailToClientY(e.clientY);
  };

  const handleRailPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRail) return;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {}
    setIsScrubbingRail(false);
    setRailBubble(null);
    lastRailSectionKeyRef.current = null;
  };

  const totalCount = episodes.length || 562;
  const activeTopicObj = SHOW_NOTES_TOPICS.find((t) => t.id === selectedTopic);
  const filterTransitionKey = `${selectedEra}-${sortBy}-${filterType}-${selectedTopic}`;
  const enableRowLayoutReflow = filteredEpisodes.length <= 36;

  return (
    <div className="select-none relative pb-20">
      {/* 1. Ultra-Lean Archive Header (Discovery controls moved to lower thumb toolbar) */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-0 pb-3">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Archive</h1>
          <span className="text-xs text-neutral-500 font-semibold tabular-nums truncate">
            {hasAnyFilterOrSearch
              ? `${filteredEpisodes.length} of ${totalCount}`
              : `${totalCount} episodes`}
          </span>
        </div>

        {hasAnyFilterOrSearch && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={handleResetAllFilters}
            className="min-h-[36px] px-2.5 rounded-lg bg-[#0E0E0E] border border-[#1F1F22] text-[#FFD400] text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </motion.button>
        )}
      </div>

      {/* Compact Active Filter Readout Strip (only visible when filters are active) */}
      {(activeFilterCount > 0 || search.trim()) && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-4 sm:px-0 pb-3">
          {search.trim() && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="min-h-[32px] px-2.5 rounded-lg bg-[#161616] border border-[#FFD400]/45 text-[#FFD400] text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <span>“{search.trim()}”</span>
              <X className="w-3 h-3" />
            </button>
          )}
          {selectedEra !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedEra('all')}
              className="min-h-[32px] px-2.5 rounded-lg bg-[#161616] border border-[#242428] text-neutral-200 text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <span>
                {selectedEra === 'anthony'
                  ? 'Anthony Era'
                  : selectedEra === 'kristin'
                  ? 'Kristin Era'
                  : 'Final Era'}
              </span>
              <X className="w-3 h-3 text-neutral-400" />
            </button>
          )}
          {filterType !== 'all' && (
            <button
              type="button"
              onClick={() => setFilterType('all')}
              className="min-h-[32px] px-2.5 rounded-lg bg-[#161616] border border-[#242428] text-neutral-200 text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer capitalize"
            >
              <span>{filterType}</span>
              <X className="w-3 h-3 text-neutral-400" />
            </button>
          )}
          {activeTopicObj && (
            <button
              type="button"
              onClick={() => setSelectedTopic('all')}
              className="min-h-[32px] px-2.5 rounded-lg bg-[#161616] border border-[#242428] text-neutral-200 text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <span>{activeTopicObj.shortLabel}</span>
              <X className="w-3 h-3 text-neutral-400" />
            </button>
          )}
          {sortBy !== 'newest' && (
            <button
              type="button"
              onClick={() => setSortBy('newest')}
              className="min-h-[32px] px-2.5 rounded-lg bg-[#161616] border border-[#242428] text-neutral-200 text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer capitalize"
            >
              <span>Sort: {sortBy}</span>
              <X className="w-3 h-3 text-neutral-400" />
            </button>
          )}
        </div>
      )}

      {downloadError && (
        <div className="mx-4 sm:mx-0 mb-3 px-3.5 py-2.5 rounded-xl bg-[#0E0E0E] border border-[#242428] text-xs text-neutral-300">
          {downloadError}
        </div>
      )}

      {/* 2. Edge-to-Edge Episode List with Sticky Year / Era Headers */}
      {loading ? (
        <div className="border-y border-[#1F1F22] bg-black p-12 text-center text-neutral-400 text-sm">
          Loading episodes...
        </div>
      ) : sections.length > 0 ? (
        <motion.div
          key={filterTransitionKey}
          initial={{ opacity: 0.72, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: EASE_SNAPPY }}
          className="relative"
        >
          {sections.map((section) => (
            <section
              key={section.key}
              ref={(el) => {
                if (el) sectionRefs.current.set(section.key, el);
                else sectionRefs.current.delete(section.key);
              }}
              aria-label={section.label}
              className="relative"
            >
              {/* Sticky Era / Year Header (pushes smoothly at top on scroll) */}
              <div className="sticky top-0 z-20 px-4 sm:px-3 py-2 bg-[#0A0A0A]/94 border-y border-[#1F1F22] flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-extrabold tracking-tight text-white font-mono-numbers">
                    {section.label}
                  </span>
                  <span className="text-[11px] font-semibold text-[#FFD400]">
                    {section.eraTag}
                  </span>
                </div>
                <span className="text-[11px] font-medium text-neutral-500 tabular-nums pr-5 sm:pr-0">
                  {section.episodes.length} ep{section.episodes.length === 1 ? '' : 's'}
                </span>
              </div>

              {/* Hairline-Divided Near Edge-to-Edge Rows */}
              <div className="divide-y divide-[#1F1F22] bg-black">
                {section.episodes.map((episode, idx) => {
                  const isCurrent = currentEpisode?.id === episode.id;
                  const isEpPlaying = isCurrent && isPlaying;
                  const isEpBuffering = isCurrent && isBuffering;
                  const isLastRows =
                    idx >= section.episodes.length - 2 && section.episodes.length > 2;

                  return (
                    <EpisodeCard
                      key={episode.id}
                      episode={episode}
                      isCurrent={isCurrent}
                      isEpPlaying={isEpPlaying}
                      isEpBuffering={isEpBuffering}
                      favorited={isFavorite(episode.id)}
                      listened={isListened(episode.id)}
                      isOffline={isOfflineSaved(episode.id)}
                      isDownloading={downloadingEpisodes[episode.id] !== undefined}
                      downloadProgress={downloadingEpisodes[episode.id] || 0}
                      isQueued={isInQueue(episode.id)}
                      selectedTopic={selectedTopic}
                      search={search}
                      isMenuOpen={openMenuEpisodeId === episode.id}
                      openMenuUpward={isLastRows}
                      enableLayout={enableRowLayoutReflow}
                      onToggleMenu={() =>
                        setOpenMenuEpisodeId((prev) => (prev === episode.id ? null : episode.id))
                      }
                      onCloseMenu={() => setOpenMenuEpisodeId(null)}
                      onWarmEpisode={(ep) => warmEpisode(ep, 0, 'auto')}
                      onToggleQueue={(ep) => {
                        if (isInQueue(ep.id)) removeFromQueue(ep.id);
                        else addToQueue(ep);
                      }}
                      onToggleListened={toggleListened}
                      onPlay={() => {
                        triggerHaptic(10);
                        if (isCurrent) togglePlay();
                        else playEpisode(episode, 0, 'archive');
                      }}
                      onOpenEpisode={onOpenEpisode}
                      onToggleFavorite={toggleFavorite}
                      onDownloadOffline={handleDownloadOffline}
                      onShowToast={onShowToast}
                    />
                  );
                })}
              </div>
            </section>
          ))}
        </motion.div>
      ) : (
        <div className="mx-4 sm:mx-0 bg-[#0E0E0E] border border-[#1F1F22] rounded-2xl p-8 text-center text-neutral-400">
          <p className="text-sm font-bold text-white mb-1">No matching episodes</p>
          <p className="text-xs text-neutral-400">
            Try another keyword or clear your active filters.
          </p>
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={handleResetAllFilters}
            className="mt-4 min-h-[44px] px-5 text-xs font-extrabold rounded-xl transition-colors cursor-pointer bg-[#FFD400] text-black"
          >
            Reset Filters
          </motion.button>
        </div>
      )}

      {/* 3. Right-Edge Draggable Fast-Scroll Index Rail (Year / Era or 50-Ep Blocks) */}
      {sections.length >= 3 && !isSearchOpen && (
        <div
          ref={railRef}
          onPointerDown={handleRailPointerDown}
          onPointerMove={handleRailPointerMove}
          onPointerUp={handleRailPointerUp}
          onPointerCancel={handleRailPointerUp}
          role="slider"
          aria-label="Fast scroll by year"
          aria-valuemin={1}
          aria-valuemax={sections.length}
          aria-valuenow={
            Math.max(
              1,
              sections.findIndex((s) => s.key === activeRailKey) + 1
            )
          }
          className="fixed right-0.5 top-[15dvh] bottom-[calc(200px+env(safe-area-inset-bottom))] z-30 w-7 flex flex-col items-center justify-between py-2 rounded-full bg-[#0A0A0A]/85 border border-[#1F1F22] touch-none select-none cursor-ns-resize"
        >
          {sections.map((section) => {
            const active = isScrubbingRail && activeRailKey === section.key;
            return (
              <span
                key={section.key}
                className={`text-[9px] font-extrabold font-mono-numbers leading-none transition-colors ${
                  active ? 'text-[#FFD400] scale-110' : 'text-neutral-500'
                }`}
              >
                {section.railLabel}
              </span>
            );
          })}
        </div>
      )}

      {/* Floating Indicator Bubble Shifted LEFT of the Thumb (never under finger) */}
      <AnimatePresence>
        {isScrubbingRail && railBubble && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, x: 8 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.9, x: 8 }}
            transition={{ duration: 0.1 }}
            style={{ top: railBubble.yPx }}
            className="fixed right-12 -translate-y-1/2 z-50 px-3.5 py-2 rounded-xl bg-[#FFD400] text-black font-extrabold text-xs font-mono-numbers tracking-tight shadow-2xl pointer-events-none whitespace-nowrap will-change-transform"
          >
            {railBubble.label}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 4. Docked Bottom Thumb Toolbar (Search + Filter Badge + Shuffle) Directly Above Mini-Player */}
      <div
        className={`fixed inset-x-0 z-30 px-4 pointer-events-none ${
          isSearchOpen
            ? 'bottom-[calc(12px+env(safe-area-inset-bottom))] z-[65]'
            : hasMiniPlayer
            ? 'bottom-[calc(134px+env(safe-area-inset-bottom))]'
            : 'bottom-[calc(76px+env(safe-area-inset-bottom))]'
        }`}
      >
        <div className="max-w-4xl mx-auto pointer-events-auto">
          <AnimatePresence mode="wait" initial={false}>
            {isSearchOpen ? (
              <motion.div
                key="archive-search-input"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                transition={{ duration: 0.16, ease: EASE_SNAPPY }}
                className="flex items-center gap-2 p-1.5 rounded-2xl bg-[#0A0A0A]/94 border border-[#FFD400]/65 shadow-2xl"
              >
                <div className="flex-1 flex items-center gap-2 pl-2.5">
                  <Search className="w-4 h-4 text-[#FFD400] shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search title, episode #, or show notes..."
                    aria-label="Search Archive Episodes"
                    className="w-full min-h-[40px] bg-transparent text-sm text-white placeholder-neutral-500 focus:outline-none"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        searchInputRef.current?.focus();
                      }}
                      className="w-9 h-9 rounded-lg text-neutral-400 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
                      aria-label="Clear search"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_TAP}
                  onClick={() => {
                    triggerHaptic(6);
                    setIsSearchOpen(false);
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#161616] border border-[#242428] text-xs font-bold text-white cursor-pointer shrink-0"
                >
                  Done
                </motion.button>
              </motion.div>
            ) : (
              <motion.div
                key="archive-thumb-bar"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                transition={{ duration: 0.16, ease: EASE_SNAPPY }}
                className="flex items-center gap-2"
              >
                {/* Search Trigger */}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  transition={SPRING_TAP}
                  onClick={() => {
                    triggerHaptic(8);
                    setIsSearchOpen(true);
                  }}
                  className="flex-1 min-h-[46px] px-3.5 rounded-xl bg-[#0A0A0A]/94 border border-[#242428] hover:border-[#34343A] text-left flex items-center gap-2.5 text-xs font-semibold cursor-pointer shadow-lg will-change-transform"
                  aria-label="Open Archive Search"
                >
                  <Search className="w-4 h-4 text-[#FFD400] shrink-0" />
                  <span
                    className={`truncate ${
                      search.trim() ? 'text-white font-bold' : 'text-neutral-400'
                    }`}
                  >
                    {search.trim() ? `Search: ${search.trim()}` : 'Search episodes or bits...'}
                  </span>
                </motion.button>

                {/* Filter Bottom Sheet Trigger with Active Count Badge */}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_TAP}
                  onClick={() => {
                    triggerHaptic(8);
                    setIsFilterSheetOpen(true);
                  }}
                  className={`min-h-[46px] px-3.5 rounded-xl border inline-flex items-center gap-2 text-xs font-bold cursor-pointer shrink-0 shadow-lg will-change-transform ${
                    activeFilterCount > 0
                      ? 'bg-[#161616] border-[#FFD400] text-white'
                      : 'bg-[#0A0A0A]/94 border-[#242428] text-neutral-200 hover:text-white'
                  }`}
                  aria-label="Open Filter and Sort Sheet"
                >
                  <SlidersHorizontal className="w-4 h-4 text-[#FFD400]" />
                  <span>Filter</span>
                  {activeFilterCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#FFD400] text-black text-[10px] font-extrabold tabular-nums flex items-center justify-center">
                      {activeFilterCount}
                    </span>
                  )}
                </motion.button>

                {/* Contextual Shuffle Button */}
                {onPlayTrueRandom && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={SPRING_TAP}
                    onClick={() => {
                      triggerHaptic(12);
                      onPlayTrueRandom();
                    }}
                    className="w-[46px] h-[46px] min-w-[46px] min-h-[46px] rounded-xl bg-[#FFD400] hover:bg-[#EAB308] text-black flex items-center justify-center cursor-pointer shrink-0 shadow-lg will-change-transform"
                    aria-label="Shuffle Random Episode"
                    title="Shuffle Random Episode"
                  >
                    <Shuffle className="w-4 h-4 stroke-[2.5]" />
                  </motion.button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* 5. Multi-Detent Draggable Filter Bottom Sheet */}
      <ArchiveFilterSheet
        isOpen={isFilterSheetOpen}
        onClose={() => setIsFilterSheetOpen(false)}
        selectedEra={selectedEra}
        onChangeEra={setSelectedEra}
        sortBy={sortBy}
        onChangeSort={setSortBy}
        filterType={filterType}
        onChangeFilterType={setFilterType}
        selectedTopic={selectedTopic}
        onChangeTopic={setSelectedTopic}
        activeFilterCount={activeFilterCount}
        resultCount={filteredEpisodes.length}
        onResetAll={handleResetAllFilters}
      />
    </div>
  );
};
