import React, { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import {
  motion,
  AnimatePresence,
  MotionConfig,
  useMotionValue,
  animate,
} from 'motion/react';
import {
  SLIDE_TRANSITION,
  UndoToast,
  UndoToastData,
  ShuffleRollOverlay,
} from './components/MotionPrimitives';
import { AudioProvider, useAudio } from './context/AudioContext';
import { CastProvider, useCast } from './context/CastContext';
import { ThemeProvider } from './context/ThemeContext';
import { Episode, PodcastMeta } from './types';
import { getPodcastInfo, getEpisodes } from './services/api';
import { pickTrueRandom } from './utils/trueRandom';
import { stripShowPrefix } from './utils/format';
import { triggerHaptic } from './utils/haptics';
import { EpisodeArchive } from './components/EpisodeArchive';
import { RadioStreamStation } from './components/RadioStreamStation';
import { SavedLibraryView } from './components/SavedLibraryView';
import { FullMediaPlayerScreen } from './components/FullMediaPlayerScreen';
import { BottomNavDock, ActiveTab } from './components/BottomNavDock';
import { FloatingMiniPlayer } from './components/FloatingMiniPlayer';
import { UpNextQueueSheet } from './components/UpNextQueueSheet';
import { AudioStudioSheet } from './components/AudioStudioSheet';
import { ThemeIntroModal } from './components/ThemeIntroModal';
import { PWABanner } from './components/PWABanner';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StorageManagerModal } from './components/StorageManagerModal';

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

const TAB_ORDER: ActiveTab[] = ['radio', 'archive', 'saved'];

function AppContent() {
  const {
    playEpisode,
    startLiveRadio,
    setCrossfadeGain,
    currentEpisode,
    favoriteIds,
    savedMoments,
    setPlaylist,
    isStatsModalOpen,
    closeStatsModal,
    isCastReceiverOpen,
    closeCastReceiver,
    isStorageModalOpen,
    closeStorageModal,
  } = useAudio();

  const { isCastModalOpen } = useCast();

  // 3-tab bottom bar: 'radio' | 'archive' | 'saved'
  const [activeTab, setActiveTab] = useState<ActiveTab>('radio');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const [archiveSearchFocusToken, setArchiveSearchFocusToken] = useState(0);

  // Continuous 1:1 interruptible spring controller for Mini-Player <-> Now Playing morph
  const playerProgress = useMotionValue(0);
  const [isPlayerOpen, setIsPlayerOpen] = useState(false);
  const activePlayerAnimRef = useRef<ReturnType<typeof animate> | null>(null);

  const stopPlayerAnimation = useCallback(() => {
    if (activePlayerAnimRef.current) {
      activePlayerAnimRef.current.stop();
      activePlayerAnimRef.current = null;
    }
  }, []);

  const animatePlayerTo = useCallback(
    (target: 0 | 1, velocityPxPerSec: number = 0) => {
      stopPlayerAnimation();
      setIsPlayerOpen(target === 1);
      const viewportH = typeof window !== 'undefined' ? Math.max(400, window.innerHeight * 0.78) : 600;
      const normalizedVelocity = -velocityPxPerSec / viewportH;

      activePlayerAnimRef.current = animate(playerProgress, target, {
        type: 'spring',
        stiffness: 410,
        damping: 36,
        mass: 0.9,
        velocity: Number.isFinite(normalizedVelocity) ? normalizedVelocity : 0,
      });
    },
    [playerProgress, stopPlayerAnimation]
  );

  const openPlayer = useCallback(() => {
    animatePlayerTo(1);
  }, [animatePlayerTo]);

  const closePlayer = useCallback(() => {
    animatePlayerTo(0);
  }, [animatePlayerTo]);

  const handleDragProgressStart = useCallback(() => {
    stopPlayerAnimation();
  }, [stopPlayerAnimation]);

  const handleDragProgressMove = useCallback(
    (progress: number) => {
      playerProgress.set(progress);
    },
    [playerProgress]
  );

  const handleDragProgressEnd = useCallback(
    (velocityY: number, progress: number) => {
      // Throw upward fast or dragged past 42% -> snap open; otherwise snap closed
      const shouldOpen = velocityY < -420 || (velocityY <= 420 && progress >= 0.42);
      if (shouldOpen !== isPlayerOpen) {
        triggerHaptic(8);
      }
      animatePlayerTo(shouldOpen ? 1 : 0, velocityY);
    },
    [animatePlayerTo, isPlayerOpen]
  );

  const handleSelectTab = useCallback(
    (next: ActiveTab) => {
      if (isPlayerOpen) {
        closePlayer();
      }
      setActiveTab((prev) => {
        if (prev !== next) {
          setTabDirection(TAB_ORDER.indexOf(next) > TAB_ORDER.indexOf(prev) ? 1 : -1);
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
        return next;
      });
    },
    [isPlayerOpen, closePlayer]
  );

  const handleOpenArchiveSearch = useCallback(() => {
    handleSelectTab('archive');
    setArchiveSearchFocusToken((t) => t + 1);
  }, [handleSelectTab]);

  // Compact Undo Toast above mini-player
  const [undoToast, setUndoToast] = useState<UndoToastData | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, onUndo?: () => void) => {
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    setUndoToast({
      id: `${Date.now()}-${Math.random()}`,
      message,
      onUndo,
    });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
      undoTimerRef.current = null;
    }, 3400);
  }, []);

  // Brisk slot-machine Shuffle episode-number roll (#412 -> #089 -> #229)
  const [shuffleRoll, setShuffleRoll] = useState<{
    isRolling: boolean;
    displayLabel: string;
    targetTitle?: string;
  }>({ isRolling: false, displayLabel: '#000' });
  const shuffleTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      shuffleTimersRef.current.forEach((id) => window.clearTimeout(id));
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    };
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
      const [metaData, epData] = await Promise.all([getPodcastInfo(), getEpisodes()]);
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
    openPlayer();
  }, [episodes, playEpisode, openPlayer]);

  const handlePlayTrueRandom = useCallback(() => {
    if (episodes.length === 0) return;
    const chosen = pickTrueRandom(episodes);
    if (!chosen) return;

    // Clear any in-flight roll timers
    shuffleTimersRef.current.forEach((id) => window.clearTimeout(id));
    shuffleTimersRef.current = [];

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const formatBadge = (ep: Episode) =>
      ep.episodeNumber ? `#${String(ep.episodeNumber).padStart(3, '0')}` : 'SPEC';

    if (reducedMotion) {
      playEpisode(chosen, 0, 'archive');
      openPlayer();
      return;
    }

    // Brisk slot-machine episode-number roll (6 rapid flashes -> settle on chosen -> play)
    const steps = 6;
    const stepDelays = [0, 55, 115, 180, 250, 330];

    for (let i = 0; i < steps; i++) {
      const sample = i === steps - 1 ? chosen : pickTrueRandom(episodes) || chosen;
      const timer = window.setTimeout(() => {
        triggerHaptic(6);
        setShuffleRoll({
          isRolling: true,
          displayLabel: formatBadge(sample),
          targetTitle: i === steps - 1 ? stripShowPrefix(chosen.title) : undefined,
        });
      }, stepDelays[i]);
      shuffleTimersRef.current.push(timer);
    }

    const launchTimer = window.setTimeout(() => {
      triggerHaptic(12);
      playEpisode(chosen, 0, 'archive');
      openPlayer();
      const hideTimer = window.setTimeout(() => {
        setShuffleRoll((prev) => ({ ...prev, isRolling: false }));
      }, 260);
      shuffleTimersRef.current.push(hideTimer);
    }, 460);

    shuffleTimersRef.current.push(launchTimer);
  }, [episodes, playEpisode, openPlayer]);

  const hasMiniPlayer = Boolean(currentEpisode) && !showThemeIntro;
  const savedTotalCount = favoriteIds.size + savedMoments.length;

  return (
    <div className="min-h-[100dvh] bg-black text-white flex flex-col selection:bg-[#FFD400] selection:text-black font-sans antialiased relative overflow-x-clip w-full">
      {/* Main Content Area (edge-to-edge on mobile, centered max-w-4xl on larger screens) */}
      <main
        className={`flex-1 max-w-4xl w-full mx-auto sm:px-6 lg:px-8 pt-[calc(14px+env(safe-area-inset-top))] ${
          hasMiniPlayer
            ? 'pb-[calc(154px+env(safe-area-inset-bottom))]'
            : 'pb-[calc(96px+env(safe-area-inset-bottom))]'
        }`}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
          >
            {error ? (
              <div className="my-12 mx-4 p-6 max-w-md sm:mx-auto rounded-2xl bg-[#0E0E0E] border border-[#1F1F22] text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-[#FFD400]/15 text-[#FFD400] flex items-center justify-center mx-auto">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <h2 className="font-bold text-lg text-white tracking-tight">
                  Broadcast Feed Disconnected
                </h2>
                <p className="text-xs text-neutral-400 leading-relaxed">{error}</p>
                <button
                  onClick={() => loadShowData()}
                  className="px-5 py-2.5 min-h-[44px] bg-[#FFD400] text-black font-extrabold text-xs rounded-xl flex items-center gap-2 mx-auto transition-transform duration-75 active:scale-95 cursor-pointer hover:bg-[#EAB308]"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry</span>
                </button>
              </div>
            ) : activeTab === 'radio' ? (
              <RadioStreamStation
                meta={meta}
                episodes={episodes}
                onOpenEpisode={(ep) => setSelectedEpisode(ep)}
                onOpenPlayer={openPlayer}
                onOpenSearch={handleOpenArchiveSearch}
                onOpenIntro={() => setShowThemeIntro(true)}
                onOpenQueueSheet={(tab) => openQueueSheet(tab)}
                onPlayShuffle={handlePlayTrueRandom}
                hasMiniPlayer={hasMiniPlayer}
              />
            ) : activeTab === 'archive' ? (
              <EpisodeArchive
                episodes={episodes}
                meta={meta}
                loading={loading}
                onOpenEpisode={(ep) => setSelectedEpisode(ep)}
                onPlayTrueRandom={handlePlayTrueRandom}
                onShowToast={showToast}
                hasMiniPlayer={hasMiniPlayer}
                autoFocusSearchToken={archiveSearchFocusToken}
              />
            ) : (
              <SavedLibraryView
                episodes={episodes}
                onOpenEpisode={(ep) => setSelectedEpisode(ep)}
                onOpenPlayer={openPlayer}
                onOpenQueueSheet={(tab) => openQueueSheet(tab)}
                onShowToast={showToast}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Continuous 1:1 Pointer-Driven Now Playing Sheet Overlay */}
      <FullMediaPlayerScreen
        episodes={episodes}
        playerProgress={playerProgress}
        isPlayerOpen={isPlayerOpen}
        onDismiss={closePlayer}
        onDragProgressStart={handleDragProgressStart}
        onDragProgressMove={handleDragProgressMove}
        onDragProgressEnd={handleDragProgressEnd}
        onOpenQueue={(tab) => openQueueSheet(tab || 'queue')}
        onOpenAudioStudio={() => setIsAudioStudioOpen(true)}
        onShowToast={showToast}
      />

      {/* Persistent Docked Mini-Player (Single Playback Anchor + Upward Drag Trigger) */}
      <FloatingMiniPlayer
        visible={hasMiniPlayer}
        playerProgress={playerProgress}
        isPlayerOpen={isPlayerOpen}
        onExpandPlayer={openPlayer}
        onDragProgressStart={handleDragProgressStart}
        onDragProgressMove={handleDragProgressMove}
        onDragProgressEnd={handleDragProgressEnd}
      />

      {/* Clean 3-Tab Thumb-First Bottom Bar (Radio, Archive, Saved) */}
      <BottomNavDock
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        savedCount={savedTotalCount}
        playerProgress={playerProgress}
        isPlayerOpen={isPlayerOpen}
      />

      {/* Undo Toast Directly Above Mini-Player */}
      <UndoToast
        toast={undoToast}
        hasMiniPlayer={hasMiniPlayer}
        onDismiss={() => setUndoToast(null)}
      />

      {/* Brisk Slot-Machine Shuffle Number Roll Overlay */}
      <ShuffleRollOverlay
        isRolling={shuffleRoll.isRolling}
        displayLabel={shuffleRoll.displayLabel}
        targetTitle={shuffleRoll.targetTitle}
      />

      {/* Up Next Queue & Greatest Hits Bottom Sheet */}
      <UpNextQueueSheet
        isOpen={isQueueSheetOpen}
        initialTab={queueSheetInitialTab}
        episodes={episodes}
        onClose={() => setIsQueueSheetOpen(false)}
        onJumpToPlayer={openPlayer}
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
          <ListeningStatsModal isOpen={isStatsModalOpen} onClose={closeStatsModal} />
        </Suspense>
      )}

      {isCastReceiverOpen && (
        <Suspense fallback={null}>
          <CastReceiverScreen isOpen={isCastReceiverOpen} onClose={closeCastReceiver} />
        </Suspense>
      )}

      {isStorageModalOpen && (
        <Suspense fallback={null}>
          <StorageManagerModal isOpen={isStorageModalOpen} onClose={closeStorageModal} />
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
