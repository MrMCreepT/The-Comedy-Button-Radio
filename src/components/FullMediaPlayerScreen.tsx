import React from 'react';
import { motion } from 'motion/react';
import { Episode } from '../types';
import { useAudio } from '../context/AudioContext';
import { useCast } from '../context/CastContext';
import { formatDate } from '../utils/format';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import { triggerHaptic } from '../utils/haptics';
import { OscilloscopeWaveform } from './OscilloscopeWaveform';
import { ComedyPlayButton } from './ComedyPlayButton';
import { StarburstBadge } from './StarburstBadge';
import {
  ChevronLeft,
  Heart,
  RotateCcw,
  RotateCw,
  Cast,
  FileText,
  Share2,
  Calendar,
  Clock,
  Sparkles
} from 'lucide-react';

interface FullMediaPlayerScreenProps {
  onBack: () => void;
  onOpenNotes?: (episode: Episode) => void;
}

/**
 * Full Media Player Screen
 * Directly matching Phone 3 in the reference design.
 * Features the signature top circular action pills, massive starburst badge,
 * electric oscilloscope waveform, tactile play button, and About section.
 */
export const FullMediaPlayerScreen: React.FC<FullMediaPlayerScreenProps> = ({
  onBack,
  onOpenNotes,
}) => {
  const {
    currentEpisode,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    playbackRate,
    setPlaybackRate,
    togglePlay,
    seek,
    skip,
    toggleFavorite,
    isFavorite,
    playMode,
  } = useAudio();

  const { isCasting, openCastModal, castDeviceName } = useCast();

  if (!currentEpisode) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-neutral-400">
        <p className="text-sm font-bold uppercase tracking-wider">No episode currently selected</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 px-4 py-2 rounded-full bg-white/10 text-white text-xs font-bold hover:bg-white/20"
        >
          Return to Radio
        </button>
      </div>
    );
  }

  const favorited = isFavorite(currentEpisode.id);
  const isXButtonEp = currentEpisode.showId === 'x-button' || currentEpisode.id.startsWith('xb-');

  const cycleSpeed = () => {
    triggerHaptic(8);
    const speeds = [1, 1.25, 1.5, 1.75, 2];
    const nextIdx = (speeds.indexOf(playbackRate) + 1) % speeds.length;
    setPlaybackRate(speeds[nextIdx]);
  };

  return (
    <div className="w-full max-w-xl mx-auto flex flex-col space-y-6 pb-28 sm:pb-32 select-none">
      {/* 1. Top Bar: Circular Back Button & Bookmark Button (Phone 3 in reference) */}
      <div className="flex items-center justify-between pt-2 px-1">
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            onBack();
          }}
          className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-[#141414] hover:bg-[#202020] border border-white/10 text-white flex items-center justify-center transition-all cursor-pointer active:scale-95"
          title="Back to Stations"
          aria-label="Back to Stations"
        >
          <ChevronLeft className="w-6 h-6 -ml-0.5" />
        </button>

        <span className="text-xs font-mono font-bold tracking-widest uppercase text-neutral-400">
          {isXButtonEp ? 'THE X BUTTON' : 'COMEDY BUTTON'} · {playMode === 'radio' ? 'LIVE' : 'ARCHIVE'}
        </span>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            toggleFavorite(currentEpisode.id);
          }}
          className={`w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 border ${
            favorited
              ? isXButtonEp
                ? 'bg-[#ec4899] border-[#ec4899] text-white shadow-[0_0_16px_rgba(236,72,153,0.5)]'
                : 'bg-[#ef4444] border-[#ef4444] text-white shadow-[0_0_16px_rgba(239,68,68,0.5)]'
              : 'bg-[#141414] border-white/10 text-neutral-400 hover:text-white hover:bg-[#202020]'
          }`}
          title={favorited ? 'Remove Favorite' : 'Save Favorite'}
          aria-label="Toggle favorite"
        >
          <Heart className={`w-5 h-5 ${favorited ? 'fill-current' : ''}`} />
        </button>
      </div>

      {/* 2. Hero Section: Direct Canvas Artwork + 16-Point Starburst Badge */}
      <div className="relative flex flex-col items-center justify-center pt-2">
        <div className="relative w-64 h-64 sm:w-72 sm:h-72">
          {/* Main Artwork sitting directly on canvas without nested rounded card */}
          <img
            src={getArtworkUrl(currentEpisode.imageUrl)}
            alt={currentEpisode.title}
            onError={handleImageError}
            className="w-full h-full object-cover rounded-2xl border border-white/10 shadow-2xl"
          />

          {/* Starburst Badge anchored on the artwork (Matching "BUSINESS TALKS" in reference Phone 3) */}
          <div className="absolute -top-4 -left-4 z-20">
            <StarburstBadge
              text={
                playMode === 'radio'
                  ? 'ON AIR'
                  : currentEpisode.episodeNumber
                  ? `${isXButtonEp ? 'XB' : 'EP'} #${currentEpisode.episodeNumber}`
                  : isXButtonEp
                  ? 'X BTN'
                  : 'TCB'
              }
              size="lg"
              accent={isXButtonEp ? 'pink' : 'yellow'}
            />
          </div>
        </div>
      </div>

      {/* 3. Electric Oscilloscope Waveform Soundwave */}
      <div className="pt-2 px-2">
        <OscilloscopeWaveform
          currentTime={currentTime}
          duration={duration}
          onSeek={seek}
          isPlaying={isPlaying}
          accentColor={isXButtonEp ? 'pink' : 'yellow'}
          isLive={playMode === 'radio'}
        />
      </div>

      {/* 4. Episode Title & Metadata Hierarchy */}
      <div className="text-center space-y-1.5 px-3">
        <p className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-400">
          {currentEpisode.episodeNumber ? `Episode #${currentEpisode.episodeNumber} • ` : ''}
          {currentEpisode.pubDate ? formatDate(currentEpisode.pubDate) : 'Vault Archive'}
        </p>
        <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase leading-tight">
          {currentEpisode.title}
        </h1>
      </div>

      {/* 5. Primary Tactile Controls Row (Matching Phone 3 in reference) */}
      <div className="flex items-center justify-center gap-3 sm:gap-5 pt-1">
        {/* Playback speed pill */}
        <button
          type="button"
          onClick={cycleSpeed}
          className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-[#141414] hover:bg-[#202020] border border-white/10 text-neutral-300 hover:text-white text-xs font-mono font-bold flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
          title={`Speed: ${playbackRate}x`}
        >
          {playbackRate}x
        </button>

        {/* Rewind 15s */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            skip(-15);
          }}
          className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-[#141414] hover:bg-[#202020] border border-white/10 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer active:scale-95 transition-transform relative"
          title="Rewind 15 seconds"
          aria-label="Rewind 15 seconds"
        >
          <RotateCcw className="w-5 h-5" />
          <span className="absolute inset-0 flex items-center justify-center text-[9px] font-mono font-bold text-white pointer-events-none mt-0.5">
            15
          </span>
        </button>

        {/* Massive Solid Play/Pause Circular Button */}
        <ComedyPlayButton
          size="lg"
          variant={isXButtonEp ? 'pink' : 'red'}
          isPlaying={isPlaying}
          isBuffering={isBuffering}
          onClick={() => {
            triggerHaptic(14);
            togglePlay();
          }}
          title={isPlaying ? 'Pause' : 'Play Episode'}
          ariaLabel={isPlaying ? 'Pause' : 'Play Episode'}
        />

        {/* Fast forward 30s */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            skip(30);
          }}
          className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-[#141414] hover:bg-[#202020] border border-white/10 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer active:scale-95 transition-transform relative"
          title="Fast forward 30 seconds"
          aria-label="Fast forward 30 seconds"
        >
          <RotateCw className="w-5 h-5" />
          <span className="absolute inset-0 flex items-center justify-center text-[9px] font-mono font-bold text-white pointer-events-none mt-0.5">
            30
          </span>
        </button>

        {/* Cast to External Device */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            openCastModal();
          }}
          className={`w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center cursor-pointer active:scale-95 transition-transform border ${
            isCasting
              ? 'bg-[#facc15] border-[#facc15] text-black shadow-[0_0_12px_rgba(250,204,21,0.5)]'
              : 'bg-[#141414] border-white/10 text-neutral-300 hover:text-white hover:bg-[#202020]'
          }`}
          title={isCasting ? `Casting to ${castDeviceName || 'Device'}` : 'Cast Audio'}
          aria-label="Cast Audio"
        >
          <Cast className="w-5 h-5" />
        </button>
      </div>

      {/* 6. "About this Episode" Section (Matching Phone 3 in reference) */}
      <div className="pt-4 space-y-2 px-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-400">
            About this Episode
          </h2>
          {onOpenNotes && (
            <button
              type="button"
              onClick={() => onOpenNotes(currentEpisode)}
              className={`text-xs font-bold hover:underline cursor-pointer ${
                isXButtonEp ? 'text-[#f472b6]' : 'text-[#facc15]'
              }`}
            >
              Full Notes ↗
            </button>
          )}
        </div>
        <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed font-sans bg-[#141414] p-4 rounded-xl border border-white/5 line-clamp-5">
          {currentEpisode.description.replace(/<[^>]*>?/gm, '') || 'No additional show notes.'}
        </p>
      </div>
    </div>
  );
};
