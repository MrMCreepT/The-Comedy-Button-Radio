import { useState, useCallback, useEffect, useRef } from 'react';
import { Episode } from '../types';
import { audioEffects } from '../utils/audioEffects';
import { triggerHaptic } from '../utils/haptics';

interface UseAudioEffectsOptions {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  currentEpisodeRef: React.MutableRefObject<Episode | null>;
  playbackRateRef: React.MutableRefObject<number>;
  isPlaying: boolean;
  onEnableDspStream: () => void;
}

export function useAudioEffects({
  audioRef,
  currentEpisodeRef,
  playbackRateRef,
  isPlaying,
  onEnableDspStream,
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

  // Ensure Web Audio DSP is attached safely without stopping playback or CORS-tainting the element
  const syncAudioSourceForDsp = useCallback(
    (nextDspActive: boolean) => {
      const audio = audioRef.current;
      const ep = currentEpisodeRef.current;

      if (!nextDspActive) {
        // Keep the current stream playing uninterrupted through the transparent flat DSP bypass!
        // When the next episode loads while DSP is off, AudioContext will use a fresh unbound <audio> element.
        return;
      }

      // Synchronously unlock AudioContext inside the user tap/click gesture
      audioEffects.unlockContext();

      if (!audio || !ep) return;

      // If current audio source is already CORS-safe (offline blob:, same-origin, or already proxied),
      // attach DSP live with 0ms interruption!
      if (audioEffects.canProcessElement(audio)) {
        audioEffects.init(audio);
        audioEffects.resume();
        return;
      }

      // Otherwise ask AudioContext to seamlessly swap onto a fresh CORS-enabled proxied <audio> element
      // while preserving playback state, current position, and the user-gesture play() chain.
      onEnableDspStream();
    },
    [audioRef, currentEpisodeRef, onEnableDspStream]
  );

  // Attach DSP when playback starts on a CORS-safe stream while any DSP feature is already active
  useEffect(() => {
    const audio = audioRef.current;
    if (isPlaying && anyDspEnabled && audio && audioEffects.canProcessElement(audio)) {
      audioEffects.init(audio);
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
          try {
            audioRef.current.playbackRate = playbackRateRef.current;
          } catch {}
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

      // If audio is completely silent (-100 dB) continuously for > 4s, it might be paused/quiet; back off safely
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
    const nextState = !voiceBoostEnabled;
    const nextDsp = nextState || loudnessLevelingEnabled || trimSilenceEnabled;
    setVoiceBoostEnabled(nextState);
    audioEffects.setVoiceBoost(nextState);
    syncAudioSourceForDsp(nextDsp);
    return nextState;
  }, [voiceBoostEnabled, loudnessLevelingEnabled, trimSilenceEnabled, syncAudioSourceForDsp]);

  const toggleLoudnessLeveling = useCallback(() => {
    triggerHaptic(12);
    const nextState = !loudnessLevelingEnabled;
    const nextDsp = voiceBoostEnabled || nextState || trimSilenceEnabled;
    setLoudnessLevelingEnabled(nextState);
    audioEffects.setLoudnessLeveling(nextState);
    syncAudioSourceForDsp(nextDsp);
    return nextState;
  }, [voiceBoostEnabled, loudnessLevelingEnabled, trimSilenceEnabled, syncAudioSourceForDsp]);

  const toggleTrimSilence = useCallback(() => {
    triggerHaptic(12);
    const nextState = !trimSilenceEnabled;
    const nextDsp = voiceBoostEnabled || loudnessLevelingEnabled || nextState;
    setTrimSilenceEnabled(nextState);
    try {
      localStorage.setItem('cb_trim_silence', String(nextState));
    } catch {}
    syncAudioSourceForDsp(nextDsp);
    return nextState;
  }, [voiceBoostEnabled, loudnessLevelingEnabled, trimSilenceEnabled, syncAudioSourceForDsp]);

  const disableAllDsp = useCallback(() => {
    setVoiceBoostEnabled(false);
    setLoudnessLevelingEnabled(false);
    setTrimSilenceEnabled(false);
    audioEffects.setVoiceBoost(false);
    audioEffects.setLoudnessLeveling(false);
    try {
      localStorage.setItem('cb_trim_silence', 'false');
    } catch {}
  }, []);

  return {
    voiceBoostEnabled,
    toggleVoiceBoost,
    loudnessLevelingEnabled,
    toggleLoudnessLeveling,
    trimSilenceEnabled,
    toggleTrimSilence,
    disableAllDsp,
    isTrimmingSilence,
    anyDspEnabled,
  };
}
