import React, { useState, useEffect, useCallback } from 'react';
import { Episode, LiveTimelineStatus, PodcastMeta, ShowId } from '../types';
import { useAudio } from '../context/AudioContext';
import { useCast } from '../context/CastContext';
import { getStreamTimeline } from '../services/api';
import { formatDate, formatSeconds } from '../utils/format';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import { triggerHaptic } from '../utils/haptics';
import { StarburstBadge } from './StarburstBadge';
import { ContinueListeningRail } from './ContinueListeningRail';
import {
  Play,
  Pause,
  Clock,
  Search,
  Users,
  Youtube,
  ExternalLink,
  Loader2,
  Music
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
  { name: 'Brian Altano', handle: '@brianaltano', initial: 'BA', color: '#ef4444' },
  { name: 'Scott Bromley', handle: '@scottbromley', initial: 'SB', color: '#facc15' },
  { name: 'Ryan Scott', handle: '@ryanscott', initial: 'RS', color: '#ffffff' },
  { name: 'Max Scoville', handle: '@maxscoville', initial: 'MS', color: '#ef4444' },
  { name: 'Anthony Gallegos', handle: '@ant_gallegos', initial: 'AG', color: '#facc15' },
  { name: 'Kristin Van De Yar', handle: '@kristinvandeyar', initial: 'KV', color: '#ffffff' },
];

const X_BUTTON_HOSTS = [
  { name: 'Brian Altano', handle: '@brianaltano', initial: 'BA', color: '#ec4899' },
  { name: 'Max Scoville', handle: '@maxscoville', initial: 'MS', color: '#f472b6' },
  { name: 'Seth Macy', handle: '@sethmacy', initial: 'SM', color: '#ffffff' },
];

/**
 * Explore / Radio View
 * Supports both The Comedy Button (Arcade Yellow hero) and The X Button (Hot Pink hero).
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
  const [activeCategory, setActiveCategory] = useState<'radio' | 'upcoming' | 'recent'>('radio');

  const loadTimeline = useCallback(async () => {
    try {
      const data = await getStreamTimeline(showId);
      setTimeline(data);
      if (data?.onAir) {
        setLiveOffsetSeconds(data.onAir.currentOffsetSeconds);
        setLiveRemainingSeconds(data.onAir.remainingSeconds);
        // Pre-buffer the live broadcast episode in the background so pressing Play is instant
        if (data.onAir.episode) {
          preloadEpisode(data.onAir.episode, data.onAir.currentOffsetSeconds);
        }
        // Gently warm the #1 upcoming slot too so switching or natural transitions are instant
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
    setActiveCategory('radio');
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
    triggerHaptic(14);

    const validOffset = typeof liveOffsetSeconds === 'number' && !isNaN(liveOffsetSeconds) && isFinite(liveOffsetSeconds)
      ? Math.max(0, liveOffsetSeconds)
      : 0;

    if (isPlayingCurrentBroadcast) {
      togglePlay();
    } else {
      playEpisode(onAirEpisode, validOffset, 'radio');
    }
  };

  const upcomingEpisodes = timeline?.upNext || [];
  const hosts = isXButton ? X_BUTTON_HOSTS : COMEDY_BUTTON_HOSTS;
  const showTitle = isXButton ? 'The X Button' : 'The Comedy Button';
  const showSubtitle = isXButton
    ? `24/7 Video Game Radio · ${meta?.totalEpisodes || episodes.length || 5} Episodes & YouTube Feed`
    : `24/7 Live Broadcast · ${meta?.totalEpisodes || episodes.length || 560}+ Show Master Vault`;
  const hostLine = isXButton
    ? 'Starring Brian Altano, Max Scoville & Seth Macy'
    : 'Starring Brian Altano, Scott Bromley, Anthony Gallegos, Ryan Scott & Max Scoville';

  const displayedCards = activeCategory === 'recent'
    ? episodes.slice(0, 6).map((ep, idx) => ({
        episode: ep,
        badge: idx === 0 ? 'LATEST' : `RECENT`,
        timeLabel: ep.pubDate ? formatDate(ep.pubDate) : ep.duration,
      }))
    : upcomingEpisodes
        .slice(0, activeCategory === 'upcoming' ? 6 : 4)
        .map((slot, idx) => ({
          episode: slot.episode,
          badge: idx === 0 ? 'UP NEXT' : `SLOT +${idx + 1}`,
          timeLabel: slot.formattedAirTime || `In ${Math.round((slot.startsInSeconds || 0) / 60)}m`,
        }));

  return (
    <div className="w-full space-y-7 pb-36 sm:pb-40 select-none">
      {/* 1. Header Row */}
      <div className="flex items-start justify-between gap-4 pt-1">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight leading-none uppercase">
            {showTitle}
          </h1>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1 font-medium">
            {showSubtitle}
          </p>
        </div>

        {/* Right Action Buttons */}
        <div className="flex items-center gap-2 shrink-0">
          {!isXButton && onOpenIntro && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onOpenIntro();
              }}
              className="h-12 min-h-[48px] px-3.5 rounded-full bg-[#141414] hover:bg-[#1f1f1f] border border-white/10 text-white inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-tight transition-transform active:scale-95 cursor-pointer shadow-md whitespace-nowrap"
              title="Play Opening Theme Intro"
              aria-label="Play Opening Theme Intro"
            >
              <Music className="w-4 h-4 text-[#ef4444]" />
              <span className="hidden sm:inline">Intro</span>
            </button>
          )}
          {isXButton && (
            <a
              href="https://youtube.com/@xbuttonshow"
              target="_blank"
              rel="noopener noreferrer"
              className="h-12 min-h-[48px] px-3.5 rounded-full bg-[#141414] hover:bg-[#1f1f1f] border border-white/10 text-white inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-tight transition-transform active:scale-95 shadow-md whitespace-nowrap"
              title="Watch The X Button on YouTube"
              aria-label="Watch The X Button on YouTube"
            >
              <Youtube className="w-4 h-4 text-[#ec4899]" />
              <span className="hidden sm:inline">YouTube</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onOpenSearch ? onOpenSearch() : openCastModal();
            }}
            className={`w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center transition-transform active:scale-95 cursor-pointer shadow-md ${
              isXButton
                ? 'bg-[#ec4899] hover:bg-[#db2777] text-white'
                : 'bg-[#facc15] hover:bg-[#eab308] text-black'
            }`}
            title="Search Episodes"
            aria-label="Search Episodes"
          >
            <Search className="w-5 h-5 stroke-[2.5]" />
          </button>
        </div>
      </div>

      {/* 2. Featured Live Hero Card */}
      <div
        className={`relative w-full rounded-3xl p-5 sm:p-7 overflow-hidden ${
          isXButton
            ? 'bg-[#ec4899] text-white shadow-[0_12px_40px_rgba(236,72,153,0.32)]'
            : 'bg-[#facc15] text-black shadow-[0_12px_40px_rgba(250,204,21,0.25)]'
        }`}
      >
        {/* Retro Wireframe Grid pattern inside card */}
        <div className="absolute inset-0 bg-retro-grid opacity-15 pointer-events-none" />

        <div className="relative z-10 flex flex-col justify-between min-h-[180px] sm:min-h-[200px]">
          {/* Top row with Starburst Badge */}
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <span
                className={`inline-block text-[10px] sm:text-xs font-mono font-black uppercase tracking-wider px-2.5 py-1 rounded-full ${
                  isXButton
                    ? 'bg-black text-[#f472b6]'
                    : 'bg-black text-[#facc15]'
                }`}
              >
                {isXButton ? '24/7 X BUTTON RADIO' : '24/7 LIVE ON AIR'}
              </span>
              <p
                className={`text-xs font-bold font-mono tabular-nums mt-1 ${
                  isXButton ? 'text-white/90' : 'text-black/70'
                }`}
              >
                Next rotation in {formatSeconds(liveRemainingSeconds)}
              </p>
            </div>

            {/* 16-point Starburst Badge pinned on card */}
            <div className="shrink-0 -mt-1 -mr-1">
              <StarburstBadge
                text={isXButton ? 'X BTN' : 'LIVE'}
                size="md"
                accent={isXButton ? 'white' : 'yellow'}
                className="hover:rotate-12 transition-transform"
              />
            </div>
          </div>

          {/* Episode Title & Play CTA Row */}
          <div className="pt-4 flex items-end justify-between gap-4">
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
                className={`text-xl sm:text-3xl font-black tracking-tight leading-tight line-clamp-2 uppercase ${
                  isXButton ? 'text-white' : 'text-black'
                }`}
              >
                {onAirEpisode?.title || 'Synchronizing Broadcast...'}
              </h2>
              <p
                className={`text-xs sm:text-sm font-bold mt-1 line-clamp-1 ${
                  isXButton ? 'text-white/90' : 'text-black/80'
                }`}
              >
                {hostLine}
              </p>
            </div>

            {/* Solid Circular Play/Pause Button on Card */}
            <button
              type="button"
              onClick={handleTuneInLive}
              disabled={!onAirEpisode}
              className="w-14 h-14 min-w-[56px] min-h-[56px] rounded-full bg-black text-white hover:bg-neutral-900 flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer shadow-xl"
              title={isPlayingCurrentBroadcast ? (isBuffering ? 'Connecting...' : 'Pause live stream') : 'Tune in now'}
              aria-label={isPlayingCurrentBroadcast ? (isBuffering ? 'Connecting...' : 'Pause live stream') : 'Tune in now'}
            >
              {isPlayingCurrentBroadcast && isBuffering ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : isPlayingCurrentBroadcast ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current ml-0.5" />
              )}
            </button>
          </div>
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

      {/* 3. Category Filter Tabs */}
      <div
        data-no-swipe="true"
        className="flex items-center gap-6 border-b border-white/10 pb-3 text-sm font-bold uppercase tracking-wider overflow-x-auto no-scrollbar"
      >
        <button
          type="button"
          onClick={() => setActiveCategory('radio')}
          className={`pb-1 cursor-pointer transition-colors relative shrink-0 whitespace-nowrap ${
            activeCategory === 'radio'
              ? 'text-white'
              : 'text-neutral-500 hover:text-neutral-300'
          }`}
        >
          <span>Live Radio</span>
          {activeCategory === 'radio' && (
            <span
              className={`absolute bottom-[-13px] inset-x-0 h-0.5 ${
                isXButton ? 'bg-[#ec4899]' : 'bg-[#facc15]'
              }`}
            />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveCategory('upcoming')}
          className={`pb-1 cursor-pointer transition-colors relative shrink-0 whitespace-nowrap ${
            activeCategory === 'upcoming'
              ? 'text-white'
              : 'text-neutral-500 hover:text-neutral-300'
          }`}
        >
          <span>Upcoming Queue</span>
          {activeCategory === 'upcoming' && (
            <span
              className={`absolute bottom-[-13px] inset-x-0 h-0.5 ${
                isXButton ? 'bg-[#ec4899]' : 'bg-[#facc15]'
              }`}
            />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveCategory('recent')}
          className={`pb-1 cursor-pointer transition-colors relative shrink-0 whitespace-nowrap ${
            activeCategory === 'recent'
              ? 'text-white'
              : 'text-neutral-500 hover:text-neutral-300'
          }`}
        >
          <span>Recent Shows</span>
          {activeCategory === 'recent' && (
            <span
              className={`absolute bottom-[-13px] inset-x-0 h-0.5 ${
                isXButton ? 'bg-[#ec4899]' : 'bg-[#facc15]'
              }`}
            />
          )}
        </button>
      </div>

      {/* 4. Episode Card Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs font-mono font-bold uppercase text-neutral-400">
          <span>
            {activeCategory === 'upcoming'
              ? 'Coming Up Next'
              : activeCategory === 'recent'
              ? 'Latest Releases'
              : 'Broadcast Schedule'}
          </span>
          <span className="text-[10px] text-neutral-500">
            {activeCategory === 'recent' ? 'Direct RSS Feed' : 'Auto-Rotating'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedCards.map(({ episode, badge, timeLabel }, idx) => {
            const isCardCurrent = currentEpisode?.id === episode.id;
            const isCardPlaying = isCardCurrent && isPlaying;
            const isCardBuffering = isCardCurrent && isBuffering;
            return (
            <div
              key={`${episode.id}-${idx}`}
              onPointerEnter={() => !isCardCurrent && warmEpisode(episode, 0, 'auto')}
              onTouchStart={() => !isCardCurrent && warmEpisode(episode, 0, 'auto')}
              className="group relative rounded-3xl overflow-hidden bg-[#141414] border border-white/10 hover:border-white/20 transition-all shadow-lg flex flex-col justify-between"
            >
              {/* Top Artwork Area */}
              <div className="relative aspect-[4/3] w-full bg-neutral-900 overflow-hidden">
                <img
                  src={getArtworkUrl(episode.imageUrl)}
                  alt={episode.title}
                  onError={handleImageError}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />

                {/* Slot Timing Badge */}
                <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/80 backdrop-blur-md border border-white/10 text-[10px] font-mono tabular-nums font-bold text-white">
                  <Clock className={`w-3 h-3 ${isXButton ? 'text-[#ec4899]' : 'text-[#facc15]'}`} />
                  <span>{timeLabel}</span>
                </div>

                {/* Instant Play Button */}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    if (isCardCurrent) {
                      togglePlay();
                    } else {
                      playEpisode(episode, 0, 'archive');
                    }
                  }}
                  className={`absolute bottom-3 right-3 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-all active:scale-95 cursor-pointer shadow-lg ${
                    isCardCurrent ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
                  } ${
                    isXButton
                      ? 'bg-[#ec4899] text-white'
                      : 'bg-[#facc15] text-black'
                  }`}
                  title={isCardBuffering ? 'Connecting...' : isCardPlaying ? 'Pause' : 'Play this episode now'}
                  aria-label={`Play ${episode.title}`}
                >
                  {isCardBuffering ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isCardPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
              </div>

              {/* Bottom Container */}
              <div className="p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`font-bold text-[10px] px-2 py-0.5 rounded-full uppercase ${
                      isXButton
                        ? 'bg-[#ec4899] text-white'
                        : 'bg-[#facc15] text-black'
                    }`}
                  >
                    {badge}
                  </span>
                  {episode.episodeNumber && (
                    <span className="text-[10px] font-mono tabular-nums text-neutral-400">
                      {isXButton ? `XB #${episode.episodeNumber}` : `EP #${episode.episodeNumber}`}
                    </span>
                  )}
                </div>

                <h3
                  onClick={() => onOpenEpisode?.(episode)}
                  className={`text-base font-bold text-white tracking-tight line-clamp-2 transition-colors cursor-pointer ${
                    isXButton ? 'group-hover:text-[#f472b6]' : 'group-hover:text-[#facc15]'
                  }`}
                >
                  {episode.title}
                </h3>

                <p className="text-xs text-neutral-400 line-clamp-2 leading-relaxed">
                  {episode.description.replace(/<[^>]*>?/gm, '')}
                </p>
              </div>
            </div>
            );
          })}
        </div>
      </div>

      {/* 5. Crew & Hosts Row */}
      <div className="pt-2 space-y-3">
        <div className="flex items-center justify-between text-xs font-mono font-bold uppercase text-neutral-400">
          <span className="flex items-center gap-1.5">
            <Users className={`w-3.5 h-3.5 ${isXButton ? 'text-[#ec4899]' : 'text-[#facc15]'}`} />
            {isXButton ? 'X Button Crew' : 'Podcast Crew & Hosts'}
          </span>
          <span className="text-[10px] text-neutral-500">
            {isXButton ? 'Weekly Video Game Show' : 'Founders'}
          </span>
        </div>

        <div
          data-no-swipe="true"
          className="flex items-center gap-4 overflow-x-auto no-scrollbar py-1"
        >
          {hosts.map((host) => (
            <div
              key={host.name}
              className="flex flex-col items-center gap-1.5 shrink-0 group"
            >
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center font-black text-sm border-2 transition-transform group-hover:scale-105"
                style={{
                  backgroundColor: '#141414',
                  borderColor: host.color,
                  color: host.color,
                }}
              >
                {host.initial}
              </div>
              <span className="text-[11px] font-bold text-neutral-300 group-hover:text-white transition-colors truncate max-w-[76px] text-center">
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
              <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#ec4899] text-white border-2 border-[#ec4899] transition-transform group-hover:scale-105">
                <Youtube className="w-6 h-6" />
              </div>
              <span className="text-[11px] font-bold text-neutral-300 group-hover:text-[#f472b6] transition-colors inline-flex items-center gap-0.5">
                YouTube
                <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
