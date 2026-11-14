import React, { useRef, useState, useMemo } from 'react';
import { formatSeconds } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';

interface WaveformScrubberProps {
  currentTime: number;
  duration: number;
  onSeek?: (seconds: number) => void;
  isPlaying?: boolean;
  accentColor?: 'yellow' | 'red';
  barCount?: number;
  className?: string;
  isLive?: boolean;
}

export const WaveformScrubber: React.FC<WaveformScrubberProps> = ({
  currentTime,
  duration,
  onSeek,
  isPlaying = false,
  accentColor = 'yellow',
  barCount = 48,
  className = '',
  isLive = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoverPercent, setHoverPercent] = useState<number | null>(null);

  // Deterministic jagged frequency amplitudes (resembling authentic broadcast audio mastered profile)
  const barHeights = useMemo(() => {
    const bars: number[] = [];
    for (let i = 0; i < barCount; i++) {
      // Harmonic wave pattern combined with pseudo-random podcast frequency peaks
      const harmonic = Math.sin((i / barCount) * Math.PI * 3.5) * 0.25;
      const noise = Math.sin(i * 12.9898) * 0.45;
      const normalized = Math.abs(harmonic + noise);
      // Height between 18% and 95%
      const height = Math.round(18 + normalized * 77);
      bars.push(Math.min(95, Math.max(16, height)));
    }
    return bars;
  }, [barCount]);

  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const handlePointerAction = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current || !onSeek || duration <= 0) return;
    const rect = containerRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percent = Math.min(1, Math.max(0, clickX / rect.width));
    triggerHaptic(10);
    onSeek(percent * duration);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percent = Math.min(1, Math.max(0, clickX / rect.width));
    setHoverPercent(percent);
  };

  const activeFillClass =
    accentColor === 'red' ? 'bg-[#ef4444]' : 'bg-[#facc15]';

  return (
    <div className={`space-y-2 select-none ${className}`}>
      {/* Interactive Jagged Waveform Container */}
      <div
        ref={containerRef}
        onClick={handlePointerAction}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverPercent(null)}
        role="slider"
        aria-label="Audio scrubber"
        aria-valuenow={currentTime}
        aria-valuemin={0}
        aria-valuemax={duration || 100}
        tabIndex={0}
        onKeyDown={(e) => {
          if (!onSeek || duration <= 0) return;
          if (e.key === 'ArrowRight') onSeek(Math.min(duration, currentTime + 10));
          if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTime - 10));
        }}
        className={`relative h-12 w-full flex items-end gap-[3px] sm:gap-[4px] px-1 py-1 rounded-lg group ${
          onSeek ? 'cursor-pointer' : ''
        }`}
      >
        {/* Bars rendering */}
        {barHeights.map((h, i) => {
          const barFraction = (i / (barCount - 1)) * 100;
          const isPlayed = barFraction <= progressPercent;

          return (
            <div
              key={i}
              className="flex-1 flex flex-col justify-end items-center h-full relative"
            >
              <div
                style={{ height: `${h}%` }}
                className={`w-full rounded-[1px] transition-all duration-75 ${
                  isPlayed
                    ? `${activeFillClass} shadow-[0_0_8px_rgba(250,204,21,0.35)]`
                    : 'bg-white/20 group-hover:bg-white/30'
                }`}
              />
            </div>
          );
        })}

        {/* Needle / Current Playhead line */}
        <div
          className="absolute top-0 bottom-0 w-[2px] bg-white pointer-events-none z-10 shadow-[0_0_6px_#ffffff]"
          style={{ left: `${progressPercent}%` }}
        >
          <div className="w-2 h-2 -ml-[3px] -mt-[3px] bg-[#facc15] border border-black rounded-full" />
        </div>

        {/* Hover preview line */}
        {hoverPercent !== null && onSeek && (
          <div
            className="absolute top-0 bottom-0 w-[1px] bg-white/60 pointer-events-none z-20"
            style={{ left: `${hoverPercent * 100}%` }}
          >
            <div className="absolute -top-6 -translate-x-1/2 bg-black border border-white/20 px-1.5 py-0.5 rounded text-[10px] font-mono text-white whitespace-nowrap shadow-md">
              {formatSeconds(hoverPercent * duration)}
            </div>
          </div>
        )}
      </div>

      {/* Monospaced Timestamps */}
      <div className="flex items-center justify-between font-mono tabular-nums text-xs text-neutral-400 px-1">
        <span className="flex items-center gap-1.5">
          {isLive && (
            <span className="w-1.5 h-1.5 rounded-full bg-[#ef4444] animate-pulse" />
          )}
          <span className="text-white font-bold">{formatSeconds(currentTime)}</span>
        </span>
        <span>
          {duration > 0 ? (
            <>
              <span className="text-neutral-500">/</span> {formatSeconds(duration)}
            </>
          ) : (
            '--:--'
          )}
        </span>
      </div>
    </div>
  );
};
