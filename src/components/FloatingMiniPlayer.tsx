import React, { useRef } from 'react';
import { motion, MotionValue, useTransform } from 'motion/react';
import { useAudio } from '../context/AudioContext';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import { formatSeconds, stripShowPrefix } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import {
  AnimatedPlayPauseIcon,
  LiveEqualizer,
  SPRING_TAP,
} from './MotionPrimitives';
import { RotateCw } from 'lucide-react';

interface FloatingMiniPlayerProps {
  visible: boolean;
  playerProgress: MotionValue<number>;
  isPlayerOpen: boolean;
  onExpandPlayer: () => void;
  onDragProgressStart: () => void;
  onDragProgressMove: (progress: number) => void;
  onDragProgressEnd: (velocityY: number, progress: number) => void;
}

/**
 * Single Playback Anchor & Upward-Drag Trigger for the Now Playing shared-element morph.
 * - Solid matte high-opacity bar (`rgba(10, 10, 10, 0.94)`, strictly zero backdrop-blur)
 * - Continuous 1:1 pointer-driven upward drag (`0 -> 1`), interruptible mid-flight
 * - Fades cleanly inside the first 28% of Now Playing sheet expansion
 */
export const FloatingMiniPlayer: React.FC<FloatingMiniPlayerProps> = ({
  visible,
  playerProgress,
  isPlayerOpen,
  onExpandPlayer,
  onDragProgressStart,
  onDragProgressMove,
  onDragProgressEnd,
}) => {
  const {
    currentEpisode,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    playMode,
    togglePlay,
    skip,
  } = useAudio();

  const barOpacity = useTransform(playerProgress, [0, 0.28], [1, 0]);
  const barY = useTransform(playerProgress, [0, 0.28], [0, -10]);

  const dragRef = useRef<{
    active: boolean;
    dragging: boolean;
    pointerId: number | null;
    startY: number;
    startX: number;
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
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
    latestProgress: 0,
  });

  if (!visible || !currentEpisode) return null;

  const progressRatio =
    duration > 0 && isFinite(duration)
      ? Math.max(0, Math.min(1, currentTime / duration))
      : 0;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-no-drag="true"]')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    dragRef.current = {
      active: true,
      dragging: false,
      pointerId: e.pointerId,
      startY: e.clientY,
      startX: e.clientX,
      lastY: e.clientY,
      lastTime: performance.now(),
      velocityY: 0,
      latestProgress: playerProgress.get(),
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    const dy = e.clientY - d.startY;
    const dx = e.clientX - d.startX;

    if (!d.dragging) {
      if (dy < -8 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        d.dragging = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        onDragProgressStart();
      } else if (Math.abs(dx) > 14) {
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

    const travelHeight = Math.max(320, window.innerHeight * 0.72);
    const nextProgress = Math.max(0, Math.min(1, -dy / travelHeight));
    d.latestProgress = nextProgress;
    onDragProgressMove(nextProgress);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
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
    } else {
      triggerHaptic(8);
      onExpandPlayer();
    }
  };

  return (
    <motion.div
      style={{ opacity: barOpacity, y: barY }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-40 bg-[#0A0A0A] border-t border-[#1F1F22] select-none touch-none will-change-transform ${
        isPlayerOpen ? 'pointer-events-none' : ''
      }`}
    >
      {/* Hairline GPU-accelerated progress bar (transform scaleX only) */}
      <div className="h-[2px] w-full bg-[#18181B] overflow-hidden">
        <div
          className="h-full w-full origin-left transition-transform duration-200 will-change-transform bg-[#FFD400]"
          style={{ transform: `scaleX(${progressRatio})` }}
        />
      </div>

      <div className="max-w-4xl mx-auto px-3 sm:px-6 h-[62px] flex items-center gap-2.5">
        {/* Track Info Trigger (Tap or Drag Up) */}
        <div
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              triggerHaptic(8);
              onExpandPlayer();
            }
          }}
          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD400] rounded-lg"
          aria-label={`Open Now Playing for ${stripShowPrefix(currentEpisode.title)}`}
        >
          <div className="w-11 h-11 rounded-lg overflow-hidden border border-[#242428] shrink-0 bg-black">
            <img
              src={getArtworkUrl(currentEpisode.imageUrl)}
              alt={stripShowPrefix(currentEpisode.title)}
              onError={handleImageError}
              className="w-full h-full object-cover pointer-events-none"
              referrerPolicy="no-referrer"
            />
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-[13px] sm:text-sm font-bold text-white tracking-tight truncate">
              {stripShowPrefix(currentEpisode.title)}
            </p>
            <div className="flex items-center gap-1.5 text-[11px] text-neutral-400 truncate mt-0.5 tabular-nums">
              <LiveEqualizer
                isPlaying={isPlaying && !isBuffering}
                colorClass="bg-[#FFD400]"
                size="xs"
                className="shrink-0"
              />
              <span className="text-[#FFD400] font-bold">
                {playMode === 'radio' ? 'Live' : 'Archive'}
              </span>
              <span>·</span>
              <span className="truncate">
                {formatSeconds(currentTime)}
                {duration > 0 ? ` / ${formatSeconds(duration)}` : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Right Thumb Controls: +30s & Morphing Play/Pause (>= 44x44px hit targets) */}
        <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            transition={SPRING_TAP}
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic(8);
              skip(30);
            }}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-neutral-300 hover:text-white hover:bg-[#161616] flex items-center justify-center relative transition-colors cursor-pointer will-change-transform"
            title="Forward 30s"
            aria-label="Forward 30 seconds"
          >
            <RotateCw className="w-4 h-4" />
            <span className="absolute inset-0 flex items-center justify-center text-[8px] font-bold tabular-nums mt-0.5 pointer-events-none">
              30
            </span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            transition={SPRING_TAP}
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic(10);
              togglePlay();
            }}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors cursor-pointer will-change-transform bg-[#FFD400] hover:bg-[#EAB308] text-black"
            title={isPlaying ? 'Pause' : 'Play'}
            aria-label={isPlaying ? 'Pause playback' : 'Resume playback'}
          >
            <AnimatedPlayPauseIcon
              isPlaying={isPlaying}
              isBuffering={isBuffering}
              iconClassName="w-4 h-4"
            />
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
};
