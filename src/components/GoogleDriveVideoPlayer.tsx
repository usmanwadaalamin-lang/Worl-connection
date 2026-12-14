import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Film, Loader2, RefreshCw } from 'lucide-react';
import type { Language } from '../lib/i18n';
import {
  getGoogleDriveDirectStreamUrls,
  getGoogleDrivePreviewUrl,
  getGoogleDriveViewUrl,
} from '../lib/googleDrive';

interface GoogleDriveVideoPlayerProps {
  driveId: string;
  title?: string;
  rawUrl?: string;
  lang?: Language;
  compact?: boolean;
}

const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

export function GoogleDriveVideoPlayer({
  driveId,
  title = 'Google Drive video player',
  rawUrl,
  lang = 'en',
  compact = false,
}: GoogleDriveVideoPlayerProps) {
  const isHa = lang === 'ha';
  const cleanId = driveId.trim();
  const previewUrl = useMemo(() => getGoogleDrivePreviewUrl(cleanId), [cleanId]);
  const openDriveUrl = useMemo(
    () => (rawUrl && rawUrl.trim() ? rawUrl.trim() : getGoogleDriveViewUrl(cleanId)),
    [rawUrl, cleanId],
  );
  const initialDirectUrls = useMemo(
    () => getGoogleDriveDirectStreamUrls(cleanId),
    [cleanId],
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [mode, setMode] = useState<'direct' | 'embed'>('direct');
  const [sourceList, setSourceList] = useState<string[]>(initialDirectUrls);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [resolvingFallback, setResolvingFallback] = useState(false);
  const [hasResolvedServer, setHasResolvedServer] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [autoSwitchedToEmbed, setAutoSwitchedToEmbed] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);

  useEffect(() => {
    setMode('direct');
    setSourceList(getGoogleDriveDirectStreamUrls(cleanId));
    setSourceIndex(0);
    setResolvingFallback(false);
    setHasResolvedServer(false);
    setVideoReady(false);
    setAutoSwitchedToEmbed(false);
  }, [cleanId]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed, sourceIndex, mode]);

  if (!cleanId) return null;

  const currentDirectSrc = sourceList[sourceIndex] || '';

  const handleDirectVideoError = async () => {
    if (sourceIndex + 1 < sourceList.length && hasResolvedServer) {
      setVideoReady(false);
      setSourceIndex((prev) => prev + 1);
      return;
    }

    if (!hasResolvedServer) {
      setHasResolvedServer(true);
      setResolvingFallback(true);
      try {
        const res = await fetch(
          `/api/youtube?op=drive-url&id=${encodeURIComponent(cleanId)}`,
        );
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            streamUrl?: string;
            proxyAvailable?: boolean;
            requiresEmbed?: boolean;
          };

          if (data.requiresEmbed) {
            setAutoSwitchedToEmbed(true);
            setMode('embed');
            setResolvingFallback(false);
            return;
          }

          const nextUrls: string[] = [];
          if (data.streamUrl && !sourceList.includes(data.streamUrl)) {
            nextUrls.push(data.streamUrl);
          }
          if (data.proxyAvailable) {
            const proxyUrl = `/api/youtube?op=drive-stream&id=${encodeURIComponent(cleanId)}`;
            if (!sourceList.includes(proxyUrl) && !nextUrls.includes(proxyUrl)) {
              nextUrls.push(proxyUrl);
            }
          }

          if (nextUrls.length > 0) {
            const targetIndex = sourceList.length;
            setVideoReady(false);
            setSourceList((prev) => [...prev, ...nextUrls]);
            setSourceIndex(targetIndex);
            setResolvingFallback(false);
            return;
          }
        }
      } catch {
        // Fall through to remaining candidates / embed
      }
      setResolvingFallback(false);
    }

    if (sourceIndex + 1 < sourceList.length) {
      setVideoReady(false);
      setSourceIndex((prev) => prev + 1);
      return;
    }

    setAutoSwitchedToEmbed(true);
    setMode('embed');
  };

  const handleSwitchMode = () => {
    if (mode === 'direct') {
      setMode('embed');
    } else {
      setAutoSwitchedToEmbed(false);
      setVideoReady(false);
      setSourceIndex(0);
      setMode('direct');
    }
  };

  return (
    <div
      className={
        compact
          ? 'w-full max-w-[320px] sm:max-w-[380px] mt-1.5 space-y-1.5'
          : 'w-full space-y-2'
      }
    >
      <div
        className={`overflow-hidden border border-slate-200/80 dark:border-slate-700/80 bg-black shadow-xs ${
          compact ? 'rounded-xl' : 'rounded-2xl'
        }`}
      >
        <div className="relative w-full aspect-video bg-black">
          {mode === 'direct' && currentDirectSrc ? (
            <>
              <video
                ref={videoRef}
                key={currentDirectSrc}
                src={currentDirectSrc}
                controls
                playsInline
                preload="metadata"
                onLoadedMetadata={() => {
                  setVideoReady(true);
                  if (videoRef.current) {
                    videoRef.current.playbackRate = playbackSpeed;
                  }
                }}
                onCanPlay={() => setVideoReady(true)}
                onPlay={() => {
                  if (videoRef.current) {
                    videoRef.current.playbackRate = playbackSpeed;
                  }
                }}
                onError={() => {
                  void handleDirectVideoError();
                }}
                className="w-full h-full bg-black object-contain"
              />
              {(!videoReady || resolvingFallback) && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/60 text-white px-4 text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
                  <span className="text-xs font-medium text-slate-200">
                    {isHa ? 'Ana shirya bidiyon...' : 'Loading video stream...'}
                  </span>
                </div>
              )}
            </>
          ) : (
            <iframe
              src={previewUrl}
              title={title}
              loading="lazy"
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
              className="absolute inset-0 w-full h-full border-0"
            />
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {mode === 'direct' && !compact ? (
            <>
              <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium mr-1">
                <Film className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                <span>{isHa ? 'Sauri:' : 'Speed:'}</span>
              </span>
              {PLAYBACK_SPEEDS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setPlaybackSpeed(spd)}
                  className={`px-1.5 py-0.5 rounded-md font-semibold cursor-pointer transition ${
                    playbackSpeed === spd
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </>
          ) : (
            <span>
              {autoSwitchedToEmbed
                ? isHa
                  ? 'Idan yana nuna "still processing", danna Buɗe a Drive.'
                  : 'If Drive says still processing, tap Open in Drive.'
                : isHa
                  ? 'Bidiyon Google Drive'
                  : 'Google Drive Video'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleSwitchMode}
            className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>
              {mode === 'direct'
                ? isHa
                  ? 'Drive Player'
                  : 'Drive Player'
                : isHa
                  ? 'Direct Player'
                  : 'Direct Player'}
            </span>
          </button>

          <a
            href={openDriveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 hover:underline"
          >
            <span>{isHa ? 'Buɗe a Drive' : 'Open in Drive'}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );
}
