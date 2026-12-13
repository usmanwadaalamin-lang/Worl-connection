import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  getDownloadURL,
  ref as storageRef,
  uploadBytesResumable,
} from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from './firebase';
import {
  isCloudinaryConfigured,
  MAX_CLOUDINARY_IMAGE_BYTES,
  MAX_CLOUDINARY_VIDEO_BYTES,
  uploadToCloudinary,
} from './cloudinary';

export const MAX_SHORT_VIDEO_SECONDS = 1200;
export const MAX_CHAT_VIDEO_SECONDS = 180;
export const MAX_CHANNEL_VIDEO_SECONDS = 1200;
export const MAX_COURSE_VIDEO_SECONDS = 14400;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_SCOPED_CHUNK_UPLOAD_BYTES = 200 * 1024 * 1024;
export const MAX_CHANNEL_STORAGE_BYTES = 200 * 1024 * 1024;
export const MAX_SCOPED_CHUNKS = 340;
export const CHUNK_RAW_BYTES = 660_000;
export const CHAT_VIDEO_COMPRESS_THRESHOLD_BYTES = 5 * 1024 * 1024;

export interface ProcessedPostMedia {
  mediaType: 'image' | 'video';
  mimeType: string;
  blob: Blob;
  posterDataUrl: string;
  durationSec: number;
  width: number;
  height: number;
}

export interface PreparedChatVideoMeta {
  file: File;
  mimeType: string;
  posterDataUrl: string;
  durationSec: number;
  width: number;
  height: number;
}

const mediaUrlCache = new Map<string, string>();
const inflightMediaLoads = new Map<string, Promise<string>>();

function bytesToBase64(bytes: Uint8Array): string {
  const blockSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += blockSize) {
    const slice = bytes.subarray(i, i + blockSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

function renderPosterDataUrl(
  source: HTMLImageElement | HTMLVideoElement,
  srcWidth: number,
  srcHeight: number,
): string {
  const maxEdge = 480;
  const scale = Math.min(1, maxEdge / Math.max(1, srcWidth, srcHeight));
  const w = Math.max(1, Math.round(srcWidth * scale));
  const h = Math.max(1, Math.round(srcHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(source, 0, 0, w, h);

  for (const q of [0.72, 0.55, 0.4]) {
    const dataUrl = canvas.toDataURL('image/jpeg', q);
    if (dataUrl.length <= 100_000) return dataUrl;
  }
  return '';
}

export async function processImageForPost(
  file: File,
): Promise<ProcessedPostMedia> {
  if (!file.type.startsWith('image/')) {
    throw new Error('INVALID_MEDIA');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('INVALID_MEDIA'));
      el.src = objectUrl;
    });

    const natW = Math.max(1, img.naturalWidth || img.width || 1);
    const natH = Math.max(1, img.naturalHeight || img.height || 1);
    const maxEdge = 1280;
    const scale = Math.min(1, maxEdge / Math.max(natW, natH));
    const width = Math.min(4096, Math.max(1, Math.round(natW * scale)));
    const height = Math.min(4096, Math.max(1, Math.round(natH * scale)));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('INVALID_MEDIA');
    }
    ctx.drawImage(img, 0, 0, width, height);

    let chosenBlob: Blob | null = null;
    for (const q of [0.85, 0.72, 0.58, 0.45]) {
      const candidate = await canvasToBlob(canvas, 'image/jpeg', q);
      if (candidate && candidate.size <= 420_000) {
        chosenBlob = candidate;
        break;
      }
      if (candidate && (!chosenBlob || candidate.size < chosenBlob.size)) {
        chosenBlob = candidate;
      }
    }

    if (!chosenBlob || chosenBlob.size > MAX_UPLOAD_BYTES) {
      throw new Error('VIDEO_TOO_LARGE');
    }

    const posterDataUrl = renderPosterDataUrl(img, natW, natH);

    return {
      mediaType: 'image',
      mimeType: 'image/jpeg',
      blob: chosenBlob,
      posterDataUrl,
      durationSec: 0,
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function normalizeVideoMimeType(file: File, allowUnknownFallback = false): string {
  const raw = (file.type || '').toLowerCase().split(';')[0].trim();
  if (
    raw === 'video/mp4' ||
    raw === 'video/webm' ||
    raw === 'video/quicktime'
  ) {
    return raw;
  }
  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.webm')) return 'video/webm';
  if (lowerName.endsWith('.mov')) return 'video/quicktime';
  if (
    lowerName.endsWith('.mp4') ||
    lowerName.endsWith('.m4v') ||
    lowerName.endsWith('.3gp') ||
    lowerName.endsWith('.3gpp') ||
    lowerName.endsWith('.mkv') ||
    lowerName.endsWith('.avi') ||
    lowerName.endsWith('.mpeg') ||
    lowerName.endsWith('.mpg')
  ) {
    return 'video/mp4';
  }
  if (raw.startsWith('video/')) return 'video/mp4';
  if (
    allowUnknownFallback &&
    !raw.startsWith('image/') &&
    !raw.startsWith('audio/')
  ) {
    return 'video/mp4';
  }
  return '';
}

async function captureVideoPoster(
  objectUrl: string,
  duration: number,
  width: number,
  height: number,
): Promise<string> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('timeout')), 4000);
      video.onloadeddata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('error'));
      };
    });

    const seekTarget = Math.min(0.4, Math.max(0, duration * 0.2));
    if (seekTarget > 0.05) {
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(resolve, 1200);
        video.onseeked = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        try {
          video.currentTime = seekTarget;
        } catch {
          window.clearTimeout(timeout);
          resolve();
        }
      });
    }

    return renderPosterDataUrl(video, width, height);
  } catch {
    return '';
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

async function compressShortVideo(
  objectUrl: string,
  durationSec: number,
  srcWidth: number,
  srcHeight: number,
  onProgress?: (pct: number) => void,
  options?: { maxBytes?: number; targetBitrateFloor?: number; signal?: AbortSignal },
): Promise<{ blob: Blob; mimeType: string; width: number; height: number }> {
  if (options?.signal?.aborted) {
    throw new Error('ABORTED');
  }
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('VIDEO_TOO_LARGE');
  }

  const preferredMimes = [
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  const supportedMime = preferredMimes.find((m) =>
    MediaRecorder.isTypeSupported(m),
  );
  if (!supportedMime) {
    throw new Error('VIDEO_TOO_LARGE');
  }

  const maxEdge = 480;
  const scale = Math.min(1, maxEdge / Math.max(1, srcWidth, srcHeight));
  const outW = Math.max(2, Math.round((srcWidth * scale) / 2) * 2);
  const outH = Math.max(2, Math.round((srcHeight * scale) / 2) * 2);

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.captureStream !== 'function') {
    throw new Error('VIDEO_TOO_LARGE');
  }

  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  video.muted = false;
  video.volume = 0.001;
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      if (options?.signal?.aborted) {
        reject(new Error('ABORTED'));
        return;
      }
      const timeout = window.setTimeout(
        () => reject(new Error('VIDEO_TOO_LARGE')),
        5000,
      );
      const onAbort = () => {
        window.clearTimeout(timeout);
        reject(new Error('ABORTED'));
      };
      options?.signal?.addEventListener('abort', onAbort, { once: true });
      video.oncanplay = () => {
        window.clearTimeout(timeout);
        options?.signal?.removeEventListener('abort', onAbort);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        options?.signal?.removeEventListener('abort', onAbort);
        reject(new Error('VIDEO_TOO_LARGE'));
      };
    });

    const canvasStream = canvas.captureStream(24);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    const capFn = (
      video as HTMLVideoElement & {
        captureStream?: () => MediaStream;
        mozCaptureStream?: () => MediaStream;
      }
    ).captureStream ||
      (
        video as HTMLVideoElement & {
          mozCaptureStream?: () => MediaStream;
        }
      ).mozCaptureStream;
    if (typeof capFn === 'function') {
      try {
        const videoStream = capFn.call(video);
        for (const audioTrack of videoStream.getAudioTracks()) {
          tracks.push(audioTrack);
        }
      } catch {
        // Proceed with video-only track if audio capture is restricted
      }
    }

    const combinedStream = new MediaStream(tracks);
    const maxAllowedBytes = options?.maxBytes ?? MAX_UPLOAD_BYTES;
    const budgetBytes = Math.min(maxAllowedBytes, 8_000_000);
    const targetBps = Math.min(
      850_000,
      Math.max(
        options?.targetBitrateFloor ?? 300_000,
        Math.floor((budgetBytes * 8) / Math.max(1, durationSec)),
      ),
    );
    const recorder = new MediaRecorder(combinedStream, {
      mimeType: supportedMime,
      videoBitsPerSecond: targetBps,
    });

    const recordedChunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        recordedChunks.push(e.data);
      }
    };

    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        const cleanMime = supportedMime.startsWith('video/mp4')
          ? 'video/mp4'
          : 'video/webm';
        resolve(new Blob(recordedChunks, { type: cleanMime }));
      };
      recorder.onerror = () => reject(new Error('VIDEO_TOO_LARGE'));
    });

    let rafId = 0;
    const drawFrame = () => {
      if (options?.signal?.aborted) return;
      ctx.drawImage(video, 0, 0, outW, outH);
      if (durationSec > 0) {
        onProgress?.(
          Math.min(99, Math.round((video.currentTime / durationSec) * 100)),
        );
      }
      if (!video.paused && !video.ended) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    recorder.start(250);
    try {
      await video.play();
    } catch {
      video.muted = true;
      await video.play();
    }
    rafId = window.requestAnimationFrame(drawFrame);

    await new Promise<void>((resolve, reject) => {
      if (options?.signal?.aborted) {
        reject(new Error('ABORTED'));
        return;
      }
      const timer = window.setTimeout(resolve, (durationSec + 2) * 1000);
      const onAbort = () => {
        window.clearTimeout(timer);
        reject(new Error('ABORTED'));
      };
      options?.signal?.addEventListener('abort', onAbort, { once: true });
      video.onended = () => {
        window.clearTimeout(timer);
        options?.signal?.removeEventListener('abort', onAbort);
        resolve();
      };
    });

    window.cancelAnimationFrame(rafId);
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    for (const track of combinedStream.getTracks()) {
      track.stop();
    }

    if (options?.signal?.aborted) {
      throw new Error('ABORTED');
    }

    const blob = await donePromise;
    onProgress?.(100);

    if (blob.size <= 0 || blob.size > maxAllowedBytes) {
      throw new Error('VIDEO_TOO_LARGE');
    }

    return {
      blob,
      mimeType: blob.type || 'video/webm',
      width: outW,
      height: outH,
    };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
}

export interface ProcessVideoOptions {
  maxDurationSec: number;
  maxBytes: number;
  allowRealtimeCompression?: boolean;
  allowUnknownExtension?: boolean;
  onCompressProgress?: (pct: number) => void;
}

export async function processVideoForUpload(
  file: File,
  options: ProcessVideoOptions,
): Promise<ProcessedPostMedia> {
  if (file.size <= 0) {
    throw new Error('INVALID_MEDIA');
  }
  const mimeType = normalizeVideoMimeType(
    file,
    Boolean(options.allowUnknownExtension),
  );
  if (!mimeType) {
    throw new Error('INVALID_MEDIA');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const meta = await new Promise<{
      duration: number;
      width: number;
      height: number;
    }>((resolve, reject) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      let settled = false;
      const finish = (duration: number, width: number, height: number) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        video.removeAttribute('src');
        resolve({ duration, width, height });
      };
      const timeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('INVALID_MEDIA'));
      }, 15000);

      video.onloadedmetadata = () => {
        const width = Math.min(4096, Math.max(0, video.videoWidth || 0));
        const height = Math.min(4096, Math.max(0, video.videoHeight || 0));
        if (Number.isFinite(video.duration) && video.duration > 0) {
          finish(video.duration, width || 720, height || 1280);
          return;
        }
        // Some Android WebM/fragmented MP4 files report Infinity duration until sought
        const fallbackWait = window.setTimeout(() => {
          const resolvedDuration =
            Number.isFinite(video.duration) && video.duration > 0
              ? video.duration
              : 0;
          if (resolvedDuration > 0 || (width > 0 && height > 0)) {
            finish(resolvedDuration, width || 720, height || 1280);
          } else {
            settled = true;
            window.clearTimeout(timeout);
            reject(new Error('INVALID_MEDIA'));
          }
        }, 1200);
        video.ondurationchange = () => {
          if (Number.isFinite(video.duration) && video.duration > 0) {
            window.clearTimeout(fallbackWait);
            finish(
              video.duration,
              Math.min(4096, Math.max(1, video.videoWidth || 720)),
              Math.min(4096, Math.max(1, video.videoHeight || 1280)),
            );
          }
        };
        try {
          if (video.duration === Infinity) {
            video.currentTime = 1e6;
          }
        } catch {
          // Wait for fallbackWait
        }
      };
      video.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        reject(new Error('INVALID_MEDIA'));
      };
      video.src = objectUrl;
    });

    if (meta.duration > options.maxDurationSec + 0.5) {
      throw new Error('VIDEO_TOO_LONG');
    }

    const durationSec =
      meta.duration > 0
        ? Math.max(1, Math.min(options.maxDurationSec, Math.round(meta.duration)))
        : 0;
    const posterDataUrl = await captureVideoPoster(
      objectUrl,
      meta.duration > 0 ? meta.duration : 1,
      meta.width,
      meta.height,
    );

    if (file.size <= options.maxBytes) {
      return {
        mediaType: 'video',
        mimeType,
        blob: file,
        posterDataUrl,
        durationSec,
        width: meta.width,
        height: meta.height,
      };
    }

    if (
      options.allowRealtimeCompression &&
      meta.duration > 0 &&
      meta.duration <= MAX_SHORT_VIDEO_SECONDS &&
      file.size <= 45 * 1024 * 1024
    ) {
      const compressed = await compressShortVideo(
        objectUrl,
        meta.duration,
        meta.width,
        meta.height,
        options.onCompressProgress,
      );

      return {
        mediaType: 'video',
        mimeType: compressed.mimeType,
        blob: compressed.blob,
        posterDataUrl,
        durationSec,
        width: compressed.width,
        height: compressed.height,
      };
    }

    throw new Error('VIDEO_TOO_LARGE');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function prepareChatVideoMetadata(
  file: File,
  maxDurationSec: number,
  maxBytes = MAX_CHANNEL_STORAGE_BYTES,
  skipPoster = false,
): Promise<PreparedChatVideoMeta> {
  const mimeType = normalizeVideoMimeType(file, true);
  if (!mimeType) {
    throw new Error('INVALID_MEDIA');
  }
  if (file.size <= 0) {
    throw new Error('INVALID_MEDIA');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    let meta: { duration: number; width: number; height: number } | null = null;
    try {
      meta = await new Promise<{
        duration: number;
        width: number;
        height: number;
      }>((resolve, reject) => {
        const video = document.createElement('video');
        video.preload = 'metadata';
        video.muted = true;
        video.playsInline = true;
        let settled = false;
        const finish = (duration: number, width: number, height: number) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          video.removeAttribute('src');
          resolve({ duration, width, height });
        };
        const timeout = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          reject(new Error('METADATA_UNAVAILABLE'));
        }, 8000);
        video.onloadedmetadata = () => {
          const width = Math.min(4096, Math.max(1, video.videoWidth || 720));
          const height = Math.min(4096, Math.max(1, video.videoHeight || 1280));
          if (Number.isFinite(video.duration) && video.duration > 0) {
            finish(video.duration, width, height);
            return;
          }
          const fallbackWait = window.setTimeout(() => {
            const resolvedDuration =
              Number.isFinite(video.duration) && video.duration > 0
                ? video.duration
                : 0;
            finish(resolvedDuration, width, height);
          }, 1200);
          video.ondurationchange = () => {
            if (Number.isFinite(video.duration) && video.duration > 0) {
              window.clearTimeout(fallbackWait);
              finish(
                video.duration,
                Math.min(4096, Math.max(1, video.videoWidth || 720)),
                Math.min(4096, Math.max(1, video.videoHeight || 1280)),
              );
            }
          };
          try {
            if (video.duration === Infinity) {
              video.currentTime = 1e6;
            }
          } catch {
            // Wait for fallbackWait
          }
        };
        video.onerror = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          reject(new Error('METADATA_UNAVAILABLE'));
        };
        video.src = objectUrl;
      });
    } catch {
      meta = null;
    }

    if (meta && meta.duration > maxDurationSec) {
      throw new Error('VIDEO_TOO_LONG');
    }
    // Allow slightly oversized raw files up to 220MB if short enough to compress cleanly
    if (
      file.size > maxBytes &&
      (!meta || meta.duration <= 0 || meta.duration > 90 || file.size > 220 * 1024 * 1024)
    ) {
      throw new Error('VIDEO_TOO_LARGE');
    }

    if (!meta || meta.duration <= 0) {
      if (maxBytes === MAX_CLOUDINARY_VIDEO_BYTES && file.size <= maxBytes) {
        // Let Cloudinary inspect duration on upload for codecs/containers the browser metadata reader skips
        return {
          file,
          mimeType,
          posterDataUrl: '',
          durationSec: 0,
          width: meta?.width || 720,
          height: meta?.height || 1280,
        };
      }
      throw new Error('INVALID_MEDIA');
    }

    const durationSec = Math.max(
      1,
      Math.min(maxDurationSec, Math.round(meta.duration)),
    );
    const posterDataUrl = skipPoster
      ? ''
      : await captureVideoPoster(
          objectUrl,
          meta.duration,
          meta.width,
          meta.height,
        ).catch(() => '');

    return {
      file,
      mimeType,
      posterDataUrl,
      durationSec,
      width: meta.width,
      height: meta.height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function maybeCompressChatVideo(params: {
  meta: PreparedChatVideoMeta;
  maxBytes?: number;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<ProcessedPostMedia> {
  const {
    meta,
    maxBytes = MAX_CHANNEL_STORAGE_BYTES,
    onProgress,
    signal,
  } = params;
  if (signal?.aborted) {
    throw new Error('ABORTED');
  }

  const { file, mimeType, posterDataUrl, durationSec, width, height } = meta;
  const bytesPerSec = file.size / Math.max(1, durationSec);
  const shouldCompressForSpeed =
    file.size > CHAT_VIDEO_COMPRESS_THRESHOLD_BYTES &&
    durationSec <= 90 &&
    file.size <= 65 * 1024 * 1024 &&
    bytesPerSec > 150_000;

  if (shouldCompressForSpeed) {
    const objectUrl = URL.createObjectURL(file);
    try {
      const compressed = await compressShortVideo(
        objectUrl,
        durationSec,
        width,
        height,
        onProgress,
        { maxBytes, targetBitrateFloor: 280_000, signal },
      );
      if (compressed.blob.size > 0 && compressed.blob.size < file.size * 0.85) {
        return {
          mediaType: 'video',
          mimeType: compressed.mimeType,
          blob: compressed.blob,
          posterDataUrl,
          durationSec,
          width: compressed.width,
          height: compressed.height,
        };
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'ABORTED') {
        throw err;
      }
      // Fall back transparently to uploading original file if within limit
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  if (signal?.aborted) {
    throw new Error('ABORTED');
  }
  if (file.size > maxBytes) {
    throw new Error('VIDEO_TOO_LARGE');
  }

  return {
    mediaType: 'video',
    mimeType,
    blob: file,
    posterDataUrl,
    durationSec,
    width,
    height,
  };
}

export async function processShortVideoForPost(
  file: File,
  onCompressProgress?: (pct: number) => void,
): Promise<ProcessedPostMedia> {
  const cloudinaryReady = isCloudinaryConfigured();
  return processVideoForUpload(file, {
    maxDurationSec: MAX_SHORT_VIDEO_SECONDS,
    maxBytes: cloudinaryReady ? MAX_CLOUDINARY_VIDEO_BYTES : MAX_UPLOAD_BYTES,
    allowRealtimeCompression: !cloudinaryReady,
    allowUnknownExtension: true,
    onCompressProgress,
  });
}

export async function uploadFeedPostMedia(params: {
  authorId: string;
  media: ProcessedPostMedia;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ mediaId?: string; mediaUrl?: string }> {
  const { authorId, media, onProgress, signal } = params;
  if (signal?.aborted) {
    throw new Error('ABORTED');
  }

  if (isCloudinaryConfigured()) {
    try {
      const uploaded = await uploadToCloudinary({
        file: media.blob,
        resourceType: media.mediaType,
        scope: 'posts',
        optimizePreset:
          media.mediaType === 'video' ? 'feed_video' : 'feed_image',
        onProgress,
        signal,
      });
      return { mediaUrl: uploaded.optimizedUrl };
    } catch (err) {
      if (err instanceof Error && err.message === 'ABORTED') {
        throw err;
      }
      if (
        media.blob.size > MAX_CLOUDINARY_VIDEO_BYTES ||
        media.durationSec > MAX_SHORT_VIDEO_SECONDS
      ) {
        throw err;
      }
      onProgress?.(0);
    }
  }

  const mediaId = await uploadPostMedia({
    authorId,
    media,
    maxBytes: MAX_CLOUDINARY_VIDEO_BYTES,
    maxChunks: MAX_SCOPED_CHUNKS,
    onProgress,
    signal,
  });
  return { mediaId };
}

export async function uploadSponsoredAdMedia(params: {
  authorId: string;
  media: ProcessedPostMedia;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ mediaId?: string; mediaUrl?: string }> {
  const { authorId, media, onProgress, signal } = params;
  if (signal?.aborted) {
    throw new Error('ABORTED');
  }

  if (isCloudinaryConfigured()) {
    try {
      const uploaded = await uploadToCloudinary({
        file: media.blob,
        resourceType: media.mediaType,
        scope: 'posts',
        optimizePreset:
          media.mediaType === 'video' ? 'feed_video' : 'feed_image',
        onProgress,
        signal,
      });
      return { mediaUrl: uploaded.optimizedUrl };
    } catch (err) {
      if (err instanceof Error && err.message === 'ABORTED') {
        throw err;
      }
      if (
        media.blob.size > MAX_CLOUDINARY_VIDEO_BYTES ||
        media.durationSec > MAX_SHORT_VIDEO_SECONDS
      ) {
        throw err;
      }
      onProgress?.(0);
    }
  }

  const mediaId = await uploadPostMedia({
    authorId,
    media,
    maxBytes: MAX_CLOUDINARY_VIDEO_BYTES,
    maxChunks: MAX_SCOPED_CHUNKS,
    onProgress,
    signal,
  });
  return { mediaId };
}

export async function uploadCourseLessonVideo(params: {
  file: File;
  skipPoster?: boolean;
  onProgress?: (pct: number) => void;
  onProgressDetail?: (info: {
    pct: number;
    loadedBytes: number;
    totalBytes: number;
    speedBps?: number;
  }) => void;
  signal?: AbortSignal;
}): Promise<{
  videoUrl: string;
  durationSec: number;
  durationLabel: string;
  posterDataUrl: string;
}> {
  const { file, skipPoster = false, onProgress, onProgressDetail, signal } = params;
  if (signal?.aborted) {
    throw new Error('ABORTED');
  }
  if (!isCloudinaryConfigured()) {
    throw new Error('VIDEO_UPLOAD_UNAVAILABLE');
  }

  const meta = await prepareChatVideoMetadata(
    file,
    MAX_COURSE_VIDEO_SECONDS,
    MAX_CLOUDINARY_VIDEO_BYTES,
    skipPoster,
  );

  if (signal?.aborted) {
    throw new Error('ABORTED');
  }

  let uploadBlob: Blob = meta.file;
  if (uploadBlob.size > MAX_CLOUDINARY_VIDEO_BYTES) {
    const compressed = await maybeCompressChatVideo({
      meta,
      maxBytes: MAX_CLOUDINARY_VIDEO_BYTES,
      onProgress: (pct) => onProgress?.(Math.min(45, Math.round(pct * 0.45))),
      signal,
    });
    uploadBlob = compressed.blob;
  }

  const hasCompressionStep = meta.file.size > MAX_CLOUDINARY_VIDEO_BYTES;
  const uploaded = await uploadToCloudinary({
    file: uploadBlob,
    resourceType: 'video',
    scope: 'courses',
    optimizePreset: 'chat_video',
    onProgress: (pct) =>
      onProgress?.(
        hasCompressionStep
          ? Math.min(100, 45 + Math.round(pct * 0.55))
          : pct,
      ),
    onProgressDetail: (info) =>
      onProgressDetail?.({
        ...info,
        pct: hasCompressionStep
          ? Math.min(100, 45 + Math.round(info.pct * 0.55))
          : info.pct,
      }),
    signal,
  });

  const candidateUrl =
    uploaded.optimizedUrl.length <= 512
      ? uploaded.optimizedUrl
      : uploaded.secureUrl;
  if (!candidateUrl || candidateUrl.length > 512) {
    throw new Error('VIDEO_URL_TOO_LONG');
  }

  const resolvedDurationSec =
    meta.durationSec > 0
      ? meta.durationSec
      : typeof uploaded.duration === 'number' && Number.isFinite(uploaded.duration) && uploaded.duration > 0
        ? Math.round(uploaded.duration)
        : 0;

  return {
    videoUrl: candidateUrl,
    durationSec: resolvedDurationSec,
    durationLabel:
      resolvedDurationSec > 0
        ? formatMediaDuration(resolvedDurationSec)
        : '15 mins',
    posterDataUrl: meta.posterDataUrl,
  };
}

export async function uploadAvatarToCloudinary(
  file: File,
): Promise<string | null> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a JPEG, PNG, or WebP image.');
  }
  if (file.size > MAX_CLOUDINARY_IMAGE_BYTES) {
    throw new Error('Selected image is too large. Please try a smaller photo.');
  }
  if (!isCloudinaryConfigured()) {
    return null;
  }
  try {
    const uploaded = await uploadToCloudinary({
      file,
      resourceType: 'image',
      scope: 'avatars',
      optimizePreset: 'avatar',
    });
    return uploaded.optimizedUrl;
  } catch {
    return null;
  }
}

export async function uploadPostMedia(params: {
  authorId: string;
  media: ProcessedPostMedia;
  visibility?: 'public' | 'scoped';
  allowedUids?: string[];
  channelId?: string;
  maxBytes?: number;
  maxChunks?: number;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const {
    authorId,
    media,
    visibility = 'public',
    allowedUids,
    channelId,
    maxBytes = MAX_UPLOAD_BYTES,
    maxChunks = 30,
    onProgress,
    signal,
  } = params;
  if (signal?.aborted) {
    throw new Error('ABORTED');
  }
  const totalBytes = media.blob.size;
  if (totalBytes <= 0 || totalBytes > maxBytes) {
    throw new Error('VIDEO_TOO_LARGE');
  }

  const chunkCount = Math.ceil(totalBytes / CHUNK_RAW_BYTES);
  if (chunkCount < 1 || chunkCount > maxChunks) {
    throw new Error('VIDEO_TOO_LARGE');
  }

  const safeAllowedUids =
    visibility === 'scoped'
      ? Array.from(new Set([authorId, ...(allowedUids ?? [])])).slice(0, 50)
      : undefined;

  const mediaRef = doc(collection(db, 'media'));
  const mediaId = mediaRef.id;
  onProgress?.(3);

  const metaDoc: Record<string, unknown> = {
    authorId,
    mediaType: media.mediaType,
    mimeType: media.mimeType,
    chunkCount,
    totalBytes,
    durationSec: media.durationSec,
    width: media.width,
    height: media.height,
    visibility,
    createdAt: serverTimestamp(),
  };
  if (safeAllowedUids) {
    metaDoc.allowedUids = safeAllowedUids;
  }
  if (channelId) {
    metaDoc.channelId = channelId;
  }

  try {
    await setDoc(mediaRef, metaDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `media/${mediaId}`);
  }

  let completed = 0;
  let nextIndex = 0;
  const concurrency = Math.min(chunkCount, chunkCount > 8 ? 8 : 4);

  const uploadChunkWithRetry = async (index: number) => {
    const start = index * CHUNK_RAW_BYTES;
    const end = Math.min(totalBytes, start + CHUNK_RAW_BYTES);
    const sliceBuffer = await media.blob.slice(start, end).arrayBuffer();
    const chunkData = bytesToBase64(new Uint8Array(sliceBuffer));
    const chunkRef = doc(db, 'media', mediaId, 'chunks', `c_${index}`);

    let attempt = 0;
    while (true) {
      if (signal?.aborted) {
        throw new Error('ABORTED');
      }
      const chunkDoc: Record<string, unknown> = {
        mediaId,
        authorId,
        index,
        data: chunkData,
        createdAt: serverTimestamp(),
      };
      if (safeAllowedUids) {
        chunkDoc.visibility = 'scoped';
        chunkDoc.allowedUids = safeAllowedUids;
      } else {
        chunkDoc.visibility = 'public';
      }
      try {
        await setDoc(chunkRef, chunkDoc);
        return;
      } catch (error) {
        const code = (error as { code?: string })?.code ?? '';
        if (
          attempt < 2 &&
          code !== 'permission-denied' &&
          !signal?.aborted
        ) {
          attempt += 1;
          await new Promise((r) => window.setTimeout(r, attempt * 400));
          continue;
        }
        handleFirestoreError(
          error,
          OperationType.CREATE,
          `media/${mediaId}/chunks/c_${index}`,
        );
      }
    }
  };

  try {
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (true) {
          if (signal?.aborted) {
            throw new Error('ABORTED');
          }
          const idx = nextIndex;
          nextIndex += 1;
          if (idx >= chunkCount) break;
          await uploadChunkWithRetry(idx);
          completed += 1;
          onProgress?.(
            Math.min(99, Math.round(3 + (completed / chunkCount) * 96)),
          );
        }
      }),
    );
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.message === 'ABORTED')) {
      void deletePostMediaBestEffort(mediaId);
      throw new Error('ABORTED');
    }
    throw err;
  }

  const cachedBlobUrl = URL.createObjectURL(media.blob);
  mediaUrlCache.set(mediaId, cachedBlobUrl);
  onProgress?.(100);
  return mediaId;
}

function getFileExtensionForMime(mimeType: string): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  if (mimeType === 'video/webm') return 'webm';
  if (mimeType === 'video/quicktime') return 'mov';
  if (mimeType.startsWith('image/')) return 'jpg';
  return 'mp4';
}

async function uploadToFirebaseStorage(params: {
  path: string;
  blob: Blob;
  mimeType: string;
  onProgress?: (pct: number) => void;
}): Promise<string> {
  const { path, blob, mimeType, onProgress } = params;
  const targetRef = storageRef(storage, path);
  const task = uploadBytesResumable(targetRef, blob, {
    contentType: mimeType,
    cacheControl: 'public, max-age=31536000',
  });

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let lastProgressAt = Date.now();
    const stallTimer = window.setInterval(() => {
      if (settled) return;
      if (Date.now() - lastProgressAt > 25000) {
        settled = true;
        window.clearInterval(stallTimer);
        try {
          task.cancel();
        } catch {
          // ignore
        }
        reject(new Error('STORAGE_UNAVAILABLE'));
      }
    }, 3000);

    task.on(
      'state_changed',
      (snap) => {
        lastProgressAt = Date.now();
        if (snap.totalBytes > 0) {
          onProgress?.(
            Math.min(99, Math.round((snap.bytesTransferred / snap.totalBytes) * 100)),
          );
        }
      },
      (err) => {
        if (settled) return;
        settled = true;
        window.clearInterval(stallTimer);
        reject(err);
      },
      () => {
        if (settled) return;
        settled = true;
        window.clearInterval(stallTimer);
        resolve();
      },
    );
  });

  const url = await getDownloadURL(task.snapshot.ref);
  onProgress?.(100);
  return url;
}

export async function uploadChatOrChannelMedia(params: {
  authorId: string;
  media: ProcessedPostMedia;
  scope: 'dm' | 'group' | 'channel';
  visibility: 'public' | 'scoped';
  allowedUids?: string[];
  channelId?: string;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ mediaId?: string; mediaUrl?: string }> {
  const {
    authorId,
    media,
    scope,
    visibility,
    allowedUids,
    channelId,
    onProgress,
    signal,
  } = params;

  if (signal?.aborted) {
    throw new Error('ABORTED');
  }

  if (isCloudinaryConfigured()) {
    try {
      const uploaded = await uploadToCloudinary({
        file: media.blob,
        resourceType: media.mediaType,
        scope,
        optimizePreset:
          media.mediaType === 'video' ? 'chat_video' : 'chat_image',
        onProgress,
        signal,
      });
      return { mediaUrl: uploaded.optimizedUrl };
    } catch (err) {
      if (err instanceof Error && err.message === 'ABORTED') {
        throw err;
      }
      // Fall back to Firebase Storage or Firestore chunk storage if needed
    }
  }

  const storageEnabled =
    import.meta.env.VITE_ENABLE_FIREBASE_STORAGE === 'true';

  if (
    storageEnabled &&
    media.mediaType === 'video' &&
    media.blob.size > 5 * 1024 * 1024
  ) {
    const uniqueId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const ext = getFileExtensionForMime(media.mimeType);
    const path = channelId
      ? `media/${scope}/${channelId}/${authorId}/${uniqueId}.${ext}`
      : `media/${scope}/${authorId}/${uniqueId}.${ext}`;
    try {
      const mediaUrl = await uploadToFirebaseStorage({
        path,
        blob: media.blob,
        mimeType: media.mimeType,
        onProgress,
      });
      return { mediaUrl };
    } catch {
      // Fall back transparently to free Firestore chunk storage
    }
  }

  const mediaId = await uploadPostMedia({
    authorId,
    media,
    visibility,
    allowedUids,
    channelId,
    maxBytes: MAX_SCOPED_CHUNK_UPLOAD_BYTES,
    maxChunks: MAX_SCOPED_CHUNKS,
    onProgress,
    signal,
  });
  return { mediaId };
}

export async function loadPostMediaUrl(
  mediaId: string,
  fallbackMimeType?: string,
  onProgress?: (pct: number) => void,
): Promise<string> {
  const existing = mediaUrlCache.get(mediaId);
  if (existing) return existing;

  const inflight = inflightMediaLoads.get(mediaId);
  if (inflight) return inflight;

  const task = (async () => {
    const metaSnap = await getDoc(doc(db, 'media', mediaId));
    const metaData = metaSnap.exists() ? metaSnap.data() : null;
    const mimeType = metaData
      ? String(metaData.mimeType || fallbackMimeType || 'video/mp4')
      : fallbackMimeType || 'video/mp4';
    const chunkCount = metaData ? Number(metaData.chunkCount ?? 0) : 0;

    let parts: BlobPart[] = [];
    if (chunkCount > 0) {
      const orderedParts = new Array<BlobPart | null>(chunkCount).fill(null);
      const concurrency = Math.min(chunkCount, chunkCount > 12 ? 10 : 6);
      let nextIdx = 0;
      let loaded = 0;
      await Promise.all(
        Array.from({ length: concurrency }, async () => {
          while (true) {
            const idx = nextIdx;
            nextIdx += 1;
            if (idx >= chunkCount) break;
            const d = await getDoc(doc(db, 'media', mediaId, 'chunks', `c_${idx}`));
            if (d.exists()) {
              const raw = String(d.data().data ?? '');
              if (raw.length > 0) {
                orderedParts[idx] = base64ToBytes(raw);
              }
            }
            loaded += 1;
            onProgress?.(Math.min(99, Math.round((loaded / chunkCount) * 100)));
          }
        }),
      );
      parts = orderedParts.filter((p): p is BlobPart => p !== null);
    } else {
      const chunksSnap = await getDocs(
        query(
          collection(db, 'media', mediaId, 'chunks'),
          where('mediaId', '==', mediaId),
          where('visibility', '==', 'public'),
        ),
      );
      const ordered = chunksSnap.docs
        .map((d) => ({
          index: Number(d.data().index ?? 0),
          data: String(d.data().data ?? ''),
        }))
        .filter((c) => c.data.length > 0)
        .sort((a, b) => a.index - b.index);
      for (const c of ordered) {
        parts.push(base64ToBytes(c.data));
        c.data = '';
      }
    }

    if (parts.length === 0) {
      throw new Error('Media unavailable');
    }

    const blob = new Blob(parts, { type: mimeType });
    const url = URL.createObjectURL(blob);
    mediaUrlCache.set(mediaId, url);
    onProgress?.(100);
    return url;
  })().finally(() => {
    inflightMediaLoads.delete(mediaId);
  });

  inflightMediaLoads.set(mediaId, task);
  return task;
}

export async function deletePostMediaBestEffort(mediaId: string): Promise<void> {
  try {
    const metaSnap = await getDoc(doc(db, 'media', mediaId)).catch(() => null);
    const chunkCount = metaSnap?.exists()
      ? Number(metaSnap.data().chunkCount ?? 0)
      : 0;
    if (chunkCount > 0) {
      const deletes = Array.from({ length: chunkCount }, (_, i) =>
        deleteDoc(doc(db, 'media', mediaId, 'chunks', `c_${i}`)).catch(() => {}),
      );
      await Promise.all(deletes);
    }
    await deleteDoc(doc(db, 'media', mediaId)).catch(() => {});
  } catch {
    // Ignore best-effort cleanup errors
  }
}

export function formatMediaDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
