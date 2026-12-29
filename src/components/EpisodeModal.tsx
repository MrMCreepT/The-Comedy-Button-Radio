import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Episode } from '../types';
import { useAudio } from '../context/AudioContext';
import { formatDate, formatCompactDuration, stripShowPrefix } from '../utils/format';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import { downloadEpisodeForOffline } from '../utils/offlineStorage';
import {
  isAnthonyEpisode,
  isKristinEpisode,
  detectEpisodeGuests,
} from '../utils/podcastEras';
import {
  X,
  Download,
  Check,
  Heart,
  ExternalLink,
  CheckCircle2,
  HardDriveDownload,
  Loader2,
  ListPlus,
  ListStart,
  Youtube,
} from 'lucide-react';
import { buildXButtonYouTubeSearchUrl } from '../utils/youtube';
import { ComedyPlayButton } from './ComedyPlayButton';
import { useModalA11y } from '../hooks/useModalA11y';
import { SPRING_SHEET, SPRING_TAP } from './MotionPrimitives';

interface EpisodeModalProps {
  episode: Episode | null;
  onClose: () => void;
}

export const EpisodeModal: React.FC<EpisodeModalProps> = ({ episode, onClose }) => {
  const {
    currentEpisode,
    isPlaying,
    isBuffering,
    playEpisode,
    warmEpisode,
    togglePlay,
    toggleListened,
    toggleFavorite,
    isListened,
    isFavorite,
    isOfflineSaved,
    refreshOfflineIds,
    removeOfflineEpisode,
    addToQueue,
    playNextInQueue,
    isInQueue,
    removeFromQueue,
  } = useAudio();

  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);

  useEffect(() => {
    if (episode && episode.audioUrl) {
      warmEpisode(episode, 0, 'auto');
    }
  }, [episode, warmEpisode]);

  const modalRef = useModalA11y<HTMLDivElement>({
    isOpen: Boolean(episode),
    onClose,
  });

  if (!episode) return null;

  const isXButtonEp = episode.showId === 'x-button' || episode.id.startsWith('xb-');
  const isCurrentEpisode = currentEpisode?.id === episode.id;
  const isCurrentPlaying = isCurrentEpisode && isPlaying;
  const isCurrentBuffering = isCurrentEpisode && isBuffering;
  const listened = isListened(episode.id);
  const favorited = isFavorite(episode.id);
  const isOffline = isOfflineSaved(episode.id);
  const cleanTitle = stripShowPrefix(episode.title);
  const compactDur = formatCompactDuration(episode.duration, episode.durationSeconds);

  const handleToggleOffline = async () => {
    if (isDownloading) return;
    if (isOffline) {
      await removeOfflineEpisode(episode.id);
      return;
    }

    try {
      setIsDownloading(true);
      setDownloadProgress(0);
      await downloadEpisodeForOffline(episode, (pct) => {
        setDownloadProgress(pct);
      });
      await refreshOfflineIds();
    } catch (e) {
      console.warn('Failed to cache episode:', e);
    } finally {
      setIsDownloading(false);
    }
  };

  const isAnthony = isAnthonyEpisode(episode);
  const isKristin = isKristinEpisode(episode);
  const num = episode.episodeNumber;
  const isFinale = num && num >= 500 && num <= 550;

  let eraLabel = 'Classic Era (2014–2017)';
  if (isXButtonEp) {
    eraLabel = 'The X Button';
  } else if (isAnthony) {
    eraLabel = 'Anthony Era (2011–2014)';
  } else if (isFinale) {
    eraLabel = 'Final Era (Ep 500+)';
  } else if (isKristin) {
    eraLabel = 'Kristin Era (2017–2022)';
  } else if (episode.isBonus || episode.isSpecial) {
    eraLabel = 'Special Episode';
  }

  const eraHosts = isXButtonEp
    ? 'Brian Altano, Scott Bromley, Ryan Scott, Max Scoville'
    : isAnthony
    ? 'Brian Altano, Scott Bromley, Anthony Gallegos, Ryan Scott, Max Scoville'
    : isKristin
    ? 'Brian Altano, Scott Bromley, Kristin Van De Yar, Ryan Scott, Max Scoville'
    : 'Brian Altano, Scott Bromley, Ryan Scott, Max Scoville';

  const guests =
    episode.detectedGuests && episode.detectedGuests.length > 0
      ? episode.detectedGuests
      : detectEpisodeGuests(episode);

  return (
    <motion.div
      data-no-swipe="true"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="episode-modal-title"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={SPRING_SHEET}
        className="w-full max-w-xl bg-[#0B0B0C] border-t border-x border-[#242426] rounded-t-2xl overflow-hidden text-white flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Grab Handle */}
        <div className="pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-9 h-1 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="px-5 pt-2 pb-4 border-b border-[#242426] flex items-start justify-between gap-3 shrink-0">
          <div className="flex gap-3.5 items-start min-w-0">
            <img
              src={getArtworkUrl(episode.imageUrl)}
              alt={cleanTitle}
              className="w-16 h-16 rounded-xl border border-[#242426] object-cover shrink-0 bg-[#141416]"
              onError={handleImageError}
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0 space-y-1">
              <p className="text-[11px] font-semibold text-zinc-400 tabular-nums">
                {episode.episodeNumber ? (
                  <span className={isXButtonEp ? 'text-[#EC4899]' : 'text-[#FACC15]'}>
                    {isXButtonEp ? `XB ${episode.episodeNumber}` : `EP ${episode.episodeNumber}`}
                  </span>
                ) : (
                  <span className={isXButtonEp ? 'text-[#EC4899]' : 'text-[#FACC15]'}>SPECIAL</span>
                )}
                {' · '}
                {episode.pubDate ? formatDate(episode.pubDate) : eraLabel}
                {compactDur ? ` · ${compactDur}` : ''}
              </p>

              <h2
                id="episode-modal-title"
                className="text-base font-bold text-white leading-snug line-clamp-2"
              >
                {cleanTitle}
              </h2>

              <p className="text-xs text-zinc-400 truncate">{eraHosts}</p>
            </div>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TAP}
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#141416] border border-[#242426] text-zinc-400 hover:text-white hover:bg-white/10 transition-colors flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Close episode details"
          >
            <X className="w-4 h-4" />
          </motion.button>
        </div>

        {/* Action Row */}
        <div className="px-5 py-3.5 border-b border-[#242426] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <motion.div
              whileTap={{ scale: 0.96 }}
              transition={SPRING_TAP}
              className="flex items-center gap-2.5 p-1 pr-3.5 rounded-full bg-[#141416] border border-[#242426] hover:border-white/15 transition-colors cursor-pointer select-none"
              onClick={() => {
                if (isCurrentEpisode) {
                  togglePlay();
                } else {
                  playEpisode(episode, 0, 'archive');
                }
              }}
            >
              <ComedyPlayButton
                size="sm"
                variant={isXButtonEp ? 'pink' : 'yellow'}
                isPlaying={isCurrentPlaying}
                isBuffering={isCurrentBuffering}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isCurrentEpisode) {
                    togglePlay();
                  } else {
                    playEpisode(episode, 0, 'archive');
                  }
                }}
                title={isCurrentPlaying ? (isCurrentBuffering ? 'Connecting...' : 'Pause') : 'Play Episode'}
                ariaLabel={isCurrentPlaying ? 'Pause' : 'Play Episode'}
              />
              <span className="font-bold text-xs text-white">
                {isCurrentBuffering ? 'Connecting...' : isCurrentPlaying ? 'Pause' : 'Play'}
              </span>
            </motion.div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              onClick={() => playNextInQueue(episode)}
              className="min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border bg-[#141416] hover:bg-white/5 text-zinc-200 border-[#242426]"
            >
              <ListStart className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>Play Next</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              onClick={() => (isInQueue(episode.id) ? removeFromQueue(episode.id) : addToQueue(episode))}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border ${
                isInQueue(episode.id)
                  ? 'bg-[#FACC15] text-black border-[#FACC15]'
                  : 'bg-[#141416] hover:bg-white/5 text-zinc-200 border-[#242426]'
              }`}
            >
              <ListPlus className="w-3.5 h-3.5" />
              <span>{isInQueue(episode.id) ? 'Queued' : 'Queue'}</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              onClick={() => toggleListened(episode.id)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border ${
                listened
                  ? 'bg-[#27272A] text-white border-[#3F3F46]'
                  : 'bg-[#141416] hover:bg-white/5 text-zinc-300 border-[#242426]'
              }`}
            >
              <Check className={`w-3.5 h-3.5 ${listened ? 'text-[#FACC15]' : 'text-zinc-400'}`} />
              <span>{listened ? 'Played' : 'Mark Played'}</span>
            </motion.button>

            {isXButtonEp && (
              <a
                href={buildXButtonYouTubeSearchUrl(episode)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors border bg-[#EC4899]/15 hover:bg-[#EC4899]/25 text-[#F472B6] border-[#EC4899]/40"
              >
                <Youtube className="w-3.5 h-3.5" />
                <span>Video</span>
              </a>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              onClick={() => toggleFavorite(episode.id)}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                favorited
                  ? isXButtonEp
                    ? 'bg-[#EC4899]/15 border-[#EC4899]/40 text-[#EC4899]'
                    : 'bg-[#FACC15]/15 border-[#FACC15]/40 text-[#FACC15]'
                  : 'bg-[#141416] border-[#242426] text-zinc-400 hover:text-white'
              }`}
              title={favorited ? 'Remove favorite' : 'Favorite episode'}
              aria-label={favorited ? 'Remove from favorites' : 'Add to favorites'}
            >
              <Heart className={`w-4 h-4 ${favorited ? 'fill-current' : ''}`} />
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              onClick={handleToggleOffline}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border ${
                isOffline
                  ? 'bg-[#FACC15] text-black border-[#FACC15] font-bold'
                  : isDownloading
                  ? 'bg-[#141416] text-[#FACC15] border-[#242426]'
                  : 'bg-[#141416] border-[#242426] text-zinc-200 hover:text-white hover:bg-white/5'
              }`}
              title={isOffline ? 'Remove offline download' : 'Download for offline listening'}
            >
              {isDownloading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FACC15]" />
                  <span className="tabular-nums">{downloadProgress}%</span>
                </>
              ) : isOffline ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-black" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <HardDriveDownload className="w-3.5 h-3.5" />
                  <span>Download</span>
                </>
              )}
            </motion.button>

            <a
              href={episode.audioUrl}
              target="_blank"
              rel="noreferrer"
              download
              className="w-9 h-9 rounded-xl border border-[#242426] bg-[#141416] text-zinc-400 hover:text-white hover:bg-white/5 transition-colors flex items-center justify-center"
              title="Direct MP3 download"
              aria-label="Direct MP3 download"
            >
              <Download className="w-4 h-4" />
            </a>
          </div>
        </div>

        {/* Show Notes Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          {guests.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-zinc-500 font-medium">Guests:</span>
              {guests.map((g) => (
                <span
                  key={g}
                  className="text-xs font-medium px-2 py-0.5 rounded-md bg-[#141416] text-zinc-300 border border-[#242426]"
                >
                  {g}
                </span>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-zinc-400">Show Notes</h3>
            <div
              className="text-zinc-300 text-xs sm:text-sm leading-relaxed space-y-3 prose prose-invert prose-p:my-2 prose-a:text-[#FACC15]"
              dangerouslySetInnerHTML={{
                __html: episode.descriptionHtml || `<p>${episode.description}</p>`,
              }}
            />
          </div>

          <div className="pt-3 border-t border-[#242426] flex items-center justify-between text-xs text-zinc-500">
            <span>{eraLabel}</span>
            <a
              href={episode.link}
              target="_blank"
              rel="noreferrer"
              className="text-[#FACC15] hover:underline flex items-center gap-1 font-semibold"
            >
              <span>View Source</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
