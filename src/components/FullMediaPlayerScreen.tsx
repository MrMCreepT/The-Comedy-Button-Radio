import React, { useState, useRef, useMemo } from 'react';
import { Episode } from '../types';
import { useAudio } from '../context/AudioContext';
import { useCast } from '../context/CastContext';
import { formatDate, formatSeconds } from '../utils/format';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import { triggerHaptic } from '../utils/haptics';
import {
  extractYouTubeVideoId,
  buildYouTubeEmbedUrl,
  buildXButtonYouTubeSearchUrl,
} from '../utils/youtube';
import { OscilloscopeWaveform } from './OscilloscopeWaveform';
import { ComedyPlayButton } from './ComedyPlayButton';
import { StarburstBadge } from './StarburstBadge';
import {
  ChevronDown,
  Heart,
  RotateCcw,
  RotateCw,
  Cast,
  Share2,
  BookmarkPlus,
  ListMusic,
  SlidersHorizontal,
  Check,
  Play,
  Headphones,
  Youtube,
  ExternalLink,
  Trash2,
} from 'lucide-react';

interface FullMediaPlayerScreenProps {
  onBack: () => void;
  onOpenNotes?: (episode: Episode) => void;
  onOpenQueue?: (tab?: 'queue' | 'moments') => void;
  onOpenAudioStudio?: () => void;
}

/**
 * Full Media Player Screen
 * Supports swipe-down to minimize, X Button Audio/Video mode, 1-tap Save Bit bookmarks,
 * Audio Studio mastering, Up Next Queue, and shareable timestamp deep-links.
 */
export const FullMediaPlayerScreen: React.FC<FullMediaPlayerScreenProps> = ({
  onBack,
  onOpenNotes,
  onOpenQueue,
  onOpenAudioStudio,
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
    pauseAudio,
    seek,
    skip,
    toggleFavorite,
    isFavorite,
    playMode,
    queue,
    savedMoments,
    saveMoment,
    deleteMoment,
    buildMomentShareUrl,
    voiceBoostEnabled,
    loudnessLevelingEnabled,
    trimSilenceEnabled,
    isTrimmingSilence,
  } = useAudio();

  const { isCasting, openCastModal, castDeviceName } = useCast();

  const [mediaMode, setMediaMode] = useState<'audio' | 'video'>('audio');
  const [showNotePrompt, setShowNotePrompt] = useState(false);
  const [momentNote, setMomentNote] = useState('');
  const [capturedTimestamp, setCapturedTimestamp] = useState(0);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const touchStartYRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setFeedbackToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setFeedbackToast(null);
    }, 2400);
  };

  const episodeMoments = useMemo(() => {
    if (!currentEpisode) return [];
    return savedMoments.filter((m) => m.episodeId === currentEpisode.id);
  }, [savedMoments, currentEpisode]);

  if (!currentEpisode) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-neutral-400">
        <p className="text-sm font-bold uppercase tracking-wider">No episode currently selected</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 px-5 py-3 min-h-[44px] rounded-full bg-white/10 text-white text-xs font-bold hover:bg-white/20 cursor-pointer"
        >
          Return to Radio
        </button>
      </div>
    );
  }

  const favorited = isFavorite(currentEpisode.id);
  const isXButtonEp = currentEpisode.showId === 'x-button' || currentEpisode.id.startsWith('xb-');
  const youtubeVideoId = isXButtonEp ? extractYouTubeVideoId(currentEpisode) : null;
  const activeMasteringCount =
    (voiceBoostEnabled ? 1 : 0) + (loudnessLevelingEnabled ? 1 : 0) + (trimSilenceEnabled ? 1 : 0);

  const cycleSpeed = () => {
    triggerHaptic(8);
    const speeds = [1, 1.25, 1.5, 1.75, 2];
    const idx = speeds.findIndex((s) => Math.abs(s - playbackRate) < 0.02);
    const nextIdx = (idx + 1) % speeds.length;
    setPlaybackRate(speeds[nextIdx]);
  };

  const handleSwitchMediaMode = (nextMode: 'audio' | 'video') => {
    if (nextMode === mediaMode) return;
    triggerHaptic(10);
    if (nextMode === 'video' && isPlaying) {
      pauseAudio();
    }
    setMediaMode(nextMode);
  };

  const handleOpenSaveMoment = () => {
    triggerHaptic(12);
    setCapturedTimestamp(Math.floor(currentTime));
    setMomentNote('');
    setShowNotePrompt(true);
  };

  const handleConfirmSaveMoment = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    saveMoment(currentEpisode, capturedTimestamp, momentNote);
    setShowNotePrompt(false);
    setMomentNote('');
    showToast(`Saved bit @ ${formatSeconds(capturedTimestamp)}`);
  };

  const handleShareTimestamp = async () => {
    const shareUrl = buildMomentShareUrl(currentEpisode, currentTime);
    const label = `${currentEpisode.title} @ ${formatSeconds(currentTime)}`;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: label,
          text: `Listen to ${label}`,
          url: shareUrl,
        });
        return;
      } catch {
        // User canceled or native share unsupported; fall back to clipboard copy
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      triggerHaptic(10);
      showToast(`Copied link @ ${formatSeconds(currentTime)}`);
    } catch {
      const input = document.createElement('input');
      input.value = shareUrl;
      document.body.appendChild(input);
      input.select();
      try {
        document.execCommand('copy');
        showToast(`Copied link @ ${formatSeconds(currentTime)}`);
      } catch {}
      document.body.removeChild(input);
    }
  };

  // Swipe-down gesture on top header/artwork to minimize back to stations
  const handleSwipeStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleSwipeMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - touchStartYRef.current;
    if (dy > 0) {
      setDragOffsetY(Math.min(120, dy * 0.65));
    }
  };

  const handleSwipeEnd = () => {
    const shouldMinimize = dragOffsetY > 64;
    touchStartYRef.current = null;
    setDragOffsetY(0);
    if (shouldMinimize) {
      triggerHaptic(10);
      onBack();
    }
  };

  return (
    <div
      className="w-full max-w-xl mx-auto flex flex-col space-y-5 pb-28 sm:pb-32 select-none transition-transform duration-150"
      style={{ transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined }}
    >
      {/* Mobile swipe-down grab handle */}
      <div
        onTouchStart={handleSwipeStart}
        onTouchMove={handleSwipeMove}
        onTouchEnd={handleSwipeEnd}
        className="pt-1 flex justify-center sm:hidden"
      >
        <div className="w-11 h-1.5 rounded-full bg-white/20" />
      </div>

      {/* 1. Top Bar: Minimize Button, Show Title, Favorite */}
      <div
        onTouchStart={handleSwipeStart}
        onTouchMove={handleSwipeMove}
        onTouchEnd={handleSwipeEnd}
        className="flex items-center justify-between pt-1 px-1"
      >
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            onBack();
          }}
          className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-[#141414] hover:bg-[#202020] border border-white/10 text-white flex items-center justify-center transition-all cursor-pointer active:scale-95"
          title="Minimize Player"
          aria-label="Minimize Player"
        >
          <ChevronDown className="w-6 h-6" />
        </button>

        <div className="text-center">
          <span className="text-xs font-mono font-bold tracking-widest uppercase text-neutral-400">
            {isXButtonEp ? 'THE X BUTTON' : 'COMEDY BUTTON'} · {playMode === 'radio' ? 'LIVE' : 'ARCHIVE'}
          </span>
          {trimSilenceEnabled && isTrimmingSilence && (
            <p className="text-[10px] font-mono text-[#facc15] mt-0.5">Trimming dead air</p>
          )}
        </div>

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

      {/* Native X Button Audio / Video Segmented Toggle */}
      {isXButtonEp && (
        <div className="flex justify-center">
          <div className="inline-flex items-center p-1 rounded-full bg-[#141414] border border-white/10">
            <button
              type="button"
              onClick={() => handleSwitchMediaMode('audio')}
              className={`min-h-[38px] px-4 rounded-full text-xs font-black uppercase tracking-tight flex items-center gap-1.5 transition-colors cursor-pointer ${
                mediaMode === 'audio'
                  ? 'bg-[#ec4899] text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>Audio</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMediaMode('video')}
              className={`min-h-[38px] px-4 rounded-full text-xs font-black uppercase tracking-tight flex items-center gap-1.5 transition-colors cursor-pointer ${
                mediaMode === 'video'
                  ? 'bg-[#ec4899] text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Youtube className="w-3.5 h-3.5" />
              <span>Video</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. Hero Section: Artwork OR Native X Button Video Player */}
      {isXButtonEp && mediaMode === 'video' ? (
        <div className="px-1">
          {youtubeVideoId ? (
            <div className="w-full aspect-video rounded-2xl overflow-hidden border border-[#ec4899]/40 bg-black shadow-2xl">
              <iframe
                src={buildYouTubeEmbedUrl(youtubeVideoId, currentTime)}
                title={currentEpisode.title}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>
          ) : (
            <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-[#ec4899]/40 bg-[#141414] shadow-2xl flex flex-col items-center justify-center p-6 text-center gap-3">
              <img
                src={getArtworkUrl(currentEpisode.imageUrl)}
                alt={currentEpisode.title}
                onError={handleImageError}
                className="absolute inset-0 w-full h-full object-cover opacity-20 blur-sm scale-105 pointer-events-none"
                referrerPolicy="no-referrer"
              />
              <div className="relative z-10 flex flex-col items-center gap-3 max-w-sm">
                <div className="w-14 h-14 rounded-2xl bg-[#ec4899] text-white flex items-center justify-center shadow-lg">
                  <Youtube className="w-7 h-7" />
                </div>
                <p className="text-sm font-black uppercase tracking-tight text-white">
                  Watch The X Button Video Feed
                </p>
                <p className="text-xs text-neutral-300 leading-relaxed">
                  This RSS episode doesn&apos;t include a direct video ID—open it directly on the official X Button YouTube channel.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <a
                    href={buildXButtonYouTubeSearchUrl(currentEpisode)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 py-2 rounded-full bg-[#ec4899] hover:bg-[#db2777] text-white text-xs font-black uppercase tracking-tight inline-flex items-center gap-1.5 shadow-md"
                  >
                    <span>Find Episode on YouTube</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => handleSwitchMediaMode('audio')}
                    className="min-h-[44px] px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
                  >
                    Back to Audio
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div
          onTouchStart={handleSwipeStart}
          onTouchMove={handleSwipeMove}
          onTouchEnd={handleSwipeEnd}
          className="relative flex flex-col items-center justify-center pt-1"
        >
          <div className="relative w-60 h-60 sm:w-72 sm:h-72">
            <img
              src={getArtworkUrl(currentEpisode.imageUrl)}
              alt={currentEpisode.title}
              onError={handleImageError}
              className="w-full h-full object-cover rounded-2xl border border-white/10 shadow-2xl"
              referrerPolicy="no-referrer"
            />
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
      )}

      {/* 3. Electric Oscilloscope Waveform Soundwave */}
      <div className="pt-1 px-2">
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
          {currentEpisode.episodeNumber ? `Episode #${currentEpisode.episodeNumber} · ` : ''}
          {currentEpisode.pubDate ? formatDate(currentEpisode.pubDate) : 'Vault Archive'}
        </p>
        <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase leading-tight">
          {currentEpisode.title}
        </h1>
      </div>

      {/* 5. Primary Tactile Transport Controls */}
      <div className="flex items-center justify-center gap-3 sm:gap-5 pt-1">
        {/* Playback speed */}
        <button
          type="button"
          onClick={cycleSpeed}
          className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-[#141414] hover:bg-[#202020] border border-white/10 text-neutral-300 hover:text-white text-xs font-mono font-bold flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
          title={`Speed: ${playbackRate}x (saved per show)`}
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
            if (mediaMode === 'video') setMediaMode('audio');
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

      {/* 6. Utility Strip: Save Bit, Up Next Queue, Audio Studio, Share Timestamp */}
      <div className="grid grid-cols-4 gap-2 px-1">
        <button
          type="button"
          onClick={handleOpenSaveMoment}
          className="min-h-[52px] px-2 py-2 rounded-2xl bg-[#141414] hover:bg-[#1e1e1e] border border-white/10 flex flex-col items-center justify-center gap-1 text-neutral-200 transition-colors cursor-pointer active:scale-95"
        >
          <BookmarkPlus className={`w-4 h-4 ${isXButtonEp ? 'text-[#f472b6]' : 'text-[#facc15]'}`} />
          <span className="text-[10px] font-bold uppercase tracking-tight">Save Bit</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            onOpenQueue?.('queue');
          }}
          className="min-h-[52px] px-2 py-2 rounded-2xl bg-[#141414] hover:bg-[#1e1e1e] border border-white/10 flex flex-col items-center justify-center gap-1 text-neutral-200 transition-colors cursor-pointer active:scale-95 relative"
        >
          <ListMusic className="w-4 h-4 text-neutral-300" />
          <span className="text-[10px] font-bold uppercase tracking-tight">
            Queue{queue.length > 0 ? ` (${queue.length})` : ''}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            onOpenAudioStudio?.();
          }}
          className={`min-h-[52px] px-2 py-2 rounded-2xl border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer active:scale-95 ${
            activeMasteringCount > 0
              ? isXButtonEp
                ? 'bg-[#ec4899]/15 border-[#ec4899]/50 text-white'
                : 'bg-[#facc15]/15 border-[#facc15]/50 text-white'
              : 'bg-[#141414] hover:bg-[#1e1e1e] border-white/10 text-neutral-200'
          }`}
        >
          <SlidersHorizontal
            className={`w-4 h-4 ${
              activeMasteringCount > 0
                ? isXButtonEp
                  ? 'text-[#f472b6]'
                  : 'text-[#facc15]'
                : 'text-neutral-300'
            }`}
          />
          <span className="text-[10px] font-bold uppercase tracking-tight">
            Studio{activeMasteringCount > 0 ? ` · ${activeMasteringCount}` : ''}
          </span>
        </button>

        <button
          type="button"
          onClick={handleShareTimestamp}
          className="min-h-[52px] px-2 py-2 rounded-2xl bg-[#141414] hover:bg-[#1e1e1e] border border-white/10 flex flex-col items-center justify-center gap-1 text-neutral-200 transition-colors cursor-pointer active:scale-95"
        >
          <Share2 className="w-4 h-4 text-neutral-300" />
          <span className="text-[10px] font-bold uppercase tracking-tight">Share Time</span>
        </button>
      </div>

      {/* Inline Feedback Toast */}
      {feedbackToast && (
        <div className="mx-1 px-4 py-2.5 rounded-xl bg-white text-black text-xs font-black uppercase tracking-tight flex items-center justify-center gap-2 shadow-lg">
          <Check className="w-4 h-4" />
          <span>{feedbackToast}</span>
        </div>
      )}

      {/* Quick Inline Save Bit Note Form */}
      {showNotePrompt && (
        <form
          onSubmit={handleConfirmSaveMoment}
          className="mx-1 p-3.5 rounded-2xl bg-[#161616] border border-white/15 space-y-2.5"
        >
          <div className="flex items-center justify-between text-xs font-mono">
            <span className={isXButtonEp ? 'text-[#f472b6] font-bold' : 'text-[#facc15] font-bold'}>
              Bookmark @ {formatSeconds(capturedTimestamp)}
            </span>
            <button
              type="button"
              onClick={() => setShowNotePrompt(false)}
              className="text-neutral-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={momentNote}
              onChange={(e) => setMomentNote(e.target.value)}
              placeholder="Optional label (e.g. 'Brian's Taco Bell rant')"
              autoFocus
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-black border border-white/15 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-white/40"
            />
            <button
              type="submit"
              className={`min-h-[44px] px-4 rounded-xl text-xs font-black uppercase tracking-tight cursor-pointer shrink-0 ${
                isXButtonEp ? 'bg-[#ec4899] text-white' : 'bg-[#facc15] text-black'
              }`}
            >
              Save
            </button>
          </div>
        </form>
      )}

      {/* Saved Moments in THIS Episode */}
      {episodeMoments.length > 0 && (
        <div className="space-y-2 px-1">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-400">
              Saved Bits in This Episode ({episodeMoments.length})
            </h2>
            {onOpenQueue && (
              <button
                type="button"
                onClick={() => onOpenQueue('moments')}
                className={`text-xs font-bold hover:underline cursor-pointer ${
                  isXButtonEp ? 'text-[#f472b6]' : 'text-[#facc15]'
                }`}
              >
                All Best Bits
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            {episodeMoments.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#141414] border border-white/10"
              >
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    seek(m.timestampSeconds);
                    if (!isPlaying) togglePlay();
                  }}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      isXButtonEp ? 'bg-[#ec4899]/20 text-[#f472b6]' : 'bg-[#facc15]/20 text-[#facc15]'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-white truncate">
                      {m.note || 'Saved Moment'}
                    </p>
                    <p className="text-[11px] font-mono text-neutral-400">
                      @ {formatSeconds(m.timestampSeconds)}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => deleteMoment(m.id)}
                  className="w-9 h-9 rounded-lg text-neutral-500 hover:text-[#ef4444] hover:bg-white/5 flex items-center justify-center cursor-pointer"
                  aria-label="Delete saved moment"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7. "About this Episode" Section */}
      <div className="pt-2 space-y-2 px-1">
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
