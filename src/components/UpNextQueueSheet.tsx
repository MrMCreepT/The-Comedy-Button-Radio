import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Episode, SavedMoment, ShowId } from '../types';
import { useAudio } from '../context/AudioContext';
import { getArtworkUrl, handleImageError } from '../utils/assets';
import { formatSeconds, stripShowPrefix } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { useModalA11y } from '../hooks/useModalA11y';
import { SPRING_PILL, SPRING_SHEET, SPRING_TAP } from './MotionPrimitives';
import {
  X,
  ListMusic,
  Bookmark,
  Play,
  ArrowUp,
  ArrowDown,
  Trash2,
  Share2,
  Check,
} from 'lucide-react';

interface UpNextQueueSheetProps {
  isOpen: boolean;
  initialTab?: 'queue' | 'moments';
  episodesByShow: Record<ShowId, Episode[]>;
  onClose: () => void;
  onJumpToPlayer: () => void;
}

export const UpNextQueueSheet: React.FC<UpNextQueueSheetProps> = ({
  isOpen,
  initialTab = 'queue',
  episodesByShow,
  onClose,
  onJumpToPlayer,
}) => {
  const {
    currentEpisode,
    isPlaying,
    queue,
    playEpisode,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
    savedMoments,
    deleteMoment,
    buildMomentShareUrl,
  } = useAudio();

  const [activeTab, setActiveTab] = useState<'queue' | 'moments'>(initialTab);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const modalRef = useModalA11y<HTMLDivElement>({
    isOpen,
    onClose,
  });

  const findEpisodeById = (episodeId: string, showId: ShowId): Episode | undefined => {
    const primary = episodesByShow[showId] || [];
    const foundPrimary = primary.find((e) => e.id === episodeId);
    if (foundPrimary) return foundPrimary;
    const otherShow: ShowId = showId === 'x-button' ? 'comedy-button' : 'x-button';
    return (episodesByShow[otherShow] || []).find((e) => e.id === episodeId);
  };

  const handlePlayMoment = (moment: SavedMoment) => {
    const ep = findEpisodeById(moment.episodeId, moment.showId);
    if (!ep) return;
    triggerHaptic(12);
    playEpisode(ep, moment.timestampSeconds, 'archive');
    onClose();
    onJumpToPlayer();
  };

  const handleCopyMomentLink = async (moment: SavedMoment) => {
    const ep = findEpisodeById(moment.episodeId, moment.showId) || ({
      id: moment.episodeId,
      showId: moment.showId,
      title: moment.episodeTitle,
    } as Episode);
    const shareUrl = buildMomentShareUrl(ep, moment.timestampSeconds);
    try {
      await navigator.clipboard.writeText(shareUrl);
      triggerHaptic(10);
      setCopiedId(moment.id);
      setTimeout(() => setCopiedId((curr) => (curr === moment.id ? null : curr)), 2000);
    } catch {
      const input = document.createElement('input');
      input.value = shareUrl;
      document.body.appendChild(input);
      input.select();
      try {
        document.execCommand('copy');
        setCopiedId(moment.id);
        setTimeout(() => setCopiedId((curr) => (curr === moment.id ? null : curr)), 2000);
      } catch {}
      document.body.removeChild(input);
    }
  };

  const handlePlayQueuedNow = (ep: Episode) => {
    triggerHaptic(12);
    removeFromQueue(ep.id);
    playEpisode(ep, 0, 'archive');
    onClose();
    onJumpToPlayer();
  };

  return (
    <AnimatePresence>
      {isOpen && (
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
            aria-label="Up Next Queue and Greatest Hits"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={SPRING_SHEET}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-[#0B0B0C] border-t border-x border-[#242426] rounded-t-2xl flex flex-col max-h-[86vh] overflow-hidden text-white"
          >
            {/* Grab Handle */}
            <div className="pt-2.5 pb-1 flex justify-center shrink-0">
              <div className="w-9 h-1 rounded-full bg-white/20" />
            </div>

            {/* Header & Segmented Tabs */}
            <div className="px-5 pt-2 pb-3.5 border-b border-[#242426] flex items-center justify-between gap-3 shrink-0">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#141416] border border-[#242426] flex-1 max-w-xs">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    setActiveTab('queue');
                  }}
                  className={`relative min-h-[34px] px-3 rounded-lg text-xs font-bold tracking-tight flex items-center justify-center gap-1.5 transition-colors cursor-pointer tabular-nums ${
                    activeTab === 'queue' ? 'text-black' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {activeTab === 'queue' && (
                    <motion.div
                      layoutId="queue-sheet-tab-pill"
                      transition={SPRING_PILL}
                      className="absolute inset-0 rounded-lg bg-[#FACC15]"
                    />
                  )}
                  <ListMusic className="w-3.5 h-3.5 relative z-10" />
                  <span className="relative z-10">Up Next ({queue.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    setActiveTab('moments');
                  }}
                  className={`relative min-h-[34px] px-3 rounded-lg text-xs font-bold tracking-tight flex items-center justify-center gap-1.5 transition-colors cursor-pointer tabular-nums ${
                    activeTab === 'moments' ? 'text-black' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {activeTab === 'moments' && (
                    <motion.div
                      layoutId="queue-sheet-tab-pill"
                      transition={SPRING_PILL}
                      className="absolute inset-0 rounded-lg bg-[#FACC15]"
                    />
                  )}
                  <Bookmark className="w-3.5 h-3.5 relative z-10" />
                  <span className="relative z-10">Best Bits ({savedMoments.length})</span>
                </button>
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TAP}
                onClick={onClose}
                className="w-9 h-9 rounded-full bg-[#141416] border border-[#242426] hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
              {activeTab === 'queue' ? (
                <>
                  {/* Now Playing Strip */}
                  {currentEpisode && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-zinc-400">
                        Now Playing
                      </p>
                      <div className="flex items-center gap-3 p-3 rounded-xl bg-[#141416] border border-[#242426]">
                        <img
                          src={getArtworkUrl(currentEpisode.imageUrl)}
                          alt={currentEpisode.title}
                          onError={handleImageError}
                          className="w-11 h-11 rounded-lg object-cover shrink-0 border border-[#242426]"
                          referrerPolicy="no-referrer"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold tracking-tight text-white truncate">
                            {stripShowPrefix(currentEpisode.title)}
                          </p>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            {currentEpisode.showId === 'x-button' || currentEpisode.id.startsWith('xb-')
                              ? 'The X Button'
                              : 'The Comedy Button'}
                            {' · '}
                            {isPlaying ? 'Playing' : 'Paused'}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Queue Header */}
                  <div className="flex items-center justify-between pt-1">
                    <p className="text-xs font-semibold text-zinc-400 tabular-nums">
                      Up Next · {queue.length} {queue.length === 1 ? 'Episode' : 'Episodes'}
                    </p>
                    {queue.length > 0 && (
                      <button
                        type="button"
                        onClick={clearQueue}
                        className="text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer px-2 py-1 transition-colors"
                      >
                        Clear Queue
                      </button>
                    )}
                  </div>

                  {queue.length === 0 ? (
                    <div className="py-10 px-6 rounded-2xl bg-[#141416] border border-[#242426] text-center space-y-2">
                      <ListMusic className="w-7 h-7 text-zinc-500 mx-auto" />
                      <p className="text-sm font-bold text-white">
                        Your Queue Is Empty
                      </p>
                      <p className="text-xs text-zinc-400 max-w-xs mx-auto leading-relaxed">
                        Tap the queue icon on any episode in the Archive—or swipe right on a card—to line up your road-trip playlist.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {queue.map((ep, idx) => {
                        const isX = ep.showId === 'x-button' || ep.id.startsWith('xb-');
                        return (
                          <div
                            key={ep.id}
                            className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-[#141416] border border-[#242426] hover:border-white/15 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => handlePlayQueuedNow(ep)}
                              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                            >
                              <div className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 border border-[#242426]">
                                <img
                                  src={getArtworkUrl(ep.imageUrl)}
                                  alt={ep.title}
                                  onError={handleImageError}
                                  className="w-full h-full object-cover"
                                  referrerPolicy="no-referrer"
                                />
                                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                  <Play className="w-4 h-4 fill-current text-white" />
                                </div>
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold tracking-tight text-white truncate">
                                  {stripShowPrefix(ep.title)}
                                </p>
                                <p className="text-[11px] text-zinc-400 truncate mt-0.5 tabular-nums">
                                  <span className={isX ? 'text-[#F472B6] font-semibold' : 'text-[#FACC15] font-semibold'}>
                                    #{idx + 1}
                                  </span>
                                  {' · '}
                                  {isX ? 'X Button' : 'Comedy Button'}
                                  {ep.duration ? ` · ${ep.duration}` : ''}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveQueueItem(idx, idx - 1)}
                                className="w-9 h-9 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-25 flex items-center justify-center cursor-pointer"
                                title="Move up"
                                aria-label="Move episode up"
                              >
                                <ArrowUp className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === queue.length - 1}
                                onClick={() => moveQueueItem(idx, idx + 1)}
                                className="w-9 h-9 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-25 flex items-center justify-center cursor-pointer"
                                title="Move down"
                                aria-label="Move episode down"
                              >
                                <ArrowDown className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeFromQueue(ep.id)}
                                className="w-9 h-9 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"
                                title="Remove from queue"
                                aria-label="Remove from queue"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p className="text-xs font-semibold text-zinc-400">
                    Saved Timestamp Bookmarks
                  </p>

                  {savedMoments.length === 0 ? (
                    <div className="py-10 px-6 rounded-2xl bg-[#141416] border border-[#242426] text-center space-y-2">
                      <Bookmark className="w-7 h-7 text-zinc-500 mx-auto" />
                      <p className="text-sm font-bold text-white">
                        No Saved Moments Yet
                      </p>
                      <p className="text-xs text-zinc-400 max-w-xs mx-auto leading-relaxed">
                        Tap <strong className="text-white">Save Bit</strong> on the full player whenever a legendary rant hits to bookmark the exact timestamp and share it with friends.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {savedMoments.map((moment) => {
                        const isX = moment.showId === 'x-button';
                        const isCopied = copiedId === moment.id;
                        return (
                          <div
                            key={moment.id}
                            className="p-3 rounded-2xl bg-[#141416] border border-[#242426] hover:border-white/15 transition-colors flex items-center gap-3"
                          >
                            <button
                              type="button"
                              onClick={() => handlePlayMoment(moment)}
                              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                            >
                              <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-[#242426]">
                                <img
                                  src={getArtworkUrl(moment.imageUrl)}
                                  alt={moment.episodeTitle}
                                  onError={handleImageError}
                                  className="w-full h-full object-cover"
                                  referrerPolicy="no-referrer"
                                />
                                <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                                  <Play className="w-4 h-4 fill-current text-white" />
                                </div>
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold tracking-tight text-white truncate">
                                  {moment.note || moment.episodeTitle}
                                </p>
                                {moment.note && (
                                  <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                                    {moment.episodeTitle}
                                  </p>
                                )}
                                <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                                  <span className={isX ? 'text-[#F472B6] font-semibold' : 'text-[#FACC15] font-semibold'}>
                                    @ {formatSeconds(moment.timestampSeconds)}
                                  </span>
                                  {' · '}
                                  {isX ? 'The X Button' : 'Comedy Button'}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleCopyMomentLink(moment)}
                                className={`w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                                  isCopied
                                    ? 'bg-[#FACC15] text-black'
                                    : 'bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white'
                                }`}
                                title={isCopied ? 'Link copied!' : 'Copy timestamp link'}
                                aria-label="Copy shareable timestamp link"
                              >
                                {isCopied ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteMoment(moment.id)}
                                className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                                title="Delete moment"
                                aria-label="Delete saved moment"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
