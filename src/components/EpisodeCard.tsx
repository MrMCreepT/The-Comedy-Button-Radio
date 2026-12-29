import React, { useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Episode } from '../types';
import {
  formatDate,
  formatCompactDuration,
  stripShowPrefix,
  cleanText,
} from '../utils/format';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import {
  SHOW_NOTES_TOPICS,
  extractShowNotesSnippet,
} from '../utils/showNotesFilter';
import {
  MoreHorizontal,
  Heart,
  FileText,
  Download,
  Check,
  CheckCircle2,
  Loader2,
  ListPlus,
  ListCheck,
} from 'lucide-react';
import { AnimatedPlayPauseIcon, SPRING_TAP, EASE_SNAPPY } from './MotionPrimitives';
import { triggerHaptic } from '../utils/haptics';

function HighlightedSnippet({
  snippet,
  highlight,
}: {
  snippet: string;
  highlight?: string;
}) {
  if (!highlight || !highlight.trim()) {
    return <span>{snippet}</span>;
  }
  const escaped = highlight.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = snippet.split(new RegExp(`(${escaped})`, 'gi'));
  return (
    <span>
      {parts.map((part, i) =>
        part.toLowerCase() === highlight.trim().toLowerCase() ? (
          <mark
            key={i}
            className="bg-[#FACC15]/20 text-[#FACC15] px-0.5 rounded font-semibold"
          >
            {part}
          </mark>
        ) : (
          part
        )
      )}
    </span>
  );
}

interface EpisodeCardProps {
  episode: Episode;
  artworkFallback?: string;
  isCurrent: boolean;
  isEpPlaying: boolean;
  isEpBuffering?: boolean;
  favorited: boolean;
  listened: boolean;
  isOffline: boolean;
  isDownloading: boolean;
  downloadProgress: number;
  isQueued?: boolean;
  selectedTopic: string;
  search: string;
  isFirst?: boolean;
  isLast?: boolean;
  isMenuOpen: boolean;
  openMenuUpward?: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onPlay: () => void;
  onWarmEpisode?: (episode: Episode) => void;
  onToggleQueue?: (episode: Episode) => void;
  onToggleListened?: (id: string) => void;
  onOpenEpisode: (episode: Episode) => void;
  onToggleFavorite: (id: string) => void;
  onDownloadOffline: (episode: Episode) => void;
}

export const EpisodeCard: React.FC<EpisodeCardProps> = React.memo(({
  episode,
  artworkFallback,
  isCurrent,
  isEpPlaying,
  isEpBuffering = false,
  favorited,
  listened,
  isOffline,
  isDownloading,
  downloadProgress,
  isQueued = false,
  selectedTopic,
  search,
  isFirst = false,
  isLast = false,
  isMenuOpen,
  openMenuUpward = false,
  onToggleMenu,
  onCloseMenu,
  onPlay,
  onWarmEpisode,
  onToggleQueue,
  onToggleListened,
  onOpenEpisode,
  onToggleFavorite,
  onDownloadOffline,
}) => {
  const isXButtonEp = episode.showId === 'x-button' || episode.id.startsWith('xb-');
  const currentTopicObj = SHOW_NOTES_TOPICS.find((t) => t.id === selectedTopic);
  const queryForSnippet =
    search.trim() || (selectedTopic !== 'all' && currentTopicObj?.keywords[0]) || '';
  const snippetData = extractShowNotesSnippet(episode.description, queryForSnippet);

  const hoverTimerRef = useRef<number | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const [swipeFeedback, setSwipeFeedback] = React.useState<string | null>(null);

  useEffect(() => {
    if (!isMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        onCloseMenu();
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [isMenuOpen, onCloseMenu]);

  const handlePointerEnter = () => {
    if (!onWarmEpisode || isCurrent) return;
    if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => {
      onWarmEpisode(episode);
      hoverTimerRef.current = null;
    }, 80);
  };

  const handlePointerLeave = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  const handleCardTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (!isCurrent) onWarmEpisode?.(episode);
    if (e.touches.length === 1) {
      swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  };

  const handleCardTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || !onToggleQueue || e.changedTouches.length === 0) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (dx > 75 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      onToggleQueue(episode);
      setSwipeFeedback(isQueued ? 'Removed from Up Next' : 'Added to Up Next');
      window.setTimeout(() => setSwipeFeedback(null), 1600);
    }
  };

  const cleanTitle = stripShowPrefix(episode.title);
  const cleanDescription = cleanText(episode.description || '');
  const formattedDate = episode.pubDate ? formatDate(episode.pubDate) : '';
  const compactDuration = formatCompactDuration(episode.duration, episode.durationSeconds);

  const inlineTag = episode.isBonus || episode.isSpecial
    ? 'SPECIAL'
    : episode.episodeNumber
    ? `EP ${episode.episodeNumber}`
    : null;

  const metaParts: string[] = [];
  if (formattedDate) metaParts.push(formattedDate);
  if (compactDuration) metaParts.push(compactDuration);
  if (listened) metaParts.push('Played');

  const cornerClass = `${isFirst ? 'rounded-t-2xl' : ''} ${isLast ? 'rounded-b-2xl' : ''}`;

  return (
    <motion.article
      whileTap={{ scale: isMenuOpen ? 1 : 0.985 }}
      transition={SPRING_TAP}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onTouchStart={handleCardTouchStart}
      onTouchEnd={handleCardTouchEnd}
      onFocus={() => !isCurrent && onWarmEpisode?.(episode)}
      className={`relative flex items-center gap-3.5 p-3 sm:p-3.5 hover:bg-[#19191C] active:bg-[#1E1E22] transition-colors select-none will-change-transform ${cornerClass} ${
        isMenuOpen ? 'z-30' : 'z-0'
      }`}
    >
      {/* Left: Compact Square Artwork */}
      <button
        type="button"
        onClick={() => onOpenEpisode(episode)}
        className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border border-[#242426] bg-[#0B0B0C] shrink-0 cursor-pointer"
        aria-label={`View details for ${cleanTitle}`}
      >
        <img
          src={getArtworkUrl(episode.imageUrl || artworkFallback)}
          alt={cleanTitle}
          className="w-full h-full object-cover"
          onError={handleImageError}
          referrerPolicy="no-referrer"
        />
      </button>

      {/* Middle: Title, 1-line Description & Plain Metadata */}
      <button
        type="button"
        onClick={() => onOpenEpisode(episode)}
        className="min-w-0 flex-1 text-left cursor-pointer"
      >
        {swipeFeedback && (
          <p className="text-[11px] font-semibold text-[#FACC15] mb-0.5">{swipeFeedback}</p>
        )}

        <h3
          className={`text-sm sm:text-[15px] font-bold tracking-tight truncate leading-snug ${
            isCurrent
              ? isXButtonEp
                ? 'text-[#EC4899]'
                : 'text-[#FACC15]'
              : 'text-white'
          }`}
          title={cleanTitle}
        >
          {cleanTitle}
        </h3>

        <p className="text-xs text-zinc-400 truncate mt-0.5">
          {snippetData.isMatched ? (
            <span className="text-zinc-300">
              <HighlightedSnippet
                snippet={snippetData.snippet}
                highlight={snippetData.matchedText || search}
              />
            </span>
          ) : (
            cleanDescription || 'Episode details'
          )}
        </p>

        <p className="text-[11px] text-zinc-500 mt-1 truncate tabular-nums">
          {inlineTag && (
            <>
              <span className="text-zinc-400 font-semibold">{inlineTag}</span>
              {metaParts.length > 0 && ' · '}
            </>
          )}
          {metaParts.join(' · ')}
        </p>
      </button>

      {/* Right: Single Play Button + Compact More (...) Menu */}
      <div className="flex items-center gap-1.5 shrink-0">
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_TAP}
          onClick={(e) => {
            e.stopPropagation();
            onPlay();
          }}
          aria-label={isEpPlaying ? `Pause ${cleanTitle}` : `Play ${cleanTitle}`}
          title={isEpBuffering ? 'Connecting...' : isEpPlaying ? 'Pause' : 'Play Episode'}
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer will-change-transform ${
            isCurrent
              ? isXButtonEp
                ? 'bg-[#EC4899] text-white'
                : 'bg-[#FACC15] text-black'
              : 'bg-white/10 hover:bg-white/15 text-white'
          }`}
        >
          <AnimatedPlayPauseIcon
            isPlaying={isEpPlaying}
            isBuffering={isEpBuffering}
            iconClassName="w-4 h-4"
          />
        </motion.button>

        {/* Compact More (...) Menu */}
        <div ref={menuContainerRef} className="relative" data-no-swipe="true">
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic(6);
              onToggleMenu();
            }}
            aria-label={`More options for ${cleanTitle}`}
            aria-expanded={isMenuOpen}
            aria-haspopup="menu"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              isMenuOpen
                ? 'bg-white/15 text-white'
                : 'text-zinc-400 hover:text-white hover:bg-white/10'
            }`}
          >
            <MoreHorizontal className="w-4 h-4" />
          </motion.button>

          <AnimatePresence>
            {isMenuOpen && (
              <motion.div
                role="menu"
                initial={{ opacity: 0, scale: 0.95, y: openMenuUpward ? 6 : -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: openMenuUpward ? 6 : -6 }}
                transition={{ duration: 0.16, ease: EASE_SNAPPY }}
                onClick={(e) => e.stopPropagation()}
                className={`absolute right-0 w-48 rounded-xl bg-[#141416] border border-[#242426] shadow-2xl py-1 z-40 divide-y divide-[#242426] ${
                  openMenuUpward ? 'bottom-full mb-1.5 origin-bottom-right' : 'top-full mt-1.5 origin-top-right'
                }`}
              >
                <div className="py-0.5">
                  {onToggleQueue && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        triggerHaptic(8);
                        onToggleQueue(episode);
                        onCloseMenu();
                      }}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-zinc-200 hover:bg-white/5 hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      {isQueued ? (
                        <ListCheck className="w-4 h-4 text-[#FACC15] shrink-0" />
                      ) : (
                        <ListPlus className="w-4 h-4 text-zinc-400 shrink-0" />
                      )}
                      <span>{isQueued ? 'Remove from Queue' : 'Add to Queue'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      triggerHaptic(8);
                      onToggleFavorite(episode.id);
                      onCloseMenu();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-zinc-200 hover:bg-white/5 hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <Heart
                      className={`w-4 h-4 shrink-0 ${
                        favorited ? 'fill-current text-[#FACC15]' : 'text-zinc-400'
                      }`}
                    />
                    <span>{favorited ? 'Remove Favourite' : 'Favourite'}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={isDownloading}
                    onClick={() => {
                      triggerHaptic(8);
                      onDownloadOffline(episode);
                      if (!isDownloading) onCloseMenu();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-zinc-200 hover:bg-white/5 hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isDownloading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#FACC15] shrink-0" />
                    ) : isOffline ? (
                      <CheckCircle2 className="w-4 h-4 text-[#FACC15] shrink-0" />
                    ) : (
                      <Download className="w-4 h-4 text-zinc-400 shrink-0" />
                    )}
                    <span className="tabular-nums">
                      {isDownloading
                        ? `Downloading ${downloadProgress}%`
                        : isOffline
                        ? 'Remove Download'
                        : 'Download Offline'}
                    </span>
                  </button>
                </div>

                <div className="py-0.5">
                  {onToggleListened && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        triggerHaptic(6);
                        onToggleListened(episode.id);
                        onCloseMenu();
                      }}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-zinc-200 hover:bg-white/5 hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Check
                        className={`w-4 h-4 shrink-0 ${
                          listened ? 'text-[#FACC15]' : 'text-zinc-400'
                        }`}
                      />
                      <span>{listened ? 'Mark as Unplayed' : 'Mark as Played'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      triggerHaptic(6);
                      onCloseMenu();
                      onOpenEpisode(episode);
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-zinc-200 hover:bg-white/5 hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-zinc-400 shrink-0" />
                    <span>Show Notes</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.article>
  );
});
