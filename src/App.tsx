import React, { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { SLIDE_TRANSITION } from './components/MotionPrimitives';
import { AudioProvider, useAudio } from './context/AudioContext';
import { CastProvider, useCast } from './context/CastContext';
import { ThemeProvider } from './context/ThemeContext';
import { Episode, PodcastMeta, ShowId } from './types';
import { getPodcastInfo, getEpisodes } from './services/api';
import { pickTrueRandom } from './utils/trueRandom';
import { EpisodeArchive } from './components/EpisodeArchive';
import { RadioStreamStation } from './components/RadioStreamStation';
import { FullMediaPlayerScreen } from './components/FullMediaPlayerScreen';
import { BottomNavDock, ActiveTab } from './components/BottomNavDock';
import { FloatingMiniPlayer } from './components/FloatingMiniPlayer';
import { UpNextQueueSheet } from './components/UpNextQueueSheet';
import { AudioStudioSheet } from './components/AudioStudioSheet';
import { ShowSwitcherBar } from './components/ShowSwitcherBar';
import { ThemeIntroModal } from './components/ThemeIntroModal';
import { PWABanner } from './components/PWABanner';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { triggerHaptic } from './utils/haptics';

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

const SHOW_ORDER: ShowId[] = ['comedy-button', 'x-button'];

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

  // Active show station: 'comedy-button' (left) <-> 'x-button' (right)
  const [activeShow, setActiveShow] = useState<ShowId>('comedy-button');
  const [swipeDirection, setSwipeDirection] = useState<1 | -1>(1);

  // Navigation: 'radio' (Explore), 'archive' (Vault), 'player' (Full Player Bottom Sheet)
  const [activeTab, setActiveTab] = useState<ActiveTab>('radio');
  const [browseTab, setBrowseTab] = useState<'radio' | 'archive'>('radio');

  const handleSelectTab = useCallback((next: ActiveTab) => {
    if (next === 'radio' || next === 'archive') {
      setBrowseTab(next);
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

  // Per-show data state so swiping between Comedy Button and X Button is instant
  const [metaByShow, setMetaByShow] = useState<Record<ShowId, PodcastMeta | null>>({
    'comedy-button': null,
    'x-button': null,
  });
  const [episodesByShow, setEpisodesByShow] = useState<Record<ShowId, Episode[]>>({
    'comedy-button': [],
    'x-button': [],
  });
  const [loadingByShow, setLoadingByShow] = useState<Record<ShowId, boolean>>({
    'comedy-button': true,
    'x-button': true,
  });
  const [errorByShow, setErrorByShow] = useState<Record<ShowId, string | null>>({
    'comedy-button': null,
    'x-button': null,
  });
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);

  // Touch swipe tracking (respecting vertical scroll & horizontal carousels)
  const touchStartRef = useRef<{ x: number; y: number; ignored: boolean } | null>(null);

  const loadShowData = useCallback(async (showId: ShowId) => {
    setLoadingByShow((prev) => ({ ...prev, [showId]: true }));
    setErrorByShow((prev) => ({ ...prev, [showId]: null }));
    try {
      const [metaData, epData] = await Promise.all([
        getPodcastInfo(showId),
        getEpisodes(undefined, undefined, undefined, undefined, undefined, showId)
      ]);
      setMetaByShow((prev) => ({ ...prev, [showId]: metaData }));
      setEpisodesByShow((prev) => ({ ...prev, [showId]: epData.episodes }));
      setPlaylist(epData.episodes, showId);
    } catch (err: any) {
      console.error(`Failed to load ${showId} podcast data:`, err);
      setErrorByShow((prev) => ({
        ...prev,
        [showId]: err.message || `Failed to fetch ${showId === 'x-button' ? 'The X Button' : 'The Comedy Button'} feed`,
      }));
    } finally {
      setLoadingByShow((prev) => ({ ...prev, [showId]: false }));
    }
  }, [setPlaylist]);

  useEffect(() => {
    loadShowData('comedy-button');
    loadShowData('x-button');
  }, [loadShowData]);

  // Startup deep-link parser: ?ep=<episodeId>&t=<seconds>&show=<showId>
  useEffect(() => {
    if (deepLinkHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const epId = params.get('ep');
    if (!epId) {
      deepLinkHandledRef.current = true;
      return;
    }

    const showParam = params.get('show');
    const targetShow: ShowId =
      showParam === 'x-button' || epId.startsWith('xb-') ? 'x-button' : 'comedy-button';
    const allLoaded = [...episodesByShow[targetShow], ...episodesByShow[targetShow === 'x-button' ? 'comedy-button' : 'x-button']];
    const matched = allLoaded.find((e) => e.id === epId);
    if (!matched) return;

    deepLinkHandledRef.current = true;
    const timestamp = Math.max(0, parseInt(params.get('t') || '0', 10) || 0);
    setActiveShow(targetShow);
    setShowThemeIntro(false);
    playEpisode(matched, timestamp, 'archive');
    setActiveTab('player');
  }, [episodesByShow, playEpisode]);

  const switchShow = useCallback((nextShow: ShowId) => {
    setActiveShow((prev) => {
      if (prev === nextShow) return prev;
      const prevIdx = SHOW_ORDER.indexOf(prev);
      const nextIdx = SHOW_ORDER.indexOf(nextShow);
      setSwipeDirection(nextIdx > prevIdx ? 1 : -1);
      return nextShow;
    });
  }, []);

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (activeTab === 'player' || e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    const ignored = Boolean(target?.closest('[data-no-swipe="true"], input, select, textarea'));
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      ignored,
    };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.ignored || activeTab === 'player' || e.changedTouches.length === 0) {
      return;
    }

    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;

    // Require clear horizontal swipe intent (>60px and dominant X axis)
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      if (dx < 0 && activeShow === 'comedy-button') {
        triggerHaptic(12);
        switchShow('x-button');
      } else if (dx > 0 && activeShow === 'x-button') {
        triggerHaptic(12);
        switchShow('comedy-button');
      }
    }
  };

  const meta = metaByShow[activeShow];
  const episodes = episodesByShow[activeShow];
  const loading = loadingByShow[activeShow];
  const error = errorByShow[activeShow];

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
    <div
      className="min-h-screen bg-[#0B0B0C] text-white flex flex-col selection:bg-[#FACC15] selection:text-black font-sans antialiased relative overflow-x-hidden w-full"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Main Content Area with clean bottom clearance for docked tab bar + mini-player */}
      <main
        className={`flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 ${
          showDockedMiniPlayer
            ? 'pb-[calc(148px+env(safe-area-inset-bottom))]'
            : 'pb-[calc(88px+env(safe-area-inset-bottom))]'
        }`}
      >
        {/* Top 2-Station Switcher Bar */}
        <ShowSwitcherBar
          activeShow={activeShow}
          onSelectShow={switchShow}
          comedyButtonCount={episodesByShow['comedy-button'].length}
          xButtonCount={episodesByShow['x-button'].length}
        />

        <AnimatePresence mode="wait" initial={false} custom={swipeDirection}>
          <motion.div
            key={`${activeShow}-${browseTab}`}
            custom={swipeDirection}
            initial={{ opacity: 0, x: swipeDirection * 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: swipeDirection * -24 }}
            transition={SLIDE_TRANSITION}
            className="will-change-transform"
          >
            {error ? (
              <div className="my-12 p-6 max-w-md mx-auto rounded-2xl bg-[#141416] border border-[#242426] text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-[#FACC15]/15 text-[#FACC15] flex items-center justify-center mx-auto">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <h2 className="font-bold text-lg text-white tracking-tight">
                  Broadcast Feed Disconnected
                </h2>
                <p className="text-xs text-neutral-400 leading-relaxed">{error}</p>
                <button
                  onClick={() => loadShowData(activeShow)}
                  className="px-5 py-2.5 min-h-[44px] bg-[#FACC15] text-black font-bold text-xs rounded-full flex items-center gap-2 mx-auto transition-transform duration-75 active:scale-95 cursor-pointer hover:bg-[#EAB308]"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry</span>
                </button>
              </div>
            ) : browseTab === 'radio' ? (
              <RadioStreamStation
                showId={activeShow}
                meta={meta}
                episodes={episodes}
                episodesByShow={episodesByShow}
                onOpenEpisode={(ep) => setSelectedEpisode(ep)}
                onOpenPlayer={() => handleSelectTab('player')}
                onOpenSearch={() => handleSelectTab('archive')}
                onOpenIntro={() => setShowThemeIntro(true)}
                onOpenQueueSheet={(tab) => openQueueSheet(tab)}
              />
            ) : (
              <EpisodeArchive
                showId={activeShow}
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
        activeShow={activeShow}
        isXButtonTrack={Boolean(
          currentEpisode && (currentEpisode.showId === 'x-button' || currentEpisode.id.startsWith('xb-'))
        )}
        onSelectTab={handleSelectTab}
        onPlayShuffle={handlePlayTrueRandom}
        isPlaying={isPlaying}
        hasTrack={Boolean(currentEpisode)}
      />

      {/* Up Next Queue & Greatest Hits Bottom Sheet */}
      <UpNextQueueSheet
        isOpen={isQueueSheetOpen}
        initialTab={queueSheetInitialTab}
        episodesByShow={episodesByShow}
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
          startLiveRadio(activeShow, { initialGain: 1 });
        }}
        onStartBroadcastFadeIn={() => {
          startLiveRadio(activeShow, { initialGain: 0.01 });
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
      fallbackTitle="The Comedy Button & X Button Player"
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
