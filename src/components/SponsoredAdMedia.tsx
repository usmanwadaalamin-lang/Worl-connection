import { useEffect, useRef, useState } from 'react';
import { Loader2, Play, RotateCcw, Video } from 'lucide-react';
import { SponsoredPost } from '../types/social';
import { Translations } from '../lib/i18n';
import { stripCloudinaryTransform } from '../lib/cloudinary';
import { formatMediaDuration, loadPostMediaUrl } from '../lib/mediaPosts';

interface SponsoredAdMediaProps {
  ad: SponsoredPost;
  t: Translations;
  compact?: boolean;
}

export function SponsoredAdMedia({
  ad,
  t,
  compact = false,
}: SponsoredAdMediaProps) {
  const hasMedia = Boolean(ad.mediaType && (ad.mediaUrl || ad.mediaId));
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(
    ad.mediaUrl ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState<number | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [fallbackAttempted, setFallbackAttempted] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setResolvedUrl(ad.mediaUrl ?? null);
    setLoadError(false);
    setPlaying(false);
    setFallbackAttempted(false);
  }, [ad.id, ad.mediaUrl, ad.mediaId]);

  useEffect(() => {
    if (ad.mediaType !== 'image' || ad.mediaUrl || !ad.mediaId) return;
    let cancelled = false;
    loadPostMediaUrl(ad.mediaId, ad.mediaMimeType)
      .then((url) => {
        if (!cancelled) setResolvedUrl(url);
      })
      .catch(() => {
        // Keep poster fallback
      });
    return () => {
      cancelled = true;
    };
  }, [ad.mediaType, ad.mediaUrl, ad.mediaId, ad.mediaMimeType]);

  useEffect(() => {
    if (!playing || !resolvedUrl) return;
    const vid = videoRef.current;
    if (!vid) return;
    const attemptPlay = async () => {
      try {
        await vid.play();
      } catch {
        try {
          vid.muted = true;
          await vid.play();
        } catch {
          // User can tap native video controls
        }
      }
    };
    void attemptPlay();
  }, [playing, resolvedUrl]);

  if (!hasMedia) return null;

  if (ad.mediaType === 'image') {
    const imgSrc = resolvedUrl || ad.mediaPoster || '';
    if (!imgSrc) return null;
    return (
      <div
        className={`rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-amber-200/70 dark:border-amber-800/60 ${
          compact ? 'max-h-[180px]' : ''
        }`}
      >
        <img
          src={imgSrc}
          alt={ad.headline}
          referrerPolicy="no-referrer"
          className={`w-full object-cover ${compact ? 'max-h-[180px]' : 'max-h-[400px]'}`}
          loading="lazy"
          onError={() => {
            if (resolvedUrl && !fallbackAttempted) {
              const stripped = stripCloudinaryTransform(resolvedUrl);
              if (stripped !== resolvedUrl) {
                setFallbackAttempted(true);
                setResolvedUrl(stripped);
              }
            }
          }}
        />
      </div>
    );
  }

  const handleStartVideo = async () => {
    setLoadError(false);
    setFallbackAttempted(false);
    if (resolvedUrl) {
      setPlaying(true);
      return;
    }
    if (!ad.mediaId || loading) return;
    setLoading(true);
    setLoadProgress(0);
    try {
      const url = await loadPostMediaUrl(ad.mediaId, ad.mediaMimeType, (pct) => {
        setLoadProgress(pct);
      });
      setResolvedUrl(url);
      setPlaying(true);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
      setLoadProgress(null);
    }
  };

  const handleVideoError = () => {
    if (resolvedUrl && !fallbackAttempted) {
      const stripped = stripCloudinaryTransform(resolvedUrl);
      if (stripped && stripped !== resolvedUrl) {
        setFallbackAttempted(true);
        setResolvedUrl(stripped);
        return;
      }
    }
    setLoadError(true);
    setPlaying(false);
  };

  return (
    <div className="rounded-2xl overflow-hidden bg-slate-950 border border-amber-200/70 dark:border-amber-800/60 relative">
      {playing && resolvedUrl && !loadError ? (
        <video
          ref={videoRef}
          src={resolvedUrl}
          poster={ad.mediaPoster || undefined}
          controls
          loop
          playsInline
          preload="auto"
          onError={handleVideoError}
          className={`w-full object-contain mx-auto bg-black ${
            compact ? 'max-h-[180px]' : 'max-h-[440px]'
          }`}
        />
      ) : (
        <button
          type="button"
          onClick={() => void handleStartVideo()}
          disabled={loading}
          className={`relative w-full flex items-center justify-center bg-slate-900 group overflow-hidden ${
            compact
              ? 'min-h-[140px] max-h-[180px]'
              : 'min-h-[220px] max-h-[400px]'
          }`}
        >
          {ad.mediaPoster ? (
            <img
              src={ad.mediaPoster}
              alt={ad.headline}
              className={`w-full object-cover opacity-85 group-hover:opacity-75 transition-opacity ${
                compact ? 'max-h-[180px]' : 'max-h-[400px]'
              }`}
            />
          ) : (
            <div
              className={`w-full bg-gradient-to-br from-slate-800 to-slate-950 ${
                compact ? 'h-36' : 'h-56'
              }`}
            />
          )}

          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/30">
            <span
              className={`rounded-full bg-amber-600/95 group-hover:bg-amber-500 text-white shadow-lg flex items-center justify-center transition-transform group-hover:scale-105 ${
                compact ? 'w-11 h-11' : 'w-14 h-14'
              }`}
            >
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : loadError ? (
                <RotateCcw className="w-5 h-5" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </span>
            <span className="px-3 py-1 rounded-full bg-slate-950/75 text-white text-xs font-semibold backdrop-blur-xs">
              {loading
                ? loadProgress !== null && loadProgress > 0
                  ? `${t.loadingVideoLabel} ${loadProgress}%`
                  : t.loadingVideoLabel
                : loadError
                  ? t.invalidMediaErr
                  : t.tapToPlayVideo}
            </span>
          </div>

          {typeof ad.mediaDuration === 'number' && ad.mediaDuration > 0 && (
            <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-slate-950/75 text-white text-[11px] font-semibold backdrop-blur-xs inline-flex items-center gap-1">
              <Video className="w-3 h-3 text-amber-400" />
              <span>{formatMediaDuration(ad.mediaDuration)}</span>
            </span>
          )}
        </button>
      )}
    </div>
  );
}
