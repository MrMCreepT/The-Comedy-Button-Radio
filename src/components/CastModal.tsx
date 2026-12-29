import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useCast } from '../context/CastContext';
import { useAudio } from '../context/AudioContext';
import { getArtworkUrl } from '../utils/assets';
import { stripShowPrefix } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import {
  SPRING_PILL,
  SPRING_SHEET,
  SPRING_TAP,
} from './MotionPrimitives';
import {
  Cast,
  Airplay,
  Speaker,
  X,
  PowerOff,
  ChevronRight,
  Tv,
  Users,
  Hash,
  Palette,
} from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';

export const CastModal: React.FC = () => {
  const {
    isCastModalOpen,
    closeCastModal,
    isCasting,
    castDeviceName,
    castType,
    displayOptions,
    setDisplayOptions,
    triggerGoogleCast,
    triggerAirPlay,
    triggerRemotePlayback,
    endCast,
  } = useCast();

  const { currentEpisode, playMode, currentTime, duration } = useAudio();
  const [activeTab, setActiveTab] = useState<'devices' | 'appearance'>('devices');

  const modalRef = useModalA11y<HTMLDivElement>({
    isOpen: isCastModalOpen,
    onClose: closeCastModal,
  });

  const artwork = currentEpisode ? getArtworkUrl(currentEpisode.imageUrl) : '';
  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  return (
    <AnimatePresence>
      {isCastModalOpen && (
        <motion.div
          data-no-swipe="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[75] flex items-end justify-center bg-black/75 backdrop-blur-sm"
          onClick={closeCastModal}
        >
          <motion.div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cast-modal-title"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={SPRING_SHEET}
            className="w-full max-w-xl bg-[#0B0B0C] border-t sm:border-x border-[#242426] rounded-t-2xl text-white flex flex-col max-h-[88vh] overflow-hidden will-change-transform"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Subtle Drag Handle */}
            <div className="pt-3 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1 rounded-full bg-white/20" />
            </div>

            {/* Clean Minimal Header */}
            <div className="px-5 pt-2 pb-3.5 border-b border-[#242426] flex items-center justify-between gap-3 shrink-0">
              <h3 id="cast-modal-title" className="text-base font-bold tracking-tight text-white">
                Audio Output
              </h3>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TAP}
                onClick={closeCastModal}
                className="w-9 h-9 rounded-full bg-[#141416] border border-[#242426] hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Close audio output sheet"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 pb-[calc(24px+env(safe-area-inset-bottom))] space-y-4">
              {/* Segmented Control: Connect Device | TV Appearance */}
              <div
                role="tablist"
                aria-label="Audio Output Tabs"
                className="relative grid grid-cols-2 p-1 rounded-xl bg-[#141416] border border-[#242426]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'devices'}
                  onClick={() => {
                    triggerHaptic(8);
                    setActiveTab('devices');
                  }}
                  className={`relative z-10 min-h-[38px] px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === 'devices'
                      ? 'text-black'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {activeTab === 'devices' && (
                    <motion.span
                      layoutId="cast-sheet-tab-pill"
                      transition={SPRING_PILL}
                      className="absolute inset-0 rounded-lg bg-[#FACC15] -z-10 will-change-transform"
                    />
                  )}
                  <Cast className="w-3.5 h-3.5" />
                  <span>Connect Device</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'appearance'}
                  onClick={() => {
                    triggerHaptic(8);
                    setActiveTab('appearance');
                  }}
                  className={`relative z-10 min-h-[38px] px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === 'appearance'
                      ? 'text-black'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {activeTab === 'appearance' && (
                    <motion.span
                      layoutId="cast-sheet-tab-pill"
                      transition={SPRING_PILL}
                      className="absolute inset-0 rounded-lg bg-[#FACC15] -z-10 will-change-transform"
                    />
                  )}
                  <Tv className="w-3.5 h-3.5" />
                  <span>TV Appearance</span>
                </button>
              </div>

              {activeTab === 'devices' ? (
                <div className="space-y-4">
                  {/* Active Connection Banner (only when actively casting) */}
                  {isCasting && (
                    <div className="p-3.5 rounded-xl bg-[#141416] border border-[#FACC15]/40 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-[#FACC15] shrink-0" />
                          <span className="text-xs font-semibold text-[#FACC15]">
                            Connected · {castType === 'google-cast' ? 'Google Cast' : castType === 'airplay' ? 'AirPlay' : 'Remote'}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-white truncate mt-0.5">
                          {castDeviceName || 'External Speaker'}
                        </p>
                      </div>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        transition={SPRING_TAP}
                        onClick={() => {
                          triggerHaptic(10);
                          endCast();
                        }}
                        className="min-h-[38px] px-3.5 rounded-lg bg-[#202024] hover:bg-[#2A2A30] border border-[#242426] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                      >
                        <PowerOff className="w-3.5 h-3.5 text-neutral-300" />
                        <span>Disconnect</span>
                      </motion.button>
                    </div>
                  )}

                  {/* Flat Grouped Vertical Output List */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-neutral-400 px-0.5">
                      Select Output Device
                    </p>

                    <div className="rounded-xl bg-[#141416] border border-[#242426] divide-y divide-[#242426] overflow-hidden">
                      {/* Google Cast / Chromecast */}
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.985 }}
                        transition={SPRING_TAP}
                        onClick={() => {
                          triggerHaptic(8);
                          triggerGoogleCast();
                        }}
                        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#1A1A1E] active:bg-[#1E1E22] transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Cast
                            className={`w-5 h-5 shrink-0 ${
                              isCasting && castType === 'google-cast'
                                ? 'text-[#FACC15]'
                                : 'text-neutral-300'
                            }`}
                          />
                          <div className="min-w-0">
                            <h4 className="text-sm font-semibold text-white flex items-center gap-2 truncate">
                              <span>Google Cast</span>
                              {isCasting && castType === 'google-cast' && (
                                <span className="w-2 h-2 rounded-full bg-[#FACC15] shrink-0" />
                              )}
                            </h4>
                            <p className="text-xs text-neutral-400 truncate">
                              Nest Audio, Chromecast, Smart TVs
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold shrink-0 text-neutral-300">
                          <span className={isCasting && castType === 'google-cast' ? 'text-[#FACC15]' : ''}>
                            {isCasting && castType === 'google-cast' ? 'Active' : 'Connect'}
                          </span>
                          <ChevronRight className="w-4 h-4 text-neutral-500" />
                        </span>
                      </motion.button>

                      {/* Apple AirPlay */}
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.985 }}
                        transition={SPRING_TAP}
                        onClick={() => {
                          triggerHaptic(8);
                          triggerAirPlay();
                        }}
                        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#1A1A1E] active:bg-[#1E1E22] transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Airplay
                            className={`w-5 h-5 shrink-0 ${
                              isCasting && castType === 'airplay'
                                ? 'text-[#FACC15]'
                                : 'text-neutral-300'
                            }`}
                          />
                          <div className="min-w-0">
                            <h4 className="text-sm font-semibold text-white flex items-center gap-2 truncate">
                              <span>Apple AirPlay</span>
                              {isCasting && castType === 'airplay' && (
                                <span className="w-2 h-2 rounded-full bg-[#FACC15] shrink-0" />
                              )}
                            </h4>
                            <p className="text-xs text-neutral-400 truncate">
                              HomePod, Apple TV, Sonos, Mac
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold shrink-0 text-neutral-300">
                          <span className={isCasting && castType === 'airplay' ? 'text-[#FACC15]' : ''}>
                            {isCasting && castType === 'airplay' ? 'Active' : 'Connect'}
                          </span>
                          <ChevronRight className="w-4 h-4 text-neutral-500" />
                        </span>
                      </motion.button>

                      {/* Bluetooth & Remote Audio */}
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.985 }}
                        transition={SPRING_TAP}
                        onClick={() => {
                          triggerHaptic(8);
                          triggerRemotePlayback();
                        }}
                        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#1A1A1E] active:bg-[#1E1E22] transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Speaker
                            className={`w-5 h-5 shrink-0 ${
                              isCasting && castType === 'remote-playback'
                                ? 'text-[#FACC15]'
                                : 'text-neutral-300'
                            }`}
                          />
                          <div className="min-w-0">
                            <h4 className="text-sm font-semibold text-white flex items-center gap-2 truncate">
                              <span>Bluetooth & Remote Audio</span>
                              {isCasting && castType === 'remote-playback' && (
                                <span className="w-2 h-2 rounded-full bg-[#FACC15] shrink-0" />
                              )}
                            </h4>
                            <p className="text-xs text-neutral-400 truncate">
                              Headphones, car audio, system output
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold shrink-0 text-neutral-300">
                          <span className={isCasting && castType === 'remote-playback' ? 'text-[#FACC15]' : ''}>
                            {isCasting && castType === 'remote-playback' ? 'Active' : 'Switch'}
                          </span>
                          <ChevronRight className="w-4 h-4 text-neutral-500" />
                        </span>
                      </motion.button>
                    </div>
                  </div>

                  {/* Plain Muted Footnote (no box, no border) */}
                  <p className="text-[11px] text-neutral-500 leading-relaxed px-0.5">
                    Make sure your speakers or Chromecast are powered on and connected to the same Wi-Fi network as this device.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Simulated 16:9 TV Preview */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-xs font-semibold text-neutral-400">
                        TV Preview
                      </span>
                      <span className="text-[11px] font-semibold text-[#FACC15]">
                        Google Cast Receiver
                      </span>
                    </div>

                    <div className="relative aspect-video w-full rounded-xl overflow-hidden border border-[#242426] bg-[#141416] flex flex-col justify-between p-4">
                      {artwork && (
                        <div
                          className="absolute inset-0 bg-cover bg-center filter blur-xl scale-125 opacity-30"
                          style={{ backgroundImage: `url(${artwork})` }}
                        />
                      )}

                      <div
                        className={`absolute inset-0 pointer-events-none transition-colors duration-300 ${
                          displayOptions.backdropTheme === 'crimson'
                            ? 'bg-gradient-to-t from-black via-neutral-900/60 to-black/80'
                            : displayOptions.backdropTheme === 'glass'
                            ? 'bg-gradient-to-t from-black/80 via-neutral-900/40 to-black/85'
                            : 'bg-black/85'
                        }`}
                      />

                      <div className="relative z-10 flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#FACC15]" />
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#FACC15]">
                            {playMode === 'radio' ? 'Live On Air' : 'Now Playing'}
                          </span>
                        </div>
                        <span className="text-[10px] font-medium text-neutral-400">
                          The Comedy Button
                        </span>
                      </div>

                      <div className="relative z-10 flex items-center gap-3.5 my-auto">
                        {artwork && (
                          <img
                            src={artwork}
                            alt="TV Preview"
                            className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-white/15 shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs sm:text-sm font-bold text-white line-clamp-1">
                            {currentEpisode ? stripShowPrefix(currentEpisode.title) : 'The Comedy Button'}
                          </h4>
                          <p className="text-[11px] text-neutral-300 line-clamp-1 mt-0.5">
                            {[
                              displayOptions.showEpisodeNumber && currentEpisode?.episodeNumber
                                ? `Episode ${currentEpisode.episodeNumber}`
                                : 'The Comedy Button',
                              displayOptions.showHosts
                                ? 'Brian, Scott, Ryan, Max'
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                      </div>

                      <div className="relative z-10">
                        <div className="w-full h-1 bg-white/20 rounded-full overflow-hidden">
                          <div
                            className="h-full w-full origin-left bg-[#FACC15] rounded-full transition-transform duration-200"
                            style={{ transform: `scaleX(${progressRatio})` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Grouped On-Screen Display Options */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-neutral-400 px-0.5">
                      On-Screen Information
                    </p>

                    <div className="rounded-xl bg-[#141416] border border-[#242426] divide-y divide-[#242426] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          setDisplayOptions({ showHosts: !displayOptions.showHosts });
                        }}
                        className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#1A1A1E] transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Users className="w-4 h-4 text-neutral-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white">Show Host Names</p>
                            <p className="text-[11px] text-neutral-400 truncate">
                              Brian, Scott, Ryan, Max
                            </p>
                          </div>
                        </div>
                        <span
                          className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                            displayOptions.showHosts ? 'bg-[#FACC15] justify-end' : 'bg-neutral-700 justify-start'
                          }`}
                        >
                          <span className="w-5 h-5 rounded-full bg-white shadow" />
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          setDisplayOptions({ showEpisodeNumber: !displayOptions.showEpisodeNumber });
                        }}
                        className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#1A1A1E] transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Hash className="w-4 h-4 text-neutral-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white">Show Episode Number</p>
                            <p className="text-[11px] text-neutral-400 truncate">
                              Display episode number on TV
                            </p>
                          </div>
                        </div>
                        <span
                          className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                            displayOptions.showEpisodeNumber ? 'bg-[#FACC15] justify-end' : 'bg-neutral-700 justify-start'
                          }`}
                        >
                          <span className="w-5 h-5 rounded-full bg-white shadow" />
                        </span>
                      </button>

                      <div className="px-4 py-3 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <Palette className="w-4 h-4 text-neutral-400" />
                          <p className="text-xs font-semibold text-white">Backdrop Theme</p>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(['dark', 'glass', 'crimson'] as const).map((theme) => (
                            <motion.button
                              key={theme}
                              type="button"
                              whileTap={{ scale: 0.96 }}
                              transition={SPRING_TAP}
                              onClick={() => {
                                triggerHaptic(8);
                                setDisplayOptions({ backdropTheme: theme });
                              }}
                              className={`min-h-[36px] px-2 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                                displayOptions.backdropTheme === theme
                                  ? 'bg-[#FACC15] text-black'
                                  : 'bg-[#0B0B0C] text-neutral-400 hover:text-white border border-[#242426]'
                              }`}
                            >
                              {theme}
                            </motion.button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-neutral-500 leading-relaxed px-0.5">
                    Chromecast, Nest Hub, and Apple TV render metadata and artwork transmitted by this player. Changes apply immediately.
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
