import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import { Episode, PodcastMeta, ShowId } from '../types';
import { useAudio } from '../context/AudioContext';
import {
  SHOW_NOTES_TOPICS,
  episodeMatchesTopic,
} from '../utils/showNotesFilter';
import { downloadEpisodeForOffline } from '../utils/offlineStorage';
import { EpisodeCard } from './EpisodeCard';
import { EpisodePagination } from './EpisodePagination';
import {
  Search,
  ChevronDown,
  X,
  RotateCcw,
} from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { SPRING_TAP } from './MotionPrimitives';

interface EpisodeArchiveProps {
  showId: ShowId;
  episodes: Episode[];
  meta: PodcastMeta | null;
  loading: boolean;
  onOpenEpisode: (episode: Episode) => void;
  onPlayTrueRandom?: () => void;
}

export const EpisodeArchive: React.FC<EpisodeArchiveProps> = ({
  showId,
  episodes,
  loading,
  onOpenEpisode,
}) => {
  const isXButton = showId === 'x-button';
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

  const handleDownloadOffline = async (ep: Episode) => {
    if (downloadingEpisodes[ep.id] !== undefined) return;

    if (isOfflineSaved(ep.id)) {
      await removeOfflineEpisode(ep.id);
      return;
    }

    try {
      setDownloadingEpisodes((prev) => ({ ...prev, [ep.id]: 0 }));
      await downloadEpisodeForOffline(ep, (progress) => {
        setDownloadingEpisodes((prev) => ({ ...prev, [ep.id]: progress }));
      });
      await refreshOfflineIds();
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

  const [search, setSearch] = useState('');
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [selectedGuest, setSelectedGuest] = useState<string>('all');
  const [filterType, setFilterType] = useState<'all' | 'unplayed' | 'favorites' | 'downloaded' | 'specials'>('all');
  const [selectedEra, setSelectedEra] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'longest' | 'shortest'>('newest');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 20;

  useEffect(() => {
    setSearch('');
    setSelectedTopic('all');
    setSelectedGuest('all');
    setFilterType('all');
    setSelectedEra('all');
    setCurrentPage(1);
    setOpenMenuEpisodeId(null);
  }, [showId]);

  // Close open row menu on Escape
  useEffect(() => {
    if (!openMenuEpisodeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuEpisodeId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openMenuEpisodeId]);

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
      result = result.filter((ep) =>
        episodeMatchesTopic(ep, selectedTopic, selectedGuest)
      );
    } else if (selectedGuest !== 'all') {
      result = result.filter((ep) => {
        const guests = ep.detectedGuests || [];
        if (guests.includes(selectedGuest)) return true;
        return (ep.description || '').toLowerCase().includes(selectedGuest.toLowerCase());
      });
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
    selectedGuest,
    filterType,
    selectedEra,
    sortBy,
    isListened,
    isFavorite,
    isOfflineSaved,
    offlineDownloadedIds,
  ]);

  const totalPages = Math.ceil(filteredEpisodes.length / itemsPerPage);
  const paginatedEpisodes = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredEpisodes.slice(start, start + itemsPerPage);
  }, [filteredEpisodes, currentPage, itemsPerPage]);

  // Gently pre-warm the top 2 visible episodes on the current page
  useEffect(() => {
    if (paginatedEpisodes.length === 0) return;
    const timer = window.setTimeout(() => {
      paginatedEpisodes.slice(0, 2).forEach((ep) => {
        if (ep.audioUrl) {
          warmEpisode(ep, 0, 'metadata');
        }
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [paginatedEpisodes, warmEpisode]);

  const hasActiveFilters = Boolean(
    search.trim() ||
      selectedTopic !== 'all' ||
      selectedGuest !== 'all' ||
      filterType !== 'all' ||
      selectedEra !== 'all'
  );

  const handleResetAllFilters = () => {
    triggerHaptic(8);
    setSearch('');
    setSelectedTopic('all');
    setSelectedGuest('all');
    setFilterType('all');
    setSelectedEra('all');
    setSortBy('newest');
    setCurrentPage(1);
    setOpenMenuEpisodeId(null);
  };

  const totalCount = episodes.length || (isXButton ? 0 : 562);

  return (
    <div className="space-y-4 select-none relative pb-4">
      {/* 1. CLEAN HEADER */}
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-2xl font-bold tracking-tight text-white">Archive</h2>
          <span className="text-xs text-zinc-500 font-medium tabular-nums">
            {hasActiveFilters
              ? `${filteredEpisodes.length} of ${totalCount} episodes`
              : `${totalCount} episodes`}
          </span>
        </div>

        {hasActiveFilters && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={handleResetAllFilters}
            className={`${
              isXButton ? 'text-[#EC4899]' : 'text-[#FACC15]'
            } text-xs font-semibold flex items-center gap-1 hover:underline cursor-pointer`}
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </motion.button>
        )}
      </div>

      {/* 2. SEARCH BAR DIRECTLY BENEATH HEADER */}
      <div className="space-y-3">
        <div className="relative flex items-center bg-[#141416] border border-[#242426] rounded-xl px-3.5 py-2.5 focus-within:border-white/25 transition-colors">
          <Search className="w-4 h-4 text-zinc-500 shrink-0 mr-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search episodes or show notes..."
            className="w-full bg-transparent text-sm text-white placeholder-zinc-500 font-sans focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCurrentPage(1);
              }}
              className="p-1 text-zinc-400 hover:text-white cursor-pointer shrink-0"
              title="Clear search"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* 3. COMPACT HORIZONTAL DARK SURFACE CONTROLS */}
        <div
          data-no-swipe="true"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar"
        >
          {/* Era Filter (Comedy Button only) */}
          {!isXButton && (
            <div className="relative shrink-0">
              <select
                value={selectedEra}
                onChange={(e) => {
                  setSelectedEra(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Filter by era"
                className="bg-[#141416] hover:bg-[#19191C] text-white border border-[#242426] text-xs font-medium py-2 pl-3 pr-8 rounded-xl appearance-none cursor-pointer focus:outline-none focus:border-white/25 transition-colors"
              >
                <option value="all" className="bg-[#141416] text-white">All Eras</option>
                <option value="anthony" className="bg-[#141416] text-white">Anthony Era (1–177)</option>
                <option value="kristin" className="bg-[#141416] text-white">Kristin Era (178–499)</option>
                <option value="finale" className="bg-[#141416] text-white">Final Era (500+)</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          )}

          {/* Sort Filter */}
          <div className="relative shrink-0">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              aria-label="Sort episodes"
              className="bg-[#141416] hover:bg-[#19191C] text-white border border-[#242426] text-xs font-medium py-2 pl-3 pr-8 rounded-xl appearance-none cursor-pointer focus:outline-none focus:border-white/25 transition-colors"
            >
              <option value="newest" className="bg-[#141416] text-white">Newest First</option>
              <option value="oldest" className="bg-[#141416] text-white">Oldest First</option>
              <option value="longest" className="bg-[#141416] text-white">Longest First</option>
              <option value="shortest" className="bg-[#141416] text-white">Shortest First</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Status Filter */}
          <div className="relative shrink-0">
            <select
              value={filterType}
              onChange={(e) => {
                setFilterType(e.target.value as any);
                setCurrentPage(1);
              }}
              aria-label="Filter by status"
              className="bg-[#141416] hover:bg-[#19191C] text-white border border-[#242426] text-xs font-medium py-2 pl-3 pr-8 rounded-xl appearance-none cursor-pointer focus:outline-none focus:border-white/25 transition-colors"
            >
              <option value="all" className="bg-[#141416] text-white">Filter: All</option>
              <option value="unplayed" className="bg-[#141416] text-white">Unplayed</option>
              <option value="favorites" className="bg-[#141416] text-white">Favourites</option>
              <option value="downloaded" className="bg-[#141416] text-white">Downloaded</option>
              {!isXButton && (
                <option value="specials" className="bg-[#141416] text-white">Specials</option>
              )}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {/* 4. EMOJI-FREE TOPIC CHIPS */}
        <div
          data-no-swipe="true"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
        >
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={() => {
              triggerHaptic(6);
              setSelectedTopic('all');
              setCurrentPage(1);
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-colors cursor-pointer border ${
              selectedTopic === 'all'
                ? isXButton
                  ? 'bg-[#EC4899] text-white border-[#EC4899]'
                  : 'bg-[#FACC15] text-black border-[#FACC15]'
                : 'bg-[#141416] text-zinc-400 hover:text-white border-[#242426]'
            }`}
          >
            All Topics
          </motion.button>
          {SHOW_NOTES_TOPICS.slice(0, 8).map((top) => {
            const isSelected = selectedTopic === top.id;
            return (
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TAP}
                key={top.id}
                onClick={() => {
                  triggerHaptic(6);
                  setSelectedTopic(top.id);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-colors cursor-pointer border ${
                  isSelected
                    ? isXButton
                      ? 'bg-[#EC4899] text-white border-[#EC4899]'
                      : 'bg-[#FACC15] text-black border-[#FACC15]'
                    : 'bg-[#141416] text-zinc-400 hover:text-white border-[#242426]'
                }`}
              >
                {top.shortLabel}
              </motion.button>
            );
          })}
        </div>
      </div>

      {downloadError && (
        <div className="px-3.5 py-2.5 rounded-xl bg-[#141416] border border-[#242426] text-xs text-zinc-300">
          {downloadError}
        </div>
      )}

      {/* 5. FLAT HAIRLINE-DIVIDED EPISODE LIST */}
      {loading ? (
        <div className="rounded-2xl bg-[#141416] border border-[#242426] p-12 text-center text-zinc-400 text-sm">
          Loading episodes...
        </div>
      ) : paginatedEpisodes.length > 0 ? (
        <div className="rounded-2xl bg-[#141416] border border-[#242426] divide-y divide-[#242426]">
          {paginatedEpisodes.map((episode, idx) => {
            const isCurrent = currentEpisode?.id === episode.id;
            const isEpPlaying = isCurrent && isPlaying;
            const isEpBuffering = isCurrent && isBuffering;
            const isLastRows = idx >= paginatedEpisodes.length - 3 && paginatedEpisodes.length > 3;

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
                isFirst={idx === 0}
                isLast={idx === paginatedEpisodes.length - 1}
                isMenuOpen={openMenuEpisodeId === episode.id}
                openMenuUpward={isLastRows}
                onToggleMenu={() =>
                  setOpenMenuEpisodeId((prev) => (prev === episode.id ? null : episode.id))
                }
                onCloseMenu={() => setOpenMenuEpisodeId(null)}
                onWarmEpisode={(ep) => warmEpisode(ep, 0, 'auto')}
                onToggleQueue={(ep) => {
                  if (isInQueue(ep.id)) {
                    removeFromQueue(ep.id);
                  } else {
                    addToQueue(ep);
                  }
                }}
                onToggleListened={toggleListened}
                onPlay={() => {
                  triggerHaptic(10);
                  if (isCurrent) {
                    togglePlay();
                  } else {
                    playEpisode(episode, 0, 'archive');
                  }
                }}
                onOpenEpisode={onOpenEpisode}
                onToggleFavorite={toggleFavorite}
                onDownloadOffline={handleDownloadOffline}
              />
            );
          })}
        </div>
      ) : (
        <div className="bg-[#141416] border border-[#242426] rounded-2xl p-8 text-center text-zinc-400">
          <p className="text-sm font-semibold text-white mb-1">No matching episodes</p>
          <p className="text-xs text-zinc-400">
            Try another search term or reset your filters.
          </p>
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={handleResetAllFilters}
            className={`mt-4 px-4 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer ${
              isXButton ? 'bg-[#EC4899] text-white' : 'bg-[#FACC15] text-black'
            }`}
          >
            Reset Filters
          </motion.button>
        </div>
      )}

      {/* 6. PAGINATION */}
      {totalPages > 1 && (
        <EpisodePagination
          currentPage={currentPage}
          totalPages={totalPages}
          isXButton={isXButton}
          onPageChange={(page) => {
            setCurrentPage(page);
            setOpenMenuEpisodeId(null);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}
    </div>
  );
};
