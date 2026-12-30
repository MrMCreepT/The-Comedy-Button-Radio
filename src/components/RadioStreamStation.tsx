import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Episode, LiveTimelineStatus, PodcastMeta, ShowId } from '../types';
import { useAudio } from '../context/AudioContext';
import { useCast } from '../context/CastContext';
import { getStreamTimeline } from '../services/api';
import {
  formatDate,
  formatSeconds,
  stripShowPrefix,
  formatCompactDuration,
} from '../utils/format';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import { triggerHaptic } from '../utils/haptics';
import { ContinueListeningRail } from './ContinueListeningRail';
import {
  AnimatedPlayPauseIcon,
  LiveEqualizer,
  SLIDE_TRANSITION,
  SPRING_PILL,
  SPRING_TAP,
} from './MotionPrimitives';
import { PWAInstallButton } from './PWAInstallButton';
import {
  Search,
  Youtube,
  ExternalLink,
  Music,
} from 'lucide-react';

interface RadioStreamStationProps {
  showId: ShowId;
  meta?: PodcastMeta | null;
  episodes?: Episode[];
  episodesByShow?: Record<ShowId, Episode[]>;
  onOpenEpisode?: (episode: Episode) => void;
  onOpenPlayer?: () => void;
  onOpenSearch?: () => void;
  onOpenIntro?: () => void;
  onOpenQueueSheet?: (tab: 'queue' | 'moments') => void;
}

const COMEDY_BUTTON_HOSTS = [
  { name: 'Brian Altano', initial: 'BA', accent: '#FACC15' },
  { name: 'Scott Bromley', initial: 'SB', accent: '#FFFFFF' },
  { name: 'Ryan Scott', initial: 'RS', accent: '#A3A3A3' },
  { name: 'Max Scoville', initial: 'MS', accent: '#FACC15' },
  { name: 'Anthony Gallegos', initial: 'AG', accent: '#FFFFFF' },
  { name: 'Kristin Van De Yar', initial: 'KV', accent: '#A3A3A3' },
];

const X_BUTTON_HOSTS = [
  { name: 'Brian Altano', initial: 'BA', accent: '#EC4899' },
  { name: 'Max Scoville', initial: 'MS', accent: '#FFFFFF' },
  { name: 'Seth Macy', initial: 'SM', accent: '#A3A3A3' },
];

/**
 * Native Radio & Schedule View
 * Compact live hero card, scannable horizontal schedule rows, clean #000000 / #141416 surfaces.
 */
export const RadioStreamStation: React.FC<RadioStreamStationProps> = ({
  showId,
  meta,
  episodes = [],
  episodesByShow,
  onOpenEpisode,
  onOpenPlayer,
  onOpenSearch,
  onOpenIntro,
  onOpenQueueSheet,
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

  const { openCastModal } = useCast();

  const isXButton = showId === 'x-button';
  const [timeline, setTimeline] = useState<LiveTimelineStatus | null>(null);
  const [liveOffsetSeconds, setLiveOffsetSeconds] = useState(0);
  const [liveRemainingSeconds, setLiveRemainingSeconds] = useState(0);
  const [activeCategory, setActiveCategory] = useState<'upcoming' | 'played' | 'recent'>('upcoming');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);

  const handleSelectCategory = (next: 'upcoming' | 'played' | 'recent') => {
    if (next === activeCategory) return;
    const order: Array<'upcoming' | 'played' | 'recent'> = ['upcoming', 'played', 'recent'];
    setTabDirection(order.indexOf(next) > order.indexOf(activeCategory) ? 1 : -1);
    triggerHaptic(8);
    setActiveCategory(next);
  };

  const loadTimeline = useCallback(async () => {
    try {
      const data = await getStreamTimeline(showId);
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
      console.error(`Failed to load ${showId} timeline:`, err);
    }
  }, [showId, preloadEpisode, warmEpisode]);

  useEffect(() => {
    setTimeline(null);
    setActiveCategory('upcoming');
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
  const isPlayingCurrentBroadcast = Boolean(
    onAirEpisode && currentEpisode?.id === onAirEpisode.id && isPlaying
  );

  const handleTuneInLive = () => {
    if (!onAirEpisode) return;
    triggerHaptic(12);

    const validOffset =
      typeof liveOffsetSeconds === 'number' && !isNaN(liveOffsetSeconds) && isFinite(liveOffsetSeconds)
        ? Math.max(0, liveOffsetSeconds)
        : 0;

    if (isPlayingCurrentBroadcast) {
      togglePlay();
    } else {
      playEpisode(onAirEpisode, validOffset, 'radio');
    }
  };

  const upcomingEpisodes = timeline?.upNext || [];
  const justPlayedEpisodes = timeline?.justPlayed || [];
  const hosts = isXButton ? X_BUTTON_HOSTS : COMEDY_BUTTON_HOSTS;
  const totalCount = meta?.totalEpisodes || episodes.length || (isXButton ? 5 : 562);
  const hostLine = isXButton
    ? 'Brian Altano, Max Scoville & Seth Macy'
    : 'Brian Altano, Scott Bromley, Anthony Gallegos, Ryan Scott & Max Scoville';

  const displayedRows =
    activeCategory === 'recent'
      ? episodes.slice(0, 8).map((ep, idx) => ({
          episode: ep,
          slotLabel: idx === 0 ? 'Latest' : formatDate(ep.pubDate),
          durationLabel: formatCompactDuration(ep.duration, ep.durationSeconds),
        }))
      : activeCategory === 'played'
      ? justPlayedEpisodes.slice(0, 8).map((slot, idx) => ({
          episode: slot.episode,
          slotLabel: idx === 0 ? 'Just Played' : slot.formattedAirTime || 'Earlier',
          durationLabel: formatCompactDuration(
            slot.episode.duration,
            slot.durationSeconds || slot.episode.durationSeconds
          ),
        }))
      : upcomingEpisodes.slice(0, 8).map((slot, idx) => ({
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
    <div className="w-full space-y-5 select-none">
      {/* 1. Compact Station Meta & Actions Bar (no repeated show title below top switcher) */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs sm:text-sm font-medium text-neutral-400 tabular-nums truncate">
          24/7 Live · {totalCount} Episodes
        </p>

        {/* Right Header Actions — Unified Yellow + White/Grey palette */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton accentColor={isXButton ? 'pink' : 'yellow'} />
          {!isXButton && onOpenIntro && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              onClick={() => {
                triggerHaptic(8);
                onOpenIntro();
              }}
              className="h-9 px-3 rounded-full bg-black hover:bg-[#0A0A0A] border border-[#1F1F22] text-neutral-200 hover:text-white inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap will-change-transform"
              title="Play Opening Theme Intro"
              aria-label="Play Opening Theme Intro"
            >
              <Music className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>Intro</span>
            </motion.button>
          )}
          {isXButton && (
            <motion.a
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              href="https://youtube.com/@xbuttonshow"
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-3 rounded-full bg-black hover:bg-[#0A0A0A] border border-[#1F1F22] text-neutral-200 hover:text-white inline-flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap will-change-transform"
              title="Watch The X Button on YouTube"
              aria-label="Watch The X Button on YouTube"
            >
              <Youtube className="w-3.5 h-3.5 text-[#EC4899]" />
              <span>YouTube</span>
            </motion.a>
          )}
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={() => {
              triggerHaptic(8);
              onOpenSearch ? onOpenSearch() : openCastModal();
            }}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer will-change-transform ${
              isXButton
                ? 'bg-[#EC4899] hover:bg-[#DB2777] text-white'
                : 'bg-[#FACC15] hover:bg-[#EAB308] text-black'
            }`}
            title="Search Episodes"
            aria-label="Search Episodes"
          >
            <Search className="w-4 h-4 stroke-[2.5]" />
          </motion.button>
        </div>
      </div>

      {/* 2. Compact "Live Now Playing" Hero Card — flat solid color, zero glow, zero starburst */}
      <div
        className={`w-full rounded-2xl p-4 sm:p-5 ${
          isXButton ? 'bg-[#EC4899] text-white' : 'bg-[#FACC15] text-black'
        }`}
      >
        {/* Single clean live equaliser indicator + countdown row */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-black/10">
          <div className="inline-flex items-center gap-2">
            <LiveEqualizer
              isPlaying={isPlayingCurrentBroadcast && !isBuffering}
              colorClass={isXButton ? 'bg-white' : 'bg-black'}
              size="sm"
            />
            <span className="text-xs font-bold uppercase tracking-wide">
              Live On Air
            </span>
          </div>
          <span
            className={`text-xs font-semibold tabular-nums ${
              isXButton ? 'text-white/85' : 'text-black/75'
            }`}
          >
            Next in {formatSeconds(liveRemainingSeconds)}
          </span>
        </div>

        {/* Tightly aligned Episode Title, Cast List & Play/Pause Button */}
        <div className="pt-3.5 flex items-center justify-between gap-4">
          <div
            className="min-w-0 flex-1 cursor-pointer"
            onClick={() => {
              if (onAirEpisode && currentEpisode?.id !== onAirEpisode.id) {
                handleTuneInLive();
              }
              onOpenPlayer?.();
            }}
          >
            <h2
              className={`text-lg sm:text-2xl font-extrabold tracking-tight leading-snug line-clamp-2 ${
                isXButton ? 'text-white' : 'text-black'
              }`}
            >
              {onAirEpisode ? stripShowPrefix(onAirEpisode.title) : 'Loading live broadcast...'}
            </h2>
            <p
              className={`text-xs sm:text-sm font-medium mt-1 line-clamp-1 ${
                isXButton ? 'text-white/85' : 'text-black/75'
              }`}
            >
              {hostLine}
            </p>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={handleTuneInLive}
            disabled={!onAirEpisode}
            className="w-13 h-13 min-w-[52px] min-h-[52px] rounded-full bg-black text-white hover:bg-black flex items-center justify-center shrink-0 transition-colors cursor-pointer will-change-transform"
            title={
              isPlayingCurrentBroadcast
                ? isBuffering
                  ? 'Connecting...'
                  : 'Pause live stream'
                : 'Tune in now'
            }
            aria-label={
              isPlayingCurrentBroadcast
                ? isBuffering
                  ? 'Connecting...'
                  : 'Pause live stream'
                : 'Tune in now'
            }
          >
            <AnimatedPlayPauseIcon
              isPlaying={isPlayingCurrentBroadcast}
              isBuffering={isPlayingCurrentBroadcast && isBuffering}
              iconClassName="w-5 h-5"
            />
          </motion.button>
        </div>
      </div>

      {/* Continue Listening & Quick Library Shelf */}
      {episodesByShow && (
        <ContinueListeningRail
          episodesByShow={episodesByShow}
          onOpenPlayer={() => onOpenPlayer?.()}
          onOpenQueueSheet={(tab) => onOpenQueueSheet?.(tab)}
        />
      )}

      {/* 3. Category Tabs with Shared-Element Gliding Underline */}
      <div
        data-no-swipe="true"
        role="tablist"
        aria-label="Broadcast Schedule Views"
        className="flex items-center gap-6 border-b border-[#1F1F22] text-sm font-semibold overflow-x-auto no-scrollbar"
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
              className={`pb-3 pt-0.5 cursor-pointer transition-colors relative shrink-0 whitespace-nowrap ${
                isActive
                  ? 'text-white'
                  : 'text-neutral-500 hover:text-neutral-300'
              }`}
            >
              <span>{tab.label}</span>
              {isActive && (
                <motion.span
                  layoutId={`radio-subnav-underline-${showId}`}
                  transition={SPRING_PILL}
                  className={`absolute bottom-0 inset-x-0 h-[2px] rounded-full will-change-transform ${
                    isXButton ? 'bg-[#EC4899]' : 'bg-[#FACC15]'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* 4. Compact Horizontal Broadcast Schedule / Episode Rows with Directional Slide */}
      <section className="space-y-2.5 overflow-hidden">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
          {activeCategory === 'played'
            ? 'Previously On Air'
            : activeCategory === 'recent'
            ? 'Latest Releases'
            : 'Broadcast Schedule'}
        </h2>

        <AnimatePresence mode="wait" initial={false} custom={tabDirection}>
          <motion.div
            key={activeCategory}
            custom={tabDirection}
            initial={{ opacity: 0, x: tabDirection * 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: tabDirection * -20 }}
            transition={SLIDE_TRANSITION}
            className="rounded-2xl bg-black border border-[#1F1F22] divide-y divide-[#1F1F22] overflow-hidden will-change-transform"
          >
            {displayedRows.map(({ episode, slotLabel, durationLabel }, idx) => {
              const isRowCurrent = currentEpisode?.id === episode.id;
              const isRowPlaying = isRowCurrent && isPlaying;
              const isRowBuffering = isRowCurrent && isBuffering;
              const cleanDesc = episode.description.replace(/<[^>]*>?/gm, '').trim();
              const cleanTitle = stripShowPrefix(episode.title);

              return (
                <motion.div
                  key={`${episode.id}-${idx}`}
                  whileTap={{ scale: 0.985 }}
                  transition={SPRING_TAP}
                  onPointerEnter={() => !isRowCurrent && warmEpisode(episode, 0, 'auto')}
                  onTouchStart={() => !isRowCurrent && warmEpisode(episode, 0, 'auto')}
                  className="flex items-center gap-3.5 p-3 sm:p-3.5 hover:bg-[#0A0A0A] active:bg-[#111113] transition-colors will-change-transform"
                >
                  {/* Compact Square Thumbnail */}
                  <button
                    type="button"
                    onClick={() => onOpenEpisode?.(episode)}
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border border-[#1F1F22] bg-black shrink-0 cursor-pointer"
                    aria-label={`View details for ${cleanTitle}`}
                  >
                    <img
                      src={getArtworkUrl(episode.imageUrl)}
                      alt={cleanTitle}
                      onError={handleImageError}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>

                  {/* Title, Short Description & Timing Metadata */}
                  <button
                    type="button"
                    onClick={() => onOpenEpisode?.(episode)}
                    className="min-w-0 flex-1 text-left cursor-pointer group"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-400">
                      <span
                        className={`font-semibold tabular-nums ${
                          isXButton ? 'text-[#EC4899]' : 'text-[#FACC15]'
                        }`}
                      >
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
                      className={`text-sm sm:text-base font-bold tracking-tight truncate mt-0.5 transition-colors ${
                        isRowCurrent
                          ? isXButton
                            ? 'text-[#EC4899]'
                            : 'text-[#FACC15]'
                          : 'text-white group-hover:text-neutral-200'
                      }`}
                    >
                      {cleanTitle}
                    </h3>

                    {cleanDesc && (
                      <p className="text-xs text-neutral-400 truncate mt-0.5">
                        {cleanDesc}
                      </p>
                    )}
                  </button>

                  {/* Clean Play/Pause Button with Tactile Press & Icon Crossfade */}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={SPRING_TAP}
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic(10);
                      if (isRowCurrent) {
                        togglePlay();
                      } else {
                        playEpisode(episode, 0, 'archive');
                      }
                    }}
                    className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer will-change-transform ${
                      isRowCurrent
                        ? isXButton
                          ? 'bg-[#EC4899] text-white'
                          : 'bg-[#FACC15] text-black'
                        : 'bg-black hover:bg-[#111113] text-white'
                    }`}
                    title={
                      isRowBuffering
                        ? 'Connecting...'
                        : isRowPlaying
                        ? 'Pause'
                        : 'Play episode'
                    }
                    aria-label={`Play ${cleanTitle}`}
                  >
                    <AnimatedPlayPauseIcon
                      isPlaying={isRowPlaying}
                      isBuffering={isRowBuffering}
                      iconClassName="w-4 h-4"
                    />
                  </motion.button>
                </motion.div>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </section>

      {/* 5. Hosts Row */}
      <section className="pt-1 space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
          {isXButton ? 'X Button Hosts' : 'Hosts'}
        </h2>

        <div
          data-no-swipe="true"
          className="flex items-center gap-3.5 overflow-x-auto no-scrollbar py-1"
        >
          {hosts.map((host) => (
            <div
              key={host.name}
              className="flex flex-col items-center gap-1.5 shrink-0"
            >
              <div
                className="w-12 h-12 rounded-full flex items-center justify-center font-bold text-xs bg-black border border-[#1F1F22]"
                style={{ color: host.accent }}
              >
                {host.initial}
              </div>
              <span className="text-[11px] font-medium text-neutral-400 truncate max-w-[72px] text-center">
                {host.name.split(' ')[0]}
              </span>
            </div>
          ))}

          {isXButton && (
            <a
              href="https://youtube.com/@xbuttonshow"
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center gap-1.5 shrink-0 group cursor-pointer"
              title="Open @xbuttonshow on YouTube"
            >
              <div className="w-12 h-12 rounded-full flex items-center justify-center bg-[#EC4899] text-white transition-transform group-hover:scale-105">
                <Youtube className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium text-neutral-400 group-hover:text-white inline-flex items-center gap-0.5">
                YouTube
                <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </a>
          )}
        </div>
      </section>
    </div>
  );
};
