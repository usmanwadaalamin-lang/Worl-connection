import {
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
} from 'firebase/auth';
import { auth } from './firebase';

export const ADMIN_DRIVE_EMAIL = 'usmanwadaalamin@gmail.com';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
];

const URL_IN_TEXT_RE = /https?:\/\/[^\s<>"')\]}]+/gi;

export function extractGoogleDriveVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim().replace(/[.,!?;:]+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'drive.google.com') return null;

  const fileMatch = parsed.pathname.match(/\/file\/d\/([A-Za-z0-9_-]{10,80})/);
  if (fileMatch?.[1]) return fileMatch[1];

  const paramId = parsed.searchParams.get('id') || '';
  return /^[A-Za-z0-9_-]{10,80}$/.test(paramId) ? paramId : null;
}

export function extractGoogleDriveVideoIds(text: string, limit = 2): string[] {
  if (!text || typeof text !== 'string') return [];
  const matches = text.match(URL_IN_TEXT_RE);
  if (!matches || matches.length === 0) return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const rawUrl of matches) {
    const id = extractGoogleDriveVideoId(rawUrl);
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
      if (ids.length >= limit) break;
    }
  }
  return ids;
}

export interface GoogleDriveVideoFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  durationSec?: number;
  thumbnailLink?: string;
  webViewLink: string;
  modifiedTime?: string;
  shared: boolean;
}

// In-memory cache ONLY (never stored in localStorage or sessionStorage).
let cachedDriveAccessToken: string | null = null;
let cachedDriveAccountEmail: string | null = null;

if (typeof window !== 'undefined') {
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedDriveAccessToken = null;
      cachedDriveAccountEmail = null;
    }
  });
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function getDriveConnectedEmail(): string | null {
  return cachedDriveAccountEmail;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
  cachedDriveAccountEmail = null;
}

function buildDriveAuthProvider(loginHint?: string | null): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {
    prompt: 'consent',
    include_granted_scopes: 'true',
  };
  if (loginHint && loginHint.trim()) {
    params.login_hint = loginHint.trim();
  }
  provider.setCustomParameters(params);
  return provider;
}

export async function connectGoogleDriveWithPopup(): Promise<{
  accessToken: string;
  email: string | null;
}> {
  const currentUser = auth.currentUser;
  const provider = buildDriveAuthProvider(currentUser?.email ?? null);

  let result;
  if (currentUser) {
    const hasGoogleProvider = currentUser.providerData.some(
      (p) => p.providerId === 'google.com',
    );
    try {
      result = hasGoogleProvider
        ? await reauthenticateWithPopup(currentUser, provider)
        : await linkWithPopup(currentUser, provider);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        typeof (err as { code?: unknown }).code === 'string'
          ? (err as { code: string }).code
          : '';
      if (code === 'auth/provider-already-linked') {
        result = await reauthenticateWithPopup(currentUser, provider);
      } else if (code === 'auth/user-mismatch') {
        throw new Error('DRIVE_ACCOUNT_MISMATCH');
      } else {
        throw err;
      }
    }
  } else {
    result = await signInWithPopup(auth, provider);
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('DRIVE_NO_ACCESS_TOKEN');
  }

  cachedDriveAccessToken = credential.accessToken;
  cachedDriveAccountEmail = result.user.email ?? currentUser?.email ?? null;
  return {
    accessToken: cachedDriveAccessToken,
    email: cachedDriveAccountEmail,
  };
}

function handleDriveApiStatusError(status: number, bodyText: string): never {
  if (status === 401) {
    clearDriveAccessToken();
    throw new Error('DRIVE_TOKEN_EXPIRED');
  }
  let parsedMsg = '';
  try {
    const json = JSON.parse(bodyText) as { error?: { message?: string } };
    parsedMsg = json.error?.message || '';
  } catch {
    parsedMsg = '';
  }
  throw new Error(parsedMsg || `Google Drive API error (${status}).`);
}

export async function listGoogleDriveVideos(params?: {
  search?: string;
  pageSize?: number;
}): Promise<GoogleDriveVideoFile[]> {
  const token = cachedDriveAccessToken;
  if (!token) {
    throw new Error('DRIVE_NOT_CONNECTED');
  }

  const sanitizedSearch = (params?.search || '')
    .trim()
    .replace(/['\\]/g, ' ')
    .slice(0, 80);

  const qParts = ["mimeType contains 'video/'", 'trashed = false'];
  if (sanitizedSearch) {
    qParts.push(`name contains '${sanitizedSearch}'`);
  }

  const queryParams = new URLSearchParams({
    q: qParts.join(' and '),
    fields:
      'files(id,name,mimeType,size,videoMediaMetadata,thumbnailLink,webViewLink,modifiedTime,shared)',
    orderBy: 'modifiedTime desc',
    pageSize: String(params?.pageSize ?? 25),
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?${queryParams.toString()}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );

  const text = await res.text().catch(() => '');
  if (!res.ok) {
    handleDriveApiStatusError(res.status, text);
  }

  const data = JSON.parse(text || '{}') as {
    files?: Array<{
      id?: string;
      name?: string;
      mimeType?: string;
      size?: string;
      videoMediaMetadata?: { durationMillis?: string };
      thumbnailLink?: string;
      webViewLink?: string;
      modifiedTime?: string;
      shared?: boolean;
    }>;
  };

  return (data.files || [])
    .filter((f) => typeof f.id === 'string' && f.id.length > 0)
    .map((f) => {
      const id = String(f.id);
      const durMs = Number(f.videoMediaMetadata?.durationMillis ?? 0);
      return {
        id,
        name: String(f.name || 'Untitled video'),
        mimeType: String(f.mimeType || 'video/mp4'),
        sizeBytes: Number(f.size ?? 0),
        durationSec:
          Number.isFinite(durMs) && durMs > 0 ? Math.round(durMs / 1000) : undefined,
        thumbnailLink:
          typeof f.thumbnailLink === 'string' ? f.thumbnailLink : undefined,
        webViewLink: `https://drive.google.com/file/d/${id}/view`,
        modifiedTime:
          typeof f.modifiedTime === 'string' ? f.modifiedTime : undefined,
        shared: Boolean(f.shared),
      };
    });
}

async function readLocalVideoDurationSec(file: File): Promise<number | undefined> {
  if (typeof document === 'undefined') return undefined;
  const objectUrl = URL.createObjectURL(file);
  try {
    const dur = await new Promise<number | undefined>((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      const timer = window.setTimeout(() => resolve(undefined), 5000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        const d = Number.isFinite(video.duration) && video.duration > 0
          ? Math.round(video.duration)
          : undefined;
        video.removeAttribute('src');
        resolve(d);
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        resolve(undefined);
      };
      video.src = objectUrl;
    });
    return dur;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function uploadDriveChunk(params: {
  uploadUrl: string;
  chunk: Blob;
  start: number;
  end: number;
  total: number;
  onChunkProgress: (loadedBytesInChunk: number) => void;
  signal?: AbortSignal;
}): Promise<{ done: boolean; fileId?: string }> {
  const { uploadUrl, chunk, start, end, total, onChunkProgress, signal } = params;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('ABORTED'));
      return;
    }

    const xhr = new XMLHttpRequest();
    let settled = false;

    const cleanup = () => {
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
    };

    const onAbort = () => {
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
      signal.addEventListener('abort', onAbort, { once: true });
    }

    xhr.open('PUT', uploadUrl, true);
    xhr.timeout = 300_000;
    xhr.setRequestHeader('Content-Range', `bytes ${start}-${end - 1}/${total}`);

    xhr.upload.onprogress = (evt) => {
      if (settled) return;
      if (evt.lengthComputable) {
        onChunkProgress(evt.loaded);
      }
    };

    xhr.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();

      if (xhr.status === 308) {
        resolve({ done: false });
        return;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        let parsedId = '';
        try {
          const parsed = JSON.parse(xhr.responseText || '{}') as { id?: string };
          parsedId = parsed.id ? String(parsed.id) : '';
        } catch {
          parsedId = '';
        }
        resolve({ done: true, fileId: parsedId });
        return;
      }

      if (xhr.status === 401) {
        clearDriveAccessToken();
        reject(new Error('DRIVE_TOKEN_EXPIRED'));
        return;
      }

      reject(new Error(`Google Drive upload failed (HTTP ${xhr.status}).`));
    };

    xhr.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Network error while uploading to Google Drive.'));
    };

    xhr.ontimeout = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Google Drive chunk upload timed out. Please try again.'));
    };

    xhr.send(chunk);
  });
}

export async function ensureDriveFolder(folderName: string): Promise<string | null> {
  const token = cachedDriveAccessToken;
  const cleanName = folderName
    .replace(/['\\\r\n]+/g, ' ')
    .trim()
    .slice(0, 80);
  if (!token || !cleanName) return null;

  try {
    const queryParams = new URLSearchParams({
      q: `mimeType = 'application/vnd.google-apps.folder' and name = '${cleanName}' and trashed = false`,
      fields: 'files(id,name)',
      pageSize: '1',
    });
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?${queryParams.toString()}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (listRes.ok) {
      const data = (await listRes.json().catch(() => ({}))) as {
        files?: Array<{ id?: string }>;
      };
      const existingId = data.files?.[0]?.id;
      if (existingId) return existingId;
    }

    const createRes = await fetch(
      'https://www.googleapis.com/drive/v3/files?fields=id',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify({
          name: cleanName,
          mimeType: 'application/vnd.google-apps.folder',
        }),
      },
    );
    if (!createRes.ok) return null;
    const created = (await createRes.json().catch(() => ({}))) as { id?: string };
    return created.id || null;
  } catch {
    return null;
  }
}

export async function uploadVideoToGoogleDriveResumable(params: {
  file: File;
  shareWithLink: boolean;
  folderName?: string;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{
  fileId: string;
  videoUrl: string;
  durationSec?: number;
  sharedByLink: boolean;
}> {
  const { file, shareWithLink, folderName, onProgress, signal } = params;
  const token = cachedDriveAccessToken;
  if (!token) {
    throw new Error('DRIVE_NOT_CONNECTED');
  }
  if (signal?.aborted) {
    throw new Error('ABORTED');
  }
  if (!file.type.startsWith('video/') && !/\.(mp4|mov|webm|m4v|mkv)$/i.test(file.name)) {
    throw new Error('INVALID_MEDIA');
  }
  if (file.size <= 0) {
    throw new Error('INVALID_MEDIA');
  }

  const mimeType = file.type || 'video/mp4';
  const durationSec = await readLocalVideoDurationSec(file);
  if (signal?.aborted) {
    throw new Error('ABORTED');
  }

  onProgress?.(1);

  const parentFolderId = folderName ? await ensureDriveFolder(folderName) : null;
  if (signal?.aborted) {
    throw new Error('ABORTED');
  }

  const metadata: Record<string, unknown> = {
    name: file.name || `course-lesson-${Date.now()}.mp4`,
    mimeType,
  };
  if (parentFolderId) {
    metadata.parents = [parentFolderId];
  }

  const initRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name',
    {
      method: 'POST',
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify(metadata),
    },
  );

  if (!initRes.ok) {
    const errText = await initRes.text().catch(() => '');
    handleDriveApiStatusError(initRes.status, errText);
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive did not return a resumable upload session URL.');
  }

  // Upload in 8 MB chunks (must be a multiple of 256 KB per Drive Resumable API spec).
  const CHUNK_SIZE = 8 * 1024 * 1024;
  let offset = 0;
  let uploadedFileId = '';

  while (offset < file.size) {
    if (signal?.aborted) {
      throw new Error('ABORTED');
    }
    const end = Math.min(file.size, offset + CHUNK_SIZE);
    const chunk = file.slice(offset, end);

    const chunkRes = await uploadDriveChunk({
      uploadUrl,
      chunk,
      start: offset,
      end,
      total: file.size,
      signal,
      onChunkProgress: (loadedInChunk) => {
        const totalLoaded = Math.min(file.size, offset + loadedInChunk);
        const pct = Math.min(97, Math.max(1, Math.round((totalLoaded / file.size) * 97)));
        onProgress?.(pct);
      },
    });

    offset = end;
    if (chunkRes.done && chunkRes.fileId) {
      uploadedFileId = chunkRes.fileId;
    }
  }

  if (!uploadedFileId) {
    throw new Error('Upload completed but Google Drive file ID was missing.');
  }

  let sharedByLink = false;
  if (shareWithLink) {
    const permRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(uploadedFileId)}/permissions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          role: 'reader',
          type: 'anyone',
        }),
      },
    );
    sharedByLink = permRes.ok;
  }

  onProgress?.(100);
  return {
    fileId: uploadedFileId,
    videoUrl: `https://drive.google.com/file/d/${uploadedFileId}/view`,
    durationSec,
    sharedByLink,
  };
}
