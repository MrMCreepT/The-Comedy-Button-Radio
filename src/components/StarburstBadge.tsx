import React from 'react';

interface StarburstBadgeProps {
  text?: string;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'solid' | 'hairline';
  accent?: 'yellow' | 'pink' | 'white';
}

/**
 * 16-point Starburst Badge for Dark Neo-Brutalist / Y2K aesthetic.
 * Supports Arcade Yellow (Comedy Button), Hot Pink (The X Button), and Crisp White.
 */
export const StarburstBadge: React.FC<StarburstBadgeProps> = ({
  text = 'LIVE',
  className = '',
  size = 'md',
  variant = 'solid',
  accent = 'yellow',
}) => {
  const sizeMap = {
    sm: { w: 46, h: 46, fontSize: 'text-[9px]' },
    md: { w: 60, h: 60, fontSize: 'text-[11px]' },
    lg: { w: 76, h: 76, fontSize: 'text-xs' },
  }[size];

  const accentConfig = {
    yellow: { fill: '#facc15', textClass: 'text-black' },
    pink: { fill: '#ec4899', textClass: 'text-white' },
    white: { fill: '#ffffff', textClass: 'text-black' },
  }[accent];

  // 16-point starburst points centered at 50, 50 with outer radius 49, inner radius 38
  const points =
    '50,1 59,13 74,6 78,22 93,21 89,37 100,45 89,57 93,73 78,73 74,90 59,84 50,97 41,84 26,90 22,73 7,73 11,57 0,45 11,37 7,21 22,22 26,6 41,13';

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ width: sizeMap.w, height: sizeMap.h }}
      aria-label={text}
    >
      <svg
        viewBox="0 0 100 100"
        className="w-full h-full drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)] animate-[spin_24s_linear_infinite]"
        aria-hidden="true"
      >
        <polygon
          points={points}
          fill={accentConfig.fill}
          stroke="#000000"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className={`absolute inset-0 flex items-center justify-center text-center font-heading font-black tracking-tighter ${accentConfig.textClass} uppercase leading-none pointer-events-none ${sizeMap.fontSize} px-1`}
        style={{ transform: 'rotate(-4deg)' }}
      >
        {text}
      </span>
    </div>
  );
};

export const StarburstTag: React.FC<{
  label: string;
  badge?: string;
  className?: string;
}> = ({ label, badge = 'NOW', className = '' }) => {
  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#141414] border border-white/10 rounded-full select-none ${className}`}
    >
      <span className="w-2 h-2 rounded-full bg-[#ef4444] animate-ping" />
      <span className="text-[10px] font-mono font-bold tracking-wider uppercase text-white">
        {label}
      </span>
      {badge && (
        <span className="px-1.5 py-0.2 bg-[#facc15] text-black text-[9px] font-heading font-black rounded uppercase tracking-tight">
          {badge}
        </span>
      )}
    </div>
  );
};
