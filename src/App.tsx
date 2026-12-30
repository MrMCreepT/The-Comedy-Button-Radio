import React, { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { SLIDE_TRANSITION } from './components/MotionPrimitives';
import { AudioProvider, useAudio } from './context/AudioContext';
import { CastProvider, useCast } from './context/CastContext';
import { ThemeProvider } from './context/ThemeContext';
import { Episode, PodcastMeta } from './types';
import { getPodcastInfo, getEpisodes } from './services/api';
import { pickTrueRandom } from './utils/trueRandom';
import { EpisodeArchive } from './components/EpisodeArchive';
import { RadioStreamStation } from './components/RadioStreamStation';
import { FullMediaPlayerScreen } from './components/FullMediaPlayerScreen';
import { BottomNavDock, ActiveTab } from './components/BottomNavDock';
import { FloatingMiniPlayer } from './components/FloatingMiniPlayer';
import { UpNextQueueSheet } from './components/UpNextQueueSheet';
import { AudioStudioSheet } from './components/AudioStudioSheet';
import { ThemeIntroModal } from './components/ThemeIntroModal';
import { PWABanner } from './components/PWABanner';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';

// Code-split heavy modal dialogues for near-instant cold load
const EpisodeModal = lazy(() =>
  import('./components/EpisodeModal').then((m) => ({ default: m.EpisodeModal }))
);
const CastModal = lazy(() =>
  import('./components/CastModal').then((m) => ({ default: m.CastModal }))
);
const ListeningStatsModal = lazy(() =>
  import('./components/ListeningStatsModal').then((m) => ({ default: m.ListeningStatsModal }))
);
const CastReceiverScreen = lazy(() =>
  import('./components/CastReceiverScreen').then((m) => ({ default: m.CastReceiverScreen }))
);
import { StorageManagerModal } from './components/StorageManagerModal';

function AppContent() {
  const {
    playEpisode,
    startLiveRadio,
    setCrossfadeGain,
    currentEpisode,
    isPlaying,
    setPlaylist,
    isStatsModalOpen,
    closeStatsModal,
    isCastReceiverOpen,
    closeCastReceiver,
    isStorageModalOpen,
    closeStorageModal
  } = useAudio();

  const { isCastModalOpen } = useCast();

  // Navigation: 'radio' (Live Radio), 'archive' (Archive), 'player' (Full Player Bottom Sheet)
  const [activeTab, setActiveTab] = useState<ActiveTab>('radio');
  const [browseTab, setBrowseTab] = useState<'radio' | 'archive'>('radio');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);

  const handleSelectTab = useCallback((next: ActiveTab) => {
    if (next === 'radio' || next === 'archive') {
      setBrowseTab((prev) => {
        if (prev !== next) {
          setTabDirection(next === 'archive' ? 1 : -1);
        }
        return next;
      });
    }
    setActiveTab(next);
  }, []);

  // Opening Theme Intro Modal (skipped automatically if opening a shared ?ep=... timestamp deep-link)
  const [showThemeIntro, setShowThemeIntro] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('ep')) return false;
      return localStorage.getItem('cb_skip_theme_intro') !== 'true';
    } catch {
      return true;
    }
  });

  // Up Next Queue / Saved Moments drawer & Audio Studio mastering sheet
  const [isQueueSheetOpen, setIsQueueSheetOpen] = useState(false);
  const [queueSheetInitialTab, setQueueSheetInitialTab] = useState<'queue' | 'moments'>('queue');
  const [isAudioStudioOpen, setIsAudioStudioOpen] = useState(false);

  const openQueueSheet = useCallback((tab: 'queue' | 'moments' = 'queue') => {
    setQueueSheetInitialTab(tab);
    setIsQueueSheetOpen(true);
  }, []);

  const deepLinkHandledRef = useRef(false);

  const [meta, setMeta] = useState<PodcastMeta | null>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);

  const loadShowData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [metaData, epData] = await Promise.all([
        getPodcastInfo(),
        getEpisodes()
      ]);
      setMeta(metaData);
      setEpisodes(epData.episodes);
      setPlaylist(epData.episodes);
    } catch (err: any) {
      console.error('Failed to load podcast data:', err);
      setError(err.message || 'Failed to fetch The Comedy Button feed');
    } finally {
      setLoading(false);
    }
  }, [setPlaylist]);

  useEffect(() => {
    loadShowData();
  }, [loadShowData]);

  // Startup deep-link parser: ?ep=<episodeId>&t=<seconds>
  useEffect(() => {
    if (deepLinkHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const epId = params.get('ep');
    if (!epId) {
      deepLinkHandledRef.current = true;
      return;
    }

    const matched = episodes.find((e) => e.id === epId);
    if (!matched) return;

    deepLinkHandledRef.current = true;
    const timestamp = Math.max(0, parseInt(params.get('t') || '0', 10) || 0);
    setShowThemeIntro(false);
    playEpisode(matched, timestamp, 'archive');
    setActiveTab('player');
  }, [episodes, playEpisode]);

  const handlePlayTrueRandom = () => {
    if (episodes.length === 0) return;
    const chosen = pickTrueRandom(episodes);
    if (chosen) {
      playEpisode(chosen, 0, 'archive');
      setActiveTab('player');
    }
  };

  const showDockedMiniPlayer = Boolean(currentEpisode) && activeTab !== 'player' && !showThemeIntro;

  return (
    <div className="min-h-screen bg-black text-white flex flex-col selection:bg-[#FACC15] selection:text-black font-sans antialiased relative overflow-x-hidden w-full">
      {/* Main Content Area with clean bottom clearance for docked tab bar + mini-player */}
      <main
        className={`flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 ${
          showDockedMiniPlayer
            ? 'pb-[calc(148px+env(safe-area-inset-bottom))]'
            : 'pb-[calc(88px+env(safe-area-inset-bottom))]'
        }`}
      >
        <AnimatePresence mode="wait" initial={false} custom={tabDirection}>
          <motion.div
            key={browseTab}
            custom={tabDirection}
            initial={{ opacity: 0, x: tabDirection * 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: tabDirection * -20 }}
            transition={SLIDE_TRANSITION}
            className="will-change-transform"
          >
            {error ? (
              <div className="my-12 p-6 max-w-md mx-auto rounded-2xl bg-black border border-[#1F1F22] text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-[#FACC15]/15 text-[#FACC15] flex items-center justify-center mx-auto">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <h2 className="font-bold text-lg text-white tracking-tight">
                  Broadcast Feed Disconnected
                </h2>
                <p className="text-xs text-neutral-400 leading-relaxed">{error}</p>
                <button
                  onClick={() => loadShowData()}
                  className="px-5 py-2.5 min-h-[44px] bg-[#FACC15] text-black font-bold text-xs rounded-full flex items-center gap-2 mx-auto transition-transform duration-75 active:scale-95 cursor-pointer hover:bg-[#EAB308]"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry</span>
                </button>
              </div>
            ) : browseTab === 'radio' ? (
              <RadioStreamStation
                meta={meta}
                episodes={episodes}
                onOpenEpisode={(ep) => setSelectedEpisode(ep)}
                onOpenPlayer={() => handleSelectTab('player')}
                onOpenSearch={() => handleSelectTab('archive')}
                onOpenIntro={() => setShowThemeIntro(true)}
                onOpenQueueSheet={(tab) => openQueueSheet(tab)}
              />
            ) : (
              <EpisodeArchive
                episodes={episodes}
                meta={meta}
                loading={loading}
                onOpenEpisode={(ep) => setSelectedEpisode(ep)}
                onPlayTrueRandom={handlePlayTrueRandom}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Spring-Driven Full-Screen Player Bottom Sheet Overlay */}
      <AnimatePresence>
        {activeTab === 'player' && (
          <FullMediaPlayerScreen
            key="full-player-sheet"
            onBack={() => handleSelectTab(browseTab)}
            onOpenNotes={(ep) => setSelectedEpisode(ep)}
            onOpenQueue={(tab) => openQueueSheet(tab || 'queue')}
            onOpenAudioStudio={() => setIsAudioStudioOpen(true)}
          />
        )}
      </AnimatePresence>

      {/* Persistent Docked Mini-Player when browsing Radio / Archive */}
      <FloatingMiniPlayer
        visible={activeTab !== 'player' && !showThemeIntro}
        onExpandPlayer={() => handleSelectTab('player')}
        onOpenQueue={() => openQueueSheet('queue')}
      />

      {/* Edge-to-Edge Docked Bottom Tab Bar */}
      <BottomNavDock
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onPlayShuffle={handlePlayTrueRandom}
        isPlaying={isPlaying}
        hasTrack={Boolean(currentEpisode)}
      />

      {/* Up Next Queue & Greatest Hits Bottom Sheet */}
      <UpNextQueueSheet
        isOpen={isQueueSheetOpen}
        initialTab={queueSheetInitialTab}
        episodes={episodes}
        onClose={() => setIsQueueSheetOpen(false)}
        onJumpToPlayer={() => setActiveTab('player')}
      />

      {/* Audio Studio Mastering & Speed Sheet */}
      <AudioStudioSheet
        isOpen={isAudioStudioOpen}
        onClose={() => setIsAudioStudioOpen(false)}
      />

      {/* Code-split Modal Dialogues - Rendered on-demand */}
      {selectedEpisode && (
        <Suspense fallback={null}>
          <EpisodeModal
            episode={selectedEpisode}
            onClose={() => setSelectedEpisode(null)}
          />
        </Suspense>
      )}

      {isCastModalOpen && (
        <Suspense fallback={null}>
          <CastModal />
        </Suspense>
      )}

      {isStatsModalOpen && (
        <Suspense fallback={null}>
          <ListeningStatsModal
            isOpen={isStatsModalOpen}
            onClose={closeStatsModal}
          />
        </Suspense>
      )}

      {isCastReceiverOpen && (
        <Suspense fallback={null}>
          <CastReceiverScreen
            isOpen={isCastReceiverOpen}
            onClose={closeCastReceiver}
          />
        </Suspense>
      )}

      {isStorageModalOpen && (
        <Suspense fallback={null}>
          <StorageManagerModal
            isOpen={isStorageModalOpen}
            onClose={closeStorageModal}
          />
        </Suspense>
      )}

      {/* Opening Theme Intro Modal */}
      <ThemeIntroModal
        isOpen={showThemeIntro}
        onClose={() => setShowThemeIntro(false)}
        onEnterBroadcast={() => {
          setCrossfadeGain(1);
          startLiveRadio('comedy-button', { initialGain: 1 });
        }}
        onStartBroadcastFadeIn={() => {
          startLiveRadio('comedy-button', { initialGain: 0.01 });
        }}
        onBroadcastFadeProgress={setCrossfadeGain}
      />

      {/* Ambient Mobile PWA Install Banner */}
      <PWABanner />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary
      fallbackTitle="The Comedy Button Player"
      fallbackMessage="An unexpected issue occurred. Click reload to refresh."
    >
      <MotionConfig reducedMotion="user">
        <ThemeProvider>
          <AudioProvider>
            <CastProvider>
              <AppContent />
            </CastProvider>
          </AudioProvider>
        </ThemeProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
