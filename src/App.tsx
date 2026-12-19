import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Bell,
  Bot,
  CircleDot,
  GraduationCap,
  HardDrive,
  KeyRound,
  LayoutGrid,
  Loader2,
  LogOut,
  MessageSquare,
  Plus,
  Sheet,
  Store,
  Award,
  ChevronRight,
  Trophy,
  Tv,
  User as UserIcon,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import {
  ActiveConversation,
  AppSettings,
  CallSession,
  ChannelRoom,
  ChatMessage,
  ChatThreadSummary,
  CreatorEarningsSummary,
  DataTransactionItem,
  DataWalletSummary,
  FriendRequestItem,
  GroupRoom,
  NotificationItem,
  PayoutRequestItem,
  Post,
  ServiceTabId,
  SponsoredPost,
  TabId,
  UserProfile,
  VerifiedBadgeItem,
} from './types/social';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import {
  addFirestoreComment,
  confirmFriendRequest,
  createFirestoreChannel,
  createFirestoreGroup,
  createFirestorePost,
  createSponsoredPost,
  deleteFirestorePost,
  deleteSponsoredPost,
  ensureUserProfile,
  formatFirestoreTime,
  grantChannelVipAccess,
  joinFirestoreGroupByInvite,
  markAllFirestoreNotificationsRead,
  markFirestoreNotificationRead,
  markRoomReadCursor,
  PostMediaAttachment,
  removeFriendOrRequest,
  resolveChannelInvite,
  revokeChannelVipAccess,
  saveFirestorePostAnalysis,
  sendFriendRequest,
  subscribeUserDataTransactions,
  subscribeUserDataWallet,
  toggleFirestoreChannelFollow,
  toggleFirestoreFollow,
  toggleFirestoreLike,
  toggleSponsoredPostStatus,
  updateFirestoreChannelVipSettings,
  updateFirestoreGroupMembers,
  updateFirestoreProfile,
  updateUserPresence,
} from './lib/firestoreSocial';
import { subscribeActiveVerifiedBadges } from './lib/firestoreServices';
import {
  parsePendingFriendInviteFromUrl,
  parsePendingRoomInviteFromUrl,
  PendingRoomInvite,
} from './lib/inviteLinks';
import { getTranslations, Language } from './lib/i18n';
import { usePWAInstall } from './lib/usePWAInstall';
import { useWebNotifications } from './lib/useWebNotifications';
import { useChatLiveLocation } from './lib/useChatLiveLocation';
import { syncAppIconBadge } from './lib/notifications';
import { useBackHandler } from './lib/backNavigation';
import { Avatar } from './components/Avatar';
import { AuthPage } from './components/AuthPage';
import { BuyDataModal } from './components/BuyDataModal';
import { CreatePostModal } from './components/CreatePostModal';
import { CreateRoomModal, RoomModalMode } from './components/CreateRoomModal';
import { SponsoredPostModal } from './components/SponsoredPostModal';
import { VipChannelModal } from './components/VipChannelModal';
import { CallOverlay, OutgoingCallDraft } from './components/CallOverlay';
import { GroupMeetOverlay } from './components/GroupMeetOverlay';
import { ChatView } from './components/ChatView';
import { UpdatesView } from './components/UpdatesView';
import { CommunitiesView } from './components/CommunitiesView';
import { NotificationsView } from './components/NotificationsView';
import { ProfileView } from './components/ProfileView';
import { DeepThinkPanel } from './components/DeepThinkPanel';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { LegalDocKind, LegalPage } from './components/LegalPage';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { NotificationPromptBanner } from './components/NotificationPromptBanner';
import { ServicesHubModal } from './components/ServicesHubModal';
import { AdminChannelDriveModal } from './components/AdminChannelDriveModal';
import { AdminBusinessLedger } from './components/admin/AdminBusinessLedger';
import { DeveloperApiModal } from './components/admin/DeveloperApiModal';
import { ChannelGroupBotModal } from './components/ChannelGroupBotModal';
import { UsyFxAcademyClassroom } from './components/academy/UsyFxAcademyClassroom';
import { UsyFxArenaView } from './components/UsyFxArenaView';
import {
  DataPromoAdminModal,
  LowDataPromoBanner,
} from './components/LowDataPromoBanner';
import { EducationalDisclaimer } from './components/EducationalDisclaimer';
import {
  ArenaTabId,
  capturePendingReferralFromUrl,
  claimReferralOnServer,
  clearPendingReferralUid,
  DataPromoConfig,
  DEFAULT_DATA_PROMO_CONFIG,
  fetchDataPromoConfig,
} from './lib/growthHub';
import {
  BotScheduleItem,
  BotTargetKind,
  generateBotBroadcastDraft,
  loadBotSchedules,
  loadGroupAutoReplyMap,
  markBotScheduleExecuted,
  publishBotBroadcastToTarget,
} from './lib/botAutomation';

const SETTINGS_STORAGE_KEY = 'al_amana_settings_v2';

function loadSettings(): AppSettings {
  try {
    const raw =
      localStorage.getItem(SETTINGS_STORAGE_KEY) ||
      localStorage.getItem('al_amana_settings_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<
        AppSettings & { hausaLabels?: boolean }
      >;
      const lang: Language =
        parsed.language === 'en' || parsed.language === 'ha'
          ? parsed.language
          : parsed.hausaLabels === false
            ? 'en'
            : 'ha';
      return {
        darkMode: Boolean(parsed.darkMode),
        language: lang,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { darkMode: false, language: 'ha' };
}

function computeIsVerified(user: User | null): boolean {
  if (!user) return false;
  if (user.emailVerified) return true;
  if (user.phoneNumber && user.phoneNumber.trim().length >= 5) return true;
  return user.providerData.some(
    (p) => p.providerId === 'google.com' || p.providerId === 'phone',
  );
}

function getLegalKindFromPath(pathname: string): LegalDocKind | null {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/privacy') return 'privacy';
  if (clean === '/terms') return 'terms';
  return null;
}

export default function App() {
  const [legalPage, setLegalPage] = useState<LegalDocKind | null>(() =>
    typeof window !== 'undefined'
      ? getLegalKindFromPath(window.location.pathname)
      : null,
  );
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [profileReadyUid, setProfileReadyUid] = useState<string | null>(null);
  const authUid = authUser?.uid ?? null;
  const authUserRef = useRef<User | null>(null);
  authUserRef.current = authUser;

  const [tab, setTab] = useState<TabId>('chat');
  const [updatesSubTab, setUpdatesSubTab] = useState<'community' | 'youtube'>('community');
  const [rawUsers, setRawUsers] = useState<
    Array<Omit<UserProfile, 'following' | 'followersCount' | 'followingCount'>>
  >([]);
  const [sentFollowIds, setSentFollowIds] = useState<Set<string>>(new Set());
  const [friendRequests, setFriendRequests] = useState<FriendRequestItem[]>([]);
  const [followerCounts, setFollowerCounts] = useState<Map<string, number>>(
    new Map(),
  );
  const [followingCounts, setFollowingCounts] = useState<Map<string, number>>(
    new Map(),
  );
  const [posts, setPosts] = useState<Post[]>([]);
  const [sponsoredPosts, setSponsoredPosts] = useState<SponsoredPost[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [dmThreads, setDmThreads] = useState<ChatThreadSummary[]>([]);
  const [groups, setGroups] = useState<GroupRoom[]>([]);
  const [channels, setChannels] = useState<ChannelRoom[]>([]);
  const [creatorEarnings, setCreatorEarnings] =
    useState<CreatorEarningsSummary | null>(null);
  const [payoutRequests, setPayoutRequests] = useState<PayoutRequestItem[]>([]);
  const [adminPayoutRequests, setAdminPayoutRequests] = useState<PayoutRequestItem[]>([]);
  const [dataWallet, setDataWallet] = useState<DataWalletSummary | null>(null);
  const [dataTransactions, setDataTransactions] = useState<DataTransactionItem[]>([]);
  const [followedChannelIds, setFollowedChannelIds] = useState<Set<string>>(
    new Set(),
  );
  const [readSeqByRoom, setReadSeqByRoom] = useState<Map<string, number>>(
    new Map(),
  );
  const [presenceNowMs, setPresenceNowMs] = useState<number>(() => Date.now());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  const t = useMemo(() => getTranslations(settings.language), [settings.language]);

  const [deepThinkMessages, setDeepThinkMessages] = useState<ChatMessage[]>(
    () => [
      {
        id: 'dt-welcome',
        sender: 'them',
        text: getTranslations(loadSettings().language).deepThinkWelcome,
        timestamp: 'Just now',
      },
    ],
  );
  const [activeConversation, setActiveConversation] =
    useState<ActiveConversation>({ kind: 'deep_think' });
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [buyDataModalOpen, setBuyDataModalOpen] = useState(false);
  const [buyDataInitialFund, setBuyDataInitialFund] = useState(false);
  const [servicesHubOpen, setServicesHubOpen] = useState(false);
  const [activeServiceTab, setActiveServiceTab] = useState<ServiceTabId>('bills');
  const [verifiedBadges, setVerifiedBadges] = useState<
    Record<string, VerifiedBadgeItem>
  >({});
  const [composerMediaPick, setComposerMediaPick] = useState<
    'image' | 'video' | null
  >(null);
  const [sponsoredModalOpen, setSponsoredModalOpen] = useState(false);
  const [adminDriveStudioOpen, setAdminDriveStudioOpen] = useState(false);
  const [developerApiModalOpen, setDeveloperApiModalOpen] = useState(false);
  const [botModalOpen, setBotModalOpen] = useState(false);
  const [botModalInitialTarget, setBotModalInitialTarget] = useState<{
    kind?: BotTargetKind;
    id?: string;
  }>({});
  const [arenaSubTab, setArenaSubTab] = useState<ArenaTabId>('prop');
  const [dataPromoConfig, setDataPromoConfig] = useState<DataPromoConfig>(
    () => ({ ...DEFAULT_DATA_PROMO_CONFIG }),
  );
  const [dataPromoModalOpen, setDataPromoModalOpen] = useState(false);
  const [dataPromoPreview, setDataPromoPreview] = useState(false);
  const [pendingReferralUid, setPendingReferralUid] = useState<string | null>(
    () => capturePendingReferralFromUrl(),
  );
  const claimedReferralRef = useRef<string | null>(null);
  const [botSchedules, setBotSchedules] = useState<BotScheduleItem[]>([]);
  const [groupAutoReplyMap, setGroupAutoReplyMap] = useState<
    Record<string, boolean>
  >({});
  const botSchedulerRunningRef = useRef(false);
  const [vipManagingChannelId, setVipManagingChannelId] = useState<
    string | null
  >(null);
  const [roomModalMode, setRoomModalMode] = useState<RoomModalMode | null>(
    null,
  );
  const [editingGroup, setEditingGroup] = useState<GroupRoom | null>(null);
  const [outgoingCall, setOutgoingCall] = useState<OutgoingCallDraft | null>(
    null,
  );
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);
  const [activeGroupMeet, setActiveGroupMeet] = useState<{
    group: GroupRoom;
    mode: 'video' | 'audio';
  } | null>(null);
  const [activeGroupMeetsMap, setActiveGroupMeetsMap] = useState<
    Record<
      string,
      { count: number; startedAtMs: number; hostName: string; screenSharing: boolean }
    >
  >({});
  const [pendingInvite, setPendingInvite] = useState<PendingRoomInvite | null>(
    () => parsePendingRoomInviteFromUrl(),
  );
  const [pendingFriendInviteId, setPendingFriendInviteId] = useState<
    string | null
  >(() => parsePendingFriendInviteFromUrl());
  const processingInviteRef = useRef(false);
  const processingFriendInviteRef = useRef(false);
  const [busyFriendIds, setBusyFriendIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [toast, setToast] = useState<string | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const pwa = usePWAInstall();
  const webNotif = useWebNotifications();
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? !window.matchMedia('(min-width: 768px)').matches
      : true,
  );

  const [dmSyncTick, setDmSyncTick] = useState(0);
  const [groupsSyncTick, setGroupsSyncTick] = useState(0);
  const [channelsSyncTick, setChannelsSyncTick] = useState(0);
  const [notifSyncTick, setNotifSyncTick] = useState(0);

  const dmAlertBaselineRef = useRef<Map<string, number> | null>(null);
  const groupAlertBaselineRef = useRef<Map<string, number> | null>(null);
  const channelAlertBaselineRef = useRef<Map<string, number> | null>(null);
  const notifAlertBaselineRef = useRef<Set<string> | null>(null);
  const lastAlertedCallIdRef = useRef<string | null>(null);
  const pendingOpenChatRef = useRef<string | null>(
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('openChat')
      : null,
  );

  const isOwnerAdmin = Boolean(
    authUser?.email &&
      authUser.email.toLowerCase() === 'usmanwadaalamin@gmail.com' &&
      authUser.emailVerified,
  );
  const isAdminUser = useMemo(
    () =>
      isOwnerAdmin ||
      Boolean(
        authUid &&
          isEmailVerified &&
          rawUsers.some((u) => u.id === authUid && u.role === 'admin'),
      ),
    [isOwnerAdmin, authUid, isEmailVerified, rawUsers],
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.darkMode);
    document.documentElement.lang = settings.language;
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors
    }
  }, [settings]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      const verified = computeIsVerified(user);
      setAuthUser(user);
      setIsEmailVerified(verified);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    setProfileReadyUid(null);
    if (!authReady || !authUid || !isEmailVerified) return;
    let active = true;
    let retryTimer: number | null = null;
    let errorAttempts = 0;

    const scheduleRetry = (delayMs: number) => {
      if (!active) return;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(attemptEnsure, delayMs);
    };

    const attemptEnsure = () => {
      const current = authUserRef.current ?? auth.currentUser;
      if (!current) return;
      ensureUserProfile(current)
        .then((ok) => {
          if (!active) return;
          if (ok) {
            setProfileReadyUid(current.uid);
          } else {
            scheduleRetry(5000);
          }
        })
        .catch((err) => {
          console.error(err);
          if (!active || errorAttempts >= 4) return;
          errorAttempts += 1;
          void current.getIdToken().catch(() => {});
          scheduleRetry(3500 * errorAttempts);
        });
    };

    attemptEnsure();
    const handleOnline = () => {
      if (active) attemptEnsure();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      active = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener('online', handleOnline);
    };
  }, [authReady, authUid, isEmailVerified]);

  useEffect(() => {
    if (!authReady || !authUid || !isEmailVerified || !pendingInvite) return;
    if (processingInviteRef.current) return;
    processingInviteRef.current = true;
    const invite = pendingInvite;
    const uid = authUid;
    setToast(t.joiningViaLinkToast);

    const runInvite = async () => {
      try {
        if (invite.kind === 'group') {
          const result = await joinFirestoreGroupByInvite({
            groupId: invite.id,
            userId: uid,
          });
          if (result.full) {
            setToast(t.groupFullErr);
            return;
          }
          setActiveConversation({ kind: 'group', groupId: invite.id });
          setMobileThreadOpen(true);
          setTab('chat');
          setToast(`${t.joinedGroupToast} (${result.name})`);
        } else {
          const result = await resolveChannelInvite({
            channelId: invite.id,
            userId: uid,
          });
          if (!result.isVip && !result.isOwner) {
            setFollowedChannelIds((prev) => {
              const next = new Set(prev);
              next.add(invite.id);
              return next;
            });
          }
          setActiveConversation({ kind: 'channel', channelId: invite.id });
          setMobileThreadOpen(true);
          setTab('chat');
          setToast(`${t.joinedChannelToast} (${result.name})`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('not found') || msg.includes('invalid')) {
          setToast(t.inviteNotFoundErr);
        } else {
          setToast(err instanceof Error ? err.message : t.inviteNotFoundErr);
        }
      } finally {
        setPendingInvite(null);
        processingInviteRef.current = false;
      }
    };

    void runInvite();
  }, [authReady, authUid, isEmailVerified, pendingInvite, t]);

  useEffect(() => {
    if (!authReady || !authUid || !isEmailVerified || !pendingFriendInviteId) return;
    if (processingFriendInviteRef.current) return;
    processingFriendInviteRef.current = true;
    const targetUserId = pendingFriendInviteId;
    const uid = authUid;
    const current = authUserRef.current ?? auth.currentUser;
    const myName =
      current?.displayName ||
      current?.email?.split('@')[0] ||
      current?.phoneNumber ||
      'Member';

    const runFriendInvite = async () => {
      try {
        if (targetUserId === uid) return;
        setMobileThreadOpen(false);
        setTab('communities');
        const outcome = await sendFriendRequest({
          currentUserId: uid,
          currentUserName: myName,
          targetUserId,
        });
        setToast(
          outcome === 'accepted'
            ? t.friendConfirmedToast
            : t.friendRequestSentToast,
        );
      } catch (err) {
        setToast(err instanceof Error ? err.message : t.inviteNotFoundErr);
      } finally {
        setPendingFriendInviteId(null);
        processingFriendInviteRef.current = false;
      }
    };

    void runFriendInvite();
  }, [authReady, authUid, isEmailVerified, pendingFriendInviteId, t]);

  useEffect(() => {
    const timer = window.setInterval(() => setPresenceNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!authReady || !authUid || !isEmailVerified || profileReadyUid !== authUid) return;
    const uid = authUid;
    let lastBeatMs = 0;

    const sendHeartbeat = (online: boolean, force = false) => {
      const now = Date.now();
      if (online && !force && now - lastBeatMs < 15000) return;
      lastBeatMs = now;
      void updateUserPresence(uid, online);
    };

    sendHeartbeat(
      typeof document === 'undefined' || document.visibilityState === 'visible',
      true,
    );

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat(true, true);
      }
    }, 90000);

    const onVisibility = () => {
      sendHeartbeat(document.visibilityState === 'visible', true);
    };

    const onPageHide = () => {
      void updateUserPresence(uid, false);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [authReady, authUid, isEmailVerified, profileReadyUid]);

  useEffect(() => {
    if (!authReady || !authUid || !isEmailVerified) {
      dmAlertBaselineRef.current = null;
      groupAlertBaselineRef.current = null;
      channelAlertBaselineRef.current = null;
      notifAlertBaselineRef.current = null;
      lastAlertedCallIdRef.current = null;
      setDmSyncTick(0);
      setGroupsSyncTick(0);
      setChannelsSyncTick(0);
      setNotifSyncTick(0);
      setCreatorEarnings(null);
      setPayoutRequests([]);
      setDataWallet(null);
      setDataTransactions([]);
      return;
    }
    const uid = authUid;
    void (authUserRef.current ?? auth.currentUser)?.getIdToken().catch(() => {});
    dmAlertBaselineRef.current = null;
    groupAlertBaselineRef.current = null;
    channelAlertBaselineRef.current = null;
    notifAlertBaselineRef.current = null;
    lastAlertedCallIdRef.current = null;
    setDmSyncTick(0);
    setGroupsSyncTick(0);
    setChannelsSyncTick(0);
    setNotifSyncTick(0);

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), where('isPublic', '==', true)),
      (snap) => {
        const list = snap.docs.map((d) => {
          const data = d.data();
          const lastActiveAtMs =
            data.lastActiveAt instanceof Timestamp
              ? data.lastActiveAt.toMillis()
              : 0;
          return {
            id: d.id,
            name: String(data.name ?? 'Member'),
            handle: String(data.handle ?? '@member'),
            bio: String(data.bio ?? ''),
            avatarUrl: String(data.avatarUrl ?? ''),
            isOnline: Boolean(data.isOnline),
            lastActiveAtMs,
            role:
              data.role === 'admin' || data.role === 'student'
                ? data.role
                : undefined,
            isVip: Boolean(data.isVip),
          };
        });
        setRawUsers(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'users');
      },
    );

    const unsubPosts = onSnapshot(
      query(collection(db, 'posts'), where('visibility', '==', 'public')),
      (snap) => {
        const list: Post[] = snap.docs.map((d) => {
          const data = d.data();
          const { label, ms } = formatFirestoreTime(data.createdAt);
          return {
            id: d.id,
            authorId: String(data.authorId ?? ''),
            user: String(data.authorName ?? 'Member'),
            handle: String(data.authorHandle ?? '@member'),
            authorAvatarUrl: String(data.authorAvatarUrl ?? ''),
            text: String(data.text ?? ''),
            likes: Number(data.likesCount ?? 0),
            liked: false,
            commentsCount: Number(data.commentsCount ?? 0),
            comments: [],
            createdAt: label,
            createdAtMs: ms,
            analysis:
              typeof data.analysis === 'string' ? data.analysis : undefined,
            mediaId:
              typeof data.mediaId === 'string' ? data.mediaId : undefined,
            mediaUrl:
              typeof data.mediaUrl === 'string' ? data.mediaUrl : undefined,
            mediaType:
              data.mediaType === 'image' || data.mediaType === 'video'
                ? data.mediaType
                : undefined,
            mediaMimeType:
              typeof data.mediaMimeType === 'string'
                ? data.mediaMimeType
                : undefined,
            mediaPoster:
              typeof data.mediaPoster === 'string'
                ? data.mediaPoster
                : undefined,
            mediaDuration:
              typeof data.mediaDuration === 'number'
                ? data.mediaDuration
                : undefined,
            mediaWidth:
              typeof data.mediaWidth === 'number' ? data.mediaWidth : undefined,
            mediaHeight:
              typeof data.mediaHeight === 'number'
                ? data.mediaHeight
                : undefined,
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setPosts(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'posts');
      },
    );

    const unsubNotifications = onSnapshot(
      query(collection(db, 'notifications'), where('recipientId', '==', uid)),
      (snap) => {
        const list: NotificationItem[] = snap.docs.map((d) => {
          const data = d.data();
          const { label, ms } = formatFirestoreTime(data.createdAt);
          return {
            id: d.id,
            type: (data.type as NotificationItem['type']) ?? 'like',
            actor: String(data.actorName ?? 'Someone'),
            actorId: typeof data.actorId === 'string' ? data.actorId : undefined,
            message: String(data.message ?? ''),
            time: label,
            createdAtMs: ms,
            read: Boolean(data.read),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setNotifications(list);
        setNotifSyncTick((tick) => tick + 1);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'notifications');
      },
    );

    let friendReqAMap = new Map<string, FriendRequestItem>();
    let friendReqBMap = new Map<string, FriendRequestItem>();
    let readyFriendsA = false;
    let readyFriendsB = false;

    const syncFriendRequests = () => {
      if (!readyFriendsA || !readyFriendsB) return;
      const merged = new Map<string, FriendRequestItem>([
        ...friendReqAMap,
        ...friendReqBMap,
      ]);
      const list = Array.from(merged.values()).sort(
        (a, b) => b.updatedAtMs - a.updatedAtMs,
      );
      setFriendRequests(list);
    };

    const parseFriendReq = (
      id: string,
      data: Record<string, unknown>,
    ): FriendRequestItem => {
      const created = formatFirestoreTime(data.createdAt);
      const updated = formatFirestoreTime(data.updatedAt);
      return {
        id,
        participantA: String(data.participantA ?? ''),
        participantB: String(data.participantB ?? ''),
        requesterId: String(data.requesterId ?? ''),
        recipientId: String(data.recipientId ?? ''),
        status: data.status === 'accepted' ? 'accepted' : 'pending',
        createdAt: created.label,
        createdAtMs: created.ms,
        updatedAt: updated.label,
        updatedAtMs: updated.ms,
      };
    };

    const unsubFriendReqA = onSnapshot(
      query(collection(db, 'friendRequests'), where('participantA', '==', uid)),
      (snap) => {
        const next = new Map<string, FriendRequestItem>();
        for (const d of snap.docs) {
          next.set(d.id, parseFriendReq(d.id, d.data()));
        }
        friendReqAMap = next;
        readyFriendsA = true;
        syncFriendRequests();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'friendRequests');
      },
    );

    const unsubFriendReqB = onSnapshot(
      query(collection(db, 'friendRequests'), where('participantB', '==', uid)),
      (snap) => {
        const next = new Map<string, FriendRequestItem>();
        for (const d of snap.docs) {
          next.set(d.id, parseFriendReq(d.id, d.data()));
        }
        friendReqBMap = next;
        readyFriendsB = true;
        syncFriendRequests();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'friendRequests');
      },
    );

    let threadsAMap = new Map<string, ChatThreadSummary>();
    let threadsBMap = new Map<string, ChatThreadSummary>();
    let readyChatsA = false;
    let readyChatsB = false;

    const syncThreads = () => {
      if (!readyChatsA || !readyChatsB) return;
      const merged = new Map<string, ChatThreadSummary>([
        ...threadsAMap,
        ...threadsBMap,
      ]);
      const list = Array.from(merged.values()).sort(
        (a, b) => b.updatedAtMs - a.updatedAtMs,
      );
      setDmThreads(list);
      setDmSyncTick((tick) => tick + 1);
    };

    const parseThread = (
      id: string,
      data: Record<string, unknown>,
    ): ChatThreadSummary => {
      const partA = String(data.participantA ?? '');
      const partB = String(data.participantB ?? '');
      const isA = partA === uid;
      const unreadRaw = isA ? data.unreadCountA : data.unreadCountB;
      const { label, ms } = formatFirestoreTime(data.updatedAt);
      return {
        id,
        peerId: isA ? partB : partA,
        lastMessage: String(data.lastMessage ?? ''),
        lastSenderId:
          typeof data.lastSenderId === 'string' ? data.lastSenderId : undefined,
        unreadCount:
          typeof unreadRaw === 'number' && Number.isFinite(unreadRaw)
            ? Math.max(0, Math.round(unreadRaw))
            : 0,
        updatedAt: label,
        updatedAtMs: ms,
      };
    };

    const unsubChatsA = onSnapshot(
      query(collection(db, 'chats'), where('participantA', '==', uid)),
      (snap) => {
        const next = new Map<string, ChatThreadSummary>();
        for (const d of snap.docs) {
          next.set(d.id, parseThread(d.id, d.data()));
        }
        threadsAMap = next;
        readyChatsA = true;
        syncThreads();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'chats');
      },
    );

    const unsubChatsB = onSnapshot(
      query(collection(db, 'chats'), where('participantB', '==', uid)),
      (snap) => {
        const next = new Map<string, ChatThreadSummary>();
        for (const d of snap.docs) {
          next.set(d.id, parseThread(d.id, d.data()));
        }
        threadsBMap = next;
        readyChatsB = true;
        syncThreads();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'chats');
      },
    );

    const unsubGroups = onSnapshot(
      query(collection(db, 'groups'), where('memberIds', 'array-contains', uid)),
      (snap) => {
        const list: GroupRoom[] = snap.docs.map((d) => {
          const data = d.data();
          const { label, ms } = formatFirestoreTime(data.updatedAt);
          const rawMembers = Array.isArray(data.memberIds)
            ? data.memberIds.filter((id): id is string => typeof id === 'string')
            : [];
          return {
            id: d.id,
            creatorId: String(data.creatorId ?? ''),
            name: String(data.name ?? 'Group'),
            description: String(data.description ?? ''),
            memberIds: rawMembers,
            lastMessage: String(data.lastMessage ?? ''),
            lastSenderId:
              typeof data.lastSenderId === 'string'
                ? data.lastSenderId
                : undefined,
            messageSeq: Math.max(0, Number(data.messageSeq ?? 0)),
            updatedAt: label,
            updatedAtMs: ms,
          };
        });
        list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setGroups(list);
        setGroupsSyncTick((tick) => tick + 1);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'groups');
      },
    );

    const unsubChannels = onSnapshot(
      query(collection(db, 'channels'), where('visibility', '==', 'public')),
      (snap) => {
        const list: ChannelRoom[] = snap.docs.map((d) => {
          const data = d.data();
          const { label, ms } = formatFirestoreTime(data.updatedAt);
          const rawVipIds = Array.isArray(data.vipMemberIds)
            ? data.vipMemberIds.filter(
                (id): id is string => typeof id === 'string',
              )
            : undefined;
          return {
            id: d.id,
            creatorId: String(data.creatorId ?? ''),
            creatorName: String(data.creatorName ?? 'Creator'),
            name: String(data.name ?? 'Channel'),
            description: String(data.description ?? ''),
            followersCount: Number(data.followersCount ?? 0),
            lastMessage: String(data.lastMessage ?? ''),
            messageSeq: Math.max(0, Number(data.messageSeq ?? 0)),
            isVip: Boolean(data.isVip),
            vipBillingCycle:
              data.vipBillingCycle === 'once'
                ? 'once'
                : data.vipBillingCycle === 'weekly'
                  ? 'weekly'
                  : 'monthly',
            vipPriceLabel:
              typeof data.vipPriceLabel === 'string'
                ? data.vipPriceLabel
                : undefined,
            vipPaymentInfo:
              typeof data.vipPaymentInfo === 'string'
                ? data.vipPaymentInfo
                : undefined,
            priceNgn:
              typeof data.priceNgn === 'number' && Number.isFinite(data.priceNgn)
                ? data.priceNgn
                : undefined,
            bankCode:
              typeof data.bankCode === 'string' ? data.bankCode : undefined,
            bankName:
              typeof data.bankName === 'string' ? data.bankName : undefined,
            accountNumber:
              typeof data.accountNumber === 'string'
                ? data.accountNumber
                : undefined,
            accountName:
              typeof data.accountName === 'string'
                ? data.accountName
                : undefined,
            paystackSubaccountCode:
              typeof data.paystackSubaccountCode === 'string'
                ? data.paystackSubaccountCode
                : undefined,
            vipMemberIds: rawVipIds,
            updatedAt: label,
            updatedAtMs: ms,
          };
        });
        list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setChannels(list);
        setChannelsSyncTick((tick) => tick + 1);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'channels');
      },
    );

    const unsubReadStates = onSnapshot(
      query(collection(db, 'users', uid, 'readStates'), where('userId', '==', uid)),
      (snap) => {
        const next = new Map<string, number>();
        for (const d of snap.docs) {
          const data = d.data();
          const roomId = typeof data.roomId === 'string' ? data.roomId : d.id;
          next.set(roomId, Math.max(0, Number(data.lastReadSeq ?? 0)));
        }
        setReadSeqByRoom(next);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `users/${uid}/readStates`,
        );
      },
    );

    const mapPayoutDoc = (
      id: string,
      data: Record<string, unknown>,
      fallbackUid: string,
    ): PayoutRequestItem => {
      const { label, ms } = formatFirestoreTime(data.createdAt);
      const status =
        data.status === 'paid' ||
        data.status === 'processing' ||
        data.status === 'rejected'
          ? data.status
          : 'pending';
      return {
        id,
        creatorId: String(data.creatorId ?? fallbackUid),
        creatorName: String(data.creatorName ?? ''),
        amountNgn: Number(data.amountNgn ?? 0),
        bankCode:
          typeof data.bankCode === 'string' ? data.bankCode : undefined,
        bankName: String(data.bankName ?? ''),
        accountNumber: String(data.accountNumber ?? ''),
        accountName: String(data.accountName ?? ''),
        status,
        transferCode:
          typeof data.transferCode === 'string' ? data.transferCode : undefined,
        transferReference:
          typeof data.transferReference === 'string'
            ? data.transferReference
            : undefined,
        failureReason:
          typeof data.failureReason === 'string' ? data.failureReason : undefined,
        createdAt: label,
        createdAtMs: ms,
      };
    };

    const sponsoredQuery = isOwnerAdmin
      ? collection(db, 'sponsored_posts')
      : query(
          collection(db, 'sponsored_posts'),
          where('status', '==', 'active'),
        );

    let secondaryActive = true;
    let secondaryUnsubs: Array<() => void> = [];

    const secondaryTimer = window.setTimeout(() => {
      if (!secondaryActive) return;

      const unsubFollowing = onSnapshot(
        query(collection(db, 'follows'), where('followerId', '==', uid)),
        (snap) => {
          const nextSet = new Set<string>();
          for (const d of snap.docs) {
            const targetId = d.data().targetId;
            if (typeof targetId === 'string') nextSet.add(targetId);
          }
          setSentFollowIds(nextSet);
          setFollowingCounts((prev) => {
            const next = new Map(prev);
            next.set(uid, nextSet.size);
            return next;
          });
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'follows');
        },
      );

      const unsubFollowers = onSnapshot(
        query(collection(db, 'follows'), where('targetId', '==', uid)),
        (snap) => {
          setFollowerCounts((prev) => {
            const next = new Map(prev);
            next.set(uid, snap.size);
            return next;
          });
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'follows');
        },
      );

      const unsubSponsored = onSnapshot(
        sponsoredQuery,
        (snap) => {
          const list: SponsoredPost[] = snap.docs.map((d) => {
            const data = d.data();
            const { label, ms } = formatFirestoreTime(data.createdAt);
            const mediaType =
              data.mediaType === 'image' || data.mediaType === 'video'
                ? data.mediaType
                : undefined;
            return {
              id: d.id,
              authorId: String(data.authorId ?? ''),
              businessName: String(data.businessName ?? ''),
              headline: String(data.headline ?? ''),
              text: String(data.text ?? ''),
              ctaLabel: String(data.ctaLabel ?? 'Duba Yanzu'),
              actionUrl: String(data.actionUrl ?? ''),
              mediaId:
                typeof data.mediaId === 'string' && data.mediaId
                  ? data.mediaId
                  : undefined,
              mediaUrl:
                typeof data.mediaUrl === 'string' && data.mediaUrl
                  ? data.mediaUrl
                  : undefined,
              mediaType,
              mediaMimeType:
                typeof data.mediaMimeType === 'string'
                  ? data.mediaMimeType
                  : undefined,
              mediaPoster:
                typeof data.mediaPoster === 'string'
                  ? data.mediaPoster
                  : undefined,
              mediaDuration:
                typeof data.mediaDuration === 'number'
                  ? data.mediaDuration
                  : undefined,
              mediaWidth:
                typeof data.mediaWidth === 'number'
                  ? data.mediaWidth
                  : undefined,
              mediaHeight:
                typeof data.mediaHeight === 'number'
                  ? data.mediaHeight
                  : undefined,
              status: data.status === 'paused' ? 'paused' : 'active',
              createdAt: label,
              createdAtMs: ms,
            };
          });
          list.sort((a, b) => b.createdAtMs - a.createdAtMs);
          setSponsoredPosts(list);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'sponsored_posts');
        },
      );

      const unsubCreatorEarnings = onSnapshot(
        doc(db, 'creatorEarnings', uid),
        (snap) => {
          if (!snap.exists()) {
            setCreatorEarnings(null);
            return;
          }
          const data = snap.data();
          const { label, ms } = formatFirestoreTime(data.updatedAt);
          setCreatorEarnings({
            creatorId: uid,
            totalGrossNgn: Number(data.totalGrossNgn ?? 0),
            platformFeeNgn: Number(data.platformFeeNgn ?? 0),
            totalEarnedNgn: Number(data.totalEarnedNgn ?? 0),
            pendingPayoutNgn: Number(data.pendingPayoutNgn ?? 0),
            autoSettledNgn: Number(data.autoSettledNgn ?? 0),
            totalRequestedNgn: Number(data.totalRequestedNgn ?? 0),
            paidMembersCount: Number(data.paidMembersCount ?? 0),
            bankCode: typeof data.bankCode === 'string' ? data.bankCode : '',
            bankName: typeof data.bankName === 'string' ? data.bankName : '',
            accountNumber:
              typeof data.accountNumber === 'string' ? data.accountNumber : '',
            accountName:
              typeof data.accountName === 'string' ? data.accountName : '',
            paystackSubaccountCode:
              typeof data.paystackSubaccountCode === 'string'
                ? data.paystackSubaccountCode
                : '',
            updatedAt: label,
            updatedAtMs: ms,
          });
        },
        (error) => {
          handleFirestoreError(
            error,
            OperationType.GET,
            `creatorEarnings/${uid}`,
          );
        },
      );

      const unsubPayoutRequests = onSnapshot(
        query(collection(db, 'payoutRequests'), where('creatorId', '==', uid)),
        (snap) => {
          const list: PayoutRequestItem[] = snap.docs.map((d) =>
            mapPayoutDoc(d.id, d.data(), uid),
          );
          list.sort((a, b) => b.createdAtMs - a.createdAtMs);
          setPayoutRequests(list);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'payoutRequests');
        },
      );

      let unsubAdminPayouts: (() => void) | null = null;
      if (isOwnerAdmin) {
        unsubAdminPayouts = onSnapshot(
          collection(db, 'payoutRequests'),
          (snap) => {
            const list: PayoutRequestItem[] = snap.docs.map((d) =>
              mapPayoutDoc(d.id, d.data(), ''),
            );
            list.sort((a, b) => b.createdAtMs - a.createdAtMs);
            setAdminPayoutRequests(list);
          },
          (error) => {
            handleFirestoreError(error, OperationType.LIST, 'payoutRequests');
          },
        );
      } else {
        setAdminPayoutRequests([]);
      }

      const unsubDataWallet = subscribeUserDataWallet(uid, setDataWallet);
      const unsubDataTransactions = subscribeUserDataTransactions(
        uid,
        setDataTransactions,
      );
      const unsubVerifiedBadges =
        subscribeActiveVerifiedBadges(setVerifiedBadges);

      secondaryUnsubs = [
        unsubFollowing,
        unsubFollowers,
        unsubSponsored,
        unsubCreatorEarnings,
        unsubPayoutRequests,
        unsubDataWallet,
        unsubDataTransactions,
        unsubVerifiedBadges,
      ];
      if (unsubAdminPayouts) {
        secondaryUnsubs.push(unsubAdminPayouts);
      }
    }, 500);

    return () => {
      secondaryActive = false;
      window.clearTimeout(secondaryTimer);
      for (const unsub of secondaryUnsubs) unsub();
      unsubUsers();
      unsubPosts();
      unsubNotifications();
      unsubFriendReqA();
      unsubFriendReqB();
      unsubChatsA();
      unsubChatsB();
      unsubGroups();
      unsubChannels();
      unsubReadStates();
    };
  }, [authReady, authUid, isEmailVerified, isOwnerAdmin]);

  useEffect(() => {
    if (!authReady || !authUid || !isEmailVerified) {
      setIncomingCall(null);
      return;
    }
    const uid = authUid;
    const unsubCalls = onSnapshot(
      query(collection(db, 'calls'), where('calleeId', '==', uid)),
      (snap) => {
        const ringing: CallSession[] = [];
        for (const d of snap.docs) {
          const data = d.data();
          if (data.status !== 'ringing') continue;
          const { ms } = formatFirestoreTime(data.createdAt);
          ringing.push({
            id: d.id,
            callerId: String(data.callerId ?? ''),
            callerName: String(data.callerName ?? 'Member'),
            calleeId: String(data.calleeId ?? ''),
            calleeName: String(data.calleeName ?? ''),
            callType: data.callType === 'video' ? 'video' : 'audio',
            status: 'ringing',
            offerSdp: String(data.offerSdp ?? ''),
            answerSdp:
              typeof data.answerSdp === 'string' ? data.answerSdp : undefined,
            createdAtMs: ms,
          });
        }
        ringing.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setIncomingCall(ringing[0] ?? null);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'calls');
      },
    );

    return () => unsubCalls();
  }, [authReady, authUid, isEmailVerified]);

  const channelIdsKey = useMemo(
    () =>
      channels
        .map((c) => c.id)
        .sort()
        .join(','),
    [channels],
  );

  useEffect(() => {
    if (!authReady || !authUid || !isEmailVerified || !channelIdsKey) {
      setFollowedChannelIds(new Set());
      return;
    }
    const uid = authUid;
    const ids = channelIdsKey.split(',').filter(Boolean);
    let cancelled = false;

    const loadFollowStates = async () => {
      const nextFollowed = new Set<string>();
      const chunkSize = 6;
      for (let i = 0; i < ids.length; i += chunkSize) {
        if (cancelled) return;
        const batchIds = ids.slice(i, i + chunkSize);
        const results = await Promise.allSettled(
          batchIds.map(async (channelId) => {
            const followerRef = doc(db, 'channels', channelId, 'followers', uid);
            const snap = await getDoc(followerRef);
            return { channelId, exists: snap.exists() };
          }),
        );
        for (let idx = 0; idx < results.length; idx++) {
          const res = results[idx];
          if (res.status === 'fulfilled') {
            if (res.value.exists) {
              nextFollowed.add(res.value.channelId);
            }
          } else {
            const reason = res.reason;
            const msg = reason instanceof Error ? reason.message : String(reason);
            if (
              !msg.includes('offline') &&
              !msg.includes('unavailable') &&
              !msg.includes('Failed to get document because the client is offline')
            ) {
              handleFirestoreError(
                reason,
                OperationType.GET,
                `channels/${batchIds[idx]}/followers/${uid}`,
              );
            }
          }
        }
      }
      if (!cancelled) {
        setFollowedChannelIds(nextFollowed);
      }
    };

    void loadFollowStates();

    return () => {
      cancelled = true;
    };
  }, [authReady, authUid, isEmailVerified, channelIdsKey]);

  const activeChannelIdForFollowSync =
    activeConversation.kind === 'channel' ? activeConversation.channelId : null;

  useEffect(() => {
    if (!authReady || !authUid || !isEmailVerified || !activeChannelIdForFollowSync) {
      return;
    }
    const uid = authUid;
    const channelId = activeChannelIdForFollowSync;
    const followerRef = doc(db, 'channels', channelId, 'followers', uid);
    const unsub = onSnapshot(
      followerRef,
      (snap) => {
        setFollowedChannelIds((prev) => {
          const hasIt = prev.has(channelId);
          if (snap.exists() === hasIt) return prev;
          const next = new Set(prev);
          if (snap.exists()) {
            next.add(channelId);
          } else {
            next.delete(channelId);
          }
          return next;
        });
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.GET,
          `channels/${channelId}/followers/${uid}`,
        );
      },
    );

    return () => unsub();
  }, [authReady, authUid, isEmailVerified, activeChannelIdForFollowSync]);

  const { confirmedFriendIds, incomingFriendRequests, sentFriendRequestIds } =
    useMemo(() => {
      const uid = authUser?.uid ?? '';
      const confirmed = new Set<string>();
      const incoming: FriendRequestItem[] = [];
      const sent = new Set<string>();
      for (const req of friendRequests) {
        const peerId =
          req.participantA === uid ? req.participantB : req.participantA;
        if (!peerId) continue;
        if (req.status === 'accepted') {
          confirmed.add(peerId);
        } else if (req.recipientId === uid) {
          incoming.push(req);
        } else if (req.requesterId === uid) {
          sent.add(peerId);
        }
      }
      incoming.sort((a, b) => b.createdAtMs - a.createdAtMs);
      return {
        confirmedFriendIds: confirmed,
        incomingFriendRequests: incoming,
        sentFriendRequestIds: sent,
      };
    }, [friendRequests, authUser?.uid]);

  const users: UserProfile[] = useMemo(() => {
    const ONLINE_TTL_MS = 3 * 60 * 1000;
    return rawUsers.map((u) => {
      const isSelf = u.id === authUser?.uid;
      const canSeePresence = isSelf || confirmedFriendIds.has(u.id);
      const isActiveOnline =
        isSelf ||
        (canSeePresence &&
          Boolean(u.isOnline) &&
          typeof u.lastActiveAtMs === 'number' &&
          u.lastActiveAtMs > 0 &&
          presenceNowMs - u.lastActiveAtMs < ONLINE_TTL_MS);
      return {
        ...u,
        isOnline: isActiveOnline,
        following: sentFollowIds.has(u.id),
        followersCount: followerCounts.get(u.id) ?? 0,
        followingCount: followingCounts.get(u.id) ?? 0,
      };
    });
  }, [
    rawUsers,
    authUser?.uid,
    confirmedFriendIds,
    presenceNowMs,
    sentFollowIds,
    followerCounts,
    followingCounts,
  ]);

  const currentUser: UserProfile = useMemo(() => {
    const found = users.find((u) => u.id === authUser?.uid);
    if (found) return found;
    return {
      id: authUser?.uid ?? '',
      name:
        authUser?.displayName ||
        authUser?.email?.split('@')[0] ||
        authUser?.phoneNumber ||
        'Member',
      handle: '@member',
      bio: 'My Social Profile',
      avatarUrl: authUser?.photoURL || '',
      following: false,
      followersCount: 0,
      followingCount: 0,
      isOnline: true,
    };
  }, [users, authUser]);

  const usersRef = useRef(users);
  usersRef.current = users;
  const dmThreadsRef = useRef(dmThreads);
  dmThreadsRef.current = dmThreads;
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const channelsRef = useRef(channels);
  channelsRef.current = channels;
  const notificationsRef = useRef(notifications);
  notificationsRef.current = notifications;
  const followedChannelIdsRef = useRef(followedChannelIds);
  followedChannelIdsRef.current = followedChannelIds;
  const webNotifRef = useRef(webNotif);
  webNotifRef.current = webNotif;
  const tRef = useRef(t);
  tRef.current = t;
  const activeUiRef = useRef({ tab, activeConversation, mobileThreadOpen });
  activeUiRef.current = { tab, activeConversation, mobileThreadOpen };

  const openChatTarget = useCallback((target: string) => {
    if (!target) return;
    if (target === 'notifications') {
      setMobileThreadOpen(false);
      setTab('notifications');
      return;
    }
    if (target.startsWith('dm:')) {
      const peerId = target.slice(3);
      if (peerId) {
        setActiveConversation({ kind: 'dm', userId: peerId });
        setMobileThreadOpen(true);
        setTab('chat');
      }
      return;
    }
    if (target.startsWith('group:')) {
      const groupId = target.slice(6);
      if (groupId) {
        setActiveConversation({ kind: 'group', groupId });
        setMobileThreadOpen(true);
        setTab('chat');
      }
      return;
    }
    if (target.startsWith('channel:')) {
      const channelId = target.slice(8);
      if (channelId) {
        setActiveConversation({ kind: 'channel', channelId });
        setMobileThreadOpen(true);
        setTab('chat');
      }
    }
  }, []);

  useEffect(() => {
    if (!authUser || !isEmailVerified) return;
    const target = pendingOpenChatRef.current;
    if (target) {
      pendingOpenChatRef.current = null;
      openChatTarget(target);
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('openChat');
        window.history.replaceState(
          {},
          '',
          `${url.pathname}${url.search}${url.hash}`,
        );
      } catch {
        // Ignore history errors
      }
    }

    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; chatTarget?: string } | null;
      if (data?.type === 'OPEN_CHAT_TARGET' && typeof data.chatTarget === 'string') {
        openChatTarget(data.chatTarget);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [authUser, isEmailVerified, openChatTarget]);

  // Real-time DM alerts (skips initial snapshot baseline)
  useEffect(() => {
    if (!authUser?.uid || dmSyncTick === 0) return;
    const list = dmThreadsRef.current;
    const prev = dmAlertBaselineRef.current;
    if (!prev) {
      const initial = new Map<string, number>();
      for (const th of list) initial.set(th.id, th.unreadCount);
      dmAlertBaselineRef.current = initial;
      return;
    }

    const next = new Map<string, number>();
    let latestIncoming: ChatThreadSummary | null = null;
    for (const th of list) {
      next.set(th.id, th.unreadCount);
      const prevUnread = prev.get(th.id) ?? 0;
      if (
        th.unreadCount > prevUnread &&
        th.lastSenderId &&
        th.lastSenderId !== authUser.uid
      ) {
        if (!latestIncoming || th.updatedAtMs >= latestIncoming.updatedAtMs) {
          latestIncoming = th;
        }
      }
    }
    dmAlertBaselineRef.current = next;

    if (latestIncoming) {
      const peer = usersRef.current.find((u) => u.id === latestIncoming!.peerId);
      const peerName = peer?.name || tRef.current.appName;
      const isVisible =
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible';
      const isDesktop =
        typeof window !== 'undefined' && window.innerWidth >= 1024;
      const ui = activeUiRef.current;
      const viewingThisDm =
        isVisible &&
        ui.tab === 'chat' &&
        ui.activeConversation.kind === 'dm' &&
        ui.activeConversation.userId === latestIncoming.peerId &&
        (ui.mobileThreadOpen || isDesktop);

      const target = `dm:${latestIncoming.peerId}`;
      webNotifRef.current.triggerAlert({
        title: `${tRef.current.notifNewMessageFromPrefix} ${peerName}`,
        body: latestIncoming.lastMessage || 'New message',
        tag: target,
        chatTarget: target,
        suppressTrayBanner: viewingThisDm,
        onForegroundClick: () => openChatTarget(target),
      });
    }
  }, [dmSyncTick, authUser?.uid, openChatTarget]);

  // Real-time Group message alerts (skips initial snapshot baseline)
  useEffect(() => {
    if (!authUser?.uid || groupsSyncTick === 0) return;
    const list = groupsRef.current;
    const prev = groupAlertBaselineRef.current;
    if (!prev) {
      const initial = new Map<string, number>();
      for (const grp of list) initial.set(grp.id, grp.messageSeq);
      groupAlertBaselineRef.current = initial;
      return;
    }

    const next = new Map<string, number>();
    let latestIncoming: GroupRoom | null = null;
    for (const grp of list) {
      next.set(grp.id, grp.messageSeq);
      const prevSeq = prev.get(grp.id);
      if (
        typeof prevSeq === 'number' &&
        grp.messageSeq > prevSeq &&
        grp.lastSenderId &&
        grp.lastSenderId !== authUser.uid
      ) {
        if (!latestIncoming || grp.updatedAtMs >= latestIncoming.updatedAtMs) {
          latestIncoming = grp;
        }
      }
    }
    groupAlertBaselineRef.current = next;

    if (latestIncoming) {
      const isVisible =
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible';
      const isDesktop =
        typeof window !== 'undefined' && window.innerWidth >= 1024;
      const ui = activeUiRef.current;
      const viewingThisGroup =
        isVisible &&
        ui.tab === 'chat' &&
        ui.activeConversation.kind === 'group' &&
        ui.activeConversation.groupId === latestIncoming.id &&
        (ui.mobileThreadOpen || isDesktop);

      const target = `group:${latestIncoming.id}`;
      webNotifRef.current.triggerAlert({
        title: latestIncoming.name,
        body: latestIncoming.lastMessage || 'New group message',
        tag: target,
        chatTarget: target,
        suppressTrayBanner: viewingThisGroup,
        onForegroundClick: () => openChatTarget(target),
      });
    }
  }, [groupsSyncTick, authUser?.uid, openChatTarget]);

  // Real-time Followed Channel broadcast alerts (skips initial snapshot baseline)
  useEffect(() => {
    if (!authUser?.uid || channelsSyncTick === 0) return;
    const list = channelsRef.current;
    const prev = channelAlertBaselineRef.current;
    if (!prev) {
      const initial = new Map<string, number>();
      for (const ch of list) initial.set(ch.id, ch.messageSeq);
      channelAlertBaselineRef.current = initial;
      return;
    }

    const next = new Map<string, number>();
    let latestIncoming: ChannelRoom | null = null;
    for (const ch of list) {
      next.set(ch.id, ch.messageSeq);
      const prevSeq = prev.get(ch.id);
      if (
        typeof prevSeq === 'number' &&
        ch.messageSeq > prevSeq &&
        ch.creatorId !== authUser.uid &&
        followedChannelIdsRef.current.has(ch.id)
      ) {
        if (!latestIncoming || ch.updatedAtMs >= latestIncoming.updatedAtMs) {
          latestIncoming = ch;
        }
      }
    }
    channelAlertBaselineRef.current = next;

    if (latestIncoming) {
      const isVisible =
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible';
      const isDesktop =
        typeof window !== 'undefined' && window.innerWidth >= 1024;
      const ui = activeUiRef.current;
      const viewingThisChannel =
        isVisible &&
        ui.tab === 'chat' &&
        ui.activeConversation.kind === 'channel' &&
        ui.activeConversation.channelId === latestIncoming.id &&
        (ui.mobileThreadOpen || isDesktop);

      const target = `channel:${latestIncoming.id}`;
      webNotifRef.current.triggerAlert({
        title: `${tRef.current.notifNewChannelPostPrefix} ${latestIncoming.name}`,
        body: latestIncoming.lastMessage || 'New channel update',
        tag: target,
        chatTarget: target,
        suppressTrayBanner: viewingThisChannel,
        onForegroundClick: () => openChatTarget(target),
      });
    }
  }, [channelsSyncTick, authUser?.uid, openChatTarget]);

  // Real-time Activity Notification alerts (likes, comments, follows)
  useEffect(() => {
    if (!authUser?.uid || notifSyncTick === 0) return;
    const list = notificationsRef.current;
    const prev = notifAlertBaselineRef.current;
    if (!prev) {
      notifAlertBaselineRef.current = new Set(list.map((n) => n.id));
      return;
    }

    let newestUnread: NotificationItem | null = null;
    const next = new Set<string>();
    for (const n of list) {
      next.add(n.id);
      if (!prev.has(n.id) && !n.read && !newestUnread) {
        newestUnread = n;
      }
    }
    notifAlertBaselineRef.current = next;

    if (newestUnread) {
      const isVisible =
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible';
      const viewingNotifs =
        isVisible && activeUiRef.current.tab === 'notifications';
      webNotifRef.current.triggerAlert({
        title: newestUnread.actor || tRef.current.appName,
        body: newestUnread.message || tRef.current.navNotifications,
        tag: `notif-${newestUnread.id}`,
        chatTarget: 'notifications',
        suppressTrayBanner: viewingNotifs,
        onForegroundClick: () => openChatTarget('notifications'),
      });
    }
  }, [notifSyncTick, authUser?.uid, openChatTarget]);

  // Real-time Incoming Call alerts
  useEffect(() => {
    if (!incomingCall) return;
    if (lastAlertedCallIdRef.current === incomingCall.id) return;
    lastAlertedCallIdRef.current = incomingCall.id;

    const isVisible =
      typeof document !== 'undefined' && document.visibilityState === 'visible';
    webNotifRef.current.triggerAlert({
      title: incomingCall.callerName || tRef.current.appName,
      body:
        incomingCall.callType === 'video'
          ? tRef.current.incomingVideoCall
          : tRef.current.incomingAudioCall,
      tag: `call-${incomingCall.id}`,
      chatTarget: `dm:${incomingCall.callerId}`,
      suppressTrayBanner: isVisible && !outgoingCall,
    });
  }, [incomingCall, outgoingCall]);

  const handleChangeLanguage = (lang: Language) => {
    setSettings((prev) => ({ ...prev, language: lang }));
    const nextT = getTranslations(lang);
    setDeepThinkMessages((prev) =>
      prev.map((m) =>
        m.id === 'dt-welcome' ? { ...m, text: nextT.deepThinkWelcome } : m,
      ),
    );
    setToast(nextT.toastLanguageChanged);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsMobileViewport(!mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setLegalPage(getLegalKindFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () =>
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const isAuthedShell = Boolean(
    authReady && authUser && isEmailVerified && !legalPage,
  );

  useBackHandler(isAuthedShell && tab !== 'chat', () => {
    setMobileThreadOpen(false);
    setTab('chat');
  });

  useBackHandler(
    isAuthedShell && tab === 'updates' && updatesSubTab === 'youtube',
    () => setUpdatesSubTab('community'),
  );

  useBackHandler(
    isAuthedShell && tab === 'chat' && mobileThreadOpen && isMobileViewport,
    () => setMobileThreadOpen(false),
  );

  useBackHandler(isAuthedShell && composerOpen, () => {
    setComposerOpen(false);
    setComposerMediaPick(null);
  });

  useBackHandler(isAuthedShell && roomModalMode !== null, () => {
    setRoomModalMode(null);
    setEditingGroup(null);
  });

  useBackHandler(isAuthedShell && vipManagingChannelId !== null, () => {
    setVipManagingChannelId(null);
  });

  useBackHandler(isAuthedShell && isOwnerAdmin && sponsoredModalOpen, () => {
    setSponsoredModalOpen(false);
  });

  useBackHandler(isAuthedShell && isOwnerAdmin && adminDriveStudioOpen, () => {
    setAdminDriveStudioOpen(false);
  });

  useBackHandler(isAuthedShell && isOwnerAdmin && dataPromoModalOpen, () => {
    setDataPromoModalOpen(false);
  });

  useBackHandler(isAuthedShell && mobileToolsOpen, () => {
    setMobileToolsOpen(false);
  });

  useEffect(() => {
    let active = true;
    void fetchDataPromoConfig().then((cfg) => {
      if (active) setDataPromoConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isAuthedShell || groups.length === 0) {
      setActiveGroupMeetsMap({});
      return;
    }
    let active = true;
    const ids = groups.map((g) => g.id).slice(0, 40).join(',');
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/group-meet/status?groupIds=${encodeURIComponent(ids)}`,
          { headers: { Accept: 'application/json' } },
        );
        const data = await res.json().catch(() => null);
        if (active && res.ok && data?.ok && data?.activeRooms) {
          setActiveGroupMeetsMap(data.activeRooms);
        }
      } catch {
        // Ignore transient network failures
      }
    };
    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 10000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isAuthedShell, groups, activeGroupMeet]);

  const openLegalPage = (kind: LegalDocKind) => {
    const nextPath = kind === 'privacy' ? '/privacy' : '/terms';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setLegalPage(kind);
  };

  const closeLegalPage = () => {
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setLegalPage(null);
  };

  const unreadCount = notifications.filter((n) => !n.read).length;
  const unreadDmCount = dmThreads.reduce(
    (sum, th) =>
      confirmedFriendIds.has(th.peerId) ? sum + th.unreadCount : sum,
    0,
  );
  const unreadGroupCount = groups.reduce((sum, grp) => {
    if (grp.lastSenderId === currentUser.id) return sum;
    const readSeq = readSeqByRoom.get(`group_${grp.id}`) ?? 0;
    return sum + Math.max(0, grp.messageSeq - readSeq);
  }, 0);
  const unreadChannelCount = channels.reduce((sum, ch) => {
    if (ch.creatorId === currentUser.id || !followedChannelIds.has(ch.id)) {
      return sum;
    }
    const readSeq = readSeqByRoom.get(`channel_${ch.id}`) ?? 0;
    return sum + Math.max(0, ch.messageSeq - readSeq);
  }, 0);
  const unreadChatsCount = unreadDmCount + unreadGroupCount + unreadChannelCount;
  const totalAppUnread = unreadChatsCount + unreadCount;

  useEffect(() => {
    const activeUnread =
      authReady && authUser && isEmailVerified ? totalAppUnread : 0;
    syncAppIconBadge(activeUnread);
  }, [authReady, authUser, isEmailVerified, totalAppUnread]);

  useEffect(() => {
    if (!authReady || !authUser || !isEmailVerified || !currentUser.id) {
      setBotSchedules([]);
      setGroupAutoReplyMap({});
      return;
    }
    setBotSchedules(loadBotSchedules(currentUser.id));
    setGroupAutoReplyMap(loadGroupAutoReplyMap(currentUser.id));
  }, [authReady, authUser, isEmailVerified, currentUser.id]);

  // Referral & Rewards claim after authentication
  useEffect(() => {
    if (
      !authReady ||
      !authUser ||
      !isEmailVerified ||
      profileReadyUid !== authUser.uid ||
      !pendingReferralUid
    ) {
      return;
    }
    if (claimedReferralRef.current === authUser.uid) return;
    claimedReferralRef.current = authUser.uid;
    const referrerUid = pendingReferralUid;
    clearPendingReferralUid();
    setPendingReferralUid(null);

    void claimReferralOnServer({
      referrerUid,
      referredUid: authUser.uid,
      referredName: currentUser.name,
      referredHandle: currentUser.handle,
    }).then((res) => {
      if (res.ok && !res.alreadyClaimed && res.welcomeBonusXp) {
        setToast(
          settings.language === 'ha'
            ? `An karɓi gayyatarka! Ka samu +${res.welcomeBonusXp} XP na maraba.`
            : `Referral linked! You received +${res.welcomeBonusXp} welcome XP.`,
        );
      }
    });
  }, [
    authReady,
    authUser,
    isEmailVerified,
    profileReadyUid,
    pendingReferralUid,
    currentUser.name,
    currentUser.handle,
    settings.language,
  ]);

  // Bot #2: Automatic Channel & Group Schedule Runner
  useEffect(() => {
    if (!authReady || !authUser || !isEmailVerified || !currentUser.id) {
      return;
    }

    const checkAndRunDueSchedule = async () => {
      if (botSchedulerRunningRef.current) return;
      const list = loadBotSchedules(currentUser.id);
      const now = Date.now();
      const dueItem = list.find((s) => s.enabled && s.nextRunAtMs <= now);
      if (!dueItem) return;

      const ch =
        dueItem.targetKind === 'channel'
          ? channels.find(
              (c) =>
                c.id === dueItem.targetId &&
                (isOwnerAdmin || c.creatorId === currentUser.id),
            )
          : undefined;
      const gr =
        dueItem.targetKind === 'group'
          ? groups.find(
              (g) =>
                g.id === dueItem.targetId &&
                g.memberIds.includes(currentUser.id),
            )
          : undefined;

      if (!ch && !gr) return;

      botSchedulerRunningRef.current = true;
      try {
        const draft = await generateBotBroadcastDraft({
          targetKind: dueItem.targetKind,
          targetName: dueItem.targetName,
          presetType: dueItem.presetType,
          topic: dueItem.topic,
          language: dueItem.language,
        });
        await publishBotBroadcastToTarget({
          targetKind: dueItem.targetKind,
          targetId: dueItem.targetId,
          senderId: currentUser.id,
          senderName: currentUser.name,
          text: draft,
          knownChannelMeta: ch
            ? {
                isVip: Boolean(ch.isVip),
                creatorId: ch.creatorId,
                vipMemberIds: ch.vipMemberIds,
                messageSeq: ch.messageSeq ?? 0,
              }
            : undefined,
          knownGroupMeta: gr
            ? {
                memberIds: gr.memberIds,
                messageSeq: gr.messageSeq ?? 0,
              }
            : undefined,
        });
        setBotSchedules(
          markBotScheduleExecuted(currentUser.id, dueItem.scheduleId),
        );
      } catch {
        // Retry cleanly on next tick without blocking UI
      } finally {
        botSchedulerRunningRef.current = false;
      }
    };

    const timer = window.setInterval(() => {
      void checkAndRunDueSchedule();
    }, 60_000);

    return () => window.clearInterval(timer);
  }, [
    authReady,
    authUser,
    isEmailVerified,
    currentUser.id,
    currentUser.name,
    isOwnerAdmin,
    channels,
    groups,
  ]);

  const chatLiveLocation = useChatLiveLocation({
    currentUserId: authUser && isEmailVerified ? currentUser.id : '',
    confirmedFriendIds,
    t,
    onToast: (msg) => setToast(msg),
  });

  const openArena = useCallback((subTab: ArenaTabId = 'prop') => {
    setArenaSubTab(subTab);
    setMobileThreadOpen(false);
    setTab('arena');
  }, []);

  if (legalPage) {
    return (
      <LegalPage
        kind={legalPage}
        language={settings.language}
        onChangeLanguage={handleChangeLanguage}
        onNavigateKind={openLegalPage}
        onBack={closeLegalPage}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600 dark:text-slate-300">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
          <span>{t.connectingApp}</span>
        </div>
      </div>
    );
  }

  if (!authUser || !isEmailVerified) {
    return (
      <AuthPage
        unverifiedUser={authUser && !isEmailVerified ? authUser : null}
        language={settings.language}
        t={t}
        pwa={pwa}
        onChangeLanguage={handleChangeLanguage}
        onOpenLegal={openLegalPage}
        onVerifiedRefresh={async () => {
          const user = auth.currentUser;
          if (!user) return false;
          try {
            await user.reload();
            const refreshedUser = auth.currentUser;
            if (!refreshedUser) return false;
            const verified = computeIsVerified(refreshedUser);
            if (verified) {
              await refreshedUser.getIdToken(true);
              setIsEmailVerified(true);
              setAuthUser(refreshedUser);
            }
            return verified;
          } catch {
            return false;
          }
        }}
      />
    );
  }

  const userPosts = posts.filter((p) => p.authorId === currentUser.id);
  const paidChannelsCount = channels.filter(
    (c) => c.creatorId === currentUser.id && c.isVip,
  ).length;

  const handlePublishPost = async (
    text: string,
    media?: PostMediaAttachment,
  ) => {
    await createFirestorePost(currentUser, text, media);
    setToast(t.toastPostPublished);
  };

  const handleDeletePost = async (post: Post) => {
    await deleteFirestorePost(post.id, post.mediaId);
    setToast(t.toastPostDeleted);
  };

  const handleToggleLike = async (post: Post, currentlyLiked: boolean) => {
    await toggleFirestoreLike({
      postId: post.id,
      userId: currentUser.id,
      actorName: currentUser.name,
      postAuthorId: post.authorId,
      currentlyLiked,
    });
  };

  const handleAddComment = async (post: Post, text: string) => {
    await addFirestoreComment({
      postId: post.id,
      author: currentUser,
      postAuthorId: post.authorId,
      text,
    });
  };

  const handleSaveAnalysis = async (postId: string, analysis: string) => {
    await saveFirestorePostAnalysis(postId, analysis);
  };

  const handleShare = (post: Post) => {
    const shareUrl = `${window.location.origin}/?post=${encodeURIComponent(post.id)}`;
    const snippet = post.text.trim();
    const shareText = snippet
      ? `${post.user}: ${snippet}`
      : `${post.user} • USY FX`;
    const fullText = `${shareText}\n${shareUrl}`;

    const fallbackCopy = () => {
      let copied = false;
      try {
        const textarea = document.createElement('textarea');
        textarea.value = fullText;
        textarea.setAttribute('readonly', '');
        textarea.className = 'fixed -left-[9999px] top-0 opacity-0 select-text';
        document.body.appendChild(textarea);
        textarea.focus({ preventScroll: true });
        textarea.select();
        textarea.setSelectionRange(0, fullText.length);
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
      if (copied) {
        setToast(`${t.toastCopiedPrefix} ${post.user}`);
      }
    };

    const copyToClipboard = () => {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard
          .writeText(fullText)
          .then(() => setToast(`${t.toastCopiedPrefix} ${post.user}`))
          .catch(() => fallbackCopy());
      } else {
        fallbackCopy();
      }
    };

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      navigator
        .share({
          title: `${post.user} • USY FX`,
          text: shareText,
          url: shareUrl,
        })
        .catch((err) => {
          if (err && typeof err === 'object' && 'name' in err && err.name === 'AbortError') {
            return;
          }
          copyToClipboard();
        });
      return;
    }

    copyToClipboard();
  };

  const handleToggleFollow = async (targetUserId: string) => {
    const target = users.find((u) => u.id === targetUserId);
    await toggleFirestoreFollow({
      currentUserId: currentUser.id,
      currentUserName: currentUser.name,
      targetUserId,
      currentlyFollowing: Boolean(target?.following),
    });
  };

  const handleToggleFollowChannel = async (
    channelId: string,
    currentlyFollowing: boolean,
  ) => {
    await toggleFirestoreChannelFollow({
      channelId,
      userId: currentUser.id,
      currentlyFollowing,
    });
    setFollowedChannelIds((prev) => {
      const next = new Set(prev);
      if (currentlyFollowing) {
        next.delete(channelId);
      } else {
        next.add(channelId);
      }
      return next;
    });
    if (!currentlyFollowing) {
      const ch = channels.find((item) => item.id === channelId);
      if (ch && ch.messageSeq > 0) {
        await markRoomReadCursor({
          userId: currentUser.id,
          roomKey: `channel_${channelId}`,
          seq: ch.messageSeq,
        });
      }
    }
  };

  const handleUpdateProfile = async (
    name: string,
    bio: string,
    avatarUrl?: string,
  ) => {
    await updateFirestoreProfile(currentUser.id, name, bio, avatarUrl);
    setToast(t.toastProfileSaved);
  };

  const handleSignOut = async () => {
    if (authUser?.uid) {
      await updateUserPresence(authUser.uid, false);
    }
    await signOut(auth);
  };

  const setFriendBusy = (userId: string, busy: boolean) => {
    setBusyFriendIds((prev) => {
      const next = new Set(prev);
      if (busy) {
        next.add(userId);
      } else {
        next.delete(userId);
      }
      return next;
    });
  };

  const handleSendFriendRequest = async (targetUserId: string) => {
    if (!targetUserId || busyFriendIds.has(targetUserId)) return;
    setFriendBusy(targetUserId, true);
    try {
      const outcome = await sendFriendRequest({
        currentUserId: currentUser.id,
        currentUserName: currentUser.name,
        targetUserId,
      });
      setToast(
        outcome === 'accepted'
          ? t.friendConfirmedToast
          : t.friendRequestSentToast,
      );
    } catch (err) {
      console.error(err);
      setToast(t.friendActionErr);
    } finally {
      setFriendBusy(targetUserId, false);
    }
  };

  const handleConfirmFriendRequest = async (requesterId: string) => {
    if (!requesterId || busyFriendIds.has(requesterId)) return;
    setFriendBusy(requesterId, true);
    try {
      const outcome = await confirmFriendRequest({
        currentUserId: currentUser.id,
        currentUserName: currentUser.name,
        requesterId,
      });
      if (outcome === 'accepted') {
        setToast(t.friendConfirmedToast);
      } else {
        setToast(t.friendActionErr);
      }
    } catch (err) {
      console.error(err);
      setToast(t.friendActionErr);
    } finally {
      setFriendBusy(requesterId, false);
    }
  };

  const handleRemoveFriendOrRequest = async (targetUserId: string) => {
    if (!targetUserId || busyFriendIds.has(targetUserId)) return;
    setFriendBusy(targetUserId, true);
    try {
      await removeFriendOrRequest({
        currentUserId: currentUser.id,
        targetUserId,
      });
      if (
        activeConversation.kind === 'dm' &&
        activeConversation.userId === targetUserId
      ) {
        setActiveConversation({ kind: 'deep_think' });
        setMobileThreadOpen(false);
      }
      setToast(t.friendRemovedToast);
    } catch (err) {
      console.error(err);
      setToast(t.friendActionErr);
    } finally {
      setFriendBusy(targetUserId, false);
    }
  };

  const openPrivateChat = (userId: string) => {
    if (!confirmedFriendIds.has(userId)) {
      setMobileThreadOpen(false);
      setTab('communities');
      setToast(t.friendsOnlyLockedTitle);
      return;
    }
    setActiveConversation({ kind: 'dm', userId });
    setMobileThreadOpen(true);
    setTab('chat');
  };

  const navItems: Array<{
    id: TabId;
    label: string;
    icon: typeof MessageSquare;
    badge?: number;
  }> = [
    {
      id: 'chat',
      label: t.navChat,
      icon: MessageSquare,
      badge: unreadChatsCount,
    },
    { id: 'updates', label: t.navUpdates, icon: CircleDot },
    { id: 'academy', label: t.navAcademy, icon: GraduationCap },
    {
      id: 'communities',
      label: t.navCommunities,
      icon: Users,
      badge: incomingFriendRequests.length,
    },
    {
      id: 'notifications',
      label: t.navNotifications,
      icon: Bell,
      badge: unreadCount,
    },
    { id: 'profile', label: t.navProfile, icon: UserIcon },
  ];

  const isMobileChatThread = tab === 'chat' && mobileThreadOpen;

  return (
    <div
      className={`bg-slate-50/70 lg:bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 ${
        tab === 'chat'
          ? 'h-[100dvh] overflow-hidden flex flex-col lg:block lg:h-auto lg:min-h-[100dvh] lg:overflow-visible'
          : 'min-h-[100dvh]'
      }`}
    >
      {/* Google Maps Platform Case A Quota Exceeded Banner */}
      {gmpQuotaExceeded && (
        <div
          role="alert"
          className="bg-amber-500 text-slate-950 font-semibold text-sm text-center p-2.5 shadow-md sticky top-0 z-50 flex items-center justify-center gap-2 flex-wrap"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Map quota limit reached —{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-bold"
            >
              resolve via Google Cloud Billing or your own API key
            </a>
            .
          </span>
        </div>
      )}

      {/* Modern Compact Sticky Top Bar (hidden inside active chat thread for full-screen chat) */}
      {!isMobileChatThread && (
        <header className="lg:hidden sticky top-0 z-30 shrink-0 h-14 px-3 sm:px-5 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border-b border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setMobileThreadOpen(false);
              setTab('chat');
            }}
            className="inline-flex items-center gap-2 text-left min-w-0 shrink"
          >
            <img
              src="/pwa-192x192.png"
              alt=""
              aria-hidden="true"
              className="w-7 h-7 rounded-xl object-cover ring-1 ring-emerald-500/20 shadow-xs shrink-0"
            />
            <span className="font-display text-base sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {t.appName}
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setServicesHubOpen(true)}
              aria-label={t.servicesHubNavBtn}
              title={t.servicesHubNavBtn}
              className={`min-h-[40px] min-w-[40px] sm:px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                servicesHubOpen && activeServiceTab !== 'courses'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100/90 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-700/80'
              }`}
            >
              <Store
                className={`w-4 h-4 shrink-0 ${
                  servicesHubOpen && activeServiceTab !== 'courses'
                    ? 'text-white'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              />
              <span className="hidden md:inline">{t.servicesHubNavBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => openArena('prop')}
              aria-label="Prop Firm & Arena"
              title="Prop Firm Challenge & Arena"
              className={`min-h-[40px] min-w-[40px] sm:px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                tab === 'arena'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100/90 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-700/80'
              }`}
            >
              <Trophy
                className={`w-4 h-4 shrink-0 ${
                  tab === 'arena'
                    ? 'text-white'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              />
              <span className="hidden md:inline">
                {settings.language === 'ha' ? 'Prop Firm' : 'Prop Firm'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileToolsOpen(true)}
              aria-label={settings.language === 'ha' ? 'Dukkan Kayan Aiki' : 'All Tools'}
              title={settings.language === 'ha' ? 'Dukkan Kayan Aiki' : 'All Tools'}
              className={`min-h-[40px] min-w-[40px] sm:px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                mobileToolsOpen ||
                botModalOpen ||
                buyDataModalOpen ||
                developerApiModalOpen ||
                adminDriveStudioOpen ||
                tab === 'ledger' ||
                (tab === 'updates' && updatesSubTab === 'youtube')
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100/90 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-700/80'
              }`}
            >
              <LayoutGrid className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">
                {settings.language === 'ha' ? 'Kayan Aiki' : 'Tools'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              aria-label={t.newPost}
              title={t.newPost}
              className="min-h-[40px] min-w-[40px] sm:px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs shadow-emerald-600/20 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-all"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{t.newPost}</span>
            </button>
          </div>
        </header>
      )}

      {/* Full-Width Responsive Shell (Edge-to-edge on mobile, wide 2-or-3 column workspace on desktop) */}
      <div
        className={`w-full max-w-[1600px] mx-auto ${
          tab === 'chat'
            ? 'flex-1 min-h-0 flex flex-col lg:grid lg:flex-none lg:grid-cols-[248px_minmax(0,1fr)] items-stretch lg:items-start'
            : tab === 'academy' || tab === 'ledger' || tab === 'arena'
              ? 'grid grid-cols-1 items-start lg:grid-cols-[248px_minmax(0,1fr)]'
              : 'grid grid-cols-1 items-start lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[248px_minmax(0,1fr)_312px]'
        } ${
          isMobileChatThread
            ? 'px-0 py-0 lg:px-6 lg:py-4 gap-0 lg:gap-5'
            : tab === 'chat'
              ? 'px-0 py-0 pb-[calc(4.25rem+env(safe-area-inset-bottom))] lg:px-6 lg:py-4 lg:pb-4 gap-0 lg:gap-5'
              : 'px-3 sm:px-6 lg:px-6 py-3.5 lg:py-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-8 gap-5'
        }`}
      >
        {/* Desktop Left Navigation Rail */}
        <aside className="hidden lg:flex flex-col justify-between sticky top-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800/90 rounded-3xl p-4 h-[calc(100dvh-2rem)] min-h-[560px] shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => setTab('chat')}
              className="px-2 py-1.5 text-left inline-flex items-center gap-2.5 w-full group"
            >
              <img
                src="/pwa-192x192.png"
                alt=""
                aria-hidden="true"
                className="w-8 h-8 rounded-xl object-cover ring-1 ring-emerald-500/20 shadow-xs shrink-0"
              />
              <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors whitespace-nowrap truncate">
                {t.appName}
              </span>
            </button>

            <nav aria-label="Primary Navigation" className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full min-h-[44px] px-3.5 rounded-2xl flex items-center justify-between text-sm transition-all whitespace-nowrap ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold ring-1 ring-emerald-500/20'
                        : 'text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100/80 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-3">
                      <Icon className="w-[18px] h-[18px]" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center justify-center tabular-nums">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 shadow-xs shadow-emerald-600/20 transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{t.createPost}</span>
              </button>

              <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 p-1.5 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setUpdatesSubTab('youtube');
                    setTab('updates');
                  }}
                  className={`w-full min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-2.5 whitespace-nowrap ${
                    tab === 'updates' && updatesSubTab === 'youtube'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  <Tv
                    className={`w-4 h-4 shrink-0 ${
                      tab === 'updates' && updatesSubTab === 'youtube'
                        ? 'text-white'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  />
                  <span className="truncate">{t.youtubeVideosSubTab}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBuyDataInitialFund(false);
                    setBuyDataModalOpen(true);
                  }}
                  className={`w-full min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-2.5 whitespace-nowrap ${
                    buyDataModalOpen
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  <Wifi
                    className={`w-4 h-4 shrink-0 ${
                      buyDataModalOpen
                        ? 'text-white'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  />
                  <span className="truncate">{t.buyDataNavBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setServicesHubOpen(true)}
                  className={`w-full min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-2.5 whitespace-nowrap ${
                    servicesHubOpen && activeServiceTab !== 'courses'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  <Store
                    className={`w-4 h-4 shrink-0 ${
                      servicesHubOpen && activeServiceTab !== 'courses'
                        ? 'text-white'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <span className="truncate">{t.servicesHubNavBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => openArena('prop')}
                  className={`w-full min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-2.5 whitespace-nowrap ${
                    tab === 'arena' && arenaSubTab === 'prop'
                      ? 'bg-emerald-600 text-white'
                      : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/50'
                  }`}
                >
                  <Award
                    className={`w-4 h-4 shrink-0 ${
                      tab === 'arena' && arenaSubTab === 'prop'
                        ? 'text-white'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  />
                  <span className="truncate">
                    {settings.language === 'ha'
                      ? 'Prop Firm Challenge'
                      : 'Prop Firm Challenge'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setTab('academy')}
                  className={`w-full min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-2.5 whitespace-nowrap ${
                    tab === 'academy'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  <GraduationCap
                    className={`w-4 h-4 shrink-0 ${
                      tab === 'academy'
                        ? 'text-white'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  />
                  <span className="truncate">Usy FX {t.navAcademy}</span>
                </button>

                <button
                  type="button"
                  onClick={() => openArena('quiz')}
                  className={`w-full min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-2.5 whitespace-nowrap ${
                    tab === 'arena' && arenaSubTab !== 'prop'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  <Trophy
                    className={`w-4 h-4 shrink-0 ${
                      tab === 'arena' && arenaSubTab !== 'prop'
                        ? 'text-white'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  />
                  <span className="truncate">
                    {settings.language === 'ha'
                      ? 'Arena · Kasuwa & Spaces'
                      : 'Arena · Market & Spaces'}
                  </span>
                </button>

                {isAdminUser && (
                  <button
                    type="button"
                    onClick={() => setTab('ledger')}
                    className={`w-full min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-2.5 whitespace-nowrap ${
                      tab === 'ledger'
                        ? 'bg-emerald-600 text-white'
                        : 'text-emerald-700 dark:text-emerald-300 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    <Sheet
                      className={`w-4 h-4 shrink-0 ${
                        tab === 'ledger'
                          ? 'text-white'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    />
                    <span className="truncate">{t.adminLedgerNavBtn}</span>
                  </button>
                )}

                {isOwnerAdmin && (
                  <button
                    type="button"
                    onClick={() => setAdminDriveStudioOpen(true)}
                    className={`w-full min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-2.5 whitespace-nowrap ${
                      adminDriveStudioOpen
                        ? 'bg-sky-600 text-white'
                        : 'text-sky-700 dark:text-sky-300 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    <HardDrive
                      className={`w-4 h-4 shrink-0 ${
                        adminDriveStudioOpen
                          ? 'text-white'
                          : 'text-sky-600 dark:text-sky-400'
                      }`}
                    />
                    <span className="truncate">{t.adminDriveStudioBtn}</span>
                  </button>
                )}

                {isAdminUser && (
                  <button
                    type="button"
                    onClick={() => setDeveloperApiModalOpen(true)}
                    className={`w-full min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-2.5 whitespace-nowrap ${
                      developerApiModalOpen
                        ? 'bg-emerald-600 text-white'
                        : 'text-emerald-700 dark:text-emerald-300 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    <KeyRound
                      className={`w-4 h-4 shrink-0 ${
                        developerApiModalOpen
                          ? 'text-white'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    />
                    <span className="truncate">
                      {settings.language === 'ha'
                        ? 'Developer API Keys'
                        : 'Developer API Keys'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <LanguageSwitcher
              language={settings.language}
              onChange={handleChangeLanguage}
            />
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setTab('profile')}
              className="flex items-center gap-3 text-left min-w-0 hover:opacity-85 transition-opacity"
            >
              <Avatar
                name={currentUser.name}
                src={currentUser.avatarUrl}
                size="sm"
                online
              />
              <div className="min-w-0">
                <p className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                  {currentUser.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {currentUser.handle}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label={t.signOut}
              title={t.signOut}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-rose-600 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
          <div className="pt-2 text-center space-y-1">
            <div className="flex items-center justify-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={() => openLegalPage('privacy')}
                className="hover:text-slate-700 dark:hover:text-slate-200 underline underline-offset-2"
              >
                {settings.language === 'ha' ? 'Dokar Sirri' : 'Privacy'}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => openLegalPage('terms')}
                className="hover:text-slate-700 dark:hover:text-slate-200 underline underline-offset-2"
              >
                {settings.language === 'ha' ? 'Ka’idoji' : 'Terms'}
              </button>
            </div>
            <p className="text-[10px] leading-tight text-slate-400 dark:text-slate-500">
              USY FX Community &amp; Education Platform — operated under World Connection
            </p>
            <EducationalDisclaimer variant="footer" className="pt-1" />
          </div>
        </aside>

        {/* Center Viewport */}
        <main
          className={`min-w-0 ${
            tab === 'chat'
              ? 'flex-1 min-h-0 flex flex-col lg:block lg:space-y-4'
              : 'space-y-4'
          }`}
        >
          {!isMobileChatThread && (
            <div className={tab === 'chat' ? 'shrink-0 px-3 pt-2 lg:px-0 lg:pt-0 empty:hidden' : 'empty:hidden'}>
              <LowDataPromoBanner
                config={dataPromoConfig}
                language={settings.language}
                dataTransactions={dataTransactions}
                wallet={dataWallet}
                forcePreview={dataPromoPreview}
                onDismissPreview={() => setDataPromoPreview(false)}
                onOpenBuyData={() => {
                  setDataPromoPreview(false);
                  setBuyDataInitialFund(false);
                  setBuyDataModalOpen(true);
                }}
              />
              <PWAInstallBanner pwa={pwa} t={t} />
              {!pwa.showInstallBanner && (
                <NotificationPromptBanner
                  notif={webNotif}
                  t={t}
                  onShowToast={(msg) => setToast(msg)}
                />
              )}
            </div>
          )}
          {tab === 'chat' && (
            <ChatView
              users={users}
              confirmedFriendIds={confirmedFriendIds}
              currentUser={currentUser}
              currentUserId={currentUser.id}
              currentUserName={currentUser.name}
              isAdmin={isOwnerAdmin}
              language={settings.language}
              dmThreads={dmThreads}
              groups={groups}
              channels={channels}
              followedChannelIds={followedChannelIds}
              readSeqByRoom={readSeqByRoom}
              activeConversation={activeConversation}
              mobileThreadOpen={mobileThreadOpen}
              deepThinkMessages={deepThinkMessages}
              t={t}
              onSelectConversation={(conv, openMobile) => {
                if (conv.kind === 'dm' && !confirmedFriendIds.has(conv.userId)) {
                  setMobileThreadOpen(false);
                  setTab('communities');
                  setToast(t.friendsOnlyLockedTitle);
                  return;
                }
                setActiveConversation(conv);
                if (openMobile) setMobileThreadOpen(true);
              }}
              onCloseMobileThread={() => setMobileThreadOpen(false)}
              onAddDeepThinkMessage={(msg) =>
                setDeepThinkMessages((prev) => [...prev, msg])
              }
              onOpenRoomModal={(mode, group) => {
                setEditingGroup(group ?? null);
                setRoomModalMode(mode);
              }}
              onOpenFriendsTab={() => {
                setMobileThreadOpen(false);
                setTab('communities');
              }}
              onOpenVipManager={(channel) => {
                setVipManagingChannelId(channel.id);
              }}
              onToggleFollowChannel={(channelId, currentlyFollowing) =>
                void handleToggleFollowChannel(channelId, currentlyFollowing)
              }
              onStartCall={(peer, callType) => {
                if (!confirmedFriendIds.has(peer.id)) {
                  setToast(t.friendsOnlyLockedTitle);
                  return;
                }
                setOutgoingCall({ peer, callType });
              }}
              onStartGroupMeet={(group, mode) => {
                setActiveGroupMeet({ group, mode });
              }}
              activeGroupMeets={activeGroupMeetsMap}
              onOpenAdminDriveStudio={
                isOwnerAdmin ? () => setAdminDriveStudioOpen(true) : undefined
              }
              onOpenChannelGroupBot={(targetKind, targetId) => {
                setBotModalInitialTarget({ kind: targetKind, id: targetId });
                setBotModalOpen(true);
              }}
              onOpenArena={openArena}
              groupAutoReplyMap={groupAutoReplyMap}
              liveShareSession={chatLiveLocation.activeShare}
              liveShareStartingPeerId={chatLiveLocation.startingPeerId}
              liveShareGeoError={chatLiveLocation.geoError}
              onStartLiveShare={chatLiveLocation.startSharing}
              onStopLiveShare={() => chatLiveLocation.stopSharing()}
              onRefreshLiveShare={() => chatLiveLocation.refreshNow()}
              onShowToast={(msg) => setToast(msg)}
            />
          )}

          {tab === 'updates' && (
            <UpdatesView
              channels={channels}
              followedChannelIds={followedChannelIds}
              posts={posts}
              sponsoredPosts={sponsoredPosts}
              isAdmin={isOwnerAdmin}
              users={users}
              confirmedFriendIds={confirmedFriendIds}
              currentUser={currentUser}
              t={t}
              onOpenCreateChannel={() => {
                setEditingGroup(null);
                setRoomModalMode('channel');
              }}
              onOpenFriendsTab={() => setTab('communities')}
              onOpenSponsoredModal={() => setSponsoredModalOpen(true)}
              onOpenChannel={(channelId) => {
                setActiveConversation({ kind: 'channel', channelId });
                setMobileThreadOpen(true);
                setTab('chat');
              }}
              onToggleFollowChannel={(channelId, currentlyFollowing) =>
                void handleToggleFollowChannel(channelId, currentlyFollowing)
              }
              onOpenPostComposer={(initialPick) => {
                setComposerMediaPick(initialPick ?? null);
                setComposerOpen(true);
              }}
              onToggleLike={handleToggleLike}
              onAddComment={handleAddComment}
              onSaveAnalysis={handleSaveAnalysis}
              onShare={handleShare}
              onDeletePost={handleDeletePost}
              subTab={updatesSubTab}
              onSubTabChange={setUpdatesSubTab}
              onOpenArena={openArena}
              verifiedBadges={verifiedBadges}
            />
          )}

          {tab === 'arena' && (
            <UsyFxArenaView
              currentUser={currentUser}
              users={users}
              channels={channels}
              groups={groups}
              verifiedBadges={verifiedBadges}
              isAdmin={isOwnerAdmin || isAdminUser}
              language={settings.language}
              activeSubTab={arenaSubTab}
              onSubTabChange={setArenaSubTab}
              onBack={() => setTab('chat')}
              onShowToast={(msg) => setToast(msg)}
            />
          )}

          {tab === 'academy' && (
            <UsyFxAcademyClassroom
              currentUser={currentUser}
              userEmail={authUser?.email || ''}
              emailVerified={isEmailVerified}
              lang={settings.language}
              walletBalanceNgn={dataWallet?.balanceNgn ?? 0}
              onOpenFundWallet={() => {
                setBuyDataInitialFund(true);
                setBuyDataModalOpen(true);
              }}
              onOpenPropChallenge={() => openArena('prop')}
              onNotify={(msg) => setToast(msg)}
            />
          )}

          {tab === 'ledger' && isAdminUser && (
            <AdminBusinessLedger
              isAdmin={isAdminUser}
              adminUid={currentUser.id}
              users={users}
              channels={channels}
              lang={settings.language}
              onNotify={(msg) => setToast(msg)}
            />
          )}

          {tab === 'communities' && (
            <CommunitiesView
              groups={groups}
              users={users}
              currentUserId={currentUser.id}
              confirmedFriendIds={confirmedFriendIds}
              incomingRequests={incomingFriendRequests}
              sentRequestIds={sentFriendRequestIds}
              verifiedBadges={verifiedBadges}
              busyUserIds={busyFriendIds}
              t={t}
              onOpenCreateGroup={() => {
                setEditingGroup(null);
                setRoomModalMode('group');
              }}
              onOpenGroup={(groupId) => {
                setActiveConversation({ kind: 'group', groupId });
                setMobileThreadOpen(true);
                setTab('chat');
              }}
              onOpenPrivateChat={openPrivateChat}
              onSendFriendRequest={(id) => void handleSendFriendRequest(id)}
              onConfirmFriendRequest={(id) =>
                void handleConfirmFriendRequest(id)
              }
              onRemoveFriendOrRequest={(id) =>
                void handleRemoveFriendOrRequest(id)
              }
              onOpenArena={openArena}
              onShowToast={(msg) => setToast(msg)}
            />
          )}

          {tab === 'notifications' && (
            <NotificationsView
              notifications={notifications}
              users={users}
              t={t}
              onMarkAllRead={() =>
                void markAllFirestoreNotificationsRead(
                  notifications.filter((n) => !n.read).map((n) => n.id),
                )
              }
              onMarkRead={(id) => void markFirestoreNotificationRead(id)}
              onOpenFriendsTab={() => setTab('communities')}
            />
          )}

          {tab === 'profile' && (
            <ProfileView
              currentUser={currentUser}
              userContact={authUser.email || authUser.phoneNumber || null}
              userPosts={userPosts}
              isAdmin={isOwnerAdmin}
              creatorEarnings={creatorEarnings}
              payoutRequests={payoutRequests}
              adminPayoutRequests={adminPayoutRequests}
              paidChannelsCount={paidChannelsCount}
              onOpenSponsoredModal={() => setSponsoredModalOpen(true)}
              onOpenDataPromoModal={
                isOwnerAdmin ? () => setDataPromoModalOpen(true) : undefined
              }
              onOpenDeveloperApi={
                isAdminUser ? () => setDeveloperApiModalOpen(true) : undefined
              }
              onOpenChannelGroupBot={() => {
                setBotModalInitialTarget({});
                setBotModalOpen(true);
              }}
              onOpenArena={openArena}
              settings={settings}
              t={t}
              onUpdateProfile={handleUpdateProfile}
              onUpdateSettings={(next) =>
                setSettings((prev) => ({ ...prev, ...next }))
              }
              onChangeLanguage={handleChangeLanguage}
              onSignOut={handleSignOut}
              onToggleLike={handleToggleLike}
              onAddComment={handleAddComment}
              onSaveAnalysis={handleSaveAnalysis}
              onShare={handleShare}
              onDeletePost={handleDeletePost}
              pwa={pwa}
              notif={webNotif}
              verifiedBadges={verifiedBadges}
              onOpenServicesHub={(serviceTab) => {
                if (serviceTab) setActiveServiceTab(serviceTab);
                setServicesHubOpen(true);
              }}
              onShowToast={(msg) => setToast(msg)}
            />
          )}
          {tab !== 'chat' && (
            <footer className="mt-6 pt-4 pb-2 border-t border-slate-200/70 dark:border-slate-800/80 text-center space-y-1.5 px-2">
              <div className="flex items-center justify-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                <button
                  type="button"
                  onClick={() => openLegalPage('privacy')}
                  className="hover:text-slate-700 dark:hover:text-slate-200 underline underline-offset-2"
                >
                  {settings.language === 'ha' ? 'Dokar Sirri' : 'Privacy Policy'}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => openLegalPage('terms')}
                  className="hover:text-slate-700 dark:hover:text-slate-200 underline underline-offset-2"
                >
                  {settings.language === 'ha' ? 'Ka’idoji' : 'Terms of Service'}
                </button>
              </div>
              <EducationalDisclaimer variant="footer" className="max-w-2xl mx-auto" />
            </footer>
          )}
        </main>

        {/* Desktop Right Rail (shown on feed/communities/notifications/profile tabs so ChatView, Academy & Ledger stay wide) */}
        {tab !== 'chat' && tab !== 'academy' && tab !== 'ledger' && tab !== 'arena' && (
          <DeepThinkPanel
            users={users}
            currentUserId={currentUser.id}
            confirmedFriendIds={confirmedFriendIds}
            incomingRequests={incomingFriendRequests}
            busyUserIds={busyFriendIds}
            t={t}
            onConfirmFriendRequest={(id) => void handleConfirmFriendRequest(id)}
            onRemoveFriendOrRequest={(id) =>
              void handleRemoveFriendOrRequest(id)
            }
            onOpenFriendsTab={() => setTab('communities')}
            onOpenPrivateChat={openPrivateChat}
            onOpenDeepThinkChat={() => {
              setActiveConversation({ kind: 'deep_think' });
              setMobileThreadOpen(true);
              setTab('chat');
            }}
          />
        )}
      </div>

      {/* Modern Glassmorphic Mobile Fixed Bottom Navigation Bar (hidden inside active chat thread) */}
      {!isMobileChatThread && (
        <nav
          aria-label="Mobile Navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[64px] pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border-t border-slate-200/70 dark:border-slate-800/80 grid grid-cols-6 items-center shadow-[0_-4px_20px_rgba(15,23,42,0.04)]"
        >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'chat' && tab === 'chat') {
                  setMobileThreadOpen(false);
                }
                setTab(item.id);
              }}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[48px] py-0.5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-all relative ${
                active
                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              <div
                className={`relative px-3 py-1 rounded-full transition-all ${
                  active
                    ? 'bg-emerald-500/12 dark:bg-emerald-500/20'
                    : 'bg-transparent'
                }`}
              >
                <Icon className="w-[19px] h-[19px]" />
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="absolute -top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums ring-2 ring-white dark:ring-slate-900">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className="truncate max-w-[74px] text-[10px] leading-tight tracking-tight">
                {item.label}
              </span>
            </button>
          );
        })}
        </nav>
      )}

      {/* Mobile Quick Tools Bottom Sheet (keeps top bar uncluttered and prevents overflow on narrow phones) */}
      {mobileToolsOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setMobileToolsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={settings.language === 'ha' ? 'Dukkan Kayan Aiki' : 'All Tools & Shortcuts'}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border-t sm:border border-slate-200 dark:border-slate-800 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {settings.language === 'ha' ? 'Kayan Aiki da Ayyuka' : 'Tools & Services'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {settings.language === 'ha'
                    ? 'Zaɓi sashen da kake son buɗewa cikin sauƙi'
                    : 'Open any feature cleanly without crowding the screen'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileToolsOpen(false)}
                aria-label="Close"
                className="min-h-[40px] min-w-[40px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMobileToolsOpen(false);
                  openArena('prop');
                }}
                className="col-span-2 min-h-[58px] px-3.5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-between gap-2.5 text-left transition-colors shadow-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
                    <Award className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold truncate">
                      {settings.language === 'ha'
                        ? 'Rijistar Prop Firm Challenge'
                        : 'Prop Firm Challenge Store'}
                    </p>
                    <p className="text-[11px] text-emerald-100 truncate">
                      {settings.language === 'ha'
                        ? 'Sayi asusun $5k–$50k, karɓi Login ID nan take'
                        : 'Buy $5k–$50k challenge account & get Login ID'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-emerald-100 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileToolsOpen(false);
                  setServicesHubOpen(true);
                }}
                className="min-h-[56px] px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left transition-colors"
              >
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {t.servicesHubNavBtn}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileToolsOpen(false);
                  setBuyDataInitialFund(false);
                  setBuyDataModalOpen(true);
                }}
                className="min-h-[56px] px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left transition-colors"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Wifi className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {t.buyDataNavBtn}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileToolsOpen(false);
                  openArena('quiz');
                }}
                className="min-h-[56px] px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left transition-colors"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Trophy className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                  USY FX Arena
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileToolsOpen(false);
                  setMobileThreadOpen(false);
                  setTab('academy');
                }}
                className="min-h-[56px] px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left transition-colors"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {t.navAcademy}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileToolsOpen(false);
                  setUpdatesSubTab('youtube');
                  setMobileThreadOpen(false);
                  setTab('updates');
                }}
                className="min-h-[56px] px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left transition-colors"
              >
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Tv className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {t.youtubeVideosSubTab}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileToolsOpen(false);
                  setBotModalInitialTarget({});
                  setBotModalOpen(true);
                }}
                className="min-h-[56px] px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left transition-colors"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                  USY FX Bot
                </span>
              </button>

              {isAdminUser && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileToolsOpen(false);
                    setMobileThreadOpen(false);
                    setTab('ledger');
                  }}
                  className="min-h-[56px] px-3 py-2.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/80 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/40 flex items-center gap-2.5 text-left transition-colors"
                >
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <Sheet className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-200 truncate">
                    {t.adminLedgerNavBtn}
                  </span>
                </button>
              )}

              {isAdminUser && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileToolsOpen(false);
                    setDeveloperApiModalOpen(true);
                  }}
                  className="min-h-[56px] px-3 py-2.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/80 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/40 flex items-center gap-2.5 text-left transition-colors"
                >
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-200 truncate">
                    Developer API
                  </span>
                </button>
              )}

              {isOwnerAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileToolsOpen(false);
                    setAdminDriveStudioOpen(true);
                  }}
                  className="col-span-2 min-h-[56px] px-3 py-2.5 rounded-2xl bg-sky-50/80 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/80 hover:bg-sky-100/80 dark:hover:bg-sky-900/40 flex items-center gap-2.5 text-left transition-colors"
                >
                  <div className="w-9 h-9 rounded-xl bg-sky-500/20 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                    <HardDrive className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-semibold text-sky-800 dark:text-sky-200 truncate">
                    {t.adminDriveStudioTitle}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sabon Post Modal */}
      <CreatePostModal
        isOpen={composerOpen}
        authorId={currentUser.id}
        authorName={currentUser.name}
        initialMediaPick={composerMediaPick}
        t={t}
        onClose={() => {
          setComposerOpen(false);
          setComposerMediaPick(null);
        }}
        onPublish={handlePublishPost}
      />

      {/* Create Group / Channel / Private Chat / Manage Members Modal */}
      <CreateRoomModal
        mode={roomModalMode}
        users={users}
        confirmedFriendIds={confirmedFriendIds}
        currentUserId={currentUser.id}
        currentUserName={currentUser.name}
        existingGroup={editingGroup}
        defaultBankDetails={
          creatorEarnings
            ? {
                bankCode: creatorEarnings.bankCode,
                bankName: creatorEarnings.bankName,
                accountNumber: creatorEarnings.accountNumber,
                accountName: creatorEarnings.accountName,
                paystackSubaccountCode: creatorEarnings.paystackSubaccountCode,
              }
            : undefined
        }
        t={t}
        onClose={() => {
          setRoomModalMode(null);
          setEditingGroup(null);
        }}
        onCreateGroup={async ({ name, description, memberIds }) => {
          const groupId = await createFirestoreGroup({
            creatorId: currentUser.id,
            name,
            description,
            memberIds,
          });
          setActiveConversation({ kind: 'group', groupId });
          setMobileThreadOpen(true);
          setTab('chat');
          setToast(t.toastGroupCreated);
          return groupId;
        }}
        onUpdateGroupMembers={async ({ groupId, memberIds }) => {
          await updateFirestoreGroupMembers({
            groupId,
            creatorId: currentUser.id,
            memberIds,
          });
          setToast(t.toastProfileSaved);
        }}
        onCreateChannel={async ({
          name,
          description,
          isVip,
          vipBillingCycle,
          vipPriceLabel,
          vipPaymentInfo,
          priceNgn,
          bankCode,
          bankName,
          accountNumber,
          accountName,
          paystackSubaccountCode,
        }) => {
          const channelId = await createFirestoreChannel({
            creatorId: currentUser.id,
            creatorName: currentUser.name,
            name,
            description,
            isVip,
            vipBillingCycle,
            vipPriceLabel,
            vipPaymentInfo,
            priceNgn,
            bankCode,
            bankName,
            accountNumber,
            accountName,
            paystackSubaccountCode,
          });
          setActiveConversation({ kind: 'channel', channelId });
          setMobileThreadOpen(true);
          setTab('chat');
          setToast(t.toastChannelCreated);
          return channelId;
        }}
        onStartPrivateChat={openPrivateChat}
        onOpenCreatedRoom={(kind, roomId) => {
          if (kind === 'group') {
            setActiveConversation({ kind: 'group', groupId: roomId });
          } else {
            setActiveConversation({ kind: 'channel', channelId: roomId });
          }
          setMobileThreadOpen(true);
          setTab('chat');
        }}
      />

      {/* Admin Sponsored Posts Modal */}
      {isOwnerAdmin && (
        <SponsoredPostModal
          isOpen={sponsoredModalOpen}
          authorId={currentUser.id}
          ads={sponsoredPosts}
          t={t}
          onClose={() => setSponsoredModalOpen(false)}
          onCreateAd={async (params) => {
            await createSponsoredPost({
              authorId: currentUser.id,
              ...params,
            });
            setToast(t.toastAdPublished);
          }}
          onToggleStatus={async (adId, nextStatus) => {
            await toggleSponsoredPostStatus({ adId, nextStatus });
          }}
          onDeleteAd={async (adId, mediaId) => {
            await deleteSponsoredPost(adId, mediaId);
          }}
        />
      )}

      {/* Admin VIP Channel Google Drive Video Uploader */}
      {isOwnerAdmin && (
        <AdminChannelDriveModal
          isOpen={adminDriveStudioOpen}
          channels={channels}
          users={users}
          currentUserId={currentUser.id}
          currentUserName={currentUser.name}
          initialChannelId={
            activeConversation.kind === 'channel'
              ? activeConversation.channelId
              : null
          }
          t={t}
          onClose={() => setAdminDriveStudioOpen(false)}
          onOpenChannel={(channelId) => {
            setActiveConversation({ kind: 'channel', channelId });
            setMobileThreadOpen(true);
            setTab('chat');
          }}
          onToast={(msg) => setToast(msg)}
        />
      )}

      {/* Admin Low-Data Promo Banner Manager */}
      {isOwnerAdmin && (
        <DataPromoAdminModal
          isOpen={dataPromoModalOpen}
          config={dataPromoConfig}
          language={settings.language}
          onClose={() => setDataPromoModalOpen(false)}
          onUpdated={(next) => setDataPromoConfig(next)}
          onTriggerPreview={() => setDataPromoPreview(true)}
          onToast={(msg) => setToast(msg)}
        />
      )}

      {/* VIP Channel Creator Management Modal */}
      <VipChannelModal
        channel={
          vipManagingChannelId
            ? channels.find((c) => c.id === vipManagingChannelId) ?? null
            : null
        }
        users={users}
        currentUserId={currentUser.id}
        currentUserName={currentUser.name}
        earnings={creatorEarnings}
        payoutRequests={payoutRequests}
        paidChannelsCount={paidChannelsCount}
        t={t}
        onClose={() => setVipManagingChannelId(null)}
        onSaveSettings={async ({
          channelId,
          vipBillingCycle,
          vipPriceLabel,
          vipPaymentInfo,
          priceNgn,
          bankCode,
          bankName,
          accountNumber,
          accountName,
          paystackSubaccountCode,
        }) => {
          await updateFirestoreChannelVipSettings({
            channelId,
            creatorId: currentUser.id,
            vipBillingCycle,
            vipPriceLabel,
            vipPaymentInfo,
            priceNgn,
            bankCode,
            bankName,
            accountNumber,
            accountName,
            paystackSubaccountCode,
          });
          setToast(t.vipSettingsSaved);
        }}
        onGrantVip={async (channelId, userId) => {
          await grantChannelVipAccess({
            channelId,
            creatorId: currentUser.id,
            userId,
          });
          setToast(t.vipActiveBadge);
        }}
        onRevokeVip={async (channelId, userId) => {
          await revokeChannelVipAccess({
            channelId,
            creatorId: currentUser.id,
            userId,
          });
        }}
        onToast={(msg) => setToast(msg)}
      />

      {/* Buy Mobile Data (SMEPlug) Modal */}
      <BuyDataModal
        isOpen={buyDataModalOpen}
        initialShowFund={buyDataInitialFund}
        userId={currentUser.id}
        userEmail={authUser?.email || ''}
        isAdmin={isOwnerAdmin}
        wallet={dataWallet}
        transactions={dataTransactions}
        t={t}
        onClose={() => {
          setBuyDataModalOpen(false);
          setBuyDataInitialFund(false);
        }}
        onToast={(msg) => setToast(msg)}
      />

      {/* 5-in-1 Services & Marketplace Hub Modal */}
      <ServicesHubModal
        isOpen={servicesHubOpen}
        activeTab={activeServiceTab}
        onSelectTab={setActiveServiceTab}
        userId={currentUser.id}
        userName={currentUser.name}
        userHandle={currentUser.handle}
        userEmail={authUser?.email || ''}
        isAdmin={isOwnerAdmin}
        language={settings.language}
        wallet={dataWallet}
        verifiedBadges={verifiedBadges}
        t={t}
        onClose={() => setServicesHubOpen(false)}
        onOpenFundWallet={() => {
          setServicesHubOpen(false);
          setBuyDataInitialFund(true);
          setBuyDataModalOpen(true);
        }}
        onOpenAcademy={() => {
          setMobileThreadOpen(false);
          setTab('academy');
        }}
        onToast={(msg) => setToast(msg)}
      />

      {/* Admin Developer API & Key Management Portal */}
      <DeveloperApiModal
        isOpen={developerApiModalOpen}
        isAdmin={isAdminUser}
        adminName={currentUser.name}
        lang={settings.language}
        onClose={() => setDeveloperApiModalOpen(false)}
        onNotify={(msg) => setToast(msg)}
      />

      {/* USY FX Channel & Group Auto-Post Bot Studio (Bot #2) */}
      <ChannelGroupBotModal
        isOpen={botModalOpen}
        language={settings.language}
        currentUserId={currentUser.id}
        currentUserName={currentUser.name}
        isAdmin={isOwnerAdmin || isAdminUser}
        channels={channels}
        groups={groups}
        initialTargetKind={botModalInitialTarget.kind}
        initialTargetId={botModalInitialTarget.id}
        schedules={botSchedules}
        onSchedulesChange={setBotSchedules}
        onGroupAutoReplyChange={setGroupAutoReplyMap}
        onShowToast={(msg) => setToast(msg)}
        onClose={() => setBotModalOpen(false)}
      />

      {/* Real-Time Audio / Video Call Overlay */}
      {(outgoingCall || incomingCall) && (
        <CallOverlay
          currentUserId={currentUser.id}
          currentUserName={currentUser.name}
          outgoingCall={outgoingCall}
          incomingCall={outgoingCall ? null : incomingCall}
          users={users}
          t={t}
          onClose={(statusMessage) => {
            setOutgoingCall(null);
            setIncomingCall(null);
            if (statusMessage) setToast(statusMessage);
          }}
        />
      )}

      {/* Google Meet-Style Group Live Video, Audio & Screen Share Room */}
      {activeGroupMeet && (
        <GroupMeetOverlay
          group={activeGroupMeet.group}
          currentUser={currentUser}
          isCurrentUserVerified={Boolean(verifiedBadges[currentUser.id])}
          initialMode={activeGroupMeet.mode}
          language={settings.language}
          onClose={(statusMessage) => {
            setActiveGroupMeet(null);
            if (statusMessage) setToast(statusMessage);
          }}
          onToast={(msg) => setToast(msg)}
        />
      )}

      {/* Non-blocking Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[70] max-w-[90vw] truncate px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
