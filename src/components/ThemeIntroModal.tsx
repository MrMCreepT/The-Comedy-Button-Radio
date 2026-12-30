import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Volume2,
  VolumeX,
  RotateCcw,
  Upload,
  Check,
  SlidersHorizontal,
  ArrowRight,
  Radio,
} from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { isNativeMobileApp } from '../services/rssClient';
import {
  AnimatedPlayPauseIcon,
  LiveEqualizer,
  EASE_SNAPPY,
  SPRING_TAP,
} from './MotionPrimitives';

export interface ThemeIntroModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEnterBroadcast?: () => void;
  onStartBroadcastFadeIn?: () => void;
  onBroadcastFadeProgress?: (gain: number) => void;
}

interface HostCredit {
  id: string;
  index: string;
  billing: string;
  firstName: string;
  lastName: string;
  role: string;
  quote: string;
  startTime: number;
  endTime: number;
  highlightYellow?: boolean;
}

const HOST_CREDITS: HostCredit[] = [
  {
    id: 'anthony',
    index: '01',
    billing: 'Host',
    firstName: 'Anthony',
    lastName: 'Gallegos',
    role: 'Master of Ceremonies',
    quote: '“I’m Anthony Gallegos.”',
    startTime: 1.75,
    endTime: 2.85,
    highlightYellow: true,
  },
  {
    id: 'brian',
    index: '02',
    billing: 'With',
    firstName: 'Brian',
    lastName: 'Altano',
    role: 'Co-Host & Jersey Royalty',
    quote: '“BRAP! BRAP!”',
    startTime: 2.85,
    endTime: 4.3,
  },
  {
    id: 'scott',
    index: '03',
    billing: 'And',
    firstName: 'Scott',
    lastName: 'Bromley',
    role: 'Host of the Web',
    quote: '“What’s going on, internet?”',
    startTime: 4.3,
    endTime: 6.15,
    highlightYellow: true,
  },
  {
    id: 'ryan',
    index: '04',
    billing: 'Featuring',
    firstName: 'Ryan',
    lastName: 'Scott',
    role: 'Audio Maestro & Archive Keeper',
    quote: '“Money in the bank.”',
    startTime: 6.15,
    endTime: 7.55,
  },
  {
    id: 'max',
    index: '05',
    billing: 'And',
    firstName: 'Max',
    lastName: 'Scoville',
    role: 'Resident Chaos Agent',
    quote: '“Like and subscribe!”',
    startTime: 7.55,
    endTime: 9.85,
    highlightYellow: true,
  },
];

const INTERTITLES = [
  {
    index: '01',
    kicker: 'Est. October 2011',
    headline: '562 Episodes on Rotation',
    sub: 'Twelve years of uncut stories, live shows, and late-night tangents playing around the clock.',
  },
  {
    index: '02',
    kicker: 'Master Archive',
    headline: 'Six Voices, Zero Filter',
    sub: 'Every era of the show—from the original studio days to the grand finale.',
  },
  {
    index: '03',
    kicker: '24/7 Live Stereo',
    headline: 'Always On Air',
    sub: 'Drop straight into the live broadcast or dive into any classic episode.',
  },
];

const FULL_ROSTER = [
  { name: 'Anthony Gallegos', era: '2011 – 2014' },
  { name: 'Brian Altano', era: '2011 – Present' },
  { name: 'Scott Bromley', era: '2011 – Present' },
  { name: 'Ryan Scott', era: '2011 – Present' },
  { name: 'Max Scoville', era: '2011 – Present' },
  { name: 'Kristin Van De Yar', era: '2017 – 2022' },
];

const CHAPTER_CUES = [
  { label: 'Intro', time: 0 },
  { label: 'Cast', time: 1.75 },
  { label: 'Archive', time: 9.85 },
  { label: 'Drop', time: 16.5 },
  { label: 'Roster', time: 24.5 },
];

function formatCompactTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const ThemeIntroModal: React.FC<ThemeIntroModalProps> = ({
  isOpen,
  onClose,
  onEnterBroadcast,
  onStartBroadcastFadeIn,
  onBroadcastFadeProgress,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(34);
  const [isMuted, setIsMuted] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [audioVersion, setAudioVersion] = useState<number>(() => Date.now());
  const [isPrefsOpen, setIsPrefsOpen] = useState(false);
  const [bassEnergy, setBassEnergy] = useState(0);

  const [customAudioName, setCustomAudioName] = useState<string | null>(() => {
    try {
      return localStorage.getItem('cb_custom_audio_name');
    } catch {
      return null;
    }
  });
  const [isUploading, setIsUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const prefsRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Web Audio real-time spectrum nodes
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  const [dontShowAgain, setDontShowAgain] = useState(() => {
    try {
      return localStorage.getItem('cb_skip_theme_intro') === 'true';
    } catch {
      return false;
    }
  });

  const [autoStartRadio, setAutoStartRadio] = useState(() => {
    try {
      const stored = localStorage.getItem('cb_autostart_radio_after_intro');
      return stored !== null ? stored === 'true' : true;
    } catch {
      return true;
    }
  });

  const getThemeAudioUrl = () => {
    try {
      const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
      const cleanBase = base.endsWith('/') ? base : `${base}/`;
      return `${cleanBase}audio/theme-tune.mp3`;
    } catch {
      return './audio/theme-tune.mp3';
    }
  };

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const crossfadeStartedRef = useRef<boolean>(false);
  const onStartBroadcastFadeInRef = useRef(onStartBroadcastFadeIn);
  const onBroadcastFadeProgressRef = useRef(onBroadcastFadeProgress);
  const onEnterBroadcastRef = useRef(onEnterBroadcast);

  onStartBroadcastFadeInRef.current = onStartBroadcastFadeIn;
  onBroadcastFadeProgressRef.current = onBroadcastFadeProgress;
  onEnterBroadcastRef.current = onEnterBroadcast;

  const ensureAudioAnalyser = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!audioCtxRef.current) {
        const ctx = new AudioCtx();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.78;
        const source = ctx.createMediaElementSource(audio);
        source.connect(analyser);
        analyser.connect(ctx.destination);

        audioCtxRef.current = ctx;
        analyserRef.current = analyser;
        sourceNodeRef.current = source;
        freqDataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      }

      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
    } catch {
      // Safe fallback: native audio playback continues unaffected
    }
  }, []);

  // Close preferences popover on outside click
  useEffect(() => {
    if (!isPrefsOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (prefsRef.current && !prefsRef.current.contains(e.target as Node)) {
        setIsPrefsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [isPrefsOpen]);

  useEffect(() => {
    if (isOpen) {
      triggerHaptic(12);
      crossfadeStartedRef.current = false;
      setIsPrefsOpen(false);
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        audio.volume = 1;
        audio
          .play()
          .then(() => {
            ensureAudioAnalyser();
            setIsPlaying(true);
            setAutoplayBlocked(false);
          })
          .catch(() => {
            setIsPlaying(false);
            setAutoplayBlocked(true);
          });
      }
    } else {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current.volume = 1;
      }
      if (crossfadeStartedRef.current) {
        onBroadcastFadeProgressRef.current?.(1);
        crossfadeStartedRef.current = false;
      }
      setIsPlaying(false);
      setCurrentTime(0);
      setBassEnergy(0);
      setAutoplayBlocked(false);
      setIsPrefsOpen(false);
    }
  }, [isOpen, ensureAudioAnalyser]);

  const handleDismiss = useCallback(() => {
    triggerHaptic(10);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.volume = 1;
    }
    if (crossfadeStartedRef.current) {
      onBroadcastFadeProgressRef.current?.(1);
      crossfadeStartedRef.current = false;
    }
    setIsPlaying(false);
    onClose();
  }, [onClose]);

  const handleEnterApp = useCallback(
    (forceRadio = true) => {
      triggerHaptic(14);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.volume = 1;
      }
      const alreadyFadingIn = crossfadeStartedRef.current;
      crossfadeStartedRef.current = false;
      setIsPlaying(false);
      onClose();

      if (alreadyFadingIn) {
        onBroadcastFadeProgressRef.current?.(1);
      } else if ((forceRadio || autoStartRadio) && onEnterBroadcastRef.current) {
        onBroadcastFadeProgressRef.current?.(1);
        onEnterBroadcastRef.current();
      }
    },
    [autoStartRadio, onClose]
  );

  // Playback loop + live spectrum canvas renderer
  useEffect(() => {
    if (!isOpen) return;

    const FADE_WINDOW_SECONDS = 3.0;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const drawSpectrum = (t: number, playing: boolean, invertToBlack: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.clearRect(0, 0, targetW, targetH);

      const barCount = Math.min(56, Math.max(28, Math.floor(rect.width / 10)));
      const gap = 3 * dpr;
      const barW = Math.max(2 * dpr, (targetW - gap * (barCount - 1)) / barCount);

      let analyserBins: Uint8Array | null = null;
      if (playing && !prefersReducedMotion && analyserRef.current && freqDataRef.current) {
        analyserRef.current.getByteFrequencyData(freqDataRef.current);
        // Check if real signal is present
        let sum = 0;
        for (let i = 0; i < 12; i++) sum += freqDataRef.current[i];
        if (sum > 8) {
          analyserBins = freqDataRef.current;
          // Normalize bass energy (0..1) for subtle drop reactivity
          const lowAvg = (freqDataRef.current[1] + freqDataRef.current[2] + freqDataRef.current[3]) / (3 * 255);
          setBassEnergy(lowAvg);
        }
      } else if (!playing) {
        setBassEnergy(0);
      }

      const center = (barCount - 1) / 2;

      for (let i = 0; i < barCount; i++) {
        // Mirror around center for architectural broadcast symmetry
        const distFromCenter = Math.abs(i - center) / Math.max(1, center);
        const envelope = Math.pow(1 - distFromCenter * 0.72, 1.3);

        let level = 0.08;
        if (playing && !prefersReducedMotion) {
          if (analyserBins) {
            const binIdx = Math.min(
              analyserBins.length - 1,
              Math.floor(distFromCenter * (analyserBins.length * 0.55)) + 1
            );
            const raw = analyserBins[binIdx] / 255;
            level = Math.max(0.08, raw * envelope);
          } else {
            // Smooth procedural fallback when Web Audio isn't active
            const wave =
              Math.sin(t * 7.2 + i * 0.45) * 0.35 +
              Math.cos(t * 11.4 - i * 0.28) * 0.25 +
              0.42;
            const dropBoost = t >= 16.5 && t < 24.5 ? 1.25 : 0.85;
            level = Math.max(0.08, Math.min(1, wave * envelope * dropBoost));
          }
        }

        const barH = Math.max(3 * dpr, level * targetH * 0.92);
        const x = i * (barW + gap);
        const y = targetH - barH;

        if (invertToBlack) {
          ctx.fillStyle = `rgba(11, 11, 12, ${0.22 + level * 0.65})`;
        } else {
          ctx.fillStyle =
            level > 0.55
              ? `rgba(250, 204, 21, ${0.45 + level * 0.55})`
              : `rgba(255, 255, 255, ${0.14 + level * 0.35})`;
        }

        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, barW / 2);
        ctx.fill();
      }
    };

    const tick = () => {
      const audio = audioRef.current;
      let t = currentTime;

      if (audio && isPlaying) {
        t = audio.currentTime;
        const totalDur =
          audio.duration && Number.isFinite(audio.duration) && audio.duration > 4
            ? audio.duration
            : duration || 34.0;
        const fadeStart = Math.max(0, totalDur - FADE_WINDOW_SECONDS);
        const endTime = Math.max(fadeStart + 0.15, totalDur - 0.12);

        setCurrentTime(t);

        if (t >= fadeStart) {
          const progress = Math.max(0, Math.min(1, (t - fadeStart) / FADE_WINDOW_SECONDS));
          const introVol = Math.cos(progress * Math.PI * 0.5);
          const liveGain = Math.sin(progress * Math.PI * 0.5);

          audio.volume = Math.max(0, Math.min(1, introVol));

          if (autoStartRadio) {
            if (!crossfadeStartedRef.current) {
              crossfadeStartedRef.current = true;
              onStartBroadcastFadeInRef.current?.();
            }
            onBroadcastFadeProgressRef.current?.(liveGain);
          }
        } else if (audio.volume !== 1) {
          audio.volume = 1;
        }

        if (t >= endTime) {
          handleEnterApp(autoStartRadio);
          return;
        }
      }

      const inYellowDrop = isPlaying && t >= 16.5 && t < 24.5;
      drawSpectrum(t, isPlaying, inYellowDrop);

      if (isPlaying) {
        animFrameRef.current = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [isOpen, isPlaying, autoStartRadio, duration, handleEnterApp]);

  const togglePlayState = useCallback(() => {
    triggerHaptic(12);
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      ensureAudioAnalyser();
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setAutoplayBlocked(false);
        })
        .catch(console.warn);
    }
  }, [isPlaying, ensureAudioAnalyser]);

  const toggleMuteState = useCallback(() => {
    triggerHaptic(8);
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = !isMuted;
    setIsMuted(!isMuted);
  }, [isMuted]);

  const handleRestart = useCallback(() => {
    triggerHaptic(10);
    const audio = audioRef.current;
    if (!audio) return;
    crossfadeStartedRef.current = false;
    audio.volume = 1;
    audio.currentTime = 0;
    setCurrentTime(0);
    ensureAudioAnalyser();
    audio
      .play()
      .then(() => {
        setIsPlaying(true);
        setAutoplayBlocked(false);
      })
      .catch(console.warn);
  }, [ensureAudioAnalyser]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === 'Escape') {
        if (isPrefsOpen) {
          setIsPrefsOpen(false);
        } else {
          handleDismiss();
        }
      } else if (e.code === 'Space') {
        e.preventDefault();
        togglePlayState();
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMuteState();
      } else if (e.key === 'r' || e.key === 'R') {
        handleRestart();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isPrefsOpen, handleDismiss, togglePlayState, toggleMuteState, handleRestart]);

  const handleSeek = (time: number) => {
    triggerHaptic(8);
    const audio = audioRef.current;
    if (!audio) return;
    const totalDur =
      audio.duration && Number.isFinite(audio.duration) ? audio.duration : duration || 34.0;
    const clamped = Math.max(0, Math.min(totalDur - 0.15, time));
    if (clamped < totalDur - 3.0) {
      crossfadeStartedRef.current = false;
      audio.volume = 1;
    }
    audio.currentTime = clamped;
    setCurrentTime(clamped);
    if (!isPlaying) {
      ensureAudioAnalyser();
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setAutoplayBlocked(false);
        })
        .catch(console.warn);
    }
  };

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    handleSeek(ratio * (duration || 34.0));
  };

  const handleToggleDontShow = () => {
    triggerHaptic(8);
    const nextVal = !dontShowAgain;
    setDontShowAgain(nextVal);
    try {
      localStorage.setItem('cb_skip_theme_intro', String(nextVal));
    } catch {}
  };

  const handleToggleAutoStartRadio = () => {
    triggerHaptic(8);
    const nextVal = !autoStartRadio;
    setAutoStartRadio(nextVal);
    try {
      localStorage.setItem('cb_autostart_radio_after_intro', String(nextVal));
    } catch {}
  };

  const handleLoadCustomAudioFile = async (file: File) => {
    if (!file) return;
    triggerHaptic(14);
    setIsUploading(true);
    try {
      const objectUrl = URL.createObjectURL(file);
      if (audioRef.current) {
        audioRef.current.src = objectUrl;
        audioRef.current.currentTime = 0;
        ensureAudioAnalyser();
        audioRef.current
          .play()
          .then(() => {
            setIsPlaying(true);
            setAutoplayBlocked(false);
          })
          .catch(console.warn);
      }
      setCustomAudioName(file.name);
      try {
        localStorage.setItem('cb_custom_audio_name', file.name);
      } catch {}

      if (isNativeMobileApp()) {
        setUploadSuccess(true);
        setTimeout(() => setUploadSuccess(false), 2500);
        return;
      }

      const res = await fetch('/api/theme-audio', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'audio/mpeg',
        },
        body: file,
      });

      if (res.ok) {
        setUploadSuccess(true);
        setAudioVersion(Date.now());
        setTimeout(() => setUploadSuccess(false), 2500);
      }
    } catch (err) {
      console.error('Failed to load custom theme audio:', err);
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleLoadCustomAudioFile(file);
    }
  };

  if (!isOpen) return null;

  const activeHost = HOST_CREDITS.find(
    (h) => currentTime >= h.startTime && currentTime < h.endTime
  );

  // Synced phases for theme-tune.mp3:
  const isStandby = !isPlaying && currentTime < 0.05;
  const isWelcomePhase = !isStandby && currentTime < 1.75;
  const isHostPhase = !isStandby && currentTime >= 1.75 && currentTime < 9.85;
  const isIntertitlePhase = !isStandby && currentTime >= 9.85 && currentTime < 16.5;
  const isTitleDropPhase = !isStandby && currentTime >= 16.5 && currentTime < 24.5;
  const isBillingPhase = !isStandby && currentTime >= 24.5 && currentTime < 31.75;
  const isFinalePhase = !isStandby && currentTime >= 31.75;

  const activeIntertitleIdx = Math.min(
    INTERTITLES.length - 1,
    Math.max(0, Math.floor((currentTime - 9.85) / ((16.5 - 9.85) / INTERTITLES.length)))
  );
  const currentIntertitle = INTERTITLES[activeIntertitleIdx];

  const totalIntroDuration = duration || 34.0;
  const progressRatio = Math.min(1, Math.max(0, currentTime / totalIntroDuration));

  // Smooth dissolve over final 1.2s into the live radio screen
  const visualFadeStart = Math.max(0, totalIntroDuration - 1.2);
  const modalOpacity =
    isPlaying && currentTime >= visualFadeStart
      ? Math.max(0, 1 - (currentTime - visualFadeStart) / 1.15)
      : 1;

  // Determine current chapter for highlight
  let activeChapterIdx = 0;
  for (let i = CHAPTER_CUES.length - 1; i >= 0; i--) {
    if (currentTime >= CHAPTER_CUES[i].time) {
      activeChapterIdx = i;
      break;
    }
  }

  const dropScale = isTitleDropPhase ? 1 + bassEnergy * 0.045 : 1;

  return (
    <AnimatePresence>
      <motion.div
        data-no-swipe="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: modalOpacity }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22, ease: EASE_SNAPPY }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (
            file &&
            (file.type.startsWith('audio/') ||
              file.name.match(/\.(mp3|wav|m4a|ogg|flac|aac)$/i))
          ) {
            handleLoadCustomAudioFile(file);
          }
        }}
        className={`fixed inset-0 z-[90] flex flex-col justify-between select-none overflow-hidden transition-colors duration-200 ${
          isTitleDropPhase
            ? 'bg-[#FACC15] text-black'
            : 'bg-black text-white'
        }`}
      >
        {/* Hidden Theme Audio Element */}
        <audio
          ref={audioRef}
          src={`${getThemeAudioUrl()}?v=${audioVersion}`}
          preload="auto"
          onEnded={() => handleEnterApp(autoStartRadio)}
          onLoadedMetadata={(e) => {
            const dur = (e.target as HTMLAudioElement).duration;
            if (dur && !isNaN(dur) && isFinite(dur)) {
              setDuration(Math.min(dur, 34.0));
            }
          }}
        />

        {/* Hidden Custom Audio Upload Input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac"
          className="hidden"
          onChange={handleFileInputChange}
        />

        {/* Drag-over Audio Drop Overlay */}
        {isDragging && (
          <div className="absolute inset-0 z-50 bg-black/95 border-2 border-dashed border-[#FACC15] flex flex-col items-center justify-center p-8 text-center pointer-events-none">
            <div className="w-14 h-14 rounded-2xl bg-black border border-[#1F1F22] flex items-center justify-center text-[#FACC15] mb-4">
              <Upload className="w-6 h-6" />
            </div>
            <p className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Drop Audio to Replace Opening Theme
            </p>
            <p className="text-xs text-zinc-400 mt-1.5">Supports MP3, WAV, M4A, and OGG</p>
          </div>
        )}

        {/* TOP BAR: Minimal Native Broadcast Header */}
        <header
          className={`relative z-30 w-full px-4 sm:px-8 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 border-b flex items-center justify-between gap-3 transition-colors duration-200 ${
            isTitleDropPhase
              ? 'border-black/15'
              : 'border-[#1F1F22]'
          }`}
        >
          {/* Left: Live Equalizer + Opening Titles + Clean Timer */}
          <div className="flex items-center gap-2.5 min-w-0">
            <LiveEqualizer
              isPlaying={isPlaying}
              colorClass={isTitleDropPhase ? 'bg-black' : 'bg-[#FACC15]'}
              size="sm"
            />
            <span
              className={`text-xs sm:text-sm font-semibold tracking-tight truncate ${
                isTitleDropPhase ? 'text-black' : 'text-white'
              }`}
            >
              Opening Titles
            </span>
            <span
              aria-hidden="true"
              className={isTitleDropPhase ? 'text-black/30' : 'text-zinc-700'}
            >
              ·
            </span>
            <span
              className={`text-xs font-medium tabular-nums whitespace-nowrap shrink-0 ${
                isTitleDropPhase ? 'text-black/75' : 'text-zinc-400'
              }`}
            >
              {formatCompactTime(currentTime)} / {formatCompactTime(totalIntroDuration)}
            </span>
          </div>

          {/* Right: Settings Popover Trigger + Skip + Close */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Settings Popover */}
            <div ref={prefsRef} className="relative">
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TAP}
                onClick={() => {
                  triggerHaptic(6);
                  setIsPrefsOpen((prev) => !prev);
                }}
                aria-label="Intro settings"
                aria-expanded={isPrefsOpen}
                className={`w-10 h-10 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                  isTitleDropPhase
                    ? 'bg-black/10 border-black/15 text-black hover:bg-black/15'
                    : isPrefsOpen
                    ? 'bg-white/15 border-white/20 text-white'
                    : 'bg-black border-[#1F1F22] text-zinc-400 hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </motion.button>

              <AnimatePresence>
                {isPrefsOpen && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: -6 }}
                    transition={{ duration: 0.16, ease: EASE_SNAPPY }}
                    className="absolute right-0 top-full mt-2 w-72 rounded-2xl bg-black border border-[#1F1F22] shadow-2xl text-white overflow-hidden divide-y divide-[#1F1F22] origin-top-right z-50"
                  >
                    <div className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white">Auto-play live radio</p>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Crossfade into broadcast at end
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleAutoStartRadio}
                        aria-label="Toggle auto-play live radio after titles"
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center cursor-pointer ${
                          autoStartRadio ? 'bg-[#FACC15] justify-end' : 'bg-[#161618] justify-start'
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-full transition-colors ${
                            autoStartRadio ? 'bg-black' : 'bg-zinc-400'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white">Skip on startup</p>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Open straight to Live Radio
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleDontShow}
                        aria-label="Toggle skip intro on startup"
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center cursor-pointer ${
                          dontShowAgain ? 'bg-[#FACC15] justify-end' : 'bg-[#161618] justify-start'
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-full transition-colors ${
                            dontShowAgain ? 'bg-black' : 'bg-zinc-400'
                          }`}
                        />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading}
                      className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white">
                          {uploadSuccess ? 'Theme audio updated' : 'Custom theme audio'}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                          {customAudioName || 'Replace with MP3, WAV, or M4A'}
                        </p>
                      </div>
                      {uploadSuccess ? (
                        <Check className="w-4 h-4 text-[#FACC15] shrink-0" />
                      ) : (
                        <Upload className="w-4 h-4 text-zinc-400 shrink-0" />
                      )}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              onClick={handleDismiss}
              aria-label="Close intro"
              title="Close (Esc)"
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                isTitleDropPhase
                  ? 'bg-black/10 border-black/15 text-black hover:bg-black/15'
                  : 'bg-black border-[#1F1F22] text-zinc-400 hover:text-white'
              }`}
            >
              <X className="w-4 h-4" />
            </motion.button>
          </div>
        </header>

        {/* CENTER STAGE: Choreographed Full-Bleed Broadcast Titles */}
        <main
          onClick={() => {
            if (isStandby || autoplayBlocked) {
              togglePlayState();
            }
          }}
          className={`relative z-20 flex-1 w-full flex flex-col items-center justify-center px-6 sm:px-12 py-6 overflow-hidden ${
            isStandby || autoplayBlocked ? 'cursor-pointer' : ''
          }`}
        >
          <div className="relative z-10 w-full max-w-4xl mx-auto flex flex-col items-center text-center">
            <AnimatePresence mode="wait">
              {/* STANDBY LAUNCH SLATE */}
              {isStandby && (
                <motion.div
                  key="standby"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.24, ease: EASE_SNAPPY }}
                  className="flex flex-col items-center w-full max-w-xl"
                >
                  <div className="w-12 h-12 rounded-2xl bg-black border border-[#1F1F22] flex items-center justify-center text-[#FACC15] mb-6">
                    <Radio className="w-5 h-5" />
                  </div>

                  <p className="text-xs sm:text-sm font-medium text-zinc-400 mb-3">
                    24/7 Live Radio · 562 Episodes
                  </p>

                  <h1 className="font-cinema uppercase text-[clamp(3.25rem,11vw,6.75rem)] leading-[0.9] text-white [text-wrap:balance]">
                    The <span className="text-[#FACC15]">Comedy</span> Button
                  </h1>

                  <p className="text-sm sm:text-base text-zinc-400 mt-4 max-w-md leading-relaxed [text-wrap:balance]">
                    Twelve years of studio rants, live shows, and endless rotation from San Francisco.
                  </p>

                  <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3 w-full sm:w-auto">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      transition={SPRING_TAP}
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePlayState();
                      }}
                      className="w-full sm:w-auto min-h-[48px] px-7 py-3 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-black font-bold text-sm inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <AnimatedPlayPauseIcon isPlaying={false} iconClassName="w-4 h-4" />
                      <span>Play Opening Titles</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      transition={SPRING_TAP}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleEnterApp(true);
                      }}
                      className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-black hover:bg-[#0A0A0A] border border-[#1F1F22] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Enter Live Radio</span>
                      <ArrowRight className="w-4 h-4 text-zinc-400" />
                    </motion.button>
                  </div>
                </motion.div>
              )}

              {/* OPENING LINE (0.00s – 1.75s) */}
              {isWelcomePhase && (
                <motion.div
                  key="welcome-slate"
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10, transition: { duration: 0.1 } }}
                  transition={{ duration: 0.2, ease: EASE_SNAPPY }}
                  className="flex flex-col items-center px-2"
                >
                  <p className="text-xs sm:text-sm font-semibold text-[#FACC15] tracking-wide mb-4">
                    Hello and welcome to
                  </p>
                  <h1 className="font-cinema uppercase text-[clamp(3.25rem,11.5vw,7.5rem)] leading-[0.9] text-white [text-wrap:balance]">
                    The Comedy Button
                  </h1>
                </motion.div>
              )}

              {/* PHASE 1: HOST ROLL CALL (1.75s – 9.85s) */}
              {isHostPhase && activeHost && (
                <motion.div
                  key={activeHost.id}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8, transition: { duration: 0.08 } }}
                  transition={{ duration: 0.16, ease: EASE_SNAPPY }}
                  className="flex flex-col items-center w-full max-w-3xl px-2"
                >
                  <p className="text-xs sm:text-sm font-medium text-zinc-400 mb-3 tabular-nums">
                    <span className="text-[#FACC15] font-semibold">{activeHost.index}</span>
                    {' / 05 · '}
                    {activeHost.billing}
                  </p>

                  <h2
                    className={`font-cinema uppercase text-[clamp(3.25rem,11vw,7.5rem)] leading-[0.92] tracking-wide [text-wrap:balance] ${
                      activeHost.highlightYellow ? 'text-[#FACC15]' : 'text-white'
                    }`}
                  >
                    {activeHost.firstName} {activeHost.lastName}
                  </h2>

                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.24, ease: EASE_SNAPPY }}
                    className="w-16 h-[2px] bg-[#FACC15] my-5 origin-center"
                  />

                  <p className="text-base sm:text-xl font-semibold text-white max-w-lg [text-wrap:balance]">
                    {activeHost.quote}
                  </p>
                  <p className="text-xs sm:text-sm text-zinc-400 mt-1.5">{activeHost.role}</p>

                  {/* Interactive 5-Host Roll Call Strip */}
                  <div className="mt-8 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs">
                    {HOST_CREDITS.map((h) => {
                      const isCurrentSpeaker = h.id === activeHost.id;
                      return (
                        <button
                          key={h.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSeek(h.startTime + 0.05);
                          }}
                          className={`transition-colors cursor-pointer py-1 ${
                            isCurrentSpeaker
                              ? 'text-[#FACC15] font-bold'
                              : 'text-zinc-600 hover:text-zinc-300 font-medium'
                          }`}
                        >
                          {h.firstName}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}

              {/* PHASE 2: GROOVE INTERTITLES (9.85s – 16.50s) */}
              {isIntertitlePhase && (
                <motion.div
                  key={`intertitle-${currentIntertitle.index}`}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12, transition: { duration: 0.1 } }}
                  transition={{ duration: 0.2, ease: EASE_SNAPPY }}
                  className="flex flex-col items-center max-w-2xl mx-auto px-2"
                >
                  <p className="text-xs sm:text-sm font-semibold text-[#FACC15] mb-3 tabular-nums">
                    {currentIntertitle.index} · {currentIntertitle.kicker}
                  </p>

                  <h2 className="font-cinema uppercase text-[clamp(2.5rem,8.5vw,5.5rem)] leading-[0.94] text-white [text-wrap:balance]">
                    {currentIntertitle.headline}
                  </h2>

                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.26, ease: EASE_SNAPPY }}
                    className="w-16 h-[2px] bg-[#161618] my-5 origin-center"
                  />

                  <p className="text-sm sm:text-lg text-zinc-300 leading-relaxed max-w-lg [text-wrap:balance]">
                    {currentIntertitle.sub}
                  </p>
                </motion.div>
              )}

              {/* PHASE 3: ICONIC FULL-YELLOW GUITAR DROP (16.50s – 24.50s) */}
              {isTitleDropPhase && (
                <motion.div
                  key="title-drop"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.02, transition: { duration: 0.12 } }}
                  transition={{ duration: 0.16, ease: EASE_SNAPPY }}
                  className="flex flex-col items-center px-2"
                >
                  <p className="text-xs sm:text-sm font-bold text-black/70 tracking-wide mb-3">
                    24/7 Live Radio Broadcast
                  </p>

                  <h1
                    className="font-cinema uppercase text-[clamp(3.75rem,13vw,9rem)] leading-[0.88] text-black tracking-wide [text-wrap:balance] will-change-transform transition-transform duration-75"
                    style={{ transform: `scale(${dropScale})` }}
                  >
                    The Comedy Button
                  </h1>

                  <div className="w-20 h-[3px] bg-black my-6" />

                  <p className="text-sm sm:text-lg font-bold text-black tracking-tight">
                    Your Aural Canals Are Ours
                  </p>
                </motion.div>
              )}

              {/* PHASE 4: FULL ROSTER BILLING GRID (24.50s – 31.75s) */}
              {isBillingPhase && (
                <motion.div
                  key="billing-block"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10, transition: { duration: 0.12 } }}
                  transition={{ duration: 0.22, ease: EASE_SNAPPY }}
                  className="flex flex-col items-center w-full max-w-2xl mx-auto"
                >
                  <p className="text-xs sm:text-sm font-semibold text-[#FACC15] mb-5">
                    The Complete Roster
                  </p>

                  <div className="w-full rounded-2xl bg-black border border-[#1F1F22] grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 overflow-hidden text-left">
                    {FULL_ROSTER.map((member, idx) => (
                      <motion.div
                        key={member.name}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          delay: idx * 0.05,
                          duration: 0.2,
                          ease: EASE_SNAPPY,
                        }}
                        className={`px-5 py-3.5 flex items-center justify-between gap-3 border-[#1F1F22] ${
                          idx >= 2 ? 'sm:border-t' : ''
                        } ${idx % 2 === 1 ? 'sm:border-l' : ''}`}
                      >
                        <span className="text-sm sm:text-base font-bold text-white tracking-tight">
                          {member.name}
                        </span>
                        <span className="text-xs text-zinc-500 tabular-nums shrink-0">
                          {member.era}
                        </span>
                      </motion.div>
                    ))}
                  </div>

                  <p className="text-xs text-zinc-500 mt-5">
                    San Francisco · 24/7 Live Stereo Archive
                  </p>
                </motion.div>
              )}

              {/* PHASE 5: CLOSING BROADCAST SLATE (31.75s – 34.04s) */}
              {isFinalePhase && (
                <motion.div
                  key="finale"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.22, ease: EASE_SNAPPY }}
                  className="flex flex-col items-center px-2"
                >
                  <p className="text-xs sm:text-sm font-semibold text-[#FACC15] mb-3">
                    On Air Now
                  </p>
                  <h2 className="font-cinema uppercase text-[clamp(3rem,10vw,6.75rem)] leading-[0.92] text-white [text-wrap:balance]">
                    Welcome To The Show
                  </h2>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    transition={SPRING_TAP}
                    onClick={() => handleEnterApp(true)}
                    className="mt-7 min-h-[48px] px-7 py-3 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-black font-bold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <span>Tune In Live</span>
                    <ArrowRight className="w-4 h-4" />
                  </motion.button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Live Audio-Reactive Spectrum Anchored Cleanly Along Bottom of Stage */}
          <div className="pointer-events-none absolute bottom-0 inset-x-0 px-4 sm:px-8 h-14 sm:h-16 flex items-end justify-center">
            <canvas
              ref={canvasRef}
              aria-hidden="true"
              className="w-full max-w-4xl h-full"
            />
          </div>
        </main>

        {/* BOTTOM DOCK: GPU Timeline Scrubber, Chapter Cues & Minimal Transport */}
        <footer
          className={`relative z-30 w-full border-t transition-colors duration-200 pb-[env(safe-area-inset-bottom)] ${
            isTitleDropPhase
              ? 'bg-[#FACC15] border-black/15'
              : 'bg-black border-[#1F1F22]'
          }`}
        >
          {/* Full-width Interactive GPU-only Scrubber */}
          <div
            onClick={handleTimelineClick}
            className={`relative w-full h-3 flex items-center cursor-pointer group ${
              isTitleDropPhase ? 'bg-black/10' : 'bg-black'
            }`}
            title="Click to jump to any moment in the opening titles"
            role="slider"
            aria-label="Opening titles timeline"
            aria-valuemin={0}
            aria-valuemax={Math.round(totalIntroDuration)}
            aria-valuenow={Math.round(currentTime)}
          >
            <div
              className={`h-full w-full origin-left will-change-transform ${
                isTitleDropPhase ? 'bg-black' : 'bg-[#FACC15]'
              }`}
              style={{ transform: `scaleX(${progressRatio})` }}
            />
            {/* Chapter Cue Tick Marks */}
            {CHAPTER_CUES.slice(1).map((cue) => (
              <span
                key={cue.label}
                style={{ left: `${(cue.time / totalIntroDuration) * 100}%` }}
                className={`absolute top-0 bottom-0 w-[1px] pointer-events-none ${
                  isTitleDropPhase ? 'bg-black/25' : 'bg-white/20'
                }`}
              />
            ))}
          </div>

          {/* Transport + Chapter Cues + Primary CTA Row */}
          <div className="max-w-4xl mx-auto px-4 sm:px-8 py-3 flex items-center justify-between gap-3">
            {/* Left: Tactile Transport Controls */}
            <div className="flex items-center gap-1.5 shrink-0">
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TAP}
                onClick={togglePlayState}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  isTitleDropPhase
                    ? 'bg-black text-[#FACC15]'
                    : 'bg-black border border-[#1F1F22] text-white hover:bg-white/10'
                }`}
                title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                aria-label={isPlaying ? 'Pause opening titles' : 'Play opening titles'}
              >
                <AnimatedPlayPauseIcon isPlaying={isPlaying} iconClassName="w-4 h-4" />
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TAP}
                onClick={handleRestart}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  isTitleDropPhase
                    ? 'text-black/75 hover:text-black hover:bg-black/10'
                    : 'text-zinc-400 hover:text-white hover:bg-white/10'
                }`}
                title="Replay (R)"
                aria-label="Replay opening titles"
              >
                <RotateCcw className="w-4 h-4" />
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TAP}
                onClick={toggleMuteState}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  isTitleDropPhase
                    ? 'text-black/75 hover:text-black hover:bg-black/10'
                    : isMuted
                    ? 'text-[#FACC15] bg-black border border-[#1F1F22]'
                    : 'text-zinc-400 hover:text-white hover:bg-white/10'
                }`}
                title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </motion.button>
            </div>

            {/* Center: Interactive Chapter Jump Rail (Desktop/Tablet) */}
            <nav
              aria-label="Opening title chapters"
              className="hidden md:flex items-center gap-1"
            >
              {CHAPTER_CUES.map((cue, idx) => {
                const isActive = !isStandby && activeChapterIdx === idx;
                return (
                  <motion.button
                    key={cue.label}
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={SPRING_TAP}
                    onClick={() => handleSeek(cue.time + 0.05)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      isTitleDropPhase
                        ? isActive
                          ? 'bg-black text-[#FACC15]'
                          : 'text-black/65 hover:text-black'
                        : isActive
                        ? 'bg-black border border-[#1F1F22] text-[#FACC15]'
                        : 'text-zinc-500 hover:text-zinc-200'
                    }`}
                  >
                    {cue.label}
                  </motion.button>
                );
              })}
            </nav>

            {/* Right: Enter Live Radio CTA */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              transition={SPRING_TAP}
              onClick={() => handleEnterApp(true)}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isTitleDropPhase
                  ? 'bg-black text-[#FACC15] hover:bg-black'
                  : 'bg-[#FACC15] hover:bg-[#EAB308] text-black'
              }`}
            >
              <span>Enter Radio</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </motion.button>
          </div>
        </footer>
      </motion.div>
    </AnimatePresence>
  );
};
