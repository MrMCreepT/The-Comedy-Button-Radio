import React, { useRef, useMemo, useState, useCallback, useEffect } from 'react';
import { formatSeconds } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';

interface OscilloscopeWaveformProps {
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
  isPlaying?: boolean;
  accentColor?: 'yellow' | 'red' | 'pink';
  className?: string;
  isLive?: boolean;
}

/**
 * Continuous Retro-Digital Oscilloscope Polyline Waveform
 * Directly matching the electrical frequency soundwave in the reference design.
 * Features jagged digital peaks and valleys with interactive click-and-drag scrubbing.
 */
export const OscilloscopeWaveform: React.FC<OscilloscopeWaveformProps> = ({
  currentTime,
  duration,
  onSeek,
  isPlaying = false,
  accentColor = 'yellow',
  className = '',
  isLive = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isHovering, setIsHovering] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [dragProgress, setDragProgress] = useState<number | null>(null);

  const safeDuration = duration > 0 ? duration : 1;
  const currentRatio = Math.max(0, Math.min(1, currentTime / safeDuration));
  const activeRatio = dragProgress !== null ? dragProgress : currentRatio;

  // Deterministic jagged oscilloscope frequency points
  const points = useMemo(() => {
    const totalPoints = 96;
    const pts: { x: number; y: number }[] = [];
    const height = 48;
    const midY = height / 2;

    for (let i = 0; i <= totalPoints; i++) {
      const x = (i / totalPoints) * 100; // in %
      // Composite harmonic frequencies to create organic retro synth waveform
      const phase1 = Math.sin((i / totalPoints) * Math.PI * 9);
      const phase2 = Math.sin((i / totalPoints) * Math.PI * 23) * 0.5;
      const phase3 = Math.cos((i / totalPoints) * Math.PI * 47) * 0.35;
      const noise = ((i * 17) % 7) / 7 - 0.5;
      
      const envelope = Math.sin((i / totalPoints) * Math.PI); // tapering at edges
      const amplitude = (phase1 + phase2 + phase3 + noise * 0.4) * envelope;
      
      const y = midY + amplitude * (height * 0.42);
      pts.push({ x, y: Math.max(4, Math.min(height - 4, y)) });
    }
    return pts;
  }, []);

  const polylinePoints = useMemo(() => {
    return points.map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  }, [points]);

  const calculateRatioFromEvent = useCallback((e: MouseEvent | TouchEvent | React.MouseEvent | React.TouchEvent) => {
    if (!containerRef.current) return 0;
    const rect = containerRef.current.getBoundingClientRect();
    const clientX = 'touches' in e && e.touches.length > 0
      ? e.touches[0].clientX
      : (e as MouseEvent).clientX;
    const relativeX = clientX - rect.left;
    return Math.max(0, Math.min(1, relativeX / rect.width));
  }, []);

  const handlePointerDown = (e: React.MouseEvent | React.TouchEvent) => {
    setIsDragging(true);
    triggerHaptic(8);
    const ratio = calculateRatioFromEvent(e);
    setDragProgress(ratio);
    onSeek(ratio * safeDuration);
  };

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: MouseEvent | TouchEvent) => {
      const ratio = calculateRatioFromEvent(e);
      setDragProgress(ratio);
    };

    const handlePointerUp = (e: MouseEvent | TouchEvent) => {
      const ratio = calculateRatioFromEvent(e);
      setIsDragging(false);
      setDragProgress(null);
      triggerHaptic(12);
      onSeek(ratio * safeDuration);
    };

    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);
    window.addEventListener('touchmove', handlePointerMove);
    window.addEventListener('touchend', handlePointerUp);

    return () => {
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
      window.removeEventListener('touchmove', handlePointerMove);
      window.removeEventListener('touchend', handlePointerUp);
    };
  }, [isDragging, calculateRatioFromEvent, safeDuration, onSeek]);

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging) return;
    const ratio = calculateRatioFromEvent(e);
    setHoverTime(ratio * safeDuration);
  };

  const primaryStroke =
    accentColor === 'red' ? '#ef4444' : accentColor === 'pink' ? '#ec4899' : '#facc15';
  const glowColor =
    accentColor === 'red'
      ? 'rgba(239,68,68,0.5)'
      : accentColor === 'pink'
      ? 'rgba(236,72,153,0.55)'
      : 'rgba(250,204,21,0.5)';

  return (
    <div className={`w-full select-none ${className}`}>
      {/* Waveform Scrubber Surface */}
      <div
        ref={containerRef}
        onMouseEnter={() => setIsHovering(true)}
        onMouseLeave={() => {
          setIsHovering(false);
          setHoverTime(null);
        }}
        onMouseMove={handleMouseMove}
        onMouseDown={handlePointerDown}
        onTouchStart={handlePointerDown}
        className="relative w-full h-14 sm:h-16 flex items-center cursor-pointer group"
      >
        {/* Subtle Horizontal Center Guideline */}
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1px] bg-white/[0.06] pointer-events-none" />

        {/* SVG Oscilloscope Polyline */}
        <svg
          viewBox="0 0 100 48"
          preserveAspectRatio="none"
          className="w-full h-full overflow-visible pointer-events-none"
        >
          <defs>
            {/* Split clipping path for elapsed vs unplayed */}
            <clipPath id="waveform-played-clip">
              <rect x="0" y="0" width={`${activeRatio * 100}`} height="48" />
            </clipPath>
            <clipPath id="waveform-unplayed-clip">
              <rect x={`${activeRatio * 100}`} y="0" width={`${100 - activeRatio * 100}`} height="48" />
            </clipPath>
            {/* Retro glow filter */}
            <filter id="oscilloscope-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="1.2" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Unplayed Waveform (Dim White/Grey) */}
          <polyline
            points={polylinePoints}
            fill="none"
            stroke="rgba(255, 255, 255, 0.22)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            clipPath="url(#waveform-unplayed-clip)"
          />

          {/* Played Waveform (Electric Arcade Yellow or Signal Red with Glow) */}
          <polyline
            points={polylinePoints}
            fill="none"
            stroke={primaryStroke}
            strokeWidth={isPlaying ? "2.6" : "2.4"}
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#oscilloscope-glow)"
            clipPath="url(#waveform-played-clip)"
            className={isPlaying ? "animate-pulse" : ""}
          />
        </svg>

        {/* Playhead Pin Needle */}
        <div
          className="absolute top-0 bottom-0 w-[2px] pointer-events-none transition-transform duration-75 z-20 flex flex-col items-center justify-between"
          style={{
            left: `${activeRatio * 100}%`,
            transform: 'translateX(-50%)',
          }}
        >
          {/* Top Pip */}
          <div
            className="w-3.5 h-3.5 rounded-full shadow-lg border-2 border-black"
            style={{
              backgroundColor: primaryStroke,
              boxShadow: `0 0 12px ${glowColor}`,
            }}
          />
          {/* Vertical Needle */}
          <div
            className="w-[2px] flex-1 my-0.5"
            style={{ backgroundColor: primaryStroke }}
          />
          {/* Bottom Pip */}
          <div
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: primaryStroke }}
          />
        </div>

        {/* Hover Tooltip Timestamp */}
        {isHovering && hoverTime !== null && !isDragging && (
          <div
            className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded bg-black border border-white/20 text-[10px] font-mono font-bold text-white shadow-xl pointer-events-none z-30"
            style={{
              left: `${Math.max(6, Math.min(94, (hoverTime / safeDuration) * 100))}%`,
            }}
          >
            {formatSeconds(hoverTime)}
          </div>
        )}
      </div>

      {/* Scrubber High-Contrast Monospaced Timestamps */}
      <div className="flex items-center justify-between text-xs font-mono font-medium text-neutral-400 px-1 pt-1 tabular-nums">
        <span className="flex items-center gap-1.5 text-white font-bold">
          {isLive && (
            <span
              className={`w-2 h-2 rounded-full animate-pulse ${
                accentColor === 'pink' ? 'bg-[#ec4899]' : 'bg-[#ef4444]'
              }`}
            />
          )}
          {formatSeconds(currentTime)}
        </span>
        <span className="text-neutral-400">
          {duration > 0 ? formatSeconds(duration) : 'Live Stream'}
        </span>
      </div>
    </div>
  );
};
