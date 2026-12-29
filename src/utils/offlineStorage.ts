/**
 * IndexedDB storage utility for Offline PWA & Capacitor episode downloads and audio caching.
 * Provides resilient, asynchronous audio file caching with download progress monitoring.
 */

import { CapacitorHttp } from '@capacitor/core';
import { isNativeMobileApp } from '../services/rssClient';

const DB_NAME = 'comedy_button_offline_db';
const DB_VERSION = 2;
const STORE_NAME = 'episodes_audio';
const RESUME_STORE_NAME = 'playback_resume';

export interface PlaybackResumePoint {
  episodeId: string;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

export interface StoredEpisodeAudio {
  id: string; // episode id
  guid: string;
  title: string;
  blob: Blob;
  sizeBytes: number;
  downloadedAt: number;
  mimeType: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function getDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is not supported on this device.'));
      return;
    }

    // Safety timeout: If IndexedDB hangs or is partitioned in iframe, reject after 400ms
    const timeout = setTimeout(() => {
      reject(new Error('IndexedDB connection timed out.'));
    }, 400);

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(RESUME_STORE_NAME)) {
          db.createObjectStore(RESUME_STORE_NAME, { keyPath: 'episodeId' });
        }
      };

      request.onsuccess = () => {
        clearTimeout(timeout);
        resolve(request.result);
      };

      request.onerror = () => {
        clearTimeout(timeout);
        reject(request.error || new Error('Failed to open IndexedDB'));
      };

      request.onblocked = () => {
        clearTimeout(timeout);
        reject(new Error('IndexedDB open blocked'));
      };
    } catch (e) {
      clearTimeout(timeout);
      reject(e);
    }
  }).catch((err) => {
    // Reset dbPromise on failure so future attempts don't immediately fail with same rejection
    dbPromise = null;
    throw err;
  });

  return dbPromise;
}

/**
 * Synchronously retrieve saved resume point from localStorage (instant 0ms, zero lag, no promise delay)
 */
export function getEpisodeResumePointSync(episodeId: string): number | null {
  if (!episodeId) return null;
  try {
    const raw = localStorage.getItem(`cb_resume_${episodeId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.currentTime === 'number' && parsed.currentTime > 5 && (parsed.duration === 0 || parsed.currentTime < parsed.duration - 15)) {
        return parsed.currentTime;
      }
    }
  } catch {}
  return null;
}

/**
 * Synchronously list all unfinished episode resume points from localStorage, newest first.
 */
export function getAllResumePointsSync(): PlaybackResumePoint[] {
  const results: PlaybackResumePoint[] = [];
  if (typeof window === 'undefined' || !window.localStorage) return results;
  try {
    const prefix = 'cb_resume_';
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(prefix)) continue;
      const episodeId = key.slice(prefix.length);
      if (!episodeId) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        const currentTime = Number(parsed?.currentTime || 0);
        const duration = Number(parsed?.duration || 0);
        const updatedAt = Number(parsed?.updatedAt || 0);
        if (currentTime > 5 && (duration === 0 || currentTime < duration - 15)) {
          results.push({
            episodeId,
            currentTime,
            duration,
            updatedAt,
          });
        }
      } catch {}
    }
    results.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {}
  return results;
}

/**
 * Check if an episode is cached offline
 */
export async function isEpisodeSavedOffline(episodeId: string): Promise<boolean> {
  try {
    const db = await getDB();
    return new Promise((resolve) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(episodeId);

      request.onsuccess = () => {
        resolve(Boolean(request.result));
      };

      request.onerror = () => {
        resolve(false);
      };
    });
  } catch {
    return false;
  }
}

/**
 * Get offline object URL for cached episode
 */
export async function getOfflineEpisodeBlob(episodeId: string): Promise<Blob | null> {
  try {
    const db = await getDB();
    return new Promise((resolve) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(episodeId);

      request.onsuccess = () => {
        if (request.result && request.result.blob) {
          resolve(request.result.blob);
        } else {
          resolve(null);
        }
      };

      request.onerror = () => {
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

function base64ToBlob(base64Data: string, mimeType: string = 'audio/mpeg'): Blob {
  const clean = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const binaryStr = atob(clean);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/**
 * Download and cache an episode audio in IndexedDB with real-time percentage progress
 */
export async function downloadEpisodeForOffline(
  episode: { id: string; guid: string; title: string; audioUrl: string },
  onProgress?: (percent: number) => void
): Promise<void> {
  const targetUrl = episode.audioUrl;
  let blob: Blob | null = null;

  if (isNativeMobileApp()) {
    // Native iOS/Android: try direct fetch first for streaming progress; if CDN blocks CORS,
    // use CapacitorHttp natively (no backend proxy required).
    try {
      const response = await fetch(targetUrl);
      if (!response.ok) {
        throw new Error(`Direct fetch status: ${response.status}`);
      }
      const contentLengthHeader = response.headers.get('content-length');
      const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;
      if (response.body && totalBytes > 0 && onProgress) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let receivedBytes = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            receivedBytes += value.length;
            onProgress(Math.min(100, Math.round((receivedBytes / totalBytes) * 100)));
          }
        }
        blob = new Blob(chunks, { type: response.headers.get('content-type') || 'audio/mpeg' });
      } else {
        if (onProgress) onProgress(50);
        blob = await response.blob();
        if (onProgress) onProgress(100);
      }
    } catch {
      if (onProgress) onProgress(25);
      const nativeRes = await CapacitorHttp.get({
        url: targetUrl,
        responseType: 'blob',
        connectTimeout: 20000,
        readTimeout: 120000,
      });
      if (nativeRes.status < 200 || nativeRes.status >= 300 || typeof nativeRes.data !== 'string') {
        throw new Error(`Native download failed with status ${nativeRes.status}`);
      }
      if (onProgress) onProgress(85);
      const contentType =
        nativeRes.headers?.['content-type'] ||
        nativeRes.headers?.['Content-Type'] ||
        'audio/mpeg';
      blob = base64ToBlob(nativeRes.data, contentType);
      if (onProgress) onProgress(100);
    }
  } else {
    // Web browser: try proxy first (avoids cross-origin blocking on Libsyn), then direct URL
    const proxyUrl = `/api/audio-proxy?url=${encodeURIComponent(targetUrl)}`;

    let response: Response;
    try {
      response = await fetch(proxyUrl);
      if (!response.ok) {
        throw new Error(`Proxy status: ${response.status}`);
      }
    } catch {
      response = await fetch(targetUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch audio stream: ${response.status}`);
      }
    }

    const contentLengthHeader = response.headers.get('content-length');
    const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;

    if (response.body && totalBytes > 0 && onProgress) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let receivedBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          receivedBytes += value.length;
          const progress = Math.min(100, Math.round((receivedBytes / totalBytes) * 100));
          onProgress(progress);
        }
      }

      blob = new Blob(chunks, { type: 'audio/mpeg' });
    } else {
      if (onProgress) onProgress(50);
      blob = await response.blob();
      if (onProgress) onProgress(100);
    }
  }

  if (!blob) {
    throw new Error('Failed to obtain audio data for offline storage');
  }

  const db = await getDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);

    const record: StoredEpisodeAudio = {
      id: episode.id,
      guid: episode.guid,
      title: episode.title,
      blob,
      sizeBytes: blob.size,
      downloadedAt: Date.now(),
      mimeType: blob.type || 'audio/mpeg'
    };

    const putRequest = store.put(record);

    putRequest.onsuccess = () => resolve();
    putRequest.onerror = () => reject(putRequest.error || new Error('Failed to store audio'));
  });
}

/**
 * Delete an episode from offline storage
 */
export async function deleteOfflineEpisode(episodeId: string): Promise<void> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const deleteRequest = store.delete(episodeId);

    deleteRequest.onsuccess = () => resolve();
    deleteRequest.onerror = () => reject(deleteRequest.error);
  });
}

/**
 * List all downloaded offline episode IDs and metadata
 */
export async function getAllOfflineEpisodeIds(): Promise<string[]> {
  try {
    const db = await getDB();
    return new Promise((resolve) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.getAllKeys();

      request.onsuccess = () => {
        resolve((request.result || []).map(String));
      };

      request.onerror = () => {
        resolve([]);
      };
    });
  } catch {
    return [];
  }
}

/**
 * Save playback timestamp resume point locally (localStorage for instant sync + IndexedDB)
 */
export async function saveEpisodeResumePoint(episodeId: string, currentTime: number, duration: number): Promise<void> {
  if (!episodeId || currentTime < 2) return;
  const point: PlaybackResumePoint = {
    episodeId,
    currentTime: Math.floor(currentTime),
    duration: Math.floor(duration),
    updatedAt: Date.now()
  };

  // Always mirror in localStorage for instant 0ms Continue Listening & resume lookups
  try {
    localStorage.setItem(`cb_resume_${episodeId}`, JSON.stringify({
      currentTime: point.currentTime,
      duration: point.duration,
      updatedAt: point.updatedAt
    }));
  } catch {}

  try {
    const db = await getDB();
    const transaction = db.transaction(RESUME_STORE_NAME, 'readwrite');
    const store = transaction.objectStore(RESUME_STORE_NAME);
    store.put(point);
  } catch {}
}

/**
 * Retrieve saved resume point for an episode
 */
export async function getEpisodeResumePoint(episodeId: string): Promise<number | null> {
  if (!episodeId) return null;
  try {
    const db = await getDB();
    const result = await new Promise<PlaybackResumePoint | null>((resolve) => {
      const transaction = db.transaction(RESUME_STORE_NAME, 'readonly');
      const store = transaction.objectStore(RESUME_STORE_NAME);
      const request = store.get(episodeId);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => resolve(null);
    });

    if (result && result.currentTime > 5 && (result.duration === 0 || result.currentTime < result.duration - 15)) {
      return result.currentTime;
    }
  } catch {}

  // Fallback to localStorage
  try {
    const raw = localStorage.getItem(`cb_resume_${episodeId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.currentTime > 5 && (parsed.duration === 0 || parsed.currentTime < parsed.duration - 15)) {
        return parsed.currentTime;
      }
    }
  } catch {}

  return null;
}

/**
 * Clear resume point for an episode when finished
 */
export async function clearEpisodeResumePoint(episodeId: string): Promise<void> {
  try {
    const db = await getDB();
    const transaction = db.transaction(RESUME_STORE_NAME, 'readwrite');
    const store = transaction.objectStore(RESUME_STORE_NAME);
    store.delete(episodeId);
  } catch {}
  try {
    localStorage.removeItem(`cb_resume_${episodeId}`);
  } catch {}
}

export interface StorageQuotaInfo {
  usageBytes: number;
  quotaBytes: number;
  percentageUsed: number;
  episodesCount: number;
  episodesSizeBytes: number;
}

export interface DownloadedEpisodeMetadata {
  id: string;
  guid: string;
  title: string;
  sizeBytes: number;
  downloadedAt: number;
}

/**
 * Get device storage usage, quota and cached podcast file statistics
 */
export async function getStorageQuotaInfo(): Promise<StorageQuotaInfo> {
  let usageBytes = 0;
  let quotaBytes = 0;
  let percentageUsed = 0;

  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      usageBytes = estimate.usage || 0;
      quotaBytes = estimate.quota || 0;
      if (quotaBytes > 0) {
        percentageUsed = Math.min(100, Math.round((usageBytes / quotaBytes) * 100));
      }
    } catch (e) {
      console.warn('Storage estimate error:', e);
    }
  }

  // Calculate specific podcast storage in IndexedDB
  let episodesCount = 0;
  let episodesSizeBytes = 0;

  try {
    const db = await getDB();
    const episodeList = await new Promise<DownloadedEpisodeMetadata[]>((resolve) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.openCursor();
      const results: DownloadedEpisodeMetadata[] = [];

      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
        if (cursor) {
          const val = cursor.value;
          results.push({
            id: val.id,
            guid: val.guid || val.id,
            title: val.title || 'Episode',
            sizeBytes: val.sizeBytes || (val.blob ? val.blob.size : 0),
            downloadedAt: val.downloadedAt || Date.now()
          });
          cursor.continue();
        } else {
          resolve(results);
        }
      };

      request.onerror = () => resolve([]);
    });

    episodesCount = episodeList.length;
    episodesSizeBytes = episodeList.reduce((acc, curr) => acc + (curr.sizeBytes || 0), 0);
    if (usageBytes === 0) {
      usageBytes = episodesSizeBytes;
    }
  } catch (err) {
    console.warn('Failed to calculate IndexedDB podcast size:', err);
  }

  return {
    usageBytes,
    quotaBytes,
    percentageUsed,
    episodesCount,
    episodesSizeBytes
  };
}

/**
 * Get full list of downloaded episode metadata without pulling large Blobs into memory
 */
export async function getAllOfflineEpisodesDetails(): Promise<DownloadedEpisodeMetadata[]> {
  try {
    const db = await getDB();
    return new Promise((resolve) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.openCursor();
      const results: DownloadedEpisodeMetadata[] = [];

      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
        if (cursor) {
          const val = cursor.value;
          results.push({
            id: val.id,
            guid: val.guid || val.id,
            title: val.title || 'Episode',
            sizeBytes: val.sizeBytes || (val.blob ? val.blob.size : 0),
            downloadedAt: val.downloadedAt || Date.now()
          });
          cursor.continue();
        } else {
          // Sort newest downloads first
          results.sort((a, b) => b.downloadedAt - a.downloadedAt);
          resolve(results);
        }
      };

      request.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

/**
 * Clear all downloaded episodes from offline IndexedDB storage in one tap
 */
export async function clearAllOfflineEpisodes(): Promise<void> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.clear();

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error || new Error('Failed to clear offline storage'));
  });
}

/**
 * Format bytes into human readable string
 */
export function formatBytes(bytes: number, decimals: number = 1): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}
