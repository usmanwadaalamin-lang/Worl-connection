import { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Gift,
  Headphones,
  Link2,
  Loader2,
  Lock,
  Plus,
  Search,
  Share2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ArenaTabId } from '../lib/growthHub';
import {
  FriendRequestItem,
  GroupRoom,
  UserProfile,
  VerifiedBadgeItem,
} from '../types/social';
import { Translations } from '../lib/i18n';
import {
  buildFriendInviteLink,
  shareOrCopyInviteLink,
} from '../lib/inviteLinks';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';

interface CommunitiesViewProps {
  groups: GroupRoom[];
  users: UserProfile[];
  currentUserId: string;
  confirmedFriendIds: Set<string>;
  incomingRequests: FriendRequestItem[];
  sentRequestIds: Set<string>;
  verifiedBadges?: Record<string, VerifiedBadgeItem>;
  busyUserIds?: Set<string>;
  t: Translations;
  onOpenCreateGroup: () => void;
  onOpenGroup: (groupId: string) => void;
  onOpenPrivateChat: (userId: string) => void;
  onSendFriendRequest: (userId: string) => void;
  onConfirmFriendRequest: (requesterId: string) => void;
  onRemoveFriendOrRequest: (targetUserId: string) => void;
  onOpenArena?: (subTab: ArenaTabId) => void;
  onShowToast?: (msg: string) => void;
}

export function CommunitiesView({
  groups,
  users,
  currentUserId,
  confirmedFriendIds,
  incomingRequests,
  sentRequestIds,
  verifiedBadges,
  busyUserIds,
  t,
  onOpenCreateGroup,
  onOpenGroup,
  onOpenPrivateChat,
  onSendFriendRequest,
  onConfirmFriendRequest,
  onRemoveFriendOrRequest,
  onOpenArena,
  onShowToast,
}: CommunitiesViewProps) {
  const [query, setQuery] = useState('');
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(
        `wc_dismissed_friend_suggestions_${currentUserId}`,
      );
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string')
        : [];
    } catch {
      return [];
    }
  });
  const [linkCopied, setLinkCopied] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(
        `wc_dismissed_friend_suggestions_${currentUserId}`,
      );
      if (!raw) {
        setDismissedIds([]);
        return;
      }
      const parsed = JSON.parse(raw);
      setDismissedIds(
        Array.isArray(parsed)
          ? parsed.filter((id): id is string => typeof id === 'string')
          : [],
      );
    } catch {
      setDismissedIds([]);
    }
  }, [currentUserId]);

  const dismissSuggestion = (targetId: string) => {
    setDismissedIds((prev) => {
      if (prev.includes(targetId)) return prev;
      const next = [...prev, targetId];
      try {
        localStorage.setItem(
          `wc_dismissed_friend_suggestions_${currentUserId}`,
          JSON.stringify(next),
        );
      } catch {
        // Ignore storage quota issues
      }
      return next;
    });
  };

  const restoreDismissedSuggestions = () => {
    setDismissedIds([]);
    try {
      localStorage.removeItem(`wc_dismissed_friend_suggestions_${currentUserId}`);
    } catch {
      // Ignore storage errors
    }
  };

  const handleShareFriendLink = async () => {
    const url = buildFriendInviteLink(currentUserId);
    if (!url) return;
    const outcome = await shareOrCopyInviteLink({
      title: t.friendsTitle,
      text: `${t.friendsTitle} · ${t.appName}`,
      url,
    });
    if (outcome === 'copied') {
      setLinkCopied(true);
      onShowToast?.(t.friendLinkCopiedToast);
      window.setTimeout(() => setLinkCopied(false), 2200);
    }
  };

  const q = query.trim().toLowerCase();
  const matchesQuery = (u: UserProfile) =>
    !q ||
    u.name.toLowerCase().includes(q) ||
    u.handle.toLowerCase().includes(q);

  const peers = users.filter((u) => u.id !== currentUserId);
  const userById = new Map(peers.map((u) => [u.id, u]));
  const incomingRequesterIds = new Set(
    incomingRequests.map((r) => r.requesterId),
  );
  const dismissedSet = new Set(dismissedIds);

  const filteredIncomingRequests = incomingRequests.filter((req) => {
    const requester = userById.get(req.requesterId);
    return requester ? matchesQuery(requester) : !q;
  });

  const confirmedFriends = peers.filter(
    (u) => confirmedFriendIds.has(u.id) && matchesQuery(u),
  );

  const suggestions = peers.filter((u) => {
    if (confirmedFriendIds.has(u.id)) return false;
    if (incomingRequesterIds.has(u.id)) return false;
    if (!q && dismissedSet.has(u.id)) return false;
    return matchesQuery(u);
  });

  return (
    <section aria-label={t.friendsTitle} className="space-y-4 sm:space-y-5">
      {/* Top Bar: Abokai Title, Search & Private Friend Invite Link */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/90 rounded-3xl p-4 sm:p-5 space-y-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.friendsTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.friendsOnlyLockedDesc}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleShareFriendLink()}
            className="min-h-[40px] px-4 rounded-2xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shadow-xs shadow-emerald-600/20 transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {linkCopied ? (
              <Check className="w-4 h-4 shrink-0" />
            ) : (
              <Share2 className="w-4 h-4 shrink-0" />
            )}
            <span>
              {linkCopied ? t.friendLinkCopiedToast : t.shareFriendLinkBtn}
            </span>
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPeoplePlaceholder}
            aria-label={t.searchPeoplePlaceholder}
            className="w-full min-h-[44px] pl-10 pr-4 rounded-2xl bg-slate-100/90 dark:bg-slate-800/85 border border-transparent focus:border-emerald-500/40 focus:bg-white dark:focus:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 transition-all"
          />
        </div>

        {onOpenArena && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onOpenArena('referral')}
              className="min-h-[40px] px-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Gift className="w-4 h-4 shrink-0" />
              <span className="truncate">Referral &amp; Rewards</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenArena('spaces')}
              className="min-h-[40px] px-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Headphones className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">Live Audio Spaces</span>
            </button>
          </div>
        )}
      </div>

      {/* Section 1: Friend Requests (Buƙatar ƙara aboki -> Tabbatar / Goge) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/90 rounded-3xl p-4 sm:p-5 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.friendRequestsTitle}
            </h3>
            {incomingRequests.length > 0 && (
              <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-xs font-bold inline-flex items-center justify-center tabular-nums">
                {incomingRequests.length}
              </span>
            )}
          </div>
          <Link2 className="w-4 h-4 text-slate-400 shrink-0" />
        </div>

        {filteredIncomingRequests.length === 0 ? (
          <p className="py-3 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
            {q ? t.noSearchResultsHint : t.noFriendRequestsHint}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-slate-100 dark:border-slate-800/80">
            {filteredIncomingRequests.map((req) => {
              const requester = userById.get(req.requesterId);
              const displayName = requester?.name || 'Member';
              const displayHandle = requester?.handle || '';
              const isBusy = Boolean(busyUserIds?.has(req.requesterId));
              return (
                <div
                  key={req.id}
                  className="py-3.5 flex items-start gap-3.5"
                >
                  <Avatar
                    name={displayName}
                    src={requester?.avatarUrl}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate inline-flex items-center gap-1">
                          <span className="truncate">{displayName}</span>
                          <VerifiedBadge
                            verified={Boolean(verifiedBadges?.[req.requesterId])}
                            label={t.verifiedMemberTag}
                          />
                        </p>
                        {displayHandle && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {displayHandle}
                          </p>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {req.createdAt}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onConfirmFriendRequest(req.requesterId)}
                        className="min-h-[42px] px-3 rounded-2xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 shadow-xs shadow-emerald-600/15 transition-all inline-flex items-center justify-center gap-1.5"
                      >
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        ) : (
                          <UserCheck className="w-4 h-4 shrink-0" />
                        )}
                        <span>{t.confirmFriendBtn}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onRemoveFriendOrRequest(req.requesterId)}
                        className="min-h-[42px] px-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <X className="w-4 h-4 shrink-0" />
                        <span>{t.deleteRequestBtn}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 2: Confirmed Mutual Friends (Visible & Unlocked for Private Chat / Calls / Presence) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/90 rounded-3xl p-4 sm:p-5 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.yourFriendsTitle}
          </h3>
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {confirmedFriendIds.size}
          </span>
        </div>

        {confirmedFriends.length === 0 ? (
          <div className="py-5 px-3 text-center space-y-1.5 border-t border-slate-100 dark:border-slate-800">
            <Lock className="w-5 h-5 text-emerald-600 mx-auto" />
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              {q ? t.noSearchResultsHint : t.noFriendsYetTitle}
            </p>
            {!q && (
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {t.noFriendsYetDesc}
              </p>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-slate-100 dark:border-slate-800/80">
            {confirmedFriends.map((friend) => {
              const isBusy = Boolean(busyUserIds?.has(friend.id));
              return (
              <div
                key={friend.id}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={friend.name}
                    src={friend.avatarUrl}
                    size="md"
                    online={friend.isOnline}
                  />
                  <div className="min-w-0">
                    <p className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate inline-flex items-center gap-1">
                      <span className="truncate">{friend.name}</span>
                      <VerifiedBadge
                        verified={Boolean(verifiedBadges?.[friend.id])}
                        label={t.verifiedMemberTag}
                      />
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {friend.handle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenPrivateChat(friend.id)}
                    className="min-h-[40px] px-3.5 rounded-2xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs shadow-emerald-600/15 transition-all"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{t.privateChatLabel}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onRemoveFriendOrRequest(friend.id)}
                    aria-label={t.unfriendBtn}
                    title={t.unfriendBtn}
                    className="min-h-[40px] px-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40 dark:hover:text-rose-300 disabled:opacity-60 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    {isBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UserMinus className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">{t.unfriendBtn}</span>
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 3: People You May Know (Ƙara aboki / Cire — No online presence or chat until confirmed) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/90 rounded-3xl p-4 sm:p-5 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.findFriendsTitle}
          </h3>
          <div className="flex items-center gap-2.5">
            {!q && dismissedIds.length > 0 && (
              <button
                type="button"
                onClick={restoreDismissedSuggestions}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                {t.showDismissedSuggestionsBtn}
              </button>
            )}
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {suggestions.length}
            </span>
          </div>
        </div>

        {suggestions.length === 0 ? (
          <div className="py-4 text-center space-y-2.5 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.noSearchResultsHint}
            </p>
            {!q && dismissedIds.length > 0 && (
              <button
                type="button"
                onClick={restoreDismissedSuggestions}
                className="min-h-[36px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                {t.showDismissedSuggestionsBtn}
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-slate-100 dark:border-slate-800/80">
            {suggestions.map((user) => {
              const isSent = sentRequestIds.has(user.id);
              const isBusy = Boolean(busyUserIds?.has(user.id));
              return (
                <div
                  key={user.id}
                  className="py-3.5 flex items-start gap-3.5"
                >
                  <Avatar
                    name={user.name}
                    src={user.avatarUrl}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="min-w-0">
                      <p className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate inline-flex items-center gap-1">
                        <span className="truncate">{user.name}</span>
                        <VerifiedBadge
                          verified={Boolean(verifiedBadges?.[user.id])}
                          label={t.verifiedMemberTag}
                        />
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {user.handle}
                      </p>
                    </div>

                    {isSent ? (
                      <div className="grid grid-cols-2 gap-2">
                        <span className="min-h-[42px] px-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>{t.friendRequestSentBtn}</span>
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onRemoveFriendOrRequest(user.id)}
                          className="min-h-[42px] px-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-1.5"
                        >
                          {isBusy ? (
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          ) : (
                            <X className="w-4 h-4 shrink-0" />
                          )}
                          <span>{t.cancelRequestBtn}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onSendFriendRequest(user.id)}
                          className="min-h-[42px] px-3 rounded-2xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 shadow-xs shadow-emerald-600/15 transition-all inline-flex items-center justify-center gap-1.5"
                        >
                          {isBusy ? (
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          ) : (
                            <UserPlus className="w-4 h-4 shrink-0" />
                          )}
                          <span>{t.addFriendBtn}</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => dismissSuggestion(user.id)}
                          className="min-h-[42px] px-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-1.5"
                        >
                          <X className="w-4 h-4 shrink-0" />
                          <span>{t.removeSuggestionBtn}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 4: Groups (WhatsApp Groups) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/90 rounded-3xl p-4 sm:p-5 space-y-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.filterGroups}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.createGroupSub}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCreateGroup}
            className="min-h-[40px] px-3.5 rounded-2xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shadow-xs shadow-emerald-600/15 transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t.createGroup}</span>
          </button>
        </div>

        {groups.length === 0 ? (
          <div className="py-6 text-center space-y-2 border-t border-slate-100 dark:border-slate-800">
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.emptyGroupsTitle}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {t.emptyGroupsDesc}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-slate-100 dark:border-slate-800/80">
            {groups.map((grp) => (
              <button
                key={grp.id}
                type="button"
                onClick={() => onOpenGroup(grp.id)}
                className="w-full py-3 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-2xl px-2 transition-colors min-h-[60px]"
              >
                <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {grp.name}
                    </p>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {grp.updatedAt}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {grp.lastMessage ||
                      grp.description ||
                      `${grp.memberIds.length} ${t.membersWord}`}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
