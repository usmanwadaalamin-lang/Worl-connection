import { getRuntimePublicConfig } from './publicConfig';

export type CloudinaryFolderScope =
  | 'posts'
  | 'dm'
  | 'group'
  | 'channel'
  | 'avatars'
  | 'courses';

export type CloudinaryOptimizePreset =
  | 'feed_image'
  | 'feed_video'
  | 'chat_image'
  | 'chat_video'
  | 'avatar';

export interface CloudinaryConfig {
  cloudName: string;
  uploadPreset: string;
}

export interface CloudinaryUploadResult {
  secureUrl: string;
  optimizedUrl: string;
  publicId: string;
  width?: number;
  height?: number;
  duration?: number;
}

const DEFAULT_CLOUDINARY_CLOUD_NAME = 'arv5g9vg';
const DEFAULT_CLOUDINARY_UPLOAD_PRESET = 'world_connection';
export const MAX_CLOUDINARY_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_CLOUDINARY_VIDEO_BYTES = 100 * 1024 * 1024;

let cloudinaryBlockedByConfig = false;

function isSafeCloudinaryCloudName(value: string): boolean {
  return (
    Boolean(value) &&
    !/^\d{8,}$/.test(value) &&
    /^[a-z0-9][a-z0-9_-]{1,63}$/.test(value)
  );
}

function isSafeCloudinaryPreset(value: string, rawCloudName: string): boolean {
  if (!value || /^\d{8,}$/.test(rawCloudName)) return false;
  const looksLikeSecret =
    value.length >= 20 &&
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /\d/.test(value);
  return !looksLikeSecret && /^[A-Za-z0-9_-]{2,64}$/.test(value);
}

export function getCloudinaryConfig(): CloudinaryConfig {
  const runtime = getRuntimePublicConfig();
  const envCloud = String(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();
  const envPreset = String(
    import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '',
  ).trim();
  const candidateCloud = runtime.cloudinaryCloudName || envCloud;
  const candidatePreset = runtime.cloudinaryUploadPreset || envPreset;

  const cloudName = isSafeCloudinaryCloudName(candidateCloud)
    ? candidateCloud
    : DEFAULT_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = isSafeCloudinaryPreset(candidatePreset, candidateCloud)
    ? candidatePreset
    : DEFAULT_CLOUDINARY_UPLOAD_PRESET;
  return { cloudName, uploadPreset };
}

export function isCloudinaryConfigured(): boolean {
  if (cloudinaryBlockedByConfig) return false;
  const { cloudName, uploadPreset } = getCloudinaryConfig();
  return Boolean(cloudName && uploadPreset);
}

const PRESET_TRANSFORMS: Record<CloudinaryOptimizePreset, string> = {
  avatar: 'c_fill,g_face,w_400,h_400,f_auto,q_auto:good',
  feed_image: 'c_limit,w_1440,f_auto,q_auto:good',
  chat_image: 'c_limit,w_1280,f_auto,q_auto:good',
  feed_video: 'f_auto,q_auto:good',
  chat_video: 'f_auto,q_auto:good',
};

export function optimizeCloudinaryUrl(
  url: string,
  preset: CloudinaryOptimizePreset,
): string {
  if (!url || !url.startsWith('https://res.cloudinary.com/')) {
    return url;
  }
  const transform = PRESET_TRANSFORMS[preset];
  const marker = url.includes('/video/upload/')
    ? '/video/upload/'
    : url.includes('/image/upload/')
      ? '/image/upload/'
      : null;
  if (!marker) return url;

  const idx = url.indexOf(marker);
  const prefix = url.slice(0, idx + marker.length);
  const rest = url.slice(idx + marker.length);

  // Skip if an optimization transform segment is already present
  if (/^(c_|w_|h_|f_|q_)/.test(rest)) {
    return url;
  }

  const transformed = `${prefix}${transform}/${rest}`;
  return transformed.length <= 1024 ? transformed : url;
}

export function stripCloudinaryTransform(url: string): string {
  if (!url || !url.startsWith('https://res.cloudinary.com/')) {
    return url;
  }
  const marker = url.includes('/video/upload/')
    ? '/video/upload/'
    : url.includes('/image/upload/')
      ? '/image/upload/'
      : null;
  if (!marker) return url;
  const idx = url.indexOf(marker);
  const prefix = url.slice(0, idx + marker.length);
  const rest = url.slice(idx + marker.length);
  if (!/^(c_|w_|h_|f_|q_)/.test(rest)) {
    return url;
  }
  const slashIdx = rest.indexOf('/');
  if (slashIdx <= 0) return url;
  return `${prefix}${rest.slice(slashIdx + 1)}`;
}

export async function uploadToCloudinary(params: {
  file: Blob;
  resourceType: 'image' | 'video';
  scope: CloudinaryFolderScope;
  optimizePreset: CloudinaryOptimizePreset;
  onProgress?: (pct: number) => void;
  onProgressDetail?: (info: {
    pct: number;
    loadedBytes: number;
    totalBytes: number;
    speedBps?: number;
  }) => void;
  signal?: AbortSignal;
}): Promise<CloudinaryUploadResult> {
  const {
    file,
    resourceType,
    scope,
    optimizePreset,
    onProgress,
    onProgressDetail,
    signal,
  } = params;

  if (signal?.aborted) {
    throw new Error('ABORTED');
  }

  const { cloudName, uploadPreset } = getCloudinaryConfig();
  if (!cloudName || !uploadPreset || cloudinaryBlockedByConfig) {
    throw new Error('CLOUDINARY_NOT_CONFIGURED');
  }

  const maxBytes =
    resourceType === 'video'
      ? MAX_CLOUDINARY_VIDEO_BYTES
      : MAX_CLOUDINARY_IMAGE_BYTES;
  if (file.size <= 0) {
    throw new Error('INVALID_MEDIA');
  }
  if (file.size > maxBytes) {
    throw new Error('VIDEO_TOO_LARGE');
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`;
  const formData = new FormData();
  const ext = resourceType === 'video' ? 'mp4' : 'jpg';
  const filename =
    file instanceof File && file.name ? file.name : `upload_${Date.now()}.${ext}`;
  formData.append('file', file, filename);
  formData.append('upload_preset', uploadPreset);
  formData.append('folder', `world_connection/${scope}`);

  onProgress?.(2);

  const responseJson = await new Promise<Record<string, unknown>>(
    (resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const startedAt = Date.now();
      let settled = false;
      let lastLoaded = -1;
      let stallTimer: number | null = null;
      const STALL_TIMEOUT_MS = 150_000;

      const clearStallTimer = () => {
        if (stallTimer !== null) {
          window.clearTimeout(stallTimer);
          stallTimer = null;
        }
      };

      const cleanup = () => {
        clearStallTimer();
        if (signal) {
          signal.removeEventListener('abort', handleAbort);
        }
      };

      const bumpStallTimer = () => {
        clearStallTimer();
        stallTimer = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          try {
            xhr.abort();
          } catch {
            // ignore
          }
          reject(new Error('CLOUDINARY_NETWORK_ERROR'));
        }, STALL_TIMEOUT_MS);
      };

      const handleAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          xhr.abort();
        } catch {
          // ignore
        }
        reject(new Error('ABORTED'));
      };

      if (signal) {
        signal.addEventListener('abort', handleAbort, { once: true });
      }

      xhr.open('POST', endpoint, true);
      xhr.timeout =
        resourceType === 'video'
          ? scope === 'courses' || file.size > 20 * 1024 * 1024
            ? 600_000
            : 240_000
          : 60_000;

      bumpStallTimer();

      xhr.upload.onprogress = (evt) => {
        if (settled) return;
        if (evt.lengthComputable && evt.total > 0) {
          if (evt.loaded > lastLoaded) {
            lastLoaded = evt.loaded;
            bumpStallTimer();
          }
          const pct = Math.min(98, Math.max(2, Math.round((evt.loaded / evt.total) * 98)));
          const elapsedSec = Math.max(0.3, (Date.now() - startedAt) / 1000);
          const speedBps = Math.round(evt.loaded / elapsedSec);
          onProgress?.(pct);
          onProgressDetail?.({
            pct,
            loadedBytes: evt.loaded,
            totalBytes: evt.total,
            speedBps,
          });
        }
      };

      xhr.onload = () => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          const parsed = JSON.parse(xhr.responseText || '{}') as Record<
            string,
            unknown
          >;
          if (xhr.status >= 200 && xhr.status < 300 && typeof parsed.secure_url === 'string') {
            resolve(parsed);
          } else {
            const errMsg =
              typeof (parsed.error as { message?: unknown } | undefined)?.message === 'string'
                ? String((parsed.error as { message: string }).message)
                : `CLOUDINARY_HTTP_${xhr.status}`;
            if (
              (xhr.status === 400 || xhr.status === 401 || xhr.status === 403) &&
              /api key|preset|whitelisted|disabled|unknown/i.test(errMsg)
            ) {
              cloudinaryBlockedByConfig = true;
            }
            reject(new Error(errMsg));
          }
        } catch {
          reject(new Error('CLOUDINARY_UPLOAD_FAILED'));
        }
      };

      xhr.onerror = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('CLOUDINARY_NETWORK_ERROR'));
      };

      xhr.ontimeout = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('CLOUDINARY_TIMEOUT'));
      };

      xhr.send(formData);
    },
  );

  const rawSecureUrl = String(responseJson.secure_url || '');
  if (!rawSecureUrl.startsWith('https://res.cloudinary.com/')) {
    throw new Error('CLOUDINARY_INVALID_URL');
  }

  const isLargeMp4Video =
    resourceType === 'video' &&
    file.size > 15 * 1024 * 1024 &&
    (file.type === 'video/mp4' || filename.toLowerCase().endsWith('.mp4'));
  const optimizedUrl = isLargeMp4Video
    ? rawSecureUrl
    : optimizeCloudinaryUrl(rawSecureUrl, optimizePreset);
  onProgress?.(100);

  return {
    secureUrl: rawSecureUrl,
    optimizedUrl,
    publicId:
      typeof responseJson.public_id === 'string' ? responseJson.public_id : '',
    width:
      typeof responseJson.width === 'number' ? responseJson.width : undefined,
    height:
      typeof responseJson.height === 'number' ? responseJson.height : undefined,
    duration:
      typeof responseJson.duration === 'number'
        ? responseJson.duration
        : undefined,
  };
}

export interface AcademyAttachmentUploadResult {
  url: string;
  name: string;
  kind: 'image' | 'pdf';
}

export async function uploadAcademyAttachmentToCloudinary(params: {
  file: File;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<AcademyAttachmentUploadResult> {
  const { file, onProgress, signal } = params;
  if (signal?.aborted) {
    throw new Error('ABORTED');
  }
  const { cloudName, uploadPreset } = getCloudinaryConfig();
  if (!cloudName || !uploadPreset || cloudinaryBlockedByConfig) {
    throw new Error('CLOUDINARY_NOT_CONFIGURED');
  }
  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const isImage = file.type.startsWith('image/');
  if (!isPdf && !isImage) {
    throw new Error('Please choose a JPG, PNG, WebP image or a PDF document.');
  }
  if (file.size <= 0 || file.size > MAX_CLOUDINARY_IMAGE_BYTES) {
    throw new Error('Attachment must be under 10 MB.');
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${isPdf ? 'raw' : 'image'}/upload`;
  const formData = new FormData();
  formData.append('file', file, file.name || `academy_${Date.now()}`);
  formData.append('upload_preset', uploadPreset);
  formData.append('folder', 'world_connection/courses');

  onProgress?.(5);

  const responseJson = await new Promise<Record<string, unknown>>(
    (resolve, reject) => {
      const xhr = new XMLHttpRequest();
      let settled = false;

      const handleAbort = () => {
        if (settled) return;
        settled = true;
        try {
          xhr.abort();
        } catch {
          // ignore
        }
        reject(new Error('ABORTED'));
      };
      signal?.addEventListener('abort', handleAbort, { once: true });

      xhr.open('POST', endpoint, true);
      xhr.timeout = 90_000;
      xhr.upload.onprogress = (evt) => {
        if (!settled && evt.lengthComputable && evt.total > 0) {
          onProgress?.(
            Math.min(98, Math.max(5, Math.round((evt.loaded / evt.total) * 98))),
          );
        }
      };
      xhr.onload = () => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', handleAbort);
        try {
          const parsed = JSON.parse(xhr.responseText || '{}') as Record<
            string,
            unknown
          >;
          if (
            xhr.status >= 200 &&
            xhr.status < 300 &&
            typeof parsed.secure_url === 'string'
          ) {
            resolve(parsed);
          } else {
            const errMsg =
              typeof (parsed.error as { message?: unknown } | undefined)
                ?.message === 'string'
                ? String((parsed.error as { message: string }).message)
                : `CLOUDINARY_HTTP_${xhr.status}`;
            reject(new Error(errMsg));
          }
        } catch {
          reject(new Error('CLOUDINARY_UPLOAD_FAILED'));
        }
      };
      xhr.onerror = () => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', handleAbort);
        reject(new Error('CLOUDINARY_NETWORK_ERROR'));
      };
      xhr.ontimeout = () => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', handleAbort);
        reject(new Error('CLOUDINARY_TIMEOUT'));
      };
      xhr.send(formData);
    },
  );

  const rawSecureUrl = String(responseJson.secure_url || '');
  if (!rawSecureUrl.startsWith('https://res.cloudinary.com/')) {
    throw new Error('CLOUDINARY_INVALID_URL');
  }
  onProgress?.(100);

  return {
    url: isImage ? optimizeCloudinaryUrl(rawSecureUrl, 'feed_image') : rawSecureUrl,
    name: file.name.slice(0, 100) || (isPdf ? 'Lesson Guide.pdf' : 'Forex Chart'),
    kind: isPdf ? 'pdf' : 'image',
  };
}
