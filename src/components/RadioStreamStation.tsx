import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Episode, LiveTimelineStatus, PodcastMeta } from '../types';
import { useAudio } from '../context/AudioContext';
import { getStreamTimeline } from '../services/api';
import {
  formatDate,
  formatSeconds,
  stripShowPrefix,
  formatCompactDuration,
  cleanText,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { ContinueListeningRail } from './ContinueListeningRail';
import {
  LiveEqualizer,
  SLIDE_TRANSITION,
  SPRING_PILL,
  SPRING_TAP,
} from './MotionPrimitives';
import { PWAInstallButton } from './PWAInstallButton';
import { Search, Music, Shuffle, Play, FileText, Radio } from 'lucide-react';

interface RadioStreamStationProps {
  meta?: PodcastMeta | null;
  episodes?: Episode[];
  onOpenEpisode?: (episode: Episode) => void;
  onOpenPlayer?: () => void;
  onOpenSearch?: () => void;
  onOpenIntro?: () => void;
  onOpenQueueSheet?: (tab: 'queue' | 'moments') => void;
  onPlayShuffle?: () => void;
  hasMiniPlayer?: boolean;
}

const COMEDY_BUTTON_HOSTS = [
  { name: 'Brian Altano', initial: 'BA', accent: '#FFD400' },
  { name: 'Scott Bromley', initial: 'SB', accent: '#FFFFFF' },
  { name: 'Ryan Scott', initial: 'RS', accent: '#A3A3A3' },
  { name: 'Max Scoville', initial: 'MS', accent: '#FFD400' },
  { name: 'Anthony Gallegos', initial: 'AG', accent: '#FFFFFF' },
  { name: 'Kristin Van De Yar', initial: 'KV', accent: '#A3A3A3' },
];

type ScheduleCategory = 'upcoming' | 'played' | 'recent';
const SCHEDULE_ORDER: ScheduleCategory[] = ['upcoming', 'played', 'recent'];

/**
 * Thumb-First Live Radio & Schedule View
 * - Lean yellow "On Air" banner without duplicate pause button when mini-player already controls it
 * - Horizontal swipe across schedule area (Up Next / Just Played / Latest) with animated underline
 * - Crisp fixed-width episode badges (#207, #186, SPEC, LIVE) replacing repeated logo thumbnails
 * - One-thumb lower floating Search + Shuffle action bar directly above the mini-player / nav
 */
export const RadioStreamStation: React.FC<RadioStreamStationProps> = ({
  meta,
  episodes = [],
  onOpenEpisode,
  onOpenPlayer,
  onOpenSearch,
  onOpenIntro,
  onOpenQueueSheet,
  onPlayShuffle,
  hasMiniPlayer = false,
}) => {
  const {
    currentEpisode,
    isPlaying,
    isBuffering,
    playEpisode,
    preloadEpisode,
    warmEpisode,
    togglePlay,
    setOnEndedCallback,
  } = useAudio();

  const [timeline, setTimeline] = useState<LiveTimelineStatus | null>(null);
  const [liveOffsetSeconds, setLiveOffsetSeconds] = useState(0);
  const [liveRemainingSeconds, setLiveRemainingSeconds] = useState(0);
  const [activeCategory, setActiveCategory] = useState<ScheduleCategory>('upcoming');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);

  // Horizontal swipe gesture state with directional lock
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleSelectCategory = useCallback(
    (next: ScheduleCategory) => {
      if (next === activeCategory) return;
      setTabDirection(SCHEDULE_ORDER.indexOf(next) > SCHEDULE_ORDER.indexOf(activeCategory) ? 1 : -1);
      triggerHaptic(8);
      setActiveCategory(next);
    },
    [activeCategory]
  );

  const loadTimeline = useCallback(async () => {
    try {
      const data = await getStreamTimeline();
      setTimeline(data);
      if (data?.onAir) {
        setLiveOffsetSeconds(data.onAir.currentOffsetSeconds);
        setLiveRemainingSeconds(data.onAir.remainingSeconds);
        if (data.onAir.episode) {
          preloadEpisode(data.onAir.episode, data.onAir.currentOffsetSeconds);
        }
        if (data.upNext?.[0]?.episode) {
          warmEpisode(data.upNext[0].episode, 0, 'metadata');
        }
      }
    } catch (err) {
      console.error('Failed to load live radio timeline:', err);
    }
  }, [preloadEpisode, warmEpisode]);

  useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

  useEffect(() => {
    const ticker = setInterval(() => {
      setLiveOffsetSeconds((prev) => prev + 1);
      setLiveRemainingSeconds((prev) => {
        if (prev <= 1) {
          loadTimeline();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(ticker);
  }, [loadTimeline]);

  useEffect(() => {
    setOnEndedCallback(() => {
      loadTimeline();
    });
    return () => {
      setOnEndedCallback(null);
    };
  }, [setOnEndedCallback, loadTimeline]);

  const onAirEpisode = timeline?.onAir?.episode;
  const isTunedToOnAir = Boolean(onAirEpisode && currentEpisode?.id === onAirEpisode.id);
  const isPlayingCurrentBroadcast = Boolean(isTunedToOnAir && isPlaying);

  const handleTuneInLive = () => {
    if (!onAirEpisode) return;
    triggerHaptic(12);

    const validOffset =
      typeof liveOffsetSeconds === 'number' && !isNaN(liveOffsetSeconds) && isFinite(liveOffsetSeconds)
        ? Math.max(0, liveOffsetSeconds)
        : 0;

    if (isTunedToOnAir) {
      onOpenPlayer?.();
    } else {
      playEpisode(onAirEpisode, validOffset, 'radio');
    }
  };

  const handleScheduleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleScheduleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || e.changedTouches.length === 0) return;

    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    // Directional lock: horizontal swipe must dominate vertical scroll by 1.5x and exceed 52px
    if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      const currentIdx = SCHEDULE_ORDER.indexOf(activeCategory);
      if (dx < 0 && currentIdx < SCHEDULE_ORDER.length - 1) {
        handleSelectCategory(SCHEDULE_ORDER[currentIdx + 1]);
      } else if (dx > 0 && currentIdx > 0) {
        handleSelectCategory(SCHEDULE_ORDER[currentIdx - 1]);
      }
    }
  };

  const upcomingEpisodes = timeline?.upNext || [];
  const justPlayedEpisodes = timeline?.justPlayed || [];
  const totalCount = meta?.totalEpisodes || episodes.length || 562;
  const hostLine = 'Brian, Scott, Anthony, Ryan & Max';

  const displayedRows =
    activeCategory === 'recent'
      ? episodes.slice(0, 10).map((ep, idx) => ({
          episode: ep,
          slotLabel: idx === 0 ? 'Latest' : formatDate(ep.pubDate),
          durationLabel: formatCompactDuration(ep.duration, ep.durationSeconds),
        }))
      : activeCategory === 'played'
      ? justPlayedEpisodes.slice(0, 10).map((slot, idx) => ({
          episode: slot.episode,
          slotLabel: idx === 0 ? 'Just Played' : slot.formattedAirTime || 'Earlier',
          durationLabel: formatCompactDuration(
            slot.episode.duration,
            slot.durationSeconds || slot.episode.durationSeconds
          ),
        }))
      : upcomingEpisodes.slice(0, 10).map((slot, idx) => ({
          episode: slot.episode,
          slotLabel:
            idx === 0
              ? 'Up Next'
              : slot.formattedAirTime || `In ${Math.round((slot.startsInSeconds || 0) / 60)}m`,
          durationLabel: formatCompactDuration(
            slot.episode.duration,
            slot.durationSeconds || slot.episode.durationSeconds
          ),
        }));

  return (
    <div className="w-full space-y-5 select-none pb-16">
      {/* 1. Station Brand Header: Clean & Uncluttered (Intro tucked, Search moved to thumb zone) */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-0">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white truncate">
            {meta?.title || 'The Comedy Button'}
          </h1>
          <p className="text-xs font-medium text-neutral-400 tabular-nums truncate mt-0.5">
            24/7 Live · {totalCount} Episodes
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          {onOpenIntro && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              onClick={() => {
                triggerHaptic(8);
                onOpenIntro();
              }}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#0E0E0E] hover:bg-[#161616] border border-[#1F1F22] text-neutral-300 hover:text-white inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap will-change-transform"
              title="Play Opening Theme Intro"
              aria-label="Play Opening Theme Intro"
            >
              <Music className="w-3.5 h-3.5 text-[#FFD400]" />
              <span>Intro</span>
            </motion.button>
          )}
        </div>
      </div>

      {/* 2. Contextual Live Status Strip:
          - Already tuned in (mini-player at bottom already controls it): lean 1-line status bar
          - Not tuned in yet (idle or listening to Archive): compact yellow 1-tap Tune In strip */}
      <div className="px-4 sm:px-0">
        {isTunedToOnAir ? (
          <div className="w-full rounded-xl px-3.5 py-2.5 bg-[#0E0E0E] border border-[#1F1F22] flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 min-w-0">
              <LiveEqualizer
                isPlaying={isPlayingCurrentBroadcast && !isBuffering}
                colorClass="bg-[#FFD400]"
                size="xs"
                className="shrink-0"
              />
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#FFD400] shrink-0">
                Live On Air
              </span>
              {onAirEpisode?.episodeNumber && (
                <span className="text-xs font-semibold text-neutral-400 truncate font-mono-numbers">
                  · #{onAirEpisode.episodeNumber}
                </span>
              )}
            </div>
            <span className="text-xs font-semibold tabular-nums text-neutral-400 shrink-0">
              Next in {formatSeconds(liveRemainingSeconds)}
            </span>
          </div>
        ) : (
          <motion.button
            type="button"
            whileTap={{ scale: 0.985 }}
            transition={SPRING_TAP}
            onClick={handleTuneInLive}
            disabled={!onAirEpisode}
            aria-label={
              onAirEpisode
                ? `Tune in live to ${stripShowPrefix(onAirEpisode.title)}`
                : 'Loading live broadcast'
            }
            className="w-full rounded-xl px-3.5 py-2.5 bg-[#FFD400] text-black flex items-center justify-between gap-3 text-left cursor-pointer will-change-transform"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider">
                <Radio className="w-3.5 h-3.5 shrink-0" />
                <span>Live On Air</span>
                <span className="text-black/65 font-bold tabular-nums">
                  · Next in {formatSeconds(liveRemainingSeconds)}
                </span>
              </div>
              <p className="text-sm font-extrabold tracking-tight truncate mt-0.5">
                {onAirEpisode
                  ? `${onAirEpisode.episodeNumber ? `#${onAirEpisode.episodeNumber} · ` : ''}${stripShowPrefix(onAirEpisode.title)}`
                  : 'Loading live broadcast...'}
              </p>
            </div>
            <span className="min-h-[40px] px-3.5 rounded-lg bg-black text-[#FFD400] inline-flex items-center gap-1.5 text-xs font-extrabold tracking-tight shrink-0">
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Tune In</span>
            </span>
          </motion.button>
        )}
      </div>

      {/* Continue Listening & Quick Library Shelf */}
      <div className="px-4 sm:px-0">
        <ContinueListeningRail
          episodes={episodes}
          onOpenPlayer={() => onOpenPlayer?.()}
          onOpenQueueSheet={(tab) => onOpenQueueSheet?.(tab)}
        />
      </div>

      {/* 3. Swipeable Schedule Sub-Navigation with Animated Active Underline */}
      <div className="space-y-0">
        <div
          role="tablist"
          aria-label="Broadcast Schedule Views"
          className="flex items-center gap-6 px-4 sm:px-0 border-b border-[#1F1F22] text-sm font-semibold overflow-x-auto no-scrollbar"
        >
          {(
            [
              { id: 'upcoming', label: 'Up Next' },
              { id: 'played', label: 'Just Played' },
              { id: 'recent', label: 'Latest' },
            ] as const
          ).map((tab) => {
            const isActive = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectCategory(tab.id)}
                className={`min-h-[44px] pb-2.5 pt-1 cursor-pointer transition-colors relative shrink-0 whitespace-nowrap ${
                  isActive ? 'text-white' : 'text-neutral-500 hover:text-neutral-300'
                }`}
              >
                <span>{tab.label}</span>
                {isActive && (
                  <motion.span
                    layoutId="radio-subnav-underline"
                    transition={SPRING_PILL}
                    className="absolute bottom-0 inset-x-0 h-[2px] rounded-full bg-[#FFD400] will-change-transform"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* 4. Horizontal Swipeable Schedule List — Fixed-Width Episode Badges + Full-Width 2-Line Previews */}
        <div
          onTouchStart={handleScheduleTouchStart}
          onTouchEnd={handleScheduleTouchEnd}
          className="touch-pan-y overflow-x-hidden"
        >
          <AnimatePresence mode="wait" initial={false} custom={tabDirection}>
            <motion.div
              key={activeCategory}
              custom={tabDirection}
              initial={{ opacity: 0, x: tabDirection * 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: tabDirection * -24 }}
              transition={SLIDE_TRANSITION}
              className="border-b border-[#1F1F22] divide-y divide-[#1F1F22] bg-black will-change-transform"
            >
              {displayedRows.map(({ episode, slotLabel, durationLabel }, idx) => {
                const isRowCurrent = currentEpisode?.id === episode.id;
                const isRowPlaying = isRowCurrent && isPlaying;
                const isRowOnAir = onAirEpisode?.id === episode.id;
                const cleanDesc = cleanText(episode.description || '');
                const cleanTitle = stripShowPrefix(episode.title);

                const badgeText = isRowOnAir
                  ? 'LIVE'
                  : episode.episodeNumber
                  ? `#${episode.episodeNumber}`
                  : episode.isSpecial || episode.isBonus
                  ? 'SPEC'
                  : 'EP';

                return (
                  <div
                    key={`${episode.id}-${idx}`}
                    onPointerEnter={() => !isRowCurrent && warmEpisode(episode, 0, 'auto')}
                    onTouchStart={() => !isRowCurrent && warmEpisode(episode, 0, 'auto')}
                    className="flex items-start gap-3 px-4 sm:px-3 py-3.5 hover:bg-[#0E0E0E] active:bg-[#161616] transition-colors"
                  >
                    {/* Whole-Row Tap Target (Badge + Full-Width Title & 2-Line Show Notes) */}
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(10);
                        if (isRowCurrent) {
                          togglePlay();
                        } else {
                          playEpisode(episode, 0, 'archive');
                        }
                      }}
                      className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {/* Fixed-Width Crisp Episode Badge */}
                      <div
                        className={`w-[52px] h-[44px] mt-0.5 rounded-lg border flex flex-col items-center justify-center shrink-0 font-mono-numbers ${
                          isRowCurrent
                            ? 'bg-[#FFD400]/14 border-[#FFD400] text-[#FFD400]'
                            : isRowOnAir
                            ? 'bg-[#FFD400] border-[#FFD400] text-black'
                            : 'bg-[#0E0E0E] border-[#1F1F22] text-neutral-300'
                        }`}
                      >
                        {isRowPlaying ? (
                          <LiveEqualizer
                            isPlaying={!isBuffering}
                            colorClass={isRowOnAir && !isRowCurrent ? 'bg-black' : 'bg-[#FFD400]'}
                            size="sm"
                          />
                        ) : (
                          <span className="text-xs font-extrabold tracking-tight">
                            {badgeText}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-400">
                          <span className="font-semibold tabular-nums text-[#FFD400]">
                            {slotLabel}
                          </span>
                          {durationLabel && (
                            <>
                              <span>·</span>
                              <span className="tabular-nums">{durationLabel}</span>
                            </>
                          )}
                        </div>

                        <h3
                          className={`text-[15px] font-bold tracking-tight leading-snug line-clamp-1 mt-0.5 ${
                            isRowCurrent ? 'text-[#FFD400]' : 'text-white'
                          }`}
                        >
                          {cleanTitle}
                        </h3>

                        {cleanDesc && (
                          <p className="text-xs text-neutral-400 leading-relaxed line-clamp-2 mt-1">
                            {cleanDesc}
                          </p>
                        )}
                      </div>
                    </button>

                    {/* Spacious 44x44 Show Notes Trigger */}
                    {onOpenEpisode && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        transition={SPRING_TAP}
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerHaptic(6);
                          onOpenEpisode(episode);
                        }}
                        className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-neutral-400 hover:text-white hover:bg-[#161616] flex items-center justify-center shrink-0 cursor-pointer will-change-transform"
                        aria-label={`Show notes for ${cleanTitle}`}
                        title="Show Notes"
                      >
                        <FileText className="w-4 h-4" />
                      </motion.button>
                    )}
                  </div>
                );
              })}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* 5. Hosts Strip */}
      <section className="pt-1 space-y-2.5 px-4 sm:px-0">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
          Hosts
        </h2>
        <div className="flex items-center gap-3.5 overflow-x-auto no-scrollbar py-1">
          {COMEDY_BUTTON_HOSTS.map((host) => (
            <div key={host.name} className="flex flex-col items-center gap-1.5 shrink-0">
              <div
                className="w-11 h-11 rounded-full flex items-center justify-center font-bold text-xs bg-[#0E0E0E] border border-[#1F1F22]"
                style={{ color: host.accent }}
              >
                {host.initial}
              </div>
              <span className="text-[11px] font-medium text-neutral-400 truncate max-w-[72px] text-center">
                {host.name.split(' ')[0]}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Lower Thumb-Zone Floating Action Bar (One-Thumb Search + Contextual Shuffle) */}
      <div
        className={`fixed inset-x-0 z-30 px-4 pointer-events-none transition-transform ${
          hasMiniPlayer
            ? 'bottom-[calc(134px+env(safe-area-inset-bottom))]'
            : 'bottom-[calc(76px+env(safe-area-inset-bottom))]'
        }`}
      >
        <div className="max-w-4xl mx-auto flex items-center gap-2 pointer-events-auto">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={SPRING_TAP}
            onClick={() => {
              triggerHaptic(8);
              onOpenSearch?.();
            }}
            className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#0A0A0A]/94 border border-[#242428] hover:border-[#34343A] text-neutral-300 hover:text-white flex items-center gap-2.5 text-xs font-semibold cursor-pointer shadow-lg will-change-transform"
            aria-label="Search Archive"
          >
            <Search className="w-4 h-4 text-[#FFD400] shrink-0" />
            <span className="truncate">Search {totalCount} episodes...</span>
          </motion.button>

          {onPlayShuffle && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              onClick={() => {
                triggerHaptic(12);
                onPlayShuffle();
              }}
              className="min-h-[46px] px-4 rounded-xl bg-[#FFD400] hover:bg-[#EAB308] text-black inline-flex items-center gap-1.5 text-xs font-extrabold tracking-tight cursor-pointer shrink-0 shadow-lg will-change-transform"
              aria-label="Shuffle random episode"
            >
              <Shuffle className="w-4 h-4 stroke-[2.5]" />
              <span>Shuffle</span>
            </motion.button>
          )}
        </div>
      </div>
    </div>
  );
};
