import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Crosshair,
  ExternalLink,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldCheck,
  Square,
  Users,
  X,
} from 'lucide-react';
import {
  ChatLiveLocation,
  LiveShareDurationMinutes,
  UserProfile,
} from '../types/social';
import { computeDistanceMeters, formatDistanceLabel } from '../lib/firestoreSocial';
import { Language, Translations } from '../lib/i18n';
import { useBackHandler } from '../lib/backNavigation';
import { Avatar } from './Avatar';

interface LiveChatLocationModalProps {
  isOpen: boolean;
  peer: UserProfile;
  currentUser: UserProfile;
  partnerLocation: ChatLiveLocation | null;
  myLocation: ChatLiveLocation | null;
  isSharingWithPeer: boolean;
  isStartingShare: boolean;
  geoError: string | null;
  language: Language;
  t: Translations;
  onClose: () => void;
  onStartSharing: (durationMinutes: LiveShareDurationMinutes) => void;
  onStopSharing: () => void;
  onRefreshGps: () => void;
}

const DEFAULT_FALLBACK_CENTER = { lat: 9.082, lng: 8.6753 }; // Nigeria overview when neither user has coordinates yet
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

function getMapsApiKey(): string {
  const env = (import.meta as unknown as { env?: Record<string, unknown> }).env;
  return String(env?.VITE_GOOGLE_MAPS_API_KEY || '').trim();
}

function formatAgeLabel(updatedAtMs: number, nowMs: number, justNow: string): string {
  const diffSec = Math.max(0, Math.floor((nowMs - updatedAtMs) / 1000));
  if (diffSec < 12) return justNow;
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h`;
}

function formatRemainingTime(expiresAtMs: number, nowMs: number): string {
  const remSec = Math.max(0, Math.floor((expiresAtMs - nowMs) / 1000));
  const mins = Math.ceil(remSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const leftMins = mins % 60;
  return leftMins > 0 ? `${hrs}h ${leftMins}m` : `${hrs}h`;
}

interface InnerLiveMapProps {
  peer: UserProfile;
  currentUser: UserProfile;
  partnerLocation: ChatLiveLocation | null;
  myLocation: ChatLiveLocation | null;
  isDarkMode: boolean;
  nowMs: number;
  t: Translations;
}

function InnerLiveMap({
  peer,
  currentUser,
  partnerLocation,
  myLocation,
  isDarkMode,
  nowMs,
  t,
}: InnerLiveMapProps) {
  const apiStatus = useApiLoadingStatus();
  const map = useMap();

  const [partnerMarkerRef, partnerMarker] = useAdvancedMarkerRef();
  const [myMarkerRef, myMarker] = useAdvancedMarkerRef();
  const [selectedInfo, setSelectedInfo] = useState<'partner' | 'me' | null>(
    null,
  );
  const hasAutoCenteredOnPartnerRef = useRef(false);

  const partnerLat = partnerLocation?.lat ?? null;
  const partnerLng = partnerLocation?.lng ?? null;
  const myLat = myLocation?.lat ?? null;
  const myLng = myLocation?.lng ?? null;

  // One-time gentle pan when partner first comes online with live coordinates
  useEffect(() => {
    if (!map) return;
    if (partnerLat !== null && partnerLng !== null) {
      if (!hasAutoCenteredOnPartnerRef.current) {
        hasAutoCenteredOnPartnerRef.current = true;
        if (
          myLat !== null &&
          myLng !== null &&
          (Math.abs(partnerLat - myLat) > 0.0005 ||
            Math.abs(partnerLng - myLng) > 0.0005)
        ) {
          map.fitBounds(
            {
              north: Math.max(partnerLat, myLat),
              south: Math.min(partnerLat, myLat),
              east: Math.max(partnerLng, myLng),
              west: Math.min(partnerLng, myLng),
            },
            64,
          );
        } else {
          map.panTo({ lat: partnerLat, lng: partnerLng });
          map.setZoom(15);
        }
      }
    } else {
      hasAutoCenteredOnPartnerRef.current = false;
    }
  }, [map, partnerLat, partnerLng, myLat, myLng]);

  const initialCenter = useMemo(() => {
    if (partnerLocation) {
      return { lat: partnerLocation.lat, lng: partnerLocation.lng };
    }
    if (myLocation) {
      return { lat: myLocation.lat, lng: myLocation.lng };
    }
    return DEFAULT_FALLBACK_CENTER;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const initialZoom = partnerLocation || myLocation ? 15 : 5;

  const focusPartner = () => {
    if (!map || !partnerLocation) return;
    map.panTo({ lat: partnerLocation.lat, lng: partnerLocation.lng });
    if ((map.getZoom() ?? 0) < 15) {
      map.setZoom(15);
    }
    setSelectedInfo('partner');
  };

  const fitBothPins = () => {
    if (!map || !partnerLocation || !myLocation) {
      return;
    }
    if (
      Math.abs(partnerLocation.lat - myLocation.lat) <= 0.0005 &&
      Math.abs(partnerLocation.lng - myLocation.lng) <= 0.0005
    ) {
      map.panTo({ lat: partnerLocation.lat, lng: partnerLocation.lng });
      map.setZoom(16);
      return;
    }
    map.fitBounds(
      {
        north: Math.max(partnerLocation.lat, myLocation.lat),
        south: Math.min(partnerLocation.lat, myLocation.lat),
        east: Math.max(partnerLocation.lng, myLocation.lng),
        west: Math.min(partnerLocation.lng, myLocation.lng),
      },
      64,
    );
  };

  if (
    apiStatus === APILoadingStatus.AUTH_FAILURE ||
    apiStatus === APILoadingStatus.FAILED
  ) {
    const targetCoords = partnerLocation || myLocation;
    return (
      <div className="relative w-full h-[50vh] min-h-[340px] sm:h-[420px] rounded-2xl overflow-hidden border border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-slate-900 flex flex-col items-center justify-center p-6 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <p className="text-sm font-medium text-slate-800 dark:text-slate-100 max-w-md">
          {t.liveMapAuthFailedErr}
        </p>
        {targetCoords && (
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${targetCoords.lat},${targetCoords.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            <span>{t.liveMapOpenGoogleMapsBtn}</span>
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="relative w-full h-[50vh] min-h-[340px] sm:h-[420px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900">
      <GoogleMap
        defaultCenter={initialCenter}
        defaultZoom={initialZoom}
        mapId="DEMO_MAP_ID"
        colorScheme={isDarkMode ? 'DARK' : 'LIGHT'}
        gestureHandling="greedy"
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={false}
        internalUsageAttributionIds={ATTRIBUTION_IDS}
        className="w-full h-full"
      >
        {partnerLocation && (
          <AdvancedMarker
            ref={partnerMarkerRef}
            position={{ lat: partnerLocation.lat, lng: partnerLocation.lng }}
            title={peer.name}
            onClick={() => setSelectedInfo('partner')}
          >
            <div className="relative flex flex-col items-center cursor-pointer">
              <span className="absolute -inset-1.5 rounded-full bg-emerald-500/30 animate-ping pointer-events-none" />
              <div className="relative p-0.5 rounded-full bg-emerald-600 ring-2 ring-white dark:ring-slate-900 shadow-lg">
                <Avatar name={peer.name} src={peer.avatarUrl} size="sm" />
              </div>
              <span className="mt-1 px-2 py-0.5 rounded-md bg-slate-900/90 text-white text-[11px] font-semibold shadow-sm whitespace-nowrap">
                {peer.name.split(' ')[0]}
              </span>
            </div>
          </AdvancedMarker>
        )}

        {partnerLocation && selectedInfo === 'partner' && partnerMarker && (
          <InfoWindow
            anchor={partnerMarker}
            onCloseClick={() => setSelectedInfo(null)}
          >
            <div className="p-1 min-w-[160px] text-slate-900 space-y-1">
              <p className="font-semibold text-sm">{peer.name}</p>
              <p className="text-xs text-slate-600">
                {t.liveMapUpdatedLabel}:{' '}
                {formatAgeLabel(partnerLocation.updatedAtMs, nowMs, t.liveMapJustNow)}
              </p>
              <p className="text-xs text-slate-600">
                {t.liveMapAccuracyLabel}: ±{Math.round(partnerLocation.accuracyMeters)}m
              </p>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${partnerLocation.lat},${partnerLocation.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline pt-0.5"
              >
                <Navigation className="w-3 h-3" />
                <span>{t.liveMapOpenGoogleMapsBtn}</span>
              </a>
            </div>
          </InfoWindow>
        )}

        {myLocation && (
          <AdvancedMarker
            ref={myMarkerRef}
            position={{ lat: myLocation.lat, lng: myLocation.lng }}
            title={currentUser.name}
            onClick={() => setSelectedInfo('me')}
          >
            <Pin
              background="#2563eb"
              borderColor="#ffffff"
              glyphColor="#ffffff"
            />
          </AdvancedMarker>
        )}

        {myLocation && selectedInfo === 'me' && myMarker && (
          <InfoWindow
            anchor={myMarker}
            onCloseClick={() => setSelectedInfo(null)}
          >
            <div className="p-1 min-w-[140px] text-slate-900 space-y-1">
              <p className="font-semibold text-sm">{t.liveMapYouLabel}</p>
              <p className="text-xs text-slate-600">
                {t.liveMapAccuracyLabel}: ±{Math.round(myLocation.accuracyMeters)}m
              </p>
            </div>
          </InfoWindow>
        )}
      </GoogleMap>

      {/* Loading Indicator */}
      {apiStatus === APILoadingStatus.LOADING && (
        <div className="absolute inset-0 bg-slate-100/80 dark:bg-slate-900/80 backdrop-blur-xs flex items-center justify-center pointer-events-none">
          <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 shadow-md text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
            <span>Loading Map...</span>
          </div>
        </div>
      )}

      {/* Waiting overlay when partner has not started sharing yet */}
      {!partnerLocation && (
        <div className="absolute top-3 left-3 right-3 pointer-events-none flex justify-center">
          <div className="max-w-md w-full px-3.5 py-2.5 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-md flex items-start gap-2.5 pointer-events-auto">
            <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {t.liveMapPartnerWaitingTitle}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                {t.liveMapPartnerWaitingDesc}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Quick Floating Camera Actions */}
      {(partnerLocation || myLocation) && (
        <div className="absolute bottom-3 left-3 flex flex-wrap items-center gap-1.5">
          {partnerLocation && (
            <button
              type="button"
              onClick={focusPartner}
              className="min-h-[38px] px-3 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-md hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <Crosshair className="w-3.5 h-3.5 text-emerald-600" />
              <span>{t.liveMapCenterPartnerBtn}</span>
            </button>
          )}
          {partnerLocation && myLocation && (
            <button
              type="button"
              onClick={fitBothPins}
              className="min-h-[38px] px-3 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-md hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <Users className="w-3.5 h-3.5 text-blue-600" />
              <span>{t.liveMapFitBothBtn}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function LiveChatLocationModal({
  isOpen,
  peer,
  currentUser,
  partnerLocation,
  myLocation,
  isSharingWithPeer,
  isStartingShare,
  geoError,
  language,
  t,
  onClose,
  onStartSharing,
  onStopSharing,
  onRefreshGps,
}: LiveChatLocationModalProps) {
  useBackHandler(isOpen, onClose);

  const [duration, setDuration] = useState<LiveShareDurationMinutes>(60);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isDarkMode, setIsDarkMode] = useState(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : false,
  );

  useEffect(() => {
    if (!isOpen) return;
    setNowMs(Date.now());
    setIsDarkMode(document.documentElement.classList.contains('dark'));
    const timer = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  if (!isOpen) return null;

  const mapsApiKey = getMapsApiKey();
  const distanceMeters =
    partnerLocation && myLocation
      ? computeDistanceMeters(
          myLocation.lat,
          myLocation.lng,
          partnerLocation.lat,
          partnerLocation.lng,
        )
      : null;

  const externalTarget = partnerLocation || myLocation;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-chat-map-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[94dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar
              name={peer.name}
              src={peer.avatarUrl}
              size="sm"
              online={peer.isOnline}
            />
            <div className="min-w-0">
              <h2
                id="live-chat-map-title"
                className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate"
              >
                {t.liveMapTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {peer.name} · {t.liveMapSub}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel}
            className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {/* Status Metrics Strip */}
          {(partnerLocation || myLocation) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {partnerLocation && (
                <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/70 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                      <span className="truncate">{peer.name}</span>
                    </p>
                    <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300/80 mt-0.5">
                      {t.liveMapUpdatedLabel}:{' '}
                      {formatAgeLabel(
                        partnerLocation.updatedAtMs,
                        nowMs,
                        t.liveMapJustNow,
                      )}{' '}
                      · ±{Math.round(partnerLocation.accuracyMeters)}m
                    </p>
                  </div>
                  {distanceMeters !== null && (
                    <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300 shrink-0 tabular-nums">
                      {formatDistanceLabel(distanceMeters)}
                    </span>
                  )}
                </div>
              )}

              {myLocation && isSharingWithPeer && (
                <div className="rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/70 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
                      <LocateFixed className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.liveMapYouSharingBanner}</span>
                    </p>
                    <p className="text-[11px] text-blue-700/90 dark:text-blue-300/80 mt-0.5">
                      {t.liveMapExpiresInLabel}{' '}
                      {formatRemainingTime(myLocation.expiresAtMs, nowMs)} · ±
                      {Math.round(myLocation.accuracyMeters)}m
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Google Map */}
          {mapsApiKey ? (
            <APIProvider
              apiKey={mapsApiKey}
              language={language}
              region="NG"
            >
              <InnerLiveMap
                peer={peer}
                currentUser={currentUser}
                partnerLocation={partnerLocation}
                myLocation={myLocation}
                isDarkMode={isDarkMode}
                nowMs={nowMs}
                t={t}
              />
            </APIProvider>
          ) : (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-slate-900 p-6 text-center space-y-2">
              <AlertTriangle className="w-6 h-6 text-amber-500 mx-auto" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                {t.liveMapMissingKeyErr}
              </p>
            </div>
          )}

          {/* Geolocation Error Alert */}
          {geoError && (
            <div
              role="alert"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{geoError}</span>
            </div>
          )}

          {/* Opt-in Controls */}
          <div className="space-y-3 pt-1">
            {!isSharingWithPeer && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.liveMapDurationLabel}
                </span>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { value: 15, label: t.liveMapDuration15m },
                      { value: 60, label: t.liveMapDuration60m },
                      { value: 180, label: t.liveMapDuration180m },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDuration(opt.value)}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                        duration === opt.value
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {isSharingWithPeer ? (
                <>
                  <button
                    type="button"
                    onClick={onStopSharing}
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span>{t.liveMapStopBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onRefreshGps}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>{t.liveMapRefreshGpsBtn}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isStartingShare}
                  onClick={() => onStartSharing(duration)}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
                >
                  {isStartingShare ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <MapPin className="w-4 h-4" />
                  )}
                  <span>
                    {isStartingShare ? t.liveMapStartingBtn : t.liveMapShareBtn}
                  </span>
                </button>
              )}

              {externalTarget && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${externalTarget.lat},${externalTarget.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{t.liveMapOpenGoogleMapsBtn}</span>
                </a>
              )}
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{t.liveMapPrivacyNote}</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
