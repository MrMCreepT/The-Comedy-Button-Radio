import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Volume2,
  VolumeX,
  RotateCcw,
  Play,
  Pause,
  Upload,
  Check
} from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { isNativeMobileApp } from '../services/rssClient';

export interface ThemeIntroModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEnterBroadcast?: () => void;
  onStartBroadcastFadeIn?: () => void;
  onBroadcastFadeProgress?: (gain: number) => void;
}

interface HostCredit {
  id: string;
  billing: string;
  firstName: string;
  lastName: string;
  role: string;
  quote: string;
  startTime: number;
  endTime: number;
  accent: '#ef4444' | '#facc15' | '#ffffff';
}

const HOST_CREDITS: HostCredit[] = [
  {
    id: 'anthony',
    billing: 'HOST',
    firstName: 'Anthony',
    lastName: 'Gallegos',
    role: 'Master of Ceremonies',
    quote: '“I’m Anthony Gallegos.”',
    startTime: 1.75,
    endTime: 2.85,
    accent: '#ef4444',
  },
  {
    id: 'brian',
    billing: 'WITH',
    firstName: 'Brian',
    lastName: 'Altano',
    role: 'Co-Host & Jersey Royalty',
    quote: '“BRAP! BRAP!”',
    startTime: 2.85,
    endTime: 4.3,
    accent: '#facc15',
  },
  {
    id: 'scott',
    billing: 'AND',
    firstName: 'Scott',
    lastName: 'Bromley',
    role: 'Host of the Web',
    quote: '“What’s going on, internet?”',
    startTime: 4.3,
    endTime: 6.15,
    accent: '#ffffff',
  },
  {
    id: 'ryan',
    billing: 'FEATURING',
    firstName: 'Ryan',
    lastName: 'Scott',
    role: 'Audio Maestro & Archive Keeper',
    quote: '“Money in the bank.”',
    startTime: 6.15,
    endTime: 7.55,
    accent: '#facc15',
  },
  {
    id: 'max',
    billing: 'AND',
    firstName: 'Max',
    lastName: 'Scoville',
    role: 'Resident Chaos Agent',
    quote: '“Like and subscribe!”',
    startTime: 7.55,
    endTime: 9.85,
    accent: '#ef4444',
  },
];

const INTERTITLES = [
  {
    index: '01',
    kicker: 'Est. October 2011',
    headline: '560+ Episodes on Endless Rotation',
    sub: 'Twelve years of uncut rants, live shows, and late-night tangents playing around the clock.',
  },
  {
    index: '02',
    kicker: 'Full Master Archive',
    headline: 'Six Voices, Zero Filter',
    sub: 'Every era of the show—from the original studio days to the grand finale.',
  },
  {
    index: '03',
    kicker: '24/7 Live Stereo',
    headline: 'Always Live, Always Ready',
    sub: 'Drop straight into the current broadcast or dig into any classic episode.',
  },
];

const FULL_ROSTER = [
  'Anthony Gallegos',
  'Brian Altano',
  'Scott Bromley',
  'Ryan Scott',
  'Max Scoville',
  'Kristin Van De Yar',
];

function formatSmpteTimecode(seconds: number): string {
  const safe = Math.max(0, isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const frames = Math.floor((safe % 1) * 24);
  return `00:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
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

  useEffect(() => {
    if (isOpen) {
      triggerHaptic(12);
      crossfadeStartedRef.current = false;
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        audio.volume = 1;
        audio.play().then(() => {
          setIsPlaying(true);
          setAutoplayBlocked(false);
        }).catch(() => {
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
      setAutoplayBlocked(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isPlaying) return;

    const FADE_WINDOW_SECONDS = 3.0;

    const tick = () => {
      const audio = audioRef.current;
      if (audio) {
        const t = audio.currentTime;
        const totalDur =
          audio.duration && Number.isFinite(audio.duration) && audio.duration > 4
            ? audio.duration
            : duration || 34.0;
        const fadeStart = Math.max(0, totalDur - FADE_WINDOW_SECONDS);
        const endTime = Math.max(fadeStart + 0.15, totalDur - 0.12);

        setCurrentTime(t);

        if (t >= fadeStart) {
          const progress = Math.max(0, Math.min(1, (t - fadeStart) / FADE_WINDOW_SECONDS));
          // Smooth equal-power crossfade: intro dips gracefully while live stream swells in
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
      animFrameRef.current = requestAnimationFrame(tick);
    };

    animFrameRef.current = requestAnimationFrame(tick);
    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [isPlaying, autoStartRadio, duration]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === 'Escape') {
        handleDismiss();
      } else if (e.code === 'Space') {
        e.preventDefault();
        togglePlayState();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isPlaying]);

  const handleDismiss = () => {
    triggerHaptic(10);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.volume = 1;
    }
    if (crossfadeStartedRef.current) {
      onBroadcastFadeProgress?.(1);
      crossfadeStartedRef.current = false;
    }
    setIsPlaying(false);
    onClose();
  };

  const handleEnterApp = (forceRadio = true) => {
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
      // Live radio is already playing and fading in; finish bringing it cleanly to 100%
      onBroadcastFadeProgress?.(1);
    } else if ((forceRadio || autoStartRadio) && onEnterBroadcast) {
      onBroadcastFadeProgress?.(1);
      onEnterBroadcast();
    }
  };

  const togglePlayState = () => {
    triggerHaptic(12);
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play().then(() => {
        setIsPlaying(true);
        setAutoplayBlocked(false);
      }).catch(console.warn);
    }
  };

  const toggleMuteState = () => {
    triggerHaptic(8);
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  const handleRestart = () => {
    triggerHaptic(10);
    const audio = audioRef.current;
    if (!audio) return;
    crossfadeStartedRef.current = false;
    audio.volume = 1;
    audio.currentTime = 0;
    setCurrentTime(0);
    audio.play().then(() => {
      setIsPlaying(true);
      setAutoplayBlocked(false);
    }).catch(console.warn);
  };

  const handleSeek = (time: number) => {
    triggerHaptic(8);
    const audio = audioRef.current;
    if (!audio) return;
    const totalDur = audio.duration && Number.isFinite(audio.duration) ? audio.duration : duration || 34.0;
    if (time < totalDur - 3.0) {
      crossfadeStartedRef.current = false;
      audio.volume = 1;
    }
    audio.currentTime = time;
    setCurrentTime(time);
    if (!isPlaying) {
      audio.play().then(() => {
        setIsPlaying(true);
        setAutoplayBlocked(false);
      }).catch(console.warn);
    }
  };

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    handleSeek(ratio * (duration || 34.0));
  };

  const handleToggleDontShow = () => {
    const nextVal = !dontShowAgain;
    setDontShowAgain(nextVal);
    try {
      localStorage.setItem('cb_skip_theme_intro', String(nextVal));
    } catch {}
  };

  const handleToggleAutoStartRadio = () => {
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
        audioRef.current.play().then(() => {
          setIsPlaying(true);
          setAutoplayBlocked(false);
        }).catch(console.warn);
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

  // Exact phases aligned to theme-tune.mp3 waveform & vocal analysis:
  // 0.00s - 1.75s: "Hello and welcome to The Comedy Button."
  // 1.75s - 9.85s: Host roll call (Anthony, Brian, Scott, Ryan, Max)
  // 9.85s - 16.50s: Bass & drum groove build-up (3 crisp editorial intertitles)
  // 16.50s - 24.50s: Distorted skate-punk power chords slam in (Hard-cut Yellow Title Drop!)
  // 24.50s - 31.75s: Lead riff climax (Full Cast Billing Block)
  // 31.75s - 34.04s: Final chord ringout (Closing Slate -> Live Radio)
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
  const progressPercent = Math.min(100, (currentTime / totalIntroDuration) * 100);
  // Gently dissolve the intro overlay over the final 1.2s as the live stream swells to full volume
  const visualFadeStart = Math.max(0, totalIntroDuration - 1.2);
  const modalOpacity =
    isPlaying && currentTime >= visualFadeStart
      ? Math.max(0, 1 - (currentTime - visualFadeStart) / 1.15)
      : 1;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: modalOpacity }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.12 }}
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
          if (file && (file.type.startsWith('audio/') || file.name.match(/\.(mp3|wav|m4a|ogg|flac|aac)$/i))) {
            handleLoadCustomAudioFile(file);
          }
        }}
        className="fixed inset-0 z-50 bg-black text-white flex flex-col justify-between select-none overflow-hidden"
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

        {/* Subtle 90s 35mm / CRT Scanline Texture & Vignette */}
        <div className="absolute inset-0 cinema-scanlines pointer-events-none z-10 opacity-70" />
        <div
          className="absolute inset-0 pointer-events-none z-10"
          style={{
            background:
              'radial-gradient(ellipse at center, transparent 48%, rgba(0, 0, 0, 0.78) 100%)',
          }}
        />

        {/* Drag-over audio drop overlay */}
        {isDragging && (
          <div className="absolute inset-0 z-40 bg-black/95 border-2 border-dashed border-[#facc15] flex flex-col items-center justify-center p-8 text-center pointer-events-none">
            <Upload className="w-10 h-10 text-[#facc15] mb-3" />
            <p className="font-cinema text-3xl sm:text-5xl uppercase text-white tracking-wide">
              Drop Audio File to Replace Theme
            </p>
            <p className="text-sm text-neutral-400 mt-2">
              Supports MP3, WAV, M4A, and OGG
            </p>
          </div>
        )}

        {/* TOP LETTERBOX BAR */}
        <header className="relative z-20 w-full bg-black border-b border-white/10 px-4 sm:px-8 py-3 sm:py-4 flex items-center justify-between gap-4">
          {/* Left: Authentic 90s Broadcast Timecode + Audio Controls */}
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <span className="font-mono-numbers text-xs sm:text-sm tracking-widest text-neutral-400 whitespace-nowrap shrink-0">
              {formatSmpteTimecode(currentTime)}
            </span>

            <span className="hidden sm:inline text-neutral-700" aria-hidden="true">
              /
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={togglePlayState}
                className="w-10 h-10 flex items-center justify-center text-neutral-300 hover:text-white transition-colors cursor-pointer"
                title={isPlaying ? 'Pause' : 'Play'}
                aria-label={isPlaying ? 'Pause opening titles' : 'Play opening titles'}
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={toggleMuteState}
                className="w-10 h-10 flex items-center justify-center text-neutral-300 hover:text-white transition-colors cursor-pointer"
                title={isMuted ? 'Unmute' : 'Mute'}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? <VolumeX className="w-4 h-4 text-[#ef4444]" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="w-10 h-10 flex items-center justify-center text-neutral-300 hover:text-white transition-colors cursor-pointer"
                title="Replay from beginning"
                aria-label="Replay opening titles"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right: Clean Skip / Enter Radio / Close */}
          <div className="flex items-center gap-3 sm:gap-5 shrink-0">
            <button
              type="button"
              onClick={() => handleEnterApp(true)}
              className="px-4 py-2 bg-[#facc15] hover:bg-[#eab308] text-black font-bold text-xs sm:text-sm tracking-tight transition-transform active:scale-95 cursor-pointer whitespace-nowrap"
            >
              Enter Live Radio
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="w-10 h-10 flex items-center justify-center text-neutral-400 hover:text-white transition-colors cursor-pointer"
              title="Close (Esc)"
              aria-label="Close intro"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* CENTER WIDESCREEN CINEMA STAGE (Unboxed Full-Bleed 90s Title Cards) */}
        <main
          onClick={() => {
            if (isStandby || autoplayBlocked) {
              togglePlayState();
            }
          }}
          className={`relative z-20 flex-1 w-full flex flex-col items-center justify-center px-6 sm:px-12 py-8 overflow-hidden transition-colors duration-300 ${
            isTitleDropPhase
              ? 'bg-[#facc15] text-black'
              : 'bg-[#050505] text-white'
          } ${isStandby || autoplayBlocked ? 'cursor-pointer' : ''}`}
        >
          {/* Minimal 35mm Viewfinder Corner Crop Marks */}
          <div className="pointer-events-none absolute inset-4 sm:inset-8">
            <span
              className={`absolute top-0 left-0 w-4 h-4 border-t border-l ${
                isTitleDropPhase ? 'border-black/35' : 'border-white/20'
              }`}
            />
            <span
              className={`absolute top-0 right-0 w-4 h-4 border-t border-r ${
                isTitleDropPhase ? 'border-black/35' : 'border-white/20'
              }`}
            />
            <span
              className={`absolute bottom-0 left-0 w-4 h-4 border-b border-l ${
                isTitleDropPhase ? 'border-black/35' : 'border-white/20'
              }`}
            />
            <span
              className={`absolute bottom-0 right-0 w-4 h-4 border-b border-r ${
                isTitleDropPhase ? 'border-black/35' : 'border-white/20'
              }`}
            />
          </div>

          {/* Stage Title Sequence */}
          <div className="relative z-10 w-full max-w-4xl mx-auto text-center">
            <AnimatePresence mode="wait">
              {/* STANDBY / INITIAL SLATE (Tap to roll titles if browser blocked autoplay) */}
              {isStandby && (
                <motion.div
                  key="standby"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 1.03 }}
                  transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-col items-center"
                >
                  <p className="font-mono-numbers text-xs sm:text-sm tracking-[0.28em] uppercase text-neutral-400 mb-5">
                    A 24/7 Internet Radio Broadcast
                  </p>

                  <h1 className="font-cinema uppercase text-[clamp(3.25rem,11vw,7.5rem)] leading-[0.9] text-white [text-wrap:balance]">
                    <span className="block text-white">The</span>
                    <span className="text-[#facc15]">Comedy </span>
                    <span className="text-[#ef4444]">Button</span>
                  </h1>

                  <div className="w-16 h-[2px] bg-[#ef4444] my-7" />

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePlayState();
                    }}
                    className="group inline-flex items-center gap-3 px-7 py-3.5 bg-[#ef4444] hover:bg-[#dc2626] text-white font-bold text-sm sm:text-base tracking-wide transition-transform active:scale-95 cursor-pointer"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    <span>Play Opening Titles</span>
                  </button>

                  <p className="font-mono-numbers text-xs text-neutral-500 mt-4 tracking-wider">
                    00:34 · Stereo · Tap anywhere to start
                  </p>
                </motion.div>
              )}

              {/* OPENING LINE (0.00s – 1.75s): "Hello and welcome to The Comedy Button." */}
              {isWelcomePhase && (
                <motion.div
                  key="welcome-slate"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.06 } }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-col items-center px-2"
                >
                  <p className="font-mono-numbers text-xs sm:text-sm tracking-[0.3em] uppercase text-[#facc15] mb-4">
                    Hello And Welcome To
                  </p>
                  <h1 className="font-cinema uppercase text-[clamp(3.25rem,11vw,7.5rem)] leading-[0.9] text-white [text-wrap:balance]">
                    The Comedy Button
                  </h1>
                </motion.div>
              )}

              {/* PHASE 1: 90s STARRING CREDIT CARDS (1.75s – 9.85s) — Instant film-splice cuts */}
              {isHostPhase && activeHost && (
                <motion.div
                  key={activeHost.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, transition: { duration: 0.05 } }}
                  transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-col items-center px-2"
                >
                  <p className="font-mono-numbers text-xs sm:text-sm tracking-[0.32em] uppercase text-neutral-400 mb-4">
                    {activeHost.billing}
                  </p>

                  <h2
                    className="font-cinema uppercase text-[clamp(3.25rem,11vw,7.75rem)] leading-[0.92] tracking-wide [text-wrap:balance]"
                    style={{ color: activeHost.accent }}
                  >
                    {activeHost.firstName} {activeHost.lastName}
                  </h2>

                  <div
                    className="w-20 h-[2px] my-6"
                    style={{ backgroundColor: activeHost.accent }}
                  />

                  <p className="text-base sm:text-xl font-medium text-white max-w-xl [text-wrap:balance]">
                    {activeHost.quote}
                  </p>
                  <p className="font-mono-numbers text-xs sm:text-sm text-neutral-400 mt-2 tracking-wider">
                    {activeHost.role}
                  </p>
                </motion.div>
              )}

              {/* PHASE 2: BASS & DRUM GROOVE INTERTITLES (9.85s – 16.50s) */}
              {isIntertitlePhase && (
                <motion.div
                  key={`intertitle-${currentIntertitle.index}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10, transition: { duration: 0.08 } }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-col items-center max-w-2xl mx-auto px-2"
                >
                  <p className="font-mono-numbers text-xs sm:text-sm tracking-[0.26em] uppercase text-[#facc15] mb-4">
                    {currentIntertitle.index} · {currentIntertitle.kicker}
                  </p>

                  <h2 className="font-cinema uppercase text-[clamp(2.5rem,8vw,5.25rem)] leading-[0.95] text-white [text-wrap:balance]">
                    {currentIntertitle.headline}
                  </h2>

                  <div className="w-16 h-[2px] bg-[#ef4444] my-6" />

                  <p className="text-sm sm:text-lg text-neutral-300 leading-relaxed max-w-xl [text-wrap:balance]">
                    {currentIntertitle.sub}
                  </p>
                </motion.div>
              )}

              {/* PHASE 3: HARD-CUT 90s POSTER TITLE SLAM ON GUITAR DROP (16.50s – 24.50s) */}
              {isTitleDropPhase && (
                <motion.div
                  key="title-drop"
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.03, transition: { duration: 0.1 } }}
                  transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-col items-center px-2"
                >
                  <p className="font-mono-numbers text-xs sm:text-sm font-bold tracking-[0.32em] uppercase text-black/75 mb-3">
                    24/7 Live Radio Broadcast
                  </p>

                  <motion.h1
                    animate={{ scale: [1, 1.022, 1] }}
                    transition={{ repeat: Infinity, duration: 0.428, ease: 'easeInOut' }}
                    className="font-cinema uppercase text-[clamp(3.75rem,13vw,9rem)] leading-[0.88] text-black tracking-wide [text-wrap:balance]"
                    style={{
                      textShadow: '4px 4px 0px #ef4444',
                    }}
                  >
                    The Comedy Button
                  </motion.h1>

                  <div className="w-24 h-[3px] bg-black my-6" />

                  <p className="font-mono-numbers text-xs sm:text-base font-bold tracking-[0.22em] uppercase text-black">
                    Your Aural Canals Are Ours
                  </p>
                </motion.div>
              )}

              {/* PHASE 4: 90s MOVIE POSTER CAST BILLING BLOCK (26.0s – 32.0s) */}
              {isBillingPhase && (
                <motion.div
                  key="billing-block"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-col items-center max-w-3xl mx-auto px-2"
                >
                  <p className="font-mono-numbers text-xs sm:text-sm tracking-[0.32em] uppercase text-[#ef4444] mb-6">
                    The Complete Roster
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:gap-x-6 sm:gap-y-3">
                    {FULL_ROSTER.map((name, idx) => (
                      <React.Fragment key={name}>
                        <span
                          className={`font-cinema uppercase text-[clamp(1.75rem,4.8vw,3.5rem)] leading-tight whitespace-nowrap ${
                            idx % 3 === 1
                              ? 'text-[#facc15]'
                              : idx % 3 === 2
                              ? 'text-[#ef4444]'
                              : 'text-white'
                          }`}
                        >
                          {name}
                        </span>
                        {idx < FULL_ROSTER.length - 1 && (
                          <span
                            className="text-neutral-600 font-mono-numbers text-lg sm:text-2xl select-none"
                            aria-hidden="true"
                          >
                            /
                          </span>
                        )}
                      </React.Fragment>
                    ))}
                  </div>

                  <div className="w-24 h-[1px] bg-white/25 my-7" />

                  <p className="font-mono-numbers text-xs sm:text-sm tracking-[0.24em] uppercase text-neutral-400">
                    Live From San Francisco · Stereo Archive
                  </p>
                </motion.div>
              )}

              {/* PHASE 5: CLOSING BROADCAST SLATE (32.0s – 34.0s) */}
              {isFinalePhase && (
                <motion.div
                  key="finale"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.22 }}
                  className="flex flex-col items-center px-2"
                >
                  <p className="font-mono-numbers text-xs sm:text-sm tracking-[0.32em] uppercase text-[#ef4444] mb-4">
                    On The Air Now
                  </p>
                  <h2 className="font-cinema uppercase text-[clamp(3rem,10vw,6.75rem)] leading-[0.92] text-white [text-wrap:balance]">
                    Welcome To The Show
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleEnterApp(true)}
                    className="mt-8 px-8 py-3.5 bg-[#facc15] hover:bg-[#eab308] text-black font-bold text-sm sm:text-base tracking-wide transition-transform active:scale-95 cursor-pointer"
                  >
                    Tune In To 24/7 Broadcast
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </main>

        {/* BOTTOM LETTERBOX BAR: Razor-thin Filmstrip Scrubber + Clean Options */}
        <footer className="relative z-20 w-full bg-black border-t border-white/10">
          {/* Full-width 35mm Cue Scrubber */}
          <div
            onClick={handleTimelineClick}
            className="relative w-full h-3 sm:h-3.5 bg-neutral-900 cursor-pointer group flex items-center"
            title="Click to jump to any moment in the opening titles"
            role="slider"
            aria-label="Opening titles timeline"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
          >
            <div
              className="h-full bg-[#ef4444] transition-[width] duration-75"
              style={{ width: `${progressPercent}%` }}
            />
            {/* Host & Beat-Drop Cue Ticks */}
            {HOST_CREDITS.map((h) => (
              <span
                key={h.id}
                style={{ left: `${(h.startTime / (duration || 34)) * 100}%` }}
                className="absolute top-0 bottom-0 w-[1px] bg-white/30 pointer-events-none"
              />
            ))}
            <span
              style={{ left: `${(16.5 / (duration || 34)) * 100}%` }}
              className="absolute top-0 bottom-0 w-[2px] bg-[#facc15] pointer-events-none"
            />
          </div>

          {/* Clean Footer Preferences Row */}
          <div className="px-4 sm:px-8 py-3 sm:py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-neutral-400">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <label className="inline-flex items-center gap-2 cursor-pointer hover:text-white transition-colors">
                <input
                  type="checkbox"
                  checked={dontShowAgain}
                  onChange={handleToggleDontShow}
                  className="w-4 h-4 accent-[#ef4444] cursor-pointer"
                />
                <span>Skip intro on startup</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer hover:text-white transition-colors">
                <input
                  type="checkbox"
                  checked={autoStartRadio}
                  onChange={handleToggleAutoStartRadio}
                  className="w-4 h-4 accent-[#facc15] cursor-pointer"
                />
                <span>Auto-play live radio after titles</span>
              </label>
            </div>

            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="inline-flex items-center gap-1.5 text-neutral-500 hover:text-white transition-colors cursor-pointer"
                title="Replace opening theme audio file"
              >
                {uploadSuccess ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#facc15]" />
                    <span className="text-[#facc15]">Theme updated</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>{customAudioName ? 'Change custom audio' : 'Custom audio'}</span>
                  </>
                )}
              </button>

              <span className="text-neutral-700" aria-hidden="true">
                ·
              </span>

              <button
                type="button"
                onClick={() => handleEnterApp(true)}
                className="text-white hover:text-[#facc15] font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Skip to radio
              </button>
            </div>
          </div>
        </footer>
      </motion.div>
    </AnimatePresence>
  );
};
