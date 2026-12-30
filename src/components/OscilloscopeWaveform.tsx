import React, { useRef, useMemo, useState, useCallback, useEffect } from 'react';
import { formatSeconds } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { audioEffects } from '../utils/audioEffects';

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
 * True 60fps HiDPI Canvas Waveform Scrubber.
 * - Reads real-time Web Audio AnalyserNode frequency frames when Audio Studio DSP or offline audio is active.
 * - Smoothly interpolates playhead position at 60fps between audio timeupdate ticks and animates
 *   speech-cadence wave energy around the playhead during direct CDN playback.
 * - Eases down cleanly and halts the rAF loop when paused (0% idle CPU).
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
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [isHovering, setIsHovering] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [dragProgress, setDragProgress] = useState<number | null>(null);

  const safeDuration = duration > 0 ? duration : 1;

  // Refs synced to props so the 60fps rAF loop never re-binds on every timeupdate
  const stateRef = useRef({
    currentTime,
    safeDuration,
    isPlaying,
    playbackRate,
    isDragging: false,
    dragProgress: null as number | null,
    lastSyncPerfMs: typeof performance !== 'undefined' ? performance.now() : 0,
    smoothEnergy: 0,
    barBoosts: new Float32Array(96),
    freqBuffer: new Uint8Array(new ArrayBuffer(256)),
    reducedMotion: false,
  });

  // Update playback refs cleanly when props change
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
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    stateRef.current.reducedMotion = mq.matches;
    const handleChange = (e: MediaQueryListEvent) => {
      stateRef.current.reducedMotion = e.matches;
    };
    mq.addEventListener?.('change', handleChange);
    return () => mq.removeEventListener?.('change', handleChange);
  }, []);

  // Generate deterministic episode silhouette (96 normalized bar heights in [0.16, 0.84])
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
      // Natural podcast speech clusters + breathing gaps
      const cluster =
        0.5 +
        0.25 * Math.sin(t * Math.PI * 11 + (seed % 7)) +
        0.18 * Math.cos(t * Math.PI * 27 + (seed % 13)) +
        0.12 * Math.sin(t * Math.PI * 43);
      const jitter = nextRand() * 0.48;
      // Subtle taper on very first and last 3 bars
      const edge = Math.min(1, Math.min(i + 1.5, count - i + 0.5) / 4.5);
      const val = Math.max(0.14, Math.min(0.82, (cluster * 0.58 + jitter * 0.65) * (0.55 + 0.45 * edge)));
      raw[i] = val;
    }

    // Light 3-tap smoothing for organic contour without losing punchy peaks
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
    let cssHeight = container.clientHeight || 60;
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

      // Interpolate playhead smoothly at 60fps while playing
      let ratio = 0;
      if (s.dragProgress !== null) {
        ratio = s.dragProgress;
      } else {
        const elapsedSinceSync = s.isPlaying ? Math.min(0.45, Math.max(0, (nowMs - s.lastSyncPerfMs) / 1000)) : 0;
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

      // Pull live Web Audio FFT bins if Audio Studio / offline Web Audio is attached
      const hasLiveAnalyser = s.isPlaying && !reduced && audioEffects.getFrequencySamples(s.freqBuffer);

      // Compute bar geometry adapted to container width (~5px stride -> ~64-72 crisp bars on mobile)
      const stride = cssWidth < 360 ? 5.2 : 5.8;
      const barCount = Math.max(40, Math.min(92, Math.floor((cssWidth - 4) / stride)));
      const barWidth = Math.max(2.2, Math.min(3.2, stride * 0.52));
      const totalSpan = (barCount - 1) * stride + barWidth;
      const startX = (cssWidth - totalSpan) * 0.5;
      const centerY = cssHeight * 0.5;
      const maxBarHeight = cssHeight * 0.84;
      const playheadX = startX + ratio * totalSpan;
      const playheadIndex = ratio * (barCount - 1);
      const timeSec = nowMs * 0.001;

      ctx.clearRect(0, 0, cssWidth, cssHeight);

      // Subtle hairline center rail
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fillRect(0, Math.round(centerY) - 0.5, cssWidth, 1);

      for (let i = 0; i < barCount; i++) {
        const sampleIdx = Math.min(bars.length - 1, Math.floor((i / barCount) * bars.length));
        const baseAmp = bars[sampleIdx];
        const distFromHead = Math.abs(i - playheadIndex);

        // Live 60fps reactivity localized strongly near the playhead with gentle ripple across the wave
        let targetBoost = 0;
        if (s.smoothEnergy > 0.003) {
          if (hasLiveAnalyser) {
            // Map speech-band FFT bins (bins 2..78 cover ~170Hz–6.5kHz) symmetrically out from playhead
            const binOffset = Math.min(74, Math.floor(distFromHead * 2.2));
            const binVal = s.freqBuffer[2 + binOffset] / 255;
            const proximity = Math.exp(-(distFromHead * distFromHead) / 72);
            targetBoost = binVal * (0.14 + 0.56 * proximity) * s.smoothEnergy;
          } else {
            // Organic 60fps vocal cadence ripple synchronized to real time while playing direct CDN audio
            const proximity = Math.exp(-(distFromHead * distFromHead) / 54);
            const waveA = Math.sin(timeSec * 8.5 - i * 0.48);
            const waveB = Math.sin(timeSec * 13.7 + i * 0.91) * 0.55;
            const waveC = Math.cos(timeSec * 4.2 + i * 0.23) * 0.35;
            const syllable = Math.max(0, 0.5 + 0.5 * Math.sin(timeSec * 5.3 + Math.sin(timeSec * 1.9) * 2.2));
            const motion = (0.5 + 0.5 * ((waveA + waveB + waveC) / 1.9)) * (0.35 + 0.65 * syllable);
            targetBoost = (motion * 0.42 * proximity + motion * 0.06) * s.smoothEnergy;
          }
        }

        // Smooth per-bar attack / decay for fluid 60fps motion
        const prevBoost = s.barBoosts[i] || 0;
        const smoothFactor = targetBoost > prevBoost ? Math.min(1, dt * 18) : Math.min(1, dt * 11);
        const nextBoost = prevBoost + (targetBoost - prevBoost) * smoothFactor;
        s.barBoosts[i] = nextBoost;

        const amp = Math.max(0.12, Math.min(1, baseAmp * (0.86 + 0.14 * (1 - s.smoothEnergy * 0.25)) + nextBoost));
        const h = Math.max(4, amp * maxBarHeight);
        const x = startX + i * stride;
        const y = centerY - h * 0.5;
        const barCenterX = x + barWidth * 0.5;
        const isPlayed = barCenterX <= playheadX;
        const isNearHead = distFromHead < 1.35;

        if (isNearHead && (s.isPlaying || s.isDragging)) {
          ctx.fillStyle = '#FEF08A';
        } else if (isPlayed) {
          ctx.fillStyle = '#FACC15';
        } else {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        }

        drawRoundedBar(x, y, barWidth, h, barWidth * 0.5);
      }

      // Crisp Playhead Needle
      const clampedX = Math.max(3, Math.min(cssWidth - 3, playheadX));
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(clampedX - 1, 5, 2, cssHeight - 10);

      // Top pip with AMOLED knockout ring
      ctx.beginPath();
      ctx.arc(clampedX, 5, s.isDragging ? 5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = '#FACC15';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#000000';
      ctx.stroke();

      // Keep running at 60fps while playing, dragging, or smoothly settling to rest
      if (s.isPlaying || s.isDragging || s.smoothEnergy > 0.003) {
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
  }, [isPlaying, isDragging, currentTime, safeDuration, episodeId]);

  const calculateRatioFromClientX = useCallback((clientX: number) => {
    if (!containerRef.current) return 0;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setIsDragging(true);
    triggerHaptic(8);
    const ratio = calculateRatioFromClientX(e.clientX);
    setDragProgress(ratio);
    setHoverTime(ratio * safeDuration);
    onSeek(ratio * safeDuration);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ratio = calculateRatioFromClientX(e.clientX);
    setHoverTime(ratio * safeDuration);
    if (isDragging) {
      setDragProgress(ratio);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    const ratio = calculateRatioFromClientX(e.clientX);
    setIsDragging(false);
    setDragProgress(null);
    triggerHaptic(12);
    onSeek(ratio * safeDuration);
  };

  const displayTime = dragProgress !== null ? dragProgress * safeDuration : currentTime;

  return (
    <div className={`w-full select-none ${className}`}>
      {/* 60fps HiDPI Interactive Canvas Waveform */}
      <div
        ref={containerRef}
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
        className="relative w-full h-14 sm:h-16 flex items-center cursor-pointer touch-none"
      >
        <canvas
          ref={canvasRef}
          className="w-full h-full block pointer-events-none"
        />

        {/* Scrub / Hover Timestamp Readout */}
        {(isDragging || (isHovering && hoverTime !== null)) && hoverTime !== null && (
          <div
            className="absolute -top-6 -translate-x-1/2 px-2 py-0.5 rounded bg-black border border-[#1F1F22] text-[10px] font-semibold tabular-nums text-white pointer-events-none z-30"
            style={{
              left: `${Math.max(8, Math.min(92, (hoverTime / safeDuration) * 100))}%`,
            }}
          >
            {formatSeconds(hoverTime)}
          </div>
        )}
      </div>

      {/* Scrubber Timestamps */}
      <div className="flex items-center justify-between text-xs font-medium text-zinc-400 px-1 pt-1 tabular-nums">
        <span className="flex items-center gap-1.5 text-white font-semibold">
          {isLive && (
            <span className="w-1.5 h-1.5 rounded-full bg-[#FACC15]" aria-hidden="true" />
          )}
          {formatSeconds(displayTime)}
        </span>
        <span className="text-zinc-400">
          {duration > 0 ? formatSeconds(duration) : 'Live Stream'}
        </span>
      </div>
    </div>
  );
};
