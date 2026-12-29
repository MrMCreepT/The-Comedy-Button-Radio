import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ShowId } from '../types';
import { useAudio } from '../context/AudioContext';
import { triggerHaptic } from '../utils/haptics';
import { useModalA11y } from '../hooks/useModalA11y';
import {
  X,
  SlidersHorizontal,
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
        <div
          data-no-swipe="true"
          className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-label="Audio Studio Mastering Controls"
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ type: 'spring', damping: 28, stiffness: 360 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[#111111] border-t sm:border border-white/15 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden text-white"
          >
            {/* Mobile grab handle */}
            <div className="sm:hidden pt-3 pb-1 flex justify-center">
              <div className="w-11 h-1.5 rounded-full bg-white/20" />
            </div>

            {/* Header */}
            <div className="px-5 pt-3 pb-4 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    isXButton ? 'bg-[#ec4899]/20 text-[#f472b6]' : 'bg-[#facc15]/20 text-[#facc15]'
                  }`}
                >
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black uppercase tracking-tight">Audio Studio</h2>
                  <p className="text-[11px] font-mono text-neutral-400">
                    Mastering & Per-Show Speed
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
                aria-label="Close audio studio"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* 1. Mastering DSP Switches */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                  Studio Mastering
                </p>

                {/* Volume Leveling */}
                <button
                  type="button"
                  onClick={toggleLoudnessLeveling}
                  className={`w-full min-h-[58px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    loudnessLevelingEnabled
                      ? isXButton
                        ? 'bg-[#ec4899]/15 border-[#ec4899]/50'
                        : 'bg-[#facc15]/15 border-[#facc15]/50'
                      : 'bg-[#171717] border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Volume2
                      className={`w-5 h-5 shrink-0 ${
                        loudnessLevelingEnabled
                          ? isXButton
                            ? 'text-[#f472b6]'
                            : 'text-[#facc15]'
                          : 'text-neutral-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-black uppercase tracking-tight text-white">
                        Volume Leveling
                      </p>
                      <p className="text-[11px] text-neutral-400 leading-snug">
                        Matches quiet 2011 archive mics to modern loudness
                      </p>
                    </div>
                  </div>
                  <span
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                      loudnessLevelingEnabled
                        ? isXButton
                          ? 'bg-[#ec4899] justify-end'
                          : 'bg-[#facc15] justify-end'
                        : 'bg-neutral-700 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow" />
                  </span>
                </button>

                {/* Voice Boost */}
                <button
                  type="button"
                  onClick={toggleVoiceBoost}
                  className={`w-full min-h-[58px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    voiceBoostEnabled
                      ? isXButton
                        ? 'bg-[#ec4899]/15 border-[#ec4899]/50'
                        : 'bg-[#facc15]/15 border-[#facc15]/50'
                      : 'bg-[#171717] border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Mic
                      className={`w-5 h-5 shrink-0 ${
                        voiceBoostEnabled
                          ? isXButton
                            ? 'text-[#f472b6]'
                            : 'text-[#facc15]'
                          : 'text-neutral-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-black uppercase tracking-tight text-white">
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
                          ? 'bg-[#ec4899] justify-end'
                          : 'bg-[#facc15] justify-end'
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
                  className={`w-full min-h-[58px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    trimSilenceEnabled
                      ? isXButton
                        ? 'bg-[#ec4899]/15 border-[#ec4899]/50'
                        : 'bg-[#facc15]/15 border-[#facc15]/50'
                      : 'bg-[#171717] border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Scissors
                      className={`w-5 h-5 shrink-0 ${
                        trimSilenceEnabled
                          ? isXButton
                            ? 'text-[#f472b6]'
                            : 'text-[#facc15]'
                          : 'text-neutral-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-black uppercase tracking-tight text-white flex items-center gap-2">
                        <span>Trim Silence</span>
                        {trimSilenceEnabled && isTrimmingSilence && (
                          <span className="text-[10px] font-mono text-[#facc15]">
                            · Skipping gap
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-neutral-400 leading-snug">
                        Smoothly tightens dead air without rushing punchlines
                      </p>
                    </div>
                  </div>
                  <span
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                      trimSilenceEnabled
                        ? isXButton
                          ? 'bg-[#ec4899] justify-end'
                          : 'bg-[#facc15] justify-end'
                        : 'bg-neutral-700 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow" />
                  </span>
                </button>
              </div>

              {/* 2. Per-Show Speed Selector */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-mono uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                    <Gauge className="w-3.5 h-3.5" />
                    <span>Playback Speed</span>
                  </p>
                  <span className="text-[11px] font-mono text-neutral-400">
                    Saved for {isXButton ? 'The X Button' : 'Comedy Button'}
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {SPEED_PRESETS.map((speed) => {
                    const active = Math.abs(playbackRate - speed) < 0.01;
                    return (
                      <button
                        key={speed}
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          setPlaybackRate(speed, activeShowId);
                        }}
                        className={`min-h-[44px] rounded-xl text-xs font-mono font-bold transition-colors cursor-pointer ${
                          active
                            ? isXButton
                              ? 'bg-[#ec4899] text-white'
                              : 'bg-[#facc15] text-black'
                            : 'bg-[#171717] text-neutral-300 hover:bg-[#222] border border-white/10'
                        }`}
                      >
                        {speed}x
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Sleep Timer */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-mono uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                    <Moon className="w-3.5 h-3.5" />
                    <span>Sleep Timer</span>
                  </p>
                  {sleepTimerRemaining !== null && (
                    <span className="text-[11px] font-mono font-bold text-[#facc15]">
                      {formatTimerRemaining(sleepTimerRemaining)} remaining
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {SLEEP_PRESETS.map((preset) => {
                    const active = sleepTimerMinutes === preset.value;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          setSleepTimer(preset.value);
                        }}
                        className={`min-h-[44px] rounded-xl text-xs font-mono font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-black'
                            : 'bg-[#171717] text-neutral-300 hover:bg-[#222] border border-white/10'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4. Quick Jump to Offline & Auto-Download Settings */}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onClose();
                  openStorageModal();
                }}
                className="w-full min-h-[52px] px-4 py-3 rounded-2xl bg-[#171717] hover:bg-[#1f1f1f] border border-white/10 flex items-center justify-between gap-3 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <HardDriveDownload className="w-4 h-4 text-neutral-300" />
                  <span className="text-xs font-bold text-white">
                    Offline Downloads & Smart Auto-Download
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-neutral-400" />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
