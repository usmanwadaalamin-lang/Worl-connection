import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeDistanceMeters,
  stopChatLiveLocation,
  upsertChatLiveLocation,
} from './firestoreSocial';
import { Translations } from './i18n';
import { LiveShareDurationMinutes } from '../types/social';

export interface ActiveLiveShareSession {
  peerId: string;
  peerName: string;
  expiresAtMs: number;
  durationMinutes: LiveShareDurationMinutes;
}

interface UseChatLiveLocationParams {
  currentUserId: string;
  confirmedFriendIds: Set<string>;
  t: Translations;
  onToast: (msg: string) => void;
}

const MIN_UPDATE_INTERVAL_MS = 6000;
const MIN_MOVEMENT_METERS = 10;

export function useChatLiveLocation({
  currentUserId,
  confirmedFriendIds,
  t,
  onToast,
}: UseChatLiveLocationParams) {
  const [activeShare, setActiveShare] = useState<ActiveLiveShareSession | null>(
    null,
  );
  const [startingPeerId, setStartingPeerId] = useState<string | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const lastSyncRef = useRef<{
    lat: number;
    lng: number;
    ts: number;
  } | null>(null);
  const activeShareRef = useRef<ActiveLiveShareSession | null>(null);
  const tRef = useRef(t);
  tRef.current = t;
  activeShareRef.current = activeShare;

  const clearGeoWatch = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    lastSyncRef.current = null;
  }, []);

  const stopSharing = useCallback(
    async (opts?: { silent?: boolean }) => {
      const prev = activeShareRef.current;
      clearGeoWatch();
      setActiveShare(null);
      setStartingPeerId(null);
      setGeoError(null);
      if (prev && currentUserId) {
        try {
          await stopChatLiveLocation({
            userId: currentUserId,
            peerId: prev.peerId,
          });
        } catch {
          // Best-effort cleanup
        }
        if (!opts?.silent) {
          onToast(tRef.current.liveMapShareStoppedToast);
        }
      }
    },
    [clearGeoWatch, currentUserId, onToast],
  );

  const mapGeoErrorToText = useCallback((err: GeolocationPositionError) => {
    if (err.code === err.PERMISSION_DENIED) {
      return tRef.current.liveMapGeoDeniedErr;
    }
    return tRef.current.liveMapGeoUnavailableErr;
  }, []);

  const startSharing = useCallback(
    async (
      peerId: string,
      peerName: string,
      durationMinutes: LiveShareDurationMinutes = 60,
    ): Promise<boolean> => {
      if (!currentUserId || !peerId || currentUserId === peerId) return false;
      if (!confirmedFriendIds.has(peerId)) {
        onToast(tRef.current.friendsOnlyLockedTitle);
        return false;
      }
      if (
        typeof navigator === 'undefined' ||
        !('geolocation' in navigator)
      ) {
        const msg = tRef.current.liveMapGeoUnsupportedErr;
        setGeoError(msg);
        onToast(msg);
        return false;
      }

      setGeoError(null);
      setStartingPeerId(peerId);

      // If already sharing with a different friend, cleanly stop previous doc first
      const prev = activeShareRef.current;
      if (prev && prev.peerId !== peerId) {
        clearGeoWatch();
        await stopChatLiveLocation({
          userId: currentUserId,
          peerId: prev.peerId,
        }).catch(() => {});
      }

      const expiresAtMs = Date.now() + durationMinutes * 60 * 1000;

      return await new Promise<boolean>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            try {
              await upsertChatLiveLocation({
                userId: currentUserId,
                peerId,
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                accuracyMeters: pos.coords.accuracy,
                heading: pos.coords.heading,
                expiresAtMs,
              });
              lastSyncRef.current = {
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                ts: Date.now(),
              };
              setActiveShare({
                peerId,
                peerName,
                expiresAtMs,
                durationMinutes,
              });
              setStartingPeerId(null);
              onToast(tRef.current.liveMapShareStartedToast);
              resolve(true);
            } catch {
              setStartingPeerId(null);
              const msg = tRef.current.liveMapGeoUnavailableErr;
              setGeoError(msg);
              onToast(msg);
              resolve(false);
            }
          },
          (err) => {
            setStartingPeerId(null);
            const msg = mapGeoErrorToText(err);
            setGeoError(msg);
            onToast(msg);
            resolve(false);
          },
          {
            enableHighAccuracy: true,
            maximumAge: 5000,
            timeout: 15000,
          },
        );
      });
    },
    [
      clearGeoWatch,
      confirmedFriendIds,
      currentUserId,
      mapGeoErrorToText,
      onToast,
    ],
  );

  const refreshNow = useCallback(async () => {
    const cur = activeShareRef.current;
    if (
      !cur ||
      !currentUserId ||
      typeof navigator === 'undefined' ||
      !('geolocation' in navigator)
    ) {
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        lastSyncRef.current = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          ts: Date.now(),
        };
        void upsertChatLiveLocation({
          userId: currentUserId,
          peerId: cur.peerId,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
          heading: pos.coords.heading,
          expiresAtMs: cur.expiresAtMs,
        }).catch(() => {});
      },
      (err) => {
        setGeoError(mapGeoErrorToText(err));
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 12000,
      },
    );
  }, [currentUserId, mapGeoErrorToText]);

  // Continuous live GPS watcher while activeShare is enabled
  useEffect(() => {
    if (!activeShare || !currentUserId) {
      clearGeoWatch();
      return;
    }
    if (!confirmedFriendIds.has(activeShare.peerId)) {
      void stopSharing({ silent: true });
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !('geolocation' in navigator)
    ) {
      return;
    }

    const session = activeShare;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (Date.now() >= session.expiresAtMs) {
          void stopSharing({ silent: true });
          return;
        }
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const now = Date.now();
        const prev = lastSyncRef.current;
        const elapsed = prev ? now - prev.ts : Infinity;
        const moved = prev
          ? computeDistanceMeters(prev.lat, prev.lng, lat, lng)
          : Infinity;

        if (elapsed >= MIN_UPDATE_INTERVAL_MS || moved >= MIN_MOVEMENT_METERS) {
          lastSyncRef.current = { lat, lng, ts: now };
          void upsertChatLiveLocation({
            userId: currentUserId,
            peerId: session.peerId,
            lat,
            lng,
            accuracyMeters: pos.coords.accuracy,
            heading: pos.coords.heading,
            expiresAtMs: session.expiresAtMs,
          }).catch(() => {});
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError(tRef.current.liveMapGeoDeniedErr);
          void stopSharing({ silent: true });
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 4000,
        timeout: 15000,
      },
    );
    watchIdRef.current = watchId;

    const expiryCheck = window.setInterval(() => {
      if (Date.now() >= session.expiresAtMs) {
        void stopSharing();
      }
    }, 5000);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      if (watchIdRef.current === watchId) {
        watchIdRef.current = null;
      }
      window.clearInterval(expiryCheck);
    };
  }, [
    activeShare,
    clearGeoWatch,
    confirmedFriendIds,
    currentUserId,
    stopSharing,
  ]);

  // Stop sharing cleanly on sign-out
  useEffect(() => {
    if (!currentUserId && activeShareRef.current) {
      clearGeoWatch();
      setActiveShare(null);
    }
  }, [clearGeoWatch, currentUserId]);

  return {
    activeShare,
    startingPeerId,
    geoError,
    clearGeoError: () => setGeoError(null),
    startSharing,
    stopSharing,
    refreshNow,
  };
}
