import {
  Episode,
  PodcastMeta,
  LiveTimelineStatus,
  ShowId
} from '../types';
import { computeClientStreamTimeline } from '../utils/timelineScheduler';
import { episodeMatchesTopic } from '../utils/showNotesFilter';
import {
  isNativeMobileApp,
  fetchShowFeedDirect,
  getCachedFeedFromStorage
} from './rssClient';

const cachedEpisodesByShow: Partial<Record<ShowId, Episode[]>> = {};
const cachedMetaByShow: Partial<Record<ShowId, PodcastMeta>> = {};

// Helper to resolve static fallback URL taking base URL into account
function getStaticUrl(relPath: string): string {
  try {
    const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
    const cleanBase = base.endsWith('/') ? base : `${base}/`;
    const cleanPath = relPath.startsWith('/') ? relPath.slice(1) : relPath;
    return `${cleanBase}${cleanPath}`;
  } catch {
    return relPath.startsWith('/') ? relPath : `/${relPath}`;
  }
}

function cryptoShuffle<T>(items: T[]): T[] {
  const result = [...items];
  const randomBuffer = new Uint32Array(1);
  for (let i = result.length - 1; i > 0; i--) {
    let rand = Math.random();
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(randomBuffer);
      rand = randomBuffer[0] / 0x100000000;
    }
    const j = Math.floor(rand * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function filterEpisodesClientSide(
  episodes: Episode[],
  search?: string,
  filter?: string,
  searchScope?: 'all' | 'notes' | 'title',
  topic?: string,
  guest?: string
): Episode[] {
  let list = episodes;

  if (filter === 'bonus') {
    list = list.filter((e) => e.isBonus);
  } else if (filter === 'numbered') {
    list = list.filter((e) => !e.isBonus && Boolean(e.episodeNumber));
  }

  if (topic && topic !== 'all') {
    list = list.filter((e) => episodeMatchesTopic(e, topic, guest));
  } else if (guest && guest !== 'all') {
    list = list.filter((e) => {
      const guests = e.detectedGuests || [];
      if (guests.includes(guest)) return true;
      return (e.description || '').toLowerCase().includes(guest.toLowerCase());
    });
  }

  if (typeof search === 'string' && search.trim()) {
    const q = search.toLowerCase().trim();
    list = list.filter((e) => {
      const titleMatch =
        e.title.toLowerCase().includes(q) || (e.episodeNumber && e.episodeNumber.toString() === q);
      const notesMatch = (e.description || '').toLowerCase().includes(q);

      if (searchScope === 'notes') {
        return notesMatch;
      }
      if (searchScope === 'title') {
        return titleMatch;
      }
      return titleMatch || notesMatch;
    });
  }

  return list;
}

export async function refreshShowFeed(showId: ShowId = 'comedy-button'): Promise<void> {
  if (isNativeMobileApp()) {
    const feed = await fetchShowFeedDirect(showId, true);
    cachedMetaByShow[showId] = feed.meta;
    cachedEpisodesByShow[showId] = feed.episodes;
    return;
  }
  delete cachedMetaByShow[showId];
  delete cachedEpisodesByShow[showId];
  await Promise.all([getPodcastInfo(showId), getEpisodes(undefined, undefined, undefined, undefined, undefined, showId)]);
}

export async function getPodcastInfo(showId: ShowId = 'comedy-button'): Promise<PodcastMeta> {
  if (cachedMetaByShow[showId]) {
    return cachedMetaByShow[showId]!;
  }

  // 1a. Native mobile app (Capacitor iOS/Android): fetch live RSS directly on-device with zero backend
  if (isNativeMobileApp()) {
    try {
      const feed = await fetchShowFeedDirect(showId);
      cachedMetaByShow[showId] = feed.meta;
      cachedEpisodesByShow[showId] = feed.episodes;
      return feed.meta;
    } catch (err) {
      console.warn(`[Native RSS] Live feed unavailable for ${showId}, checking local cache:`, err);
      const stored = getCachedFeedFromStorage(showId);
      if (stored?.meta) {
        cachedMetaByShow[showId] = stored.meta;
        if (!cachedEpisodesByShow[showId]?.length && stored.episodes.length > 0) {
          cachedEpisodesByShow[showId] = stored.episodes;
        }
        return stored.meta;
      }
    }
  } else {
    // 1b. Web mode: try backend Express API first
    try {
      const res = await fetch(`/api/podcast/info?show=${encodeURIComponent(showId)}`);
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        cachedMetaByShow[showId] = data;
        return data;
      }
    } catch {
      // Fall back to bundled static dataset for static/offline hosting
    }
  }

  // 2. Bundled static JSON fallback
  const staticFile = showId === 'x-button' ? 'data/xbutton-info.json' : 'data/info.json';
  try {
    const staticRes = await fetch(getStaticUrl(staticFile));
    if (staticRes.ok) {
      const staticData = await staticRes.json();
      cachedMetaByShow[showId] = staticData;
      return staticData;
    }
  } catch (err) {
    console.warn(`Failed to load static ${staticFile}:`, err);
  }

  // 3. Built-in fallback metadata so UI never breaks
  const fallbackMeta: PodcastMeta =
    showId === 'x-button'
      ? {
          showId: 'x-button',
          title: 'The X Button',
          description:
            'A weekly show from Brian Altano, Max Scoville & Seth Macy about video games of all shapes and sizes on anything with an X Button: console, handheld, PC and BEYOND!',
          link: 'https://podcastaddict.com/podcast/the-x-button-video-game-podcast/7320217',
          youtubeUrl: 'https://youtube.com/@xbuttonshow',
          imageUrl:
            'https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/46966494/46966494-1792282561818-4d3cd9cad543d.jpg',
          author: 'Brian Altano, Max Scoville & Seth Macy',
          totalEpisodes: 5,
          lastBuildDate: new Date().toISOString(),
          hosts: ['Brian Altano', 'Max Scoville', 'Seth Macy']
        }
      : {
          showId: 'comedy-button',
          title: 'The Comedy Button',
          description:
            'The 24/7 live radio broadcast and complete episode archive for The Comedy Button podcast.',
          link: 'https://thecomedybutton.com',
          imageUrl:
            'https://static.libsyn.com/p/assets/4/b/9/9/4b995a114aac0a5b/ComedyButton-2015-iTunes-icon-1400x1400.jpg',
          author: 'The Comedy Button',
          totalEpisodes: 560,
          lastBuildDate: new Date().toISOString(),
          hosts: ['Anthony Gallegos', 'Brian Altano', 'Scott Bromley', 'Ryan Scott', 'Max Scoville']
        };
  cachedMetaByShow[showId] = fallbackMeta;
  return fallbackMeta;
}

export async function getEpisodes(
  search?: string,
  filter?: string,
  searchScope?: 'all' | 'notes' | 'title',
  topic?: string,
  guest?: string,
  showId: ShowId = 'comedy-button'
): Promise<{ total: number; episodes: Episode[] }> {
  // 1a. Native mobile app (Capacitor iOS/Android): fetch & parse live RSS directly on-device
  if (isNativeMobileApp()) {
    if (!cachedEpisodesByShow[showId] || cachedEpisodesByShow[showId]!.length === 0) {
      try {
        const feed = await fetchShowFeedDirect(showId);
        cachedMetaByShow[showId] = feed.meta;
        cachedEpisodesByShow[showId] = feed.episodes;
      } catch (err) {
        console.warn(`[Native RSS] Falling back to cached/bundled episodes for ${showId}:`, err);
        const stored = getCachedFeedFromStorage(showId);
        if (stored?.episodes?.length) {
          cachedEpisodesByShow[showId] = stored.episodes;
        }
      }
    }
  } else {
    // 1b. Web mode: try server API endpoint
    try {
      const params = new URLSearchParams();
      params.set('show', showId);
      if (search) params.set('search', search);
      if (filter) params.set('filter', filter);
      if (searchScope) params.set('searchScope', searchScope);
      if (topic) params.set('topic', topic);
      if (guest) params.set('guest', guest);

      const res = await fetch(`/api/podcast/episodes?${params.toString()}`);
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        if (!search && !filter && !topic && !guest) {
          cachedEpisodesByShow[showId] = data.episodes;
        }
        return data;
      }
    } catch {
      // Fall back to static dataset
    }
  }

  // 2. Fall back to bundled static dataset (offline mobile or static web hosting)
  const staticFile = showId === 'x-button' ? 'data/xbutton-episodes.json' : 'data/episodes.json';
  if (!cachedEpisodesByShow[showId] || cachedEpisodesByShow[showId]!.length === 0) {
    const staticRes = await fetch(getStaticUrl(staticFile));
    if (!staticRes.ok) throw new Error(`Failed to fetch ${showId} episodes dataset`);
    const staticData = await staticRes.json();
    cachedEpisodesByShow[showId] = staticData.episodes || [];
  }

  const filtered = filterEpisodesClientSide(
    cachedEpisodesByShow[showId] || [],
    search,
    filter,
    searchScope,
    topic,
    guest
  );

  return {
    total: filtered.length,
    episodes: filtered
  };
}

export async function getRandomEpisodesStream(
  count: number = 24,
  showId: ShowId = 'comedy-button'
): Promise<{
  streamName: string;
  channel: string;
  total: number;
  episodes: Episode[];
}> {
  if (!isNativeMobileApp()) {
    try {
      const res = await fetch(
        `/api/stream/random-episodes?show=${encodeURIComponent(showId)}&count=${count}`
      );
      if (res.ok) {
        return res.json();
      }
    } catch {
      // Fallback to local shuffle
    }
  }

  const { episodes } = await getEpisodes(undefined, undefined, undefined, undefined, undefined, showId);
  const playable = episodes.filter((e) => Boolean(e.audioUrl));
  const shuffled = cryptoShuffle(playable.length > 0 ? playable : episodes);
  return {
    streamName: showId === 'x-button' ? 'X Button Shuffle Stream' : 'Random Shuffle Stream',
    channel: showId === 'x-button' ? 'The X Button' : 'The Comedy Button',
    total: episodes.length,
    episodes: shuffled.slice(0, count)
  };
}

export async function getStreamTimeline(showId: ShowId = 'comedy-button'): Promise<LiveTimelineStatus> {
  // 1. In web mode, try server timeline first; in native Capacitor mode, skip /api completely
  if (!isNativeMobileApp()) {
    try {
      const res = await fetch(`/api/stream/timeline?show=${encodeURIComponent(showId)}`);
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        return res.json();
      }
    } catch {
      // Fall back to client calculation
    }
  }

  // 2. Deterministic on-device 24/7 synchronized radio timeline calculation
  if (!cachedEpisodesByShow[showId] || cachedEpisodesByShow[showId]!.length === 0) {
    await getEpisodes(undefined, undefined, undefined, undefined, undefined, showId);
  }

  return computeClientStreamTimeline(cachedEpisodesByShow[showId] || [], showId);
}
