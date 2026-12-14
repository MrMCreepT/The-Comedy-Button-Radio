import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Episode, PodcastMeta, ShowId } from '../types';

export interface ParsedShowFeed {
  timestamp: number;
  meta: PodcastMeta;
  episodes: Episode[];
  bonus: Episode[];
}

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const FEED_STORAGE_PREFIX = 'cb_native_rss_cache_v1_';

const RSS_FEEDS: Record<ShowId, { primary: string; fallback: string; defaultArtwork: string }> = {
  'comedy-button': {
    primary: 'https://rss.libsyn.com/shows/34195/destinations/79079.xml',
    fallback: 'https://comedybutton.libsyn.com/rss',
    defaultArtwork:
      'https://static.libsyn.com/p/assets/4/b/9/9/4b995a114aac0a5b/ComedyButton-2015-iTunes-icon-1400x1400.jpg',
  },
  'x-button': {
    primary: 'https://anchor.fm/s/11889c538/podcast/rss',
    fallback: 'https://anchor.fm/s/11889c538/podcast/rss',
    defaultArtwork:
      'https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/46966494/46966494-1792282561818-4d3cd9cad543d.jpg',
  },
};

const KNOWN_GUEST_NAMES = [
  'Jared Petty',
  'Jack DeVries',
  'Marty Sliva',
  'Mike Drucker',
  'Zach Ryan',
  'Mitch Dyer',
  'Anthony Carboni',
  'Brandon Hunt',
  'Andrew Goldfarb',
  'Bill Zoeker',
  'Dan Ryckert',
  'Adam Sessler',
  'Danny Tamberelli',
  'Colin Moriarty',
  'Greg Miller',
  'Alanah Pearce',
  'Seth Macy',
  'Nick Robinson',
];

const memoryCache: Partial<Record<ShowId, ParsedShowFeed>> = {};
const inflightRequests: Partial<Record<ShowId, Promise<ParsedShowFeed>>> = {};

export function isNativeMobileApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function parseDurationSeconds(durationStr?: string): number {
  if (!durationStr) return 3600;
  const parts = String(durationStr)
    .trim()
    .split(':')
    .map((p) => parseInt(p, 10));
  if (parts.length === 3 && !parts.some(isNaN)) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2 && !parts.some(isNaN)) {
    return parts[0] * 60 + parts[1];
  }
  const numeric = parseInt(durationStr, 10);
  return isNaN(numeric) || numeric <= 0 ? 3600 : numeric;
}

function getDirectChildElement(parent: Element, localNames: string[]): Element | null {
  const targets = new Set(localNames.map((n) => n.toLowerCase()));
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    const tagName = child.tagName.toLowerCase();
    const localName = (child.localName || tagName.split(':').pop() || '').toLowerCase();
    if (targets.has(tagName) || targets.has(localName)) {
      return child;
    }
  }
  return null;
}

function getDirectChildText(parent: Element, localNames: string[]): string {
  const el = getDirectChildElement(parent, localNames);
  return el?.textContent?.trim() || '';
}

function getItunesImageHref(parent: Element): string {
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    const tagName = child.tagName.toLowerCase();
    if (tagName === 'itunes:image' || (child.localName?.toLowerCase() === 'image' && child.hasAttribute('href'))) {
      const href = child.getAttribute('href');
      if (href) return href.trim();
    }
  }
  return '';
}

export function parseRssXml(xmlText: string, showId: ShowId): ParsedShowFeed {
  const isXButton = showId === 'x-button';
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'text/xml');

  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    throw new Error(`Invalid RSS XML for ${showId}: ${parserError.textContent?.slice(0, 120) || 'parse error'}`);
  }

  const channel = doc.querySelector('rss > channel') || doc.querySelector('channel');
  if (!channel) {
    throw new Error(`Missing <channel> in RSS feed for ${showId}`);
  }

  const channelArtwork = getItunesImageHref(channel) || RSS_FEEDS[showId].defaultArtwork;
  const rawItems = Array.from(channel.children).filter((el) => el.tagName.toLowerCase() === 'item');
  const idPrefix = isXButton ? 'xb' : 'ep';

  const episodes: Episode[] = rawItems.map((item, index) => {
    const title = getDirectChildText(item, ['title']);

    // Extract episode number if present (supports "Episode 32", "X Button #005", "X Button #4")
    const epNumMatch =
      title.match(/X\s*Button\s*#?0*(\d+)/i) ||
      title.match(/Episode\s*:?\s*(\d+)/i) ||
      title.match(/Episdoe\s*:?\s*(\d+)/i);
    const episodeNumber = epNumMatch ? parseInt(epNumMatch[1], 10) : undefined;

    const lowerTitle = title.toLowerCase();
    const isSpecial =
      lowerTitle.includes('special') || lowerTitle.includes('anniversary') || lowerTitle.includes('message');
    const isCommentary = lowerTitle.includes('commentary');
    const isBonus =
      isSpecial ||
      isCommentary ||
      lowerTitle.includes('bonus') ||
      lowerTitle.includes('patreon') ||
      lowerTitle.includes('sneak preview') ||
      lowerTitle.includes('minisode') ||
      (!isXButton && !episodeNumber);

    let category = isXButton ? 'Video Game Podcast' : 'Full Episode';
    if (isCommentary) category = 'Audio Commentary';
    else if (isSpecial) category = 'Special Event';
    else if (lowerTitle.includes('patreon') || lowerTitle.includes('preview')) category = 'Patreon Exclusive';
    else if (lowerTitle.includes('best of')) category = 'Best Of Collection';

    const enclosureEl = getDirectChildElement(item, ['enclosure']);
    const audioUrl = enclosureEl?.getAttribute('url')?.trim() || '';

    const guid = getDirectChildText(item, ['guid']) || `${idPrefix}-${index}`;
    const id = `${idPrefix}-${rawItems.length - index}`;

    const duration = getDirectChildText(item, ['itunes:duration', 'duration']) || '01:00:00';
    const durationSeconds = parseDurationSeconds(duration);

    const descriptionHtml =
      getDirectChildText(item, ['content:encoded', 'encoded']) ||
      getDirectChildText(item, ['description']);
    const description = descriptionHtml.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();

    const imageUrl = getItunesImageHref(item) || channelArtwork;
    const pubDate = getDirectChildText(item, ['pubDate', 'pubdate']);
    const link =
      getDirectChildText(item, ['link']) ||
      (isXButton ? 'https://youtube.com/@xbuttonshow' : 'https://comedybutton.libsyn.com/');

    const fullText = `${title} ${description}`.toLowerCase();
    let hostEra: 'anthony' | 'transition' | 'kristin' | 'finale' | 'special' = 'transition';
    if (!isXButton) {
      const isAnthonyEra =
        (episodeNumber !== undefined && episodeNumber >= 1 && episodeNumber <= 127) ||
        fullText.includes('anthony gallegos') ||
        fullText.includes('anthony returns') ||
        fullText.includes('anthony is back');
      const isKristinEra =
        (episodeNumber !== undefined && episodeNumber >= 312 && episodeNumber <= 550) ||
        fullText.includes('kristin') ||
        fullText.includes('kirsten') ||
        fullText.includes('van de yar');

      if (isBonus || isSpecial) hostEra = 'special';
      else if (episodeNumber !== undefined && episodeNumber >= 500 && episodeNumber <= 550) hostEra = 'finale';
      else if (isKristinEra) hostEra = 'kristin';
      else if (isAnthonyEra) hostEra = 'anthony';
    }

    const detectedGuests: string[] = [];
    for (const g of KNOWN_GUEST_NAMES) {
      if (isXButton && g === 'Seth Macy') continue;
      if (new RegExp(`\\b${g}\\b`, 'i').test(fullText)) {
        detectedGuests.push(g);
      }
    }
    if (
      !isXButton &&
      episodeNumber &&
      episodeNumber > 130 &&
      (fullText.includes('anthony gallegos') || fullText.includes('anthony returns'))
    ) {
      if (!detectedGuests.includes('Anthony Gallegos (Guest Return)')) {
        detectedGuests.push('Anthony Gallegos (Guest Return)');
      }
    }

    return {
      id,
      guid,
      showId,
      title,
      episodeNumber,
      pubDate,
      audioUrl,
      duration,
      durationSeconds,
      description,
      descriptionHtml,
      link,
      imageUrl,
      isBonus,
      isSpecial,
      category,
      hostEra,
      detectedGuests,
    };
  });

  const lastBuildDate =
    getDirectChildText(channel, ['lastBuildDate', 'lastbuilddate']) || new Date().toISOString();

  const meta: PodcastMeta = isXButton
    ? {
        showId: 'x-button',
        title: 'The X Button',
        description:
          'A weekly show from Brian Altano, Max Scoville & Seth Macy about video games of all shapes and sizes on anything with an X Button: console, handheld, PC and BEYOND!',
        link: 'https://podcastaddict.com/podcast/the-x-button-video-game-podcast/7320217',
        youtubeUrl: 'https://youtube.com/@xbuttonshow',
        imageUrl: channelArtwork,
        author: 'Brian Altano, Max Scoville & Seth Macy',
        totalEpisodes: episodes.length,
        lastBuildDate,
        hosts: ['Brian Altano', 'Max Scoville', 'Seth Macy'],
      }
    : {
        showId: 'comedy-button',
        title: 'The Comedy Button',
        description:
          "Prepare for some of the most insane rambling about everything from life, to sex, to what passes for 21st-century Internet culture. Your aural canals are ours, and we're filling them with nonsense -- courtesy of hosts Brian Altano, Scott Bromley, Ryan Scott, Max Scoville, and Kristin Van De Yar.",
        link: 'https://comedybutton.libsyn.com/',
        imageUrl: channelArtwork,
        author:
          'Brian Altano, Scott Bromley, Anthony Gallegos, Ryan Scott, Max Scoville, Kristin Van De Yar',
        totalEpisodes: episodes.length,
        lastBuildDate,
        hosts: [
          'Brian Altano',
          'Scott Bromley',
          'Anthony Gallegos',
          'Ryan Scott',
          'Max Scoville',
          'Kristin Van De Yar',
        ],
      };

  return {
    timestamp: Date.now(),
    meta,
    episodes,
    bonus: episodes.filter((ep) => ep.isBonus),
  };
}

async function fetchXmlText(url: string): Promise<string> {
  const headers = {
    Accept: 'application/rss+xml, application/xml, text/xml, */*',
  };

  if (isNativeMobileApp()) {
    const res = await CapacitorHttp.get({
      url,
      headers,
      responseType: 'text',
      connectTimeout: 12000,
      readTimeout: 12000,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Native RSS HTTP ${res.status} for ${url}`);
    }
    return typeof res.data === 'string' ? res.data : String(res.data || '');
  }

  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`RSS HTTP ${res.status} for ${url}`);
  }
  return res.text();
}

export function getCachedFeedFromStorage(showId: ShowId): ParsedShowFeed | null {
  try {
    const raw = localStorage.getItem(`${FEED_STORAGE_PREFIX}${showId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ParsedShowFeed;
    if (parsed?.meta && Array.isArray(parsed.episodes) && parsed.episodes.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function saveFeedToStorage(showId: ShowId, feed: ParsedShowFeed): void {
  try {
    // Strip heavy HTML descriptions for localStorage cache only if needed on tight WebView quotas
    localStorage.setItem(`${FEED_STORAGE_PREFIX}${showId}`, JSON.stringify(feed));
  } catch {
    try {
      const compactFeed: ParsedShowFeed = {
        ...feed,
        episodes: feed.episodes.map((ep) => ({
          ...ep,
          descriptionHtml: ep.description,
        })),
        bonus: [],
      };
      localStorage.setItem(`${FEED_STORAGE_PREFIX}${showId}`, JSON.stringify(compactFeed));
    } catch {
      // If device storage quota is tight, rely on memory cache + bundled static JSON fallback
    }
  }
}

export async function fetchShowFeedDirect(
  showId: ShowId = 'comedy-button',
  forceRefresh = false
): Promise<ParsedShowFeed> {
  const now = Date.now();
  const cached = memoryCache[showId];
  if (!forceRefresh && cached && now - cached.timestamp < CACHE_TTL_MS) {
    return cached;
  }

  if (!forceRefresh && inflightRequests[showId]) {
    return inflightRequests[showId]!;
  }

  const promise = (async () => {
    const urls = RSS_FEEDS[showId];
    let xmlText = '';

    try {
      xmlText = await fetchXmlText(urls.primary);
    } catch (primaryErr) {
      if (urls.fallback !== urls.primary) {
        console.warn(`[RSS] Primary feed failed for ${showId}, trying fallback:`, primaryErr);
        xmlText = await fetchXmlText(urls.fallback);
      } else {
        throw primaryErr;
      }
    }

    const parsed = parseRssXml(xmlText, showId);
    memoryCache[showId] = parsed;
    saveFeedToStorage(showId, parsed);
    return parsed;
  })();

  inflightRequests[showId] = promise;
  try {
    return await promise;
  } finally {
    delete inflightRequests[showId];
  }
}
