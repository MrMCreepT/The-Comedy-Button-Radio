import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAudio } from '../context/AudioContext';
import {
  getStorageQuotaInfo,
  getAllOfflineEpisodesDetails,
  clearAllOfflineEpisodes,
  formatBytes,
  downloadEpisodeForOffline,
  StorageQuotaInfo,
  DownloadedEpisodeMetadata,
} from '../utils/offlineStorage';
import { stripShowPrefix } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import {
  HardDrive,
  Trash2,
  X,
  Play,
  Download,
  CheckCircle2,
  Loader2,
  ArrowDownToLine,
  RefreshCw,
} from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';
import { SPRING_SHEET, SPRING_TAP } from './MotionPrimitives';

interface StorageManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const StorageManagerModal: React.FC<StorageManagerModalProps> = ({ isOpen, onClose }) => {
  const {
    playlist,
    playEpisode,
    refreshOfflineIds,
    removeOfflineEpisode,
    currentEpisode,
    isPlaying,
    autoDownloadSettings,
    updateAutoDownloadSettings,
    isAutoDownloading,
  } = useAudio();

  const [quota, setQuota] = useState<StorageQuotaInfo | null>(null);
  const [downloadedEpisodes, setDownloadedEpisodes] = useState<DownloadedEpisodeMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [isBulkDownloading, setIsBulkDownloading] = useState(false);
  const [bulkDownloadStatus, setBulkDownloadStatus] = useState<string | null>(null);
  const [bulkProgress, setBulkProgress] = useState<number>(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const modalRef = useModalA11y<HTMLDivElement>({
    isOpen,
    onClose,
  });

  const loadStorageData = async () => {
    setLoading(true);
    try {
      const [quotaInfo, details] = await Promise.all([
        getStorageQuotaInfo(),
        getAllOfflineEpisodesDetails(),
      ]);
      setQuota(quotaInfo);
      setDownloadedEpisodes(details);
    } catch (e) {
      console.warn('Error loading storage details:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadStorageData();
      setShowClearConfirm(false);
      setBulkDownloadStatus(null);
    }
  }, [isOpen]);

  const handleDeleteOne = async (id: string) => {
    triggerHaptic(8);
    setDeletingId(id);
    try {
      await removeOfflineEpisode(id);
      await loadStorageData();
    } catch (e) {
      console.warn('Failed to delete episode:', e);
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAll = async () => {
    triggerHaptic(12);
    try {
      await clearAllOfflineEpisodes();
      await refreshOfflineIds();
      await loadStorageData();
      setShowClearConfirm(false);
    } catch (e) {
      console.warn('Failed to clear all offline storage:', e);
    }
  };

  const handleBulkDownloadRecent = async () => {
    if (isBulkDownloading || playlist.length === 0) return;
    triggerHaptic(10);
    setIsBulkDownloading(true);

    try {
      const downloadedIds = new Set(downloadedEpisodes.map((d) => d.id));
      const candidates = playlist.filter((ep) => !downloadedIds.has(ep.id)).slice(0, 3);

      if (candidates.length === 0) {
        setBulkDownloadStatus('All available episodes are already cached.');
        setTimeout(() => setBulkDownloadStatus(null), 3000);
        setIsBulkDownloading(false);
        return;
      }

      for (let i = 0; i < candidates.length; i++) {
        const ep = candidates[i];
        setBulkDownloadStatus(`Downloading (${i + 1}/${candidates.length}): ${stripShowPrefix(ep.title)}`);
        await downloadEpisodeForOffline(ep, (pct) => {
          setBulkProgress(Math.round(((i + pct / 100) / candidates.length) * 100));
        });
      }

      await refreshOfflineIds();
      await loadStorageData();
      setBulkDownloadStatus(`Cached ${candidates.length} episodes for offline listening.`);
      setTimeout(() => setBulkDownloadStatus(null), 3500);
    } catch (err: any) {
      console.error('Bulk download error:', err);
      setBulkDownloadStatus('Some episodes could not be cached.');
      setTimeout(() => setBulkDownloadStatus(null), 3000);
    } finally {
      setIsBulkDownloading(false);
      setBulkProgress(0);
    }
  };

  if (!isOpen) return null;

  const usageScale = Math.min(1, Math.max(0.02, (quota?.percentageUsed || 0) / 100));

  return (
    <AnimatePresence>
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
          aria-labelledby="storage-sheet-title"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={SPRING_SHEET}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-xl bg-[#0B0B0C] border-t border-x border-[#242426] rounded-t-2xl flex flex-col max-h-[88vh] overflow-hidden text-white"
        >
          {/* Grab Handle */}
          <div className="pt-2.5 pb-1 flex justify-center shrink-0">
            <div className="w-9 h-1 rounded-full bg-white/20" />
          </div>

          {/* Clean Header */}
          <div className="px-5 pt-2 pb-3.5 border-b border-[#242426] flex items-center justify-between shrink-0">
            <h2 id="storage-sheet-title" className="text-base font-bold text-white tracking-tight">
              Offline Downloads
            </h2>
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-[#141416] border border-[#242426] hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Close Offline Downloads"
            >
              <X className="w-4 h-4" />
            </motion.button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            {/* Storage Quota Card */}
            <div className="p-4 rounded-xl bg-[#141416] border border-[#242426] space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400 flex items-center gap-1.5 font-medium">
                  <HardDrive className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Device Storage</span>
                </span>
                <span className="font-semibold text-zinc-200 tabular-nums">
                  {quota ? `${formatBytes(quota.usageBytes)} / ${formatBytes(quota.quotaBytes)}` : 'Estimating...'}
                </span>
              </div>

              <div className="w-full h-1.5 bg-[#242426] rounded-full overflow-hidden">
                <div
                  className="h-full w-full bg-[#FACC15] rounded-full origin-left transition-transform duration-300"
                  style={{ transform: `scaleX(${usageScale})` }}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-zinc-400 tabular-nums">
                <span>
                  Audio cached:{' '}
                  <strong className="text-white font-semibold">
                    {quota ? formatBytes(quota.episodesSizeBytes) : '0 B'}
                  </strong>
                </span>
                <span>
                  Saved:{' '}
                  <strong className="text-white font-semibold">
                    {quota ? quota.episodesCount : 0}
                  </strong>
                </span>
              </div>
            </div>

            {/* Smart Auto-Download Grouped Container */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-zinc-400">Auto-Download</p>
              <div className="rounded-xl bg-[#141416] border border-[#242426] divide-y divide-[#242426] overflow-hidden">
                <div className="px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">Smart Auto-Download</p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Keep latest X Button episodes ready offline
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      updateAutoDownloadSettings({ enabled: !autoDownloadSettings.enabled });
                    }}
                    aria-label="Toggle Smart Auto-Download"
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center cursor-pointer ${
                      autoDownloadSettings.enabled ? 'bg-[#FACC15] justify-end' : 'bg-[#27272A] justify-start'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full transition-colors ${
                        autoDownloadSettings.enabled ? 'bg-black' : 'bg-zinc-400'
                      }`}
                    />
                  </button>
                </div>

                {autoDownloadSettings.enabled && (
                  <>
                    <div className="px-3.5 py-3 flex items-center justify-between gap-3">
                      <span className="text-xs text-zinc-300">Keep latest episodes</span>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3].map((count) => (
                          <motion.button
                            key={count}
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            transition={SPRING_TAP}
                            onClick={() => {
                              triggerHaptic(8);
                              updateAutoDownloadSettings({ maxEpisodes: count });
                            }}
                            className={`w-9 h-8 rounded-lg text-xs font-bold cursor-pointer transition-colors tabular-nums ${
                              autoDownloadSettings.maxEpisodes === count
                                ? 'bg-[#FACC15] text-black'
                                : 'bg-[#0B0B0C] text-zinc-400 border border-[#242426] hover:text-white'
                            }`}
                          >
                            {count}
                          </motion.button>
                        ))}
                      </div>
                    </div>

                    <div className="px-3.5 py-3 flex items-center justify-between gap-3">
                      <span className="text-xs text-zinc-300">Wi-Fi only</span>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          updateAutoDownloadSettings({ wifiOnly: !autoDownloadSettings.wifiOnly });
                        }}
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center cursor-pointer ${
                          autoDownloadSettings.wifiOnly ? 'bg-[#FACC15] justify-end' : 'bg-[#27272A] justify-start'
                        }`}
                        aria-label="Toggle Wi-Fi only auto-download"
                      >
                        <span
                          className={`w-5 h-5 rounded-full transition-colors ${
                            autoDownloadSettings.wifiOnly ? 'bg-black' : 'bg-zinc-400'
                          }`}
                        />
                      </button>
                    </div>
                  </>
                )}

                <div className="px-3.5 py-3 flex items-center justify-between gap-3">
                  <span className="text-xs text-zinc-300">Remove download after finished</span>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      updateAutoDownloadSettings({
                        autoDeleteFinished: !autoDownloadSettings.autoDeleteFinished,
                      });
                    }}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center cursor-pointer ${
                      autoDownloadSettings.autoDeleteFinished ? 'bg-[#FACC15] justify-end' : 'bg-[#27272A] justify-start'
                    }`}
                    aria-label="Toggle auto-delete after finished"
                  >
                    <span
                      className={`w-5 h-5 rounded-full transition-colors ${
                        autoDownloadSettings.autoDeleteFinished ? 'bg-black' : 'bg-zinc-400'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {isAutoDownloading && (
                <p className="text-[11px] text-[#FACC15] flex items-center gap-1.5 pt-0.5">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Caching latest episodes in background...</span>
                </p>
              )}
            </div>

            {/* Quick Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                transition={SPRING_TAP}
                onClick={handleBulkDownloadRecent}
                disabled={isBulkDownloading}
                className="min-h-[42px] px-3.5 py-2.5 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-black text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isBulkDownloading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span className="tabular-nums">Caching ({bulkProgress}%)...</span>
                  </>
                ) : (
                  <>
                    <ArrowDownToLine className="w-4 h-4" />
                    <span>Download Next 3</span>
                  </>
                )}
              </motion.button>

              {showClearConfirm ? (
                <div className="flex items-center gap-2">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    transition={SPRING_TAP}
                    onClick={handleClearAll}
                    className="flex-1 min-h-[42px] px-3 py-2.5 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Confirm Clear
                  </motion.button>
                  <button
                    type="button"
                    onClick={() => setShowClearConfirm(false)}
                    className="min-h-[42px] px-3 py-2.5 rounded-xl bg-[#141416] border border-[#242426] hover:bg-white/5 text-zinc-300 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_TAP}
                  onClick={() => setShowClearConfirm(true)}
                  disabled={downloadedEpisodes.length === 0}
                  className="min-h-[42px] px-3.5 py-2.5 rounded-xl bg-[#141416] hover:bg-[#19191C] text-zinc-300 hover:text-white border border-[#242426] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Trash2 className="w-4 h-4 text-zinc-400" />
                  <span>Clear All Downloads</span>
                </motion.button>
              )}
            </div>

            {/* Status Notice */}
            {bulkDownloadStatus && (
              <div className="p-3 rounded-xl bg-[#141416] border border-[#242426] text-xs text-zinc-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#FACC15] shrink-0" />
                <span className="truncate">{bulkDownloadStatus}</span>
              </div>
            )}

            {/* Cached Episodes List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span className="font-semibold tabular-nums">
                  Saved Episodes ({downloadedEpisodes.length})
                </span>
                <button
                  type="button"
                  onClick={loadStorageData}
                  className="flex items-center gap-1 text-zinc-400 hover:text-white cursor-pointer transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Refresh</span>
                </button>
              </div>

              {loading ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-zinc-500 text-xs">
                  <Loader2 className="w-5 h-5 animate-spin text-[#FACC15]" />
                  <span>Checking saved audio...</span>
                </div>
              ) : downloadedEpisodes.length === 0 ? (
                <div className="p-7 rounded-xl bg-[#141416] border border-[#242426] text-center space-y-1.5">
                  <Download className="w-6 h-6 text-zinc-500 mx-auto" />
                  <p className="text-xs font-semibold text-zinc-200">No episodes downloaded yet</p>
                  <p className="text-[11px] text-zinc-500 max-w-xs mx-auto leading-relaxed">
                    Save episodes from the Archive to listen offline on flights or without Wi-Fi.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl bg-[#141416] border border-[#242426] divide-y divide-[#242426] overflow-hidden">
                  {downloadedEpisodes.map((ep) => {
                    const isCurrentlyActive = currentEpisode?.id === ep.id;
                    const matchedEpisode = playlist.find((p) => p.id === ep.id);

                    return (
                      <div
                        key={ep.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-3 hover:bg-white/[0.02] transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          <h4
                            className={`text-xs font-semibold truncate ${
                              isCurrentlyActive ? 'text-[#FACC15]' : 'text-white'
                            }`}
                          >
                            {stripShowPrefix(ep.title)}
                          </h4>
                          <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                            <span className="text-zinc-300 font-medium">{formatBytes(ep.sizeBytes)}</span>
                            <span>·</span>
                            <span>{new Date(ep.downloadedAt).toLocaleDateString()}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {matchedEpisode && (
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.94 }}
                              transition={SPRING_TAP}
                              onClick={() => {
                                triggerHaptic(8);
                                playEpisode(matchedEpisode, 0, 'archive');
                              }}
                              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                                isCurrentlyActive && isPlaying
                                  ? 'bg-[#FACC15] text-black'
                                  : 'bg-white/10 hover:bg-white/15 text-white'
                              }`}
                              title="Play Episode"
                              aria-label={`Play ${ep.title}`}
                            >
                              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                            </motion.button>
                          )}

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            transition={SPRING_TAP}
                            onClick={() => handleDeleteOne(ep.id)}
                            disabled={deletingId === ep.id}
                            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                            title="Delete downloaded audio"
                            aria-label={`Delete ${ep.title}`}
                          >
                            {deletingId === ep.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </motion.button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Downloaded audio is stored locally on this device in browser storage.
            </p>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
