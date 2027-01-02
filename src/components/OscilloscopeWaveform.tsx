import React, { useRef, useMemo, useState, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { formatSeconds } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { audioEffects } from '../utils/audioEffects';
import { SPRING_PLAYFUL } from './MotionPrimitives';

export interface WaveformMarker {
  id: string;
  timestampSeconds: number;
  note?: string;
}

interface OscilloscopeWaveformProps {
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
  isPlaying?: boolean;
  playbackRate?: number;
  episodeId?: string;
  accentColor?: 'yellow' | 'red';
  className?: string;
  isLive?: boolean;
  liveEdgeSeconds?: number | null;
  savedMarkers?: WaveformMarker[];
  lastDroppedPin?: { id: string; timestampSeconds: number } | null;
}

/**
 * Deterministic hash so each episode gets its own natural acoustic contour.
 */
function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Tactile 60fps–120fps HiDPI Canvas Waveform Scrubber:
 * - Real-time Web Audio AnalyserNode frequency reactivity + smooth 60fps playhead interpolation
 * - Bell-curve finger elevation wave across neighbouring bars during scrubbing, relaxing flat on release
 * - Variable-speed precision scrubbing: dragging vertically upward away from the waveform reduces
 *   scrub speed continuously to 0.5x (Fine) and 0.25x (Precision) for pinpointing comedy bits
 * - Magnetic snapping to saved-bit marker pins & the live broadcast edge (with light haptic tick)
 * - Animated yellow Save Bit pin drop + expanding pulse ring on the exact timestamp
 */
export const OscilloscopeWaveform: React.FC<OscilloscopeWaveformProps> = ({
  currentTime,
  duration,
  onSeek,
  isPlaying = false,
  playbackRate = 1,
  episodeId = 'default',
  className = '',
  isLive = false,
  liveEdgeSeconds = null,
  savedMarkers = [],
  lastDroppedPin = null,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [isHovering, setIsHovering] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [dragProgress, setDragProgress] = useState<number | null>(null);
  const [scrubSpeed, setScrubSpeed] = useState<1 | 0.5 | 0.25>(1);
  const [snapLabel, setSnapLabel] = useState<string | null>(null);

  const safeDuration = duration > 0 ? duration : 1;

  // Pointer tracking for variable-speed precision scrubbing & magnetic snap
  const scrubRef = useRef({
    startY: 0,
    lastClientX: 0,
    rawRatio: 0,
    activeRatio: 0,
    lastSnapKey: null as string | null,
    lastSpeedTier: 1 as 1 | 0.5 | 0.25,
  });

  // Refs synced to props so the 60fps rAF loop never re-binds on every timeupdate
  const stateRef = useRef({
    currentTime,
    safeDuration,
    isPlaying,
    playbackRate,
    isDragging: false,
    dragProgress: null as number | null,
    dragElevation: 0, // 0..1 smooth bell-curve intensity under finger
    lastSyncPerfMs: typeof performance !== 'undefined' ? performance.now() : 0,
    smoothEnergy: 0,
    barBoosts: new Float32Array(96),
    freqBuffer: new Uint8Array(new ArrayBuffer(256)),
    reducedMotion: false,
    savedMarkers: savedMarkers as WaveformMarker[],
    liveEdgeSeconds: liveEdgeSeconds as number | null,
  });

  useEffect(() => {
    const s = stateRef.current;
    s.currentTime = currentTime;
    s.safeDuration = safeDuration;
    s.lastSyncPerfMs = performance.now();
  }, [currentTime, safeDuration]);

  useEffect(() => {
    stateRef.current.isPlaying = isPlaying;
    stateRef.current.playbackRate = playbackRate;
    stateRef.current.lastSyncPerfMs = performance.now();
  }, [isPlaying, playbackRate]);

  useEffect(() => {
    stateRef.current.isDragging = isDragging;
    stateRef.current.dragProgress = dragProgress;
  }, [isDragging, dragProgress]);

  useEffect(() => {
    stateRef.current.savedMarkers = savedMarkers;
    stateRef.current.liveEdgeSeconds = liveEdgeSeconds;
  }, [savedMarkers, liveEdgeSeconds]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    stateRef.current.reducedMotion = mq.matches;
    const handleChange = (e: MediaQueryListEvent) => {
      stateRef.current.reducedMotion = e.matches;
    };
    mq.addEventListener?.('change', handleChange);
    return () => mq.removeEventListener?.('change', handleChange);
  }, []);

  // Deterministic episode silhouette (96 normalized bar heights)
  const baseBars = useMemo(() => {
    const count = 96;
    let seed = hashSeed(episodeId || 'comedy-button');
    const nextRand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const raw = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const cluster =
        0.5 +
        0.25 * Math.sin(t * Math.PI * 11 + (seed % 7)) +
        0.18 * Math.cos(t * Math.PI * 27 + (seed % 13)) +
        0.12 * Math.sin(t * Math.PI * 43);
      const jitter = nextRand() * 0.48;
      const edge = Math.min(1, Math.min(i + 1.5, count - i + 0.5) / 4.5);
      const val = Math.max(
        0.14,
        Math.min(0.76, (cluster * 0.55 + jitter * 0.62) * (0.55 + 0.45 * edge))
      );
      raw[i] = val;
    }

    const smoothed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const prev = raw[Math.max(0, i - 1)];
      const curr = raw[i];
      const next = raw[Math.min(count - 1, i + 1)];
      smoothed[i] = prev * 0.18 + curr * 0.64 + next * 0.18;
    }
    return smoothed;
  }, [episodeId]);

  const baseBarsRef = useRef(baseBars);
  useEffect(() => {
    baseBarsRef.current = baseBars;
  }, [baseBars]);

  // 60fps Canvas Render Loop + ResizeObserver
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cssWidth = container.clientWidth || 320;
    let cssHeight = container.clientHeight || 68;
    let rafId: number | null = null;
    let prevFrameMs = performance.now();

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      cssWidth = Math.max(1, Math.floor(rect.width));
      cssHeight = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const targetW = Math.floor(cssWidth * dpr);
      const targetH = Math.floor(cssHeight * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawRoundedBar = (x: number, y: number, w: number, h: number, r: number) => {
      const radius = Math.min(r, w * 0.5, h * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
      ctx.lineTo(x + w, y + h - radius);
      ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
      ctx.lineTo(x + radius, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
      ctx.fill();
    };

    const renderFrame = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - prevFrameMs) / 1000));
      prevFrameMs = nowMs;

      const s = stateRef.current;
      const bars = baseBarsRef.current;
      const reduced = s.reducedMotion;

      let ratio = 0;
      if (s.dragProgress !== null) {
        ratio = s.dragProgress;
      } else {
        const elapsedSinceSync = s.isPlaying
          ? Math.min(0.45, Math.max(0, (nowMs - s.lastSyncPerfMs) / 1000))
          : 0;
        const interpolatedTime = s.currentTime + elapsedSinceSync * s.playbackRate;
        ratio = Math.max(0, Math.min(1, interpolatedTime / s.safeDuration));
      }

      // Smoothly ramp live energy up when playing, ease to 0 when paused
      const targetEnergy = s.isPlaying && !reduced ? 1 : 0;
      const lerpSpeed = s.isPlaying ? 10 : 7;
      s.smoothEnergy += (targetEnergy - s.smoothEnergy) * Math.min(1, dt * lerpSpeed);
      if (!s.isPlaying && s.smoothEnergy < 0.003) {
        s.smoothEnergy = 0;
      }

      // Smooth bell-curve finger elevation ramp (snappy lift during scrub, relaxes flat on release)
      const targetElev = s.isDragging && !reduced ? 1 : 0;
      const elevSpeed = s.isDragging ? 18 : 11;
      s.dragElevation += (targetElev - s.dragElevation) * Math.min(1, dt * elevSpeed);
      if (!s.isDragging && s.dragElevation < 0.003) {
        s.dragElevation = 0;
      }

      const hasLiveAnalyser = s.isPlaying && !reduced && audioEffects.getFrequencySamples(s.freqBuffer);

      const stride = cssWidth < 360 ? 5.2 : 5.8;
      const barCount = Math.max(40, Math.min(92, Math.floor((cssWidth - 4) / stride)));
      const barWidth = Math.max(2.2, Math.min(3.2, stride * 0.52));
      const totalSpan = (barCount - 1) * stride + barWidth;
      const startX = (cssWidth - totalSpan) * 0.5;
      const centerY = cssHeight * 0.56;
      const maxBarHeight = cssHeight * 0.72;
      const playheadX = startX + ratio * totalSpan;
      const playheadIndex = ratio * (barCount - 1);
      const timeSec = nowMs * 0.001;

      ctx.clearRect(0, 0, cssWidth, cssHeight);

      // Subtle hairline center rail
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fillRect(0, Math.round(centerY) - 0.5, cssWidth, 1);

      // Live Edge subtle tick mark if in radio mode
      if (s.liveEdgeSeconds !== null && s.safeDuration > 1) {
        const liveRatio = Math.max(0, Math.min(1, s.liveEdgeSeconds / s.safeDuration));
        const liveX = startX + liveRatio * totalSpan;
        ctx.fillStyle = 'rgba(255, 212, 0, 0.35)';
        ctx.fillRect(liveX - 0.75, 10, 1.5, cssHeight - 16);
      }

      for (let i = 0; i < barCount; i++) {
        const sampleIdx = Math.min(bars.length - 1, Math.floor((i / barCount) * bars.length));
        const baseAmp = bars[sampleIdx];
        const distFromHead = Math.abs(i - playheadIndex);

        let targetBoost = 0;
        if (s.smoothEnergy > 0.003) {
          if (hasLiveAnalyser) {
            const binOffset = Math.min(74, Math.floor(distFromHead * 2.2));
            const binVal = s.freqBuffer[2 + binOffset] / 255;
            const proximity = Math.exp(-(distFromHead * distFromHead) / 72);
            targetBoost = binVal * (0.14 + 0.52 * proximity) * s.smoothEnergy;
          } else {
            const proximity = Math.exp(-(distFromHead * distFromHead) / 54);
            const waveA = Math.sin(timeSec * 8.5 - i * 0.48);
            const waveB = Math.sin(timeSec * 13.7 + i * 0.91) * 0.55;
            const waveC = Math.cos(timeSec * 4.2 + i * 0.23) * 0.35;
            const syllable = Math.max(
              0,
              0.5 + 0.5 * Math.sin(timeSec * 5.3 + Math.sin(timeSec * 1.9) * 2.2)
            );
            const motion = (0.5 + 0.5 * ((waveA + waveB + waveC) / 1.9)) * (0.35 + 0.65 * syllable);
            targetBoost = (motion * 0.38 * proximity + motion * 0.05) * s.smoothEnergy;
          }
        }

        const prevBoost = s.barBoosts[i] || 0;
        const smoothFactor = targetBoost > prevBoost ? Math.min(1, dt * 18) : Math.min(1, dt * 11);
        const nextBoost = prevBoost + (targetBoost - prevBoost) * smoothFactor;
        s.barBoosts[i] = nextBoost;

        // Tactile bell-curve finger elevation wave under the scrub head
        const bell =
          s.dragElevation > 0.003
            ? Math.exp(-(distFromHead * distFromHead) / 18) * s.dragElevation
            : 0;

        const amp = Math.max(
          0.12,
          Math.min(1, baseAmp * (0.86 + 0.14 * (1 - s.smoothEnergy * 0.22)) + nextBoost + bell * 0.28)
        );
        const h = Math.max(4, amp * maxBarHeight);
        const x = startX + i * stride;
        const liftOffset = bell * 8.5; // Tactile upward lift right under finger
        const y = centerY - h * 0.5 - liftOffset;
        const barCenterX = x + barWidth * 0.5;
        const isPlayed = barCenterX <= playheadX;
        const isNearHead = distFromHead < 1.5;

        if (bell > 0.35 || (isNearHead && (s.isPlaying || s.isDragging))) {
          ctx.fillStyle = '#FFF08A';
        } else if (isPlayed) {
          ctx.fillStyle = '#FFD400';
        } else {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        }

        drawRoundedBar(x, y, barWidth, h, barWidth * 0.5);
      }

      // Draw Saved Bit Yellow Marker Pins directly on waveform
      if (s.savedMarkers.length > 0 && s.safeDuration > 1) {
        for (const marker of s.savedMarkers) {
          const mRatio = Math.max(0, Math.min(1, marker.timestampSeconds / s.safeDuration));
          const mx = startX + mRatio * totalSpan;
          ctx.fillStyle = 'rgba(255, 212, 0, 0.72)';
          ctx.fillRect(mx - 0.75, 12, 1.5, cssHeight - 16);

          ctx.beginPath();
          ctx.arc(mx, 10, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = '#FFD400';
          ctx.fill();
          ctx.lineWidth = 1.25;
          ctx.strokeStyle = '#000000';
          ctx.stroke();
        }
      }

      // Crisp Playhead Needle
      const clampedX = Math.max(3, Math.min(cssWidth - 3, playheadX));
      ctx.fillStyle = '#FFD400';
      ctx.fillRect(clampedX - 1, 7, 2, cssHeight - 11);

      // Top pip with OLED knockout ring
      ctx.beginPath();
      ctx.arc(clampedX, 7, s.isDragging ? 5.2 : 4, 0, Math.PI * 2);
      ctx.fillStyle = '#FFD400';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#000000';
      ctx.stroke();

      if (s.isPlaying || s.isDragging || s.smoothEnergy > 0.003 || s.dragElevation > 0.003) {
        rafId = window.requestAnimationFrame(renderFrame);
      } else {
        rafId = null;
      }
    };

    const startLoop = () => {
      if (rafId !== null) return;
      prevFrameMs = performance.now();
      rafId = window.requestAnimationFrame(renderFrame);
    };

    syncCanvasSize();
    startLoop();

    const ro = new ResizeObserver(() => {
      syncCanvasSize();
      startLoop();
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [isPlaying, isDragging, currentTime, safeDuration, episodeId, savedMarkers, liveEdgeSeconds]);

  const calculateRatioFromClientX = useCallback((clientX: number) => {
    if (!containerRef.current) return 0;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }, []);

  // Apply magnetic snapping to Saved Bit markers & Live Edge
  const applyMagneticSnap = useCallback(
    (rawRatio: number): { ratio: number; snapKey: string | null; label: string | null } => {
      const snapRadius = 0.017;

      // 1. Live Edge magnetic snap
      if (liveEdgeSeconds !== null && safeDuration > 1) {
        const liveRatio = Math.max(0, Math.min(1, liveEdgeSeconds / safeDuration));
        if (Math.abs(rawRatio - liveRatio) <= snapRadius) {
          return { ratio: liveRatio, snapKey: 'live-edge', label: 'Live Edge' };
        }
      }

      // 2. Saved Bit markers magnetic snap
      let bestDist = snapRadius;
      let snappedMarker: WaveformMarker | null = null;
      let snappedRatio = rawRatio;

      for (const m of savedMarkers) {
        const mRatio = Math.max(0, Math.min(1, m.timestampSeconds / safeDuration));
        const d = Math.abs(rawRatio - mRatio);
        if (d <= bestDist) {
          bestDist = d;
          snappedMarker = m;
          snappedRatio = mRatio;
        }
      }

      if (snappedMarker) {
        return {
          ratio: snappedRatio,
          snapKey: `bit-${snappedMarker.id}`,
          label: snappedMarker.note ? snappedMarker.note.slice(0, 18) : 'Saved Bit',
        };
      }

      return { ratio: rawRatio, snapKey: null, label: null };
    },
    [liveEdgeSeconds, safeDuration, savedMarkers]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const initialRatio = calculateRatioFromClientX(e.clientX);
    const snapped = applyMagneticSnap(initialRatio);

    scrubRef.current = {
      startY: e.clientY,
      lastClientX: e.clientX,
      rawRatio: initialRatio,
      activeRatio: snapped.ratio,
      lastSnapKey: snapped.snapKey,
      lastSpeedTier: 1,
    };

    setIsDragging(true);
    setScrubSpeed(1);
    setSnapLabel(snapped.label);
    setDragProgress(snapped.ratio);
    setHoverTime(snapped.ratio * safeDuration);
    triggerHaptic(8);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;

    if (!isDragging) {
      const ratio = calculateRatioFromClientX(e.clientX);
      setHoverTime(ratio * safeDuration);
      return;
    }

    e.stopPropagation();
    const s = scrubRef.current;

    // Variable-speed precision scrubbing when dragging vertically upward away from waveform
    const upwardLiftPx = Math.max(0, s.startY - e.clientY);
    const speedTier: 1 | 0.5 | 0.25 =
      upwardLiftPx >= 84 ? 0.25 : upwardLiftPx >= 38 ? 0.5 : 1;

    if (speedTier !== s.lastSpeedTier) {
      s.lastSpeedTier = speedTier;
      setScrubSpeed(speedTier);
      triggerHaptic(6);
    }

    const dx = e.clientX - s.lastClientX;
    s.lastClientX = e.clientX;
    s.rawRatio = Math.max(0, Math.min(1, s.rawRatio + (dx / rect.width) * speedTier));

    const snapped = applyMagneticSnap(s.rawRatio);
    if (snapped.snapKey && snapped.snapKey !== s.lastSnapKey) {
      triggerHaptic(6);
    }
    s.lastSnapKey = snapped.snapKey;
    s.activeRatio = snapped.ratio;

    setSnapLabel(snapped.label);
    setDragProgress(snapped.ratio);
    setHoverTime(snapped.ratio * safeDuration);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {}
    const finalRatio = scrubRef.current.activeRatio;
    setIsDragging(false);
    setDragProgress(null);
    setScrubSpeed(1);
    setSnapLabel(null);
    triggerHaptic(10);
    onSeek(finalRatio * safeDuration);
  };

  const displayTime = dragProgress !== null ? dragProgress * safeDuration : currentTime;
  const droppedPinPercent =
    lastDroppedPin && safeDuration > 1
      ? Math.max(2, Math.min(98, (lastDroppedPin.timestampSeconds / safeDuration) * 100))
      : null;

  return (
    <div className={`w-full select-none ${className}`}>
      {/* 60fps HiDPI Interactive Canvas Waveform (touch-action: none prevents vertical sheet hijack) */}
      <div
        ref={containerRef}
        data-no-sheet-drag="true"
        onMouseEnter={() => setIsHovering(true)}
        onMouseLeave={() => {
          setIsHovering(false);
          if (!isDragging) setHoverTime(null);
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        role="slider"
        aria-label="Playback position"
        aria-valuemin={0}
        aria-valuemax={Math.floor(safeDuration)}
        aria-valuenow={Math.floor(displayTime)}
        className="relative w-full h-[68px] flex items-center cursor-pointer touch-none"
      >
        <canvas ref={canvasRef} className="w-full h-full block pointer-events-none" />

        {/* Save Bit Pin Drop + Pulse Ring Animation */}
        <AnimatePresence>
          {lastDroppedPin && droppedPinPercent !== null && (
            <motion.div
              key={lastDroppedPin.id}
              initial={{ opacity: 0, y: -18, scale: 1.4 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={SPRING_PLAYFUL}
              style={{ left: `${droppedPinPercent}%` }}
              className="absolute top-0.5 -translate-x-1/2 pointer-events-none z-20 will-change-transform"
              aria-hidden="true"
            >
              {/* Expanding GPU pulse ring */}
              <motion.span
                initial={{ scale: 0.5, opacity: 0.9 }}
                animate={{ scale: 2.8, opacity: 0 }}
                transition={{ duration: 0.55, ease: 'easeOut' }}
                className="absolute inset-0 rounded-full border-2 border-[#FFD400]"
              />
              <span className="block w-3 h-3 rounded-full bg-[#FFD400] border-2 border-black" />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Scrub / Precision Speed / Magnetic Snap Readout Pill */}
        {(isDragging || (isHovering && hoverTime !== null)) && hoverTime !== null && (
          <div
            className="absolute -top-8 -translate-x-1/2 px-2.5 py-1 rounded-lg bg-[#161616] border border-[#2A2A2E] text-[11px] font-bold tabular-nums text-white pointer-events-none z-30 whitespace-nowrap flex items-center gap-1.5 shadow-xl"
            style={{
              left: `${Math.max(14, Math.min(86, (hoverTime / safeDuration) * 100))}%`,
            }}
          >
            <span className="text-[#FFD400]">{formatSeconds(hoverTime)}</span>
            {isDragging && scrubSpeed !== 1 && (
              <span className="text-[10px] font-extrabold text-neutral-300">
                {scrubSpeed}x {scrubSpeed === 0.25 ? 'Precision' : 'Fine'}
              </span>
            )}
            {isDragging && snapLabel && (
              <span className="text-[10px] font-extrabold text-[#FFD400]">· {snapLabel}</span>
            )}
          </div>
        )}
      </div>

      {/* Scrubber Timestamps */}
      <div className="flex items-center justify-between text-xs font-medium text-neutral-400 px-0.5 pt-1 tabular-nums">
        <span className="flex items-center gap-1.5 text-white font-semibold">
          {isLive && (
            <span className="w-1.5 h-1.5 rounded-full bg-[#FFD400]" aria-hidden="true" />
          )}
          {formatSeconds(displayTime)}
        </span>
        <span className="text-neutral-500">
          {isDragging && scrubSpeed === 1
            ? 'Slide up for fine scrub'
            : duration > 0
            ? formatSeconds(duration)
            : 'Live Stream'}
        </span>
      </div>
    </div>
  );
};
