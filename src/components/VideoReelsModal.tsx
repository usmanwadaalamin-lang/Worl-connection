import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Heart,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  RotateCcw,
  Send,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CommentItem, Post, UserProfile } from '../types/social';
import { Translations } from '../lib/i18n';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatFirestoreTime } from '../lib/firestoreSocial';
import { formatMediaDuration, loadPostMediaUrl } from '../lib/mediaPosts';
import { getYouTubeEmbedUrl, YouTubeVideoItem } from '../lib/youtube';
import { useBackHandler } from '../lib/backNavigation';
import { Avatar } from './Avatar';

export type ReelsFeedSource =
  | {
      kind: 'community';
      posts: Post[];
      users: UserProfile[];
      currentUserId: string;
      onToggleLike: (post: Post, currentlyLiked: boolean) => Promise<void>;
      onAddComment: (post: Post, text: string) => Promise<void>;
      onShare: (post: Post) => void;
    }
  | {
      kind: 'youtube';
      videos: YouTubeVideoItem[];
    };

interface VideoReelsModalProps {
  open: boolean;
  initialIndex: number;
  feed: ReelsFeedSource;
  t: Translations;
  onClose: () => void;
}

interface CommunitySlideProps {
  post: Post;
  author?: UserProfile;
  index: number;
  isActive: boolean;
  shouldLoad: boolean;
  muted: boolean;
  autoNext: boolean;
  currentUserId: string;
  t: Translations;
  onToggleMute: () => void;
  onEndedAdvance: () => void;
  onToggleLike: (post: Post, currentlyLiked: boolean) => Promise<void>;
  onOpenComments: (post: Post) => void;
  onShare: (post: Post) => void;
}

function CommunityReelSlide({
  post,
  author,
  index,
  isActive,
  shouldLoad,
  muted,
  autoNext,
  currentUserId,
  t,
  onToggleMute,
  onEndedAdvance,
  onToggleLike,
  onOpenComments,
  onShare,
}: CommunitySlideProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(
    post.mediaUrl ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [paused, setPaused] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [liked, setLiked] = useState(post.liked);
  const [optimisticLiked, setOptimisticLiked] = useState<boolean | null>(null);
  const [togglingLike, setTogglingLike] = useState(false);

  // Live like sync when this slide is active or preloaded
  useEffect(() => {
    if (!shouldLoad) return;
    const likePath = `posts/${post.id}/likes/${currentUserId}`;
    const unsubscribe = onSnapshot(
      doc(db, 'posts', post.id, 'likes', currentUserId),
      (snap) => {
        setLiked(snap.exists());
        setOptimisticLiked(null);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, likePath);
      },
    );
    return () => unsubscribe();
  }, [post.id, currentUserId, shouldLoad]);

  // Load media URL for active + next slide
  useEffect(() => {
    if (post.mediaUrl) {
      setVideoUrl(post.mediaUrl);
      return;
    }
    if (!shouldLoad || !post.mediaId || videoUrl) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    loadPostMediaUrl(post.mediaId, post.mediaMimeType)
      .then((url) => {
        if (!cancelled) {
          setVideoUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shouldLoad, post.mediaUrl, post.mediaId, post.mediaMimeType, videoUrl]);

  // Auto-play active slide, pause & rewind inactive slides
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = muted;
    if (isActive) {
      setPaused(false);
      vid.currentTime = 0;
      const playPromise = vid.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          setPaused(true);
        });
      }
    } else {
      vid.pause();
    }
  }, [isActive, videoUrl, muted]);

  const handleTogglePlayPause = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      setPaused(false);
      void vid.play().catch(() => setPaused(true));
    } else {
      vid.pause();
      setPaused(true);
    }
  };

  const handleLikeTap = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (togglingLike) return;
    const currentLiked = optimisticLiked !== null ? optimisticLiked : liked;
    const nextLiked = !currentLiked;
    setOptimisticLiked(nextLiked);
    setTogglingLike(true);
    try {
      await onToggleLike(post, currentLiked);
    } catch {
      setOptimisticLiked(null);
    } finally {
      setTogglingLike(false);
    }
  };

  const displayLiked = optimisticLiked !== null ? optimisticLiked : liked;
  const displayLikesCount =
    optimisticLiked !== null && optimisticLiked !== liked
      ? Math.max(0, post.likes + (optimisticLiked ? 1 : -1))
      : post.likes;

  const avatarSrc = author?.avatarUrl || post.authorAvatarUrl;

  return (
    <div
      data-reel-index={index}
      className="relative h-[100dvh] w-full snap-start snap-always shrink-0 bg-black flex items-center justify-center overflow-hidden"
    >
      {/* Video / Poster Stage */}
      {videoUrl ? (
        <video
          ref={videoRef}
          src={videoUrl}
          poster={post.mediaPoster || undefined}
          playsInline
          muted={muted}
          loop={!autoNext}
          preload="auto"
          onClick={handleTogglePlayPause}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            if (el.duration > 0) {
              setProgressPct(
                Math.min(100, Math.round((el.currentTime / el.duration) * 100)),
              );
            }
          }}
          onEnded={() => {
            setProgressPct(100);
            if (isActive && autoNext) {
              onEndedAdvance();
            }
          }}
          className="w-full h-full object-contain bg-black cursor-pointer"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-slate-950 relative">
          {post.mediaPoster && (
            <img
              src={post.mediaPoster}
              alt={post.text || post.user}
              className="w-full h-full object-contain opacity-70"
            />
          )}
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/35">
            {loading ? (
              <>
                <Loader2 className="w-9 h-9 animate-spin text-emerald-400" />
                <span className="text-xs font-semibold text-white/90">
                  {t.loadingVideoLabel}
                </span>
              </>
            ) : loadError ? (
              <span className="px-4 py-2 rounded-xl bg-rose-950/80 border border-rose-700 text-xs text-rose-200">
                {t.invalidMediaErr}
              </span>
            ) : (
              <Play className="w-12 h-12 text-white/80 fill-current" />
            )}
          </div>
        </div>
      )}

      {/* Center Play Indicator when Paused */}
      {videoUrl && paused && isActive && (
        <button
          type="button"
          onClick={handleTogglePlayPause}
          aria-label="Play video"
          className="absolute inset-0 z-10 flex items-center justify-center bg-black/15 pointer-events-auto"
        >
          <span className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-xs border border-white/20 flex items-center justify-center text-white shadow-xl">
            <Play className="w-8 h-8 fill-current ml-1" />
          </span>
        </button>
      )}

      {/* Bottom Gradient + Author Info */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-56 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

      <div className="absolute left-3.5 right-20 bottom-6 z-20 space-y-2 pointer-events-auto">
        <div className="flex items-center gap-2.5">
          <Avatar
            name={post.user}
            src={avatarSrc}
            size="md"
            online={author?.isOnline}
          />
          <div className="min-w-0">
            <p className="font-display font-bold text-sm text-white truncate drop-shadow">
              {post.user}
            </p>
            <p className="text-xs text-slate-300 truncate">
              {post.handle}
              {typeof post.mediaDuration === 'number' && post.mediaDuration > 0
                ? ` · ${formatMediaDuration(post.mediaDuration)}`
                : ''}
            </p>
          </div>
        </div>

        {post.text && (
          <p className="text-sm text-white/95 leading-snug line-clamp-3 drop-shadow">
            {post.text}
          </p>
        )}

        <p className="text-[11px] text-emerald-300/90 font-medium">
          {t.reelsSwipeHint}
        </p>
      </div>

      {/* Right-Side TikTok / Facebook Reels Action Rail */}
      <div className="absolute right-3 bottom-7 z-30 flex flex-col items-center gap-3.5">
        <button
          type="button"
          onClick={handleLikeTap}
          disabled={togglingLike}
          aria-label={displayLiked ? 'Unlike' : 'Like'}
          className="flex flex-col items-center gap-1 group cursor-pointer"
        >
          <span
            className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-sm border transition-transform active:scale-90 ${
              displayLiked
                ? 'bg-rose-600/90 border-rose-400 text-white'
                : 'bg-black/55 border-white/25 text-white group-hover:bg-black/75'
            }`}
          >
            <Heart className={`w-5 h-5 ${displayLiked ? 'fill-current' : ''}`} />
          </span>
          <span className="text-[11px] font-bold tabular-nums drop-shadow">
            {displayLikesCount}
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenComments(post);
          }}
          aria-label={t.commentsTitle}
          className="flex flex-col items-center gap-1 group cursor-pointer"
        >
          <span className="w-11 h-11 rounded-full bg-black/55 border border-white/25 text-white flex items-center justify-center backdrop-blur-sm group-hover:bg-black/75 transition-transform active:scale-90">
            <MessageCircle className="w-5 h-5" />
          </span>
          <span className="text-[11px] font-bold tabular-nums drop-shadow">
            {post.commentsCount}
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onShare(post);
          }}
          aria-label={t.share}
          className="flex flex-col items-center gap-1 group cursor-pointer"
        >
          <span className="w-11 h-11 rounded-full bg-black/55 border border-white/25 text-white flex items-center justify-center backdrop-blur-sm group-hover:bg-black/75 transition-transform active:scale-90">
            <Share2 className="w-5 h-5" />
          </span>
          <span className="text-[11px] font-bold drop-shadow">{t.share}</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleMute();
          }}
          aria-label={muted ? t.reelsUnmuteBtn : t.reelsMuteBtn}
          className="flex flex-col items-center gap-1 group cursor-pointer"
        >
          <span className="w-11 h-11 rounded-full bg-black/55 border border-white/25 text-white flex items-center justify-center backdrop-blur-sm group-hover:bg-black/75">
            {muted ? (
              <VolumeX className="w-5 h-5 text-amber-300" />
            ) : (
              <Volume2 className="w-5 h-5" />
            )}
          </span>
        </button>

        {videoUrl && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleTogglePlayPause();
            }}
            aria-label={paused ? 'Play' : 'Pause'}
            className="flex flex-col items-center gap-1 group cursor-pointer"
          >
            <span className="w-10 h-10 rounded-full bg-black/55 border border-white/25 text-white flex items-center justify-center backdrop-blur-sm">
              {paused ? (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              ) : (
                <Pause className="w-4 h-4" />
              )}
            </span>
          </button>
        )}
      </div>

      {/* Bottom Playback Progress Bar */}
      <progress
        value={progressPct}
        max={100}
        aria-label="Video playback progress"
        className="absolute inset-x-0 bottom-0 w-full h-1 z-20 appearance-none accent-emerald-500 bg-white/20 [&::-webkit-progress-bar]:bg-white/20 [&::-webkit-progress-value]:bg-emerald-500 [&::-moz-progress-bar]:bg-emerald-500"
      />
    </div>
  );
}

interface YouTubeSlideProps {
  video: YouTubeVideoItem;
  index: number;
  isActive: boolean;
  autoNext: boolean;
  t: Translations;
  onEndedAdvance: () => void;
}

function YouTubeReelSlide({
  video,
  index,
  isActive,
  autoNext,
  t,
  onEndedAdvance,
}: YouTubeSlideProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const autoNextRef = useRef(autoNext);
  const onEndedRef = useRef(onEndedAdvance);
  autoNextRef.current = autoNext;
  onEndedRef.current = onEndedAdvance;

  const registerYouTubeListeners = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({ event: 'listening', id: video.id }),
        'https://www.youtube.com',
      );
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'addEventListener',
          args: ['onStateChange'],
        }),
        'https://www.youtube.com',
      );
    } catch {
      // Ignore postMessage readiness race
    }
  }, [video.id]);

  // Listen for YouTube embed state === 0 (video finished) to auto-advance
  useEffect(() => {
    if (!isActive) return;

    const retryTimer = window.setInterval(() => {
      registerYouTubeListeners();
    }, 900);
    const stopRetryTimer = window.setTimeout(() => {
      window.clearInterval(retryTimer);
    }, 5000);

    const handleMessage = (event: MessageEvent) => {
      if (
        event.origin !== 'https://www.youtube.com' &&
        event.origin !== 'https://www.youtube-nocookie.com'
      ) {
        return;
      }
      if (
        iframeRef.current?.contentWindow &&
        event.source !== iframeRef.current.contentWindow
      ) {
        return;
      }

      let data: { event?: string; info?: unknown } | null = null;
      if (typeof event.data === 'string') {
        try {
          data = JSON.parse(event.data) as { event?: string; info?: unknown };
        } catch {
          return;
        }
      } else if (event.data && typeof event.data === 'object') {
        data = event.data as { event?: string; info?: unknown };
      }

      if (!data) return;

      const isEnded =
        (data.event === 'onStateChange' && data.info === 0) ||
        (data.event === 'infoDelivery' &&
          typeof data.info === 'object' &&
          data.info !== null &&
          (data.info as { playerState?: unknown }).playerState === 0);

      if (isEnded && autoNextRef.current) {
        onEndedRef.current();
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.clearInterval(retryTimer);
      window.clearTimeout(stopRetryTimer);
      window.removeEventListener('message', handleMessage);
    };
  }, [isActive, registerYouTubeListeners]);

  const embedUrl = isActive
    ? getYouTubeEmbedUrl(video.id, true, true)
    : '';

  return (
    <div
      data-reel-index={index}
      className="relative h-[100dvh] w-full snap-start snap-always shrink-0 bg-black flex flex-col items-center justify-center overflow-hidden"
    >
      {/* Responsive Centered Stage — leaves touch-swipe strips above & below on mobile */}
      <div className="relative w-full max-w-2xl aspect-video bg-black shadow-2xl">
        {isActive && embedUrl ? (
          <iframe
            ref={iframeRef}
            src={embedUrl}
            title={video.title}
            onLoad={registerYouTubeListeners}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            className="w-full h-full border-0"
          />
        ) : (
          <div className="relative w-full h-full">
            <img
              src={video.thumbnailUrl}
              alt={video.title}
              className="w-full h-full object-cover opacity-80"
            />
            <div className="absolute inset-0 flex items-center justify-center bg-black/35">
              <span className="w-14 h-14 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-lg">
                <Play className="w-6 h-6 fill-current ml-0.5" />
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Metadata & Swipeable Strip */}
      <div className="absolute inset-x-0 bottom-0 pt-10 pb-6 px-4 pr-20 bg-gradient-to-t from-black via-black/75 to-transparent space-y-1.5">
        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-600/90 text-white text-[10px] font-bold uppercase tracking-wide">
          {video.channelTitle}
        </span>
        <h3 className="font-display font-bold text-sm sm:text-base text-white line-clamp-2 leading-snug">
          {video.title}
        </h3>
        <p className="text-[11px] text-emerald-300/90 font-medium">
          {t.reelsSwipeHint}
        </p>
      </div>
    </div>
  );
}

export function VideoReelsModal({
  open,
  initialIndex,
  feed,
  t,
  onClose,
}: VideoReelsModalProps) {
  useBackHandler(open, onClose);

  const itemsCount =
    feed.kind === 'community' ? feed.posts.length : feed.videos.length;
  const clampedInitial = Math.max(
    0,
    Math.min(Math.max(0, itemsCount - 1), initialIndex),
  );

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(clampedInitial);
  const [autoNext, setAutoNext] = useState(true);
  const [muted, setMuted] = useState(false);
  const [endToastVisible, setEndToastVisible] = useState(false);

  // Comments Drawer for Community Reels
  const [commentsPost, setCommentsPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  useBackHandler(Boolean(commentsPost), () => setCommentsPost(null));

  // Scroll immediately to the tapped video on open
  useEffect(() => {
    if (!open) return;
    setActiveIndex(clampedInitial);
    setEndToastVisible(false);
    setCommentsPost(null);

    const container = scrollContainerRef.current;
    if (!container) return;
    const raf = window.requestAnimationFrame(() => {
      const target = container.querySelector<HTMLElement>(
        `[data-reel-index="${clampedInitial}"]`,
      );
      if (target) {
        target.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'start' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, clampedInitial]);

  // Track which video slide is currently centered in viewport
  useEffect(() => {
    if (!open) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx: number | null = null;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const rawIdx = (entry.target as HTMLElement).dataset.reelIndex;
            const parsed = rawIdx ? Number(rawIdx) : NaN;
            if (Number.isFinite(parsed)) {
              bestRatio = entry.intersectionRatio;
              bestIdx = parsed;
            }
          }
        }
        if (bestIdx !== null) {
          setActiveIndex(bestIdx);
          setEndToastVisible(false);
        }
      },
      { root: container, threshold: [0.6, 0.85] },
    );

    const slides = container.querySelectorAll<HTMLElement>('[data-reel-index]');
    slides.forEach((el) => observer.observe(el));

    return () => observer.disconnect();
  }, [open, itemsCount]);

  const scrollToIndex = useCallback(
    (targetIdx: number) => {
      const container = scrollContainerRef.current;
      if (!container || itemsCount === 0) return;
      if (targetIdx < 0) return;
      if (targetIdx >= itemsCount) {
        setEndToastVisible(true);
        return;
      }
      setEndToastVisible(false);
      const target = container.querySelector<HTMLElement>(
        `[data-reel-index="${targetIdx}"]`,
      );
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setActiveIndex(targetIdx);
      }
    },
    [itemsCount],
  );

  // Keyboard support (ArrowUp / ArrowDown / Escape)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (commentsPost) {
        if (e.key === 'Escape') setCommentsPost(null);
        return;
      }
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, commentsPost, activeIndex, onClose, scrollToIndex]);

  // Firestore real-time comments subscription when drawer is open
  useEffect(() => {
    if (!commentsPost) {
      setComments([]);
      return;
    }
    const commentsPath = `posts/${commentsPost.id}/comments`;
    const q = query(
      collection(db, 'posts', commentsPost.id, 'comments'),
      where('postId', '==', commentsPost.id),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Array<CommentItem & { ms: number }> = snap.docs.map(
          (d) => {
            const data = d.data();
            const { label, ms } = formatFirestoreTime(data.createdAt);
            return {
              id: d.id,
              authorId: String(data.authorId ?? ''),
              authorName: String(data.authorName ?? 'Member'),
              authorHandle: String(data.authorHandle ?? '@member'),
              text: String(data.text ?? ''),
              createdAt: label,
              ms,
            };
          },
        );
        list.sort((a, b) => a.ms - b.ms);
        setComments(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, commentsPath);
      },
    );
    return () => unsub();
  }, [commentsPost]);

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (feed.kind !== 'community' || !commentsPost) return;
    const trimmed = commentInput.trim();
    if (!trimmed || submittingComment) return;
    setSubmittingComment(true);
    try {
      await feed.onAddComment(commentsPost, trimmed);
      setCommentInput('');
    } finally {
      setSubmittingComment(false);
    }
  };

  if (!open || itemsCount === 0) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.reelsModeBtn}
      className="fixed inset-0 z-50 bg-black text-white flex flex-col select-none"
    >
      {/* Top Overlay Controls */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-3.5 pt-3.5 pb-8 bg-gradient-to-b from-black/80 via-black/35 to-transparent">
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel}
            className="min-h-[38px] min-w-[38px] px-2 rounded-full bg-black/60 hover:bg-black/85 border border-white/20 text-white inline-flex items-center justify-center backdrop-blur-xs transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="px-2.5 py-1 rounded-full bg-black/60 border border-white/15 text-xs font-bold tabular-nums backdrop-blur-xs">
            {activeIndex + 1} / {itemsCount}
          </span>
          {itemsCount > 1 && (
            <div className="flex items-center gap-1 ml-0.5">
              <button
                type="button"
                onClick={() => scrollToIndex(activeIndex - 1)}
                disabled={activeIndex <= 0}
                aria-label={t.reelsPrevBtn}
                title={t.reelsPrevBtn}
                className="w-8 h-8 rounded-full bg-black/60 hover:bg-black/85 border border-white/20 text-white flex items-center justify-center backdrop-blur-xs disabled:opacity-30 transition-all"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollToIndex(activeIndex + 1)}
                disabled={activeIndex >= itemsCount - 1}
                aria-label={t.reelsNextBtn}
                title={t.reelsNextBtn}
                className="w-8 h-8 rounded-full bg-black/60 hover:bg-black/85 border border-white/20 text-white flex items-center justify-center backdrop-blur-xs disabled:opacity-30 transition-all"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setAutoNext((prev) => !prev)}
          aria-pressed={autoNext}
          className={`pointer-events-auto min-h-[36px] px-3 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 backdrop-blur-xs transition-colors ${
            autoNext
              ? 'bg-emerald-600/90 border-emerald-400 text-white'
              : 'bg-black/60 border-white/25 text-slate-200'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>{autoNext ? t.reelsAutoNextOn : t.reelsAutoNextOff}</span>
        </button>
      </div>

      {/* Vertical Scroll-Snap Container (TikTok / Facebook Reels) */}
      <div
        ref={scrollContainerRef}
        className="h-[100dvh] w-full overflow-y-scroll snap-y snap-mandatory overscroll-y-contain no-scrollbar"
      >
        {feed.kind === 'community'
          ? feed.posts.map((post, idx) => {
              const author = feed.users.find((u) => u.id === post.authorId);
              const isActive = idx === activeIndex;
              const shouldLoad =
                idx === activeIndex ||
                idx === activeIndex + 1 ||
                idx === activeIndex - 1;
              return (
                <CommunityReelSlide
                  key={post.id}
                  post={post}
                  author={author}
                  index={idx}
                  isActive={isActive}
                  shouldLoad={shouldLoad}
                  muted={muted}
                  autoNext={autoNext}
                  currentUserId={feed.currentUserId}
                  t={t}
                  onToggleMute={() => setMuted((prev) => !prev)}
                  onEndedAdvance={() => scrollToIndex(idx + 1)}
                  onToggleLike={feed.onToggleLike}
                  onOpenComments={(p) => setCommentsPost(p)}
                  onShare={feed.onShare}
                />
              );
            })
          : feed.videos.map((video, idx) => (
              <YouTubeReelSlide
                key={video.id}
                video={video}
                index={idx}
                isActive={idx === activeIndex}
                autoNext={autoNext}
                t={t}
                onEndedAdvance={() => scrollToIndex(idx + 1)}
              />
            ))}
      </div>

      {/* End of Feed Replay Prompt */}
      {endToastVisible && (
        <div className="absolute inset-x-0 bottom-20 z-30 flex justify-center px-4 pointer-events-none">
          <div className="pointer-events-auto bg-slate-900/95 border border-white/20 rounded-2xl px-4 py-3 flex items-center gap-3 shadow-2xl backdrop-blur-md">
            <span className="text-xs font-semibold text-white">
              {t.reelsEndReached}
            </span>
            <button
              type="button"
              onClick={() => scrollToIndex(0)}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.reelsWatchAgain}</span>
            </button>
          </div>
        </div>
      )}

      {/* Slide-Up Comments Drawer for Community Reels */}
      {commentsPost && feed.kind === 'community' && (
        <div
          className="fixed inset-0 z-40 bg-black/60 flex items-end justify-center"
          onClick={() => setCommentsPost(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[72dvh] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h4 className="font-display font-bold text-sm">
                {t.commentsTitle} ({comments.length})
              </h4>
              <button
                type="button"
                onClick={() => setCommentsPost(null)}
                aria-label={t.cancel}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {comments.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                  {t.noComments}
                </p>
              ) : (
                comments.map((c) => (
                  <div
                    key={c.id}
                    className="bg-slate-50 dark:bg-slate-800/70 rounded-xl px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {c.authorName}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {c.createdAt}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
                      {c.text}
                    </p>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleSubmitComment}
              className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2"
            >
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder={`${t.commentsTitle}...`}
                className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="submit"
                disabled={submittingComment || !commentInput.trim()}
                aria-label={t.send}
                className="min-h-[42px] min-w-[42px] rounded-xl bg-emerald-600 text-white flex items-center justify-center hover:bg-emerald-700 disabled:opacity-50"
              >
                {submittingComment ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
