import {
  Episode,
  PodcastMeta,
  LiveTimelineStatus,
  ShowId
} from '../types';
import { computeClientStreamTimeline } from '../utils/timelineScheduler';
import { episodeMatchesTopic } from '../utils/showNotesFilter';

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

export async function getPodcastInfo(showId: ShowId = 'comedy-button'): Promise<PodcastMeta> {
  if (cachedMetaByShow[showId]) {
    return cachedMetaByShow[showId]!;
  }

  // 1. Try server API endpoint (if running with backend Express server)
  try {
    const res = await fetch(`/api/podcast/info?show=${encodeURIComponent(showId)}`);
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      cachedMetaByShow[showId] = data;
      return data;
    }
  } catch {
    // Fall back to static dataset for GitHub Pages or offline hosting
  }

  // 2. Static JSON fallback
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
  const fallbackMeta: PodcastMeta = showId === 'x-button'
    ? {
        showId: 'x-button',
        title: 'The X Button',
        description: 'A weekly show from Brian Altano, Max Scoville & Seth Macy about video games of all shapes and sizes on anything with an X Button: console, handheld, PC and BEYOND!',
        link: 'https://podcastaddict.com/podcast/the-x-button-video-game-podcast/7320217',
        youtubeUrl: 'https://youtube.com/@xbuttonshow',
        imageUrl: 'https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/46966494/46966494-1792282561818-4d3cd9cad543d.jpg',
        author: 'Brian Altano, Max Scoville & Seth Macy',
        totalEpisodes: 5,
        lastBuildDate: new Date().toISOString(),
        hosts: ['Brian Altano', 'Max Scoville', 'Seth Macy']
      }
    : {
        showId: 'comedy-button',
        title: 'The Comedy Button',
        description: 'The 24/7 live radio broadcast and complete episode archive for The Comedy Button podcast.',
        link: 'https://thecomedybutton.com',
        imageUrl: 'https://static.libsyn.com/p/assets/4/b/9/9/4b995a114aac0a5b/ComedyButton-2015-iTunes-icon-1400x1400.jpg',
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
  let list: Episode[] = [];

  // 1. Try server API endpoint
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

  // 2. Fall back to bundled static dataset (ideal for GitHub Pages)
  const staticFile = showId === 'x-button' ? 'data/xbutton-episodes.json' : 'data/episodes.json';
  if (!cachedEpisodesByShow[showId] || cachedEpisodesByShow[showId]!.length === 0) {
    const staticRes = await fetch(getStaticUrl(staticFile));
    if (!staticRes.ok) throw new Error(`Failed to fetch ${showId} episodes dataset`);
    const staticData = await staticRes.json();
    cachedEpisodesByShow[showId] = staticData.episodes || [];
  }

  list = cachedEpisodesByShow[showId] || [];

  if (filter === 'bonus') {
    list = list.filter((e) => e.isBonus);
  } else if (filter === 'numbered') {
    list = list.filter((e) => !e.isBonus && Boolean(e.episodeNumber));
  }

  // Show notes topic and guest filtering for client/static mode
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
      const titleMatch = e.title.toLowerCase().includes(q) || (e.episodeNumber && e.episodeNumber.toString() === q);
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

  return {
    total: list.length,
    episodes: list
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
  try {
    const res = await fetch(`/api/stream/random-episodes?show=${encodeURIComponent(showId)}&count=${count}`);
    if (res.ok) {
      return res.json();
    }
  } catch {
    // Fallback
  }

  const { episodes } = await getEpisodes(undefined, undefined, undefined, undefined, undefined, showId);
  const shuffled = [...episodes].sort(() => Math.random() - 0.5);
  return {
    streamName: showId === 'x-button' ? 'X Button Shuffle Stream' : 'Random Shuffle Stream',
    channel: showId === 'x-button' ? 'The X Button' : 'The Comedy Button',
    total: episodes.length,
    episodes: shuffled.slice(0, count)
  };
}

export async function getStreamTimeline(showId: ShowId = 'comedy-button'): Promise<LiveTimelineStatus> {
  // 1. Try server timeline first
  try {
    const res = await fetch(`/api/stream/timeline?show=${encodeURIComponent(showId)}`);
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      return res.json();
    }
  } catch {
    // Fall back to client calculation
  }

  // 2. Client-side deterministic timeline calculation
  if (!cachedEpisodesByShow[showId] || cachedEpisodesByShow[showId]!.length === 0) {
    await getEpisodes(undefined, undefined, undefined, undefined, undefined, showId);
  }

  return computeClientStreamTimeline(cachedEpisodesByShow[showId] || [], showId);
}
