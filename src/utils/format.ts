export function formatSeconds(totalSeconds: number): string {
  if (isNaN(totalSeconds) || totalSeconds < 0) return '00:00';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  const pad = (n: number) => String(n).padStart(2, '0');

  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatDate(dateString: string): string {
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return dateString;
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return dateString;
  }
}

export function cleanText(html: string): string {
  if (!html) return '';
  return html
    .replace(/<[^>]*>?/gm, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripShowPrefix(title: string): string {
  if (!title) return '';
  const cleaned = title
    .replace(/^(?:the\s+)?(?:comedy\s+button|x\s+button)\s*[:\-–—|]\s*/i, '')
    .trim();
  return cleaned || title;
}

export function formatCompactDuration(duration?: string, durationSeconds?: number): string {
  let totalSec = typeof durationSeconds === 'number' && durationSeconds > 0 ? durationSeconds : 0;
  if (!totalSec && duration) {
    const trimmed = String(duration).trim();
    if (trimmed.includes(':')) {
      const parts = trimmed.split(':').map((p) => parseInt(p, 10));
      if (parts.length === 3 && parts.every((n) => !isNaN(n))) {
        totalSec = parts[0] * 3600 + parts[1] * 60 + parts[2];
      } else if (parts.length === 2 && parts.every((n) => !isNaN(n))) {
        totalSec = parts[0] * 60 + parts[1];
      }
    } else {
      const numeric = parseInt(trimmed, 10);
      if (!isNaN(numeric) && numeric > 0) totalSec = numeric;
    }
  }
  if (!totalSec) return duration || '';
  const totalMins = Math.max(1, Math.round(totalSec / 60));
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${mins}m`;
}
