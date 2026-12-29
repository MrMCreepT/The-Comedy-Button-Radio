import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ShowId } from '../types';
import { useAudio } from '../context/AudioContext';
import { triggerHaptic } from '../utils/haptics';
import { useModalA11y } from '../hooks/useModalA11y';
import { SPRING_SHEET, SPRING_TAP } from './MotionPrimitives';
import {
  X,
  Volume2,
  Mic,
  Scissors,
  Gauge,
  Moon,
  HardDriveDownload,
  ChevronRight,
} from 'lucide-react';

interface AudioStudioSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

const SPEED_PRESETS = [0.8, 1, 1.15, 1.25, 1.5, 1.75, 2];
const SLEEP_PRESETS: Array<{ label: string; value: number | null }> = [
  { label: 'Off', value: null },
  { label: '15m', value: 15 },
  { label: '30m', value: 30 },
  { label: '45m', value: 45 },
  { label: '60m', value: 60 },
];

export const AudioStudioSheet: React.FC<AudioStudioSheetProps> = ({ isOpen, onClose }) => {
  const {
    currentEpisode,
    playbackRate,
    setPlaybackRate,
    voiceBoostEnabled,
    toggleVoiceBoost,
    loudnessLevelingEnabled,
    toggleLoudnessLeveling,
    trimSilenceEnabled,
    toggleTrimSilence,
    isTrimmingSilence,
    sleepTimerMinutes,
    sleepTimerRemaining,
    setSleepTimer,
    openStorageModal,
  } = useAudio();

  const modalRef = useModalA11y<HTMLDivElement>({
    isOpen,
    onClose,
  });

  const activeShowId: ShowId =
    currentEpisode && (currentEpisode.showId === 'x-button' || currentEpisode.id.startsWith('xb-'))
      ? 'x-button'
      : 'comedy-button';
  const isXButton = activeShowId === 'x-button';

  const formatTimerRemaining = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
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
          className="fixed inset-0 z-[75] flex items-end justify-center bg-black/75 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-label="Audio Studio"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={SPRING_SHEET}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[#0B0B0C] border-t sm:border-x border-[#242426] rounded-t-2xl flex flex-col max-h-[88vh] overflow-hidden text-white will-change-transform"
          >
            {/* Subtle Grab Handle */}
            <div className="pt-3 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1 rounded-full bg-white/20" />
            </div>

            {/* Clean Minimal Header (Title + Close only) */}
            <div className="px-5 pt-2 pb-3.5 border-b border-[#242426] flex items-center justify-between gap-3 shrink-0">
              <h2 className="text-base font-bold tracking-tight text-white">Audio Studio</h2>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TAP}
                onClick={onClose}
                className="w-9 h-9 rounded-full bg-[#141416] border border-[#242426] hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Close audio studio"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 pb-[calc(24px+env(safe-area-inset-bottom))] space-y-5">
              {/* 1. Grouped Mastering DSP Toggles (Single container with 1px hairline dividers) */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-neutral-400 px-0.5">
                  Audio Processing
                </p>

                <div className="rounded-xl bg-[#141416] border border-[#242426] divide-y divide-[#242426] overflow-hidden">
                  {/* Volume Leveling */}
                  <button
                    type="button"
                    onClick={toggleLoudnessLeveling}
                    className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#1A1A1E] active:bg-[#1E1E22] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Volume2
                        className={`w-4 h-4 shrink-0 ${
                          loudnessLevelingEnabled
                            ? isXButton
                              ? 'text-[#EC4899]'
                              : 'text-[#FACC15]'
                            : 'text-neutral-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white">
                          Volume Leveling
                        </p>
                        <p className="text-[11px] text-neutral-400 leading-snug">
                          Matches quiet archive mics to modern loudness
                        </p>
                      </div>
                    </div>
                    <span
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                        loudnessLevelingEnabled
                          ? isXButton
                            ? 'bg-[#EC4899] justify-end'
                            : 'bg-[#FACC15] justify-end'
                          : 'bg-neutral-700 justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow" />
                    </span>
                  </button>

                  {/* Voice Boost EQ */}
                  <button
                    type="button"
                    onClick={toggleVoiceBoost}
                    className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#1A1A1E] active:bg-[#1E1E22] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Mic
                        className={`w-4 h-4 shrink-0 ${
                          voiceBoostEnabled
                            ? isXButton
                              ? 'text-[#EC4899]'
                              : 'text-[#FACC15]'
                            : 'text-neutral-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white">
                          Voice Boost EQ
                        </p>
                        <p className="text-[11px] text-neutral-400 leading-snug">
                          Lifts vocal clarity & cuts road rumble in cars
                        </p>
                      </div>
                    </div>
                    <span
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                        voiceBoostEnabled
                          ? isXButton
                            ? 'bg-[#EC4899] justify-end'
                            : 'bg-[#FACC15] justify-end'
                          : 'bg-neutral-700 justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow" />
                    </span>
                  </button>

                  {/* Trim Silence */}
                  <button
                    type="button"
                    onClick={toggleTrimSilence}
                    className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#1A1A1E] active:bg-[#1E1E22] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Scissors
                        className={`w-4 h-4 shrink-0 ${
                          trimSilenceEnabled
                            ? isXButton
                              ? 'text-[#EC4899]'
                              : 'text-[#FACC15]'
                            : 'text-neutral-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white flex items-center gap-2">
                          <span>Trim Silence</span>
                          {trimSilenceEnabled && isTrimmingSilence && (
                            <span className="text-[11px] font-semibold text-[#FACC15]">
                              · Skipping gap
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-neutral-400 leading-snug">
                          Tightens dead air without rushing punchlines
                        </p>
                      </div>
                    </div>
                    <span
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                        trimSilenceEnabled
                          ? isXButton
                            ? 'bg-[#EC4899] justify-end'
                            : 'bg-[#FACC15] justify-end'
                          : 'bg-neutral-700 justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow" />
                    </span>
                  </button>
                </div>
              </div>

              {/* 2. Per-Show Speed Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <p className="text-xs font-semibold text-neutral-400 flex items-center gap-1.5">
                    <Gauge className="w-3.5 h-3.5" />
                    <span>Playback Speed</span>
                  </p>
                  <span className="text-[11px] text-neutral-500">
                    Saved for {isXButton ? 'The X Button' : 'Comedy Button'}
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {SPEED_PRESETS.map((speed) => {
                    const active = Math.abs(playbackRate - speed) < 0.01;
                    return (
                      <motion.button
                        key={speed}
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        transition={SPRING_TAP}
                        onClick={() => {
                          triggerHaptic(8);
                          setPlaybackRate(speed, activeShowId);
                        }}
                        className={`min-h-[42px] rounded-xl text-xs font-bold tabular-nums transition-colors cursor-pointer will-change-transform ${
                          active
                            ? isXButton
                              ? 'bg-[#EC4899] text-white'
                              : 'bg-[#FACC15] text-black'
                            : 'bg-[#141416] text-neutral-300 hover:bg-[#1D1D21] border border-[#242426]'
                        }`}
                      >
                        {speed}x
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Sleep Timer — Unified #FACC15 Active State, Muted #27272A for Off */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <p className="text-xs font-semibold text-neutral-400 flex items-center gap-1.5">
                    <Moon className="w-3.5 h-3.5" />
                    <span>Sleep Timer</span>
                  </p>
                  {sleepTimerRemaining !== null && (
                    <span className={`text-xs font-semibold tabular-nums ${isXButton ? 'text-[#EC4899]' : 'text-[#FACC15]'}`}>
                      {formatTimerRemaining(sleepTimerRemaining)} remaining
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {SLEEP_PRESETS.map((preset) => {
                    const active = sleepTimerMinutes === preset.value;
                    const isOffPreset = preset.value === null;
                    return (
                      <motion.button
                        key={preset.label}
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        transition={SPRING_TAP}
                        onClick={() => {
                          triggerHaptic(8);
                          setSleepTimer(preset.value);
                        }}
                        className={`min-h-[42px] rounded-xl text-xs font-bold tabular-nums transition-colors cursor-pointer will-change-transform ${
                          active
                            ? isOffPreset
                              ? 'bg-[#27272A] text-white border border-white/10'
                              : isXButton
                              ? 'bg-[#EC4899] text-white'
                              : 'bg-[#FACC15] text-black'
                            : 'bg-[#141416] text-neutral-300 hover:bg-[#1D1D21] border border-[#242426]'
                        }`}
                      >
                        {preset.label}
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              {/* 4. Offline Downloads Shortcut */}
              <motion.button
                type="button"
                whileTap={{ scale: 0.985 }}
                transition={SPRING_TAP}
                onClick={() => {
                  triggerHaptic(8);
                  onClose();
                  openStorageModal();
                }}
                className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-[#141416] hover:bg-[#1A1A1E] active:bg-[#1E1E22] border border-[#242426] flex items-center justify-between gap-3 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <HardDriveDownload className="w-4 h-4 text-neutral-300" />
                  <span className="text-xs font-semibold text-white">
                    Offline Downloads
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-neutral-400" />
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
