import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  increment,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { deletePostMediaBestEffort } from './mediaPosts';
import {
  CallType,
  ChannelRoom,
  ChatLiveLocation,
  DataTransactionItem,
  DataWalletSummary,
  ReceiptAiVerdict,
  UserProfile,
  VipBillingCycle,
} from '../types/social';

export const VIP_WEEKLY_DAYS = 7;
export const VIP_SUBSCRIPTION_DAYS = 30;
export const VIP_SUBSCRIPTION_MS = VIP_SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000;

export function getVipDurationDays(cycle?: VipBillingCycle): number {
  if (cycle === 'once') return 0;
  if (cycle === 'weekly') return VIP_WEEKLY_DAYS;
  return VIP_SUBSCRIPTION_DAYS;
}

export function formatNgnChannelPriceLabel(
  priceNgn?: number,
  billingCycle?: VipBillingCycle,
  fallbackLabel?: string,
): string {
  if (typeof priceNgn === 'number' && Number.isFinite(priceNgn) && priceNgn >= 100) {
    const formatted = `₦${Math.round(priceNgn).toLocaleString('en-NG')}`;
    if (billingCycle === 'once') return `${formatted} / One-time`;
    if (billingCycle === 'weekly') return `${formatted} / Weekly`;
    return `${formatted} / Monthly`;
  }
  return fallbackLabel?.trim() || '';
}

export interface VoiceNotePayload {
  audioData: string;
  duration: number;
  fallbackText: string;
}

export interface ChatMediaPayload {
  mediaId?: string;
  mediaUrl?: string;
  mediaType: 'image' | 'video';
  mediaMimeType: string;
  mediaPoster: string;
  mediaDuration: number;
  mediaWidth: number;
  mediaHeight: number;
  fallbackText: string;
}

function applyChatMediaFields(
  payload: Record<string, unknown>,
  media: ChatMediaPayload,
  maxDurationSec: number,
): void {
  payload.messageType = media.mediaType;
  if (media.mediaId) {
    payload.mediaId = media.mediaId;
  }
  if (media.mediaUrl) {
    payload.mediaUrl = media.mediaUrl.slice(0, 1024);
  }
  payload.mediaType = media.mediaType;
  payload.mediaMimeType = media.mediaMimeType;
  payload.mediaPoster =
    media.mediaPoster && media.mediaPoster.length <= 120000
      ? media.mediaPoster
      : '';
  payload.mediaDuration = Math.max(
    0,
    Math.min(maxDurationSec, Math.round(media.mediaDuration || 0)),
  );
  payload.mediaWidth = Math.max(
    1,
    Math.min(4096, Math.round(media.mediaWidth || 1)),
  );
  payload.mediaHeight = Math.max(
    1,
    Math.min(4096, Math.round(media.mediaHeight || 1)),
  );
}

export function formatFirestoreTime(ts: unknown): {
  label: string;
  ms: number;
} {
  if (ts instanceof Timestamp) {
    const date = ts.toDate();
    const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
    if (diffSec < 60) return { label: 'Just now', ms: date.getTime() };
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return { label: `${diffMin}m ago`, ms: date.getTime() };
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return { label: `${diffHr}h ago`, ms: date.getTime() };
    return {
      label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      ms: date.getTime(),
    };
  }
  return { label: 'Just now', ms: Date.now() };
}

function buildHandle(
  displayName: string | null,
  email: string | null,
  phoneNumber: string | null,
  uid: string,
): string {
  const phoneDigits = phoneNumber ? phoneNumber.replace(/\D/g, '') : '';
  const baseSource =
    displayName ||
    email?.split('@')[0] ||
    (phoneDigits ? `member_${phoneDigits.slice(-4)}` : 'member');
  const cleaned = baseSource
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  const prefix = cleaned.slice(0, 20) || 'member';
  const suffix = uid.slice(0, 4).replace(/[^a-zA-Z0-9_]/g, '0');
  return `@${prefix}_${suffix}`.slice(0, 40);
}

function isTransientOfflineError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  if (code === 'unavailable') return true;
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();
  return (
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore')
  );
}

async function retryOnOffline<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isTransientOfflineError(error) || i === attempts - 1) {
        throw error;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 1500 * (i + 1)));
    }
  }
  throw lastError;
}

const inFlightEnsureByUid = new Map<string, Promise<boolean>>();

function isSafeProfileAvatarString(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length > 160000) return false;
  if (/[\r\n]/.test(value)) return false;
  if (value.trim() !== value) return false;
  return (
    value.length === 0 ||
    /^https?:\/\/[^\r\n]+$/.test(value) ||
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)
  );
}

function sanitizeAvatarFallback(value: string): string {
  const cleaned = value.replace(/[\r\n]+/g, '').trim().slice(0, 160000);
  return isSafeProfileAvatarString(cleaned) ? cleaned : '';
}

export async function ensureUserProfile(user: User): Promise<boolean> {
  const existingInFlight = inFlightEnsureByUid.get(user.uid);
  if (existingInFlight) {
    return existingInFlight;
  }
  const run = ensureUserProfileInternal(user).finally(() => {
    if (inFlightEnsureByUid.get(user.uid) === run) {
      inFlightEnsureByUid.delete(user.uid);
    }
  });
  inFlightEnsureByUid.set(user.uid, run);
  return run;
}

async function ensureUserProfileInternal(user: User): Promise<boolean> {
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;
  const userRef = doc(db, 'users', user.uid);

  let snap;
  try {
    snap = await retryOnOffline(() =>
      getDocFromServer(userRef).catch(() => getDoc(userRef)),
    );
  } catch (error) {
    if (isTransientOfflineError(error)) {
      return false;
    }
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!snap.exists()) {
    const displayName = (
      user.displayName ||
      user.email?.split('@')[0] ||
      'USY FX Member'
    )
      .replace(/[\r\n\u200B-\u200D\uFEFF]+/g, ' ')
      .trim()
      .slice(0, 80);
    const safeName = displayName || 'Member';
    const safeHandle = buildHandle(
      user.displayName,
      user.email,
      user.phoneNumber,
      user.uid,
    );
    const safeAvatarUrl = sanitizeAvatarFallback(user.photoURL || '');
    const createPayload = {
      uid: user.uid,
      name: safeName,
      handle: safeHandle,
      bio: 'My Social Profile',
      avatarUrl: safeAvatarUrl,
      isPublic: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await auth.authStateReady();
      await user.getIdToken().catch(() => undefined);
      await setDoc(userRef, createPayload);
      void updateUserPresence(user.uid, true);
    } catch (error) {
      if (isTransientOfflineError(error)) {
        return false;
      }
      const tokenRes = await user.getIdTokenResult().catch(() => null);
      const tokenClaims = tokenRes?.claims as
        | { email_verified?: unknown; firebase?: { sign_in_provider?: unknown } }
        | undefined;
      const diag = {
        uidMatch: auth?.currentUser?.uid === user.uid,
        uidValid: /^[a-zA-Z0-9_-]{1,128}$/.test(user.uid),
        nameLen: safeName.length,
        nameBytes: new TextEncoder().encode(safeName).length,
        handleValid:
          safeHandle.length >= 2 &&
          safeHandle.length <= 40 &&
          /^@[a-zA-Z0-9_]+$/.test(safeHandle),
        avatarLen: safeAvatarUrl.length,
        avatarHttp:
          safeAvatarUrl.length === 0 || /^https?:\/\//.test(safeAvatarUrl),
        payloadKeys: Object.keys(createPayload),
        emailVerified: user.emailVerified,
        tokenEmailVerified: tokenClaims?.email_verified ?? null,
        tokenProvider: tokenClaims?.firebase?.sign_in_provider ?? null,
        snapFromCache: snap.metadata.fromCache,
        providers: user.providerData.map((p) => p.providerId),
      };
      const baseMsg = error instanceof Error ? error.message : String(error);
      const enriched = new Error(`${baseMsg} | diag=${JSON.stringify(diag)}`);
      handleFirestoreError(enriched, OperationType.CREATE, userPath);
    }
  } else {
    const existingData = snap.data();
    const allowedKeys = new Set([
      'uid',
      'name',
      'handle',
      'bio',
      'avatarUrl',
      'isPublic',
      'isOnline',
      'lastActiveAt',
      'role',
      'isVip',
      'createdAt',
      'updatedAt',
    ]);
    const keys = Object.keys(existingData);
    const disallowedKeys = keys.filter((k) => !allowedKeys.has(k));
    const existingAvatar =
      typeof existingData.avatarUrl === 'string'
        ? existingData.avatarUrl.replace(/[\r\n]+/g, '').trim()
        : '';
    const hasValidExistingAvatar = isSafeProfileAvatarString(
      existingData.avatarUrl,
    );
    const hasValidExistingHandle =
      typeof existingData.handle === 'string' &&
      existingData.handle.length >= 2 &&
      existingData.handle.length <= 40 &&
      /^@[a-zA-Z0-9_]+$/.test(existingData.handle);
    const hasValidExistingName =
      typeof existingData.name === 'string' &&
      existingData.name.trim().length >= 1 &&
      existingData.name.trim() === existingData.name &&
      existingData.name.length <= 80;
    const hasValidExistingBio =
      typeof existingData.bio === 'string' && existingData.bio.length <= 280;
    const hasValidCreatedAt = existingData.createdAt instanceof Timestamp;
    const hasValidUpdatedAt = existingData.updatedAt instanceof Timestamp;
    const needsSchemaNormalization =
      disallowedKeys.length > 0 ||
      existingData.uid !== user.uid ||
      !hasValidExistingName ||
      !hasValidExistingHandle ||
      !hasValidExistingBio ||
      !hasValidExistingAvatar ||
      existingData.isPublic !== true ||
      !hasValidCreatedAt ||
      !hasValidUpdatedAt ||
      ('isOnline' in existingData && typeof existingData.isOnline !== 'boolean') ||
      ('lastActiveAt' in existingData &&
        !(existingData.lastActiveAt instanceof Timestamp)) ||
      ('role' in existingData &&
        existingData.role !== 'admin' &&
        existingData.role !== 'student') ||
      ('isVip' in existingData && typeof existingData.isVip !== 'boolean');

    let attemptedBranch = 'none';
    let attemptedPatchKeys: string[] = [];

    try {
      if (needsSchemaNormalization) {
        const safeAvatarUrl = sanitizeAvatarFallback(
          existingAvatar || user.photoURL || '',
        );
        const shouldUseGoogleName =
          Boolean(user.displayName && user.displayName.trim()) &&
          (!hasValidExistingName ||
            existingData.name === 'Al Amana Member' ||
            existingData.name === 'World Connection Member' ||
            existingData.name === 'USY FX Member');
        const resolvedName = (
          shouldUseGoogleName
            ? user.displayName!.replace(/[\r\n]+/g, ' ').trim()
            : hasValidExistingName
              ? existingData.name.trim()
              : user.displayName?.replace(/[\r\n]+/g, ' ').trim() ||
                user.email?.split('@')[0] ||
                'USY FX Member'
        ).slice(0, 80);

        if (hasValidCreatedAt) {
          attemptedBranch = 'normalize_patch';
          const patch: Record<string, unknown> = {
            updatedAt: serverTimestamp(),
          };
          for (const badKey of disallowedKeys) {
            patch[badKey] = deleteField();
          }
          if (existingData.uid !== user.uid) patch.uid = user.uid;
          if (!hasValidExistingName || shouldUseGoogleName) {
            patch.name = resolvedName || 'Member';
          }
          if (!hasValidExistingHandle) {
            patch.handle = buildHandle(
              user.displayName,
              user.email,
              user.phoneNumber,
              user.uid,
            );
          }
          if (!hasValidExistingBio) patch.bio = 'My Social Profile';
          if (!hasValidExistingAvatar) patch.avatarUrl = safeAvatarUrl;
          if (existingData.isPublic !== true) patch.isPublic = true;
          if (
            'isOnline' in existingData &&
            typeof existingData.isOnline !== 'boolean'
          ) {
            patch.isOnline = true;
          }
          if (
            'lastActiveAt' in existingData &&
            !(existingData.lastActiveAt instanceof Timestamp)
          ) {
            patch.lastActiveAt = serverTimestamp();
          }
          attemptedPatchKeys = Object.keys(patch);
          await updateDoc(userRef, patch);
        } else {
          attemptedBranch = 'normalize_set';
          const fullPayload: Record<string, unknown> = {
            uid: user.uid,
            name: resolvedName || 'Member',
            handle: hasValidExistingHandle
              ? existingData.handle
              : buildHandle(
                  user.displayName,
                  user.email,
                  user.phoneNumber,
                  user.uid,
                ),
            bio: hasValidExistingBio
              ? existingData.bio
              : 'My Social Profile',
            avatarUrl: safeAvatarUrl,
            isPublic: true,
            isOnline:
              typeof existingData.isOnline === 'boolean'
                ? existingData.isOnline
                : true,
            lastActiveAt:
              existingData.lastActiveAt instanceof Timestamp
                ? existingData.lastActiveAt
                : serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (
            existingData.role === 'admin' ||
            existingData.role === 'student'
          ) {
            fullPayload.role = existingData.role;
          }
          if (typeof existingData.isVip === 'boolean') {
            fullPayload.isVip = existingData.isVip;
          }
          attemptedPatchKeys = Object.keys(fullPayload);
          await setDoc(userRef, fullPayload);
        }
      } else if (
        user.displayName &&
        user.displayName.trim() &&
        (existingData.name === 'Al Amana Member' ||
          existingData.name === 'World Connection Member' ||
          existingData.name === 'USY FX Member')
      ) {
        attemptedBranch = 'sync_google_name';
        attemptedPatchKeys = ['name', 'updatedAt'];
        await updateDoc(userRef, {
          name: user.displayName.replace(/[\r\n]+/g, ' ').trim().slice(0, 80),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      if (isTransientOfflineError(error)) {
        return false;
      }
      const diag = {
        branch: attemptedBranch,
        patchKeys: attemptedPatchKeys,
        existingKeys: keys,
        disallowedKeys,
        uidMatch: existingData.uid === user.uid,
        hasValidExistingName,
        hasValidExistingHandle,
        hasValidExistingBio,
        hasValidExistingAvatar,
        isPublic: existingData.isPublic === true,
        hasValidCreatedAt,
        hasValidUpdatedAt,
      };
      const baseMsg = error instanceof Error ? error.message : String(error);
      const enriched = new Error(`${baseMsg} | diag=${JSON.stringify(diag)}`);
      handleFirestoreError(enriched, OperationType.UPDATE, userPath);
    }
  }

  try {
    const privateRef = doc(db, 'users', user.uid, 'private', 'info');
    const privateSnap = await retryOnOffline(() => getDoc(privateRef));
    if (!privateSnap.exists()) {
      const privatePayload: Record<string, unknown> = {
        uid: user.uid,
        updatedAt: serverTimestamp(),
      };
      if (user.email && user.email.trim().length >= 3) {
        privatePayload.email = user.email.trim().slice(0, 254);
      }
      if (user.phoneNumber && user.phoneNumber.trim().length >= 5) {
        privatePayload.phoneNumber = user.phoneNumber.trim().slice(0, 32);
      }
      if (!('email' in privatePayload) && !('phoneNumber' in privatePayload)) {
        privatePayload.email = 'member@example.com';
      }
      await setDoc(privateRef, privatePayload);
    }
  } catch (error) {
    if (isTransientOfflineError(error)) {
      return false;
    }
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }

  return true;
}

export async function syncUserDisplayName(
  uid: string,
  displayName: string,
): Promise<void> {
  const cleanName = displayName.trim().slice(0, 80);
  if (!cleanName) return;
  const path = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await retryOnOffline(() => getDoc(userRef));
    if (snap.exists() && snap.data().name !== cleanName) {
      await updateDoc(userRef, {
        name: cleanName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isTransientOfflineError(error)) return;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserPresence(
  uid: string,
  isOnline: boolean,
): Promise<void> {
  if (!uid) return;
  try {
    await updateDoc(doc(db, 'users', uid), {
      isOnline,
      lastActiveAt: serverTimestamp(),
    });
  } catch {
    // Ignore transient offline or signed-out presence update errors
  }
}

export async function compressAvatarImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a JPEG, PNG, or WebP image.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });

    const side = Math.max(1, Math.min(img.width, img.height));
    const sx = Math.floor((img.width - side) / 2);
    const sy = Math.floor((img.height - side) / 2);

    const targetSize = 224;
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas is unavailable for image compression.');
    }
    ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

    for (const quality of [0.8, 0.65, 0.5, 0.35]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= 150000) {
        return dataUrl;
      }
    }

    canvas.width = 144;
    canvas.height = 144;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, 144, 144);
    const smallUrl = canvas.toDataURL('image/jpeg', 0.45);
    if (smallUrl.length > 155000) {
      throw new Error('Selected image is too large. Please try a smaller photo.');
    }
    return smallUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface PostMediaAttachment {
  mediaId?: string;
  mediaUrl?: string;
  mediaType: 'image' | 'video';
  mediaMimeType: string;
  mediaPoster: string;
  mediaDuration: number;
  mediaWidth: number;
  mediaHeight: number;
}

export async function createFirestorePost(
  author: UserProfile,
  text: string,
  media?: PostMediaAttachment,
): Promise<void> {
  const trimmed = text.trim().slice(0, 2000);
  if (!trimmed && !media) return;

  const postRef = doc(collection(db, 'posts'));
  const path = `posts/${postRef.id}`;
  const safeName = (author.name || 'Member').trim().slice(0, 80) || 'Member';
  const rawHandle = (author.handle || '').trim();
  const safeHandle = /^@[a-zA-Z0-9_]+$/.test(rawHandle)
    ? rawHandle.slice(0, 40)
    : `@member_${author.id.slice(0, 6).replace(/[^a-zA-Z0-9_]/g, '0')}`;
  const safeAvatar = isSafeProfileAvatarString(author.avatarUrl)
    ? author.avatarUrl
    : '';
  const safePoster =
    media?.mediaPoster &&
    media.mediaPoster.length <= 120000 &&
    !/[\r\n]/.test(media.mediaPoster) &&
    /^data:image\/(jpeg|jpg|png|webp);base64,/.test(media.mediaPoster)
      ? media.mediaPoster
      : '';

  const payload: Record<string, unknown> = {
    authorId: author.id,
    authorName: safeName,
    authorHandle: safeHandle,
    authorAvatarUrl: safeAvatar,
    text: trimmed,
    likesCount: 0,
    commentsCount: 0,
    visibility: 'public',
    createdAt: serverTimestamp(),
  };

  if (media) {
    if (media.mediaId) {
      payload.mediaId = media.mediaId;
    }
    if (media.mediaUrl) {
      payload.mediaUrl = media.mediaUrl.replace(/[\r\n]+/g, '').trim().slice(0, 1024);
    }
    payload.mediaType = media.mediaType;
    payload.mediaMimeType = media.mediaMimeType.slice(0, 80);
    payload.mediaPoster = safePoster;
    payload.mediaDuration = Math.max(
      0,
      Math.min(1200, Math.round(media.mediaDuration)),
    );
    payload.mediaWidth = Math.max(1, Math.min(4096, Math.round(media.mediaWidth)));
    payload.mediaHeight = Math.max(
      1,
      Math.min(4096, Math.round(media.mediaHeight)),
    );
  }

  try {
    await setDoc(postRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteFirestorePost(
  postId: string,
  mediaId?: string,
): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await deleteDoc(doc(db, 'posts', postId));
    if (mediaId) {
      void deletePostMediaBestEffort(mediaId);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function toggleFirestoreLike(params: {
  postId: string;
  userId: string;
  actorName: string;
  postAuthorId: string;
  currentlyLiked: boolean;
}): Promise<void> {
  const { postId, userId, actorName, postAuthorId, currentlyLiked } = params;
  const postRef = doc(db, 'posts', postId);
  const likeRef = doc(db, 'posts', postId, 'likes', userId);
  const path = `posts/${postId}`;

  try {
    const batch = writeBatch(db);
    if (currentlyLiked) {
      batch.delete(likeRef);
      batch.update(postRef, { likesCount: increment(-1) });
    } else {
      batch.set(likeRef, {
        userId,
        createdAt: serverTimestamp(),
      });
      batch.update(postRef, { likesCount: increment(1) });
    }
    await batch.commit();

    if (!currentlyLiked && postAuthorId !== userId) {
      await createNotification({
        recipientId: postAuthorId,
        actorId: userId,
        actorName,
        type: 'like',
        message: 'liked your post',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function addFirestoreComment(params: {
  postId: string;
  author: UserProfile;
  postAuthorId: string;
  text: string;
}): Promise<void> {
  const { postId, author, postAuthorId, text } = params;
  const trimmed = text.trim().slice(0, 1000);
  if (!trimmed) return;

  const postRef = doc(db, 'posts', postId);
  const commentRef = doc(collection(db, 'posts', postId, 'comments'));
  const path = `posts/${postId}/comments/${commentRef.id}`;

  try {
    const batch = writeBatch(db);
    batch.set(commentRef, {
      postId,
      authorId: author.id,
      authorName: author.name.slice(0, 80),
      authorHandle: author.handle.slice(0, 40),
      text: trimmed,
      createdAt: serverTimestamp(),
    });
    batch.update(postRef, { commentsCount: increment(1) });
    await batch.commit();

    if (postAuthorId !== author.id) {
      await createNotification({
        recipientId: postAuthorId,
        actorId: author.id,
        actorName: author.name,
        type: 'comment',
        message: 'commented on your post',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveFirestorePostAnalysis(
  postId: string,
  analysis: string,
): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await updateDoc(doc(db, 'posts', postId), {
      analysis: analysis.slice(0, 6000),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleFirestoreFollow(params: {
  currentUserId: string;
  currentUserName: string;
  targetUserId: string;
  currentlyFollowing: boolean;
}): Promise<void> {
  const { currentUserId, currentUserName, targetUserId, currentlyFollowing } =
    params;
  if (currentUserId === targetUserId) return;

  const followId = `${currentUserId}_${targetUserId}`;
  const followRef = doc(db, 'follows', followId);
  const path = `follows/${followId}`;

  try {
    if (currentlyFollowing) {
      await deleteDoc(followRef);
    } else {
      await setDoc(followRef, {
        followerId: currentUserId,
        targetId: targetUserId,
        createdAt: serverTimestamp(),
      });
      await createNotification({
        recipientId: targetUserId,
        actorId: currentUserId,
        actorName: currentUserName,
        type: 'follow',
        message: 'followed you',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function getFriendPairParticipants(
  uid1: string,
  uid2: string,
): { pairId: string; participantA: string; participantB: string } {
  const participantA = uid1 < uid2 ? uid1 : uid2;
  const participantB = uid1 < uid2 ? uid2 : uid1;
  return {
    pairId: `${participantA}_${participantB}`,
    participantA,
    participantB,
  };
}

export async function sendFriendRequest(params: {
  currentUserId: string;
  currentUserName: string;
  targetUserId: string;
}): Promise<'requested' | 'accepted'> {
  const { currentUserId, currentUserName, targetUserId } = params;
  if (!currentUserId || !targetUserId || currentUserId === targetUserId) {
    return 'requested';
  }

  const { pairId, participantA, participantB } = getFriendPairParticipants(
    currentUserId,
    targetUserId,
  );
  const reqRef = doc(db, 'friendRequests', pairId);
  const path = `friendRequests/${pairId}`;

  let currentOp: OperationType = OperationType.GET;
  try {
    const existingSnap = await retryOnOffline(() => getDoc(reqRef));
    if (existingSnap.exists()) {
      const data = existingSnap.data();
      if (data.status === 'accepted') {
        return 'accepted';
      }
      if (data.status === 'pending' && data.recipientId === currentUserId) {
        currentOp = OperationType.UPDATE;
        await updateDoc(reqRef, {
          status: 'accepted',
          updatedAt: serverTimestamp(),
        });
        void createNotification({
          recipientId: targetUserId,
          actorId: currentUserId,
          actorName: currentUserName,
          type: 'friend_accept',
          message: 'confirmed your friend request',
        }).catch(() => {});
        return 'accepted';
      }
      return 'requested';
    }

    currentOp = OperationType.CREATE;
    await setDoc(reqRef, {
      participantA,
      participantB,
      requesterId: currentUserId,
      recipientId: targetUserId,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    void createNotification({
      recipientId: targetUserId,
      actorId: currentUserId,
      actorName: currentUserName,
      type: 'friend_request',
      message: 'sent you a friend request',
    }).catch(() => {});
    return 'requested';
  } catch (error) {
    handleFirestoreError(error, currentOp, path);
  }
}

export async function confirmFriendRequest(params: {
  currentUserId: string;
  currentUserName: string;
  requesterId: string;
}): Promise<'accepted' | 'not_found'> {
  const { currentUserId, currentUserName, requesterId } = params;
  if (!currentUserId || !requesterId || currentUserId === requesterId) {
    return 'not_found';
  }

  const { pairId } = getFriendPairParticipants(currentUserId, requesterId);
  const reqRef = doc(db, 'friendRequests', pairId);
  const path = `friendRequests/${pairId}`;

  let currentOp: OperationType = OperationType.GET;
  try {
    const existingSnap = await retryOnOffline(() => getDoc(reqRef));
    if (!existingSnap.exists()) {
      return 'not_found';
    }
    const existingData = existingSnap.data();
    if (existingData.status === 'accepted') {
      return 'accepted';
    }
    if (existingData.recipientId !== currentUserId) {
      return 'not_found';
    }

    currentOp = OperationType.UPDATE;
    await updateDoc(reqRef, {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
    void createNotification({
      recipientId: requesterId,
      actorId: currentUserId,
      actorName: currentUserName,
      type: 'friend_accept',
      message: 'confirmed your friend request',
    }).catch(() => {});
    return 'accepted';
  } catch (error) {
    handleFirestoreError(error, currentOp, path);
  }
}

export async function removeFriendOrRequest(params: {
  currentUserId: string;
  targetUserId: string;
}): Promise<void> {
  const { currentUserId, targetUserId } = params;
  if (!currentUserId || !targetUserId || currentUserId === targetUserId) return;

  const { pairId } = getFriendPairParticipants(currentUserId, targetUserId);
  const reqRef = doc(db, 'friendRequests', pairId);
  const path = `friendRequests/${pairId}`;

  try {
    const existingSnap = await retryOnOffline(() => getDoc(reqRef));
    if (!existingSnap.exists()) return;
    await deleteDoc(reqRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateFirestoreProfile(
  uid: string,
  name: string,
  bio: string,
  avatarUrl?: string,
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = {
    name: name.trim().slice(0, 80),
    bio: bio.trim().slice(0, 280),
    updatedAt: serverTimestamp(),
  };
  if (avatarUrl !== undefined) {
    const cleanAvatar = avatarUrl.trim();
    if (
      cleanAvatar === '' ||
      ((/^https?:\/\//i.test(cleanAvatar) ||
        /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(cleanAvatar)) &&
        cleanAvatar.length <= 160000)
    ) {
      payload.avatarUrl = cleanAvatar;
    }
  }
  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function createChatDocId(): string {
  return doc(collection(db, 'chats')).id;
}

export async function sendFirestoreDirectMessage(params: {
  senderId: string;
  recipientId: string;
  text: string;
  voice?: VoiceNotePayload;
  media?: ChatMediaPayload;
  messageId?: string;
  knownThreadExists?: boolean;
}): Promise<void> {
  const {
    senderId,
    recipientId,
    text,
    voice,
    media,
    messageId,
    knownThreadExists,
  } = params;
  const effectiveText = (voice ? voice.fallbackText : text).trim().slice(0, 2000);
  if ((!effectiveText && !media) || senderId === recipientId) return;
  if (
    voice &&
    (!voice.audioData.startsWith('data:audio/') ||
      voice.audioData.length > 350000)
  ) {
    throw new Error('Voice message exceeds size limit.');
  }

  const threadPreview = media
    ? effectiveText
      ? `${media.mediaType === 'video' ? '🎥' : '📷'} ${effectiveText}`
      : media.fallbackText
    : effectiveText;

  const sorted = [senderId, recipientId].sort();
  const threadId = `${sorted[0]}_${sorted[1]}`;
  const threadRef = doc(db, 'chats', threadId);
  const messageRef = messageId
    ? doc(db, 'chats', threadId, 'messages', messageId)
    : doc(collection(db, 'chats', threadId, 'messages'));
  const threadPath = `chats/${threadId}`;
  const messagePath = `chats/${threadId}/messages/${messageRef.id}`;

  const payload: Record<string, unknown> = {
    senderId,
    recipientId,
    text: effectiveText,
    read: false,
    createdAt: serverTimestamp(),
  };
  if (voice) {
    payload.messageType = 'voice';
    payload.audioData = voice.audioData;
    payload.audioDuration = Math.max(
      0,
      Math.min(120, Math.round(voice.duration)),
    );
  } else if (media) {
    applyChatMediaFields(payload, media, 180);
  }

  const threadUpdateFields = {
    lastMessage: threadPreview.slice(0, 1000),
    lastSenderId: senderId,
    unreadCountA: senderId === sorted[0] ? 0 : increment(1),
    unreadCountB: senderId === sorted[1] ? 0 : increment(1),
    updatedAt: serverTimestamp(),
  };

  let currentOp: OperationType = OperationType.CREATE;
  let currentPath = messagePath;

  try {
    if (knownThreadExists) {
      try {
        const batch = writeBatch(db);
        batch.update(threadRef, threadUpdateFields);
        batch.set(messageRef, payload);
        await batch.commit();
        return;
      } catch (fastErr) {
        const code = (fastErr as { code?: string })?.code ?? '';
        if (code !== 'not-found' && code !== 'permission-denied') {
          throw fastErr;
        }
      }
    }

    currentOp = OperationType.GET;
    currentPath = threadPath;
    const threadSnap = await retryOnOffline(() => getDoc(threadRef));
    if (!threadSnap.exists()) {
      currentOp = OperationType.CREATE;
      await setDoc(threadRef, {
        participantA: sorted[0],
        participantB: sorted[1],
        lastMessage: threadPreview.slice(0, 1000),
        lastSenderId: senderId,
        unreadCountA: senderId === sorted[0] ? 0 : 1,
        unreadCountB: senderId === sorted[1] ? 0 : 1,
        updatedAt: serverTimestamp(),
      });
      currentPath = messagePath;
      await setDoc(messageRef, payload);
    } else {
      currentOp = OperationType.UPDATE;
      const batch = writeBatch(db);
      batch.update(threadRef, threadUpdateFields);
      batch.set(messageRef, payload);
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, currentOp, currentPath);
  }
}

export async function markDirectMessagesRead(params: {
  threadId: string;
  currentUserId: string;
  unreadMessageIds: string[];
  shouldClearThreadBadge: boolean;
}): Promise<void> {
  const { threadId, currentUserId, unreadMessageIds, shouldClearThreadBadge } =
    params;
  if (unreadMessageIds.length === 0 && !shouldClearThreadBadge) return;
  const parts = threadId.split('_');
  if (parts.length !== 2) return;

  try {
    const batch = writeBatch(db);
    for (const msgId of unreadMessageIds.slice(0, 400)) {
      batch.update(doc(db, 'chats', threadId, 'messages', msgId), {
        read: true,
      });
    }
    if (shouldClearThreadBadge) {
      const isA = parts[0] === currentUserId;
      batch.update(
        doc(db, 'chats', threadId),
        isA ? { unreadCountA: 0 } : { unreadCountB: 0 },
      );
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chats/${threadId}`);
  }
}

async function createNotification(params: {
  recipientId: string;
  actorId: string;
  actorName: string;
  type: 'like' | 'follow' | 'comment' | 'friend_request' | 'friend_accept' | 'quiz_result';
  message: string;
}): Promise<void> {
  const notifRef = doc(collection(db, 'notifications'));
  const path = `notifications/${notifRef.id}`;
  const cleanActorName =
    (params.actorName || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 80) ||
    'Member';
  const cleanMessage =
    (params.message || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 240) ||
    'Activity';
  try {
    await setDoc(notifRef, {
      recipientId: params.recipientId,
      actorId: params.actorId,
      actorName: cleanActorName,
      type: params.type,
      message: cleanMessage,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markFirestoreNotificationRead(
  notifId: string,
): Promise<void> {
  const path = `notifications/${notifId}`;
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllFirestoreNotificationsRead(
  unreadIds: string[],
): Promise<void> {
  if (unreadIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of unreadIds) {
      batch.update(doc(db, 'notifications', id), { read: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export async function createFirestoreGroup(params: {
  creatorId: string;
  name: string;
  description: string;
  memberIds: string[];
}): Promise<string> {
  const cleanName = params.name.trim().slice(0, 80);
  if (!cleanName) {
    throw new Error('Group name is required.');
  }
  const uniqueMembers = Array.from(
    new Set([params.creatorId, ...params.memberIds]),
  ).slice(0, 50);

  const groupRef = doc(collection(db, 'groups'));
  const path = `groups/${groupRef.id}`;
  try {
    await setDoc(groupRef, {
      creatorId: params.creatorId,
      name: cleanName,
      description: params.description.trim().slice(0, 280),
      memberIds: uniqueMembers,
      lastMessage: '',
      lastSenderId: params.creatorId,
      messageSeq: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return groupRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFirestoreGroupMembers(params: {
  groupId: string;
  creatorId: string;
  memberIds: string[];
}): Promise<void> {
  const uniqueMembers = Array.from(
    new Set([params.creatorId, ...params.memberIds]),
  ).slice(0, 50);
  const path = `groups/${params.groupId}`;
  try {
    await updateDoc(doc(db, 'groups', params.groupId), {
      memberIds: uniqueMembers,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sendFirestoreGroupMessage(params: {
  groupId: string;
  senderId: string;
  senderName: string;
  text: string;
  voice?: VoiceNotePayload;
  media?: ChatMediaPayload;
  messageId?: string;
  knownGroupMeta?: { memberIds: string[]; messageSeq: number };
}): Promise<void> {
  const effectiveText = (
    params.voice ? params.voice.fallbackText : params.text
  )
    .trim()
    .slice(0, 2000);
  if (!effectiveText && !params.media) return;
  if (
    params.voice &&
    (!params.voice.audioData.startsWith('data:audio/') ||
      params.voice.audioData.length > 350000)
  ) {
    throw new Error('Voice message exceeds size limit.');
  }

  const previewBody = params.media
    ? effectiveText
      ? `${params.media.mediaType === 'video' ? '🎥' : '📷'} ${effectiveText}`
      : params.media.fallbackText
    : effectiveText;

  const groupRef = doc(db, 'groups', params.groupId);
  const msgRef = params.messageId
    ? doc(db, 'groups', params.groupId, 'messages', params.messageId)
    : doc(collection(db, 'groups', params.groupId, 'messages'));
  const readStateRef = doc(
    db,
    'users',
    params.senderId,
    'readStates',
    `group_${params.groupId}`,
  );
  const receiptRef = doc(
    db,
    'groups',
    params.groupId,
    'readReceipts',
    params.senderId,
  );
  const path = `groups/${params.groupId}/messages/${msgRef.id}`;

  const commitWithMeta = async (rawMembers: unknown, rawSeq: unknown) => {
    const visibleTo = Array.isArray(rawMembers)
      ? rawMembers.filter((id): id is string => typeof id === 'string').slice(0, 50)
      : [params.senderId];
    const nextSeq = Math.max(0, Number(rawSeq ?? 0)) + 1;

    const batch = writeBatch(db);
    const msgPayload: Record<string, unknown> = {
      groupId: params.groupId,
      senderId: params.senderId,
      senderName: params.senderName.trim().slice(0, 80) || 'Member',
      visibleTo,
      text: effectiveText,
      seq: nextSeq,
      createdAt: serverTimestamp(),
    };
    if (params.voice) {
      msgPayload.messageType = 'voice';
      msgPayload.audioData = params.voice.audioData;
      msgPayload.audioDuration = Math.max(
        0,
        Math.min(120, Math.round(params.voice.duration)),
      );
    } else if (params.media) {
      applyChatMediaFields(msgPayload, params.media, 180);
    }
    batch.set(msgRef, msgPayload);
    batch.update(groupRef, {
      lastMessage: `${params.senderName.trim().slice(0, 24)}: ${previewBody}`.slice(0, 1000),
      lastSenderId: params.senderId,
      messageSeq: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.set(readStateRef, {
      userId: params.senderId,
      roomId: `group_${params.groupId}`,
      lastReadSeq: nextSeq,
      updatedAt: serverTimestamp(),
    });
    batch.set(receiptRef, {
      userId: params.senderId,
      groupId: params.groupId,
      visibleTo,
      lastReadAt: serverTimestamp(),
    });
    await batch.commit();
  };

  try {
    if (params.knownGroupMeta) {
      try {
        await commitWithMeta(
          params.knownGroupMeta.memberIds,
          params.knownGroupMeta.messageSeq,
        );
        return;
      } catch (fastErr) {
        const code = (fastErr as { code?: string })?.code ?? '';
        if (code !== 'permission-denied') {
          throw fastErr;
        }
      }
    }

    const groupSnap = await retryOnOffline(() => getDoc(groupRef));
    if (!groupSnap.exists()) return;
    await commitWithMeta(groupSnap.data().memberIds, groupSnap.data().messageSeq);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markRoomReadCursor(params: {
  userId: string;
  roomKey: string;
  seq: number;
}): Promise<void> {
  if (!params.userId || !params.roomKey || params.seq < 0) return;
  const path = `users/${params.userId}/readStates/${params.roomKey}`;
  try {
    await setDoc(doc(db, 'users', params.userId, 'readStates', params.roomKey), {
      userId: params.userId,
      roomId: params.roomKey,
      lastReadSeq: Math.max(0, Math.round(params.seq)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertGroupReadReceipt(params: {
  groupId: string;
  userId: string;
  visibleTo: string[];
}): Promise<void> {
  if (!params.groupId || !params.userId || params.visibleTo.length === 0) return;
  const path = `groups/${params.groupId}/readReceipts/${params.userId}`;
  try {
    await setDoc(doc(db, 'groups', params.groupId, 'readReceipts', params.userId), {
      userId: params.userId,
      groupId: params.groupId,
      visibleTo: params.visibleTo.slice(0, 50),
      lastReadAt: serverTimestamp(),
    });
  } catch {
    // Ignore transient membership sync lag on receipt update
  }
}

export async function ensureCreatorEarningsDoc(params: {
  creatorId: string;
  bankCode?: string;
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  paystackSubaccountCode?: string;
}): Promise<void> {
  const earningsRef = doc(db, 'creatorEarnings', params.creatorId);
  const path = `creatorEarnings/${params.creatorId}`;
  try {
    const snap = await retryOnOffline(() => getDoc(earningsRef));
    const cleanBankCode = (params.bankCode ?? '').trim().slice(0, 20);
    const cleanBank = (params.bankName ?? '').trim().slice(0, 80);
    const cleanAccNum = (params.accountNumber ?? '').trim().slice(0, 20);
    const cleanAccName = (params.accountName ?? '').trim().slice(0, 100);
    const cleanSubaccount = (params.paystackSubaccountCode ?? '').trim().slice(0, 64);

    if (!snap.exists()) {
      const createPayload: Record<string, unknown> = {
        creatorId: params.creatorId,
        totalGrossNgn: 0,
        platformFeeNgn: 0,
        totalEarnedNgn: 0,
        pendingPayoutNgn: 0,
        autoSettledNgn: 0,
        totalRequestedNgn: 0,
        paidMembersCount: 0,
        bankCode: cleanBankCode,
        bankName: cleanBank,
        accountNumber: cleanAccNum,
        accountName: cleanAccName,
        paystackSubaccountCode: cleanSubaccount,
        updatedAt: serverTimestamp(),
      };
      await setDoc(earningsRef, createPayload);
    } else if (
      cleanBankCode ||
      cleanBank ||
      cleanAccNum ||
      cleanAccName ||
      cleanSubaccount
    ) {
      const patch: Record<string, unknown> = {
        bankCode: cleanBankCode,
        bankName: cleanBank,
        accountNumber: cleanAccNum,
        accountName: cleanAccName,
        updatedAt: serverTimestamp(),
      };
      if (cleanSubaccount) {
        patch.paystackSubaccountCode = cleanSubaccount;
      }
      await updateDoc(earningsRef, patch);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCreatorBankDetails(params: {
  creatorId: string;
  bankCode?: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  paystackSubaccountCode?: string;
}): Promise<void> {
  const cleanBankCode = (params.bankCode ?? '').trim().slice(0, 20);
  const cleanBank = params.bankName.trim().slice(0, 80);
  const cleanAccNum = params.accountNumber.trim().slice(0, 20);
  const cleanAccName = params.accountName.trim().slice(0, 100);
  const cleanSubaccount = (params.paystackSubaccountCode ?? '').trim().slice(0, 64);
  if (!cleanBank || cleanAccNum.length < 6 || !cleanAccName) {
    throw new Error('Bank name, valid account number, and account name are required.');
  }
  await ensureCreatorEarningsDoc({
    creatorId: params.creatorId,
    bankCode: cleanBankCode,
    bankName: cleanBank,
    accountNumber: cleanAccNum,
    accountName: cleanAccName,
    paystackSubaccountCode: cleanSubaccount,
  });

  // Propagate updated subaccount & bank details to all VIP channels owned by this creator
  try {
    const ownedChannelsSnap = await retryOnOffline(() =>
      getDocs(
        query(
          collection(db, 'channels'),
          where('creatorId', '==', params.creatorId),
        ),
      ),
    );
    if (!ownedChannelsSnap.empty) {
      const batch = writeBatch(db);
      let updates = 0;
      for (const chDoc of ownedChannelsSnap.docs) {
        const chData = chDoc.data();
        if (!chData.isVip) continue;
        const chPatch: Record<string, unknown> = {
          bankCode: cleanBankCode,
          bankName: cleanBank,
          accountNumber: cleanAccNum,
          accountName: cleanAccName,
          updatedAt: serverTimestamp(),
        };
        if (cleanSubaccount) {
          chPatch.paystackSubaccountCode = cleanSubaccount;
        }
        batch.update(chDoc.ref, chPatch);
        updates += 1;
      }
      if (updates > 0) {
        await batch.commit();
      }
    }
  } catch {
    // Non-fatal if channel sync fails; creatorEarnings already persisted
  }
}

export async function requestCreatorPayout(params: {
  requestId?: string;
  creatorId: string;
  creatorName: string;
  amountNgn: number;
  bankCode?: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  paystackSubaccountCode?: string;
  status?: 'pending' | 'processing';
  transferCode?: string;
  transferReference?: string;
  failureReason?: string;
}): Promise<string> {
  const cleanAmount = Math.round(params.amountNgn);
  const cleanBankCode = (params.bankCode ?? '').trim().slice(0, 20);
  const cleanBank = params.bankName.trim().slice(0, 80);
  const cleanAccNum = params.accountNumber.trim().slice(0, 20);
  const cleanAccName = params.accountName.trim().slice(0, 100);
  const cleanSubaccount = (params.paystackSubaccountCode ?? '').trim().slice(0, 64);

  if (!Number.isFinite(cleanAmount) || cleanAmount < 100) {
    throw new Error('Minimum payout amount is ₦100.');
  }
  if (!cleanBank || cleanAccNum.length < 6 || !cleanAccName) {
    throw new Error('Bank name, account number, and account name are required.');
  }

  const earningsRef = doc(db, 'creatorEarnings', params.creatorId);
  const reqRef =
    params.requestId && /^[a-zA-Z0-9_-]{6,128}$/.test(params.requestId.trim())
      ? doc(db, 'payoutRequests', params.requestId.trim())
      : doc(collection(db, 'payoutRequests'));
  const path = `payoutRequests/${reqRef.id}`;
  const safeStatus: 'pending' | 'processing' =
    params.status === 'processing' ? 'processing' : 'pending';

  const requestPayload: Record<string, unknown> = {
    creatorId: params.creatorId,
    creatorName: params.creatorName.trim().slice(0, 80) || 'Creator',
    amountNgn: cleanAmount,
    bankName: cleanBank,
    accountNumber: cleanAccNum,
    accountName: cleanAccName,
    status: safeStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanBankCode) requestPayload.bankCode = cleanBankCode;
  if (params.transferCode?.trim()) {
    requestPayload.transferCode = params.transferCode.trim().slice(0, 80);
  }
  if (params.transferReference?.trim()) {
    requestPayload.transferReference = params.transferReference.trim().slice(0, 128);
  }
  if (params.failureReason?.trim()) {
    requestPayload.failureReason = params.failureReason.trim().slice(0, 280);
  }

  const earningsPatch: Record<string, unknown> = {
    pendingPayoutNgn: increment(-cleanAmount),
    totalRequestedNgn: increment(cleanAmount),
    lastPayoutRequestId: reqRef.id,
    bankCode: cleanBankCode,
    bankName: cleanBank,
    accountNumber: cleanAccNum,
    accountName: cleanAccName,
    updatedAt: serverTimestamp(),
  };
  if (cleanSubaccount) {
    earningsPatch.paystackSubaccountCode = cleanSubaccount;
  }

  try {
    const batch = writeBatch(db);
    batch.set(reqRef, requestPayload);
    batch.update(earningsRef, earningsPatch);
    await batch.commit();
    return reqRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminUpdatePayoutRequest(params: {
  requestId: string;
  status: 'pending' | 'processing' | 'paid' | 'rejected';
  transferCode?: string;
  transferReference?: string;
  failureReason?: string;
}): Promise<void> {
  const reqRef = doc(db, 'payoutRequests', params.requestId);
  const path = `payoutRequests/${params.requestId}`;
  const patch: Record<string, unknown> = {
    status: params.status,
    updatedAt: serverTimestamp(),
  };
  if (typeof params.transferCode === 'string' && params.transferCode.trim()) {
    patch.transferCode = params.transferCode.trim().slice(0, 80);
  }
  if (typeof params.transferReference === 'string' && params.transferReference.trim()) {
    patch.transferReference = params.transferReference.trim().slice(0, 128);
  }
  if (typeof params.failureReason === 'string' && params.failureReason.trim()) {
    patch.failureReason = params.failureReason.trim().slice(0, 280);
  }
  try {
    await updateDoc(reqRef, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createFirestoreChannel(params: {
  creatorId: string;
  creatorName: string;
  name: string;
  description: string;
  isVip?: boolean;
  vipBillingCycle?: VipBillingCycle;
  vipPriceLabel?: string;
  vipPaymentInfo?: string;
  priceNgn?: number;
  bankCode?: string;
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  paystackSubaccountCode?: string;
}): Promise<string> {
  const cleanName = params.name.trim().slice(0, 80);
  if (!cleanName) {
    throw new Error('Channel name is required.');
  }

  const isVip = Boolean(params.isVip);
  const billingCycle: VipBillingCycle =
    params.vipBillingCycle === 'once'
      ? 'once'
      : params.vipBillingCycle === 'weekly'
        ? 'weekly'
        : 'monthly';
  const cleanPriceNgn =
    typeof params.priceNgn === 'number' && Number.isFinite(params.priceNgn)
      ? Math.round(params.priceNgn)
      : undefined;

  if (isVip && typeof cleanPriceNgn === 'number' && cleanPriceNgn < 100) {
    throw new Error('Minimum paid channel price is ₦100 NGN.');
  }

  const cleanBankCode = (params.bankCode ?? '').trim().slice(0, 20);
  const cleanBank = (params.bankName ?? '').trim().slice(0, 80);
  const cleanAccNum = (params.accountNumber ?? '').trim().slice(0, 20);
  const cleanAccName = (params.accountName ?? '').trim().slice(0, 100);
  const cleanSubaccount = (params.paystackSubaccountCode ?? '').trim().slice(0, 64);

  const channelRef = doc(collection(db, 'channels'));
  const path = `channels/${channelRef.id}`;
  const computedLabel = formatNgnChannelPriceLabel(
    cleanPriceNgn,
    billingCycle,
    params.vipPriceLabel,
  );
  const payload: Record<string, unknown> = {
    creatorId: params.creatorId,
    creatorName: params.creatorName.trim().slice(0, 80) || 'Member',
    name: cleanName,
    description: params.description.trim().slice(0, 280),
    followersCount: 0,
    lastMessage: isVip ? 'VIP Channel · Membobin VIP kaɗai' : '',
    messageSeq: 0,
    visibility: 'public',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (isVip) {
    payload.isVip = true;
    payload.vipBillingCycle = billingCycle;
    payload.vipPriceLabel = computedLabel.slice(0, 60);
    payload.vipPaymentInfo = (params.vipPaymentInfo ?? '').trim().slice(0, 500);
    payload.vipMemberIds = [params.creatorId];
    if (typeof cleanPriceNgn === 'number' && cleanPriceNgn >= 100) {
      payload.priceNgn = cleanPriceNgn;
    }
    if (cleanBankCode) payload.bankCode = cleanBankCode;
    if (cleanBank) payload.bankName = cleanBank;
    if (cleanAccNum) payload.accountNumber = cleanAccNum;
    if (cleanAccName) payload.accountName = cleanAccName;
    if (cleanSubaccount) payload.paystackSubaccountCode = cleanSubaccount;
  }

  try {
    await setDoc(channelRef, payload);
    if (isVip) {
      await ensureCreatorEarningsDoc({
        creatorId: params.creatorId,
        bankCode: cleanBankCode,
        bankName: cleanBank,
        accountNumber: cleanAccNum,
        accountName: cleanAccName,
        paystackSubaccountCode: cleanSubaccount,
      });
    }
    return channelRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFirestoreChannelVipSettings(params: {
  channelId: string;
  creatorId: string;
  vipBillingCycle: VipBillingCycle;
  vipPriceLabel: string;
  vipPaymentInfo: string;
  priceNgn?: number;
  bankCode?: string;
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  paystackSubaccountCode?: string;
}): Promise<void> {
  const channelRef = doc(db, 'channels', params.channelId);
  const path = `channels/${params.channelId}`;
  const billingCycle: VipBillingCycle =
    params.vipBillingCycle === 'once'
      ? 'once'
      : params.vipBillingCycle === 'weekly'
        ? 'weekly'
        : 'monthly';
  const cleanPriceNgn =
    typeof params.priceNgn === 'number' && Number.isFinite(params.priceNgn)
      ? Math.round(params.priceNgn)
      : undefined;

  if (typeof cleanPriceNgn === 'number' && cleanPriceNgn < 100) {
    throw new Error('Minimum paid channel price is ₦100 NGN.');
  }

  const cleanBankCode = (params.bankCode ?? '').trim().slice(0, 20);
  const cleanBank = (params.bankName ?? '').trim().slice(0, 80);
  const cleanAccNum = (params.accountNumber ?? '').trim().slice(0, 20);
  const cleanAccName = (params.accountName ?? '').trim().slice(0, 100);
  const cleanSubaccount = (params.paystackSubaccountCode ?? '').trim().slice(0, 64);
  const computedLabel = formatNgnChannelPriceLabel(
    cleanPriceNgn,
    billingCycle,
    params.vipPriceLabel,
  );

  try {
    const snap = await retryOnOffline(() => getDoc(channelRef));
    if (!snap.exists()) return;
    const rawVip = snap.data().vipMemberIds;
    const existingIds = Array.isArray(rawVip)
      ? rawVip.filter((id): id is string => typeof id === 'string')
      : [];
    const nextVipIds = Array.from(
      new Set([params.creatorId, ...existingIds]),
    ).slice(0, 50);

    const updatePayload: Record<string, unknown> = {
      isVip: true,
      vipBillingCycle: billingCycle,
      vipPriceLabel: computedLabel.slice(0, 60),
      vipPaymentInfo: params.vipPaymentInfo.trim().slice(0, 500),
      vipMemberIds: nextVipIds,
      bankCode: cleanBankCode,
      bankName: cleanBank,
      accountNumber: cleanAccNum,
      accountName: cleanAccName,
      updatedAt: serverTimestamp(),
    };
    if (cleanSubaccount) {
      updatePayload.paystackSubaccountCode = cleanSubaccount;
    }
    if (typeof cleanPriceNgn === 'number' && cleanPriceNgn >= 100) {
      updatePayload.priceNgn = cleanPriceNgn;
    }

    await updateDoc(channelRef, updatePayload);
    await ensureCreatorEarningsDoc({
      creatorId: params.creatorId,
      bankCode: cleanBankCode,
      bankName: cleanBank,
      accountNumber: cleanAccNum,
      accountName: cleanAccName,
      paystackSubaccountCode: cleanSubaccount,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function syncScopedChannelMediaAllowedUids(params: {
  channelId: string;
  creatorId: string;
  nextVipIds: string[];
}): Promise<void> {
  try {
    const mediaSnap = await getDocs(
      query(
        collection(db, 'media'),
        where('channelId', '==', params.channelId),
        where('authorId', '==', params.creatorId),
        where('visibility', '==', 'scoped'),
      ),
    );
    if (mediaSnap.empty) return;
    const expectedSet = new Set(params.nextVipIds);
    const docsToUpdate = mediaSnap.docs.filter((mediaDoc) => {
      const rawAllowed = mediaDoc.data().allowedUids;
      const prev = Array.isArray(rawAllowed)
        ? rawAllowed.filter((id): id is string => typeof id === 'string')
        : [];
      if (prev.length !== expectedSet.size) return true;
      return prev.some((id) => !expectedSet.has(id));
    });
    if (docsToUpdate.length === 0) return;
    const batch = writeBatch(db);
    for (const mediaDoc of docsToUpdate) {
      batch.update(mediaDoc.ref, { allowedUids: params.nextVipIds });
    }
    await batch.commit();
  } catch {
    // Best-effort sync for scoped VIP channel media chunks
  }
}

export async function grantChannelVipAccess(params: {
  channelId: string;
  creatorId: string;
  userId: string;
}): Promise<void> {
  if (!params.userId || params.userId === params.creatorId) return;
  const channelRef = doc(db, 'channels', params.channelId);
  const memberRef = doc(
    db,
    'channels',
    params.channelId,
    'vipMembers',
    params.userId,
  );
  const path = `channels/${params.channelId}/vipMembers/${params.userId}`;

  try {
    const [channelSnap, memberSnap] = await Promise.all([
      retryOnOffline(() => getDoc(channelRef)),
      retryOnOffline(() => getDoc(memberRef)),
    ]);
    if (!channelSnap.exists()) return;
    const channelData = channelSnap.data();
    const effectiveCreatorId =
      typeof channelData.creatorId === 'string' && channelData.creatorId
        ? channelData.creatorId
        : params.creatorId;
    const rawVip = channelData.vipMemberIds;
    const existingIds = Array.isArray(rawVip)
      ? rawVip.filter((id): id is string => typeof id === 'string')
      : [];
    const nextVipIds = Array.from(
      new Set([effectiveCreatorId, ...existingIds, params.userId]),
    ).slice(0, 50);

    const postsSnap = await getDocs(
      query(
        collection(db, 'channels', params.channelId, 'posts'),
        where('channelId', '==', params.channelId),
        where('visibility', '==', 'vip'),
        where('authorId', '==', effectiveCreatorId),
      ),
    );

    const cycle: VipBillingCycle =
      channelData.vipBillingCycle === 'once'
        ? 'once'
        : channelData.vipBillingCycle === 'weekly'
          ? 'weekly'
          : 'monthly';
    const isOneTime = cycle === 'once';
    const durationDays = getVipDurationDays(cycle);
    const durationMs = durationDays * 24 * 60 * 60 * 1000;
    const existingExpires = memberSnap.exists()
      ? memberSnap.data().expiresAt
      : null;
    const nowMs = Date.now();
    const baseMs =
      existingExpires instanceof Timestamp && existingExpires.toMillis() > nowMs
        ? existingExpires.toMillis()
        : nowMs;
    const nextExpiresAt = Timestamp.fromMillis(baseMs + durationMs);
    const accessMode = isOneTime ? 'lifetime' : cycle === 'weekly' ? 'weekly' : 'monthly';

    const batch = writeBatch(db);
    if (memberSnap.exists()) {
      if (isOneTime) {
        batch.update(memberRef, {
          grantedBy: effectiveCreatorId,
          accessMode: 'lifetime',
          expiresAt: deleteField(),
          durationDays: deleteField(),
        });
      } else {
        batch.update(memberRef, {
          grantedBy: effectiveCreatorId,
          accessMode,
          expiresAt: nextExpiresAt,
          durationDays,
        });
      }
    } else if (isOneTime) {
      batch.set(memberRef, {
        userId: params.userId,
        channelId: params.channelId,
        grantedBy: effectiveCreatorId,
        accessMode: 'lifetime',
        createdAt: serverTimestamp(),
      });
    } else {
      batch.set(memberRef, {
        userId: params.userId,
        channelId: params.channelId,
        grantedBy: effectiveCreatorId,
        accessMode,
        expiresAt: nextExpiresAt,
        durationDays,
        createdAt: serverTimestamp(),
      });
    }
    batch.update(channelRef, {
      isVip: true,
      vipMemberIds: nextVipIds,
      updatedAt: serverTimestamp(),
    });
    for (const postDoc of postsSnap.docs) {
      batch.update(postDoc.ref, { visibleTo: nextVipIds });
    }
    await batch.commit();
    await syncScopedChannelMediaAllowedUids({
      channelId: params.channelId,
      creatorId: effectiveCreatorId,
      nextVipIds,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function completePaystackChannelJoin(params: {
  reference: string;
  channel: ChannelRoom;
  user: UserProfile;
  grossAmountNgn: number;
  platformFeeNgn: number;
  creatorShareNgn: number;
  billingCycle: VipBillingCycle;
  durationDays: number;
  subaccountCode?: string;
  subaccountSettled?: boolean;
}): Promise<void> {
  const cleanRef = params.reference.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (cleanRef.length < 4) {
    throw new Error('Invalid Paystack transaction reference.');
  }

  const channelId = params.channel.id;
  const creatorId = params.channel.creatorId;
  const userId = params.user.id;
  const txRef = doc(db, 'paystackTransactions', cleanRef);
  const channelRef = doc(db, 'channels', channelId);
  const memberRef = doc(db, 'channels', channelId, 'vipMembers', userId);
  const earningsRef = doc(db, 'creatorEarnings', creatorId);
  const path = `paystackTransactions/${cleanRef}`;
  const isSubaccountSettled = Boolean(params.subaccountSettled);
  const cleanSubaccount = (params.subaccountCode ?? '').trim().slice(0, 64);

  const runBatch = async (createEarningsDoc: boolean) => {
    const [channelSnap, memberSnap] = await Promise.all([
      retryOnOffline(() => getDoc(channelRef)),
      retryOnOffline(() => getDoc(memberRef)),
    ]);

    if (!channelSnap.exists()) {
      throw new Error('Channel not found.');
    }

    const channelData = channelSnap.data();
    const effectiveCreatorId =
      typeof channelData.creatorId === 'string' && channelData.creatorId
        ? channelData.creatorId
        : creatorId;
    const rawVip = channelData.vipMemberIds;
    const existingIds = Array.isArray(rawVip)
      ? rawVip.filter((id): id is string => typeof id === 'string')
      : [];
    const mergedVipIds = Array.from(
      new Set([effectiveCreatorId, ...existingIds, userId]),
    );
    const canUpdateChannelVipIds = mergedVipIds.length <= 50;

    const isOneTime = params.billingCycle === 'once';
    const accessMode = isOneTime
      ? 'lifetime'
      : params.billingCycle === 'weekly'
        ? 'weekly'
        : 'monthly';
    const safeDays = isOneTime ? 0 : Math.max(1, params.durationDays || 30);
    const existingExpires = memberSnap.exists()
      ? memberSnap.data().expiresAt
      : null;
    const nowMs = Date.now();
    const baseMs =
      existingExpires instanceof Timestamp && existingExpires.toMillis() > nowMs
        ? existingExpires.toMillis()
        : nowMs;
    const nextExpiresAt = Timestamp.fromMillis(
      baseMs + safeDays * 24 * 60 * 60 * 1000,
    );

    const txPayload: Record<string, unknown> = {
      reference: cleanRef,
      channelId,
      channelName: params.channel.name.trim().slice(0, 80) || 'Channel',
      creatorId: effectiveCreatorId,
      userId,
      userName: params.user.name.trim().slice(0, 80) || 'Member',
      grossAmountNgn: Math.round(params.grossAmountNgn),
      platformFeeNgn: Math.round(params.platformFeeNgn),
      creatorShareNgn: Math.round(params.creatorShareNgn),
      billingCycle: params.billingCycle,
      durationDays: safeDays,
      currency: 'NGN',
      status: 'success',
      subaccountSettled: isSubaccountSettled,
      createdAt: serverTimestamp(),
    };
    if (cleanSubaccount) {
      txPayload.subaccountCode = cleanSubaccount;
    }

    const batch = writeBatch(db);
    batch.set(txRef, txPayload);

    if (memberSnap.exists()) {
      if (isOneTime) {
        batch.update(memberRef, {
          accessMode: 'lifetime',
          expiresAt: deleteField(),
          durationDays: deleteField(),
          lastTransactionId: cleanRef,
        });
      } else {
        batch.update(memberRef, {
          accessMode,
          expiresAt: nextExpiresAt,
          durationDays: safeDays,
          lastTransactionId: cleanRef,
        });
      }
    } else if (isOneTime) {
      batch.set(memberRef, {
        userId,
        channelId,
        grantedBy: effectiveCreatorId,
        accessMode: 'lifetime',
        lastTransactionId: cleanRef,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.set(memberRef, {
        userId,
        channelId,
        grantedBy: effectiveCreatorId,
        accessMode,
        expiresAt: nextExpiresAt,
        durationDays: safeDays,
        lastTransactionId: cleanRef,
        createdAt: serverTimestamp(),
      });
    }

    if (canUpdateChannelVipIds) {
      batch.update(channelRef, {
        vipMemberIds: mergedVipIds,
        updatedAt: serverTimestamp(),
      });
    }

    const creatorShare = Math.round(params.creatorShareNgn);

    if (createEarningsDoc) {
      const createEarningsPayload: Record<string, unknown> = {
        creatorId: effectiveCreatorId,
        totalGrossNgn: Math.round(params.grossAmountNgn),
        platformFeeNgn: Math.round(params.platformFeeNgn),
        totalEarnedNgn: creatorShare,
        pendingPayoutNgn: isSubaccountSettled ? 0 : creatorShare,
        autoSettledNgn: isSubaccountSettled ? creatorShare : 0,
        totalRequestedNgn: 0,
        paidMembersCount: 1,
        bankCode: (params.channel.bankCode ?? '').trim().slice(0, 20),
        bankName: (params.channel.bankName ?? '').trim().slice(0, 80),
        accountNumber: (params.channel.accountNumber ?? '').trim().slice(0, 20),
        accountName: (params.channel.accountName ?? '').trim().slice(0, 100),
        paystackSubaccountCode: (
          cleanSubaccount ||
          params.channel.paystackSubaccountCode ||
          ''
        )
          .trim()
          .slice(0, 64),
        lastTransactionId: cleanRef,
        updatedAt: serverTimestamp(),
      };
      batch.set(earningsRef, createEarningsPayload);
    } else {
      const updateEarningsPayload: Record<string, unknown> = {
        totalGrossNgn: increment(Math.round(params.grossAmountNgn)),
        platformFeeNgn: increment(Math.round(params.platformFeeNgn)),
        totalEarnedNgn: increment(creatorShare),
        paidMembersCount: increment(1),
        lastTransactionId: cleanRef,
        updatedAt: serverTimestamp(),
      };
      if (isSubaccountSettled) {
        updateEarningsPayload.autoSettledNgn = increment(creatorShare);
      } else {
        updateEarningsPayload.pendingPayoutNgn = increment(creatorShare);
      }
      batch.update(earningsRef, updateEarningsPayload);
    }

    await batch.commit();
  };

  try {
    await runBatch(false);
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (code === 'not-found' || msg.includes('no document to update')) {
      try {
        await runBatch(true);
        return;
      } catch (retryErr) {
        handleFirestoreError(retryErr, OperationType.WRITE, path);
      }
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeChannelVipAccess(params: {
  channelId: string;
  creatorId: string;
  userId: string;
}): Promise<void> {
  if (!params.userId || params.userId === params.creatorId) return;
  const channelRef = doc(db, 'channels', params.channelId);
  const memberRef = doc(
    db,
    'channels',
    params.channelId,
    'vipMembers',
    params.userId,
  );
  const path = `channels/${params.channelId}/vipMembers/${params.userId}`;

  try {
    const channelSnap = await retryOnOffline(() => getDoc(channelRef));
    if (!channelSnap.exists()) return;
    const channelData = channelSnap.data();
    const effectiveCreatorId =
      typeof channelData.creatorId === 'string' && channelData.creatorId
        ? channelData.creatorId
        : params.creatorId;
    const rawVip = channelData.vipMemberIds;
    const existingIds = Array.isArray(rawVip)
      ? rawVip.filter(
          (id): id is string => typeof id === 'string' && id !== params.userId,
        )
      : [];
    const nextVipIds = Array.from(
      new Set([effectiveCreatorId, ...existingIds]),
    ).slice(0, 50);

    const postsSnap = await getDocs(
      query(
        collection(db, 'channels', params.channelId, 'posts'),
        where('channelId', '==', params.channelId),
        where('visibility', '==', 'vip'),
        where('authorId', '==', effectiveCreatorId),
      ),
    );

    const batch = writeBatch(db);
    batch.delete(memberRef);
    batch.update(channelRef, {
      vipMemberIds: nextVipIds,
      updatedAt: serverTimestamp(),
    });
    for (const postDoc of postsSnap.docs) {
      batch.update(postDoc.ref, { visibleTo: nextVipIds });
    }
    await batch.commit();
    await syncScopedChannelMediaAllowedUids({
      channelId: params.channelId,
      creatorId: effectiveCreatorId,
      nextVipIds,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function pruneExpiredChannelVipMembers(params: {
  channelId: string;
  creatorId: string;
}): Promise<number> {
  const channelRef = doc(db, 'channels', params.channelId);
  const path = `channels/${params.channelId}`;
  try {
    const [channelSnap, membersSnap] = await Promise.all([
      retryOnOffline(() => getDoc(channelRef)),
      getDocs(
        query(
          collection(db, 'channels', params.channelId, 'vipMembers'),
          where('grantedBy', '==', params.creatorId),
        ),
      ),
    ]);
    if (!channelSnap.exists()) return 0;
    const channelData = channelSnap.data();
    if (channelData.creatorId !== params.creatorId) return 0;
    if (channelData.vipBillingCycle === 'once') return 0;

    const nowMs = Date.now();
    const expiredIds = new Set<string>();
    for (const d of membersSnap.docs) {
      const data = d.data();
      if (data.accessMode === 'lifetime') continue;
      const expiresAt = data.expiresAt;
      if (expiresAt instanceof Timestamp && expiresAt.toMillis() <= nowMs) {
        expiredIds.add(d.id);
      }
    }

    const rawVip = channelData.vipMemberIds;
    const existingIds = Array.isArray(rawVip)
      ? rawVip.filter((id): id is string => typeof id === 'string')
      : [];
    const removedCount = existingIds.filter(
      (id) => id !== params.creatorId && expiredIds.has(id),
    ).length;
    if (removedCount === 0) return 0;

    const nextVipIds = Array.from(
      new Set([
        params.creatorId,
        ...existingIds.filter((id) => !expiredIds.has(id)),
      ]),
    ).slice(0, 50);

    const postsSnap = await getDocs(
      query(
        collection(db, 'channels', params.channelId, 'posts'),
        where('channelId', '==', params.channelId),
        where('visibility', '==', 'vip'),
        where('authorId', '==', params.creatorId),
      ),
    );

    const batch = writeBatch(db);
    batch.update(channelRef, {
      vipMemberIds: nextVipIds,
      updatedAt: serverTimestamp(),
    });
    for (const postDoc of postsSnap.docs) {
      batch.update(postDoc.ref, { visibleTo: nextVipIds });
    }
    await batch.commit();
    await syncScopedChannelMediaAllowedUids({
      channelId: params.channelId,
      creatorId: params.creatorId,
      nextVipIds,
    });
    return removedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncChannelVipPostVisibility(params: {
  channelId: string;
  creatorId: string;
}): Promise<void> {
  const channelRef = doc(db, 'channels', params.channelId);
  const path = `channels/${params.channelId}/posts`;
  try {
    const channelSnap = await retryOnOffline(() => getDoc(channelRef));
    if (!channelSnap.exists()) return;
    const channelData = channelSnap.data();
    if (!channelData.isVip || channelData.creatorId !== params.creatorId) return;

    const rawVip = channelData.vipMemberIds;
    const existingIds = Array.isArray(rawVip)
      ? rawVip.filter((id): id is string => typeof id === 'string')
      : [];
    const expectedVipIds = Array.from(
      new Set([params.creatorId, ...existingIds]),
    ).slice(0, 50);

    const postsSnap = await getDocs(
      query(
        collection(db, 'channels', params.channelId, 'posts'),
        where('channelId', '==', params.channelId),
        where('visibility', '==', 'vip'),
        where('authorId', '==', params.creatorId),
      ),
    );
    if (!postsSnap.empty) {
      const expectedSet = new Set(expectedVipIds);
      const docsToUpdate = postsSnap.docs.filter((postDoc) => {
        const rawVis = postDoc.data().visibleTo;
        const prevVis = Array.isArray(rawVis)
          ? rawVis.filter((id): id is string => typeof id === 'string')
          : [];
        if (prevVis.length !== expectedSet.size) return true;
        return prevVis.some((id) => !expectedSet.has(id));
      });

      if (docsToUpdate.length > 0) {
        const batch = writeBatch(db);
        for (const postDoc of docsToUpdate) {
          batch.update(postDoc.ref, { visibleTo: expectedVipIds });
        }
        await batch.commit();
      }
    }

    await syncScopedChannelMediaAllowedUids({
      channelId: params.channelId,
      creatorId: params.creatorId,
      nextVipIds: expectedVipIds,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function compressReceiptImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Zaɓi hoton rasit (JPEG ko PNG) kaɗai.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Ba a iya karanta wannan hoton ba.'));
      el.src = objectUrl;
    });

    const maxSide = 1024;
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas is unavailable for image compression.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of [0.72, 0.58, 0.45, 0.35]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= 290000) {
        return dataUrl;
      }
    }

    // Fallback smaller scale if still over 290KB
    canvas.width = Math.max(1, Math.round(width * 0.65));
    canvas.height = Math.max(1, Math.round(height * 0.65));
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const smallUrl = canvas.toDataURL('image/jpeg', 0.5);
    if (smallUrl.length > 340000) {
      throw new Error('Hoton rasit ya yi girma sosai. Gwada ɗaukar ƙaramin screenshot.');
    }
    return smallUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function verifyReceiptWithAi(params: {
  amountText: string;
  referenceText: string;
  note: string;
  receiptImage?: string;
  vipPriceLabel?: string;
  vipPaymentInfo?: string;
  channelName?: string;
  language?: 'ha' | 'en';
}): Promise<{ verdict: ReceiptAiVerdict; summary: string }> {
  try {
    const res = await fetch('/api/verify-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amountText: params.amountText,
        referenceText: params.referenceText,
        note: params.note,
        receiptImage: params.receiptImage,
        vipPriceLabel: params.vipPriceLabel,
        vipPaymentInfo: params.vipPaymentInfo,
        channelName: params.channelName,
      }),
    });
    if (!res.ok) {
      return {
        verdict: 'unavailable',
        summary:
          params.language === 'en'
            ? 'Automated check unavailable; creator will confirm bank alert manually.'
            : 'Ba a sami tantancewa ta atomatik ba; mai channel zai duba alert da kansa.',
      };
    }
    const data = (await res.json()) as {
      verdict?: unknown;
      summaryHa?: unknown;
      summaryEn?: unknown;
    };
    const verdict: ReceiptAiVerdict =
      data.verdict === 'match' ||
      data.verdict === 'review' ||
      data.verdict === 'mismatch'
        ? data.verdict
        : 'review';
    const rawSummary =
      params.language === 'en' ? data.summaryEn : data.summaryHa;
    const summary =
      typeof rawSummary === 'string' && rawSummary.trim()
        ? rawSummary.trim().slice(0, 950)
        : params.language === 'en'
          ? 'Receipt screened; creator should confirm bank alert.'
          : 'An duba rasit; mai channel ya tabbatar da alert.';
    return { verdict, summary };
  } catch {
    return {
      verdict: 'unavailable',
      summary:
        params.language === 'en'
          ? 'Automated check unavailable; creator will confirm bank alert manually.'
          : 'Ba a sami tantancewa ta atomatik ba; mai channel zai duba alert da kansa.',
    };
  }
}

export async function submitChannelVipReceipt(params: {
  channelId: string;
  creatorId: string;
  channelName: string;
  vipPriceLabel?: string;
  vipPaymentInfo?: string;
  user: UserProfile;
  amountText: string;
  referenceText: string;
  note: string;
  receiptImage?: string;
  language?: 'ha' | 'en';
}): Promise<{ id: string; verdict: ReceiptAiVerdict; summary: string }> {
  const cleanAmount = params.amountText.trim().slice(0, 60);
  const cleanRef = params.referenceText.trim().slice(0, 120);
  const cleanNote = params.note.trim().slice(0, 500);
  const cleanImage = params.receiptImage?.trim() || '';

  if (!cleanAmount && !cleanImage) {
    throw new Error('Amount paid or receipt screenshot is required.');
  }

  const effectiveAmount = cleanAmount || params.vipPriceLabel?.trim().slice(0, 60) || 'VIP Payment';

  const screening = await verifyReceiptWithAi({
    amountText: effectiveAmount,
    referenceText: cleanRef,
    note: cleanNote,
    receiptImage: cleanImage || undefined,
    vipPriceLabel: params.vipPriceLabel,
    vipPaymentInfo: params.vipPaymentInfo,
    channelName: params.channelName,
    language: params.language,
  });

  const receiptRef = doc(
    collection(db, 'channels', params.channelId, 'vipReceipts'),
  );
  const path = `channels/${params.channelId}/vipReceipts/${receiptRef.id}`;

  const payload: Record<string, unknown> = {
    channelId: params.channelId,
    creatorId: params.creatorId,
    userId: params.user.id,
    userName: params.user.name.trim().slice(0, 80) || 'Member',
    userHandle: params.user.handle.trim().slice(0, 40) || '@member',
    amountText: effectiveAmount,
    referenceText: cleanRef,
    note: cleanNote,
    status: 'pending',
    aiVerdict: screening.verdict,
    aiSummary: screening.summary.slice(0, 1000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (
    cleanImage &&
    cleanImage.length >= 10 &&
    cleanImage.length <= 350000 &&
    /^data:image\/(jpeg|jpg|png|webp);base64,/.test(cleanImage)
  ) {
    payload.receiptImage = cleanImage;
  }

  try {
    await setDoc(receiptRef, payload);
    return {
      id: receiptRef.id,
      verdict: screening.verdict,
      summary: screening.summary,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function approveChannelVipReceipt(params: {
  channelId: string;
  receiptId: string;
  creatorId: string;
  subscriberId: string;
}): Promise<void> {
  const receiptRef = doc(
    db,
    'channels',
    params.channelId,
    'vipReceipts',
    params.receiptId,
  );
  const channelRef = doc(db, 'channels', params.channelId);
  const memberRef = doc(
    db,
    'channels',
    params.channelId,
    'vipMembers',
    params.subscriberId,
  );
  const path = `channels/${params.channelId}/vipReceipts/${params.receiptId}`;

  try {
    const [channelSnap, memberSnap] = await Promise.all([
      retryOnOffline(() => getDoc(channelRef)),
      retryOnOffline(() => getDoc(memberRef)),
    ]);
    if (!channelSnap.exists()) return;

    const channelData = channelSnap.data();
    const effectiveCreatorId =
      typeof channelData.creatorId === 'string' && channelData.creatorId
        ? channelData.creatorId
        : params.creatorId;
    const rawVip = channelData.vipMemberIds;
    const existingIds = Array.isArray(rawVip)
      ? rawVip.filter((id): id is string => typeof id === 'string')
      : [];
    const nextVipIds = Array.from(
      new Set([effectiveCreatorId, ...existingIds, params.subscriberId]),
    ).slice(0, 50);

    const postsSnap = await getDocs(
      query(
        collection(db, 'channels', params.channelId, 'posts'),
        where('channelId', '==', params.channelId),
        where('visibility', '==', 'vip'),
        where('authorId', '==', effectiveCreatorId),
      ),
    );

    const cycle: VipBillingCycle =
      channelData.vipBillingCycle === 'once'
        ? 'once'
        : channelSnap.data().vipBillingCycle === 'weekly'
          ? 'weekly'
          : 'monthly';
    const isOneTime = cycle === 'once';
    const durationDays = getVipDurationDays(cycle);
    const durationMs = durationDays * 24 * 60 * 60 * 1000;
    const existingExpires = memberSnap.exists()
      ? memberSnap.data().expiresAt
      : null;
    const nowMs = Date.now();
    const baseMs =
      existingExpires instanceof Timestamp && existingExpires.toMillis() > nowMs
        ? existingExpires.toMillis()
        : nowMs;
    const nextExpiresAt = Timestamp.fromMillis(baseMs + durationMs);
    const accessMode = isOneTime ? 'lifetime' : cycle === 'weekly' ? 'weekly' : 'monthly';

    const batch = writeBatch(db);
    batch.update(receiptRef, {
      status: 'approved',
      reviewedBy: params.creatorId,
      updatedAt: serverTimestamp(),
    });
    if (memberSnap.exists()) {
      if (isOneTime) {
        batch.update(memberRef, {
          grantedBy: params.creatorId,
          accessMode: 'lifetime',
          expiresAt: deleteField(),
          durationDays: deleteField(),
        });
      } else {
        batch.update(memberRef, {
          grantedBy: params.creatorId,
          accessMode,
          expiresAt: nextExpiresAt,
          durationDays,
        });
      }
    } else if (isOneTime) {
      batch.set(memberRef, {
        userId: params.subscriberId,
        channelId: params.channelId,
        grantedBy: params.creatorId,
        accessMode: 'lifetime',
        createdAt: serverTimestamp(),
      });
    } else {
      batch.set(memberRef, {
        userId: params.subscriberId,
        channelId: params.channelId,
        grantedBy: params.creatorId,
        accessMode,
        expiresAt: nextExpiresAt,
        durationDays,
        createdAt: serverTimestamp(),
      });
    }
    batch.update(channelRef, {
      isVip: true,
      vipMemberIds: nextVipIds,
      updatedAt: serverTimestamp(),
    });
    for (const postDoc of postsSnap.docs) {
      batch.update(postDoc.ref, { visibleTo: nextVipIds });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rejectChannelVipReceipt(params: {
  channelId: string;
  receiptId: string;
  creatorId: string;
}): Promise<void> {
  const path = `channels/${params.channelId}/vipReceipts/${params.receiptId}`;
  try {
    await updateDoc(
      doc(db, 'channels', params.channelId, 'vipReceipts', params.receiptId),
      {
        status: 'rejected',
        reviewedBy: params.creatorId,
        updatedAt: serverTimestamp(),
      },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleFirestoreChannelFollow(params: {
  channelId: string;
  userId: string;
  currentlyFollowing: boolean;
}): Promise<void> {
  const channelRef = doc(db, 'channels', params.channelId);
  const followerRef = doc(
    db,
    'channels',
    params.channelId,
    'followers',
    params.userId,
  );
  const path = `channels/${params.channelId}`;

  try {
    const batch = writeBatch(db);
    if (params.currentlyFollowing) {
      batch.delete(followerRef);
      batch.update(channelRef, { followersCount: increment(-1) });
    } else {
      batch.set(followerRef, {
        userId: params.userId,
        createdAt: serverTimestamp(),
      });
      batch.update(channelRef, { followersCount: increment(1) });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function publishFirestoreChannelPost(params: {
  channelId: string;
  authorId: string;
  authorName: string;
  text: string;
  voice?: VoiceNotePayload;
  media?: ChatMediaPayload;
  postId?: string;
  knownChannelMeta?: {
    isVip: boolean;
    creatorId?: string;
    vipMemberIds?: string[];
    messageSeq: number;
  };
}): Promise<void> {
  const effectiveText = (
    params.voice ? params.voice.fallbackText : params.text
  )
    .trim()
    .slice(0, 2000);
  if (!effectiveText && !params.media) return;
  if (
    params.voice &&
    (!params.voice.audioData.startsWith('data:audio/') ||
      params.voice.audioData.length > 350000)
  ) {
    throw new Error('Voice message exceeds size limit.');
  }

  const channelPreview = params.media
    ? effectiveText
      ? `${params.media.mediaType === 'video' ? '🎥' : '📷'} ${effectiveText}`
      : params.media.fallbackText
    : effectiveText;

  const channelRef = doc(db, 'channels', params.channelId);
  const postRef = params.postId
    ? doc(db, 'channels', params.channelId, 'posts', params.postId)
    : doc(collection(db, 'channels', params.channelId, 'posts'));
  const path = `channels/${params.channelId}/posts/${postRef.id}`;

  const commitWithMeta = async (channelData: {
    isVip?: unknown;
    creatorId?: unknown;
    vipMemberIds?: unknown;
    messageSeq?: unknown;
  }) => {
    const isVip = Boolean(channelData.isVip);

    const batch = writeBatch(db);
    const postPayload: Record<string, unknown> = {
      channelId: params.channelId,
      authorId: params.authorId,
      authorName: params.authorName.trim().slice(0, 80) || 'Member',
      text: effectiveText,
      visibility: isVip ? 'vip' : 'public',
      createdAt: serverTimestamp(),
    };

    if (isVip) {
      const rawVip = channelData.vipMemberIds;
      const existingVip = Array.isArray(rawVip)
        ? rawVip.filter((id): id is string => typeof id === 'string')
        : [];
      const creatorId =
        typeof channelData.creatorId === 'string' && channelData.creatorId
          ? [channelData.creatorId]
          : [];
      postPayload.visibleTo = Array.from(
        new Set([params.authorId, ...creatorId, ...existingVip]),
      ).slice(0, 50);
    }

    if (params.voice) {
      postPayload.messageType = 'voice';
      postPayload.audioData = params.voice.audioData;
      postPayload.audioDuration = Math.max(
        0,
        Math.min(120, Math.round(params.voice.duration)),
      );
    } else if (params.media) {
      applyChatMediaFields(postPayload, params.media, 1200);
    }
    const nextSeq = Math.max(0, Number(channelData.messageSeq ?? 0)) + 1;
    const readStateRef = doc(
      db,
      'users',
      params.authorId,
      'readStates',
      `channel_${params.channelId}`,
    );

    batch.set(postRef, postPayload);
    batch.update(channelRef, {
      lastMessage: isVip
        ? 'VIP Broadcast · Membobin VIP kaɗai'
        : channelPreview.slice(0, 1000),
      messageSeq: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.set(readStateRef, {
      userId: params.authorId,
      roomId: `channel_${params.channelId}`,
      lastReadSeq: nextSeq,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  };

  try {
    if (params.knownChannelMeta) {
      try {
        await commitWithMeta(params.knownChannelMeta);
        return;
      } catch (fastErr) {
        const code = (fastErr as { code?: string })?.code ?? '';
        if (code !== 'permission-denied') {
          throw fastErr;
        }
      }
    }

    const channelSnap = await retryOnOffline(() => getDoc(channelRef));
    if (!channelSnap.exists()) return;
    await commitWithMeta(channelSnap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface SponsoredAdMediaAttachment {
  mediaId?: string;
  mediaUrl?: string;
  mediaType: 'image' | 'video';
  mediaMimeType?: string;
  mediaPoster?: string;
  mediaDuration?: number;
  mediaWidth?: number;
  mediaHeight?: number;
}

export async function createSponsoredPost(params: {
  authorId: string;
  businessName: string;
  headline: string;
  text: string;
  ctaLabel: string;
  actionUrl: string;
  media?: SponsoredAdMediaAttachment;
}): Promise<string> {
  const cleanBiz = params.businessName.trim().slice(0, 80);
  const cleanHeadline = params.headline.trim().slice(0, 120);
  const cleanText = params.text.trim().slice(0, 2000);
  const cleanCta = params.ctaLabel.trim().slice(0, 40) || 'Duba Yanzu';
  const cleanUrl = params.actionUrl.trim().slice(0, 512);

  if (!cleanBiz || !cleanHeadline || !cleanText) {
    throw new Error('Business name, headline, and details are required.');
  }
  if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
    throw new Error('Action URL must start with https:// or http://');
  }

  const adRef = doc(collection(db, 'sponsored_posts'));
  const path = `sponsored_posts/${adRef.id}`;
  const payload: Record<string, unknown> = {
    authorId: params.authorId,
    businessName: cleanBiz,
    headline: cleanHeadline,
    text: cleanText,
    ctaLabel: cleanCta,
    actionUrl: cleanUrl,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const hasMediaId = Boolean(params.media?.mediaId?.trim());
  const hasMediaUrl = Boolean(
    params.media?.mediaUrl && /^https:\/\//i.test(params.media.mediaUrl),
  );

  if (params.media && (hasMediaId || hasMediaUrl)) {
    if (hasMediaId && params.media.mediaId) {
      payload.mediaId = params.media.mediaId.trim();
    }
    if (hasMediaUrl && params.media.mediaUrl) {
      payload.mediaUrl = params.media.mediaUrl.trim().slice(0, 1024);
    }
    payload.mediaType = params.media.mediaType;
    if (params.media.mediaMimeType) {
      payload.mediaMimeType = params.media.mediaMimeType.slice(0, 80);
    }
    if (
      params.media.mediaPoster &&
      params.media.mediaPoster.length <= 120000
    ) {
      payload.mediaPoster = params.media.mediaPoster;
    }
    if (typeof params.media.mediaDuration === 'number') {
      payload.mediaDuration = Math.max(
        0,
        Math.min(1200, Math.round(params.media.mediaDuration)),
      );
    }
    if (
      typeof params.media.mediaWidth === 'number' &&
      params.media.mediaWidth >= 1
    ) {
      payload.mediaWidth = Math.min(
        4096,
        Math.round(params.media.mediaWidth),
      );
    }
    if (
      typeof params.media.mediaHeight === 'number' &&
      params.media.mediaHeight >= 1
    ) {
      payload.mediaHeight = Math.min(
        4096,
        Math.round(params.media.mediaHeight),
      );
    }
  }

  try {
    await setDoc(adRef, payload);
    return adRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleSponsoredPostStatus(params: {
  adId: string;
  nextStatus: 'active' | 'paused';
}): Promise<void> {
  const path = `sponsored_posts/${params.adId}`;
  try {
    await updateDoc(doc(db, 'sponsored_posts', params.adId), {
      status: params.nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSponsoredPost(
  adId: string,
  mediaId?: string,
): Promise<void> {
  const path = `sponsored_posts/${adId}`;
  try {
    await deleteDoc(doc(db, 'sponsored_posts', adId));
    if (mediaId) {
      void deletePostMediaBestEffort(mediaId);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createFirestoreCallSession(params: {
  callerId: string;
  callerName: string;
  calleeId: string;
  calleeName: string;
  callType: CallType;
  offerSdp: string;
}): Promise<string> {
  const callRef = doc(collection(db, 'calls'));
  const path = `calls/${callRef.id}`;
  try {
    await setDoc(callRef, {
      callerId: params.callerId,
      callerName: params.callerName.trim().slice(0, 80) || 'Member',
      calleeId: params.calleeId,
      calleeName: params.calleeName.trim().slice(0, 80) || 'Member',
      callType: params.callType,
      status: 'ringing',
      offerSdp: params.offerSdp.slice(0, 20000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return callRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function answerFirestoreCallSession(params: {
  callId: string;
  answerSdp: string;
}): Promise<void> {
  const path = `calls/${params.callId}`;
  try {
    await updateDoc(doc(db, 'calls', params.callId), {
      answerSdp: params.answerSdp.slice(0, 20000),
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFirestoreCallStatus(params: {
  callId: string;
  status: 'ended' | 'declined';
}): Promise<void> {
  const path = `calls/${params.callId}`;
  try {
    await updateDoc(doc(db, 'calls', params.callId), {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // Ignore permission error if the call already transitioned to terminal state ('ended'/'declined')
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission')) return;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addFirestoreCallCandidate(params: {
  callId: string;
  role: 'caller' | 'callee';
  senderId: string;
  recipientId: string;
  candidate: string;
  sdpMid: string;
  sdpMLineIndex: number;
}): Promise<void> {
  const sub = params.role === 'caller' ? 'callerCandidates' : 'calleeCandidates';
  const candRef = doc(collection(db, 'calls', params.callId, sub));
  const path = `calls/${params.callId}/${sub}/${candRef.id}`;
  try {
    await setDoc(candRef, {
      senderId: params.senderId,
      recipientId: params.recipientId,
      candidate: params.candidate.slice(0, 2000),
      sdpMid: params.sdpMid.slice(0, 64),
      sdpMLineIndex: Math.max(0, Math.min(32, Math.round(params.sdpMLineIndex))),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinFirestoreGroupByInvite(params: {
  groupId: string;
  userId: string;
}): Promise<{ name: string; alreadyMember: boolean; full: boolean }> {
  const cleanGroupId = params.groupId.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanGroupId)) {
    throw new Error('Invalid group invite link.');
  }
  const groupRef = doc(db, 'groups', cleanGroupId);
  const path = `groups/${cleanGroupId}`;
  try {
    const snap = await retryOnOffline(() => getDoc(groupRef));
    if (!snap.exists()) {
      throw new Error('Group not found.');
    }
    const data = snap.data();
    const name = String(data.name ?? 'Group');
    const rawMembers = Array.isArray(data.memberIds)
      ? data.memberIds.filter((id): id is string => typeof id === 'string')
      : [];
    if (rawMembers.includes(params.userId)) {
      return { name, alreadyMember: true, full: false };
    }
    if (rawMembers.length >= 50) {
      return { name, alreadyMember: false, full: true };
    }
    const nextMembers = [...rawMembers, params.userId];
    await updateDoc(groupRef, {
      memberIds: nextMembers,
      updatedAt: serverTimestamp(),
    });
    return { name, alreadyMember: false, full: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resolveChannelInvite(params: {
  channelId: string;
  userId: string;
}): Promise<{ name: string; isVip: boolean; isOwner: boolean }> {
  const cleanChannelId = params.channelId.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanChannelId)) {
    throw new Error('Invalid channel invite link.');
  }
  const channelRef = doc(db, 'channels', cleanChannelId);
  const followerRef = doc(
    db,
    'channels',
    cleanChannelId,
    'followers',
    params.userId,
  );
  const path = `channels/${cleanChannelId}`;
  try {
    const snap = await retryOnOffline(() => getDoc(channelRef));
    if (!snap.exists()) {
      throw new Error('Channel not found.');
    }
    const data = snap.data();
    const name = String(data.name ?? 'Channel');
    const isVip = Boolean(data.isVip);
    const isOwner = String(data.creatorId ?? '') === params.userId;

    if (!isVip && !isOwner) {
      const followSnap = await retryOnOffline(() => getDoc(followerRef));
      if (!followSnap.exists()) {
        const batch = writeBatch(db);
        batch.set(followerRef, {
          userId: params.userId,
          createdAt: serverTimestamp(),
        });
        batch.update(channelRef, { followersCount: increment(1) });
        await batch.commit();
      }
    }

    return { name, isVip, isOwner };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserDataWallet(
  userId: string,
  onUpdate: (wallet: DataWalletSummary | null) => void,
): () => void {
  const walletRef = doc(db, 'dataWallets', userId);
  return onSnapshot(
    walletRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const data = snap.data();
      const { label, ms } = formatFirestoreTime(data.updatedAt);
      onUpdate({
        userId,
        balanceNgn: Math.max(0, Math.round(Number(data.balanceNgn ?? 0))),
        totalFundedNgn: Math.max(0, Math.round(Number(data.totalFundedNgn ?? 0))),
        totalSpentNgn: Math.max(0, Math.round(Number(data.totalSpentNgn ?? 0))),
        lastTransactionId:
          typeof data.lastTransactionId === 'string'
            ? data.lastTransactionId
            : undefined,
        updatedAt: label,
        updatedAtMs: ms,
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, `dataWallets/${userId}`);
    },
  );
}

export function subscribeUserDataTransactions(
  userId: string,
  onUpdate: (items: DataTransactionItem[]) => void,
): () => void {
  const txQuery = query(
    collection(db, 'dataTransactions'),
    where('userId', '==', userId),
  );
  return onSnapshot(
    txQuery,
    (snap) => {
      const list: DataTransactionItem[] = snap.docs.map((d) => {
        const data = d.data();
        const { label, ms } = formatFirestoreTime(data.createdAt);
        const type = data.type === 'topup' ? 'topup' : 'purchase';
        const paymentMethod =
          data.paymentMethod === 'paystack'
            ? 'paystack'
            : data.paymentMethod === 'smeplug_direct'
              ? 'smeplug_direct'
              : 'wallet';
        const status =
          data.status === 'processing'
            ? 'processing'
            : data.status === 'failed'
              ? 'failed'
              : 'success';
        return {
          id: d.id,
          reference: String(data.reference ?? d.id),
          userId: String(data.userId ?? userId),
          type,
          networkId:
            typeof data.networkId === 'string' ? data.networkId : undefined,
          networkName:
            typeof data.networkName === 'string' ? data.networkName : undefined,
          planId: typeof data.planId === 'string' ? data.planId : undefined,
          planName:
            typeof data.planName === 'string' ? data.planName : undefined,
          validity:
            typeof data.validity === 'string' ? data.validity : undefined,
          phone: typeof data.phone === 'string' ? data.phone : undefined,
          amountNgn: Math.max(1, Math.round(Number(data.amountNgn ?? 1))),
          paymentMethod,
          paystackReference:
            typeof data.paystackReference === 'string'
              ? data.paystackReference
              : undefined,
          providerReference:
            typeof data.providerReference === 'string'
              ? data.providerReference
              : undefined,
          status,
          note: typeof data.note === 'string' ? data.note : undefined,
          createdAt: label,
          createdAtMs: ms,
        };
      });
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list.slice(0, 60));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'dataTransactions');
    },
  );
}

export async function recordDataWalletTopup(params: {
  userId: string;
  amountNgn: number;
  paystackReference: string;
}): Promise<string> {
  const safeAmount = Math.max(100, Math.round(params.amountNgn));
  const cleanPaystackRef = params.paystackReference.trim().slice(0, 128);
  const safeRefId = cleanPaystackRef.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 118);
  const txId =
    safeRefId.length >= 4
      ? `TOPUP_${safeRefId}`
      : `WC_TOPUP_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`.replace(
          /[^a-zA-Z0-9_-]/g,
          '',
        );
  const txRef = doc(db, 'dataTransactions', txId);
  const walletRef = doc(db, 'dataWallets', params.userId);
  const path = `dataWallets/${params.userId}`;

  try {
    let existingWallet;
    try {
      existingWallet = await getDocFromServer(walletRef);
    } catch {
      existingWallet = await retryOnOffline(() => getDoc(walletRef));
    }
    const batch = writeBatch(db);

    batch.set(txRef, {
      reference: txId,
      userId: params.userId,
      type: 'topup',
      amountNgn: safeAmount,
      paymentMethod: 'paystack',
      paystackReference: cleanPaystackRef,
      status: 'success',
      note: 'Wallet top-up via Paystack',
      createdAt: serverTimestamp(),
    });

    if (existingWallet.exists()) {
      const prev = existingWallet.data();
      const prevBalance = Math.max(0, Math.round(Number(prev.balanceNgn ?? 0)));
      const prevFunded = Math.max(0, Math.round(Number(prev.totalFundedNgn ?? 0)));
      const prevSpent = Math.max(0, Math.round(Number(prev.totalSpentNgn ?? 0)));
      batch.update(walletRef, {
        balanceNgn: prevBalance + safeAmount,
        totalFundedNgn: prevFunded + safeAmount,
        totalSpentNgn: prevSpent,
        lastTransactionId: txId,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(walletRef, {
        userId: params.userId,
        balanceNgn: safeAmount,
        totalFundedNgn: safeAmount,
        totalSpentNgn: 0,
        lastTransactionId: txId,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return txId;
  } catch (error) {
    try {
      const existingTx = await getDoc(txRef);
      if (existingTx.exists()) {
        throw new Error(
          'This Paystack payment reference has already been credited to your Data Wallet.',
        );
      }
    } catch (dupErr) {
      if (
        dupErr instanceof Error &&
        dupErr.message.includes('already been credited')
      ) {
        throw dupErr;
      }
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordDataPurchaseTransaction(params: {
  userId: string;
  reference: string;
  providerReference?: string;
  networkId: string;
  networkName: string;
  planId: string;
  planName: string;
  validity: string;
  phone: string;
  amountNgn: number;
  paymentMethod: 'wallet' | 'paystack' | 'smeplug_direct';
  paystackReference?: string;
  status: 'success' | 'processing' | 'failed';
  note?: string;
}): Promise<void> {
  const safeAmount = Math.max(1, Math.round(params.amountNgn));
  const cleanRef = params.reference
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  const txId =
    cleanRef.length >= 4
      ? cleanRef
      : `WC_DATA_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const txRef = doc(db, 'dataTransactions', txId);
  const walletRef = doc(db, 'dataWallets', params.userId);
  const path = `dataTransactions/${txId}`;

  try {
    const batch = writeBatch(db);
    const txDoc: Record<string, unknown> = {
      reference: txId,
      userId: params.userId,
      type: 'purchase',
      networkId: params.networkId.slice(0, 20),
      networkName: params.networkName.slice(0, 40),
      planId: params.planId.slice(0, 64),
      planName: params.planName.slice(0, 100),
      validity: params.validity.slice(0, 60),
      phone: params.phone.slice(0, 20),
      amountNgn: safeAmount,
      paymentMethod: params.paymentMethod,
      status: params.status,
      createdAt: serverTimestamp(),
    };

    if (params.providerReference?.trim()) {
      txDoc.providerReference = params.providerReference.trim().slice(0, 128);
    }
    if (params.paystackReference?.trim()) {
      txDoc.paystackReference = params.paystackReference.trim().slice(0, 128);
    }
    if (params.note?.trim()) {
      txDoc.note = params.note.trim().slice(0, 240);
    }

    batch.set(txRef, txDoc);

    if (
      params.paymentMethod === 'wallet' &&
      (params.status === 'success' || params.status === 'processing')
    ) {
      let existingWallet;
      try {
        existingWallet = await getDocFromServer(walletRef);
      } catch {
        existingWallet = await retryOnOffline(() => getDoc(walletRef));
      }
      if (!existingWallet.exists()) {
        throw new Error('Data wallet does not have sufficient balance.');
      }
      const prev = existingWallet.data();
      const prevBalance = Math.max(0, Math.round(Number(prev.balanceNgn ?? 0)));
      const prevFunded = Math.max(0, Math.round(Number(prev.totalFundedNgn ?? 0)));
      const prevSpent = Math.max(0, Math.round(Number(prev.totalSpentNgn ?? 0)));
      if (prevBalance < safeAmount) {
        throw new Error('Insufficient data wallet balance.');
      }
      batch.update(walletRef, {
        balanceNgn: prevBalance - safeAmount,
        totalFundedNgn: prevFunded,
        totalSpentNgn: prevSpent + safeAmount,
        lastTransactionId: txId,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    if (
      error instanceof Error &&
      /wallet balance|sufficient balance/i.test(error.message)
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function debitDataWalletForPurchase(params: {
  userId: string;
  reference: string;
  networkId: string;
  networkName: string;
  planId: string;
  planName: string;
  validity: string;
  phone: string;
  amountNgn: number;
  note?: string;
}): Promise<string> {
  const safeAmount = Math.max(1, Math.round(params.amountNgn));
  const cleanRef = params.reference
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  const txId =
    cleanRef.length >= 4
      ? cleanRef
      : `WC_VTU_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const txRef = doc(db, 'dataTransactions', txId);
  const walletRef = doc(db, 'dataWallets', params.userId);
  const path = `dataWallets/${params.userId}`;

  try {
    await runTransaction(db, async (transaction) => {
      const walletSnap = await transaction.get(walletRef);
      if (!walletSnap.exists()) {
        throw new Error('Your wallet balance is ₦0. Please fund your wallet first.');
      }
      const prev = walletSnap.data();
      const prevBalance = Math.max(0, Math.round(Number(prev.balanceNgn ?? 0)));
      const prevFunded = Math.max(0, Math.round(Number(prev.totalFundedNgn ?? 0)));
      const prevSpent = Math.max(0, Math.round(Number(prev.totalSpentNgn ?? 0)));

      if (prevBalance < safeAmount) {
        throw new Error(
          `Insufficient wallet balance (₦${prevBalance.toLocaleString('en-NG')} available, ₦${safeAmount.toLocaleString('en-NG')} required).`,
        );
      }

      const txDoc: Record<string, unknown> = {
        reference: txId,
        userId: params.userId,
        type: 'purchase',
        networkId: params.networkId.slice(0, 20),
        networkName: params.networkName.slice(0, 40),
        planId: params.planId.slice(0, 64),
        planName: params.planName.slice(0, 100),
        validity: params.validity.slice(0, 60),
        phone: params.phone.slice(0, 20),
        amountNgn: safeAmount,
        paymentMethod: 'wallet',
        status: 'processing',
        note: (params.note || 'Wallet debited; processing delivery').slice(0, 240),
        createdAt: serverTimestamp(),
      };

      transaction.set(txRef, txDoc);
      transaction.update(walletRef, {
        balanceNgn: prevBalance - safeAmount,
        totalFundedNgn: prevFunded,
        totalSpentNgn: prevSpent + safeAmount,
        lastTransactionId: txId,
        updatedAt: serverTimestamp(),
      });
    });

    return txId;
  } catch (error) {
    if (
      error instanceof Error &&
      /wallet balance|insufficient wallet/i.test(error.message)
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function finalizeDataPurchaseTransaction(params: {
  reference: string;
  providerReference?: string;
  note?: string;
}): Promise<void> {
  const cleanRef = params.reference
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  if (cleanRef.length < 4) return;
  const txRef = doc(db, 'dataTransactions', cleanRef);
  try {
    const updatePayload: Record<string, unknown> = {
      status: 'success',
    };
    if (params.providerReference?.trim()) {
      updatePayload.providerReference = params.providerReference
        .trim()
        .slice(0, 128);
    }
    if (params.note?.trim()) {
      updatePayload.note = params.note.trim().slice(0, 240);
    }
    await updateDoc(txRef, updatePayload);
  } catch {
    // Non-blocking: wallet balance was already deducted atomically
  }
}

export async function refundFailedDataPurchase(params: {
  userId: string;
  reference: string;
  reason?: string;
}): Promise<boolean> {
  const cleanRef = params.reference
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  if (cleanRef.length < 4) return false;

  const txRef = doc(db, 'dataTransactions', cleanRef);
  const walletRef = doc(db, 'dataWallets', params.userId);
  const cleanReason = (
    params.reason?.trim() || 'Provider failed — amount automatically refunded to wallet'
  ).slice(0, 240);

  try {
    let refunded = false;
    await runTransaction(db, async (transaction) => {
      const txSnap = await transaction.get(txRef);
      const walletSnap = await transaction.get(walletRef);
      if (!txSnap.exists() || !walletSnap.exists()) return;

      const txData = txSnap.data();
      if (
        txData.userId !== params.userId ||
        txData.type !== 'purchase' ||
        txData.paymentMethod !== 'wallet' ||
        txData.status !== 'processing'
      ) {
        return;
      }

      const refundAmount = Math.max(1, Math.round(Number(txData.amountNgn ?? 0)));
      const prev = walletSnap.data();
      const prevBalance = Math.max(0, Math.round(Number(prev.balanceNgn ?? 0)));
      const prevFunded = Math.max(0, Math.round(Number(prev.totalFundedNgn ?? 0)));
      const prevSpent = Math.max(0, Math.round(Number(prev.totalSpentNgn ?? 0)));

      transaction.update(txRef, {
        status: 'failed',
        note: cleanReason,
      });
      transaction.update(walletRef, {
        balanceNgn: prevBalance + refundAmount,
        totalFundedNgn: prevFunded,
        totalSpentNgn: Math.max(0, prevSpent - refundAmount),
        lastTransactionId: cleanRef,
        updatedAt: serverTimestamp(),
      });
      refunded = true;
    });
    return refunded;
  } catch {
    return false;
  }
}

export function getDirectThreadId(uid1: string, uid2: string): string {
  return uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`;
}

export function computeDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function formatDistanceLabel(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '0 m';
  if (meters < 1000) return `${Math.round(meters)} m`;
  if (meters < 10000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters / 1000)} km`;
}

export async function upsertChatLiveLocation(params: {
  userId: string;
  peerId: string;
  lat: number;
  lng: number;
  accuracyMeters: number;
  heading?: number | null;
  expiresAtMs: number;
}): Promise<void> {
  const { userId, peerId, lat, lng, accuracyMeters, heading, expiresAtMs } =
    params;
  if (!userId || !peerId || userId === peerId) return;
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return;
  }

  const threadId = getDirectThreadId(userId, peerId);
  const path = `chats/${threadId}/liveLocations/${userId}`;
  const safeExpiresAtMs = Math.max(Date.now() + 60_000, expiresAtMs);
  const payload: Record<string, unknown> = {
    userId,
    peerId,
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    accuracyMeters: Math.max(
      0,
      Math.min(100000, Math.round(Number.isFinite(accuracyMeters) ? accuracyMeters : 0)),
    ),
    active: true,
    expiresAt: Timestamp.fromMillis(safeExpiresAtMs),
    updatedAt: serverTimestamp(),
  };

  if (
    typeof heading === 'number' &&
    Number.isFinite(heading) &&
    heading >= 0 &&
    heading <= 360
  ) {
    payload.heading = Number(heading.toFixed(1));
  }

  try {
    await setDoc(doc(db, 'chats', threadId, 'liveLocations', userId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function stopChatLiveLocation(params: {
  userId: string;
  peerId: string;
}): Promise<void> {
  const { userId, peerId } = params;
  if (!userId || !peerId || userId === peerId) return;
  const threadId = getDirectThreadId(userId, peerId);
  const path = `chats/${threadId}/liveLocations/${userId}`;
  try {
    await deleteDoc(doc(db, 'chats', threadId, 'liveLocations', userId));
  } catch (error) {
    const code = (error as { code?: string })?.code ?? '';
    if (code === 'not-found') return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeDirectLiveLocation(params: {
  threadId: string;
  targetUserId: string;
  onData: (location: ChatLiveLocation | null) => void;
}): () => void {
  const { threadId, targetUserId, onData } = params;
  if (!threadId || !targetUserId) {
    onData(null);
    return () => {};
  }
  const path = `chats/${threadId}/liveLocations/${targetUserId}`;
  return onSnapshot(
    doc(db, 'chats', threadId, 'liveLocations', targetUserId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      const lat = Number(d.lat);
      const lng = Number(d.lng);
      const active = Boolean(d.active);
      const expiresAtMs =
        d.expiresAt instanceof Timestamp ? d.expiresAt.toMillis() : 0;
      const updatedAtMs =
        d.updatedAt instanceof Timestamp
          ? d.updatedAt.toMillis()
          : Date.now();
      if (
        !active ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        (expiresAtMs > 0 && expiresAtMs <= Date.now())
      ) {
        onData(null);
        return;
      }
      onData({
        userId: String(d.userId || targetUserId),
        peerId: String(d.peerId || ''),
        lat,
        lng,
        accuracyMeters: Number(d.accuracyMeters ?? 0),
        heading:
          typeof d.heading === 'number' && Number.isFinite(d.heading)
            ? d.heading
            : undefined,
        active: true,
        expiresAtMs,
        updatedAtMs,
      });
    },
    (error) => {
      const code = (error as { code?: string })?.code ?? '';
      if (code === 'permission-denied') {
        onData(null);
        return;
      }
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}
