import { useState, useCallback, useEffect, useRef } from 'react';
import { Episode } from '../types';
import { audioEffects } from '../utils/audioEffects';
import { triggerHaptic } from '../utils/haptics';
import { isNativeMobileApp } from '../services/rssClient';

interface UseAudioEffectsOptions {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  currentEpisodeRef: React.MutableRefObject<Episode | null>;
  playbackRateRef: React.MutableRefObject<number>;
  isPlaying: boolean;
}

export function useAudioEffects({
  audioRef,
  currentEpisodeRef,
  playbackRateRef,
  isPlaying,
}: UseAudioEffectsOptions) {
  const [voiceBoostEnabled, setVoiceBoostEnabled] = useState<boolean>(() => {
    return audioEffects.getVoiceBoost();
  });

  const [loudnessLevelingEnabled, setLoudnessLevelingEnabled] = useState<boolean>(() => {
    return audioEffects.getLoudnessLeveling();
  });

  const [trimSilenceEnabled, setTrimSilenceEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cb_trim_silence') === 'true';
    } catch {
      return false;
    }
  });

  const [isTrimmingSilence, setIsTrimmingSilence] = useState<boolean>(false);
  const silentAccumMsRef = useRef<number>(0);
  const currentlyTrimmingRef = useRef<boolean>(false);

  const anyDspEnabled = voiceBoostEnabled || loudnessLevelingEnabled || trimSilenceEnabled;

  // Ensure Web Audio proxy & graph are wired when transitioning into or out of DSP mode
  const syncAudioSourceForDsp = useCallback(
    (nextDspActive: boolean, prevDspActive: boolean) => {
      const audio = audioRef.current;
      const ep = currentEpisodeRef.current;

      if (!audio || !ep) return;
      if (nextDspActive === prevDspActive) {
        if (nextDspActive) {
          audioEffects.init(audio);
          audioEffects.resume();
        }
        return;
      }

      const currentPos = audio.currentTime || 0;
      const wasPlaying = !audio.paused;

      if (nextDspActive) {
        if (isNativeMobileApp()) {
          // Standalone mobile app has no server proxy; attach DSP if allowed, keep direct CDN URL
          audioEffects.init(audio);
          audioEffects.resume();
          return;
        }
        // Web Audio DSP / AnalyserNode requires CORS headers in web browsers -> use backend proxy
        const proxySrc = `/api/audio-proxy?url=${encodeURIComponent(ep.audioUrl)}`;
        if (audio.src.includes('/api/audio-proxy')) {
          audioEffects.init(audio);
          audioEffects.resume();
          return;
        }
        audio.crossOrigin = 'anonymous';
        audio.src = proxySrc;
        const onLoaded = () => {
          if (audioRef.current) {
            try {
              audioRef.current.currentTime = currentPos;
            } catch {}
            audioEffects.init(audioRef.current);
            audioEffects.resume();
            if (wasPlaying) {
              audioRef.current.play().catch(console.warn);
            }
          }
        };
        audio.addEventListener('loadedmetadata', onLoaded, { once: true });
      } else {
        // All DSP features turned off: restore ultra-fast direct CDN streaming
        if (!isNativeMobileApp() && audio.src.includes('/api/audio-proxy')) {
          audio.removeAttribute('crossOrigin');
          audio.src = ep.audioUrl;
          const onLoaded = () => {
            if (audioRef.current) {
              try {
                audioRef.current.currentTime = currentPos;
              } catch {}
              if (wasPlaying) {
                audioRef.current.play().catch(console.warn);
              }
            }
          };
          audio.addEventListener('loadedmetadata', onLoaded, { once: true });
        }
      }
    },
    [audioRef, currentEpisodeRef]
  );

  // Initialize DSP chain when playback starts while any DSP feature is already active
  useEffect(() => {
    if (isPlaying && anyDspEnabled && audioRef.current) {
      audioEffects.init(audioRef.current);
      audioEffects.resume();
    }
  }, [isPlaying, anyDspEnabled, audioRef]);

  // Real-time Trim Silence engine (polls AnalyserNode RMS dB every 100ms)
  useEffect(() => {
    const resetRate = () => {
      if (currentlyTrimmingRef.current) {
        currentlyTrimmingRef.current = false;
        silentAccumMsRef.current = 0;
        setIsTrimmingSilence(false);
        if (audioRef.current) {
          audioRef.current.playbackRate = playbackRateRef.current;
        }
      }
    };

    if (!trimSilenceEnabled || !isPlaying) {
      resetRate();
      return;
    }

    const POLL_MS = 100;
    const SILENCE_THRESHOLD_DB = -42;
    const SPEECH_RESUME_DB = -39;
    const MIN_SILENCE_HOLD_MS = 350;

    const timer = window.setInterval(() => {
      const audio = audioRef.current;
      if (!audio || audio.paused) {
        resetRate();
        return;
      }

      const db = audioEffects.getCurrentDbLevel();
      if (db === null) {
        // AnalyserNode not available (e.g. direct non-CORS stream); do not force speed changes
        return;
      }

      // If audio is completely silent (-100 dB) continuously for > 4s, it might be CORS zeroed; back off safely
      if (db <= -99) {
        silentAccumMsRef.current += POLL_MS;
        if (silentAccumMsRef.current > 4000) {
          resetRate();
        }
        return;
      }

      if (db < SILENCE_THRESHOLD_DB) {
        silentAccumMsRef.current += POLL_MS;
        if (silentAccumMsRef.current >= MIN_SILENCE_HOLD_MS && !currentlyTrimmingRef.current) {
          currentlyTrimmingRef.current = true;
          setIsTrimmingSilence(true);
          const boosted = Math.min(2.6, Math.max(1.75, playbackRateRef.current * 1.8));
          try {
            audio.playbackRate = boosted;
          } catch {}
        }
      } else if (db >= SPEECH_RESUME_DB) {
        silentAccumMsRef.current = 0;
        if (currentlyTrimmingRef.current) {
          currentlyTrimmingRef.current = false;
          setIsTrimmingSilence(false);
          try {
            audio.playbackRate = playbackRateRef.current;
          } catch {}
        }
      }
    }, POLL_MS);

    return () => {
      window.clearInterval(timer);
      resetRate();
    };
  }, [trimSilenceEnabled, isPlaying, audioRef, playbackRateRef]);

  const toggleVoiceBoost = useCallback(() => {
    triggerHaptic(12);
    const prevDsp = voiceBoostEnabled || loudnessLevelingEnabled || trimSilenceEnabled;
    const nextState = !voiceBoostEnabled;
    const nextDsp = nextState || loudnessLevelingEnabled || trimSilenceEnabled;
    setVoiceBoostEnabled(nextState);
    audioEffects.setVoiceBoost(nextState);
    syncAudioSourceForDsp(nextDsp, prevDsp);
    return nextState;
  }, [voiceBoostEnabled, loudnessLevelingEnabled, trimSilenceEnabled, syncAudioSourceForDsp]);

  const toggleLoudnessLeveling = useCallback(() => {
    triggerHaptic(12);
    const prevDsp = voiceBoostEnabled || loudnessLevelingEnabled || trimSilenceEnabled;
    const nextState = !loudnessLevelingEnabled;
    const nextDsp = voiceBoostEnabled || nextState || trimSilenceEnabled;
    setLoudnessLevelingEnabled(nextState);
    audioEffects.setLoudnessLeveling(nextState);
    syncAudioSourceForDsp(nextDsp, prevDsp);
    return nextState;
  }, [voiceBoostEnabled, loudnessLevelingEnabled, trimSilenceEnabled, syncAudioSourceForDsp]);

  const toggleTrimSilence = useCallback(() => {
    triggerHaptic(12);
    const prevDsp = voiceBoostEnabled || loudnessLevelingEnabled || trimSilenceEnabled;
    const nextState = !trimSilenceEnabled;
    const nextDsp = voiceBoostEnabled || loudnessLevelingEnabled || nextState;
    setTrimSilenceEnabled(nextState);
    try {
      localStorage.setItem('cb_trim_silence', String(nextState));
    } catch {}
    syncAudioSourceForDsp(nextDsp, prevDsp);
    return nextState;
  }, [voiceBoostEnabled, loudnessLevelingEnabled, trimSilenceEnabled, syncAudioSourceForDsp]);

  return {
    voiceBoostEnabled,
    toggleVoiceBoost,
    loudnessLevelingEnabled,
    toggleLoudnessLeveling,
    trimSilenceEnabled,
    toggleTrimSilence,
    isTrimmingSilence,
    anyDspEnabled,
  };
}
