import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Episode, LiveTimelineStatus } from '../types';
import { useAudio } from '../context/AudioContext';
import { useCast } from '../context/CastContext';
import { getStreamTimeline } from '../services/api';
import { formatSeconds } from '../utils/format';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import { triggerHaptic } from '../utils/haptics';
import { StarburstBadge } from './StarburstBadge';
import { ComedyPlayButton } from './ComedyPlayButton';
import {
  Play,
  Pause,
  Clock,
  Radio,
  Cast,
  Search,
  Heart,
  ChevronRight,
  Flame,
  Users
} from 'lucide-react';

interface RadioStreamStationProps {
  onOpenEpisode?: (episode: Episode) => void;
  onOpenPlayer?: () => void;
  onOpenSearch?: () => void;
}

const PODCAST_HOSTS = [
  { name: 'Brian Altano', handle: '@brianaltano', initial: 'BA', color: '#ef4444' },
  { name: 'Scott Bromley', handle: '@scottbromley', initial: 'SB', color: '#facc15' },
  { name: 'Ryan Scott', handle: '@ryanscott', initial: 'RS', color: '#ffffff' },
  { name: 'Max Scoville', handle: '@maxscoville', initial: 'MS', color: '#ef4444' },
  { name: 'Anthony Gallegos', handle: '@ant_gallegos', initial: 'AG', color: '#facc15' },
  { name: 'Kristin Van De Yar', handle: '@kristinvandeyar', initial: 'KV', color: '#ffffff' },
];

/**
 * Explore / Radio View
 * Directly matching Phone 2 in the reference design.
 * Features the signature top title + round search button, featured hero card with
 * starburst badge and circular play button, category tabs, vertical card carousel,
 * and crew avatars row.
 */
export const RadioStreamStation: React.FC<RadioStreamStationProps> = ({
  onOpenEpisode,
  onOpenPlayer,
  onOpenSearch,
}) => {
  const {
    currentEpisode,
    isPlaying,
    playEpisode,
    togglePlay,
    setOnEndedCallback,
    toggleFavorite,
    isFavorite,
    playMode,
  } = useAudio();

  const { isCasting, openCastModal } = useCast();

  const [timeline, setTimeline] = useState<LiveTimelineStatus | null>(null);
  const [liveOffsetSeconds, setLiveOffsetSeconds] = useState(0);
  const [liveRemainingSeconds, setLiveRemainingSeconds] = useState(0);
  const [activeCategory, setActiveCategory] = useState<'radio' | 'upcoming' | 'recent'>('radio');

  const loadTimeline = async () => {
    try {
      const data = await getStreamTimeline();
      setTimeline(data);
      if (data?.onAir) {
        setLiveOffsetSeconds(data.onAir.currentOffsetSeconds);
        setLiveRemainingSeconds(data.onAir.remainingSeconds);
      }
    } catch (err) {
      console.error('Failed to load timeline:', err);
    }
  };

  useEffect(() => {
    loadTimeline();
  }, []);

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
  }, []);

  useEffect(() => {
    setOnEndedCallback(() => {
      loadTimeline();
    });
    return () => {
      setOnEndedCallback(null);
    };
  }, [setOnEndedCallback]);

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

  return (
    <div className="w-full space-y-7 pb-24 sm:pb-28 select-none">
      {/* 1. Header Row (Matching Phone 2 in reference: "Explore All The" + Round Search Button) */}
      <div className="flex items-start justify-between gap-4 pt-1">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight leading-none uppercase">
            The Comedy Button
          </h1>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1 font-medium">
            24/7 Live Broadcast & 560+ Show Master Vault
          </p>
        </div>

        {/* Circular Action Button (Matching the green circle Search in reference Phone 2) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onOpenSearch ? onOpenSearch() : openCastModal();
            }}
            className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-[#facc15] hover:bg-[#eab308] text-black flex items-center justify-center transition-transform active:scale-95 cursor-pointer shadow-md"
            title="Search & Cast"
            aria-label="Search and Cast"
          >
            <Search className="w-5 h-5 stroke-[2.5]" />
          </button>
        </div>
      </div>

      {/* 2. Featured Live Hero Card (Matching the prominent green "INVESTMENT" card in Phone 2) */}
      <div className="relative w-full rounded-3xl bg-[#facc15] text-black p-5 sm:p-7 shadow-[0_12px_40px_rgba(250,204,21,0.25)] overflow-hidden">
        {/* Retro Wireframe Grid pattern inside card */}
        <div className="absolute inset-0 bg-retro-grid opacity-15 pointer-events-none" />

        <div className="relative z-10 flex flex-col justify-between min-h-[180px] sm:min-h-[200px]">
          {/* Top row with Starburst Badge */}
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="text-[10px] sm:text-xs font-mono font-black uppercase tracking-wider bg-black text-[#facc15] px-2.5 py-1 rounded-full">
                24/7 LIVE ON AIR
              </span>
              <p className="text-xs font-bold text-black/70 font-mono mt-1">
                Next rotation in {formatSeconds(liveRemainingSeconds)}
              </p>
            </div>

            {/* 14-point Starburst Badge pinned on card (Phone 2 style) */}
            <div className="shrink-0 -mt-1 -mr-1">
              <StarburstBadge
                text="LIVE"
                size="md"
                className="hover:rotate-12 transition-transform"
              />
            </div>
          </div>

          {/* Episode Title & Play CTA Row */}
          <div className="pt-4 flex items-end justify-between gap-4">
            <div
              className="min-w-0 flex-1 cursor-pointer"
              onClick={() => onOpenPlayer?.()}
            >
              <h2 className="text-xl sm:text-3xl font-black text-black tracking-tight leading-tight line-clamp-2 uppercase">
                {onAirEpisode?.title || 'Synchronizing Broadcast...'}
              </h2>
              <p className="text-xs sm:text-sm text-black/80 font-bold mt-1 line-clamp-1">
                Starring Brian Altano, Scott Bromley, Anthony Gallegos, Ryan Scott & Max Scoville
              </p>
            </div>

            {/* Solid Circular Play/Pause Button on Card (Matching Phone 2 black play circle) */}
            <button
              type="button"
              onClick={handleTuneInLive}
              disabled={!onAirEpisode}
              className="w-14 h-14 min-w-[56px] min-h-[56px] rounded-full bg-black text-white hover:bg-neutral-900 flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer shadow-xl"
              title={isPlayingCurrentBroadcast ? 'Pause live stream' : 'Tune in now'}
              aria-label={isPlayingCurrentBroadcast ? 'Pause live stream' : 'Tune in now'}
            >
              {isPlayingCurrentBroadcast ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current ml-0.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 3. Category Filter Tabs (Matching "Recent", "Trending", "News", "Culture" in Phone 2) */}
      <div className="flex items-center gap-6 border-b border-white/10 pb-3 text-sm font-bold uppercase tracking-wider overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveCategory('radio')}
          className={`pb-1 cursor-pointer transition-colors relative shrink-0 ${
            activeCategory === 'radio'
              ? 'text-white'
              : 'text-neutral-500 hover:text-neutral-300'
          }`}
        >
          <span>Live Radio</span>
          {activeCategory === 'radio' && (
            <span className="absolute bottom-[-13px] inset-x-0 h-0.5 bg-[#facc15]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveCategory('upcoming')}
          className={`pb-1 cursor-pointer transition-colors relative shrink-0 ${
            activeCategory === 'upcoming'
              ? 'text-white'
              : 'text-neutral-500 hover:text-neutral-300'
          }`}
        >
          <span>Upcoming Queue</span>
          {activeCategory === 'upcoming' && (
            <span className="absolute bottom-[-13px] inset-x-0 h-0.5 bg-[#facc15]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveCategory('recent')}
          className={`pb-1 cursor-pointer transition-colors relative shrink-0 ${
            activeCategory === 'recent'
              ? 'text-white'
              : 'text-neutral-500 hover:text-neutral-300'
          }`}
        >
          <span>Recent Shows</span>
          {activeCategory === 'recent' && (
            <span className="absolute bottom-[-13px] inset-x-0 h-0.5 bg-[#facc15]" />
          )}
        </button>
      </div>

      {/* 4. Episode Card Carousel / Grid (Matching the dual vertical cards in Phone 2) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs font-mono font-bold uppercase text-neutral-400">
          <span>{activeCategory === 'upcoming' ? 'Coming Up Next' : 'Broadcast Schedule'}</span>
          <span className="text-[10px] text-neutral-500">Auto-Rotating</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {upcomingEpisodes.slice(0, 4).map((slot, idx) => (
            <div
              key={slot.episode.id}
              className="group relative rounded-3xl overflow-hidden bg-[#141414] border border-white/10 hover:border-white/20 transition-all shadow-lg flex flex-col justify-between"
            >
              {/* Top Artwork Area */}
              <div className="relative aspect-[4/3] w-full bg-neutral-900 overflow-hidden">
                <img
                  src={getArtworkUrl(slot.episode.imageUrl)}
                  alt={slot.episode.title}
                  onError={handleImageError}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />

                {/* Slot Timing Pill Badge */}
                <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/80 backdrop-blur-md border border-white/10 text-[10px] font-mono font-bold text-white">
                  <Clock className="w-3 h-3 text-[#facc15]" />
                  <span>{slot.formattedAirTime || `In ${Math.round((slot.startsInSeconds || 0) / 60)}m`}</span>
                </div>

                {/* Instant Play/Cue Overlay */}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    playEpisode(slot.episode, 0, 'archive');
                  }}
                  className="absolute bottom-3 right-3 w-10 h-10 rounded-full bg-[#facc15] text-black flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all active:scale-95 cursor-pointer shadow-lg"
                  title="Play this episode now"
                >
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </button>
              </div>

              {/* Bottom Capsule Container (Matching Phone 2 dark pill at card bottom) */}
              <div className="p-4 space-y-2">
                <div className="flex items-center gap-1.5">
                  <span className="bg-[#facc15] text-black font-bold text-[10px] px-2 py-0.5 rounded-full uppercase">
                    {idx === 0 ? 'UP NEXT' : `SLOT +${idx + 1}`}
                  </span>
                  {slot.episode.episodeNumber && (
                    <span className="text-[10px] font-mono text-neutral-400">
                      EP #{slot.episode.episodeNumber}
                    </span>
                  )}
                </div>

                <h3
                  onClick={() => onOpenEpisode?.(slot.episode)}
                  className="text-base font-bold text-white tracking-tight line-clamp-1 group-hover:text-[#facc15] transition-colors cursor-pointer"
                >
                  {slot.episode.title}
                </h3>

                <p className="text-xs text-neutral-400 line-clamp-2 leading-relaxed">
                  {slot.episode.description.replace(/<[^>]*>?/gm, '')}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5. Popular Hosts & Friends Row (Matching "Popular Artist" in Phone 2) */}
      <div className="pt-2 space-y-3">
        <div className="flex items-center justify-between text-xs font-mono font-bold uppercase text-neutral-400">
          <span className="flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#facc15]" />
            Podcast Crew & Hosts
          </span>
          <span className="text-[10px] text-neutral-500">Founders</span>
        </div>

        <div className="flex items-center gap-4 overflow-x-auto no-scrollbar py-1">
          {PODCAST_HOSTS.map((host) => (
            <div
              key={host.name}
              className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer group"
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
              <span className="text-[11px] font-bold text-neutral-300 group-hover:text-white transition-colors truncate max-w-[70px] text-center">
                {host.name.split(' ')[0]}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
