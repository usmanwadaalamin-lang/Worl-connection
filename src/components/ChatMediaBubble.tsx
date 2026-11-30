import { useEffect, useState } from 'react';
import { Loader2, Play, Video, X } from 'lucide-react';
import { formatMediaDuration, loadPostMediaUrl } from '../lib/mediaPosts';
import { Translations } from '../lib/i18n';
import { useBackHandler } from '../lib/backNavigation';

interface ChatMediaBubbleProps {
  mediaType?: 'image' | 'video';
  mediaId?: string;
  mediaUrl?: string;
  mediaMimeType?: string;
  mediaPoster?: string;
  mediaDuration?: number;
  caption?: string;
  isMe?: boolean;
  t: Translations;
}

export function ChatMediaBubble({
  mediaType,
  mediaId,
  mediaUrl,
  mediaMimeType,
  mediaPoster,
  mediaDuration,
  caption,
  isMe = false,
  t,
}: ChatMediaBubbleProps) {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(
    mediaUrl ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState<number | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useBackHandler(lightboxOpen, () => setLightboxOpen(false));

  useEffect(() => {
    setResolvedUrl(mediaUrl ?? null);
    setLoadError(false);
    setLoading(false);
    setLoadProgress(null);
  }, [mediaUrl, mediaId]);

  useEffect(() => {
    if (mediaType !== 'image' || mediaUrl || !mediaId) return;
    let cancelled = false;
    loadPostMediaUrl(mediaId, mediaMimeType)
      .then((url) => {
        if (!cancelled) setResolvedUrl(url);
      })
      .catch(() => {
        // Keep mediaPoster fallback if chunk load fails
      });
    return () => {
      cancelled = true;
    };
  }, [mediaType, mediaUrl, mediaId, mediaMimeType]);

  if (!mediaType || (!mediaId && !mediaUrl && !mediaPoster)) {
    return null;
  }

  const handleLoadAndPlayVideo = async () => {
    if (resolvedUrl || !mediaId || loading) return;
    setLoading(true);
    setLoadProgress(0);
    setLoadError(false);
    try {
      const url = await loadPostMediaUrl(mediaId, mediaMimeType, (pct) =>
        setLoadProgress(pct),
      );
      setResolvedUrl(url);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
      setLoadProgress(null);
    }
  };

  if (mediaType === 'image') {
    const imgSrc = resolvedUrl || mediaPoster || '';
    if (!imgSrc) return null;
    return (
      <>
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          className={`block w-full overflow-hidden rounded-xl bg-slate-900/10 dark:bg-slate-950/50 border transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-emerald-500 ${
            isMe
              ? 'border-white/20'
              : 'border-slate-200/80 dark:border-slate-700/80'
          }`}
        >
          <img
            src={imgSrc}
            alt={caption || t.chatPhotoLabel}
            referrerPolicy="no-referrer"
            loading="lazy"
            className="w-full max-h-[320px] object-cover block"
          />
        </button>

        {lightboxOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={caption || t.chatPhotoLabel}
            onClick={() => setLightboxOpen(false)}
            className="fixed inset-0 z-50 bg-slate-950/92 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label={t.cancel}
              className="absolute top-4 right-4 min-h-[44px] min-w-[44px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={imgSrc}
              alt={caption || t.chatPhotoLabel}
              referrerPolicy="no-referrer"
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[88vh] rounded-xl object-contain shadow-2xl"
            />
          </div>
        )}
      </>
    );
  }

  return (
    <div
      className={`w-full overflow-hidden rounded-xl bg-slate-950 border ${
        isMe
          ? 'border-white/20'
          : 'border-slate-200/80 dark:border-slate-700/80'
      }`}
    >
      {resolvedUrl ? (
        <video
          src={resolvedUrl}
          poster={mediaPoster || undefined}
          controls
          playsInline
          autoPlay={!mediaUrl}
          preload={mediaUrl ? 'metadata' : 'auto'}
          className="w-full max-h-[360px] object-contain mx-auto bg-black block"
        />
      ) : (
        <button
          type="button"
          onClick={() => void handleLoadAndPlayVideo()}
          disabled={loading}
          className="relative w-full min-h-[190px] max-h-[300px] flex items-center justify-center bg-slate-900 group overflow-hidden"
        >
          {mediaPoster ? (
            <img
              src={mediaPoster}
              alt={caption || t.chatVideoLabel}
              referrerPolicy="no-referrer"
              className="w-full max-h-[300px] object-cover opacity-85 group-hover:opacity-75 transition-opacity block"
            />
          ) : (
            <div className="w-full h-48 bg-gradient-to-br from-slate-800 to-slate-950" />
          )}

          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/25 px-3">
            <span className="w-12 h-12 rounded-full bg-emerald-600/95 group-hover:bg-emerald-500 text-white shadow-lg flex items-center justify-center transition-transform group-hover:scale-105">
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-slate-950/75 text-white text-[11px] font-semibold backdrop-blur-xs tabular-nums">
              {loading
                ? `${t.loadingVideoLabel}${loadProgress !== null && loadProgress > 0 ? ` ${loadProgress}%` : ''}`
                : loadError
                  ? t.invalidMediaErr
                  : t.tapToPlayVideo}
            </span>
          </div>

          {typeof mediaDuration === 'number' && mediaDuration > 0 && (
            <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-slate-950/75 text-white text-[11px] font-semibold backdrop-blur-xs inline-flex items-center gap-1 tabular-nums">
              <Video className="w-3 h-3 text-emerald-400" />
              <span>{formatMediaDuration(mediaDuration)}</span>
            </span>
          )}
        </button>
      )}
    </div>
  );
}
