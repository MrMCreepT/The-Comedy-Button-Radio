import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Radio,
  Library,
  Shuffle,
  ExternalLink,
  Shirt,
  Globe,
  Headphones,
  Heart,
  MessageSquare,
  Sparkles,
  BarChart3,
  Tv,
  HardDrive,
  Search,
  Settings
} from 'lucide-react';
import { ComedyButtonLogo } from './ComedyButtonLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { useAudio } from '../context/AudioContext';
import { OFFICIAL_LINKS, PodcastLink } from '../data/links';
import { triggerHaptic } from '../utils/haptics';

interface NavbarProps {
  activeTab: 'stream' | 'archive';
  setActiveTab: (tab: 'stream' | 'archive') => void;
  onPlayTrueRandom?: () => void;
  onOpenThemeIntro?: () => void;
  totalEpisodes: number;
}

const renderDropdownIcon = (iconName: PodcastLink['iconName']) => {
  switch (iconName) {
    case 'Globe':
      return <Globe className="w-4 h-4 text-[#ef4444]" />;
    case 'Shirt':
      return <Shirt className="w-4 h-4 text-[#facc15]" />;
    case 'ApplePodcast':
      return <Headphones className="w-4 h-4 text-white" />;
    case 'Spotify':
      return <Radio className="w-4 h-4 text-[#facc15]" />;
    case 'Patreon':
      return <Heart className="w-4 h-4 text-[#ef4444]" />;
    case 'Discord':
      return <MessageSquare className="w-4 h-4 text-white" />;
    default:
      return <ExternalLink className="w-4 h-4 text-white" />;
  }
};

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  onPlayTrueRandom,
  onOpenThemeIntro,
  totalEpisodes,
}) => {
  const { openStatsModal, openCastReceiver, openStorageModal } = useAudio();
  const [linksOpen, setLinksOpen] = useState(false);
  const linksRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (linksRef.current && !linksRef.current.contains(event.target as Node)) {
        setLinksOpen(false);
      }
    };
    if (linksOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [linksOpen]);

  return (
    <header className="sticky top-0 z-40 bg-[#0a0a0a]/95 backdrop-blur-xl border-b border-white/10 text-white select-none">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3">
        <div className="flex items-center justify-between gap-3 sm:gap-6">
          {/* Zone 1: Official 3D Wordmark Logo */}
          <div
            className="flex items-center cursor-pointer shrink-0 transition-transform duration-75 active:scale-95"
            onClick={() => {
              triggerHaptic(8);
              setActiveTab('stream');
            }}
          >
            <ComedyButtonLogo size="md" />
          </div>

          {/* Zone 2: Neo-Brutalist High-Contrast Segmented Switcher */}
          <div className="flex items-center bg-[#141414] border border-white/10 rounded-full p-1 shadow-inner">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                setActiveTab('stream');
              }}
              className={`px-3.5 sm:px-5 py-1.5 rounded-full font-heading font-black text-xs uppercase tracking-tight transition-transform duration-75 active:scale-95 flex items-center gap-2 cursor-pointer ${
                activeTab === 'stream'
                  ? 'bg-[#ef4444] text-white shadow-md'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  activeTab === 'stream' ? 'bg-white animate-pulse' : 'bg-[#ef4444]'
                }`}
              />
              <span>Live Radio</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                setActiveTab('archive');
              }}
              className={`px-3.5 sm:px-5 py-1.5 rounded-full font-heading font-black text-xs uppercase tracking-tight transition-transform duration-75 active:scale-95 flex items-center gap-2 cursor-pointer ${
                activeTab === 'archive'
                  ? 'bg-white text-black shadow-md'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Library className="w-3.5 h-3.5" />
              <span>Vault</span>
              <span
                className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full ${
                  activeTab === 'archive' ? 'bg-black text-white' : 'bg-white/10 text-neutral-300'
                }`}
              >
                {totalEpisodes || '560+'}
              </span>
            </button>
          </div>

          {/* Zone 3: Quick Action Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Quick Search Button */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                setActiveTab('archive');
              }}
              className="p-2 sm:px-3 sm:py-2 rounded-full bg-[#141414] hover:bg-[#202020] border border-white/10 text-white transition-transform duration-75 active:scale-95 cursor-pointer flex items-center gap-1.5"
              title="Search Vault"
              aria-label="Search Vault"
            >
              <Search className="w-4 h-4 text-white" />
              <span className="hidden md:inline text-xs font-heading font-bold">Search</span>
            </button>

            {/* Random Episode Shuffle Dice (Arcade Yellow pop) */}
            {onPlayTrueRandom && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  onPlayTrueRandom();
                }}
                className="p-2 sm:px-3 sm:py-2 rounded-full bg-[#facc15] hover:bg-[#eab308] text-black font-heading font-black transition-transform duration-75 active:scale-95 cursor-pointer flex items-center gap-1.5 shadow-[0_2px_10px_rgba(250,204,21,0.25)]"
                title="Play True Random Episode"
                aria-label="Play Random Episode"
              >
                <Shuffle className="w-4 h-4 stroke-[2.8]" />
                <span className="hidden md:inline text-xs font-black">Shuffle</span>
              </button>
            )}

            {/* Links & Channels Menu */}
            <div className="relative" ref={linksRef}>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setLinksOpen(!linksOpen);
                }}
                className={`p-2 rounded-full border transition-transform duration-75 active:scale-95 cursor-pointer ${
                  linksOpen
                    ? 'bg-white text-black border-white'
                    : 'bg-[#141414] hover:bg-[#202020] border-white/10 text-white'
                }`}
                title="Official Links & Settings"
                aria-label="Official Links and Settings"
              >
                <Settings className="w-4 h-4" />
              </button>

              {/* Neo-Brutalist Channels Menu */}
              <AnimatePresence>
                {linksOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.1 }}
                    className="absolute right-0 mt-2 w-72 sm:w-80 rounded-2xl bg-[#141414] border border-white/15 shadow-[0_12px_40px_rgba(0,0,0,0.85)] p-3 z-50 space-y-1.5"
                  >
                    <div className="px-3 py-1.5 border-b border-white/10 flex items-center justify-between">
                      <span className="font-heading font-black text-xs uppercase tracking-tight text-white">
                        THE BUTTON NETWORK
                      </span>
                      <span className="text-[10px] font-mono text-[#facc15] uppercase font-bold">OFFICIAL</span>
                    </div>

                    <div className="space-y-1 pt-1 max-h-60 overflow-y-auto">
                      {OFFICIAL_LINKS.map((link) => (
                        <a
                          key={link.id}
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => setLinksOpen(false)}
                          className={`flex items-center gap-3 p-2.5 rounded-xl transition-colors group ${
                            link.highlight
                              ? 'bg-[#facc15]/10 hover:bg-[#facc15]/20 border border-[#facc15]/30 text-white'
                              : 'hover:bg-white/5 border border-transparent text-neutral-200'
                          }`}
                        >
                          <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border border-white/10 bg-black">
                            {renderDropdownIcon(link.iconName)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-white truncate">
                                {link.name}
                              </span>
                              {link.badge && (
                                <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-[#facc15] text-black font-black uppercase">
                                  {link.badge}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-neutral-400 truncate">
                              {link.description}
                            </p>
                          </div>
                          <ExternalLink className="w-3.5 h-3.5 text-neutral-500 group-hover:text-white shrink-0" />
                        </a>
                      ))}
                    </div>

                    {/* Tools */}
                    <div className="pt-2 border-t border-white/10 mt-1 flex flex-col gap-1">
                      {onOpenThemeIntro && (
                        <button
                          type="button"
                          onClick={() => {
                            setLinksOpen(false);
                            onOpenThemeIntro();
                          }}
                          className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/5 text-left cursor-pointer transition-colors w-full"
                        >
                          <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-[#ef4444]/20 text-[#ef4444]">
                            <Sparkles className="w-4 h-4" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <span className="text-xs font-bold text-white block truncate">
                              Show Intro & Theme Song
                            </span>
                            <span className="text-[10px] text-neutral-400 block truncate">
                              Host roll call animation
                            </span>
                          </div>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setLinksOpen(false);
                          openStatsModal();
                        }}
                        className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/5 text-left cursor-pointer transition-colors w-full"
                      >
                        <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-white/10 text-white">
                          <BarChart3 className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="text-xs font-bold text-white block truncate">Listening Stats</span>
                          <span className="text-[10px] text-neutral-400 block truncate">Hours & era breakdown</span>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setLinksOpen(false);
                          openStorageModal();
                        }}
                        className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/5 text-left cursor-pointer transition-colors w-full"
                      >
                        <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-white/10 text-white">
                          <HardDrive className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="text-xs font-bold text-white block truncate">Offline Storage</span>
                          <span className="text-[10px] text-neutral-400 block truncate">Manage cached episodes</span>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setLinksOpen(false);
                          openCastReceiver();
                        }}
                        className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/5 text-left cursor-pointer transition-colors w-full"
                      >
                        <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-white/10 text-white">
                          <Tv className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="text-xs font-bold text-white block truncate">TV Ambient Receiver</span>
                          <span className="text-[10px] text-neutral-400 block truncate">Fullscreen TV theater display</span>
                        </div>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* PWA Install Button */}
            <PWAInstallButton />
          </div>
        </div>
      </div>
    </header>
  );
};
