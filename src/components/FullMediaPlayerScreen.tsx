import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import {
  motion,
  AnimatePresence,
  MotionValue,
  useTransform,
  useReducedMotion,
  PanInfo,
} from 'motion/react';
import { Episode } from '../types';
import { useAudio } from '../context/AudioContext';
import { useCast } from '../context/CastContext';
import { computeClientStreamTimeline } from '../utils/timelineScheduler';
import {
  formatDate,
  formatSeconds,
  formatCompactDuration,
  stripShowPrefix,
  cleanText,
} from '../utils/format';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import { triggerHaptic } from '../utils/haptics';
import { OscilloscopeWaveform } from './OscilloscopeWaveform';
import { ComedyPlayButton } from './ComedyPlayButton';
import {
  SPRING_SHEET,
  SPRING_TAP,
  SPRING_PLAYFUL,
  EASE_SNAPPY,
} from './MotionPrimitives';
import {
  ChevronDown,
  ChevronUp,
  Heart,
  RotateCcw,
  RotateCw,
  Cast,
  Share2,
  BookmarkPlus,
  ListMusic,
  SlidersHorizontal,
  Play,
  Trash2,
  Radio,
  Users,
  X,
} from 'lucide-react';

interface FullMediaPlayerScreenProps {
  episodes: Episode[];
  playerProgress: MotionValue<number>;
  isPlayerOpen: boolean;
  onDismiss: () => void;
  onDragProgressStart: () => void;
  onDragProgressMove: (progress: number) => void;
  onDragProgressEnd: (velocityY: number, progress: number) => void;
  onOpenQueue?: (tab?: 'queue' | 'moments') => void;
  onOpenAudioStudio?: () => void;
  onShowToast?: (message: string, onUndo?: () => void) => void;
}

/**
 * Parse inline timestamps like "14:22" or "1:04:10" from show notes so users can tap to jump.
 */
function extractTimestampsFromNotes(text: string): Array<{ label: string; seconds: number; context: string }> {
  if (!text) return [];
  const regex = /\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/g;
  const results: Array<{ label: string; seconds: number; context: string }> = [];
  const seen = new Set<number>();
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null && results.length < 12) {
    const hrs = match[1] ? parseInt(match[1], 10) : 0;
    const mins = parseInt(match[2], 10);
    const secs = parseInt(match[3], 10);
    if (mins >= 60 || secs >= 60) continue;
    const total = hrs * 3600 + mins * 60 + secs;
    if (seen.has(total)) continue;
    seen.add(total);

    const startIdx = Math.max(0, match.index - 12);
    const endIdx = Math.min(text.length, match.index + match[0].length + 48);
    const snippet = text.slice(startIdx, endIdx).replace(/\s+/g, ' ').trim();
    results.push({ label: match[0], seconds: total, context: snippet });
  }
  return results;
}

/**
 * Thumb-First Full Now Playing Sheet:
 * - Continuous 1:1 pointer-driven morph (`playerProgress` 0 -> 1), interruptible mid-flight
 * - Artwork shared-element scale/translate + subtle radial yellow breathing glow (zero CSS blur)
 * - Double-tap artwork to Favourite with heart-pulse animation + thumb-zone Favourite button
 * - Waveform, transport row, and 5-action bar anchored squarely in the lower 50–55%
 * - Single primary episode title + compact metadata line (no duplicate title)
 * - Live badge ONLY when synced to live edge @ 1x; swaps immediately to tappable "Return to Live" pill
 * - Peekable, draggable "About this Episode" bottom drawer (eliminating dead black gap)
 */
export const FullMediaPlayerScreen: React.FC<FullMediaPlayerScreenProps> = ({
  episodes,
  playerProgress,
  isPlayerOpen,
  onDismiss,
  onDragProgressStart,
  onDragProgressMove,
  onDragProgressEnd,
  onOpenQueue,
  onOpenAudioStudio,
  onShowToast,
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
    playEpisode,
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
  const prefersReducedMotion = useReducedMotion();

  const [isVisible, setIsVisible] = useState(isPlayerOpen);
  const [isNotesExpanded, setIsNotesExpanded] = useState(false);
  const [showNotePrompt, setShowNotePrompt] = useState(false);
  const [momentNote, setMomentNote] = useState('');
  const [capturedTimestamp, setCapturedTimestamp] = useState(0);
  const [lastDroppedPin, setLastDroppedPin] = useState<{ id: string; timestampSeconds: number } | null>(null);
  const [heartPulseKey, setHeartPulseKey] = useState(0);
  const [liveClockTick, setLiveClockTick] = useState(0);

  const dismissBtnRef = useRef<HTMLButtonElement>(null);
  const lastArtTapRef = useRef<number>(0);

  // Keep DOM interactive while playerProgress > 0.01 (supports drag-up from closed state)
  useEffect(() => {
    const unsub = playerProgress.on('change', (v) => {
      setIsVisible(v > 0.005);
    });
    setIsVisible(playerProgress.get() > 0.005 || isPlayerOpen);
    return unsub;
  }, [playerProgress, isPlayerOpen]);

  // Focus & Escape handling when sheet opens
  useEffect(() => {
    if (!isPlayerOpen) {
      setIsNotesExpanded(false);
      setShowNotePrompt(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isNotesExpanded) setIsNotesExpanded(false);
        else if (showNotePrompt) setShowNotePrompt(false);
        else onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlayerOpen, isNotesExpanded, showNotePrompt, onDismiss]);

  // Refresh live edge offset every 2 seconds while in radio mode so Return to Live is always exact
  useEffect(() => {
    if (playMode !== 'radio' || !isVisible) return;
    const id = window.setInterval(() => setLiveClockTick((t) => t + 1), 2000);
    return () => window.clearInterval(id);
  }, [playMode, isVisible]);

  // Continuous GPU transforms driven directly by playerProgress (0 -> 1)
  const sheetY = useTransform(playerProgress, (p) => {
    const clamped = Math.max(0, p);
    const overdrag = p > 1 ? -(p - 1) * 28 : 0; // subtle rubber-band upward pull
    return `calc(${(1 - Math.min(1, clamped)) * 100}% + ${overdrag}px)`;
  });
  const sheetOpacity = useTransform(playerProgress, [0, 0.08], [0, 1]);

  // Shared-element artwork morph (scales from mini-player thumbnail up to centered hero artwork)
  const artScale = useTransform(playerProgress, [0, 1], [0.42, 1]);
  const artY = useTransform(playerProgress, [0, 1], [86, 0]);
  const artX = useTransform(playerProgress, [0, 1], [-88, 0]);

  // Staggered rise of lower controls as sheet expands
  const titleY = useTransform(playerProgress, [0.2, 1], [22, 0]);
  const titleOpacity = useTransform(playerProgress, [0.2, 0.85], [0, 1]);
  const waveY = useTransform(playerProgress, [0.28, 1], [28, 0]);
  const waveOpacity = useTransform(playerProgress, [0.28, 0.9], [0, 1]);
  const transportY = useTransform(playerProgress, [0.35, 1], [34, 0]);
  const transportOpacity = useTransform(playerProgress, [0.35, 0.95], [0, 1]);

  // Pull-to-dismiss pointer arbitration anywhere outside waveform & expanded notes
  const dragRef = useRef<{
    active: boolean;
    dragging: boolean;
    pointerId: number | null;
    startY: number;
    startX: number;
    startProgress: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    latestProgress: number;
  }>({
    active: false,
    dragging: false,
    pointerId: null,
    startY: 0,
    startX: 0,
    startProgress: 1,
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
    latestProgress: 1,
  });

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isNotesExpanded) return;
    if ((e.target as HTMLElement).closest('[data-no-sheet-drag="true"], button, input, form')) {
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    dragRef.current = {
      active: true,
      dragging: false,
      pointerId: e.pointerId,
      startY: e.clientY,
      startX: e.clientX,
      startProgress: playerProgress.get(),
      lastY: e.clientY,
      lastTime: performance.now(),
      velocityY: 0,
      latestProgress: playerProgress.get(),
    };
  };

  const handleSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    const dy = e.clientY - d.startY;
    const dx = e.clientX - d.startX;

    if (!d.dragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.25) {
        d.dragging = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        onDragProgressStart();
      } else if (Math.abs(dx) > 16) {
        d.active = false;
        return;
      } else {
        return;
      }
    }

    const now = performance.now();
    const dt = Math.max(1, now - d.lastTime);
    d.velocityY = ((e.clientY - d.lastY) / dt) * 1000;
    d.lastY = e.clientY;
    d.lastTime = now;

    const travelHeight = Math.max(360, window.innerHeight * 0.78);
    let nextProgress = d.startProgress - dy / travelHeight;
    if (nextProgress > 1) {
      // Gentle rubber-band resistance past fully open
      nextProgress = 1 + (nextProgress - 1) * 0.25;
    } else if (nextProgress < 0) {
      nextProgress = 0;
    }
    d.latestProgress = nextProgress;
    onDragProgressMove(nextProgress);
  };

  const handleSheetPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active) return;

    const wasDragging = d.dragging;
    if (d.pointerId !== null) {
      try {
        e.currentTarget.releasePointerCapture?.(d.pointerId);
      } catch {}
    }

    d.active = false;
    d.dragging = false;
    d.pointerId = null;

    if (wasDragging) {
      onDragProgressEnd(d.velocityY, d.latestProgress);
    }
  };

  // Compute real-time live edge status
  const liveStatus = useMemo(() => {
    void liveClockTick;
    if (playMode !== 'radio' || !currentEpisode || episodes.length === 0) {
      return {
        isLiveEpisode: false,
        isAtLiveEdge: false,
        liveEdgeSeconds: null as number | null,
        onAirEpisode: null as Episode | null,
        onAirOffset: 0,
      };
    }

    try {
      const timeline = computeClientStreamTimeline(episodes);
      const onAirEp = timeline.onAir.episode;
      const onAirOffset = Math.max(0, timeline.onAir.currentOffsetSeconds || 0);
      const isLiveEp = onAirEp?.id === currentEpisode.id;
      const withinLiveEdge =
        isLiveEp &&
        Math.abs(playbackRate - 1) < 0.02 &&
        Math.abs(currentTime - onAirOffset) <= 18;

      return {
        isLiveEpisode: isLiveEp,
        isAtLiveEdge: withinLiveEdge,
        liveEdgeSeconds: isLiveEp ? onAirOffset : null,
        onAirEpisode: onAirEp,
        onAirOffset,
      };
    } catch {
      return {
        isLiveEpisode: false,
        isAtLiveEdge: false,
        liveEdgeSeconds: null,
        onAirEpisode: null,
        onAirOffset: 0,
      };
    }
  }, [playMode, currentEpisode, episodes, playbackRate, currentTime, liveClockTick]);

  const handleReturnToLive = useCallback(() => {
    triggerHaptic(12);
    if (Math.abs(playbackRate - 1) >= 0.02) {
      setPlaybackRate(1);
    }
    if (liveStatus.onAirEpisode) {
      if (currentEpisode?.id === liveStatus.onAirEpisode.id) {
        seek(liveStatus.onAirOffset);
        if (!isPlaying) togglePlay();
      } else {
        playEpisode(liveStatus.onAirEpisode, liveStatus.onAirOffset, 'radio');
      }
    }
    onShowToast?.('Synced to Live Edge');
  }, [
    playbackRate,
    setPlaybackRate,
    liveStatus,
    currentEpisode,
    seek,
    isPlaying,
    togglePlay,
    playEpisode,
    onShowToast,
  ]);

  const episodeMoments = useMemo(() => {
    if (!currentEpisode) return [];
    return savedMoments.filter((m) => m.episodeId === currentEpisode.id);
  }, [savedMoments, currentEpisode]);

  const cleanShowNotes = useMemo(() => {
    if (!currentEpisode?.description) return '';
    return cleanText(currentEpisode.description);
  }, [currentEpisode?.description]);

  const parsedTimestamps = useMemo(
    () => extractTimestampsFromNotes(cleanShowNotes),
    [cleanShowNotes]
  );

  if (!currentEpisode) return null;

  const favorited = isFavorite(currentEpisode.id);
  const activeMasteringCount =
    (voiceBoostEnabled ? 1 : 0) + (loudnessLevelingEnabled ? 1 : 0) + (trimSilenceEnabled ? 1 : 0);

  const primaryTitle = stripShowPrefix(currentEpisode.title);
  const compactDur = formatCompactDuration(currentEpisode.duration, currentEpisode.durationSeconds);
  const metadataParts = [
    currentEpisode.pubDate ? formatDate(currentEpisode.pubDate) : null,
    compactDur || null,
  ].filter(Boolean);

  const cycleSpeed = () => {
    triggerHaptic(8);
    const speeds = [1, 1.25, 1.5, 1.75, 2];
    const idx = speeds.findIndex((s) => Math.abs(s - playbackRate) < 0.02);
    setPlaybackRate(speeds[(idx + 1) % speeds.length]);
  };

  const handleArtworkTap = () => {
    const now = Date.now();
    if (now - lastArtTapRef.current < 320) {
      lastArtTapRef.current = 0;
      triggerHaptic(12);
      const wasFav = favorited;
      toggleFavorite(currentEpisode.id);
      if (!wasFav) {
        setHeartPulseKey((k) => k + 1);
      }
      onShowToast?.(wasFav ? 'Removed from Saved' : 'Added to Saved Episodes');
    } else {
      lastArtTapRef.current = now;
    }
  };

  // Instant Save Bit pin drop onto waveform + optional label editor
  const handleSaveBitAction = () => {
    const ts = Math.floor(currentTime);
    triggerHaptic(12);
    const saved = saveMoment(currentEpisode, ts, '');
    setLastDroppedPin({ id: saved.id, timestampSeconds: ts });
    window.setTimeout(() => {
      setLastDroppedPin((prev) => (prev?.id === saved.id ? null : prev));
    }, 1800);
    setCapturedTimestamp(ts);
    setMomentNote('');
    setShowNotePrompt(true);
    onShowToast?.(`Bit pinned @ ${formatSeconds(ts)}`);
  };

  const handleUpdateBitNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (momentNote.trim()) {
      // Save with label (updates latest moment if user entered a label)
      const latest = episodeMoments[0];
      if (latest && Math.abs(latest.timestampSeconds - capturedTimestamp) <= 1) {
        deleteMoment(latest.id);
      }
      saveMoment(currentEpisode, capturedTimestamp, momentNote.trim());
      onShowToast?.(`Labeled bit @ ${formatSeconds(capturedTimestamp)}`);
    }
    setShowNotePrompt(false);
    setMomentNote('');
  };

  const handleShareTimestamp = async () => {
    const shareUrl = buildMomentShareUrl(currentEpisode, currentTime);
    const label = `${primaryTitle} @ ${formatSeconds(currentTime)}`;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: label,
          text: `Listen to ${label}`,
          url: shareUrl,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      triggerHaptic(10);
      onShowToast?.(`Copied link @ ${formatSeconds(currentTime)}`);
    } catch {
      onShowToast?.('Could not copy share link');
    }
  };

  const handleNotesDrawerDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (!isNotesExpanded && (info.offset.y < -48 || info.velocity.y < -360)) {
      triggerHaptic(8);
      setIsNotesExpanded(true);
    } else if (isNotesExpanded && (info.offset.y > 64 || info.velocity.y > 380)) {
      triggerHaptic(8);
      setIsNotesExpanded(false);
    }
  };

  return (
    <motion.div
      role="dialog"
      aria-modal={isPlayerOpen}
      aria-label="Now Playing"
      aria-hidden={!isVisible}
      style={{ y: sheetY, opacity: sheetOpacity }}
      onPointerDown={handleSheetPointerDown}
      onPointerMove={handleSheetPointerMove}
      onPointerUp={handleSheetPointerUp}
      onPointerCancel={handleSheetPointerUp}
      className={`fixed inset-0 z-[60] h-[100dvh] bg-black flex flex-col justify-between overflow-hidden overscroll-contain select-none will-change-transform ${
        isVisible ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      {/* 1. TOP HEADER & LIVE / RETURN-TO-LIVE STATUS */}
      <header className="w-full max-w-xl mx-auto px-4 pt-[calc(10px+env(safe-area-inset-top))] shrink-0">
        {/* Subtle Drag Indicator */}
        <div className="flex justify-center pb-2" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        <div className="flex items-center justify-between gap-2">
          {/* Subtle Top-Left Dismiss Chevron (>= 44x44px) */}
          <motion.button
            ref={dismissBtnRef}
            type="button"
            whileTap={{ scale: 0.92 }}
            transition={SPRING_TAP}
            onClick={() => {
              triggerHaptic(8);
              onDismiss();
            }}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-[#0E0E0E] hover:bg-[#161616] border border-[#1F1F22] text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer will-change-transform"
            aria-label="Minimize Now Playing"
          >
            <ChevronDown className="w-5 h-5" />
          </motion.button>

          {/* Live Badge vs. Return to Live Pill */}
          <div className="flex flex-col items-center justify-center min-w-0">
            {playMode === 'radio' ? (
              liveStatus.isAtLiveEdge ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0E0E0E] border border-[#FFD400]/45">
                  <span className="w-2 h-2 rounded-full bg-[#FFD400]" aria-hidden="true" />
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#FFD400]">
                    Live On Air
                  </span>
                </div>
              ) : (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_TAP}
                  onClick={handleReturnToLive}
                  className="min-h-[36px] px-3.5 rounded-full bg-[#FFD400] hover:bg-[#EAB308] text-black inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider cursor-pointer will-change-transform"
                  aria-label="Return to Live broadcast edge"
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Return to Live</span>
                </motion.button>
              )
            ) : (
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                Archive{currentEpisode.episodeNumber ? ` · #${currentEpisode.episodeNumber}` : ''}
              </span>
            )}

            {trimSilenceEnabled && isTrimmingSilence && (
              <span className="text-[10px] font-semibold text-[#FFD400] mt-0.5">
                Trimming dead air
              </span>
            )}
          </div>

          {/* Right Spacer to keep header perfectly balanced */}
          <div className="w-11 h-11 shrink-0" aria-hidden="true" />
        </div>
      </header>

      {/* 2. UPPER HERO ARTWORK WITH RADIAL BREATHING GLOW + DOUBLE-TAP FAVOURITE */}
      <div className="flex-1 min-h-0 flex items-center justify-center px-6 py-2">
        <motion.div
          style={{ scale: artScale, y: artY, x: artX }}
          onClick={handleArtworkTap}
          className="relative w-[min(52vw,236px)] h-[min(52vw,236px)] sm:w-60 sm:h-60 flex items-center justify-center cursor-pointer will-change-transform"
        >
          {/* Subtle low-opacity radial yellow ambient glow (pure radial-gradient + GPU transform/opacity, ZERO CSS blur) */}
          <motion.div
            aria-hidden="true"
            animate={
              isPlaying && !prefersReducedMotion
                ? { scale: [0.96, 1.07, 0.96], opacity: [0.16, 0.28, 0.16] }
                : { scale: 0.92, opacity: 0.06 }
            }
            transition={
              isPlaying && !prefersReducedMotion
                ? { duration: 4.2, repeat: Infinity, ease: 'easeInOut' }
                : { duration: 0.35, ease: EASE_SNAPPY }
            }
            style={{
              background:
                'radial-gradient(circle, rgba(255, 212, 0, 0.55) 0%, rgba(255, 212, 0, 0.14) 44%, rgba(0, 0, 0, 0) 72%)',
            }}
            className="absolute -inset-12 rounded-full pointer-events-none will-change-transform"
          />

          {/* Matte Framed Artwork */}
          <div className="relative z-10 w-full h-full rounded-2xl overflow-hidden border border-[#242428] bg-[#0E0E0E] shadow-2xl">
            <img
              src={getArtworkUrl(currentEpisode.imageUrl)}
              alt={primaryTitle}
              onError={handleImageError}
              className="w-full h-full object-cover pointer-events-none"
              referrerPolicy="no-referrer"
            />

            {/* Double-Tap Heart Pulse Animation */}
            <AnimatePresence>
              {heartPulseKey > 0 && (
                <motion.div
                  key={heartPulseKey}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: [0.5, 1.25, 1], opacity: [0, 1, 0] }}
                  transition={{ duration: 0.65, ease: EASE_SNAPPY }}
                  className="absolute inset-0 flex items-center justify-center pointer-events-none"
                  aria-hidden="true"
                >
                  <Heart className="w-20 h-20 text-[#FFD400] fill-[#FFD400]" />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>

      {/* 3. LOWER 50–55% THUMB CONTROL STACK (Title, Waveform, Transport, 5-Action Bar) */}
      <div className="w-full max-w-xl mx-auto px-4 sm:px-6 pb-3 space-y-3.5 shrink-0">
        {/* Single Primary Title + Compact Metadata Line (No Duplicate Title) */}
        <motion.div
          style={{ y: titleY, opacity: titleOpacity }}
          className="text-center space-y-1 px-1 will-change-transform"
        >
          <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight leading-snug line-clamp-2">
            {primaryTitle}
          </h1>
          <p className="text-xs font-medium text-neutral-400 tabular-nums">
            {metadataParts.join(' · ') || 'The Comedy Button'}
          </p>
        </motion.div>

        {/* Tactile 60fps Waveform Scrubber */}
        <motion.div
          style={{ y: waveY, opacity: waveOpacity }}
          className="will-change-transform"
        >
          <OscilloscopeWaveform
            currentTime={currentTime}
            duration={duration}
            onSeek={seek}
            isPlaying={isPlaying}
            playbackRate={playbackRate}
            episodeId={currentEpisode.id}
            isLive={liveStatus.isAtLiveEdge}
            liveEdgeSeconds={liveStatus.liveEdgeSeconds}
            savedMarkers={episodeMoments}
            lastDroppedPin={lastDroppedPin}
          />
        </motion.div>

        {/* Inline Label Editor right after Save Bit pin drop */}
        <AnimatePresence>
          {showNotePrompt && (
            <motion.form
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={SPRING_PLAYFUL}
              onSubmit={handleUpdateBitNote}
              data-no-sheet-drag="true"
              className="p-2.5 rounded-xl bg-[#0E0E0E] border border-[#FFD400]/55 flex items-center gap-2"
            >
              <input
                type="text"
                value={momentNote}
                onChange={(e) => setMomentNote(e.target.value)}
                placeholder={`Label bit @ ${formatSeconds(capturedTimestamp)} (optional)`}
                autoFocus
                className="flex-1 min-h-[40px] px-2.5 rounded-lg bg-black border border-[#1F1F22] text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-[#FFD400]"
              />
              <button
                type="submit"
                className="min-h-[40px] px-3.5 rounded-lg bg-[#FFD400] text-black text-xs font-extrabold cursor-pointer shrink-0"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setShowNotePrompt(false)}
                className="w-10 h-10 rounded-lg text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Close label input"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.form>
          )}
        </AnimatePresence>

        {/* Primary Transport Row: 1x, -15s, Play/Pause, +30s, Cast */}
        <motion.div
          style={{ y: transportY, opacity: transportOpacity }}
          className="space-y-3.5 will-change-transform"
        >
          <div className="flex items-center justify-center gap-3.5 sm:gap-5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={SPRING_TAP}
              onClick={cycleSpeed}
              className={`w-12 h-12 min-w-[48px] min-h-[48px] rounded-full border text-xs font-extrabold tabular-nums flex items-center justify-center cursor-pointer transition-colors will-change-transform ${
                Math.abs(playbackRate - 1) >= 0.02
                  ? 'bg-[#161616] border-[#FFD400] text-[#FFD400]'
                  : 'bg-[#0E0E0E] hover:bg-[#161616] border-[#1F1F22] text-neutral-200'
              }`}
              title={`Playback Speed: ${playbackRate}x`}
              aria-label={`Playback speed ${playbackRate}x`}
            >
              {playbackRate}x
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={SPRING_TAP}
              onClick={() => {
                triggerHaptic(8);
                skip(-15);
              }}
              className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-[#0E0E0E] hover:bg-[#161616] border border-[#1F1F22] text-neutral-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors relative will-change-transform"
              aria-label="Rewind 15 seconds"
            >
              <RotateCcw className="w-5 h-5" />
              <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold tabular-nums text-white pointer-events-none mt-0.5">
                15
              </span>
            </motion.button>

            <ComedyPlayButton
              size="lg"
              variant="yellow"
              isPlaying={isPlaying}
              isBuffering={isBuffering}
              onClick={() => {
                triggerHaptic(12);
                togglePlay();
              }}
              title={isPlaying ? 'Pause' : 'Play'}
              ariaLabel={isPlaying ? 'Pause' : 'Play'}
            />

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={SPRING_TAP}
              onClick={() => {
                triggerHaptic(8);
                skip(30);
              }}
              className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-[#0E0E0E] hover:bg-[#161616] border border-[#1F1F22] text-neutral-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors relative will-change-transform"
              aria-label="Fast forward 30 seconds"
            >
              <RotateCw className="w-5 h-5" />
              <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold tabular-nums text-white pointer-events-none mt-0.5">
                30
              </span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={SPRING_TAP}
              onClick={() => {
                triggerHaptic(8);
                openCastModal();
              }}
              className={`w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center cursor-pointer transition-colors border will-change-transform ${
                isCasting
                  ? 'bg-[#FFD400] border-[#FFD400] text-black'
                  : 'bg-[#0E0E0E] border-[#1F1F22] text-neutral-200 hover:text-white hover:bg-[#161616]'
              }`}
              title={isCasting ? `Casting to ${castDeviceName || 'Device'}` : 'Cast Audio'}
              aria-label="Cast Audio"
            >
              <Cast className="w-5 h-5" />
            </motion.button>
          </div>

          {/* 5-Action Secondary Thumb Bar (Favourite integrated in thumb reach!) */}
          <div className="grid grid-cols-5 gap-1.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={SPRING_PLAYFUL}
              onClick={() => {
                triggerHaptic(10);
                const prev = favorited;
                toggleFavorite(currentEpisode.id);
                onShowToast?.(prev ? 'Removed from Saved' : 'Saved Episode');
              }}
              className={`min-h-[50px] px-1 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer will-change-transform ${
                favorited
                  ? 'bg-[#FFD400]/14 border-[#FFD400]/65 text-[#FFD400]'
                  : 'bg-[#0E0E0E] hover:bg-[#161616] border-[#1F1F22] text-neutral-300'
              }`}
              aria-label={favorited ? 'Remove Favourite' : 'Favourite Episode'}
            >
              <Heart className={`w-4 h-4 ${favorited ? 'fill-current' : ''}`} />
              <span className="text-[10px] font-bold">{favorited ? 'Liked' : 'Like'}</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={SPRING_PLAYFUL}
              onClick={handleSaveBitAction}
              className="min-h-[50px] px-1 py-1.5 rounded-xl bg-[#0E0E0E] hover:bg-[#161616] border border-[#1F1F22] flex flex-col items-center justify-center gap-1 text-neutral-200 transition-colors cursor-pointer will-change-transform"
              aria-label="Save Bit at current timestamp"
            >
              <BookmarkPlus className="w-4 h-4 text-[#FFD400]" />
              <span className="text-[10px] font-bold">Save Bit</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={SPRING_TAP}
              onClick={() => {
                triggerHaptic(8);
                onOpenQueue?.('queue');
              }}
              className="min-h-[50px] px-1 py-1.5 rounded-xl bg-[#0E0E0E] hover:bg-[#161616] border border-[#1F1F22] flex flex-col items-center justify-center gap-1 text-neutral-200 transition-colors cursor-pointer will-change-transform"
              aria-label="Open Up Next Queue"
            >
              <ListMusic className="w-4 h-4 text-neutral-300" />
              <span className="text-[10px] font-bold tabular-nums">
                Queue{queue.length > 0 ? ` (${queue.length})` : ''}
              </span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={SPRING_TAP}
              onClick={() => {
                triggerHaptic(8);
                onOpenAudioStudio?.();
              }}
              className={`min-h-[50px] px-1 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer will-change-transform ${
                activeMasteringCount > 0
                  ? 'bg-[#FFD400]/14 border-[#FFD400]/65 text-[#FFD400]'
                  : 'bg-[#0E0E0E] hover:bg-[#161616] border-[#1F1F22] text-neutral-200'
              }`}
              aria-label="Open Audio Studio"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span className="text-[10px] font-bold tabular-nums">
                Studio{activeMasteringCount > 0 ? ` · ${activeMasteringCount}` : ''}
              </span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={SPRING_TAP}
              onClick={handleShareTimestamp}
              className="min-h-[50px] px-1 py-1.5 rounded-xl bg-[#0E0E0E] hover:bg-[#161616] border border-[#1F1F22] flex flex-col items-center justify-center gap-1 text-neutral-200 transition-colors cursor-pointer will-change-transform"
              aria-label="Share current timestamp"
            >
              <Share2 className="w-4 h-4 text-neutral-300" />
              <span className="text-[10px] font-bold">Share</span>
            </motion.button>
          </div>
        </motion.div>
      </div>

      {/* 4. PEEKABLE, DRAGGABLE "ABOUT THIS EPISODE" BOTTOM DRAWER (Eliminates Dead Black Gap) */}
      <motion.div
        data-no-sheet-drag="true"
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.2, bottom: 0.2 }}
        onDragEnd={handleNotesDrawerDragEnd}
        className="relative z-20 w-full max-w-xl mx-auto rounded-t-2xl bg-[#0E0E0E] border-t border-x border-[#1F1F22] px-4 pt-2 pb-[calc(12px+env(safe-area-inset-bottom))] shrink-0 touch-none"
      >
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            setIsNotesExpanded(true);
          }}
          className="w-full text-left cursor-pointer focus-visible:outline-none"
          aria-label="Expand About this Episode drawer"
        >
          <div className="flex justify-center pb-2" aria-hidden="true">
            <div className="w-9 h-1 rounded-full bg-white/25" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-300">
                About this Episode
              </span>
              {episodeMoments.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#FFD400]/16 text-[#FFD400] text-[10px] font-extrabold tabular-nums">
                  {episodeMoments.length} bit{episodeMoments.length === 1 ? '' : 's'}
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FFD400]">
              <span>Full Notes</span>
              <ChevronUp className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="text-xs text-neutral-400 truncate mt-1">
            {cleanShowNotes || 'Tap or drag up for episode details, guest credits & saved bits.'}
          </p>
        </button>
      </motion.div>

      {/* EXPANDED FULL SHOW NOTES & SAVED BITS DRAWER */}
      <AnimatePresence>
        {isNotesExpanded && (
          <div
            data-no-sheet-drag="true"
            className="fixed inset-0 z-30 flex flex-col justify-end"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setIsNotesExpanded(false)}
              className="absolute inset-0 bg-black/82"
            />

            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={SPRING_SHEET}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.08, bottom: 0.45 }}
              onDragEnd={handleNotesDrawerDragEnd}
              className="relative z-10 w-full max-w-xl mx-auto h-[78dvh] rounded-t-3xl bg-[#0E0E0E] border-t border-x border-[#242428] flex flex-col overflow-hidden will-change-transform"
            >
              {/* Drawer Header */}
              <div className="px-4 pt-2.5 pb-3 border-b border-[#1F1F22] shrink-0 touch-none">
                <div className="flex justify-center pb-2" aria-hidden="true">
                  <div className="w-10 h-1 rounded-full bg-white/25" />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-extrabold text-white truncate">
                      {primaryTitle}
                    </h2>
                    <p className="text-[11px] text-neutral-400 tabular-nums mt-0.5">
                      {metadataParts.join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsNotesExpanded(false)}
                    className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-[#161616] border border-[#242428] text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                    aria-label="Collapse Show Notes"
                  >
                    <ChevronDown className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Scrollable Notes, Guests, Timestamps & Saved Bits */}
              <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-5 pb-[calc(28px+env(safe-area-inset-bottom))]">
                {/* Guest Credits */}
                {currentEpisode.detectedGuests && currentEpisode.detectedGuests.length > 0 && (
                  <section className="space-y-2">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#FFD400]" />
                      <span>Featuring</span>
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {currentEpisode.detectedGuests.map((guest) => (
                        <span
                          key={guest}
                          className="px-2.5 py-1 rounded-lg bg-[#161616] border border-[#242428] text-xs font-semibold text-white"
                        >
                          {guest}
                        </span>
                      ))}
                    </div>
                  </section>
                )}

                {/* Saved Bits in This Episode */}
                {episodeMoments.length > 0 && (
                  <section className="space-y-2">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 tabular-nums">
                      Saved Bits ({episodeMoments.length})
                    </h3>
                    <div className="rounded-xl bg-black border border-[#1F1F22] divide-y divide-[#1F1F22] overflow-hidden">
                      {episodeMoments.map((m) => (
                        <div key={m.id} className="flex items-center justify-between gap-2 p-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(10);
                              seek(m.timestampSeconds);
                              if (!isPlaying) togglePlay();
                              setIsNotesExpanded(false);
                            }}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <span className="w-9 h-9 rounded-lg bg-[#FFD400]/14 text-[#FFD400] flex items-center justify-center shrink-0">
                              <Play className="w-3.5 h-3.5 fill-current" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-white truncate">
                                {m.note || 'Saved Bit'}
                              </p>
                              <p className="text-[11px] text-[#FFD400] font-mono-numbers">
                                @ {formatSeconds(m.timestampSeconds)}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(8);
                              deleteMoment(m.id);
                            }}
                            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-neutral-500 hover:text-white hover:bg-[#161616] flex items-center justify-center cursor-pointer shrink-0"
                            aria-label="Delete saved bit"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Detected Timestamps */}
                {parsedTimestamps.length > 0 && (
                  <section className="space-y-2">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                      Timestamps
                    </h3>
                    <div className="rounded-xl bg-black border border-[#1F1F22] divide-y divide-[#1F1F22] overflow-hidden">
                      {parsedTimestamps.map((ts) => (
                        <button
                          key={ts.seconds}
                          type="button"
                          onClick={() => {
                            triggerHaptic(8);
                            seek(ts.seconds);
                            if (!isPlaying) togglePlay();
                            setIsNotesExpanded(false);
                          }}
                          className="w-full px-3 py-2.5 text-left hover:bg-[#161616] flex items-center gap-3 cursor-pointer"
                        >
                          <span className="text-xs font-extrabold text-[#FFD400] font-mono-numbers shrink-0">
                            {ts.label}
                          </span>
                          <span className="text-xs text-neutral-300 truncate">{ts.context}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* Full Show Notes */}
                <section className="space-y-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    Show Notes
                  </h3>
                  <p className="text-sm text-neutral-300 leading-relaxed whitespace-pre-line">
                    {cleanShowNotes || 'No additional show notes available for this episode.'}
                  </p>
                </section>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
