import React, { useState, useRef, useMemo } from 'react';
import { motion, useDragControls, PanInfo } from 'motion/react';
import { Episode } from '../types';
import { useAudio } from '../context/AudioContext';
import { useCast } from '../context/CastContext';
import { formatDate, formatSeconds, stripShowPrefix } from '../utils/format';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import { triggerHaptic } from '../utils/haptics';
import {
  extractYouTubeVideoId,
  buildYouTubeEmbedUrl,
  buildXButtonYouTubeSearchUrl,
} from '../utils/youtube';
import { OscilloscopeWaveform } from './OscilloscopeWaveform';
import { ComedyPlayButton } from './ComedyPlayButton';
import {
  SPRING_PILL,
  SPRING_SHEET,
  SPRING_TAP,
} from './MotionPrimitives';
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
 * Full Native Media Player Screen
 * Clean dark surfaces (#141416 / #242426), unified yellow accent, sans-serif hierarchy,
 * swipe-down minimize, X Button Audio/Video mode, Save Bit bookmarks, Audio Studio, and Share Time.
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
  const toastTimerRef = useRef<number | null>(null);
  const dragControls = useDragControls();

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
        <p className="text-sm font-semibold">No episode selected</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 px-5 py-3 min-h-[44px] rounded-full bg-[#141416] border border-[#242426] text-white text-xs font-semibold hover:bg-[#1C1C1F] cursor-pointer"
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
        // Fall back to clipboard copy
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

  const handleSheetDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 100 || info.velocity.y > 550) {
      triggerHaptic(10);
      onBack();
    }
  };

  return (
    <motion.div
      data-no-swipe="true"
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing"
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={SPRING_SHEET}
      drag="y"
      dragControls={dragControls}
      dragListener={false}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 0.5 }}
      onDragEnd={handleSheetDragEnd}
      className="fixed inset-0 z-[60] bg-[#0B0B0C] overflow-y-auto overscroll-contain will-change-transform"
    >
      <div className="w-full max-w-xl mx-auto px-4 sm:px-6 pt-3 pb-[calc(32px+env(safe-area-inset-bottom))] flex flex-col space-y-5 select-none">
        {/* Native Drag-Down Grab Handle */}
        <div
          onPointerDown={(e) => dragControls.start(e)}
          className="py-1.5 flex justify-center touch-none cursor-grab active:cursor-grabbing"
          aria-hidden="true"
        >
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* 1. Top Bar: Minimize, Show Subtitle, Favorite */}
        <div
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            dragControls.start(e);
          }}
          className="flex items-center justify-between touch-none"
        >
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={() => {
              triggerHaptic(8);
              onBack();
            }}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-[#141416] hover:bg-[#1C1C1F] border border-[#242426] text-white flex items-center justify-center transition-colors cursor-pointer will-change-transform"
            title="Minimize Player"
            aria-label="Minimize Player"
          >
            <ChevronDown className="w-5 h-5" />
          </motion.button>

          <div className="text-center">
            <span className="text-xs font-semibold tracking-wide uppercase text-neutral-400">
              {isXButtonEp ? 'The X Button' : 'The Comedy Button'} · {playMode === 'radio' ? 'Live' : 'Archive'}
            </span>
            {trimSilenceEnabled && isTrimmingSilence && (
              <p className="text-[11px] font-medium text-[#FACC15] mt-0.5">Trimming dead air</p>
            )}
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={() => {
              triggerHaptic(10);
              toggleFavorite(currentEpisode.id);
            }}
            className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors cursor-pointer border will-change-transform ${
              favorited
                ? isXButtonEp
                  ? 'bg-[#EC4899] border-[#EC4899] text-white'
                  : 'bg-[#FACC15] border-[#FACC15] text-black'
                : 'bg-[#141416] border-[#242426] text-neutral-400 hover:text-white hover:bg-[#1C1C1F]'
            }`}
            title={favorited ? 'Remove Favorite' : 'Save Favorite'}
            aria-label="Toggle favorite"
          >
            <Heart className={`w-4 h-4 ${favorited ? 'fill-current' : ''}`} />
          </motion.button>
        </div>

        {/* Native X Button Audio / Video Segmented Toggle with Shared-Element Pill */}
        {isXButtonEp && (
          <div className="flex justify-center">
            <div className="relative inline-flex items-center p-1 rounded-xl bg-[#141416] border border-[#242426]">
              <button
                type="button"
                onClick={() => handleSwitchMediaMode('audio')}
                className={`relative z-10 min-h-[36px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  mediaMode === 'audio' ? 'text-white' : 'text-neutral-400 hover:text-white'
                }`}
              >
                {mediaMode === 'audio' && (
                  <motion.span
                    layoutId="player-media-mode-pill"
                    transition={SPRING_PILL}
                    className="absolute inset-0 rounded-lg bg-[#EC4899] -z-10 will-change-transform"
                  />
                )}
                <Headphones className="w-3.5 h-3.5" />
                <span>Audio</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMediaMode('video')}
                className={`relative z-10 min-h-[36px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  mediaMode === 'video' ? 'text-white' : 'text-neutral-400 hover:text-white'
                }`}
              >
                {mediaMode === 'video' && (
                  <motion.span
                    layoutId="player-media-mode-pill"
                    transition={SPRING_PILL}
                    className="absolute inset-0 rounded-lg bg-[#EC4899] -z-10 will-change-transform"
                  />
                )}
                <Youtube className="w-3.5 h-3.5" />
                <span>Video</span>
              </button>
            </div>
          </div>
        )}

      {/* 2. Hero Artwork OR Native X Button Video Player (no starburst badge) */}
      {isXButtonEp && mediaMode === 'video' ? (
        <div>
          {youtubeVideoId ? (
            <div className="w-full aspect-video rounded-2xl overflow-hidden border border-[#242426] bg-black">
              <iframe
                src={buildYouTubeEmbedUrl(youtubeVideoId, currentTime)}
                title={currentEpisode.title}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>
          ) : (
            <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-[#242426] bg-[#141416] flex flex-col items-center justify-center p-6 text-center gap-3">
              <img
                src={getArtworkUrl(currentEpisode.imageUrl)}
                alt={currentEpisode.title}
                onError={handleImageError}
                className="absolute inset-0 w-full h-full object-cover opacity-15 blur-sm scale-105 pointer-events-none"
                referrerPolicy="no-referrer"
              />
              <div className="relative z-10 flex flex-col items-center gap-3 max-w-sm">
                <div className="w-12 h-12 rounded-xl bg-[#EC4899] text-white flex items-center justify-center">
                  <Youtube className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-white">
                  Watch The X Button on YouTube
                </p>
                <p className="text-xs text-neutral-300 leading-relaxed">
                  Open this episode directly on the official X Button YouTube channel.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <a
                    href={buildXButtonYouTubeSearchUrl(currentEpisode)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 py-2 rounded-full bg-[#EC4899] hover:bg-[#DB2777] text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <span>Find Episode on YouTube</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => handleSwitchMediaMode('audio')}
                    className="min-h-[44px] px-4 py-2 rounded-full bg-[#202024] hover:bg-[#2A2A30] text-white text-xs font-semibold cursor-pointer"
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
          onPointerDown={(e) => dragControls.start(e)}
          className="flex flex-col items-center justify-center pt-1 touch-none"
        >
          <div className="w-60 h-60 sm:w-72 sm:h-72 rounded-2xl overflow-hidden border border-[#242426] bg-[#141416]">
            <img
              src={getArtworkUrl(currentEpisode.imageUrl)}
              alt={currentEpisode.title}
              onError={handleImageError}
              className="w-full h-full object-cover pointer-events-none"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      )}

      {/* 3. Waveform Scrubber */}
      <div className="pt-1">
        <OscilloscopeWaveform
          currentTime={currentTime}
          duration={duration}
          onSeek={seek}
          isPlaying={isPlaying}
          accentColor={isXButtonEp ? 'pink' : 'yellow'}
          isLive={playMode === 'radio'}
        />
      </div>

      {/* 4. Episode Title & Metadata */}
      <div className="text-center space-y-1 px-2">
        <p className="text-xs font-medium text-neutral-400 tabular-nums">
          {currentEpisode.episodeNumber ? `Episode ${currentEpisode.episodeNumber} · ` : ''}
          {currentEpisode.pubDate ? formatDate(currentEpisode.pubDate) : 'Archive'}
        </p>
        <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight leading-snug">
          {stripShowPrefix(currentEpisode.title)}
        </h1>
      </div>

      {/* 5. Primary Transport Controls with Tactile Spring Press */}
      <div className="flex items-center justify-center gap-3 sm:gap-5 pt-1">
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_TAP}
          onClick={cycleSpeed}
          className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-[#141416] hover:bg-[#1C1C1F] border border-[#242426] text-neutral-200 hover:text-white text-xs font-bold tabular-nums flex items-center justify-center cursor-pointer transition-colors will-change-transform"
          title={`Speed: ${playbackRate}x (saved per show)`}
        >
          {playbackRate}x
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_TAP}
          onClick={() => {
            triggerHaptic(8);
            skip(-15);
          }}
          className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-[#141416] hover:bg-[#1C1C1F] border border-[#242426] text-neutral-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors relative will-change-transform"
          title="Rewind 15 seconds"
          aria-label="Rewind 15 seconds"
        >
          <RotateCcw className="w-5 h-5" />
          <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold tabular-nums text-white pointer-events-none mt-0.5">
            15
          </span>
        </motion.button>

        <ComedyPlayButton
          size="lg"
          variant={isXButtonEp ? 'pink' : 'yellow'}
          isPlaying={isPlaying}
          isBuffering={isBuffering}
          onClick={() => {
            triggerHaptic(12);
            if (mediaMode === 'video') setMediaMode('audio');
            togglePlay();
          }}
          title={isPlaying ? 'Pause' : 'Play Episode'}
          ariaLabel={isPlaying ? 'Pause' : 'Play Episode'}
        />

        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_TAP}
          onClick={() => {
            triggerHaptic(8);
            skip(30);
          }}
          className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-[#141416] hover:bg-[#1C1C1F] border border-[#242426] text-neutral-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors relative will-change-transform"
          title="Fast forward 30 seconds"
          aria-label="Fast forward 30 seconds"
        >
          <RotateCw className="w-5 h-5" />
          <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold tabular-nums text-white pointer-events-none mt-0.5">
            30
          </span>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_TAP}
          onClick={() => {
            triggerHaptic(8);
            openCastModal();
          }}
          className={`w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center cursor-pointer transition-colors border will-change-transform ${
            isCasting
              ? 'bg-[#FACC15] border-[#FACC15] text-black'
              : 'bg-[#141416] border-[#242426] text-neutral-200 hover:text-white hover:bg-[#1C1C1F]'
          }`}
          title={isCasting ? `Casting to ${castDeviceName || 'Device'}` : 'Cast Audio'}
          aria-label="Cast Audio"
        >
          <Cast className="w-5 h-5" />
        </motion.button>
      </div>

      {/* 6. Utility Strip: Save Bit, Queue, Studio, Share Time */}
      <div className="grid grid-cols-4 gap-2">
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_TAP}
          onClick={handleOpenSaveMoment}
          className="min-h-[52px] px-2 py-2 rounded-xl bg-[#141416] hover:bg-[#1C1C1F] border border-[#242426] flex flex-col items-center justify-center gap-1 text-neutral-200 transition-colors cursor-pointer will-change-transform"
        >
          <BookmarkPlus className={`w-4 h-4 ${isXButtonEp ? 'text-[#EC4899]' : 'text-[#FACC15]'}`} />
          <span className="text-[11px] font-semibold">Save Bit</span>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_TAP}
          onClick={() => {
            triggerHaptic(8);
            onOpenQueue?.('queue');
          }}
          className="min-h-[52px] px-2 py-2 rounded-xl bg-[#141416] hover:bg-[#1C1C1F] border border-[#242426] flex flex-col items-center justify-center gap-1 text-neutral-200 transition-colors cursor-pointer will-change-transform"
        >
          <ListMusic className="w-4 h-4 text-neutral-300" />
          <span className="text-[11px] font-semibold tabular-nums">
            Queue{queue.length > 0 ? ` (${queue.length})` : ''}
          </span>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_TAP}
          onClick={() => {
            triggerHaptic(8);
            onOpenAudioStudio?.();
          }}
          className={`min-h-[52px] px-2 py-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer will-change-transform ${
            activeMasteringCount > 0
              ? isXButtonEp
                ? 'bg-[#EC4899]/15 border-[#EC4899]/50 text-white'
                : 'bg-[#FACC15]/15 border-[#FACC15]/50 text-white'
              : 'bg-[#141416] hover:bg-[#1C1C1F] border-[#242426] text-neutral-200'
          }`}
        >
          <SlidersHorizontal
            className={`w-4 h-4 ${
              activeMasteringCount > 0
                ? isXButtonEp
                  ? 'text-[#EC4899]'
                  : 'text-[#FACC15]'
                : 'text-neutral-300'
            }`}
          />
          <span className="text-[11px] font-semibold tabular-nums">
            Studio{activeMasteringCount > 0 ? ` · ${activeMasteringCount}` : ''}
          </span>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_TAP}
          onClick={handleShareTimestamp}
          className="min-h-[52px] px-2 py-2 rounded-xl bg-[#141416] hover:bg-[#1C1C1F] border border-[#242426] flex flex-col items-center justify-center gap-1 text-neutral-200 transition-colors cursor-pointer will-change-transform"
        >
          <Share2 className="w-4 h-4 text-neutral-300" />
          <span className="text-[11px] font-semibold">Share</span>
        </motion.button>
      </div>

      {/* Inline Feedback Toast */}
      {feedbackToast && (
        <div className="px-4 py-2.5 rounded-xl bg-[#FACC15] text-black text-xs font-bold flex items-center justify-center gap-2">
          <Check className="w-4 h-4" />
          <span className="tabular-nums">{feedbackToast}</span>
        </div>
      )}

      {/* Quick Inline Save Bit Form */}
      {showNotePrompt && (
        <form
          onSubmit={handleConfirmSaveMoment}
          className="p-3.5 rounded-2xl bg-[#141416] border border-[#242426] space-y-2.5"
        >
          <div className="flex items-center justify-between text-xs">
            <span className={`font-semibold tabular-nums ${isXButtonEp ? 'text-[#EC4899]' : 'text-[#FACC15]'}`}>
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
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#0B0B0C] border border-[#242426] text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-neutral-500"
            />
            <button
              type="submit"
              className={`min-h-[44px] px-4 rounded-xl text-xs font-bold cursor-pointer shrink-0 ${
                isXButtonEp ? 'bg-[#EC4899] text-white' : 'bg-[#FACC15] text-black'
              }`}
            >
              Save
            </button>
          </div>
        </form>
      )}

      {/* Saved Moments in THIS Episode */}
      {episodeMoments.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-400 tabular-nums">
              Saved Bits ({episodeMoments.length})
            </h2>
            {onOpenQueue && (
              <button
                type="button"
                onClick={() => onOpenQueue('moments')}
                className={`text-xs font-semibold hover:underline cursor-pointer ${
                  isXButtonEp ? 'text-[#EC4899]' : 'text-[#FACC15]'
                }`}
              >
                All Best Bits
              </button>
            )}
          </div>

          <div className="rounded-xl bg-[#141416] border border-[#242426] divide-y divide-[#242426] overflow-hidden">
            {episodeMoments.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 p-2.5"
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
                      isXButtonEp ? 'bg-[#EC4899]/15 text-[#EC4899]' : 'bg-[#FACC15]/15 text-[#FACC15]'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-white truncate">
                      {m.note || 'Saved Moment'}
                    </p>
                    <p className="text-[11px] text-neutral-400 tabular-nums">
                      @ {formatSeconds(m.timestampSeconds)}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => deleteMoment(m.id)}
                  className="w-9 h-9 rounded-lg text-neutral-500 hover:text-white hover:bg-white/5 flex items-center justify-center cursor-pointer"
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
      <div className="pt-1 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
            About this Episode
          </h2>
          {onOpenNotes && (
            <button
              type="button"
              onClick={() => onOpenNotes(currentEpisode)}
              className={`text-xs font-semibold hover:underline cursor-pointer ${
                isXButtonEp ? 'text-[#EC4899]' : 'text-[#FACC15]'
              }`}
            >
              Full Notes ↗
            </button>
          )}
        </div>
        <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed bg-[#141416] p-4 rounded-xl border border-[#242426] line-clamp-5">
          {currentEpisode.description.replace(/<[^>]*>?/gm, '') || 'No additional show notes.'}
        </p>
      </div>
      </div>
    </motion.div>
  );
};
