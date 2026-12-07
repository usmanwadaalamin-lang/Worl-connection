import { useState } from 'react';
import {
  Crown,
  ExternalLink,
  Image as ImageIcon,
  Lock,
  Megaphone,
  Play,
  Plus,
  Sparkles,
  Tv,
  Video,
} from 'lucide-react';
import { ChannelRoom, Post, SponsoredPost, UserProfile, VerifiedBadgeItem } from '../types/social';
import { Translations } from '../lib/i18n';
import { formatMediaDuration } from '../lib/mediaPosts';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';
import { VideoReelsModal } from './VideoReelsModal';
import { YouTubeWatchTab } from './YouTubeWatchTab';

interface UpdatesViewProps {
  channels: ChannelRoom[];
  followedChannelIds: Set<string>;
  posts: Post[];
  sponsoredPosts: SponsoredPost[];
  isAdmin: boolean;
  users: UserProfile[];
  confirmedFriendIds: Set<string>;
  currentUser: UserProfile;
  t: Translations;
  onOpenCreateChannel: () => void;
  onOpenFriendsTab?: () => void;
  onOpenSponsoredModal: () => void;
  onOpenChannel: (channelId: string) => void;
  onToggleFollowChannel: (channelId: string, currentlyFollowing: boolean) => void;
  onOpenPostComposer: (initialMediaPick?: 'image' | 'video') => void;
  onToggleLike: (post: Post, currentlyLiked: boolean) => Promise<void>;
  onAddComment: (post: Post, text: string) => Promise<void>;
  onSaveAnalysis: (postId: string, analysis: string) => Promise<void>;
  onShare: (post: Post) => void;
  onDeletePost?: (post: Post) => Promise<void>;
  subTab?: 'community' | 'youtube';
  onSubTabChange?: (subTab: 'community' | 'youtube') => void;
  verifiedBadges?: Record<string, VerifiedBadgeItem>;
}

export function UpdatesView({
  channels,
  followedChannelIds,
  posts,
  sponsoredPosts,
  isAdmin,
  users,
  confirmedFriendIds,
  currentUser,
  t,
  onOpenCreateChannel,
  onOpenFriendsTab,
  onOpenSponsoredModal,
  onOpenChannel,
  onToggleFollowChannel,
  onOpenPostComposer,
  onToggleLike,
  onAddComment,
  onSaveAnalysis,
  onShare,
  onDeletePost,
  subTab,
  onSubTabChange,
  verifiedBadges,
}: UpdatesViewProps) {
  const [internalSubTab, setInternalSubTab] = useState<'community' | 'youtube'>('community');
  const updatesSubTab = subTab ?? internalSubTab;
  const setUpdatesSubTab = (next: 'community' | 'youtube') => {
    setInternalSubTab(next);
    onSubTabChange?.(next);
  };
  const [feedFilter, setFeedFilter] = useState<'all' | 'video' | 'image'>('all');
  const [reelsIndex, setReelsIndex] = useState<number | null>(null);
  const [playingAdIds, setPlayingAdIds] = useState<Set<string>>(() => new Set());
  const activeAds = sponsoredPosts.filter((ad) => ad.status === 'active');
  const visiblePosts = posts.filter(
    (p) => p.authorId === currentUser.id || confirmedFriendIds.has(p.authorId),
  );
  const videoPosts = visiblePosts.filter((p) => p.mediaType === 'video');
  const videoPostsCount = videoPosts.length;
  const photoPostsCount = visiblePosts.filter((p) => p.mediaType === 'image').length;
  const filteredPosts =
    feedFilter === 'all'
      ? visiblePosts
      : visiblePosts.filter((p) => p.mediaType === feedFilter);

  return (
    <section aria-label={t.navUpdates} className="space-y-4 sm:space-y-5">
      {/* Modern Segmented Sub-Tab Switcher: Community Posts vs YouTube Videos */}
      <div
        role="tablist"
        aria-label={t.navUpdates}
        className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-slate-200/65 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-800"
      >
        <button
          type="button"
          role="tab"
          aria-selected={updatesSubTab === 'community'}
          onClick={() => setUpdatesSubTab('community')}
          className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold transition-all inline-flex items-center justify-center gap-2 ${
            updatesSubTab === 'community'
              ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs ring-1 ring-slate-200/60 dark:ring-slate-700/60'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Megaphone className="w-4 h-4 shrink-0" />
          <span className="truncate">{t.communityPostsSubTab}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={updatesSubTab === 'youtube'}
          onClick={() => setUpdatesSubTab('youtube')}
          className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold transition-all inline-flex items-center justify-center gap-2 ${
            updatesSubTab === 'youtube'
              ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs ring-1 ring-slate-200/60 dark:ring-slate-700/60'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Tv className="w-4 h-4 shrink-0" />
          <span className="truncate">{t.youtubeVideosSubTab}</span>
        </button>
      </div>

      {updatesSubTab === 'youtube' ? (
        <YouTubeWatchTab t={t} />
      ) : (
        <>
      {/* Channels Section */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/90 rounded-3xl p-4 sm:p-5 space-y-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.channelsTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.createChannelSub}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCreateChannel}
            className="min-h-[40px] px-3.5 rounded-2xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shadow-xs shadow-emerald-600/20 transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t.createChannel}</span>
          </button>
        </div>

        {channels.length === 0 ? (
          <div className="py-5 text-center space-y-2 border-t border-slate-100 dark:border-slate-800">
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {t.emptyChannelsDesc}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
            {channels.map((ch) => {
              const isOwner = ch.creatorId === currentUser.id;
              const isFollowing = followedChannelIds.has(ch.id);
              return (
                <div
                  key={ch.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenChannel(ch.id)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left hover:opacity-85 transition-opacity"
                  >
                    <div
                      className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                        ch.isVip
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                          : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {ch.isVip ? (
                        <Crown className="w-5 h-5" />
                      ) : (
                        <Megaphone className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                            {ch.name}
                          </p>
                          {ch.isVip && (
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[10px] font-bold uppercase tracking-wide shrink-0">
                              {t.vipBadge}
                              {ch.vipBillingCycle === 'once'
                                ? ` · ${t.vipOnceShort}`
                                : ch.vipBillingCycle === 'weekly'
                                  ? ` · ${t.vipWeeklyBadge}`
                                  : ''}
                              {typeof ch.priceNgn === 'number' && ch.priceNgn >= 100
                                ? ` · ₦${Math.round(ch.priceNgn).toLocaleString('en-NG')}`
                                : ch.vipPriceLabel
                                  ? ` · ${ch.vipPriceLabel}`
                                  : ''}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          {ch.updatedAt}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {ch.lastMessage || ch.description || ch.creatorName} ·{' '}
                        <span className="tabular-nums">{ch.followersCount}</span>{' '}
                        {t.followersWord}
                      </p>
                    </div>
                  </button>

                  {!isOwner && (
                    <button
                      type="button"
                      onClick={() => onToggleFollowChannel(ch.id, isFollowing)}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        isFollowing
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                          : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                      }`}
                    >
                      {isFollowing ? t.followingBtn : t.followBtn}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick Post, Photo & Short Video Composer Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/90 rounded-3xl p-4 sm:p-5 space-y-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <button
          type="button"
          onClick={() => onOpenPostComposer()}
          className="w-full text-left flex items-center gap-3.5 min-h-[48px] group"
        >
          <Avatar
            name={currentUser.name}
            src={currentUser.avatarUrl}
            size="md"
            online={currentUser.isOnline ?? true}
          />
          <div className="min-w-0 flex-1 rounded-2xl bg-slate-100/85 dark:bg-slate-800/80 px-4 py-2.5 group-hover:bg-slate-100 dark:group-hover:bg-slate-800 transition-colors">
            <p className="text-sm text-slate-500 dark:text-slate-400 truncate group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-colors">
              {t.whatsOnMind}
            </p>
          </div>
          <span className="min-h-[42px] px-3.5 rounded-2xl bg-emerald-600 text-xs font-semibold text-white inline-flex items-center gap-1.5 group-hover:bg-emerald-700 shadow-xs shadow-emerald-600/20 transition-all whitespace-nowrap shrink-0">
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">{t.postAction}</span>
          </span>
        </button>

        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onOpenPostComposer('image')}
            className="min-h-[42px] px-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2"
          >
            <ImageIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{t.photoBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenPostComposer('video')}
            className="min-h-[42px] px-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-300 text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2"
          >
            <Video className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{t.shortVideoBtn}</span>
          </button>
        </div>
      </div>

      {/* Sponsored Posts (Admin-Managed Business Promotions) */}
      {(isAdmin || activeAds.length > 0) && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t.sponsoredLabel}</span>
            </span>
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenSponsoredModal}
                className="min-h-[36px] px-3 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.manageSponsoredBtn}</span>
              </button>
            )}
          </div>

          {activeAds.map((ad) => {
            const safeUrl = /^https?:\/\//i.test(ad.actionUrl)
              ? ad.actionUrl
              : '';
            return (
              <article
                key={ad.id}
                className="bg-gradient-to-br from-amber-50/80 to-white dark:from-amber-950/25 dark:to-slate-900 border border-amber-200 dark:border-amber-800/70 rounded-2xl p-4 sm:p-5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-amber-600 text-white text-[10px] font-bold uppercase tracking-wide shrink-0">
                      {t.sponsoredLabel}
                    </span>
                    <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {ad.businessName}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                    {ad.createdAt}
                  </span>
                </div>

                <h4 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                  {ad.headline}
                </h4>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words">
                  {ad.text}
                </p>

                {ad.mediaUrl && ad.mediaType === 'image' && (
                  <div className="rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-amber-200/70 dark:border-amber-800/60">
                    <img
                      src={ad.mediaUrl}
                      alt={ad.headline}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-[400px] object-cover"
                      loading="lazy"
                    />
                  </div>
                )}

                {ad.mediaUrl && ad.mediaType === 'video' && (
                  <div className="rounded-2xl overflow-hidden bg-slate-950 border border-amber-200/70 dark:border-amber-800/60 relative">
                    {playingAdIds.has(ad.id) ? (
                      <video
                        src={ad.mediaUrl}
                        poster={ad.mediaPoster || undefined}
                        controls
                        autoPlay
                        loop
                        playsInline
                        className="w-full max-h-[440px] object-contain mx-auto bg-black"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setPlayingAdIds((prev) => {
                            const next = new Set(prev);
                            next.add(ad.id);
                            return next;
                          })
                        }
                        className="relative w-full min-h-[220px] max-h-[400px] flex items-center justify-center bg-slate-900 group overflow-hidden"
                      >
                        {ad.mediaPoster ? (
                          <img
                            src={ad.mediaPoster}
                            alt={ad.headline}
                            className="w-full max-h-[400px] object-cover opacity-85 group-hover:opacity-75 transition-opacity"
                          />
                        ) : (
                          <div className="w-full h-56 bg-gradient-to-br from-slate-800 to-slate-950" />
                        )}
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/25">
                          <span className="w-14 h-14 rounded-full bg-amber-600/95 group-hover:bg-amber-500 text-white shadow-lg flex items-center justify-center transition-transform group-hover:scale-105">
                            <Play className="w-6 h-6 fill-current ml-0.5" />
                          </span>
                          <span className="px-3 py-1 rounded-full bg-slate-950/75 text-white text-xs font-semibold backdrop-blur-xs">
                            {t.tapToPlayVideo}
                          </span>
                        </div>
                        {typeof ad.mediaDuration === 'number' &&
                          ad.mediaDuration > 0 && (
                            <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-slate-950/75 text-white text-[11px] font-semibold backdrop-blur-xs inline-flex items-center gap-1">
                              <Video className="w-3 h-3 text-amber-400" />
                              <span>{formatMediaDuration(ad.mediaDuration)}</span>
                            </span>
                          )}
                      </button>
                    )}
                  </div>
                )}

                {safeUrl && (
                  <div className="pt-1">
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-4 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors inline-flex items-center gap-2"
                    >
                      <span>{ad.ctaLabel}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Community Feed & Short Videos / Photos Filter */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-1.5 font-medium min-w-0">
            <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">{t.friendsOnlyFeedNotice}</span>
          </div>
          {onOpenFriendsTab && (
            <button
              type="button"
              onClick={onOpenFriendsTab}
              className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              {t.findFriendsBtn}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h3 className="font-display text-sm font-bold text-slate-800 dark:text-slate-200">
            {t.communityFeedTitle}
          </h3>

          <div
            role="tablist"
            aria-label={t.communityFeedTitle}
            className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-200/65 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70"
          >
            <button
              type="button"
              role="tab"
              aria-selected={feedFilter === 'all'}
              onClick={() => setFeedFilter('all')}
              className={`min-h-[32px] px-3 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                feedFilter === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.allPostsFilter} · <span className="tabular-nums">{visiblePosts.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={feedFilter === 'video'}
              onClick={() => setFeedFilter('video')}
              className={`min-h-[32px] px-3 rounded-xl text-xs font-semibold transition-all inline-flex items-center gap-1 whitespace-nowrap ${
                feedFilter === 'video'
                  ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>
                {t.shortVideosFilter} · <span className="tabular-nums">{videoPostsCount}</span>
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={feedFilter === 'image'}
              onClick={() => setFeedFilter('image')}
              className={`min-h-[32px] px-3 rounded-xl text-xs font-semibold transition-all inline-flex items-center gap-1 whitespace-nowrap ${
                feedFilter === 'image'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>
                {t.photosFilter} · <span className="tabular-nums">{photoPostsCount}</span>
              </span>
            </button>
          </div>
        </div>

        {videoPostsCount > 0 && (
          <div className="flex justify-end px-1">
            <button
              type="button"
              onClick={() => setReelsIndex(0)}
              className="min-h-[38px] px-4 rounded-2xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold shadow-xs hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
            >
              <Video className="w-3.5 h-3.5 text-rose-400 dark:text-white shrink-0" />
              <span>
                {t.reelsModeBtn} · <span className="tabular-nums">{videoPostsCount}</span>
              </span>
            </button>
          </div>
        )}

        {filteredPosts.length === 0 ? (
          (() => {
            const hasHiddenCommunityPosts =
              feedFilter === 'all' &&
              posts.length > 0 &&
              visiblePosts.length === 0 &&
              confirmedFriendIds.size === 0;
            return (
              <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/90 rounded-3xl p-8 text-center space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                <p className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {hasHiddenCommunityPosts
                    ? t.hiddenByFriendsFeedTitle
                    : feedFilter === 'all'
                      ? t.emptyFeedTitle
                      : t.emptyFilteredMediaTitle}
                </p>
                <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  {hasHiddenCommunityPosts
                    ? t.hiddenByFriendsFeedDesc
                    : feedFilter === 'all'
                      ? t.emptyFeedDesc
                      : t.emptyFilteredMediaDesc}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {hasHiddenCommunityPosts && onOpenFriendsTab && (
                    <button
                      type="button"
                      onClick={onOpenFriendsTab}
                      className="min-h-[44px] px-5 rounded-2xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 shadow-xs shadow-emerald-600/20 transition-all inline-flex items-center gap-2"
                    >
                      <Lock className="w-4 h-4" />
                      <span>{t.findFriendsBtn}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      onOpenPostComposer(feedFilter === 'all' ? undefined : feedFilter)
                    }
                    className={`min-h-[44px] px-5 rounded-2xl text-sm font-semibold transition-all inline-flex items-center gap-2 ${
                      hasHiddenCommunityPosts
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs shadow-emerald-600/20'
                    }`}
                  >
                    {feedFilter === 'video' ? (
                      <>
                        <Video className="w-4 h-4" />
                        <span>{t.shortVideoBtn}</span>
                      </>
                    ) : feedFilter === 'image' ? (
                      <>
                        <ImageIcon className="w-4 h-4" />
                        <span>{t.photoBtn}</span>
                      </>
                    ) : (
                      <span>{t.createFirstPost}</span>
                    )}
                  </button>

                  {!hasHiddenCommunityPosts &&
                    confirmedFriendIds.size === 0 &&
                    onOpenFriendsTab && (
                      <button
                        type="button"
                        onClick={onOpenFriendsTab}
                        className="min-h-[44px] px-5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-2"
                      >
                        <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>{t.findFriendsBtn}</span>
                      </button>
                    )}
                </div>
              </div>
            );
          })()
        ) : (
          <div className="space-y-4">
            {filteredPosts.map((post) => {
              const author = users.find((u) => u.id === post.authorId);
              return (
                <PostCard
                  key={post.id}
                  post={post}
                  author={author}
                  authorVerified={Boolean(verifiedBadges?.[post.authorId])}
                  currentUserId={currentUser.id}
                  currentUserName={currentUser.name}
                  t={t}
                  onToggleLike={onToggleLike}
                  onAddComment={onAddComment}
                  onSaveAnalysis={onSaveAnalysis}
                  onShare={onShare}
                  onDeletePost={onDeletePost}
                  onOpenReels={(clickedPost) => {
                    const idx = videoPosts.findIndex((vp) => vp.id === clickedPost.id);
                    setReelsIndex(idx >= 0 ? idx : 0);
                  }}
                />
              );
            })}
          </div>
        )}
      </div>
        </>
      )}

      {reelsIndex !== null && videoPosts.length > 0 && (
        <VideoReelsModal
          open={true}
          initialIndex={reelsIndex}
          t={t}
          onClose={() => setReelsIndex(null)}
          feed={{
            kind: 'community',
            posts: videoPosts,
            users,
            currentUserId: currentUser.id,
            onToggleLike,
            onAddComment,
            onShare,
          }}
        />
      )}
    </section>
  );
}
