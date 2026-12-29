import { Episode } from '../types';

const YOUTUBE_ID_PATTERNS: RegExp[] = [
  /(?:https?:\/\/)?(?:www\.)?youtube\.com\/watch\?(?:[^"'\s<>]*&)?v=([a-zA-Z0-9_-]{11})/i,
  /(?:https?:\/\/)?(?:www\.)?youtu\.be\/([a-zA-Z0-9_-]{11})/i,
  /(?:https?:\/\/)?(?:www\.)?youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/i,
  /(?:https?:\/\/)?(?:www\.)?youtube\.com\/live\/([a-zA-Z0-9_-]{11})/i,
  /(?:https?:\/\/)?(?:www\.)?youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/i,
];

export function extractYouTubeVideoId(episode?: Episode | null): string | null {
  if (!episode) return null;
  const sources = [episode.link, episode.descriptionHtml, episode.description];
  for (const src of sources) {
    if (!src) continue;
    for (const pattern of YOUTUBE_ID_PATTERNS) {
      const match = src.match(pattern);
      if (match && match[1]) {
        return match[1];
      }
    }
  }
  return null;
}

export function buildYouTubeEmbedUrl(videoId: string, startSeconds: number = 0): string {
  const start = Math.max(0, Math.floor(startSeconds));
  const params = new URLSearchParams({
    autoplay: '1',
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
  });
  if (start > 0) {
    params.set('start', String(start));
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

export function buildXButtonYouTubeSearchUrl(episode?: Episode | null): string {
  if (!episode?.title) {
    return 'https://www.youtube.com/@xbuttonshow/videos';
  }
  const cleanTitle = episode.title
    .replace(/[#|[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70);
  return `https://www.youtube.com/@xbuttonshow/search?query=${encodeURIComponent(cleanTitle)}`;
}
