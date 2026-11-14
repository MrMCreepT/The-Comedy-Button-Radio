import React, { useState, useEffect, Suspense, lazy } from 'react';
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
    currentEpisode,
    isPlaying,
    setPlaylist,
    startLiveRadio,
    openStatsModal,
    isStatsModalOpen,
    closeStatsModal,
    isCastReceiverOpen,
    closeCastReceiver,
    isStorageModalOpen,
    closeStorageModal
  } = useAudio();

  const { isCastModalOpen } = useCast();

  // Navigation: 'radio' (Explore / Phone 2), 'archive' (Vault), 'player' (Full Player / Phone 3)
  const [activeTab, setActiveTab] = useState<ActiveTab>('radio');
  const [meta, setMeta] = useState<PodcastMeta | null>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);

  const loadData = async () => {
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
      setError(err.message || 'Failed to fetch episode archive from Libsyn');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handlePlayTrueRandom = () => {
    if (episodes.length === 0) return;
    const chosen = pickTrueRandom(episodes);
    if (chosen) {
      playEpisode(chosen, 0, 'archive');
      setActiveTab('player');
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white flex flex-col selection:bg-[#facc15] selection:text-black font-sans antialiased relative overflow-x-hidden w-full bg-retro-grid">
      {/* Main Content Area matching reference design */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6">
        {error ? (
          <div className="my-12 p-8 max-w-lg mx-auto rounded-3xl bg-[#141414] border border-white/10 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 rounded-full bg-[#ef4444]/20 text-[#ef4444] flex items-center justify-center mx-auto shadow-md">
              <AlertCircle className="w-7 h-7 stroke-[2.5]" />
            </div>
            <h2 className="font-heading font-black text-xl text-white uppercase tracking-tight">
              Broadcast Feed Disconnected
            </h2>
            <p className="text-xs text-neutral-400 leading-relaxed font-mono">{error}</p>
            <button
              onClick={loadData}
              className="px-5 py-2.5 bg-[#facc15] text-black font-heading font-black text-xs uppercase rounded-full flex items-center gap-2 mx-auto transition-transform duration-75 active:scale-95 cursor-pointer shadow-md hover:bg-[#eab308]"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry Fetching Episodes</span>
            </button>
          </div>
        ) : (
          <>
            {/* Phone 2: Explore / 24/7 Live Broadcast Screen */}
            {activeTab === 'radio' && (
              <RadioStreamStation
                onOpenEpisode={(ep) => setSelectedEpisode(ep)}
                onOpenPlayer={() => setActiveTab('player')}
                onOpenSearch={() => setActiveTab('archive')}
              />
            )}

            {/* Phone 3: Full Media Player Screen */}
            {activeTab === 'player' && (
              <FullMediaPlayerScreen
                onBack={() => setActiveTab('radio')}
                onOpenNotes={(ep) => setSelectedEpisode(ep)}
              />
            )}

            {/* Episode Archive Vault */}
            {activeTab === 'archive' && (
              <EpisodeArchive
                episodes={episodes}
                meta={meta}
                loading={loading}
                onOpenEpisode={(ep) => setSelectedEpisode(ep)}
                onPlayTrueRandom={handlePlayTrueRandom}
              />
            )}
          </>
        )}
      </main>

      {/* Floating Pill Bottom Navigation Dock (Matching Phone 2 in reference) */}
      <BottomNavDock
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        onPlayShuffle={handlePlayTrueRandom}
        isPlaying={isPlaying}
        hasTrack={Boolean(currentEpisode)}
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
      <ThemeProvider>
        <AudioProvider>
          <CastProvider>
            <AppContent />
          </CastProvider>
        </AudioProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
