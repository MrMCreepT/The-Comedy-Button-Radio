import React, { useRef, useEffect, useState } from 'react';
import { motion, AnimatePresence, useMotionValue, animate } from 'motion/react';
import { Episode } from '../types';
import {
  formatDate,
  formatCompactDuration,
  stripShowPrefix,
  cleanText,
} from '../utils/format';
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
import {
  LiveEqualizer,
  SPRING_TAP,
  SPRING_PLAYFUL,
  EASE_SNAPPY,
} from './MotionPrimitives';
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
            className="bg-[#FFD400]/22 text-[#FFD400] px-0.5 rounded font-semibold"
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

const SWIPE_COMMIT_PX = 72;
const SWIPE_MAX_PX = 104;

interface EpisodeCardProps {
  episode: Episode;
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
  isMenuOpen: boolean;
  openMenuUpward?: boolean;
  enableLayout?: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onPlay: () => void;
  onWarmEpisode?: (episode: Episode) => void;
  onToggleQueue?: (episode: Episode) => void;
  onToggleListened?: (id: string) => void;
  onOpenEpisode: (episode: Episode) => void;
  onToggleFavorite: (id: string) => void;
  onDownloadOffline: (episode: Episode) => void;
  onShowToast?: (message: string, onUndo?: () => void) => void;
}

/**
 * Edge-to-edge Archive Episode Row with:
 * - Crisp fixed-width episode badge (#229 / SPEC) maximizing readable title width
 * - Whole-row tap to play (with active LiveEqualizer) + single spacious >=44x44px overflow trigger
 * - Elastic horizontal swipe-to-action physics (right -> Queue, left -> Save) with 72px commit threshold,
 *   icon scale pop (1 -> 1.25 -> 1), light haptic snap, crisp spring bounce-back, and undo toast.
 */
export const EpisodeCard: React.FC<EpisodeCardProps> = React.memo(({
  episode,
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
  isMenuOpen,
  openMenuUpward = false,
  enableLayout = false,
  onToggleMenu,
  onCloseMenu,
  onPlay,
  onWarmEpisode,
  onToggleQueue,
  onToggleListened,
  onOpenEpisode,
  onToggleFavorite,
  onDownloadOffline,
  onShowToast,
}) => {
  const currentTopicObj = SHOW_NOTES_TOPICS.find((t) => t.id === selectedTopic);
  const queryForSnippet =
    search.trim() || (selectedTopic !== 'all' && currentTopicObj?.keywords[0]) || '';
  const snippetData = extractShowNotesSnippet(episode.description, queryForSnippet);

  const hoverTimerRef = useRef<number | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  // Swipe-to-action pointer arbitration state
  const swipeX = useMotionValue(0);
  const [swipeDir, setSwipeDir] = useState<'none' | 'right' | 'left'>('none');
  const [commitArmed, setCommitArmed] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    locked: 'none' | 'horizontal' | 'vertical';
    startX: number;
    startY: number;
    pointerId: number | null;
    armed: boolean;
    didDrag: boolean;
  }>({
    active: false,
    locked: 'none',
    startX: 0,
    startY: 0,
    pointerId: null,
    armed: false,
    didDrag: false,
  });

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

  const cleanTitle = stripShowPrefix(episode.title);
  const cleanDescription = cleanText(episode.description || '');
  const formattedDate = episode.pubDate ? formatDate(episode.pubDate) : '';
  const compactDuration = formatCompactDuration(episode.duration, episode.durationSeconds);

  const badgeLabel = episode.episodeNumber
    ? `#${episode.episodeNumber}`
    : episode.isBonus || episode.isSpecial
    ? 'SPEC'
    : 'EP';

  const handleSwipePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isMenuOpen) return;
    if ((e.target as HTMLElement).closest('[data-no-swipe="true"]')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (!isCurrent) onWarmEpisode?.(episode);

    dragRef.current = {
      active: true,
      locked: 'none',
      startX: e.clientX,
      startY: e.clientY,
      pointerId: e.pointerId,
      armed: false,
      didDrag: false,
    };
  };

  const handleSwipePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;

    if (d.locked === 'none') {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        d.locked = 'vertical';
        return;
      }
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        d.locked = 'horizontal';
        d.didDrag = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } else {
        return;
      }
    }

    if (d.locked !== 'horizontal') return;

    // Apply elastic resistance beyond SWIPE_COMMIT_PX
    const sign = dx >= 0 ? 1 : -1;
    const absDx = Math.abs(dx);
    const resisted =
      absDx <= SWIPE_COMMIT_PX
        ? absDx
        : SWIPE_COMMIT_PX + (absDx - SWIPE_COMMIT_PX) * 0.28;
    const clamped = Math.min(SWIPE_MAX_PX, resisted) * sign;

    swipeX.set(clamped);
    setSwipeDir(sign > 0 ? 'right' : 'left');

    const nowArmed = absDx >= SWIPE_COMMIT_PX;
    if (nowArmed && !d.armed) {
      d.armed = true;
      setCommitArmed(true);
      triggerHaptic(10);
    } else if (!nowArmed && d.armed) {
      d.armed = false;
      setCommitArmed(false);
    }
  };

  const finishSwipe = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active) return;

    const wasHorizontal = d.locked === 'horizontal';
    const wasArmed = d.armed;
    const finalX = swipeX.get();

    if (d.pointerId !== null) {
      try {
        e.currentTarget.releasePointerCapture?.(d.pointerId);
      } catch {}
    }

    d.active = false;
    d.locked = 'none';
    d.pointerId = null;
    d.armed = false;

    if (wasHorizontal) {
      animate(swipeX, 0, {
        type: 'spring',
        stiffness: 430,
        damping: 34,
        onComplete: () => {
          setSwipeDir('none');
          setCommitArmed(false);
        },
      });

      if (wasArmed) {
        if (finalX > 0 && onToggleQueue) {
          const prevQueued = isQueued;
          onToggleQueue(episode);
          onShowToast?.(
            prevQueued ? `Removed ${badgeLabel} from Queue` : `Queued ${badgeLabel} · ${cleanTitle}`,
            () => onToggleQueue(episode)
          );
        } else if (finalX < 0) {
          const prevFav = favorited;
          onToggleFavorite(episode.id);
          onShowToast?.(
            prevFav ? `Removed ${badgeLabel} from Saved` : `Saved ${badgeLabel} to Liked`,
            () => onToggleFavorite(episode.id)
          );
        }
      }
    }
  };

  const handleRowClick = () => {
    if (dragRef.current.didDrag) {
      dragRef.current.didDrag = false;
      return;
    }
    onPlay();
  };

  const metaParts: string[] = [];
  if (formattedDate) metaParts.push(formattedDate);
  if (compactDuration) metaParts.push(compactDuration);
  if (listened) metaParts.push('Played');

  return (
    <motion.article
      layout={enableLayout ? 'position' : false}
      transition={SPRING_PLAYFUL}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      className={`episode-row-contain relative select-none ${
        isMenuOpen ? 'z-30 overflow-visible' : 'z-0 overflow-hidden'
      }`}
    >
      {/* Revealed Swipe-To-Action Backdrop */}
      {swipeDir !== 'none' && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 flex items-center px-5 pointer-events-none ${
            swipeDir === 'right'
              ? 'justify-start bg-[#FFD400] text-black'
              : 'justify-end bg-[#161616] text-[#FFD400]'
          }`}
        >
          <motion.div
            animate={commitArmed ? { scale: [1, 1.25, 1] } : { scale: 0.92 }}
            transition={{ duration: 0.22, ease: EASE_SNAPPY }}
            className="flex items-center gap-2 font-extrabold text-xs uppercase tracking-wider"
          >
            {swipeDir === 'right' ? (
              <>
                {isQueued ? <ListCheck className="w-5 h-5" /> : <ListPlus className="w-5 h-5" />}
                <span>{isQueued ? 'Unqueue' : 'Queue'}</span>
              </>
            ) : (
              <>
                <span>{favorited ? 'Unsave' : 'Save'}</span>
                <Heart className={`w-5 h-5 ${favorited ? 'fill-current' : ''}`} />
              </>
            )}
          </motion.div>
        </div>
      )}

      {/* Draggable Foreground Row */}
      <motion.div
        style={{ x: swipeX }}
        onPointerDown={handleSwipePointerDown}
        onPointerMove={handleSwipePointerMove}
        onPointerUp={finishSwipe}
        onPointerCancel={finishSwipe}
        className="relative flex items-center gap-3 pl-4 pr-8 sm:pr-4 py-3 bg-black hover:bg-[#0E0E0E] active:bg-[#161616] transition-colors touch-pan-y will-change-transform"
      >
        {/* Whole-Row Tap Target to Play */}
        <button
          type="button"
          onClick={handleRowClick}
          className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD400] rounded-lg"
          aria-label={isEpPlaying ? `Pause ${cleanTitle}` : `Play ${cleanTitle}`}
        >
          {/* Crisp Fixed-Width Episode Badge (replaces square logo thumbnail) */}
          <div
            className={`w-[50px] h-[44px] mt-0.5 rounded-lg border flex flex-col items-center justify-center shrink-0 font-mono-numbers ${
              isCurrent
                ? 'bg-[#FFD400]/14 border-[#FFD400] text-[#FFD400]'
                : 'bg-[#0E0E0E] border-[#1F1F22] text-neutral-300'
            }`}
          >
            {isEpBuffering ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#FFD400]" />
            ) : isEpPlaying ? (
              <LiveEqualizer isPlaying={true} colorClass="bg-[#FFD400]" size="sm" />
            ) : (
              <span className="text-xs font-extrabold tracking-tight">{badgeLabel}</span>
            )}
          </div>

          {/* Full-Width Readable Title, Description & Metadata */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h3
                className={`text-[15px] font-bold tracking-tight leading-snug line-clamp-2 ${
                  isCurrent ? 'text-[#FFD400]' : listened ? 'text-neutral-400' : 'text-white'
                }`}
              >
                {cleanTitle}
              </h3>
            </div>

            <p className="text-xs text-neutral-400 line-clamp-1 mt-0.5">
              {snippetData.isMatched ? (
                <span className="text-neutral-300">
                  <HighlightedSnippet
                    snippet={snippetData.snippet}
                    highlight={snippetData.matchedText || search}
                  />
                </span>
              ) : (
                cleanDescription || 'Episode details'
              )}
            </p>

            <div className="flex items-center gap-2 text-[11px] text-neutral-500 mt-1 tabular-nums">
              <span className="truncate">{metaParts.join(' · ')}</span>
              {favorited && <Heart className="w-3 h-3 text-[#FFD400] fill-current shrink-0" />}
              {isQueued && <ListCheck className="w-3 h-3 text-[#FFD400] shrink-0" />}
              {isOffline && <CheckCircle2 className="w-3 h-3 text-neutral-300 shrink-0" />}
            </div>
          </div>
        </button>

        {/* Single Spacious Overflow Trigger (>= 44x44px hit target) */}
        <div ref={menuContainerRef} className="relative shrink-0" data-no-swipe="true">
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            transition={SPRING_TAP}
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic(6);
              onToggleMenu();
            }}
            aria-label={`More options for ${cleanTitle}`}
            aria-expanded={isMenuOpen}
            aria-haspopup="menu"
            className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              isMenuOpen
                ? 'bg-[#161616] text-white border border-[#2A2A2E]'
                : 'text-neutral-400 hover:text-white hover:bg-[#161616]'
            }`}
          >
            <MoreHorizontal className="w-5 h-5" />
          </motion.button>

          <AnimatePresence>
            {isMenuOpen && (
              <motion.div
                role="menu"
                initial={{ opacity: 0, scale: 0.95, y: openMenuUpward ? 6 : -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: openMenuUpward ? 6 : -6 }}
                transition={{ duration: 0.14, ease: EASE_SNAPPY }}
                onClick={(e) => e.stopPropagation()}
                className={`absolute right-0 w-52 rounded-xl bg-[#0E0E0E] border border-[#242428] shadow-2xl py-1 z-50 divide-y divide-[#1F1F22] ${
                  openMenuUpward
                    ? 'bottom-full mb-1.5 origin-bottom-right'
                    : 'top-full mt-1.5 origin-top-right'
                }`}
              >
                <div className="py-0.5">
                  {onToggleQueue && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        triggerHaptic(8);
                        const prevQueued = isQueued;
                        onToggleQueue(episode);
                        onCloseMenu();
                        onShowToast?.(
                          prevQueued ? `Removed ${badgeLabel} from Queue` : `Queued ${badgeLabel}`,
                          () => onToggleQueue(episode)
                        );
                      }}
                      className="w-full min-h-[44px] px-3.5 text-left text-xs font-semibold text-neutral-200 hover:bg-[#161616] hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      {isQueued ? (
                        <ListCheck className="w-4 h-4 text-[#FFD400] shrink-0" />
                      ) : (
                        <ListPlus className="w-4 h-4 text-neutral-400 shrink-0" />
                      )}
                      <span>{isQueued ? 'Remove from Queue' : 'Add to Queue'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      triggerHaptic(8);
                      const prevFav = favorited;
                      onToggleFavorite(episode.id);
                      onCloseMenu();
                      onShowToast?.(
                        prevFav ? `Removed ${badgeLabel} from Saved` : `Saved ${badgeLabel} to Liked`,
                        () => onToggleFavorite(episode.id)
                      );
                    }}
                    className="w-full min-h-[44px] px-3.5 text-left text-xs font-semibold text-neutral-200 hover:bg-[#161616] hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <Heart
                      className={`w-4 h-4 shrink-0 ${
                        favorited ? 'fill-current text-[#FFD400]' : 'text-neutral-400'
                      }`}
                    />
                    <span>{favorited ? 'Remove from Saved' : 'Save Episode'}</span>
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
                    className="w-full min-h-[44px] px-3.5 text-left text-xs font-semibold text-neutral-200 hover:bg-[#161616] hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isDownloading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#FFD400] shrink-0" />
                    ) : isOffline ? (
                      <CheckCircle2 className="w-4 h-4 text-[#FFD400] shrink-0" />
                    ) : (
                      <Download className="w-4 h-4 text-neutral-400 shrink-0" />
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
                      className="w-full min-h-[44px] px-3.5 text-left text-xs font-semibold text-neutral-200 hover:bg-[#161616] hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Check
                        className={`w-4 h-4 shrink-0 ${
                          listened ? 'text-[#FFD400]' : 'text-neutral-400'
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
                    className="w-full min-h-[44px] px-3.5 text-left text-xs font-semibold text-neutral-200 hover:bg-[#161616] hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-neutral-400 shrink-0" />
                    <span>Show Notes</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.article>
  );
});
