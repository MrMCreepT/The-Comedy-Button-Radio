import React, { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react';
import { Episode, ShowId } from '../types';
import { computeClientStreamTimeline } from '../utils/timelineScheduler';
import { getEpisodes, getStreamTimeline } from '../services/api';
import { isNativeMobileApp } from '../services/rssClient';
import { getArtworkUrl } from '../utils/assets';
import { castService } from '../services/castService';
import {
  getOfflineEpisodeBlob,
  getAllOfflineEpisodeIds,
  deleteOfflineEpisode,
  saveEpisodeResumePoint,
  getEpisodeResumePoint,
  getEpisodeResumePointSync,
  clearEpisodeResumePoint
} from '../utils/offlineStorage';
import { triggerHaptic } from '../utils/haptics';
import { recordListeningIncrement, recordEpisodeCompleted } from '../utils/listeningStats';
import { useSleepTimer } from '../hooks/useSleepTimer';
import { useMediaSession } from '../hooks/useMediaSession';
import { useAudioEffects } from '../hooks/useAudioEffects';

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
  playNextEpisode: () => void;
  playPreviousEpisode: () => void;
  togglePlay: () => void;
  seek: (seconds: number) => void;
  skip: (seconds: number) => void;
  setPlaybackRate: (rate: number) => void;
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
  startLiveRadio: (showId?: ShowId) => Promise<void>;
}

const AudioContext = createContext<AudioContextType | undefined>(undefined);

export const AudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentEpisode, setCurrentEpisode] = useState<Episode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setRate] = useState(() => {
    try {
      const saved = localStorage.getItem('cb_playback_rate');
      return saved ? parseFloat(saved) : 1;
    } catch {
      return 1;
    }
  });
  const [volume, setVol] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);
  const [playMode, setPlayModeState] = useState<'radio' | 'archive'>('radio');

  const [offlineDownloadedIds, setOfflineDownloadedIds] = useState<Set<string>>(new Set());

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
  const playlistsByShowRef = useRef<Record<ShowId, Episode[]>>({
    'comedy-button': [],
    'x-button': [],
  });
  const [playlist, setPlaylistState] = useState<Episode[]>([]);
  const isPlayingRef = useRef(false);
  const playbackRateRef = useRef(playbackRate);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);
  const loadSequenceRef = useRef(0);
  const autoplayPendingRef = useRef(false);
  const errorRetriedSeqRef = useRef<number | null>(null);
  const preloadedEpisodeIdRef = useRef<string | null>(null);
  const voiceBoostEnabledRef = useRef(false);
  const offlineDownloadedIdsRef = useRef<Set<string>>(new Set());
  const lastResumeSaveTimeRef = useRef<number>(0);
  const lastStatsRecordTimeRef = useRef<number>(0);
  const preDuckVolumeRef = useRef<number | null>(null);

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

  const { voiceBoostEnabled, toggleVoiceBoost } = useAudioEffects({
    audioRef,
    currentEpisodeRef,
  });
  voiceBoostEnabledRef.current = voiceBoostEnabled;
  offlineDownloadedIdsRef.current = offlineDownloadedIds;

  const playPreviousEpisodeRef = useRef<() => void>(() => {});
  const playNextEpisodeRef = useRef<() => void>(() => {});
  const transitionToNextEpisodeRef = useRef<(endedEpisode?: Episode | null) => void>(() => {});

  const { updateMediaSession, updatePositionState } = useMediaSession({
    audioRef,
    currentEpisodeRef,
    onPlayPrevious: () => playPreviousEpisodeRef.current(),
    onPlayNext: () => playNextEpisodeRef.current(),
    onSeek: (newTime) => setCurrentTime(newTime),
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


  const setPlaylist = useCallback((episodes: Episode[], showId: ShowId = 'comedy-button') => {
    playlistsByShowRef.current[showId] = episodes;
    playlistRef.current = episodes;
    setPlaylistState(episodes);
  }, []);

  const setPlayMode = useCallback((mode: 'radio' | 'archive') => {
    setPlayModeState(mode);
    playModeRef.current = mode;
  }, []);

  const setOnEndedCallback = (cb: (() => void) | null) => {
    onEndedCallbackRef.current = cb;
  };

  // Pre-load episode datasets for offline/client deterministic calculations
  useEffect(() => {
    getEpisodes(undefined, undefined, undefined, undefined, undefined, 'comedy-button')
      .then(({ episodes }) => {
        if (playlistsByShowRef.current['comedy-button'].length === 0) {
          playlistsByShowRef.current['comedy-button'] = episodes;
        }
        if (playlistRef.current.length === 0) {
          playlistRef.current = episodes;
          setPlaylistState(episodes);
        }
      })
      .catch(console.error);

    getEpisodes(undefined, undefined, undefined, undefined, undefined, 'x-button')
      .then(({ episodes }) => {
        if (playlistsByShowRef.current['x-button'].length === 0) {
          playlistsByShowRef.current['x-button'] = episodes;
        }
      })
      .catch(console.error);
  }, []);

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
    const useServerProxy = voiceBoostEnabledRef.current && !isNativeMobileApp();
    const baseUrl = useServerProxy
      ? `/api/audio-proxy?url=${encodeURIComponent(episode.audioUrl)}`
      : episode.audioUrl;
    const roundedOffset = Math.floor(Math.max(0, offsetSeconds));
    if (roundedOffset > 0 && !baseUrl.includes('#')) {
      return `${baseUrl}#t=${roundedOffset}`;
    }
    return baseUrl;
  }, []);

  // Silently pre-buffer the live broadcast episode in the background while idle
  // so hitting Play starts audio immediately instead of waiting on redirects + Range seeks
  const preloadEpisode = useCallback((episode: Episode, startOffsetSeconds: number = 0) => {
    const audio = audioRef.current;
    if (!audio || !episode || !episode.audioUrl) return;
    // Never interrupt active playback or a user-selected episode
    if (isPlayingRef.current || currentEpisodeRef.current) return;
    if (preloadedEpisodeIdRef.current === episode.id && audio.src) return;

    const safeOffset =
      typeof startOffsetSeconds === 'number' && !isNaN(startOffsetSeconds) && isFinite(startOffsetSeconds)
        ? Math.max(0, startOffsetSeconds)
        : 0;

    preloadedEpisodeIdRef.current = episode.id;

    if (voiceBoostEnabledRef.current) {
      audio.crossOrigin = 'anonymous';
    } else {
      audio.removeAttribute('crossOrigin');
    }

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
      audio.load();
    } catch {
      preloadedEpisodeIdRef.current = null;
    }
  }, [buildStreamUrl]);

  // Unified loader & player for manual play, auto-transitions, next/prev track
  const loadAndPlayEpisode = useCallback((
    episode: Episode,
    startOffsetSeconds: number,
    targetMode: 'radio' | 'archive'
  ) => {
    const audio = audioRef.current;
    if (!audio || !episode || !episode.audioUrl) return;

    const seqId = ++loadSequenceRef.current;
    autoplayPendingRef.current = true;
    errorRetriedSeqRef.current = null;

    setPlayModeState(targetMode);
    playModeRef.current = targetMode;

    const safeOffset = (typeof startOffsetSeconds === 'number' && !isNaN(startOffsetSeconds) && isFinite(startOffsetSeconds))
      ? Math.max(0, startOffsetSeconds)
      : 0;

    const isPreloadedMatch = preloadedEpisodeIdRef.current === episode.id && Boolean(audio.src);
    preloadedEpisodeIdRef.current = null;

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
    setIsBuffering(!(isPreloadedMatch && audio.readyState >= 3));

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
      el.volume = isMutedRef.current ? 0 : volumeRef.current;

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

    const ensurePlayOnCanPlay = () => {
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
              if (loadSequenceRef.current === seqId && err?.name === 'NotAllowedError') {
                autoplayPendingRef.current = false;
                setIsPlaying(false);
                setIsBuffering(false);
              }
              console.warn('Deferred canplay play note:', err);
            });
          }
        } catch (err) {
          console.warn('Deferred canplay sync note:', err);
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
      if (audio.readyState < 3) {
        audio.addEventListener('canplay', ensurePlayOnCanPlay, { once: true });
      }
    } else {
      if (voiceBoostEnabledRef.current) {
        audio.crossOrigin = 'anonymous';
      } else {
        audio.removeAttribute('crossOrigin');
      }

      const urlToPlay = buildStreamUrl(episode, safeOffset);

      audio.addEventListener('loadedmetadata', applySeekAndSettings, { once: true });
      audio.addEventListener('canplay', ensurePlayOnCanPlay, { once: true });

      try {
        audio.src = urlToPlay;
        audio.load();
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
              audioRef.current.load();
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
    audio.volume = isMutedRef.current ? 0 : volumeRef.current;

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
          // If aborted/interrupted during load or seek, canplay handler will retry once buffered
          if (loadSequenceRef.current === seqId && err?.name === 'NotAllowedError') {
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

    updateMediaSession(episode, true);
    try {
      castService.loadMediaOnCast(episode, safeOffset, true);
    } catch (err) {
      console.warn('castService.loadMediaOnCast warning:', err);
    }
  }, [buildStreamUrl, updateMediaSession]);

  const getEpisodeShowId = (ep?: Episode | null): ShowId => {
    if (ep?.showId === 'x-button' || ep?.id?.startsWith('xb-')) {
      return 'x-button';
    }
    return 'comedy-button';
  };

  // Transition to next episode (synchronous and robust for screen-off mobile background playback)
  const transitionToNextEpisode = useCallback((endedEpisode?: Episode | null) => {
    const audio = audioRef.current;
    if (!audio) return;

    const previousEp = endedEpisode !== undefined ? endedEpisode : currentEpisodeRef.current;
    const targetShow: ShowId = getEpisodeShowId(previousEp);

    const advanceWithEpisodes = (episodes: Episode[]) => {
      if (!episodes || episodes.length === 0) return;

      if (playModeRef.current === 'radio') {
        try {
          const timeline = computeClientStreamTimeline(episodes, targetShow);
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

          loadAndPlayEpisode(nextEpisode, offset, 'radio');
        } catch (err) {
          console.error('Failed to compute next radio episode on air:', err);
        }
      } else {
        // Archive mode: Advance to next playable episode in the same show starting from 00:00
        const playable = episodes.filter((e) => Boolean(e.audioUrl));
        const pool = playable.length > 0 ? playable : episodes;
        const currentIndex = pool.findIndex((e) => e.id === previousEp?.id);
        const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % pool.length : 0;
        const nextEpisode = pool[nextIndex];

        if (nextEpisode) {
          loadAndPlayEpisode(nextEpisode, 0, 'archive');
        }
      }
    };

    const showEpisodes = playlistsByShowRef.current[targetShow];
    const episodes = showEpisodes && showEpisodes.length > 0 ? showEpisodes : playlistRef.current;
    if (episodes && episodes.length > 0) {
      advanceWithEpisodes(episodes);
    } else {
      getEpisodes(undefined, undefined, undefined, undefined, undefined, targetShow)
        .then(({ episodes: fetched }) => {
          if (fetched && fetched.length > 0) {
            playlistsByShowRef.current[targetShow] = fetched;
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
    const targetShow = getEpisodeShowId(current);
    const showEpisodes = playlistsByShowRef.current[targetShow];
    const episodes = showEpisodes && showEpisodes.length > 0 ? showEpisodes : playlistRef.current;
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

  // Initialize audio element once
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.setAttribute('x-webkit-airplay', 'allow');
    audioRef.current = audio;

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
      }

      // Track listening stats every 5 seconds of active audio playback
      if (currentEpisodeRef.current && now - lastStatsRecordTimeRef.current > 5000) {
        lastStatsRecordTimeRef.current = now;
        recordListeningIncrement(5, currentEpisodeRef.current);
      }

      // Update lock-screen playback position state
      updatePositionState(audio.currentTime, audio.duration, audio.playbackRate);
    };

    const handleLoadedMetadata = () => {
      if (!isNaN(audio.duration)) {
        setDuration(audio.duration);
      }
    };

    const handlePlay = () => {
      setIsPlaying(true);
      if (audio.readyState < 3) {
        setIsBuffering(true);
      }
      if (currentEpisodeRef.current) {
        updateMediaSession(currentEpisodeRef.current, true);
      }
    };

    const handlePlaying = () => {
      autoplayPendingRef.current = false;
      setIsPlaying(true);
      setIsBuffering(false);
      if (currentEpisodeRef.current) {
        updateMediaSession(currentEpisodeRef.current, true);
      }
    };

    const handleWaiting = () => {
      if (isPlayingRef.current || autoplayPendingRef.current) {
        setIsBuffering(true);
      }
    };

    const handleCanPlay = () => {
      setIsBuffering(false);
    };

    const handlePause = () => {
      // Ignore pause events fired at EOF or while resetting src/load() for next episode transition
      if (!audio.ended && !autoplayPendingRef.current && audio.paused) {
        setIsPlaying(false);
        setIsBuffering(false);
        if (currentEpisodeRef.current) {
          updateMediaSession(currentEpisodeRef.current, false);
          if (playModeRef.current === 'archive' && audio.currentTime > 5) {
            saveEpisodeResumePoint(currentEpisodeRef.current.id, audio.currentTime, audio.duration || 0);
          }
        }
      }
    };

    const handleEnded = () => {
      const finishedEpisode = currentEpisodeRef.current;
      if (finishedEpisode) {
        // Clear saved resume point once completed
        clearEpisodeResumePoint(finishedEpisode.id);
        recordEpisodeCompleted();

        // Mark as listened
        setListenedIds((prev) => {
          const next = new Set(prev);
          next.add(finishedEpisode.id);
          try {
            localStorage.setItem('cb_listened_episodes', JSON.stringify(Array.from(next)));
          } catch {}
          return next;
        });
      }

      // Synchronously load and start next episode immediately inside native 'ended' listener
      // so mobile browsers (iOS WebKit & Android Chrome) allow continuous background playback
      transitionToNextEpisodeRef.current(finishedEpisode);

      if (onEndedCallbackRef.current) {
        try {
          onEndedCallbackRef.current();
        } catch (e) {
          console.error('Error in onEndedCallback:', e);
        }
      }
    };

    // Audio Ducking and System Interruption Listeners (Phone calls, GPS navigation, Siri/Assistant prompts)
    const handleDuck = () => {
      if (preDuckVolumeRef.current === null && audioRef.current) {
        preDuckVolumeRef.current = audioRef.current.volume;
        audioRef.current.volume = Math.max(0.05, audioRef.current.volume * 0.25);
      }
    };

    const handleUnduck = () => {
      if (preDuckVolumeRef.current !== null && audioRef.current) {
        audioRef.current.volume = preDuckVolumeRef.current;
        preDuckVolumeRef.current = null;
      }
    };

    // Visibility change / Pagehide: save resume point when user leaves or closes tab
    const handleVisibilityOrPageHide = () => {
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

    const handleError = () => {
      const audio = audioRef.current;
      const episode = currentEpisodeRef.current;
      const seqId = loadSequenceRef.current;
      if (!audio || !episode || !episode.audioUrl) return;

      const mediaErr = audio.error;
      console.warn('HTMLAudioElement error event:', mediaErr ? `${mediaErr.code} - ${mediaErr.message}` : 'unknown error');

      // Recover once per load sequence by falling back between proxy and direct CDN URL
      if (errorRetriedSeqRef.current !== seqId) {
        errorRetriedSeqRef.current = seqId;
        const isNative = isNativeMobileApp();
        const usingProxy = audio.src.includes('/api/audio-proxy');
        const fallbackUrl = isNative
          ? episode.audioUrl
          : usingProxy
            ? episode.audioUrl
            : `/api/audio-proxy?url=${encodeURIComponent(episode.audioUrl)}`;
        const resumePos = audio.currentTime || 0;
        console.log(`[AudioContext] Attempting playback recovery for "${episode.title}" via ${isNative || usingProxy ? 'direct CDN' : 'proxy'}...`);

        if (isNative || usingProxy) {
          audio.removeAttribute('crossOrigin');
        }
        autoplayPendingRef.current = true;
        audio.src = fallbackUrl;

        const onMetadata = () => {
          if (loadSequenceRef.current !== seqId || !audioRef.current) return;
          if (resumePos > 0) {
            try {
              audioRef.current.currentTime = resumePos;
            } catch {}
          }
          audioRef.current.play().catch((playErr) => {
            console.warn('[AudioContext] Recovery playback error:', playErr);
            setIsPlaying(false);
          });
        };
        audio.addEventListener('loadedmetadata', onMetadata, { once: true });
        audio.load();
      } else {
        autoplayPendingRef.current = false;
        setIsPlaying(false);
        setIsBuffering(false);
      }
    };

    window.addEventListener('pagehide', handleVisibilityOrPageHide);
    document.addEventListener('visibilitychange', handleVisibilityOrPageHide);

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('playing', handlePlaying);
    audio.addEventListener('waiting', handleWaiting);
    audio.addEventListener('canplay', handleCanPlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    // Audio focus ducking listeners
    audio.addEventListener('duck' as any, handleDuck);
    audio.addEventListener('unduck' as any, handleUnduck);

    return () => {
      window.removeEventListener('pagehide', handleVisibilityOrPageHide);
      document.removeEventListener('visibilitychange', handleVisibilityOrPageHide);
      audio.removeEventListener('duck' as any, handleDuck);
      audio.removeEventListener('unduck' as any, handleUnduck);
      audio.pause();
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('playing', handlePlaying);
      audio.removeEventListener('waiting', handleWaiting);
      audio.removeEventListener('canplay', handleCanPlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
    };
  }, []);

  const playEpisode = async (episode: Episode, startOffsetSeconds?: number, mode?: 'radio' | 'archive') => {
    if (!audioRef.current || !episode || !episode.audioUrl) {
      console.warn('Cannot play episode: invalid episode or missing audio URL', episode);
      return;
    }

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

  const startLiveRadio = useCallback(async (showId: ShowId = 'comedy-button') => {
    try {
      setPlayModeState('radio');
      playModeRef.current = 'radio';

      // Fast synchronous path: compute live on-air slot from already-loaded show episodes
      // so audio.play() runs inside the user click gesture and hits the preloaded buffer immediately
      const cachedShowEpisodes = playlistsByShowRef.current[showId];
      if (cachedShowEpisodes && cachedShowEpisodes.length > 0) {
        const localTimeline = computeClientStreamTimeline(cachedShowEpisodes, showId);
        if (localTimeline?.onAir?.episode) {
          const offset = Math.max(0, localTimeline.onAir.currentOffsetSeconds || 0);
          loadAndPlayEpisode(localTimeline.onAir.episode, offset, 'radio');
          return;
        }
      }

      const timeline = await getStreamTimeline(showId);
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

  const setPlaybackRate = (rate: number) => {
    setRate(rate);
    try {
      localStorage.setItem('cb_playback_rate', String(rate));
    } catch {}
    if (audioRef.current) {
      if ('preservesPitch' in audioRef.current) {
        (audioRef.current as any).preservesPitch = true;
      }
      audioRef.current.playbackRate = rate;
    }
  };

  const setVolume = (newVol: number) => {
    setVol(newVol);
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : newVol;
    }
    castService.syncVolume(newVol);
  };

  const toggleMute = () => {
    if (!audioRef.current) return;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    audioRef.current.volume = nextMuted ? 0 : volume;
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
        playNextEpisode,
        playPreviousEpisode,
        togglePlay,
        seek,
        skip,
        setPlaybackRate,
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
