import React, { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react';
import { Episode, ShowId, SavedMoment, AutoDownloadSettings } from '../types';
import { computeClientStreamTimeline } from '../utils/timelineScheduler';
import { getEpisodes, getStreamTimeline } from '../services/api';
import { isNativeMobileApp } from '../services/rssClient';
import { castService } from '../services/castService';
import {
  getOfflineEpisodeBlob,
  getAllOfflineEpisodeIds,
  deleteOfflineEpisode,
  downloadEpisodeForOffline,
  saveEpisodeResumePoint,
  getEpisodeResumePointSync,
  clearEpisodeResumePoint
} from '../utils/offlineStorage';
import { triggerHaptic } from '../utils/haptics';
import { recordListeningIncrement, recordEpisodeCompleted } from '../utils/listeningStats';
import { useSleepTimer } from '../hooks/useSleepTimer';
import { useMediaSession } from '../hooks/useMediaSession';
import { useAudioEffects } from '../hooks/useAudioEffects';
import { audioEffects } from '../utils/audioEffects';

const QUEUE_STORAGE_KEY = 'cb_up_next_queue_v1';
const MOMENTS_STORAGE_KEY = 'cb_saved_moments_v1';
const AUTO_DL_STORAGE_KEY = 'cb_auto_download_settings_v1';

const DEFAULT_AUTO_DOWNLOAD: AutoDownloadSettings = {
  enabled: false,
  maxEpisodes: 2,
  wifiOnly: true,
  autoDeleteFinished: true,
};

function readSavedSpeed(): number {
  try {
    const saved = localStorage.getItem('cb_playback_rate') || localStorage.getItem('cb_playback_rate_comedy-button');
    if (saved) {
      const parsed = parseFloat(saved);
      if (Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 2.5) return parsed;
    }
  } catch {}
  return 1;
}

interface AudioContextType {
  currentEpisode: Episode | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  volume: number;
  isMuted: boolean;
  playMode: 'radio' | 'archive';
  listenedIds: Set<string>;
  favoriteIds: Set<string>;
  offlineDownloadedIds: Set<string>;
  playEpisode: (episode: Episode, startOffsetSeconds?: number, mode?: 'radio' | 'archive') => void;
  preloadEpisode: (episode: Episode, startOffsetSeconds?: number) => void;
  warmEpisode: (episode: Episode, startOffsetSeconds?: number, priority?: 'auto' | 'metadata') => void;
  playNextEpisode: () => void;
  playPreviousEpisode: () => void;
  togglePlay: () => void;
  pauseAudio: () => void;
  seek: (seconds: number) => void;
  skip: (seconds: number) => void;
  setPlaybackRate: (rate: number, showId?: ShowId) => void;
  getShowPlaybackRate: (showId: ShowId) => number;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleListened: (id: string) => void;
  toggleFavorite: (id: string) => void;
  isListened: (id: string) => boolean;
  isFavorite: (id: string) => boolean;
  isOfflineSaved: (id: string) => boolean;
  refreshOfflineIds: () => Promise<void>;
  removeOfflineEpisode: (id: string) => Promise<void>;
  setPlaylist: (episodes: Episode[], showId?: ShowId) => void;
  setPlayMode: (mode: 'radio' | 'archive') => void;
  setOnEndedCallback: (cb: (() => void) | null) => void;
  sleepTimerMinutes: number | null;
  sleepTimerRemaining: number | null;
  setSleepTimer: (minutes: number | null) => void;
  voiceBoostEnabled: boolean;
  toggleVoiceBoost: () => boolean;
  loudnessLevelingEnabled: boolean;
  toggleLoudnessLeveling: () => boolean;
  trimSilenceEnabled: boolean;
  toggleTrimSilence: () => boolean;
  isTrimmingSilence: boolean;
  // Up Next Queue
  queue: Episode[];
  addToQueue: (episode: Episode) => void;
  playNextInQueue: (episode: Episode) => void;
  removeFromQueue: (episodeId: string) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  isInQueue: (episodeId: string) => boolean;
  // Saved Moments (Timestamp Bookmarks)
  savedMoments: SavedMoment[];
  saveMoment: (episode: Episode, timestampSeconds: number, note?: string) => SavedMoment;
  deleteMoment: (momentId: string) => void;
  updateMomentNote: (momentId: string, note: string) => void;
  buildMomentShareUrl: (episode: Episode, timestampSeconds: number) => string;
  // Continue Listening / Resume
  resumeRevision: number;
  dismissResumePoint: (episodeId: string) => Promise<void>;
  // Smart Auto-Download
  autoDownloadSettings: AutoDownloadSettings;
  updateAutoDownloadSettings: (patch: Partial<AutoDownloadSettings>) => void;
  isAutoDownloading: boolean;
  // Modals
  isStatsModalOpen: boolean;
  openStatsModal: () => void;
  closeStatsModal: () => void;
  isCastReceiverOpen: boolean;
  openCastReceiver: () => void;
  closeCastReceiver: () => void;
  isStorageModalOpen: boolean;
  openStorageModal: () => void;
  closeStorageModal: () => void;
  playlist: Episode[];
  startLiveRadio: (showId?: ShowId, options?: { initialGain?: number }) => Promise<void>;
  setCrossfadeGain: (gain: number) => void;
}

const AudioContext = createContext<AudioContextType | undefined>(undefined);

export const AudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentEpisode, setCurrentEpisode] = useState<Episode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setRate] = useState<number>(() => readSavedSpeed());
  const [volume, setVol] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);
  const [playMode, setPlayModeState] = useState<'radio' | 'archive'>('radio');
  const [resumeRevision, setResumeRevision] = useState(0);

  const [offlineDownloadedIds, setOfflineDownloadedIds] = useState<Set<string>>(new Set());

  const [queue, setQueue] = useState<Episode[]>(() => {
    try {
      const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [savedMoments, setSavedMoments] = useState<SavedMoment[]>(() => {
    try {
      const raw = localStorage.getItem(MOMENTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [autoDownloadSettings, setAutoDownloadSettings] = useState<AutoDownloadSettings>(() => {
    try {
      const raw = localStorage.getItem(AUTO_DL_STORAGE_KEY);
      if (raw) {
        return { ...DEFAULT_AUTO_DOWNLOAD, ...JSON.parse(raw) };
      }
    } catch {}
    return DEFAULT_AUTO_DOWNLOAD;
  });
  const [isAutoDownloading, setIsAutoDownloading] = useState(false);
  const [feedLoadedTick, setFeedLoadedTick] = useState(0);

  const [listenedIds, setListenedIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('cb_listened_episodes');
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('cb_favorite_episodes');
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentObjectUrlRef = useRef<string | null>(null);
  const onEndedCallbackRef = useRef<(() => void) | null>(null);
  const currentEpisodeRef = useRef<Episode | null>(null);
  const playModeRef = useRef<'radio' | 'archive'>('radio');
  const playlistRef = useRef<Episode[]>([]);
  const [playlist, setPlaylistState] = useState<Episode[]>([]);
  const isPlayingRef = useRef(false);
  const playbackRateRef = useRef(playbackRate);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);
  const queueRef = useRef<Episode[]>(queue);
  const autoDownloadSettingsRef = useRef<AutoDownloadSettings>(autoDownloadSettings);
  const autoDownloadRunningRef = useRef(false);
  const loadSequenceRef = useRef(0);
  const autoplayPendingRef = useRef(false);
  const errorRetriedSeqRef = useRef<number | null>(null);
  const preloadedEpisodeIdRef = useRef<string | null>(null);
  const warmPoolRef = useRef<Map<string, { audio: HTMLAudioElement; priority: 'metadata' | 'auto'; offset: number }>>(new Map());
  const attachAudioElementRef = useRef<((el: HTMLAudioElement) => () => void) | null>(null);
  const detachCurrentAudioRef = useRef<(() => void) | null>(null);
  const nextWarmTimeoutRef = useRef<number | null>(null);
  const anyDspEnabledRef = useRef(false);
  const offlineDownloadedIdsRef = useRef<Set<string>>(new Set());
  const listenedIdsRef = useRef<Set<string>>(listenedIds);
  const lastResumeSaveTimeRef = useRef<number>(0);
  const lastStatsRecordTimeRef = useRef<number>(0);
  const preDuckVolumeRef = useRef<number | null>(null);
  const fadeGainRef = useRef<number>(1);
  const prewarmedEndForIdRef = useRef<string | null>(null);
  const completedIdRef = useRef<string | null>(null);

  // Modals state
  const [isStatsModalOpen, setIsStatsModalOpen] = useState(false);
  const [isCastReceiverOpen, setIsCastReceiverOpen] = useState(false);
  const [isStorageModalOpen, setIsStorageModalOpen] = useState(false);

  const openStatsModal = useCallback(() => setIsStatsModalOpen(true), []);
  const closeStatsModal = useCallback(() => setIsStatsModalOpen(false), []);
  const openCastReceiver = useCallback(() => setIsCastReceiverOpen(true), []);
  const closeCastReceiver = useCallback(() => setIsCastReceiverOpen(false), []);
  const openStorageModal = useCallback(() => setIsStorageModalOpen(true), []);
  const closeStorageModal = useCallback(() => setIsStorageModalOpen(false), []);

  // Sync refs with state
  currentEpisodeRef.current = currentEpisode;
  playModeRef.current = playMode;
  isPlayingRef.current = isPlaying;
  playbackRateRef.current = playbackRate;
  volumeRef.current = volume;
  isMutedRef.current = isMuted;
  queueRef.current = queue;
  autoDownloadSettingsRef.current = autoDownloadSettings;
  listenedIdsRef.current = listenedIds;

  const enableDspStreamRef = useRef<() => void>(() => {});
  const disableAllDspRef = useRef<() => void>(() => {});

  const {
    voiceBoostEnabled,
    toggleVoiceBoost,
    loudnessLevelingEnabled,
    toggleLoudnessLeveling,
    trimSilenceEnabled,
    toggleTrimSilence,
    disableAllDsp,
    isTrimmingSilence,
    anyDspEnabled,
  } = useAudioEffects({
    audioRef,
    currentEpisodeRef,
    playbackRateRef,
    isPlaying,
    onEnableDspStream: () => enableDspStreamRef.current(),
  });
  anyDspEnabledRef.current = anyDspEnabled;
  disableAllDspRef.current = disableAllDsp;
  offlineDownloadedIdsRef.current = offlineDownloadedIds;

  const playPreviousEpisodeRef = useRef<() => void>(() => {});
  const playNextEpisodeRef = useRef<() => void>(() => {});
  const transitionToNextEpisodeRef = useRef<(endedEpisode?: Episode | null, isAutoAdvance?: boolean) => void>(() => {});

  const { updateMediaSession, updatePositionState } = useMediaSession({
    audioRef,
    currentEpisodeRef,
    onPlayPrevious: () => playPreviousEpisodeRef.current(),
    onPlayNext: () => playNextEpisodeRef.current(),
    onSeek: (newTime) => setCurrentTime(newTime),
    onStop: () => {
      autoplayPendingRef.current = false;
      setIsPlaying(false);
      setIsBuffering(false);
    },
  });

  const { sleepTimerMinutes, sleepTimerRemaining, setSleepTimer } = useSleepTimer({
    audioRef,
    volume,
    isMuted,
    onTimerComplete: () => setIsPlaying(false),
  });

  const refreshOfflineIds = useCallback(async () => {
    try {
      const ids = await getAllOfflineEpisodeIds();
      setOfflineDownloadedIds(new Set(ids));
    } catch {
      // ignore
    }
  }, []);

  const removeOfflineEpisode = useCallback(async (id: string) => {
    try {
      await deleteOfflineEpisode(id);
      await refreshOfflineIds();
    } catch (e) {
      console.warn('Failed to delete offline episode:', e);
    }
  }, [refreshOfflineIds]);

  useEffect(() => {
    refreshOfflineIds();
  }, [refreshOfflineIds]);


  const setPlaylist = useCallback((episodes: Episode[], _showId: ShowId = 'comedy-button') => {
    playlistRef.current = episodes;
    setPlaylistState(episodes);
    if (episodes.length > 0) {
      setFeedLoadedTick((t) => t + 1);
    }
  }, []);

  const setPlayMode = useCallback((mode: 'radio' | 'archive') => {
    setPlayModeState(mode);
    playModeRef.current = mode;
  }, []);

  const setOnEndedCallback = (cb: (() => void) | null) => {
    onEndedCallbackRef.current = cb;
  };

  // Pre-load episode dataset for offline/client deterministic calculations
  useEffect(() => {
    getEpisodes()
      .then(({ episodes }) => {
        if (playlistRef.current.length === 0) {
          playlistRef.current = episodes;
          setPlaylistState(episodes);
        }
        if (episodes.length > 0) {
          setFeedLoadedTick((t) => t + 1);
        }
      })
      .catch(console.error);
  }, []);

  // Smart Auto-Download: silently cache latest unplayed episodes when enabled
  useEffect(() => {
    if (!autoDownloadSettings.enabled) return;
    if (autoDownloadRunningRef.current) return;

    const availableEpisodes = playlistRef.current;
    if (!availableEpisodes || availableEpisodes.length === 0) return;

    // Respect Wi-Fi Only preference when browser exposes Network Information API
    if (autoDownloadSettings.wifiOnly && typeof navigator !== 'undefined') {
      const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
      if (conn) {
        if (conn.saveData) return;
        const connType = String(conn.type || '').toLowerCase();
        if (connType && connType === 'cellular') return;
      }
    }

    const candidates = availableEpisodes
      .filter((ep) => Boolean(ep.audioUrl) && !listenedIdsRef.current.has(ep.id))
      .slice(0, Math.max(1, Math.min(3, autoDownloadSettings.maxEpisodes)))
      .filter((ep) => !offlineDownloadedIdsRef.current.has(ep.id));

    if (candidates.length === 0) return;

    let cancelled = false;
    autoDownloadRunningRef.current = true;
    setIsAutoDownloading(true);

    (async () => {
      try {
        for (const ep of candidates) {
          if (cancelled) break;
          try {
            await downloadEpisodeForOffline(ep);
            if (!cancelled) {
              await refreshOfflineIds();
            }
          } catch (err) {
            console.warn('[AutoDownload] Skipped episode:', ep.title, err);
          }
        }
      } finally {
        autoDownloadRunningRef.current = false;
        if (!cancelled) setIsAutoDownloading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [autoDownloadSettings.enabled, autoDownloadSettings.maxEpisodes, autoDownloadSettings.wifiOnly, feedLoadedTick, refreshOfflineIds]);

  const parseDurationStr = (durStr?: string): number => {
    if (!durStr) return 0;
    const parts = String(durStr).split(':').map(Number);
    if (parts.length === 3) {
      return (parts[0] * 3600) + (parts[1] * 60) + (parts[2] || 0);
    }
    if (parts.length === 2) {
      return (parts[0] * 60) + (parts[1] || 0);
    }
    const parsed = parseInt(durStr, 10);
    return isNaN(parsed) ? 0 : parsed;
  };

  const buildStreamUrl = useCallback((episode: Episode, offsetSeconds: number) => {
    const useServerProxy = anyDspEnabledRef.current && !isNativeMobileApp();
    const baseUrl = useServerProxy
      ? `/api/audio-proxy?url=${encodeURIComponent(episode.audioUrl)}`
      : episode.audioUrl;
    const roundedOffset = Math.floor(Math.max(0, offsetSeconds));
    if (roundedOffset > 0 && !baseUrl.includes('#')) {
      return `${baseUrl}#t=${roundedOffset}`;
    }
    return baseUrl;
  }, []);

  const releaseAudioElement = useCallback((el: HTMLAudioElement | null | undefined) => {
    if (!el) return;
    try {
      if (audioEffects.isElementBound(el)) {
        audioEffects.detachCurrentElement();
      }
      el.pause();
      el.removeAttribute('src');
      el.load();
    } catch {}
  }, []);

  const replaceWithFreshAudioElement = useCallback(
    (options: { crossOriginAnonymous: boolean }): HTMLAudioElement | null => {
      if (!attachAudioElementRef.current) return audioRef.current;

      const oldAudio = audioRef.current;
      detachCurrentAudioRef.current?.();
      releaseAudioElement(oldAudio);

      const fresh = new Audio();
      fresh.preload = 'auto';
      fresh.setAttribute('x-webkit-airplay', 'allow');
      if (options.crossOriginAnonymous) {
        fresh.crossOrigin = 'anonymous';
      }
      if ('preservesPitch' in fresh) {
        (fresh as any).preservesPitch = true;
      }
      fresh.playbackRate = playbackRateRef.current;
      fresh.volume = isMutedRef.current ? 0 : Math.max(0, Math.min(1, volumeRef.current * fadeGainRef.current));

      audioRef.current = fresh;
      detachCurrentAudioRef.current = attachAudioElementRef.current(fresh);
      return fresh;
    },
    [releaseAudioElement]
  );

  // Seamless user-gesture-safe swap from direct CDN stream onto a same-origin proxied stream for Web Audio DSP
  const enableDspStream = useCallback(() => {
    const audio = audioRef.current;
    const ep = currentEpisodeRef.current;
    if (!audio || !ep || !ep.audioUrl) return;

    // On native mobile builds without a local Express server, keep direct playback uninterrupted
    if (isNativeMobileApp()) {
      return;
    }

    // Synchronously mark DSP active before async callbacks fire
    anyDspEnabledRef.current = true;

    const currentPos = Number.isFinite(audio.currentTime) ? Math.max(0, audio.currentTime) : 0;
    const wasPlaying = !audio.paused || isPlayingRef.current;

    const seqId = ++loadSequenceRef.current;
    autoplayPendingRef.current = wasPlaying;
    errorRetriedSeqRef.current = null;
    preloadedEpisodeIdRef.current = null;
    if (wasPlaying) {
      setIsBuffering(true);
    }

    // IMPORTANT: Do NOT set crossOrigin="anonymous" on same-origin `/api/audio-proxy` requests!
    // Setting crossOrigin="anonymous" forces credentials:"omit", which strips session cookies on
    // authenticated preview/Cloud Run hosts and causes a 302/401 error.
    // Same-origin requests without crossOrigin send cookies AND return a non-tainted `basic`
    // response that Web Audio API (`createMediaElementSource`) processes cleanly.
    audio.removeAttribute('crossOrigin');

    const proxyUrl = `/api/audio-proxy?url=${encodeURIComponent(ep.audioUrl)}`;

    let seekApplied = false;
    const applyPosAndPlay = () => {
      if (loadSequenceRef.current !== seqId || audioRef.current !== audio) return;
      if (currentPos > 0 && !seekApplied) {
        seekApplied = true;
        const dur = audio.duration;
        const maxSeek = Number.isFinite(dur) && dur > 5 ? Math.max(0, dur - 2) : currentPos;
        const target = Math.min(currentPos, maxSeek);
        if (Math.abs(audio.currentTime - target) > 2) {
          try {
            audio.currentTime = target;
          } catch {}
        }
      }
      audio.playbackRate = playbackRateRef.current;
      audio.volume = isMutedRef.current ? 0 : Math.max(0, Math.min(1, volumeRef.current * fadeGainRef.current));
      audioEffects.init(audio);
      audioEffects.resume();
      if (wasPlaying && autoplayPendingRef.current && audio.paused) {
        audio.play().catch((err) => {
          if (loadSequenceRef.current === seqId && err?.name === 'NotAllowedError') {
            autoplayPendingRef.current = false;
            setIsPlaying(false);
            setIsBuffering(false);
          }
        });
      }
    };

    audio.addEventListener('loadedmetadata', applyPosAndPlay, { once: true });
    audio.addEventListener('canplay', applyPosAndPlay, { once: true });

    try {
      audio.preload = 'auto';
      audio.src = proxyUrl;
      audio.load();
      // Attach DSP graph synchronously inside the user gesture on the same-origin proxied stream
      audioEffects.init(audio);
      audioEffects.resume();
      if (wasPlaying) {
        const p = audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (loadSequenceRef.current === seqId) {
              autoplayPendingRef.current = false;
              setIsPlaying(true);
              setIsBuffering(false);
            }
          }).catch(() => {
            // Will retry automatically on loadedmetadata / canplay
          });
        }
      }
    } catch (err) {
      console.warn('[AudioContext] DSP stream swap note:', err);
    }
  }, []);

  enableDspStreamRef.current = enableDspStream;

  const clearWarmPool = useCallback((exceptEpisodeId?: string) => {
    for (const [id, entry] of warmPoolRef.current.entries()) {
      if (exceptEpisodeId && id === exceptEpisodeId) continue;
      releaseAudioElement(entry.audio);
      warmPoolRef.current.delete(id);
    }
  }, [releaseAudioElement]);

  // Pre-warm any episode in a detached background <audio> pool (works even while another show is playing!)
  // When the user taps Play, the already-warmed <audio> element is promoted directly to audioRef with 0ms reconnect delay.
  const warmEpisode = useCallback((
    episode: Episode,
    startOffsetSeconds: number = 0,
    priority: 'auto' | 'metadata' = 'auto'
  ) => {
    if (!episode || !episode.audioUrl) return;
    if (episode.id === currentEpisodeRef.current?.id) return;
    if (episode.id === preloadedEpisodeIdRef.current) return;
    if (anyDspEnabledRef.current) return;

    const existing = warmPoolRef.current.get(episode.id);
    if (existing && !existing.audio.error && existing.audio.src) {
      if (existing.priority === 'metadata' && priority === 'auto') {
        existing.priority = 'auto';
        try {
          existing.audio.preload = 'auto';
        } catch {}
      }
      // Refresh LRU position
      warmPoolRef.current.delete(episode.id);
      warmPoolRef.current.set(episode.id, existing);
      return;
    }

    // Evict oldest warm slot if at capacity (keep max 4 slots so we never saturate browser sockets)
    const MAX_WARM_SLOTS = 4;
    while (warmPoolRef.current.size >= MAX_WARM_SLOTS) {
      const oldestKey = warmPoolRef.current.keys().next().value;
      if (!oldestKey) break;
      const oldest = warmPoolRef.current.get(oldestKey);
      releaseAudioElement(oldest?.audio);
      warmPoolRef.current.delete(oldestKey);
    }

    let safeOffset =
      typeof startOffsetSeconds === 'number' && !isNaN(startOffsetSeconds) && isFinite(startOffsetSeconds)
        ? Math.max(0, startOffsetSeconds)
        : 0;

    if (safeOffset === 0) {
      const savedResume = getEpisodeResumePointSync(episode.id);
      if (typeof savedResume === 'number' && !isNaN(savedResume) && isFinite(savedResume) && savedResume > 10) {
        safeOffset = savedResume;
      }
    }

    try {
      const el = new Audio();
      el.muted = true;
      el.preload = priority;
      el.setAttribute('x-webkit-airplay', 'allow');
      el.src = buildStreamUrl(episode, safeOffset);
      warmPoolRef.current.set(episode.id, { audio: el, priority, offset: safeOffset });
    } catch {
      // Ignore background warm failures
    }
  }, [buildStreamUrl, releaseAudioElement]);

  // Silently pre-buffer the live broadcast episode in the background while idle
  // so hitting Play starts audio immediately instead of waiting on redirects + Range seeks
  const preloadEpisode = useCallback((episode: Episode, startOffsetSeconds: number = 0) => {
    const audio = audioRef.current;
    if (!audio || !episode || !episode.audioUrl) return;
    // If another episode is active, warm in the detached pool instead of doing nothing
    if (isPlayingRef.current || currentEpisodeRef.current) {
      warmEpisode(episode, startOffsetSeconds, 'auto');
      return;
    }
    if (preloadedEpisodeIdRef.current === episode.id && audio.src) return;

    const safeOffset =
      typeof startOffsetSeconds === 'number' && !isNaN(startOffsetSeconds) && isFinite(startOffsetSeconds)
        ? Math.max(0, startOffsetSeconds)
        : 0;

    preloadedEpisodeIdRef.current = episode.id;

    // Never set crossOrigin="anonymous" on same-origin /api/audio-proxy URLs (preserves auth cookies)
    audio.removeAttribute('crossOrigin');

    const preloadUrl = buildStreamUrl(episode, safeOffset);

    const onPreloadMeta = () => {
      if (preloadedEpisodeIdRef.current !== episode.id || isPlayingRef.current || currentEpisodeRef.current) {
        return;
      }
      if (safeOffset > 0 && audioRef.current) {
        const dur = audioRef.current.duration;
        const maxSeek = !isNaN(dur) && isFinite(dur) && dur > 5 ? Math.max(0, dur - 3) : safeOffset;
        const clamped = Math.min(safeOffset, maxSeek);
        if (Math.abs(audioRef.current.currentTime - clamped) > 5) {
          try {
            audioRef.current.currentTime = clamped;
          } catch {}
        }
      }
    };

    audio.addEventListener('loadedmetadata', onPreloadMeta, { once: true });
    try {
      audio.preload = 'auto';
      audio.src = preloadUrl;
    } catch {
      preloadedEpisodeIdRef.current = null;
    }
  }, [buildStreamUrl, warmEpisode]);

  // Unified loader & player for manual play, gapless auto-transitions, next/prev track
  const loadAndPlayEpisode = useCallback((
    episode: Episode,
    startOffsetSeconds: number,
    targetMode: 'radio' | 'archive',
    isAutoAdvance: boolean = false
  ) => {
    if (!audioRef.current || !episode || !episode.audioUrl) return;

    const seqId = ++loadSequenceRef.current;
    autoplayPendingRef.current = true;
    errorRetriedSeqRef.current = null;
    prewarmedEndForIdRef.current = null;
    completedIdRef.current = null;

    if (nextWarmTimeoutRef.current !== null) {
      window.clearTimeout(nextWarmTimeoutRef.current);
      nextWarmTimeoutRef.current = null;
    }

    setPlayModeState(targetMode);
    playModeRef.current = targetMode;

    const safeOffset = (typeof startOffsetSeconds === 'number' && !isNaN(startOffsetSeconds) && isFinite(startOffsetSeconds))
      ? Math.max(0, startOffsetSeconds)
      : 0;

    // CRITICAL FOR LOCK-SCREEN PLAYBACK (iOS Safari / Android Chrome PWA):
    // Mobile OS audio policies strictly forbid starting a brand-new HTMLAudioElement while the
    // screen is locked or during background auto-advance (no fresh user gesture).
    // Therefore, during auto-advance or when document.hidden, ALWAYS reuse the existing
    // gesture-blessed audioRef.current element instead of promoting a detached warmPool element.
    const isBackgroundTransition = isAutoAdvance || (typeof document !== 'undefined' && document.hidden);
    const warmEntry = !isBackgroundTransition && !anyDspEnabledRef.current
      ? warmPoolRef.current.get(episode.id)
      : undefined;
    let isPreloadedMatch = false;

    if (warmEntry && !warmEntry.audio.error && warmEntry.audio.src && attachAudioElementRef.current) {
      warmPoolRef.current.delete(episode.id);
      // Cancel all OTHER background warms immediately so 100% of sockets go to this episode
      clearWarmPool();

      const oldAudio = audioRef.current;
      detachCurrentAudioRef.current?.();
      releaseAudioElement(oldAudio);

      const promoted = warmEntry.audio;
      promoted.muted = false;
      promoted.preload = 'auto';
      audioRef.current = promoted;
      detachCurrentAudioRef.current = attachAudioElementRef.current(promoted);
      preloadedEpisodeIdRef.current = null;
      isPreloadedMatch = true;
    } else {
      // Cancel all background warm connections so the active episode gets full bandwidth immediately
      clearWarmPool();
      isPreloadedMatch = !isBackgroundTransition && preloadedEpisodeIdRef.current === episode.id && Boolean(audioRef.current.src);
      preloadedEpisodeIdRef.current = null;
    }

    // If DSP is OFF and the current <audio> element was previously bound to Web Audio,
    // swap to a fresh unbound <audio> element only during interactive foreground transitions
    // (never swap elements while locked in background, which breaks iOS/Android background playback).
    if (!isBackgroundTransition && !isPreloadedMatch && !anyDspEnabledRef.current && audioEffects.isElementBound(audioRef.current)) {
      replaceWithFreshAudioElement({ crossOriginAnonymous: false });
    }

    const audio = audioRef.current;
    if (!audio) return;

    // Revoke previous blob url if we are switching to a fresh source
    if (!isPreloadedMatch && currentObjectUrlRef.current) {
      try {
        URL.revokeObjectURL(currentObjectUrlRef.current);
      } catch {}
      currentObjectUrlRef.current = null;
    }

    setCurrentEpisode(episode);
    currentEpisodeRef.current = episode;
    setIsPlaying(true);
    setIsBuffering(!(isPreloadedMatch && audio.readyState >= 2));

    try {
      castService.setCurrentEpisode(episode);
    } catch {}

    const estimatedDur = episode.durationSeconds || parseDurationStr(episode.duration) || 0;
    setDuration(
      isPreloadedMatch && !isNaN(audio.duration) && isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : estimatedDur
    );
    setCurrentTime(safeOffset);

    let offsetApplied = false;

    const applySeekAndSettings = () => {
      if (loadSequenceRef.current !== seqId || !audioRef.current) return;
      const el = audioRef.current;

      if ('preservesPitch' in el) {
        (el as any).preservesPitch = true;
      }
      el.playbackRate = playbackRateRef.current;
      el.volume = isMutedRef.current ? 0 : Math.max(0, Math.min(1, volumeRef.current * fadeGainRef.current));

      if (!isNaN(el.duration) && isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      }

      if (safeOffset > 0 && !offsetApplied) {
        offsetApplied = true;
        const maxSeek = (!isNaN(el.duration) && isFinite(el.duration) && el.duration > 5)
          ? Math.max(0, el.duration - 3)
          : safeOffset;
        const clampedOffset = Math.min(safeOffset, maxSeek);
        // Skip redundant seek if preloaded buffer is already within 12s of target
        if (Math.abs(el.currentTime - clampedOffset) > (isPreloadedMatch ? 12 : 2)) {
          try {
            el.currentTime = clampedOffset;
            setCurrentTime(clampedOffset);
          } catch (e) {
            console.warn('Deferred seek warning:', e);
          }
        } else {
          setCurrentTime(el.currentTime);
        }
      }
    };

    const ensurePlayOnReady = () => {
      if (loadSequenceRef.current !== seqId || !audioRef.current) return;
      const el = audioRef.current;
      applySeekAndSettings();

      if (autoplayPendingRef.current && el.paused) {
        try {
          const p = el.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (loadSequenceRef.current === seqId) {
                autoplayPendingRef.current = false;
                setIsPlaying(true);
                setIsBuffering(false);
              }
            }).catch((err) => {
              const isHidden = typeof document !== 'undefined' && document.hidden;
              if (loadSequenceRef.current === seqId && err?.name === 'NotAllowedError' && !isHidden) {
                autoplayPendingRef.current = false;
                setIsPlaying(false);
                setIsBuffering(false);
              }
              console.warn('Deferred ready play note:', err);
            });
          }
        } catch (err) {
          console.warn('Deferred ready sync note:', err);
        }
      }
    };

    if (isPreloadedMatch) {
      // Reuse the already-buffered or in-flight preloaded stream without tearing it down
      if (audio.readyState >= 1) {
        applySeekAndSettings();
      } else {
        audio.addEventListener('loadedmetadata', applySeekAndSettings, { once: true });
      }
      if (audio.readyState < 2) {
        audio.addEventListener('loadeddata', ensurePlayOnReady, { once: true });
        audio.addEventListener('canplay', ensurePlayOnReady, { once: true });
      }
    } else {
      // Same-origin /api/audio-proxy requests must NOT set crossOrigin="anonymous" so browser
      // auth cookies are included while still returning a non-tainted same-origin Web Audio stream.
      audio.removeAttribute('crossOrigin');

      const urlToPlay = buildStreamUrl(episode, safeOffset);

      audio.addEventListener('loadedmetadata', isBackgroundTransition ? ensurePlayOnReady : applySeekAndSettings, { once: true });
      audio.addEventListener('loadeddata', ensurePlayOnReady, { once: true });
      audio.addEventListener('canplay', ensurePlayOnReady, { once: true });

      try {
        // Avoid explicit pause() during EOF / locked-screen auto-advance so mobile OS
        // AVAudioSession / MediaSession never suspends the background audio session between tracks.
        if (!isBackgroundTransition && !audio.ended) {
          audio.pause();
        }
        audio.preload = 'auto';
        audio.src = urlToPlay;
        audio.load();
        if (anyDspEnabledRef.current && audioEffects.canProcessElement(audio)) {
          audioEffects.unlockContext();
          audioEffects.init(audio);
        }
      } catch (e) {
        console.warn('Error setting audio src:', e);
        setIsBuffering(false);
        return;
      }

      // If episode is saved offline in IndexedDB, swap to instant local blob
      if (offlineDownloadedIdsRef.current.has(episode.id)) {
        getOfflineEpisodeBlob(episode.id)
          .then((offlineBlob) => {
            if (loadSequenceRef.current === seqId && offlineBlob && audioRef.current) {
              const blobUrl = URL.createObjectURL(offlineBlob);
              currentObjectUrlRef.current = blobUrl;
              const currentPos = audioRef.current.currentTime || safeOffset;
              audioRef.current.src = currentPos > 0 ? `${blobUrl}#t=${Math.floor(currentPos)}` : blobUrl;
              audioRef.current.play().catch(() => {});
            }
          })
          .catch(() => {});
      }
    }

    if ('preservesPitch' in audio) {
      (audio as any).preservesPitch = true;
    }
    audio.playbackRate = playbackRateRef.current;
    audio.volume = isMutedRef.current ? 0 : Math.max(0, Math.min(1, volumeRef.current * fadeGainRef.current));

    // Keep OS Media Session continuously marked as 'playing' across track boundaries
    updateMediaSession(episode, true, queueRef.current.length);
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = 'playing';
      } catch {}
    }

    // Immediate synchronous play call preserves browser user-gesture / background transition chain
    try {
      const p = audio.play();
      if (p !== undefined && typeof p.then === 'function') {
        p.then(() => {
          if (loadSequenceRef.current === seqId) {
            autoplayPendingRef.current = false;
            setIsPlaying(true);
            setIsBuffering(false);
          }
        }).catch((err) => {
          // If aborted/interrupted during load or seek, loadeddata/canplay handler will retry once buffered.
          // If hidden/locked, keep autoplayPendingRef true so canplay/visibilitychange can still kick in.
          const isHidden = typeof document !== 'undefined' && document.hidden;
          if (loadSequenceRef.current === seqId && err?.name === 'NotAllowedError' && !isHidden) {
            autoplayPendingRef.current = false;
            setIsPlaying(false);
            setIsBuffering(false);
          }
          console.warn('Audio play start note:', err);
        });
      }
    } catch (err) {
      console.warn('audio.play() synchronous exception caught:', err);
    }

    try {
      castService.loadMediaOnCast(episode, safeOffset, true);
    } catch (err) {
      console.warn('castService.loadMediaOnCast warning:', err);
    }
  }, [buildStreamUrl, clearWarmPool, releaseAudioElement, replaceWithFreshAudioElement, updateMediaSession]);

  // Resolve the exact upcoming episode (Queue #1 -> Live Radio next slot -> Archive next episode)
  const resolveUpcomingEpisode = useCallback((currentEp?: Episode | null): {
    episode: Episode;
    offset: number;
    mode: 'radio' | 'archive';
    fromQueue: boolean;
  } | null => {
    if (queueRef.current.length > 0) {
      const queued = queueRef.current[0];
      if (queued && queued.id !== currentEp?.id) {
        return {
          episode: queued,
          offset: getEpisodeResumePointSync(queued.id) || 0,
          mode: 'archive',
          fromQueue: true,
        };
      }
    }

    const episodes = playlistRef.current;
    if (!episodes || episodes.length === 0) return null;

    if (playModeRef.current === 'radio') {
      try {
        const timeline = computeClientStreamTimeline(episodes);
        let nextEpisode = timeline.onAir.episode;
        let offset = Math.max(0, timeline.onAir.currentOffsetSeconds || 0);
        if (
          (currentEp && nextEpisode.id === currentEp.id) ||
          timeline.onAir.remainingSeconds <= 45
        ) {
          const upNextCandidate = timeline.upNext.find(
            (slot) => slot.episode && slot.episode.id !== currentEp?.id
          );
          if (upNextCandidate) {
            nextEpisode = upNextCandidate.episode;
            offset = 0;
          }
        }
        if (nextEpisode && nextEpisode.id !== currentEp?.id) {
          return { episode: nextEpisode, offset, mode: 'radio', fromQueue: false };
        }
      } catch {}
    }

    const playable = episodes.filter((e) => Boolean(e.audioUrl));
    const pool = playable.length > 0 ? playable : episodes;
    const currentIndex = pool.findIndex((e) => e.id === currentEp?.id);
    const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % pool.length : 0;
    const nextEpisode = pool[nextIndex];
    if (nextEpisode && nextEpisode.id !== currentEp?.id) {
      return { episode: nextEpisode, offset: 0, mode: 'archive', fromQueue: false };
    }
    return null;
  }, []);

  const markEpisodeCompleted = useCallback((finishedEpisode?: Episode | null) => {
    if (!finishedEpisode || completedIdRef.current === finishedEpisode.id) return;
    completedIdRef.current = finishedEpisode.id;

    clearEpisodeResumePoint(finishedEpisode.id);
    setResumeRevision((r) => r + 1);
    recordEpisodeCompleted();

    // Smart Auto-Delete offline cached file after finishing if enabled
    if (
      autoDownloadSettingsRef.current.autoDeleteFinished &&
      offlineDownloadedIdsRef.current.has(finishedEpisode.id)
    ) {
      deleteOfflineEpisode(finishedEpisode.id)
        .then(() => refreshOfflineIds())
        .catch(() => {});
    }

    setListenedIds((prev) => {
      const next = new Set(prev);
      next.add(finishedEpisode.id);
      try {
        localStorage.setItem('cb_listened_episodes', JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  }, [refreshOfflineIds]);

  const resolveUpcomingEpisodeRef = useRef(resolveUpcomingEpisode);
  const markEpisodeCompletedRef = useRef(markEpisodeCompleted);
  resolveUpcomingEpisodeRef.current = resolveUpcomingEpisode;
  markEpisodeCompletedRef.current = markEpisodeCompleted;

  // Transition to next episode (synchronous, same-element handoff for lock-screen mobile playback)
  const transitionToNextEpisode = useCallback((endedEpisode?: Episode | null, isAutoAdvance: boolean = false) => {
    const audio = audioRef.current;
    if (!audio) return;

    // 1. Honor the user's Up Next Queue first!
    if (queueRef.current.length > 0) {
      const [nextQueued, ...restQueue] = queueRef.current;
      queueRef.current = restQueue;
      setQueue(restQueue);
      try {
        localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(restQueue));
      } catch {}
      if (nextQueued) {
        const resumeAt = getEpisodeResumePointSync(nextQueued.id) || 0;
        loadAndPlayEpisode(nextQueued, resumeAt, 'archive', isAutoAdvance);
        return;
      }
    }

    const previousEp = endedEpisode !== undefined ? endedEpisode : currentEpisodeRef.current;

    const advanceWithEpisodes = (episodes: Episode[]) => {
      if (!episodes || episodes.length === 0) return;

      if (playModeRef.current === 'radio') {
        try {
          const timeline = computeClientStreamTimeline(episodes);
          let nextEpisode = timeline.onAir.episode;
          let offset = Math.max(0, timeline.onAir.currentOffsetSeconds || 0);

          // If the MP3 finished before the scheduled slot ended (e.g. shorter actual audio vs RSS duration)
          // or we are within the final 15s of the scheduled slot, advance cleanly to the upcoming show at 0s
          if (
            (previousEp && nextEpisode.id === previousEp.id) ||
            timeline.onAir.remainingSeconds <= 15
          ) {
            const upNextCandidate = timeline.upNext.find(
              (slot) => slot.episode && slot.episode.id !== previousEp?.id
            );
            if (upNextCandidate) {
              nextEpisode = upNextCandidate.episode;
              offset = 0;
            }
          }

          loadAndPlayEpisode(nextEpisode, offset, 'radio', isAutoAdvance);
        } catch (err) {
          console.error('Failed to compute next radio episode on air:', err);
        }
      } else {
        // Archive mode: Advance to next playable episode starting from 00:00
        const playable = episodes.filter((e) => Boolean(e.audioUrl));
        const pool = playable.length > 0 ? playable : episodes;
        const currentIndex = pool.findIndex((e) => e.id === previousEp?.id);
        const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % pool.length : 0;
        const nextEpisode = pool[nextIndex];

        if (nextEpisode) {
          loadAndPlayEpisode(nextEpisode, 0, 'archive', isAutoAdvance);
        }
      }
    };

    const episodes = playlistRef.current;
    if (episodes && episodes.length > 0) {
      advanceWithEpisodes(episodes);
    } else {
      getEpisodes()
        .then(({ episodes: fetched }) => {
          if (fetched && fetched.length > 0) {
            if (playlistRef.current.length === 0) {
              playlistRef.current = fetched;
              setPlaylistState(fetched);
            }
            advanceWithEpisodes(fetched);
          }
        })
        .catch((err) => console.error('Failed to load episodes for next transition:', err));
    }
  }, [loadAndPlayEpisode]);

  const playNextEpisode = useCallback(() => {
    transitionToNextEpisode(currentEpisodeRef.current);
  }, [transitionToNextEpisode]);

  const playPreviousEpisode = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    // If more than 5 seconds in, restart current episode
    if (audio.currentTime > 5) {
      try {
        audio.currentTime = 0;
      } catch {}
      setCurrentTime(0);
      return;
    }

    const current = currentEpisodeRef.current;
    const episodes = playlistRef.current;
    if (!episodes || episodes.length === 0) return;

    const currentIndex = episodes.findIndex((e) => e.id === current?.id);
    const prevIndex = currentIndex > 0 ? currentIndex - 1 : episodes.length - 1;
    const prevEpisode = episodes[prevIndex];

    if (prevEpisode) {
      loadAndPlayEpisode(prevEpisode, 0, playModeRef.current);
    }
  }, [loadAndPlayEpisode]);

  transitionToNextEpisodeRef.current = transitionToNextEpisode;
  playNextEpisodeRef.current = playNextEpisode;
  playPreviousEpisodeRef.current = playPreviousEpisode;

  // Initialize audio element & reusable listener binder (supports zero-latency promoted warm elements)
  useEffect(() => {
    const attachAudioElement = (audio: HTMLAudioElement): (() => void) => {
      audio.preload = 'auto';
      audio.setAttribute('x-webkit-airplay', 'allow');

      // Register audio element with Cast service for AirPlay and Remote Playback
      castService.registerAudioElement(audio);

      // Modern Pitch Correction & Preservation (preserves natural voice pitch at 0.5x - 2.5x speed)
      if ('preservesPitch' in audio) {
        (audio as any).preservesPitch = true;
      } else if ('mozPreservesPitch' in audio) {
        (audio as any).mozPreservesPitch = true;
      } else if ('webkitPreservesPitch' in audio) {
        (audio as any).webkitPreservesPitch = true;
      }

      const handleTimeUpdate = () => {
        if (audioRef.current !== audio) return;
        setCurrentTime(audio.currentTime);
        if (!isNaN(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
        }

        // IndexedDB Scrubbing Resume Cache: Save progress timestamp every 5 seconds
        const now = Date.now();
        if (
          playModeRef.current === 'archive' &&
          currentEpisodeRef.current &&
          audio.currentTime > 5 &&
          now - lastResumeSaveTimeRef.current > 5000
        ) {
          lastResumeSaveTimeRef.current = now;
          saveEpisodeResumePoint(currentEpisodeRef.current.id, audio.currentTime, audio.duration || 0);
          setResumeRevision((r) => r + 1);
        }

        // Track listening stats every 5 seconds of active audio playback
        if (currentEpisodeRef.current && now - lastStatsRecordTimeRef.current > 5000) {
          lastStatsRecordTimeRef.current = now;
          recordListeningIncrement(5, currentEpisodeRef.current);
        }

        // Update lock-screen playback position state
        updatePositionState(audio.currentTime, audio.duration, audio.playbackRate);

        // Gapless Episode-to-Episode Pre-Buffering:
        // At <= 45s remaining, fully pre-buffer ('auto') the exact upcoming episode in RAM so when
        // the current episode finishes its final word, the next episode starts at 0ms with zero pause
        // and zero voice overlap.
        const activeEp = currentEpisodeRef.current;
        if (
          activeEp &&
          !audio.paused &&
          isFinite(audio.duration) &&
          audio.duration > 15
        ) {
          const remaining = audio.duration - audio.currentTime;
          if (remaining <= 45 && remaining > 1 && prewarmedEndForIdRef.current !== activeEp.id) {
            prewarmedEndForIdRef.current = activeEp.id;
            const upcoming = resolveUpcomingEpisodeRef.current(activeEp);
            if (upcoming?.episode) {
              warmEpisode(upcoming.episode, upcoming.offset, 'auto');
            }
          }
        }
      };

      const handleLoadedMetadata = () => {
        if (audioRef.current !== audio) return;
        if (!isNaN(audio.duration)) {
          setDuration(audio.duration);
        }
      };

      const handlePlay = () => {
        if (audioRef.current !== audio) return;
        setIsPlaying(true);
        if (anyDspEnabledRef.current && audioEffects.canProcessElement(audio)) {
          audioEffects.init(audio);
          audioEffects.resume();
        }
        if (audio.readyState < 2) {
          setIsBuffering(true);
        }
        if (currentEpisodeRef.current) {
          updateMediaSession(currentEpisodeRef.current, true);
        }
      };

      const handlePlaying = () => {
        if (audioRef.current !== audio) return;
        autoplayPendingRef.current = false;
        setIsPlaying(true);
        setIsBuffering(false);
        if (anyDspEnabledRef.current && audioEffects.canProcessElement(audio)) {
          audioEffects.resume();
        }
        const activeEp = currentEpisodeRef.current;
        if (activeEp) {
          updateMediaSession(activeEp, true, queueRef.current.length);

          // Gently pre-warm the exact next episode (Up Next Queue, Live Radio next slot, or Archive next)
          if (nextWarmTimeoutRef.current !== null) {
            window.clearTimeout(nextWarmTimeoutRef.current);
          }
          nextWarmTimeoutRef.current = window.setTimeout(() => {
            if (currentEpisodeRef.current?.id !== activeEp.id) return;
            const upcoming = resolveUpcomingEpisodeRef.current(activeEp);
            if (upcoming?.episode && upcoming.episode.id !== activeEp.id) {
              warmEpisode(upcoming.episode, upcoming.offset, 'metadata');
            }
          }, 2500);
        }
      };

      const handleWaiting = () => {
        if (audioRef.current !== audio) return;
        if (isPlayingRef.current || autoplayPendingRef.current) {
          setIsBuffering(true);
        }
      };

      const handleCanPlay = () => {
        if (audioRef.current !== audio) return;
        setIsBuffering(false);
      };

      const handlePause = () => {
        if (audioRef.current !== audio) return;
        // Ignore pause events fired at EOF or while resetting src for next episode transition
        if (!audio.ended && !autoplayPendingRef.current && audio.paused) {
          setIsPlaying(false);
          setIsBuffering(false);
          if (currentEpisodeRef.current) {
            updateMediaSession(currentEpisodeRef.current, false, queueRef.current.length);
            if (playModeRef.current === 'archive' && audio.currentTime > 5) {
              saveEpisodeResumePoint(currentEpisodeRef.current.id, audio.currentTime, audio.duration || 0);
              setResumeRevision((r) => r + 1);
            }
          }
        }
      };

      const handleEnded = () => {
        if (audioRef.current !== audio) return;
        const finishedEpisode = currentEpisodeRef.current;
        if (finishedEpisode) {
          markEpisodeCompletedRef.current(finishedEpisode);
        }

        // Pass isAutoAdvance=true so background/lock-screen transitions keep the blessed audio element
        transitionToNextEpisodeRef.current(finishedEpisode, true);

        if (onEndedCallbackRef.current) {
          try {
            onEndedCallbackRef.current();
          } catch (e) {
            console.error('Error in onEndedCallback:', e);
          }
        }
      };

      const handleDuck = () => {
        if (audioRef.current !== audio) return;
        if (preDuckVolumeRef.current === null) {
          preDuckVolumeRef.current = audio.volume;
          audio.volume = Math.max(0.05, audio.volume * 0.25);
        }
      };

      const handleUnduck = () => {
        if (audioRef.current !== audio) return;
        if (preDuckVolumeRef.current !== null) {
          audio.volume = preDuckVolumeRef.current;
          preDuckVolumeRef.current = null;
        }
      };

      const handleError = () => {
        if (audioRef.current !== audio) return;
        const episode = currentEpisodeRef.current;
        const seqId = loadSequenceRef.current;
        if (!episode || !episode.audioUrl) return;

        const mediaErr = audio.error;
        console.warn('HTMLAudioElement error event:', mediaErr ? `${mediaErr.code} - ${mediaErr.message}` : 'unknown error');

        if (errorRetriedSeqRef.current !== seqId) {
          errorRetriedSeqRef.current = seqId;
          const isNative = isNativeMobileApp();
          const usingProxy = audio.src.includes('/api/audio-proxy');
          const fallbackToDirect = isNative || usingProxy;
          const fallbackUrl = fallbackToDirect
            ? episode.audioUrl
            : `/api/audio-proxy?url=${encodeURIComponent(episode.audioUrl)}`;
          const resumePos = Number.isFinite(audio.currentTime) && audio.currentTime > 0 ? audio.currentTime : 0;
          console.log(`[AudioContext] Attempting playback recovery for "${episode.title}" via ${fallbackToDirect ? 'direct CDN' : 'proxy'}...`);

          // If proxy failed (e.g. static hosting or transient proxy error), disable DSP and swap to
          // a fresh UNBOUND <audio> element so Web Audio CORS tainting never silences direct playback.
          let targetEl: HTMLAudioElement | null = audio;
          if (fallbackToDirect) {
            if (usingProxy) {
              disableAllDspRef.current();
            }
            if (audioEffects.isElementBound(audio)) {
              targetEl = replaceWithFreshAudioElement({ crossOriginAnonymous: false });
            } else {
              audio.removeAttribute('crossOrigin');
            }
          }

          if (!targetEl) return;

          autoplayPendingRef.current = true;
          targetEl.src = fallbackUrl;

          const activeEl = targetEl;
          const onMetadata = () => {
            if (loadSequenceRef.current !== seqId || audioRef.current !== activeEl) return;
            if (resumePos > 0) {
              try {
                activeEl.currentTime = resumePos;
              } catch {}
            }
            activeEl.play().catch((playErr) => {
              console.warn('[AudioContext] Recovery playback error:', playErr);
              setIsPlaying(false);
            });
          };
          activeEl.addEventListener('loadedmetadata', onMetadata, { once: true });
          activeEl.play().catch(() => {});
        } else {
          autoplayPendingRef.current = false;
          setIsPlaying(false);
          setIsBuffering(false);
        }
      };

      audio.addEventListener('timeupdate', handleTimeUpdate);
      audio.addEventListener('loadedmetadata', handleLoadedMetadata);
      audio.addEventListener('play', handlePlay);
      audio.addEventListener('playing', handlePlaying);
      audio.addEventListener('waiting', handleWaiting);
      audio.addEventListener('canplay', handleCanPlay);
      audio.addEventListener('pause', handlePause);
      audio.addEventListener('ended', handleEnded);
      audio.addEventListener('error', handleError);
      audio.addEventListener('duck' as any, handleDuck);
      audio.addEventListener('unduck' as any, handleUnduck);

      return () => {
        audio.removeEventListener('timeupdate', handleTimeUpdate);
        audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
        audio.removeEventListener('play', handlePlay);
        audio.removeEventListener('playing', handlePlaying);
        audio.removeEventListener('waiting', handleWaiting);
        audio.removeEventListener('canplay', handleCanPlay);
        audio.removeEventListener('pause', handlePause);
        audio.removeEventListener('ended', handleEnded);
        audio.removeEventListener('error', handleError);
        audio.removeEventListener('duck' as any, handleDuck);
        audio.removeEventListener('unduck' as any, handleUnduck);
      };
    };

    attachAudioElementRef.current = attachAudioElement;

    const initialAudio = new Audio();
    audioRef.current = initialAudio;
    detachCurrentAudioRef.current = attachAudioElement(initialAudio);

    // Visibility change / Pagehide: save resume point when leaving & resume pending playback on wake
    const handleVisibilityOrPageHide = () => {
      if (
        document.visibilityState === 'visible' &&
        autoplayPendingRef.current &&
        audioRef.current &&
        audioRef.current.paused &&
        currentEpisodeRef.current
      ) {
        audioRef.current.play().then(() => {
          autoplayPendingRef.current = false;
          setIsPlaying(true);
          setIsBuffering(false);
        }).catch(() => {});
        return;
      }

      if (
        playModeRef.current === 'archive' &&
        currentEpisodeRef.current &&
        audioRef.current &&
        audioRef.current.currentTime > 5
      ) {
        saveEpisodeResumePoint(
          currentEpisodeRef.current.id,
          audioRef.current.currentTime,
          audioRef.current.duration || 0
        );
      }
    };

    window.addEventListener('pagehide', handleVisibilityOrPageHide);
    document.addEventListener('visibilitychange', handleVisibilityOrPageHide);

    return () => {
      if (nextWarmTimeoutRef.current !== null) {
        window.clearTimeout(nextWarmTimeoutRef.current);
      }
      window.removeEventListener('pagehide', handleVisibilityOrPageHide);
      document.removeEventListener('visibilitychange', handleVisibilityOrPageHide);
      detachCurrentAudioRef.current?.();
      audioRef.current?.pause();
      clearWarmPool();
    };
  }, [clearWarmPool, warmEpisode]);

  const playEpisode = async (episode: Episode, startOffsetSeconds?: number, mode?: 'radio' | 'archive') => {
    if (!audioRef.current || !episode || !episode.audioUrl) {
      console.warn('Cannot play episode: invalid episode or missing audio URL', episode);
      return;
    }

    // Ensure any previous intro crossfade gain is restored to full volume on manual playback
    fadeGainRef.current = 1;
    audioRef.current.volume = isMutedRef.current ? 0 : volumeRef.current;

    const targetMode = mode || 'archive';
    setPlayModeState(targetMode);
    playModeRef.current = targetMode;

    try {
      castService.setCurrentEpisode(episode);
    } catch {}

    // Check if this episode is already current
    if (currentEpisodeRef.current?.id === episode.id) {
      if (typeof startOffsetSeconds === 'number' && !isNaN(startOffsetSeconds) && isFinite(startOffsetSeconds)) {
        const safeOffset = Math.max(0, startOffsetSeconds);
        try {
          audioRef.current.currentTime = safeOffset;
        } catch {}
        setCurrentTime(safeOffset);
        castService.syncSeek(safeOffset);
        if (!isPlaying) {
          autoplayPendingRef.current = true;
          try {
            const p = audioRef.current.play();
            if (p) p.catch((err) => console.warn('Resume play promise note:', err));
          } catch (e) {
            console.warn('Resume play sync note:', e);
          }
        }
      } else {
        if (isPlaying) {
          autoplayPendingRef.current = false;
          try {
            audioRef.current.pause();
            castService.syncPlayPause(false);
          } catch {}
        } else {
          autoplayPendingRef.current = true;
          try {
            const p = audioRef.current.play();
            if (p) p.catch((err) => console.warn('Toggle play promise note:', err));
            castService.syncPlayPause(true);
          } catch {}
        }
      }
      return;
    }

    let targetOffset = (typeof startOffsetSeconds === 'number' && !isNaN(startOffsetSeconds) && isFinite(startOffsetSeconds))
      ? Math.max(0, startOffsetSeconds)
      : 0;

    // Check for saved resume point synchronously from localStorage
    if (targetOffset === 0 && targetMode === 'archive') {
      const savedResume = getEpisodeResumePointSync(episode.id);
      if (typeof savedResume === 'number' && !isNaN(savedResume) && isFinite(savedResume) && savedResume > 10) {
        targetOffset = savedResume;
      }
    }

    loadAndPlayEpisode(episode, targetOffset, targetMode);
  };

  const setCrossfadeGain = useCallback((gain: number) => {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(gain) ? gain : 1));
    fadeGainRef.current = clamped;
    if (audioRef.current) {
      audioRef.current.volume = isMutedRef.current ? 0 : Math.max(0, Math.min(1, volumeRef.current * clamped));
    }
  }, []);

  const startLiveRadio = useCallback(async (_showId: ShowId = 'comedy-button', options?: { initialGain?: number }) => {
    try {
      const nextGain =
        typeof options?.initialGain === 'number' && Number.isFinite(options.initialGain)
          ? Math.max(0, Math.min(1, options.initialGain))
          : 1;
      fadeGainRef.current = nextGain;
      if (audioRef.current) {
        audioRef.current.volume = isMutedRef.current ? 0 : Math.max(0, Math.min(1, volumeRef.current * nextGain));
      }

      setPlayModeState('radio');
      playModeRef.current = 'radio';

      // Fast synchronous path: compute live on-air slot from already-loaded episodes
      // so audio.play() runs inside the user click gesture and hits the preloaded buffer immediately
      const cachedEpisodes = playlistRef.current;
      if (cachedEpisodes && cachedEpisodes.length > 0) {
        const localTimeline = computeClientStreamTimeline(cachedEpisodes);
        if (localTimeline?.onAir?.episode) {
          const offset = Math.max(0, localTimeline.onAir.currentOffsetSeconds || 0);
          loadAndPlayEpisode(localTimeline.onAir.episode, offset, 'radio');
          return;
        }
      }

      const timeline = await getStreamTimeline();
      if (timeline?.onAir?.episode) {
        const offset = Math.max(0, timeline.onAir.currentOffsetSeconds || 0);
        loadAndPlayEpisode(timeline.onAir.episode, offset, 'radio');
      }
    } catch (err) {
      console.error('[TCB] Failed to start live radio:', err);
    }
  }, [loadAndPlayEpisode]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    triggerHaptic(10);

    // If no episode is loaded yet, pick first available episode or on-air episode
    if (!currentEpisodeRef.current) {
      if (playlistRef.current && playlistRef.current.length > 0) {
        playEpisode(playlistRef.current[0], 0, 'archive');
      }
      return;
    }

    if (isPlaying) {
      autoplayPendingRef.current = false;
      try {
        audioRef.current.pause();
        castService.syncPlayPause(false);
      } catch (e) {
        console.warn('audio.pause error:', e);
      }
    } else {
      autoplayPendingRef.current = true;
      try {
        const p = audioRef.current.play();
        if (p !== undefined && typeof p.catch === 'function') {
          p.catch((err) => {
            if (err?.name === 'NotAllowedError') {
              autoplayPendingRef.current = false;
              setIsPlaying(false);
            }
            console.warn('audio.play toggle error:', err);
          });
        }
        castService.syncPlayPause(true);
      } catch (e) {
        console.warn('audio.play toggle sync error:', e);
      }
    }
  };

  const seek = (seconds: number) => {
    if (!audioRef.current) return;
    if (isNaN(seconds) || !isFinite(seconds)) return;
    const dur = !isNaN(duration) && isFinite(duration) && duration > 0 ? duration : (audioRef.current.duration || 0);
    const safeDur = !isNaN(dur) && isFinite(dur) ? dur : 0;
    const clamped = Math.max(0, safeDur > 0 ? Math.min(seconds, safeDur) : seconds);
    try {
      audioRef.current.currentTime = clamped;
    } catch (e) {
      console.warn('Seek error:', e);
    }
    setCurrentTime(clamped);
    castService.syncSeek(clamped);
  };

  const skip = (seconds: number) => {
    if (!audioRef.current) return;
    if (isNaN(seconds) || !isFinite(seconds)) return;
    triggerHaptic(8);
    const audioDur = audioRef.current.duration;
    const dur = !isNaN(audioDur) && isFinite(audioDur) && audioDur > 0 ? audioDur : (duration || 0);
    const safeDur = !isNaN(dur) && isFinite(dur) ? dur : 0;
    const curr = !isNaN(audioRef.current.currentTime) && isFinite(audioRef.current.currentTime)
      ? audioRef.current.currentTime
      : currentTime;
    const newTime = Math.max(0, safeDur > 0 ? Math.min(curr + seconds, safeDur) : Math.max(0, curr + seconds));
    try {
      audioRef.current.currentTime = newTime;
    } catch (e) {
      console.warn('Skip error:', e);
    }
    setCurrentTime(newTime);
    castService.syncSeek(newTime);
  };

  // Global Keyboard Shortcuts (Space = Play/Pause, J/Left = -15s, L/Right = +30s, M = Mute)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input, textarea or contenteditable element
      const activeEl = document.activeElement;
      const isInput =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          (activeEl as HTMLElement).isContentEditable);
      if (isInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'j' || e.key === 'J' || e.key === 'ArrowLeft') {
        if (!e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          skip(-15);
        }
      } else if (e.key === 'l' || e.key === 'L' || e.key === 'ArrowRight') {
        if (!e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          skip(30);
        }
      } else if (e.key === 'm' || e.key === 'M') {
        if (!e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          toggleMute();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlaying, currentEpisode, duration, isMuted, volume]);

  const pauseAudio = useCallback(() => {
    if (!audioRef.current) return;
    autoplayPendingRef.current = false;
    try {
      audioRef.current.pause();
      castService.syncPlayPause(false);
    } catch {}
    setIsPlaying(false);
    setIsBuffering(false);
  }, []);

  const setPlaybackRate = useCallback((rate: number, _explicitShowId?: ShowId) => {
    const safeRate = Math.max(0.5, Math.min(2.5, Number(rate) || 1));
    setRate(safeRate);
    playbackRateRef.current = safeRate;
    try {
      localStorage.setItem('cb_playback_rate', String(safeRate));
    } catch {}
    if (audioRef.current) {
      if ('preservesPitch' in audioRef.current) {
        (audioRef.current as any).preservesPitch = true;
      }
      audioRef.current.playbackRate = safeRate;
    }
  }, []);

  const getShowPlaybackRate = useCallback((_showId: ShowId) => {
    return playbackRateRef.current || 1;
  }, []);

  // Up Next Queue Actions
  const persistQueue = useCallback((nextQueue: Episode[]) => {
    queueRef.current = nextQueue;
    setQueue(nextQueue);
    try {
      localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(nextQueue));
    } catch {}
    if (currentEpisodeRef.current) {
      updateMediaSession(currentEpisodeRef.current, isPlayingRef.current, nextQueue.length);
    }
  }, [updateMediaSession]);

  const addToQueue = useCallback((episode: Episode) => {
    if (!episode) return;
    triggerHaptic(10);
    const filtered = queueRef.current.filter((e) => e.id !== episode.id);
    const next = [...filtered, episode];
    persistQueue(next);
    if (next.length === 1) {
      warmEpisode(episode, 0, 'metadata');
    }
  }, [persistQueue, warmEpisode]);

  const playNextInQueue = useCallback((episode: Episode) => {
    if (!episode) return;
    triggerHaptic(12);
    const filtered = queueRef.current.filter((e) => e.id !== episode.id);
    const next = [episode, ...filtered];
    persistQueue(next);
    warmEpisode(episode, 0, 'metadata');
  }, [persistQueue, warmEpisode]);

  const removeFromQueue = useCallback((episodeId: string) => {
    triggerHaptic(8);
    const next = queueRef.current.filter((e) => e.id !== episodeId);
    persistQueue(next);
  }, [persistQueue]);

  const moveQueueItem = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= queueRef.current.length || toIndex >= queueRef.current.length) {
      return;
    }
    triggerHaptic(8);
    const next = [...queueRef.current];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    persistQueue(next);
  }, [persistQueue]);

  const clearQueue = useCallback(() => {
    triggerHaptic(12);
    persistQueue([]);
  }, [persistQueue]);

  const isInQueue = useCallback((episodeId: string) => {
    return queue.some((e) => e.id === episodeId);
  }, [queue]);

  // Saved Moments (Timestamp Bookmarks)
  const persistMoments = useCallback((nextMoments: SavedMoment[]) => {
    setSavedMoments(nextMoments);
    try {
      localStorage.setItem(MOMENTS_STORAGE_KEY, JSON.stringify(nextMoments));
    } catch {}
  }, []);

  const saveMoment = useCallback((episode: Episode, timestampSeconds: number, note: string = ''): SavedMoment => {
    triggerHaptic(14);
    const moment: SavedMoment = {
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      episodeId: episode.id,
      showId: 'comedy-button',
      episodeTitle: episode.title,
      episodeNumber: episode.episodeNumber,
      imageUrl: episode.imageUrl,
      timestampSeconds: Math.max(0, Math.floor(timestampSeconds)),
      note: note.trim(),
      createdAt: Date.now(),
    };
    persistMoments([moment, ...savedMoments]);
    return moment;
  }, [savedMoments, persistMoments]);

  const deleteMoment = useCallback((momentId: string) => {
    triggerHaptic(8);
    persistMoments(savedMoments.filter((m) => m.id !== momentId));
  }, [savedMoments, persistMoments]);

  const updateMomentNote = useCallback((momentId: string, note: string) => {
    persistMoments(
      savedMoments.map((m) => (m.id === momentId ? { ...m, note: note.trim() } : m))
    );
  }, [savedMoments, persistMoments]);

  const buildMomentShareUrl = useCallback((episode: Episode, timestampSeconds: number): string => {
    if (typeof window === 'undefined') return '';
    const url = new URL(window.location.href);
    url.searchParams.set('ep', episode.id);
    url.searchParams.set('t', String(Math.max(0, Math.floor(timestampSeconds))));
    return url.toString();
  }, []);

  const dismissResumePoint = useCallback(async (episodeId: string) => {
    await clearEpisodeResumePoint(episodeId);
    setResumeRevision((r) => r + 1);
  }, []);

  const updateAutoDownloadSettings = useCallback((patch: Partial<AutoDownloadSettings>) => {
    setAutoDownloadSettings((prev) => {
      const next = { ...prev, ...patch };
      autoDownloadSettingsRef.current = next;
      try {
        localStorage.setItem(AUTO_DL_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const setVolume = (newVol: number) => {
    setVol(newVol);
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : Math.max(0, Math.min(1, newVol * fadeGainRef.current));
    }
    castService.syncVolume(newVol);
  };

  const toggleMute = () => {
    if (!audioRef.current) return;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    audioRef.current.volume = nextMuted ? 0 : Math.max(0, Math.min(1, volume * fadeGainRef.current));
  };

  const toggleListened = (id: string) => {
    setListenedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      try {
        localStorage.setItem('cb_listened_episodes', JSON.stringify(Array.from(next)));
      } catch (e) {
        console.error(e);
      }
      return next;
    });
  };

  const toggleFavorite = (id: string) => {
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      try {
        localStorage.setItem('cb_favorite_episodes', JSON.stringify(Array.from(next)));
      } catch (e) {
        console.error(e);
      }
      return next;
    });
  };

  const isListened = (id: string) => listenedIds.has(id);
  const isFavorite = (id: string) => favoriteIds.has(id);
  const isOfflineSaved = (id: string) => offlineDownloadedIds.has(id);

  return (
    <AudioContext.Provider
      value={{
        currentEpisode,
        isPlaying,
        isBuffering,
        currentTime,
        duration,
        playbackRate,
        volume,
        isMuted,
        playMode,
        listenedIds,
        favoriteIds,
        offlineDownloadedIds,
        playEpisode,
        preloadEpisode,
        warmEpisode,
        playNextEpisode,
        playPreviousEpisode,
        togglePlay,
        pauseAudio,
        seek,
        skip,
        setPlaybackRate,
        getShowPlaybackRate,
        setVolume,
        toggleMute,
        toggleListened,
        toggleFavorite,
        isListened,
        isFavorite,
        isOfflineSaved,
        refreshOfflineIds,
        removeOfflineEpisode,
        setPlaylist,
        setPlayMode,
        setOnEndedCallback,
        sleepTimerMinutes,
        sleepTimerRemaining,
        setSleepTimer,
        voiceBoostEnabled,
        toggleVoiceBoost,
        loudnessLevelingEnabled,
        toggleLoudnessLeveling,
        trimSilenceEnabled,
        toggleTrimSilence,
        isTrimmingSilence,
        queue,
        addToQueue,
        playNextInQueue,
        removeFromQueue,
        moveQueueItem,
        clearQueue,
        isInQueue,
        savedMoments,
        saveMoment,
        deleteMoment,
        updateMomentNote,
        buildMomentShareUrl,
        resumeRevision,
        dismissResumePoint,
        autoDownloadSettings,
        updateAutoDownloadSettings,
        isAutoDownloading,
        isStatsModalOpen,
        openStatsModal,
        closeStatsModal,
        isCastReceiverOpen,
        openCastReceiver,
        closeCastReceiver,
        isStorageModalOpen,
        openStorageModal,
        closeStorageModal,
        playlist,
        startLiveRadio,
        setCrossfadeGain,
      }}
    >
      {children}
    </AudioContext.Provider>
  );
};

export const useAudio = () => {
  const context = useContext(AudioContext);
  if (!context) throw new Error('useAudio must be used within AudioProvider');
  return context;
};
