import React, { useMemo } from 'react';
import { Episode, ShowId } from '../types';
import { useAudio } from '../context/AudioContext';
import { getAllResumePointsSync } from '../utils/offlineStorage';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import { formatSeconds } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { Play, X, Bookmark, ListMusic } from 'lucide-react';

interface ContinueListeningRailProps {
  episodesByShow: Record<ShowId, Episode[]>;
  onOpenPlayer: () => void;
  onOpenQueueSheet: (tab: 'queue' | 'moments') => void;
}

export const ContinueListeningRail: React.FC<ContinueListeningRailProps> = ({
  episodesByShow,
  onOpenPlayer,
  onOpenQueueSheet,
}) => {
  const {
    currentEpisode,
    isPlaying,
    playEpisode,
    warmEpisode,
    resumeRevision,
    dismissResumePoint,
    queue,
    savedMoments,
  } = useAudio();

  const episodeLookup = useMemo(() => {
    const map = new Map<string, Episode>();
    for (const ep of episodesByShow['comedy-button'] || []) {
      map.set(ep.id, ep);
    }
    for (const ep of episodesByShow['x-button'] || []) {
      map.set(ep.id, ep);
    }
    return map;
  }, [episodesByShow]);

  const inProgressItems = useMemo(() => {
    // Re-evaluate whenever resumeRevision changes or feeds finish loading
    void resumeRevision;
    const points = getAllResumePointsSync();
    return points
      .map((point) => {
        const episode = episodeLookup.get(point.episodeId);
        if (!episode) return null;
        const duration = point.duration > 0 ? point.duration : episode.durationSeconds || 0;
        const remaining = duration > 0 ? Math.max(0, duration - point.currentTime) : 0;
        const pct = duration > 0 ? Math.min(98, Math.max(3, (point.currentTime / duration) * 100)) : 20;
        return {
          point,
          episode,
          remaining,
          pct,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .slice(0, 6);
  }, [episodeLookup, resumeRevision]);

  const hasQuickShelf = inProgressItems.length > 0 || queue.length > 0 || savedMoments.length > 0;
  if (!hasQuickShelf) return null;

  return (
    <section className="space-y-3" aria-label="Continue Listening and Saved Shortcuts">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-400">
          {inProgressItems.length > 0 ? 'Continue Listening' : 'Your Library'}
        </h2>

        <div className="flex items-center gap-3 text-xs font-bold">
          {queue.length > 0 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onOpenQueueSheet('queue');
              }}
              className="text-[#facc15] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span>Up Next ({queue.length})</span>
            </button>
          )}
          {savedMoments.length > 0 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onOpenQueueSheet('moments');
              }}
              className="text-[#f472b6] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Best Bits ({savedMoments.length})</span>
            </button>
          )}
        </div>
      </div>

      {inProgressItems.length > 0 && (
        <div
          data-no-swipe="true"
          className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1 snap-x snap-mandatory"
        >
          {inProgressItems.map(({ point, episode, remaining, pct }) => {
            const isX = episode.showId === 'x-button' || episode.id.startsWith('xb-');
            const isActive = currentEpisode?.id === episode.id && isPlaying;
            return (
              <div
                key={episode.id}
                onMouseEnter={() => warmEpisode(episode, point.currentTime, 'auto')}
                onTouchStart={() => warmEpisode(episode, point.currentTime, 'auto')}
                className="snap-start shrink-0 w-[260px] sm:w-[280px] rounded-2xl bg-[#141414] border border-white/10 hover:border-white/25 transition-colors overflow-hidden flex flex-col justify-between"
              >
                <div className="p-3 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      playEpisode(episode, point.currentTime, 'archive');
                      onOpenPlayer();
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                  >
                    <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-white/10">
                      <img
                        src={getArtworkUrl(episode.imageUrl)}
                        alt={episode.title}
                        onError={handleImageError}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                        <Play
                          className={`w-4 h-4 fill-current ${
                            isActive
                              ? isX
                                ? 'text-[#ec4899]'
                                : 'text-[#facc15]'
                              : 'text-white'
                          }`}
                        />
                      </div>
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-black uppercase tracking-tight text-white truncate">
                        {episode.title}
                      </p>
                      <p className="text-[11px] font-mono text-neutral-400 truncate mt-0.5">
                        <span className={isX ? 'text-[#f472b6]' : 'text-[#facc15]'}>
                          {remaining > 0 ? `${Math.max(1, Math.round(remaining / 60))}m left` : formatSeconds(point.currentTime)}
                        </span>
                        {' · '}
                        {formatSeconds(point.currentTime)}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      dismissResumePoint(episode.id);
                    }}
                    className="w-8 h-8 rounded-full text-neutral-500 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0 cursor-pointer"
                    title="Dismiss from Continue Listening"
                    aria-label="Dismiss episode"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Hairline resume progress bar */}
                <div className="h-1 w-full bg-white/10">
                  <div
                    className={`h-full ${isX ? 'bg-[#ec4899]' : 'bg-[#facc15]'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
