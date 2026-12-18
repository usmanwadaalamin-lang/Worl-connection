import { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  BrainCircuit,
  Calculator,
  Captions,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Crown,
  ExternalLink,
  Film,
  FolderOpen,
  Gift,
  HardDrive,
  Headphones,
  ImagePlus,
  Languages,
  Link2,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Megaphone,
  MessageSquarePlus,
  Mic,
  NotebookPen,
  Phone,
  Plus,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  Trophy,
  Upload,
  UserPlus,
  Users,
  Video,
  Wallet,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import { ArenaTabId } from '../lib/growthHub';
import {
  ActiveConversation,
  CallType,
  ChannelPostItem,
  ChannelRoom,
  ChannelVipReceipt,
  ChatLiveLocation,
  ChatMessage,
  ChatThreadSummary,
  GroupMessageItem,
  GroupRoom,
  LiveShareDurationMinutes,
  UserProfile,
  VipBillingCycle,
} from '../types/social';
import { Avatar } from './Avatar';
import { ChatMediaBubble } from './ChatMediaBubble';
import { VoiceNotePlayer } from './VoiceNotePlayer';
import { LiveChatLocationModal } from './LiveChatLocationModal';
import { EducationalDisclaimer } from './EducationalDisclaimer';
import { ActiveLiveShareSession } from '../lib/useChatLiveLocation';
import {
  buildRoomInviteLink,
  copyTextToClipboard,
  getCachedShortInviteLink,
  RoomInviteKind,
  shareOrCopyInviteLink,
  shortenRoomInviteLink,
} from '../lib/inviteLinks';
import {
  calculateLotSizeTextForBot,
  extractReadableError,
  fetchLiveDataPlansSummaryForBot,
  queryDeepThink,
  summarizeChatRoom,
  transcribeVoiceNote,
  translateChatMessage,
  TranslationTarget,
} from '../lib/thinkApi';
import { extractYouTubeVideoIds } from '../lib/youtube';
import { GoogleDriveVideoPlayer } from './GoogleDriveVideoPlayer';
import { YouTubeEmbed } from './YouTubeEmbed';
import {
  ADMIN_DRIVE_EMAIL,
  clearDriveAccessToken,
  connectGoogleDriveWithPopup,
  extractGoogleDriveVideoIds,
  getDriveAccessToken,
  getDriveConnectedEmail,
  GoogleDriveVideoFile,
  listGoogleDriveVideos,
  uploadVideoToGoogleDriveResumable,
} from '../lib/googleDrive';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ChatMediaPayload,
  completePaystackChannelJoin,
  compressReceiptImage,
  computeDistanceMeters,
  createChatDocId,
  formatDistanceLabel,
  formatFirestoreTime,
  formatNgnChannelPriceLabel,
  getDirectThreadId,
  markDirectMessagesRead,
  markRoomReadCursor,
  pruneExpiredChannelVipMembers,
  publishFirestoreChannelPost,
  sendFirestoreDirectMessage,
  sendFirestoreGroupMessage,
  submitChannelVipReceipt,
  subscribeDirectLiveLocation,
  syncChannelVipPostVisibility,
  upsertGroupReadReceipt,
  VoiceNotePayload,
} from '../lib/firestoreSocial';
import {
  formatMediaDuration,
  MAX_CHANNEL_STORAGE_BYTES,
  MAX_CHANNEL_VIDEO_SECONDS,
  MAX_CHAT_VIDEO_SECONDS,
  maybeCompressChatVideo,
  prepareChatVideoMetadata,
  PreparedChatVideoMeta,
  processImageForPost,
  ProcessedPostMedia,
  uploadChatOrChannelMedia,
} from '../lib/mediaPosts';
import {
  ensurePaystackPublicKey,
  formatNaira,
  getPaystackPublicKey,
  openPaystackCheckout,
  verifyPaystackPaymentOnServer,
} from '../lib/paystack';
import { loadPublicConfig } from '../lib/publicConfig';
import { Language, Translations } from '../lib/i18n';
import { useBackHandler } from '../lib/backNavigation';
import { RoomModalMode } from './CreateRoomModal';

interface ChatViewProps {
  users: UserProfile[];
  confirmedFriendIds: Set<string>;
  currentUser: UserProfile;
  currentUserId: string;
  currentUserName: string;
  isAdmin: boolean;
  language: Language;
  dmThreads: ChatThreadSummary[];
  groups: GroupRoom[];
  channels: ChannelRoom[];
  followedChannelIds: Set<string>;
  readSeqByRoom: Map<string, number>;
  activeConversation: ActiveConversation;
  mobileThreadOpen: boolean;
  deepThinkMessages: ChatMessage[];
  t: Translations;
  onSelectConversation: (conv: ActiveConversation, openMobile?: boolean) => void;
  onCloseMobileThread: () => void;
  onAddDeepThinkMessage: (msg: ChatMessage) => void;
  onOpenRoomModal: (mode: RoomModalMode, group?: GroupRoom) => void;
  onOpenFriendsTab: () => void;
  onOpenVipManager: (channel: ChannelRoom) => void;
  onToggleFollowChannel: (channelId: string, currentlyFollowing: boolean) => void;
  onStartCall: (peer: UserProfile, callType: CallType) => void;
  onStartGroupMeet?: (group: GroupRoom, mode: 'video' | 'audio') => void;
  activeGroupMeets?: Record<
    string,
    { count: number; startedAtMs: number; hostName: string; screenSharing: boolean }
  >;
  onOpenAdminDriveStudio?: () => void;
  onOpenChannelGroupBot?: (targetKind?: 'channel' | 'group', targetId?: string) => void;
  onOpenArena?: (subTab: ArenaTabId) => void;
  groupAutoReplyMap?: Record<string, boolean>;
  liveShareSession: ActiveLiveShareSession | null;
  liveShareStartingPeerId: string | null;
  liveShareGeoError: string | null;
  onStartLiveShare: (
    peerId: string,
    peerName: string,
    durationMinutes: LiveShareDurationMinutes,
  ) => Promise<boolean>;
  onStopLiveShare: () => Promise<void>;
  onRefreshLiveShare: () => Promise<void>;
  onShowToast?: (msg: string) => void;
}

type ChatFilter = 'all' | 'private' | 'groups' | 'channels';

const TRANSLATION_TARGETS: Array<{ code: TranslationTarget; label: string }> = [
  { code: 'Hausa', label: 'Hausa' },
  { code: 'English', label: 'English' },
  { code: 'Arabic', label: 'العربية' },
  { code: 'French', label: 'Français' },
];

interface FirestoreThreadMsg extends ChatMessage {
  ms: number;
}

type PendingComposerAttachment =
  | {
      kind: 'image';
      processed: ProcessedPostMedia;
      previewUrl: string;
      sizeBytes: number;
    }
  | {
      kind: 'video';
      meta: PreparedChatVideoMeta;
      previewUrl: string;
      sizeBytes: number;
    };

interface PendingOutgoingMessage {
  id: string;
  roomKey: string;
  kind: 'dm' | 'group' | 'channel';
  targetId: string;
  authorName: string;
  text: string;
  messageType: 'text' | 'voice' | 'image' | 'video';
  audioData?: string;
  audioDuration?: number;
  localMediaUrl?: string;
  mediaPoster?: string;
  mediaDuration?: number;
  mediaWidth?: number;
  mediaHeight?: number;
  mediaSizeBytes?: number;
  timestamp: string;
  ms: number;
  stage: 'preparing' | 'uploading' | 'sending' | 'failed';
  progressPct: number | null;
  errorText?: string;
  retryJob?: {
    voice?: VoiceNotePayload;
    attachment?: PendingComposerAttachment;
    scopeAllowedUids?: string[];
    isPublicChannel?: boolean;
    knownThreadExists?: boolean;
    knownGroupMeta?: { memberIds: string[]; messageSeq: number };
    knownChannelMeta?: {
      isVip: boolean;
      creatorId?: string;
      vipMemberIds?: string[];
      messageSeq: number;
    };
  };
  abortController?: AbortController;
}

function getConversationRoomKey(conv: ActiveConversation): string {
  if (conv.kind === 'dm') return `dm_${conv.userId}`;
  if (conv.kind === 'group') return `group_${conv.groupId}`;
  if (conv.kind === 'channel') return `channel_${conv.channelId}`;
  return 'deep_think';
}

export function ChatView({
  users,
  confirmedFriendIds,
  currentUser,
  currentUserId,
  currentUserName,
  isAdmin,
  language,
  dmThreads,
  groups,
  channels,
  followedChannelIds,
  readSeqByRoom,
  activeConversation,
  mobileThreadOpen,
  deepThinkMessages,
  t,
  onSelectConversation,
  onCloseMobileThread,
  onAddDeepThinkMessage,
  onOpenRoomModal,
  onOpenFriendsTab,
  onOpenVipManager,
  onToggleFollowChannel,
  onStartCall,
  onStartGroupMeet,
  activeGroupMeets,
  onOpenAdminDriveStudio,
  onOpenChannelGroupBot,
  onOpenArena,
  groupAutoReplyMap,
  liveShareSession,
  liveShareStartingPeerId,
  liveShareGeoError,
  onStartLiveShare,
  onStopLiveShare,
  onRefreshLiveShare,
  onShowToast,
}: ChatViewProps) {
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [fabMenuOpen, setFabMenuOpen] = useState(false);

  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [lotCalcOpen, setLotCalcOpen] = useState(false);
  const [lotBalance, setLotBalance] = useState('500');
  const [lotRiskPct, setLotRiskPct] = useState('1');
  const [lotSlPips, setLotSlPips] = useState('25');
  const handledBotGroupMsgIdsRef = useRef<Set<string>>(new Set());

  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [pendingAttachment, setPendingAttachment] =
    useState<PendingComposerAttachment | null>(null);
  const [processingMedia, setProcessingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [pendingOutgoing, setPendingOutgoing] = useState<
    PendingOutgoingMessage[]
  >([]);
  const pendingOutgoingRef = useRef<PendingOutgoingMessage[]>([]);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const [channelDriveDrawerOpen, setChannelDriveDrawerOpen] = useState(false);
  const [channelEmailDrawerOpen, setChannelEmailDrawerOpen] = useState(false);
  const [channelDriveConnected, setChannelDriveConnected] = useState<boolean>(
    () => Boolean(getDriveAccessToken()),
  );
  const [channelDriveEmail, setChannelDriveEmail] = useState<string | null>(() =>
    getDriveConnectedEmail(),
  );
  const [channelDriveConnecting, setChannelDriveConnecting] = useState(false);
  const [channelDriveLoadingList, setChannelDriveLoadingList] = useState(false);
  const [channelDriveVideos, setChannelDriveVideos] = useState<
    GoogleDriveVideoFile[]
  >([]);
  const [channelDriveSearch, setChannelDriveSearch] = useState('');
  const [channelDriveUploading, setChannelDriveUploading] = useState(false);
  const [channelDriveUploadPct, setChannelDriveUploadPct] = useState(0);
  const [channelDriveError, setChannelDriveError] = useState<string | null>(
    null,
  );
  const [channelPendingDriveFile, setChannelPendingDriveFile] =
    useState<File | null>(null);
  const channelDriveInputRef = useRef<HTMLInputElement | null>(null);
  const channelDriveAbortRef = useRef<AbortController | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordStartMsRef = useRef<number>(0);
  const recordTimerRef = useRef<number | null>(null);

  const [dmMessages, setDmMessages] = useState<FirestoreThreadMsg[]>([]);
  const [groupMessages, setGroupMessages] = useState<GroupMessageItem[]>([]);
  const [channelPosts, setChannelPosts] = useState<ChannelPostItem[]>([]);
  const [liveMapModalOpen, setLiveMapModalOpen] = useState(false);
  const [partnerLiveLocation, setPartnerLiveLocation] =
    useState<ChatLiveLocation | null>(null);
  const [myLiveLocation, setMyLiveLocation] = useState<ChatLiveLocation | null>(
    null,
  );
  const [vipDocState, setVipDocState] = useState<{
    loaded: boolean;
    exists: boolean;
    accessMode: 'weekly' | 'monthly' | 'lifetime';
    expiresAtMs: number | null;
  }>({
    loaded: false,
    exists: false,
    accessMode: 'monthly',
    expiresAtMs: null,
  });
  const [vipNowMs, setVipNowMs] = useState<number>(() => Date.now());
  const [myVipReceipts, setMyVipReceipts] = useState<ChannelVipReceipt[]>([]);
  const [creatorPendingReceiptsCount, setCreatorPendingReceiptsCount] =
    useState(0);
  const [paystackStage, setPaystackStage] = useState<
    'idle' | 'checkout' | 'verifying'
  >('idle');
  const [paystackError, setPaystackError] = useState<string | null>(null);
  const [runtimePaystackReady, setRuntimePaystackReady] = useState<boolean>(
    () => Boolean(getPaystackPublicKey()),
  );
  const [paystackEmailInput, setPaystackEmailInput] = useState<string>(
    () => auth.currentUser?.email || '',
  );
  useEffect(() => {
    let active = true;
    void loadPublicConfig().then((cfg) => {
      if (active && cfg.paystackPublicKey) {
        setRuntimePaystackReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  const [receiptAmount, setReceiptAmount] = useState('');
  const [receiptRef, setReceiptRef] = useState('');
  const [receiptNote, setReceiptNote] = useState('');
  const [receiptImage, setReceiptImage] = useState('');
  const [receiptSubmitting, setReceiptSubmitting] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const receiptFileInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedVipInfo, setCopiedVipInfo] = useState(false);
  const [groupReadReceipts, setGroupReadReceipts] = useState<
    Map<string, number>
  >(() => new Map());
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(min-width: 768px)').matches
      : true,
  );
  const [openTranslateMsgId, setOpenTranslateMsgId] = useState<string | null>(
    null,
  );
  const [translatingMsgKey, setTranslatingMsgKey] = useState<string | null>(
    null,
  );
  const [translationsByMsgId, setTranslationsByMsgId] = useState<
    Record<string, { targetLanguage: TranslationTarget; text: string }>
  >({});
  const [translateErrorByMsgId, setTranslateErrorByMsgId] = useState<
    Record<string, string>
  >({});
  const [transcribingMsgId, setTranscribingMsgId] = useState<string | null>(
    null,
  );
  const [transcriptsByMsgId, setTranscriptsByMsgId] = useState<
    Record<string, string>
  >({});
  const [transcriptErrorByMsgId, setTranscriptErrorByMsgId] = useState<
    Record<string, string>
  >({});
  const [summarizingRoomKey, setSummarizingRoomKey] = useState<string | null>(
    null,
  );
  const [summaryByRoomKey, setSummaryByRoomKey] = useState<
    Record<string, { summary: string; messageCount: number }>
  >({});
  const [summaryErrorByRoomKey, setSummaryErrorByRoomKey] = useState<
    Record<string, string>
  >({});
  const [summaryOpenRoomKey, setSummaryOpenRoomKey] = useState<string | null>(
    null,
  );
  const [inviteBannerRoomKey, setInviteBannerRoomKey] = useState<string | null>(
    null,
  );
  const [copiedInviteRoomKey, setCopiedInviteRoomKey] = useState<string | null>(
    null,
  );
  const [shortInviteByRoomKey, setShortInviteByRoomKey] = useState<
    Record<string, string>
  >({});
  const [shorteningInviteRoomKey, setShorteningInviteRoomKey] = useState<
    string | null
  >(null);
  const messagesViewportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsDesktopViewport(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isThreadVisible = mobileThreadOpen || isDesktopViewport;

  useBackHandler(fabMenuOpen, () => setFabMenuOpen(false));
  useBackHandler(attachMenuOpen, () => setAttachMenuOpen(false));
  useBackHandler(summaryOpenRoomKey !== null, () => setSummaryOpenRoomKey(null));

  const peers = useMemo(
    () =>
      users.filter(
        (u) => u.id !== currentUserId && confirmedFriendIds.has(u.id),
      ),
    [users, currentUserId, confirmedFriendIds],
  );

  const threadSummaryByPeer = useMemo(() => {
    const map = new Map<string, ChatThreadSummary>();
    for (const th of dmThreads) {
      map.set(th.peerId, th);
    }
    return map;
  }, [dmThreads]);

  const sortedPeers = useMemo(() => {
    return [...peers].sort((a, b) => {
      const ta = threadSummaryByPeer.get(a.id)?.updatedAtMs ?? 0;
      const tb = threadSummaryByPeer.get(b.id)?.updatedAtMs ?? 0;
      if (tb !== ta) return tb - ta;
      return a.name.localeCompare(b.name);
    });
  }, [peers, threadSummaryByPeer]);

  const activePeer =
    activeConversation.kind === 'dm'
      ? peers.find((u) => u.id === activeConversation.userId) ?? null
      : null;

  const activeGroup =
    activeConversation.kind === 'group'
      ? groups.find((g) => g.id === activeConversation.groupId) ?? null
      : null;

  const activeChannel =
    activeConversation.kind === 'channel'
      ? channels.find((c) => c.id === activeConversation.channelId) ?? null
      : null;

  const activeDmPeerId =
    activeConversation.kind === 'dm' && activePeer ? activePeer.id : null;
  const activeGroupId =
    activeConversation.kind === 'group' && activeGroup ? activeGroup.id : null;
  const activeChannelId =
    activeConversation.kind === 'channel' && activeChannel
      ? activeChannel.id
      : null;
  const activeChannelIsVip = Boolean(activeChannel?.isVip);
  const activeChannelCreatorId = activeChannel?.creatorId ?? null;
  const activeChannelPriceNgn = activeChannel?.priceNgn;
  const activeChannelBillingCycle = activeChannel?.vipBillingCycle;
  const activeChannelVipPriceLabel = activeChannel?.vipPriceLabel;

  useEffect(() => {
    setChannelDriveDrawerOpen(false);
    setChannelEmailDrawerOpen(false);
    setChannelPendingDriveFile(null);
    setChannelDriveError(null);
  }, [activeConversation.kind, activeChannelId]);

  useEffect(() => {
    return () => {
      channelDriveAbortRef.current?.abort();
    };
  }, []);

  // Listen to 1-on-1 Private Chat messages
  useEffect(() => {
    if (!activeDmPeerId) {
      setDmMessages([]);
      return;
    }

    const sorted = [currentUserId, activeDmPeerId].sort();
    const threadId = `${sorted[0]}_${sorted[1]}`;
    const path = `chats/${threadId}/messages`;

    let sentMap = new Map<string, FirestoreThreadMsg>();
    let receivedMap = new Map<string, FirestoreThreadMsg>();

    const syncMerged = () => {
      const merged = new Map<string, FirestoreThreadMsg>([
        ...sentMap,
        ...receivedMap,
      ]);
      const list = Array.from(merged.values()).sort((a, b) => a.ms - b.ms);
      setDmMessages(list);
    };

    const parseDoc = (
      id: string,
      data: Record<string, unknown>,
      pending: boolean,
    ): FirestoreThreadMsg => {
      const ts = data.createdAt;
      const date = ts instanceof Timestamp ? ts.toDate() : new Date();
      const rawMsgType = data.messageType;
      const messageType: ChatMessage['messageType'] =
        rawMsgType === 'voice' ||
        rawMsgType === 'image' ||
        rawMsgType === 'video'
          ? rawMsgType
          : 'text';
      return {
        id,
        sender: data.senderId === currentUserId ? 'me' : 'them',
        text: String(data.text ?? ''),
        read: Boolean(data.read),
        pending,
        messageType,
        audioData:
          typeof data.audioData === 'string' ? data.audioData : undefined,
        audioDuration:
          typeof data.audioDuration === 'number'
            ? data.audioDuration
            : undefined,
        mediaId: typeof data.mediaId === 'string' ? data.mediaId : undefined,
        mediaUrl: typeof data.mediaUrl === 'string' ? data.mediaUrl : undefined,
        mediaType:
          data.mediaType === 'image' || data.mediaType === 'video'
            ? data.mediaType
            : undefined,
        mediaMimeType:
          typeof data.mediaMimeType === 'string'
            ? data.mediaMimeType
            : undefined,
        mediaPoster:
          typeof data.mediaPoster === 'string' ? data.mediaPoster : undefined,
        mediaDuration:
          typeof data.mediaDuration === 'number'
            ? data.mediaDuration
            : undefined,
        mediaWidth:
          typeof data.mediaWidth === 'number' ? data.mediaWidth : undefined,
        mediaHeight:
          typeof data.mediaHeight === 'number' ? data.mediaHeight : undefined,
        timestamp: date.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        ms: date.getTime(),
      };
    };

    const unsubSent = onSnapshot(
      query(
        collection(db, 'chats', threadId, 'messages'),
        where('senderId', '==', currentUserId),
      ),
      (snap) => {
        const next = new Map<string, FirestoreThreadMsg>();
        for (const d of snap.docs) {
          next.set(
            d.id,
            parseDoc(d.id, d.data(), d.metadata.hasPendingWrites),
          );
        }
        sentMap = next;
        syncMerged();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );

    const unsubReceived = onSnapshot(
      query(
        collection(db, 'chats', threadId, 'messages'),
        where('recipientId', '==', currentUserId),
      ),
      (snap) => {
        const next = new Map<string, FirestoreThreadMsg>();
        for (const d of snap.docs) {
          next.set(
            d.id,
            parseDoc(d.id, d.data(), d.metadata.hasPendingWrites),
          );
        }
        receivedMap = next;
        syncMerged();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );

    return () => {
      unsubSent();
      unsubReceived();
    };
  }, [activeDmPeerId, currentUserId]);

  // Listen to opt-in live GPS locations inside active 1-on-1 DM
  useEffect(() => {
    setLiveMapModalOpen(false);
    if (!activeDmPeerId || !currentUserId) {
      setPartnerLiveLocation(null);
      setMyLiveLocation(null);
      return;
    }

    const threadId = getDirectThreadId(currentUserId, activeDmPeerId);
    const unsubPartner = subscribeDirectLiveLocation({
      threadId,
      targetUserId: activeDmPeerId,
      onData: (loc) => setPartnerLiveLocation(loc),
    });
    const unsubSelf = subscribeDirectLiveLocation({
      threadId,
      targetUserId: currentUserId,
      onData: (loc) => setMyLiveLocation(loc),
    });

    return () => {
      unsubPartner();
      unsubSelf();
    };
  }, [activeDmPeerId, currentUserId]);

  // Automatically clear expired live location markers in client view
  useEffect(() => {
    if (!partnerLiveLocation && !myLiveLocation) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setPartnerLiveLocation((prev) =>
        prev && prev.expiresAtMs > 0 && prev.expiresAtMs <= now ? null : prev,
      );
      setMyLiveLocation((prev) =>
        prev && prev.expiresAtMs > 0 && prev.expiresAtMs <= now ? null : prev,
      );
    }, 10000);
    return () => window.clearInterval(timer);
  }, [partnerLiveLocation, myLiveLocation]);

  // Listen to Group Messages
  useEffect(() => {
    if (!activeGroupId) {
      setGroupMessages([]);
      return;
    }

    const groupId = activeGroupId;
    const path = `groups/${groupId}/messages`;

    const unsub = onSnapshot(
      query(
        collection(db, 'groups', groupId, 'messages'),
        where('groupId', '==', groupId),
        where('visibleTo', 'array-contains', currentUserId),
      ),
      (snap) => {
        const list: GroupMessageItem[] = snap.docs.map((d) => {
          const data = d.data();
          const ts = data.createdAt;
          const date = ts instanceof Timestamp ? ts.toDate() : new Date();
          const rawMsgType = data.messageType;
          const messageType: GroupMessageItem['messageType'] =
            rawMsgType === 'voice' ||
            rawMsgType === 'image' ||
            rawMsgType === 'video'
              ? rawMsgType
              : 'text';
          return {
            id: d.id,
            groupId,
            senderId: String(data.senderId ?? ''),
            senderName: String(data.senderName ?? 'Member'),
            text: String(data.text ?? ''),
            messageType,
            audioData:
              typeof data.audioData === 'string' ? data.audioData : undefined,
            audioDuration:
              typeof data.audioDuration === 'number'
                ? data.audioDuration
                : undefined,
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
            timestamp: date.toLocaleTimeString('en-US', {
              hour: '2-digit',
              minute: '2-digit',
            }),
            ms: date.getTime(),
            pending: d.metadata.hasPendingWrites,
          };
        });
        list.sort((a, b) => a.ms - b.ms);
        setGroupMessages(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );

    return () => unsub();
  }, [activeGroupId, currentUserId]);

  // Listen to Group Read Receipts for sender checkmarks
  useEffect(() => {
    if (!activeGroupId) {
      setGroupReadReceipts(new Map());
      return;
    }

    const groupId = activeGroupId;
    const path = `groups/${groupId}/readReceipts`;
    const unsub = onSnapshot(
      query(
        collection(db, 'groups', groupId, 'readReceipts'),
        where('groupId', '==', groupId),
        where('visibleTo', 'array-contains', currentUserId),
      ),
      (snap) => {
        const next = new Map<string, number>();
        for (const d of snap.docs) {
          const data = d.data();
          const uid = String(data.userId ?? d.id);
          const ts = data.lastReadAt;
          const ms = ts instanceof Timestamp ? ts.toDate().getTime() : 0;
          next.set(uid, ms);
        }
        setGroupReadReceipts(next);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );

    return () => unsub();
  }, [activeGroupId, currentUserId]);

  // Listen to live VIP membership record & expiration for current user
  useEffect(() => {
    setCopiedVipInfo(false);
    setPaystackStage('idle');
    setPaystackError(null);
    setPaystackEmailInput((prev) => auth.currentUser?.email || prev || '');
    setReceiptError(null);
    setReceiptImage('');
    setReceiptRef('');
    setReceiptNote('');
    if (
      !activeChannelId ||
      !activeChannelIsVip ||
      activeChannelCreatorId === currentUserId
    ) {
      setVipDocState({
        loaded: false,
        exists: false,
        accessMode: 'monthly',
        expiresAtMs: null,
      });
      setReceiptAmount('');
      return;
    }

    setReceiptAmount(
      formatNgnChannelPriceLabel(
        activeChannelPriceNgn,
        activeChannelBillingCycle,
        activeChannelVipPriceLabel,
      ),
    );
    setVipNowMs(Date.now());
    setVipDocState({
      loaded: false,
      exists: false,
      accessMode: 'monthly',
      expiresAtMs: null,
    });

    const memberRef = doc(
      db,
      'channels',
      activeChannelId,
      'vipMembers',
      currentUserId,
    );
    const unsub = onSnapshot(
      memberRef,
      (snap) => {
        if (!snap.exists()) {
          setVipDocState({
            loaded: true,
            exists: false,
            accessMode: 'monthly',
            expiresAtMs: null,
          });
          return;
        }
        const data = snap.data();
        const accessMode: 'weekly' | 'monthly' | 'lifetime' =
          data.accessMode === 'lifetime'
            ? 'lifetime'
            : data.accessMode === 'weekly'
              ? 'weekly'
              : 'monthly';
        const rawExp = data.expiresAt;
        const expiresAtMs =
          rawExp instanceof Timestamp ? rawExp.toMillis() : null;
        setVipNowMs(Date.now());
        setVipDocState({
          loaded: true,
          exists: true,
          accessMode,
          expiresAtMs,
        });
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.GET,
          `channels/${activeChannelId}/vipMembers/${currentUserId}`,
        );
      },
    );

    return () => unsub();
  }, [
    activeChannelId,
    activeChannelIsVip,
    activeChannelCreatorId,
    activeChannelPriceNgn,
    activeChannelBillingCycle,
    activeChannelVipPriceLabel,
    currentUserId,
  ]);

  // Automatic 30-day expiration timer so open screens lock immediately on expiry
  useEffect(() => {
    if (
      !vipDocState.exists ||
      vipDocState.accessMode === 'lifetime' ||
      vipDocState.expiresAtMs === null
    ) {
      return;
    }
    const remainingMs = vipDocState.expiresAtMs - Date.now();
    if (remainingMs <= 0) return;
    const delay = Math.min(remainingMs + 300, 60 * 60 * 1000);
    const timer = window.setTimeout(() => {
      setVipNowMs(Date.now());
    }, delay);
    return () => window.clearTimeout(timer);
  }, [vipDocState, vipNowMs]);

  // Listen to subscriber's own VIP receipts on active VIP channel
  useEffect(() => {
    if (
      !activeChannelId ||
      !activeChannelIsVip ||
      activeChannelCreatorId === currentUserId
    ) {
      setMyVipReceipts([]);
      return;
    }

    const channelId = activeChannelId;
    const unsub = onSnapshot(
      query(
        collection(db, 'channels', channelId, 'vipReceipts'),
        where('channelId', '==', channelId),
        where('userId', '==', currentUserId),
      ),
      (snap) => {
        const list: ChannelVipReceipt[] = snap.docs.map((d) => {
          const data = d.data();
          const { label, ms } = formatFirestoreTime(data.createdAt);
          const verdict =
            data.aiVerdict === 'match' ||
            data.aiVerdict === 'review' ||
            data.aiVerdict === 'mismatch' ||
            data.aiVerdict === 'unavailable'
              ? data.aiVerdict
              : 'review';
          const status =
            data.status === 'approved' || data.status === 'rejected'
              ? data.status
              : 'pending';
          return {
            id: d.id,
            channelId,
            creatorId: String(data.creatorId ?? ''),
            userId: String(data.userId ?? currentUserId),
            userName: String(data.userName ?? currentUserName),
            userHandle: String(data.userHandle ?? currentUser.handle),
            amountText: String(data.amountText ?? ''),
            referenceText: String(data.referenceText ?? ''),
            note: String(data.note ?? ''),
            receiptImage:
              typeof data.receiptImage === 'string'
                ? data.receiptImage
                : undefined,
            status,
            aiVerdict: verdict,
            aiSummary: String(data.aiSummary ?? ''),
            reviewedBy:
              typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
            createdAt: label,
            createdAtMs: ms,
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setMyVipReceipts(list);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `channels/${channelId}/vipReceipts`,
        );
      },
    );

    return () => unsub();
  }, [
    activeChannelId,
    activeChannelIsVip,
    activeChannelCreatorId,
    currentUserId,
    currentUserName,
    currentUser.handle,
  ]);

  // Creator: listen for pending receipts badge & auto-prune expired VIP subscribers
  useEffect(() => {
    if (
      !activeChannelId ||
      !activeChannelIsVip ||
      activeChannelCreatorId !== currentUserId
    ) {
      setCreatorPendingReceiptsCount(0);
      return;
    }

    const channelId = activeChannelId;
    void pruneExpiredChannelVipMembers({
      channelId,
      creatorId: currentUserId,
    })
      .then(() =>
        syncChannelVipPostVisibility({
          channelId,
          creatorId: currentUserId,
        }),
      )
      .catch(() => {});

    const unsub = onSnapshot(
      query(
        collection(db, 'channels', channelId, 'vipReceipts'),
        where('channelId', '==', channelId),
        where('creatorId', '==', currentUserId),
      ),
      (snap) => {
        let pending = 0;
        for (const d of snap.docs) {
          if (d.data().status === 'pending') pending += 1;
        }
        setCreatorPendingReceiptsCount(pending);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `channels/${channelId}/vipReceipts`,
        );
      },
    );

    return () => unsub();
  }, [activeChannelId, activeChannelIsVip, activeChannelCreatorId, currentUserId]);

  const isOneTimeChannel = activeChannel?.vipBillingCycle === 'once';

  const isVipExpired = Boolean(
    activeChannel?.isVip &&
      activeChannel.creatorId !== currentUserId &&
      vipDocState.exists &&
      vipDocState.accessMode !== 'lifetime' &&
      vipDocState.expiresAtMs !== null &&
      vipDocState.expiresAtMs <= vipNowMs,
  );

  const vipDaysLeft =
    vipDocState.exists &&
    vipDocState.accessMode !== 'lifetime' &&
    vipDocState.expiresAtMs !== null &&
    vipDocState.expiresAtMs > vipNowMs
      ? Math.max(
          1,
          Math.ceil(
            (vipDocState.expiresAtMs - vipNowMs) / (24 * 60 * 60 * 1000),
          ),
        )
      : null;

  const canReadActiveChannel = Boolean(
    activeChannel &&
      (!activeChannel.isVip ||
        activeChannel.creatorId === currentUserId ||
        isAdmin ||
        (vipDocState.exists && !isVipExpired)),
  );

  const activeSummaryRoomKey =
    activeConversation.kind === 'group' && activeGroup
      ? `group_${activeGroup.id}`
      : activeConversation.kind === 'channel' &&
          activeChannel &&
          canReadActiveChannel
        ? `channel_${activeChannel.id}`
        : null;

  const activeInviteRoom: {
    kind: RoomInviteKind;
    id: string;
    roomKey: string;
    name: string;
    url: string;
  } | null =
    activeConversation.kind === 'group' && activeGroup
      ? {
          kind: 'group',
          id: activeGroup.id,
          roomKey: `group_${activeGroup.id}`,
          name: activeGroup.name,
          url:
            shortInviteByRoomKey[`group_${activeGroup.id}`] ||
            getCachedShortInviteLink('group', activeGroup.id) ||
            buildRoomInviteLink('group', activeGroup.id),
        }
      : activeConversation.kind === 'channel' && activeChannel
        ? {
            kind: 'channel',
            id: activeChannel.id,
            roomKey: `channel_${activeChannel.id}`,
            name: activeChannel.name,
            url:
              shortInviteByRoomKey[`channel_${activeChannel.id}`] ||
              getCachedShortInviteLink('channel', activeChannel.id) ||
              buildRoomInviteLink('channel', activeChannel.id),
          }
        : null;

  const activeInviteKind = activeInviteRoom?.kind ?? null;
  const activeInviteId = activeInviteRoom?.id ?? null;
  const activeInviteKey = activeInviteRoom?.roomKey ?? null;

  useEffect(() => {
    if (
      !activeInviteKind ||
      !activeInviteId ||
      !activeInviteKey ||
      inviteBannerRoomKey !== activeInviteKey
    ) {
      return;
    }
    if (
      shortInviteByRoomKey[activeInviteKey] ||
      getCachedShortInviteLink(activeInviteKind, activeInviteId)
    ) {
      return;
    }
    let active = true;
    setShorteningInviteRoomKey(activeInviteKey);
    void shortenRoomInviteLink(activeInviteKind, activeInviteId)
      .then((res) => {
        if (!active) return;
        setShortInviteByRoomKey((prev) => ({
          ...prev,
          [activeInviteKey]: res.url,
        }));
      })
      .finally(() => {
        if (active) {
          setShorteningInviteRoomKey((curr) =>
            curr === activeInviteKey ? null : curr,
          );
        }
      });
    return () => {
      active = false;
    };
  }, [
    activeInviteKind,
    activeInviteId,
    activeInviteKey,
    inviteBannerRoomKey,
    shortInviteByRoomKey,
  ]);

  const handleTranslateMessage = async (
    msgId: string,
    text: string,
    targetLanguage: TranslationTarget,
  ) => {
    const reqKey = `${msgId}:${targetLanguage}`;
    if (translatingMsgKey === reqKey) return;
    setTranslatingMsgKey(reqKey);
    setTranslateErrorByMsgId((prev) => {
      const next = { ...prev };
      delete next[msgId];
      return next;
    });
    try {
      const res = await translateChatMessage({ text, targetLanguage });
      setTranslationsByMsgId((prev) => ({
        ...prev,
        [msgId]: {
          targetLanguage: res.targetLanguage,
          text: res.translatedText,
        },
      }));
      setOpenTranslateMsgId(null);
    } catch (err) {
      setTranslateErrorByMsgId((prev) => ({
        ...prev,
        [msgId]: extractReadableError(err, 'Unable to translate message right now.'),
      }));
    } finally {
      setTranslatingMsgKey((curr) => (curr === reqKey ? null : curr));
    }
  };

  const handleTranscribeVoice = async (msgId: string, audioData: string) => {
    if (transcribingMsgId === msgId) return;
    setTranscribingMsgId(msgId);
    setTranscriptErrorByMsgId((prev) => {
      const next = { ...prev };
      delete next[msgId];
      return next;
    });
    try {
      const res = await transcribeVoiceNote({ audioData });
      setTranscriptsByMsgId((prev) => ({
        ...prev,
        [msgId]: res.transcript,
      }));
    } catch (err) {
      setTranscriptErrorByMsgId((prev) => ({
        ...prev,
        [msgId]: extractReadableError(err, 'Unable to transcribe audio right now.'),
      }));
    } finally {
      setTranscribingMsgId((curr) => (curr === msgId ? null : curr));
    }
  };

  const handleSummarizeRoom = async () => {
    if (!activeSummaryRoomKey) return;
    const roomKey = activeSummaryRoomKey;
    setSummaryOpenRoomKey(roomKey);

    if (summarizingRoomKey === roomKey) return;

    const payloadMessages =
      activeConversation.kind === 'group' && activeGroup
        ? groupMessages.slice(-40).map((m) => ({
            senderName: m.senderName,
            text: m.audioData
              ? transcriptsByMsgId[m.id] || m.text
              : m.text ||
                (m.mediaType === 'video'
                  ? t.chatVideoLabel
                  : m.mediaType === 'image'
                    ? t.chatPhotoLabel
                    : ''),
            timestamp: m.timestamp,
          }))
        : activeConversation.kind === 'channel' && activeChannel
          ? channelPosts.slice(-40).map((p) => ({
              senderName: p.authorName,
              text: p.audioData
                ? transcriptsByMsgId[p.id] || p.text
                : p.text ||
                  (p.mediaType === 'video'
                    ? t.chatVideoLabel
                    : p.mediaType === 'image'
                      ? t.chatPhotoLabel
                      : ''),
              timestamp: p.timestamp,
            }))
          : [];

    if (payloadMessages.length === 0) {
      setSummaryErrorByRoomKey((prev) => ({
        ...prev,
        [roomKey]: t.summaryEmptyErr,
      }));
      return;
    }

    setSummarizingRoomKey(roomKey);
    setSummaryErrorByRoomKey((prev) => {
      const next = { ...prev };
      delete next[roomKey];
      return next;
    });

    try {
      const res = await summarizeChatRoom({
        roomName:
          activeConversation.kind === 'group'
            ? activeGroup?.name ?? 'Group'
            : activeChannel?.name ?? 'Channel',
        roomType:
          activeConversation.kind === 'channel' ? 'channel' : 'group',
        uiLanguage: language,
        messages: payloadMessages,
      });
      setSummaryByRoomKey((prev) => ({
        ...prev,
        [roomKey]: res,
      }));
    } catch (err) {
      setSummaryErrorByRoomKey((prev) => ({
        ...prev,
        [roomKey]: extractReadableError(err, 'Unable to summarize messages right now.'),
      }));
    } finally {
      setSummarizingRoomKey((curr) => (curr === roomKey ? null : curr));
    }
  };

  const renderMessageTranslationBlock = (
    msgId: string,
    rawText: string,
    align: 'left' | 'right' | 'full',
  ) => {
    const pickerOpen = openTranslateMsgId === msgId;
    const translation = translationsByMsgId[msgId];
    const translateErr = translateErrorByMsgId[msgId];
    const alignClass =
      align === 'right'
        ? 'items-end'
        : align === 'left'
          ? 'items-start'
          : 'items-stretch';

    if (!pickerOpen && !translation && !translateErr) return null;

    return (
      <div
        className={`mt-1.5 flex flex-col gap-1.5 ${
          align === 'full' ? 'w-full' : `max-w-[85%] ${alignClass}`
        }`}
      >
        {pickerOpen && (
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-1.5 shadow-xs">
            {TRANSLATION_TARGETS.map((langOpt) => {
              const busy = translatingMsgKey === `${msgId}:${langOpt.code}`;
              const selected =
                translation?.targetLanguage === langOpt.code;
              return (
                <button
                  key={langOpt.code}
                  type="button"
                  disabled={translatingMsgKey !== null}
                  onClick={() =>
                    void handleTranslateMessage(msgId, rawText, langOpt.code)
                  }
                  className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    selected
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-300'
                  }`}
                >
                  {busy && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>{langOpt.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setOpenTranslateMsgId(null)}
              aria-label={t.cancel}
              className="min-h-[28px] min-w-[28px] rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {translateErr && (
          <div className="rounded-xl px-3 py-1.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-300">
            {translateErr}
          </div>
        )}

        {translation && (
          <div className="rounded-xl px-3 py-2 bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/60 text-xs text-slate-800 dark:text-slate-100 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <span className="inline-flex items-center gap-1">
                <Languages className="w-3 h-3" />
                <span>
                  {t.translatedToPrefix} {translation.targetLanguage}
                </span>
              </span>
              <button
                type="button"
                onClick={() =>
                  setTranslationsByMsgId((prev) => {
                    const next = { ...prev };
                    delete next[msgId];
                    return next;
                  })
                }
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-semibold"
              >
                {t.hideTranslationBtn}
              </button>
            </div>
            <p className="leading-relaxed whitespace-pre-wrap break-words">
              {translation.text}
            </p>
          </div>
        )}
      </div>
    );
  };

  const renderVoiceTranscriptBlock = (
    msgId: string,
    align: 'left' | 'right' | 'full',
  ) => {
    const transcript = transcriptsByMsgId[msgId];
    const transcriptErr = transcriptErrorByMsgId[msgId];
    if (!transcript && !transcriptErr) return null;

    const alignClass =
      align === 'right'
        ? 'items-end'
        : align === 'left'
          ? 'items-start'
          : 'items-stretch';

    return (
      <div
        className={`mt-1.5 flex flex-col gap-1 ${
          align === 'full' ? 'w-full' : `max-w-[85%] ${alignClass}`
        }`}
      >
        {transcriptErr && (
          <div className="rounded-xl px-3 py-1.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-300">
            {transcriptErr}
          </div>
        )}
        {transcript && (
          <div className="rounded-xl px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 space-y-1 shadow-xs">
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <span className="inline-flex items-center gap-1">
                <Captions className="w-3 h-3" />
                <span>{t.transcriptLabel}</span>
              </span>
              <button
                type="button"
                onClick={() =>
                  setTranscriptsByMsgId((prev) => {
                    const next = { ...prev };
                    delete next[msgId];
                    return next;
                  })
                }
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-semibold"
              >
                {t.hideTranscriptBtn}
              </button>
            </div>
            <p className="leading-relaxed whitespace-pre-wrap break-words">
              {transcript}
            </p>
          </div>
        )}
      </div>
    );
  };

  const renderPendingOutgoingItem = (
    item: PendingOutgoingMessage,
    layout: 'bubble' | 'card',
  ) => {
    const isMedia =
      item.messageType === 'image' || item.messageType === 'video';
    const isFailed = item.stage === 'failed';
    const isUploading =
      item.stage === 'preparing' || item.stage === 'uploading';
    const pct = Math.max(0, Math.min(100, item.progressPct ?? 0));
    const sizeMbLabel =
      item.mediaSizeBytes && item.mediaSizeBytes > 0
        ? item.mediaSizeBytes >= 1024 * 1024
          ? `${(item.mediaSizeBytes / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.max(1, Math.round(item.mediaSizeBytes / 1024))} KB`
        : null;

    const mediaPreviewNode = isMedia ? (
      <div className="relative overflow-hidden rounded-xl bg-slate-900">
        {item.messageType === 'video' ? (
          item.localMediaUrl ? (
            <video
              src={item.localMediaUrl}
              poster={item.mediaPoster}
              controls={!isUploading}
              playsInline
              preload="metadata"
              className="w-full max-h-72 object-contain bg-black"
            />
          ) : item.mediaPoster ? (
            <img
              src={item.mediaPoster}
              alt={item.text || t.chatVideoLabel}
              className="w-full max-h-72 object-cover"
            />
          ) : (
            <div className="w-full h-44 flex items-center justify-center text-slate-300">
              <Film className="w-8 h-8" />
            </div>
          )
        ) : item.localMediaUrl ? (
          <img
            src={item.localMediaUrl}
            alt={item.text || t.chatPhotoLabel}
            className="w-full max-h-72 object-cover"
          />
        ) : null}

        {isUploading && (
          <div className="absolute inset-0 bg-slate-950/55 flex flex-col items-center justify-center gap-2 p-3 text-white">
            <div className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="text-xs font-semibold tabular-nums">
                {pct}%
              </span>
              {sizeMbLabel && (
                <span className="text-[11px] text-slate-200 tabular-nums">
                  ({sizeMbLabel})
                </span>
              )}
            </div>
            <div className="w-36 max-w-full h-1.5 rounded-full bg-white/25 overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-150"
                style={{ width: `${pct}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => removePendingOutgoing(item.id, true)}
              className="inline-flex items-center gap-1 rounded-full bg-black/55 hover:bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white"
            >
              <X className="w-3 h-3" />
              <span>{t.msgCancelSendBtn}</span>
            </button>
          </div>
        )}
      </div>
    ) : null;

    const statusFooter = (
      <div className="mt-1 px-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400 tabular-nums">
        {layout === 'card' && (
          <span>
            {item.authorName} · {item.timestamp}
          </span>
        )}
        {layout === 'bubble' && <span>{item.timestamp}</span>}
        {isFailed ? (
          <span className="inline-flex items-center gap-2 text-rose-600 dark:text-rose-400">
            <span className="inline-flex items-center gap-1 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{item.errorText || t.msgFailedLabel}</span>
            </span>
            <button
              type="button"
              onClick={() => void runOutgoingJob(item)}
              className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t.msgRetryBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => removePendingOutgoing(item.id, true)}
              className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:underline"
            >
              <X className="w-3 h-3" />
              <span>{t.msgCancelSendBtn}</span>
            </button>
          </span>
        ) : (
          <span
            title={t.msgSendingLabel}
            aria-label={t.msgSendingLabel}
            className="text-slate-400 inline-flex items-center gap-1"
          >
            <Clock className="w-3.5 h-3.5" />
          </span>
        )}
      </div>
    );

    if (layout === 'card') {
      return (
        <div
          key={item.id}
          className="rounded-2xl p-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2 opacity-95"
        >
          {item.messageType === 'voice' && item.audioData ? (
            <VoiceNotePlayer
              src={item.audioData}
              durationSec={item.audioDuration}
              label={t.voiceMessageLabel}
            />
          ) : (
            <>
              {mediaPreviewNode}
              {item.text.trim() && (
                <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-wrap break-words">
                  {item.text}
                </p>
              )}
            </>
          )}
          {statusFooter}
        </div>
      );
    }

    return (
      <div key={item.id} className="flex flex-col items-end">
        <div
          className={`max-w-[85%] rounded-2xl ${
            isMedia ? 'p-2 space-y-2' : 'px-4 py-2.5'
          } text-sm leading-relaxed whitespace-pre-wrap break-words ${
            isFailed
              ? 'bg-rose-600/90 text-white'
              : 'bg-emerald-600/90 text-white'
          }`}
        >
          {item.messageType === 'voice' && item.audioData ? (
            <VoiceNotePlayer
              src={item.audioData}
              durationSec={item.audioDuration}
              isMe
              label={t.voiceMessageLabel}
            />
          ) : isMedia ? (
            <>
              {mediaPreviewNode}
              {item.text.trim() && <p className="px-2 pb-1">{item.text}</p>}
            </>
          ) : (
            item.text
          )}
        </div>
        {statusFooter}
      </div>
    );
  };

  // Listen to Channel Broadcast Posts
  useEffect(() => {
    if (!activeChannelId || !canReadActiveChannel) {
      setChannelPosts([]);
      return;
    }

    const channelId = activeChannelId;
    const path = `channels/${channelId}/posts`;
    const postsQuery = activeChannelIsVip
      ? isAdmin && activeChannelCreatorId !== currentUserId
        ? query(
            collection(db, 'channels', channelId, 'posts'),
            where('channelId', '==', channelId),
            where('visibility', '==', 'vip'),
          )
        : query(
            collection(db, 'channels', channelId, 'posts'),
            where('channelId', '==', channelId),
            where('visibility', '==', 'vip'),
            where('visibleTo', 'array-contains', currentUserId),
          )
      : query(
          collection(db, 'channels', channelId, 'posts'),
          where('channelId', '==', channelId),
          where('visibility', '==', 'public'),
        );

    const unsub = onSnapshot(
      postsQuery,
      (snap) => {
        const list: ChannelPostItem[] = snap.docs.map((d) => {
          const data = d.data();
          const ts = data.createdAt;
          const date = ts instanceof Timestamp ? ts.toDate() : new Date();
          const rawMsgType = data.messageType;
          const messageType: ChannelPostItem['messageType'] =
            rawMsgType === 'voice' ||
            rawMsgType === 'image' ||
            rawMsgType === 'video'
              ? rawMsgType
              : 'text';
          return {
            id: d.id,
            channelId,
            authorId: String(data.authorId ?? ''),
            authorName: String(data.authorName ?? 'Creator'),
            text: String(data.text ?? ''),
            messageType,
            audioData:
              typeof data.audioData === 'string' ? data.audioData : undefined,
            audioDuration:
              typeof data.audioDuration === 'number'
                ? data.audioDuration
                : undefined,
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
            visibility: data.visibility === 'vip' ? 'vip' : 'public',
            timestamp: date.toLocaleTimeString('en-US', {
              hour: '2-digit',
              minute: '2-digit',
            }),
            ms: date.getTime(),
            pending: d.metadata.hasPendingWrites,
          };
        });
        list.sort((a, b) => a.ms - b.ms);
        setChannelPosts(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );

    return () => unsub();
  }, [
    activeChannelId,
    activeChannelIsVip,
    activeChannelCreatorId,
    canReadActiveChannel,
    currentUserId,
    isAdmin,
  ]);

  // Automatically mark visible DM thread as read
  const activePeerUnreadCount = activePeer
    ? (threadSummaryByPeer.get(activePeer.id)?.unreadCount ?? 0)
    : 0;
  const unreadIncomingDmIds = useMemo(() => {
    if (activeConversation.kind !== 'dm') return [];
    return dmMessages
      .filter((m) => m.sender === 'them' && !m.read)
      .map((m) => m.id);
  }, [activeConversation.kind, dmMessages]);

  useEffect(() => {
    if (
      !isThreadVisible ||
      activeConversation.kind !== 'dm' ||
      !activePeer ||
      (unreadIncomingDmIds.length === 0 && activePeerUnreadCount === 0)
    ) {
      return;
    }
    const sortedIds = [currentUserId, activePeer.id].sort();
    const threadId = `${sortedIds[0]}_${sortedIds[1]}`;
    void markDirectMessagesRead({
      threadId,
      currentUserId,
      unreadMessageIds: unreadIncomingDmIds,
      shouldClearThreadBadge: activePeerUnreadCount > 0,
    });
  }, [
    isThreadVisible,
    activeConversation.kind,
    activePeer,
    currentUserId,
    unreadIncomingDmIds,
    activePeerUnreadCount,
  ]);

  // Automatically mark visible Group thread as read & update read receipt
  const currentGroupReadSeq = activeGroup
    ? (readSeqByRoom.get(`group_${activeGroup.id}`) ?? 0)
    : 0;
  const latestGroupMsgMs =
    groupMessages.length > 0
      ? groupMessages[groupMessages.length - 1].ms
      : 0;
  const myGroupReadReceiptMs = groupReadReceipts.get(currentUserId) ?? 0;

  useEffect(() => {
    if (!isThreadVisible || activeConversation.kind !== 'group' || !activeGroup) {
      return;
    }
    if (activeGroup.messageSeq > currentGroupReadSeq) {
      void markRoomReadCursor({
        userId: currentUserId,
        roomKey: `group_${activeGroup.id}`,
        seq: activeGroup.messageSeq,
      });
    }
    if (
      latestGroupMsgMs > 0 &&
      (!groupReadReceipts.has(currentUserId) ||
        myGroupReadReceiptMs < latestGroupMsgMs)
    ) {
      void upsertGroupReadReceipt({
        groupId: activeGroup.id,
        userId: currentUserId,
        visibleTo: activeGroup.memberIds,
      });
    }
  }, [
    isThreadVisible,
    activeConversation.kind,
    activeGroup,
    currentUserId,
    currentGroupReadSeq,
    latestGroupMsgMs,
    myGroupReadReceiptMs,
    groupReadReceipts,
  ]);

  // Automatically mark visible Channel as read
  const currentChannelReadSeq = activeChannel
    ? (readSeqByRoom.get(`channel_${activeChannel.id}`) ?? 0)
    : 0;

  useEffect(() => {
    if (
      !isThreadVisible ||
      activeConversation.kind !== 'channel' ||
      !activeChannel ||
      !canReadActiveChannel
    ) {
      return;
    }
    if (activeChannel.messageSeq > currentChannelReadSeq) {
      void markRoomReadCursor({
        userId: currentUserId,
        roomKey: `channel_${activeChannel.id}`,
        seq: activeChannel.messageSeq,
      });
    }
  }, [
    isThreadVisible,
    activeConversation.kind,
    activeChannel,
    canReadActiveChannel,
    currentUserId,
    currentChannelReadSeq,
  ]);

  const maxOtherGroupReadMs = useMemo(() => {
    let maxMs = 0;
    for (const [uid, ms] of groupReadReceipts.entries()) {
      if (uid !== currentUserId && ms > maxMs) {
        maxMs = ms;
      }
    }
    return maxMs;
  }, [groupReadReceipts, currentUserId]);

  const activeRoomKey = getConversationRoomKey(activeConversation);

  const committedMessageIds = useMemo(() => {
    const ids = new Set<string>();
    if (activeConversation.kind === 'dm') {
      for (const m of dmMessages) ids.add(m.id);
    } else if (activeConversation.kind === 'group') {
      for (const m of groupMessages) ids.add(m.id);
    } else if (activeConversation.kind === 'channel') {
      for (const p of channelPosts) ids.add(p.id);
    }
    return ids;
  }, [activeConversation.kind, dmMessages, groupMessages, channelPosts]);

  const activePendingOutgoing = useMemo(
    () =>
      pendingOutgoing.filter(
        (item) =>
          item.roomKey === activeRoomKey && !committedMessageIds.has(item.id),
      ),
    [pendingOutgoing, activeRoomKey, committedMessageIds],
  );

  useEffect(() => {
    pendingOutgoingRef.current = pendingOutgoing;
  }, [pendingOutgoing]);

  // Clean up confirmed optimistic items once Firestore snapshot includes them
  useEffect(() => {
    setPendingOutgoing((prev) => {
      const next = prev.filter((item) => {
        if (item.roomKey !== activeRoomKey) return true;
        if (committedMessageIds.has(item.id)) {
          if (item.localMediaUrl) {
            URL.revokeObjectURL(item.localMediaUrl);
          }
          return false;
        }
        return true;
      });
      return next.length === prev.length ? prev : next;
    });
  }, [activeRoomKey, committedMessageIds]);

  useEffect(() => {
    return () => {
      for (const item of pendingOutgoingRef.current) {
        item.abortController?.abort();
        if (item.localMediaUrl) {
          URL.revokeObjectURL(item.localMediaUrl);
        }
      }
    };
  }, []);

  useEffect(() => {
    const el = messagesViewportRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [
    deepThinkMessages.length,
    dmMessages.length,
    groupMessages.length,
    channelPosts.length,
    activePendingOutgoing.length,
    activeConversation,
    mobileThreadOpen,
  ]);

  const runSupportBotReply = async (rawQuery: string): Promise<string> => {
    const trimmed = rawQuery.trim();
    const uiLang = language === 'ha' ? 'ha' : 'en';

    const lotMatch = trimmed.match(
      /^(?:\/lot|lot\s*size|lot)\s+([0-9]+(?:\.[0-9]+)?)\s+([0-9]+(?:\.[0-9]+)?)\s+([0-9]+(?:\.[0-9]+)?)(?:\s+([0-9]+(?:\.[0-9]+)?))?/i,
    );
    if (lotMatch) {
      const calc = calculateLotSizeTextForBot({
        balanceUsd: Number(lotMatch[1]),
        riskPct: Number(lotMatch[2]),
        slPips: Number(lotMatch[3]),
        pipValuePerStdLot: lotMatch[4] ? Number(lotMatch[4]) : 10,
        language: uiLang,
      });
      return calc.text;
    }

    const lower = trimmed.toLowerCase();
    const isDataQuery =
      lower === '/data' ||
      lower.includes('farashin data') ||
      lower.includes('data plan') ||
      lower.includes('data price');

    let extraContext = '';
    if (isDataQuery) {
      try {
        const live = await fetchLiveDataPlansSummaryForBot(uiLang);
        if (lower === '/data') {
          return live.text;
        }
        if (live.plans.length > 0) {
          extraContext = live.text;
        }
      } catch {
        // Fallback to general support bot
      }
    }

    const history = deepThinkMessages
      .filter((m) => !m.error)
      .slice(-8)
      .map((m) => ({
        role: m.sender === 'me' ? ('user' as const) : ('model' as const),
        text: m.text,
      }));

    const result = await queryDeepThink({
      mode: 'support_bot',
      prompt: trimmed,
      context: extraContext || undefined,
      history,
    });
    return result.answer;
  };

  const sendDeepThinkPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || thinking) return;

    const now = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });

    onAddDeepThinkMessage({
      id: `msg-${Date.now()}`,
      sender: 'me',
      text: trimmed,
      timestamp: now,
    });
    setThinking(true);

    try {
      const answer = await runSupportBotReply(trimmed);

      onAddDeepThinkMessage({
        id: `msg-ai-${Date.now()}`,
        sender: 'them',
        text: answer,
        timestamp: new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      });
    } catch (err) {
      onAddDeepThinkMessage({
        id: `msg-err-${Date.now()}`,
        sender: 'them',
        text: extractReadableError(
          err,
          'An error occurred while reaching the reasoning service.',
        ),
        timestamp: now,
        error: 'failed',
      });
    } finally {
      setThinking(false);
    }
  };

  const handleBotLiveDataPlansChip = async () => {
    if (thinking) return;
    const uiLang = language === 'ha' ? 'ha' : 'en';
    const userLabel =
      uiLang === 'ha'
        ? 'Nuna min farashin Data na yanzu'
        : 'Show live Data Plan prices';
    const now = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
    onAddDeepThinkMessage({
      id: `msg-${Date.now()}`,
      sender: 'me',
      text: userLabel,
      timestamp: now,
    });
    setThinking(true);
    try {
      const live = await fetchLiveDataPlansSummaryForBot(uiLang);
      onAddDeepThinkMessage({
        id: `msg-ai-${Date.now()}`,
        sender: 'them',
        text: live.text,
        timestamp: new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      });
    } catch (err) {
      onAddDeepThinkMessage({
        id: `msg-err-${Date.now()}`,
        sender: 'them',
        text: extractReadableError(
          err,
          uiLang === 'ha'
            ? 'Ba a iya samo farashin Data a yanzu ba.'
            : 'Unable to fetch live data plans right now.',
        ),
        timestamp: now,
        error: 'failed',
      });
    } finally {
      setThinking(false);
    }
  };

  const handleBotComputeLotSize = () => {
    const uiLang = language === 'ha' ? 'ha' : 'en';
    const bal = Number(lotBalance);
    const risk = Number(lotRiskPct);
    const sl = Number(lotSlPips);
    const res = calculateLotSizeTextForBot({
      balanceUsd: bal,
      riskPct: risk,
      slPips: sl,
      language: uiLang,
    });
    const now = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
    onAddDeepThinkMessage({
      id: `msg-${Date.now()}`,
      sender: 'me',
      text: `/lot ${lotBalance} ${lotRiskPct} ${lotSlPips}`,
      timestamp: now,
    });
    onAddDeepThinkMessage({
      id: `msg-ai-${Date.now() + 1}`,
      sender: 'them',
      text: res.text,
      timestamp: now,
    });
    if (res.ok) {
      setLotCalcOpen(false);
    }
  };

  // Bot #2: Automatic @bot / /bot replies inside open Group chats when enabled
  useEffect(() => {
    if (!activeGroup || !groupAutoReplyMap?.[activeGroup.id]) return;
    if (groupMessages.length === 0) return;

    const latest = groupMessages[groupMessages.length - 1];
    if (!latest || latest.pending) return;
    if (handledBotGroupMsgIdsRef.current.has(latest.id)) return;

    const trimmed = latest.text.trim();
    if (trimmed.startsWith('🤖 USY FX Bot')) {
      handledBotGroupMsgIdsRef.current.add(latest.id);
      return;
    }

    const triggerMatch = trimmed.match(/^(?:@bot|\/bot)\s+(.+)$/i);
    const isDirectLotCmd = /^\/lot\s+/i.test(trimmed);
    const isDirectDataCmd = /^\/data$/i.test(trimmed);
    if (!triggerMatch && !isDirectLotCmd && !isDirectDataCmd) return;

    // Only react to recent messages (within 2 minutes) so opening old history doesn't spam
    if (Date.now() - latest.ms > 120_000) {
      handledBotGroupMsgIdsRef.current.add(latest.id);
      return;
    }

    handledBotGroupMsgIdsRef.current.add(latest.id);
    const queryText = triggerMatch ? triggerMatch[1].trim() : trimmed;
    const uiLang = language === 'ha' ? 'ha' : 'en';

    void (async () => {
      try {
        let replyText = '';
        const lotMatch = queryText.match(
          /^(?:\/lot|lot)\s+([0-9]+(?:\.[0-9]+)?)\s+([0-9]+(?:\.[0-9]+)?)\s+([0-9]+(?:\.[0-9]+)?)/i,
        );
        if (lotMatch) {
          replyText = calculateLotSizeTextForBot({
            balanceUsd: Number(lotMatch[1]),
            riskPct: Number(lotMatch[2]),
            slPips: Number(lotMatch[3]),
            language: uiLang,
          }).text;
        } else if (queryText.toLowerCase() === '/data' || queryText.toLowerCase() === 'data') {
          const live = await fetchLiveDataPlansSummaryForBot(uiLang);
          replyText = live.text;
        } else {
          const res = await queryDeepThink({
            mode: 'support_bot',
            prompt: queryText,
          });
          replyText = res.answer;
        }

        const formatted = `🤖 USY FX Bot:\n${replyText}`.slice(0, 1980);
        await sendFirestoreGroupMessage({
          groupId: activeGroup.id,
          senderId: currentUserId,
          senderName: `${currentUserName} · 🤖 Bot`,
          text: formatted,
          knownGroupMeta: {
            memberIds: activeGroup.memberIds,
            messageSeq: activeGroup.messageSeq ?? 0,
          },
        });
      } catch {
        // Silently ignore transient bot reply failure in group listener
      }
    })();
  }, [
    activeGroup,
    groupMessages,
    groupAutoReplyMap,
    language,
    currentUserId,
    currentUserName,
  ]);

  const stopRecordingHardware = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recordStreamRef.current) {
      for (const track of recordStreamRef.current.getTracks()) {
        track.stop();
      }
      recordStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  };

  useEffect(() => {
    setAttachMenuOpen(false);
    setMediaError(null);
    setPendingAttachment((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    return () => {
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive'
      ) {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      }
      stopRecordingHardware();
    };
  }, [activeConversation]);

  const patchPendingOutgoing = (
    id: string,
    updater: (item: PendingOutgoingMessage) => PendingOutgoingMessage,
  ) => {
    setPendingOutgoing((prev) =>
      prev.map((item) => (item.id === id ? updater(item) : item)),
    );
  };

  const removePendingOutgoing = (id: string, abortIfRunning = false) => {
    setPendingOutgoing((prev) => {
      const target = prev.find((item) => item.id === id);
      if (abortIfRunning) {
        target?.abortController?.abort();
      }
      if (target?.localMediaUrl) {
        URL.revokeObjectURL(target.localMediaUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const runOutgoingJob = async (item: PendingOutgoingMessage) => {
    const { id, kind, targetId, authorName, text, retryJob } = item;
    if (!retryJob) return;

    const controller = new AbortController();
    patchPendingOutgoing(id, (curr) => ({
      ...curr,
      abortController: controller,
      errorText: undefined,
    }));

    try {
      let mediaPayload: ChatMediaPayload | undefined;
      if (retryJob.attachment) {
        let readyMedia: ProcessedPostMedia;
        if (retryJob.attachment.kind === 'image') {
          readyMedia = retryJob.attachment.processed;
        } else {
          const videoMeta = retryJob.attachment.meta;
          const willCompress =
            videoMeta.file.size > 5 * 1024 * 1024 &&
            videoMeta.durationSec <= 90 &&
            videoMeta.file.size <= 65 * 1024 * 1024 &&
            videoMeta.file.size / Math.max(1, videoMeta.durationSec) > 150_000;
          patchPendingOutgoing(id, (curr) => ({
            ...curr,
            stage: willCompress ? 'preparing' : 'uploading',
            progressPct: willCompress ? 0 : 2,
          }));
          readyMedia = await maybeCompressChatVideo({
            meta: videoMeta,
            maxBytes: MAX_CHANNEL_STORAGE_BYTES,
            signal: controller.signal,
            onProgress: (pct) =>
              patchPendingOutgoing(id, (curr) => ({
                ...curr,
                stage: 'preparing',
                progressPct: pct,
              })),
          });
        }

        if (controller.signal.aborted) {
          throw new Error('ABORTED');
        }

        patchPendingOutgoing(id, (curr) => ({
          ...curr,
          stage: 'uploading',
          progressPct: 3,
          mediaSizeBytes: readyMedia.blob.size,
        }));

        const uploaded = await uploadChatOrChannelMedia({
          authorId: currentUserId,
          media: readyMedia,
          scope: kind,
          visibility: retryJob.isPublicChannel ? 'public' : 'scoped',
          allowedUids: retryJob.scopeAllowedUids,
          channelId: kind === 'channel' ? targetId : undefined,
          signal: controller.signal,
          onProgress: (pct) =>
            patchPendingOutgoing(id, (curr) => ({
              ...curr,
              stage: 'uploading',
              progressPct: pct,
            })),
        });

        mediaPayload = {
          mediaId: uploaded.mediaId,
          mediaUrl: uploaded.mediaUrl,
          mediaType: readyMedia.mediaType,
          mediaMimeType: readyMedia.mimeType,
          mediaPoster: readyMedia.posterDataUrl,
          mediaDuration: readyMedia.durationSec,
          mediaWidth: readyMedia.width,
          mediaHeight: readyMedia.height,
          fallbackText:
            readyMedia.mediaType === 'video'
              ? `${t.chatVideoLabel}${readyMedia.durationSec > 0 ? ` (${formatMediaDuration(readyMedia.durationSec)})` : ''}`
              : t.chatPhotoLabel,
        };
      }

      if (controller.signal.aborted) {
        throw new Error('ABORTED');
      }

      patchPendingOutgoing(id, (curr) => ({
        ...curr,
        stage: 'sending',
        progressPct: 100,
      }));

      if (kind === 'dm') {
        await sendFirestoreDirectMessage({
          senderId: currentUserId,
          recipientId: targetId,
          text,
          voice: retryJob.voice,
          media: mediaPayload,
          messageId: id,
          knownThreadExists: retryJob.knownThreadExists,
        });
      } else if (kind === 'group') {
        await sendFirestoreGroupMessage({
          groupId: targetId,
          senderId: currentUserId,
          senderName: authorName,
          text,
          voice: retryJob.voice,
          media: mediaPayload,
          messageId: id,
          knownGroupMeta: retryJob.knownGroupMeta,
        });
      } else {
        await publishFirestoreChannelPost({
          channelId: targetId,
          authorId: currentUserId,
          authorName,
          text,
          voice: retryJob.voice,
          media: mediaPayload,
          postId: id,
          knownChannelMeta: retryJob.knownChannelMeta,
        });
      }

      removePendingOutgoing(id, false);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'ABORTED' || controller.signal.aborted) {
        removePendingOutgoing(id, false);
        return;
      }
      const readableError =
        code === 'STORAGE_LARGE_VIDEO_BLOCKED'
          ? t.storageLargeVideoBlockedErr
          : code === 'VIDEO_TOO_LARGE'
            ? t.chatVideoTooLargeErr
            : extractReadableError(err, t.msgFailedLabel);
      patchPendingOutgoing(id, (curr) => ({
        ...curr,
        stage: 'failed',
        errorText: readableError,
      }));
    }
  };

  const enqueueVoicePayload = (voice: VoiceNotePayload) => {
    const kind = activeConversation.kind;
    if (kind === 'deep_think') return;

    let targetId = '';
    let roomKey = '';
    let knownThreadExists = false;
    let knownGroupMeta: { memberIds: string[]; messageSeq: number } | undefined;
    let knownChannelMeta:
      | {
          isVip: boolean;
          creatorId?: string;
          vipMemberIds?: string[];
          messageSeq: number;
        }
      | undefined;

    if (kind === 'dm' && activePeer) {
      targetId = activePeer.id;
      roomKey = `dm_${activePeer.id}`;
      knownThreadExists = threadSummaryByPeer.has(activePeer.id);
    } else if (kind === 'group' && activeGroup) {
      targetId = activeGroup.id;
      roomKey = `group_${activeGroup.id}`;
      knownGroupMeta = {
        memberIds: activeGroup.memberIds,
        messageSeq: activeGroup.messageSeq,
      };
    } else if (
      kind === 'channel' &&
      activeChannel &&
      (activeChannel.creatorId === currentUserId || isAdmin)
    ) {
      targetId = activeChannel.id;
      roomKey = `channel_${activeChannel.id}`;
      knownChannelMeta = {
        isVip: Boolean(activeChannel.isVip),
        creatorId: activeChannel.creatorId,
        vipMemberIds: activeChannel.vipMemberIds,
        messageSeq: activeChannel.messageSeq,
      };
    } else {
      return;
    }

    const nowDate = new Date();
    const id = createChatDocId();
    const optimistic: PendingOutgoingMessage = {
      id,
      roomKey,
      kind,
      targetId,
      authorName: currentUserName,
      text: voice.fallbackText,
      messageType: 'voice',
      audioData: voice.audioData,
      audioDuration: Math.max(0, Math.min(120, Math.round(voice.duration))),
      timestamp: nowDate.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      ms: nowDate.getTime(),
      stage: 'sending',
      progressPct: null,
      retryJob: {
        voice,
        knownThreadExists,
        knownGroupMeta,
        knownChannelMeta,
      },
    };
    setPendingOutgoing((prev) => [...prev, optimistic]);
    void runOutgoingJob(optimistic);
  };

  const finishAndSendVoiceRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state === 'inactive') return;
    const durationSec = Math.max(
      1,
      Math.round((Date.now() - recordStartMsRef.current) / 1000),
    );
    const mimeType = rec.mimeType || 'audio/webm';

    rec.onstop = () => {
      const chunks = [...recordChunksRef.current];
      recordChunksRef.current = [];
      stopRecordingHardware();
      setRecording(false);
      setRecordSec(0);

      const blob = new Blob(chunks, { type: mimeType });
      if (blob.size === 0) return;

      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (!result.startsWith('data:audio/')) {
          setVoiceError(t.micPermissionErr);
          return;
        }
        if (result.length > 345000) {
          setVoiceError(t.voiceTooLargeErr);
          return;
        }
        const mm = Math.floor(durationSec / 60);
        const ss = String(durationSec % 60).padStart(2, '0');
        enqueueVoicePayload({
          audioData: result,
          duration: durationSec,
          fallbackText: `${t.voiceMessageLabel} (${mm}:${ss})`,
        });
      };
      reader.readAsDataURL(blob);
    };

    rec.stop();
  };

  const cancelVoiceRecording = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      rec.stop();
    }
    recordChunksRef.current = [];
    stopRecordingHardware();
    setRecording(false);
    setRecordSec(0);
  };

  const startVoiceRecording = async () => {
    if (recording) return;
    setVoiceError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
      ];
      const supportedType = preferredTypes.find(
        (type) =>
          typeof MediaRecorder !== 'undefined' &&
          MediaRecorder.isTypeSupported(type),
      );
      const recorder = supportedType
        ? new MediaRecorder(stream, {
            mimeType: supportedType,
            audioBitsPerSecond: 16000,
          })
        : new MediaRecorder(stream, { audioBitsPerSecond: 16000 });

      recordChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          recordChunksRef.current.push(e.data);
        }
      };

      mediaRecorderRef.current = recorder;
      recordStartMsRef.current = Date.now();
      setRecordSec(0);
      setRecording(true);
      recorder.start(250);

      recordTimerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - recordStartMsRef.current) / 1000);
        setRecordSec(secs);
        if (secs >= 58) {
          finishAndSendVoiceRecording();
        }
      }, 400);
    } catch {
      stopRecordingHardware();
      setRecording(false);
      setVoiceError(t.micPermissionErr);
    }
  };

  const clearPendingAttachment = () => {
    setPendingAttachment((prev) => {
      if (prev?.previewUrl) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return null;
    });
    setMediaError(null);
  };

  const handlePickChatPhoto = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachMenuOpen(false);
    if (!file || processingMedia) return;
    setMediaError(null);
    setProcessingMedia(true);
    try {
      const processed = await processImageForPost(file);
      const previewUrl = URL.createObjectURL(processed.blob);
      setPendingAttachment((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return {
          kind: 'image',
          processed,
          previewUrl,
          sizeBytes: processed.blob.size,
        };
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'VIDEO_TOO_LARGE') {
        setMediaError(t.chatVideoTooLargeErr);
      } else {
        setMediaError(t.invalidMediaErr);
      }
    } finally {
      setProcessingMedia(false);
    }
  };

  const handlePickChatVideo = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachMenuOpen(false);
    if (!file || processingMedia) return;
    const isChannelMode = activeConversation.kind === 'channel';
    const maxDurationSec = isChannelMode
      ? MAX_CHANNEL_VIDEO_SECONDS
      : MAX_CHAT_VIDEO_SECONDS;
    const maxBytes = MAX_CHANNEL_STORAGE_BYTES;

    setMediaError(null);
    setProcessingMedia(true);
    try {
      const meta = await prepareChatVideoMetadata(
        file,
        maxDurationSec,
        maxBytes,
      );
      const previewUrl = URL.createObjectURL(file);
      setPendingAttachment((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return {
          kind: 'video',
          meta,
          previewUrl,
          sizeBytes: file.size,
        };
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'VIDEO_TOO_LONG') {
        setMediaError(
          isChannelMode ? t.channelVideoTooLongErr : t.chatVideoTooLongErr,
        );
      } else if (code === 'VIDEO_TOO_LARGE') {
        setMediaError(t.chatVideoTooLargeErr);
      } else {
        setMediaError(t.invalidMediaErr);
      }
    } finally {
      setProcessingMedia(false);
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (
      (!trimmed && !pendingAttachment) ||
      (activeConversation.kind === 'deep_think' && thinking) ||
      processingMedia
    ) {
      return;
    }

    if (activeConversation.kind === 'deep_think') {
      if (!trimmed) return;
      setInput('');
      void sendDeepThinkPrompt(trimmed);
      return;
    }

    const canPostChannel =
      activeConversation.kind === 'channel' &&
      activeChannel &&
      (activeChannel.creatorId === currentUserId || isAdmin);

    let kind: 'dm' | 'group' | 'channel';
    let targetId = '';
    let roomKey = '';
    let isPublicChannel = false;
    let scopeAllowedUids: string[] | undefined;
    let knownThreadExists = false;
    let knownGroupMeta: { memberIds: string[]; messageSeq: number } | undefined;
    let knownChannelMeta:
      | {
          isVip: boolean;
          creatorId?: string;
          vipMemberIds?: string[];
          messageSeq: number;
        }
      | undefined;

    if (activeConversation.kind === 'dm' && activePeer) {
      kind = 'dm';
      targetId = activePeer.id;
      roomKey = `dm_${activePeer.id}`;
      scopeAllowedUids = [currentUserId, activePeer.id];
      knownThreadExists = threadSummaryByPeer.has(activePeer.id);
    } else if (activeConversation.kind === 'group' && activeGroup) {
      kind = 'group';
      targetId = activeGroup.id;
      roomKey = `group_${activeGroup.id}`;
      scopeAllowedUids = Array.from(
        new Set([currentUserId, ...activeGroup.memberIds]),
      );
      knownGroupMeta = {
        memberIds: activeGroup.memberIds,
        messageSeq: activeGroup.messageSeq,
      };
    } else if (canPostChannel && activeChannel) {
      kind = 'channel';
      targetId = activeChannel.id;
      roomKey = `channel_${activeChannel.id}`;
      isPublicChannel = !activeChannel.isVip;
      scopeAllowedUids = activeChannel.isVip
        ? Array.from(
            new Set([
              currentUserId,
              activeChannel.creatorId,
              ...(activeChannel.vipMemberIds ?? []),
            ]),
          )
        : undefined;
      knownChannelMeta = {
        isVip: Boolean(activeChannel.isVip),
        creatorId: activeChannel.creatorId,
        vipMemberIds: activeChannel.vipMemberIds,
        messageSeq: activeChannel.messageSeq,
      };
    } else {
      return;
    }

    // Transfer attachment ownership to the optimistic queue without revoking previewUrl
    const attachmentToSend = pendingAttachment;
    setInput('');
    setPendingAttachment(null);
    setMediaError(null);

    const nowDate = new Date();
    const id = createChatDocId();
    const optimistic: PendingOutgoingMessage = {
      id,
      roomKey,
      kind,
      targetId,
      authorName: currentUserName,
      text: trimmed,
      messageType: attachmentToSend ? attachmentToSend.kind : 'text',
      localMediaUrl: attachmentToSend?.previewUrl,
      mediaPoster:
        attachmentToSend?.kind === 'video'
          ? attachmentToSend.meta.posterDataUrl
          : attachmentToSend?.kind === 'image'
            ? attachmentToSend.processed.posterDataUrl
            : undefined,
      mediaDuration:
        attachmentToSend?.kind === 'video'
          ? attachmentToSend.meta.durationSec
          : undefined,
      mediaWidth:
        attachmentToSend?.kind === 'video'
          ? attachmentToSend.meta.width
          : attachmentToSend?.kind === 'image'
            ? attachmentToSend.processed.width
            : undefined,
      mediaHeight:
        attachmentToSend?.kind === 'video'
          ? attachmentToSend.meta.height
          : attachmentToSend?.kind === 'image'
            ? attachmentToSend.processed.height
            : undefined,
      mediaSizeBytes: attachmentToSend?.sizeBytes,
      timestamp: nowDate.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      ms: nowDate.getTime(),
      stage: attachmentToSend
        ? attachmentToSend.kind === 'video' &&
          attachmentToSend.meta.file.size > 5 * 1024 * 1024
          ? 'preparing'
          : 'uploading'
        : 'sending',
      progressPct: attachmentToSend ? 2 : null,
      retryJob: {
        attachment: attachmentToSend ?? undefined,
        scopeAllowedUids,
        isPublicChannel,
        knownThreadExists,
        knownGroupMeta,
        knownChannelMeta,
      },
    };

    setPendingOutgoing((prev) => [...prev, optimistic]);
    void runOutgoingJob(optimistic);
  };

  const q = searchQuery.trim().toLowerCase();
  const visiblePeers = q
    ? sortedPeers.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.handle.toLowerCase().includes(q),
      )
    : sortedPeers;
  const visibleGroups = q
    ? groups.filter(
        (g) =>
          g.name.toLowerCase().includes(q) ||
          g.description.toLowerCase().includes(q),
      )
    : groups;
  const visibleChannels = q
    ? channels.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q),
      )
    : channels;

  const showDeepThinkRow =
    filter === 'all' &&
    (!q || t.deepThinkTitle.toLowerCase().includes(q));
  const showPrivateRows = filter === 'all' || filter === 'private';
  const showGroupRows = filter === 'all' || filter === 'groups';
  const showChannelRows = filter === 'all' || filter === 'channels';

  const loadChannelDriveVideos = async (searchText = channelDriveSearch) => {
    setChannelDriveLoadingList(true);
    setChannelDriveError(null);
    try {
      const files = await listGoogleDriveVideos({ search: searchText });
      setChannelDriveVideos(files);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'DRIVE_TOKEN_EXPIRED' || code === 'DRIVE_NOT_CONNECTED') {
        setChannelDriveConnected(false);
        setChannelDriveEmail(null);
      } else {
        setChannelDriveError(
          code || 'Unable to load videos from Google Drive.',
        );
      }
    } finally {
      setChannelDriveLoadingList(false);
    }
  };

  const handleConnectChannelDrive = async () => {
    if (!isAdmin) return;
    setChannelDriveError(null);
    setChannelDriveConnecting(true);
    try {
      const res = await connectGoogleDriveWithPopup();
      setChannelDriveConnected(true);
      setChannelDriveEmail(res.email);
      await loadChannelDriveVideos('');
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'DRIVE_ACCOUNT_MISMATCH') {
        setChannelDriveError(
          'Please sign in with the same Admin Google account used for USY FX.',
        );
      } else if (code === 'DRIVE_NO_ACCESS_TOKEN') {
        setChannelDriveError(
          'Google did not grant Drive access permission. Please try again.',
        );
      } else if (!code.includes('popup-closed-by-user')) {
        setChannelDriveError(code || 'Unable to connect Google Drive right now.');
      }
    } finally {
      setChannelDriveConnecting(false);
    }
  };

  const handleDisconnectChannelDrive = () => {
    clearDriveAccessToken();
    setChannelDriveConnected(false);
    setChannelDriveEmail(null);
    setChannelDriveVideos([]);
  };

  const handleInsertDriveLinkInComposer = (
    videoName: string,
    videoUrl: string,
  ) => {
    const cleanName = videoName.replace(/\.[^/.]+$/, '').trim();
    const snippet = cleanName ? `${cleanName}\n${videoUrl}` : videoUrl;
    setInput((prev) => (prev.trim() ? `${prev.trim()}\n${snippet}` : snippet));
    setChannelDriveDrawerOpen(false);
    onShowToast?.(t.coursesDriveDetected);
  };

  const handlePublishDriveBroadcast = (videoName: string, videoUrl: string) => {
    if (!activeChannel || (!isChannelOwner && !isAdmin)) return;
    const cleanName = videoName.replace(/\.[^/.]+$/, '').trim();
    const textToPost = (cleanName ? `${cleanName}\n${videoUrl}` : videoUrl).slice(
      0,
      2000,
    );
    const nowDate = new Date();
    const id = createChatDocId();
    const optimistic: PendingOutgoingMessage = {
      id,
      roomKey: `channel_${activeChannel.id}`,
      kind: 'channel',
      targetId: activeChannel.id,
      authorName: currentUserName,
      text: textToPost,
      messageType: 'text',
      timestamp: nowDate.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      ms: nowDate.getTime(),
      stage: 'sending',
      progressPct: 100,
      retryJob: {
        isPublicChannel: !activeChannel.isVip,
        scopeAllowedUids: activeChannel.isVip
          ? Array.from(
              new Set([
                currentUserId,
                activeChannel.creatorId,
                ...(activeChannel.vipMemberIds ?? []),
              ]),
            )
          : undefined,
        knownChannelMeta: {
          isVip: Boolean(activeChannel.isVip),
          creatorId: activeChannel.creatorId,
          vipMemberIds: activeChannel.vipMemberIds,
          messageSeq: activeChannel.messageSeq,
        },
      },
    };
    setPendingOutgoing((prev) => [...prev, optimistic]);
    setChannelDriveDrawerOpen(false);
    void runOutgoingJob(optimistic);
  };

  const handleConfirmChannelDriveUpload = async () => {
    if (!channelPendingDriveFile || !activeChannel || !isAdmin) return;
    const file = channelPendingDriveFile;
    setChannelPendingDriveFile(null);
    setChannelDriveError(null);

    const controller = new AbortController();
    channelDriveAbortRef.current?.abort();
    channelDriveAbortRef.current = controller;
    setChannelDriveUploading(true);
    setChannelDriveUploadPct(1);

    try {
      const folderName = `${activeChannel.isVip ? 'VIP Channel' : 'Channel'} - ${activeChannel.name}`
        .trim()
        .slice(0, 80);
      const uploaded = await uploadVideoToGoogleDriveResumable({
        file,
        shareWithLink: true,
        folderName,
        signal: controller.signal,
        onProgress: setChannelDriveUploadPct,
      });
      handleInsertDriveLinkInComposer(file.name, uploaded.videoUrl);
      await loadChannelDriveVideos(channelDriveSearch);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'ABORTED') return;
      if (code === 'DRIVE_TOKEN_EXPIRED' || code === 'DRIVE_NOT_CONNECTED') {
        setChannelDriveConnected(false);
        setChannelDriveEmail(null);
        setChannelDriveError(
          'Google Drive session expired. Please reconnect Google Drive and try again.',
        );
      } else {
        setChannelDriveError(
          code || 'Unable to upload video to Google Drive.',
        );
      }
    } finally {
      setChannelDriveUploading(false);
      setChannelDriveUploadPct(0);
      channelDriveAbortRef.current = null;
    }
  };

  const isChannelOwner =
    activeChannel !== null && activeChannel.creatorId === currentUserId;
  const canPostInChannel =
    activeChannel !== null && (isChannelOwner || isAdmin);
  const isChannelFollowed =
    activeChannel !== null && followedChannelIds.has(activeChannel.id);

  const unreadGroupsFilterCount = useMemo(
    () =>
      groups.filter((grp) => {
        if (grp.lastSenderId === currentUserId) return false;
        const readSeq = readSeqByRoom.get(`group_${grp.id}`) ?? 0;
        return grp.messageSeq > readSeq;
      }).length,
    [groups, currentUserId, readSeqByRoom],
  );

  const unreadChannelsFilterCount = useMemo(
    () =>
      channels.filter((ch) => {
        if (ch.creatorId === currentUserId || !followedChannelIds.has(ch.id)) {
          return false;
        }
        const readSeq = readSeqByRoom.get(`channel_${ch.id}`) ?? 0;
        return ch.messageSeq > readSeq;
      }).length,
    [channels, currentUserId, followedChannelIds, readSeqByRoom],
  );

  const unreadPrivateFilterCount = useMemo(
    () =>
      dmThreads.filter((th) => th.unreadCount > 0).length,
    [dmThreads],
  );

  return (
    <section
      aria-label={t.navChat}
      className={`relative bg-white dark:bg-slate-900 lg:border lg:border-slate-200/80 dark:lg:border-slate-800/90 lg:rounded-3xl overflow-hidden grid grid-cols-1 md:grid-cols-[340px_1fr] lg:grid-cols-[364px_1fr] lg:shadow-[0_1px_3px_rgba(15,23,42,0.04)] ${
        mobileThreadOpen
          ? 'h-[100dvh] lg:h-[calc(100dvh-2rem)]'
          : 'flex-1 min-h-0 h-full lg:flex-none lg:h-[calc(100dvh-2rem)]'
      } lg:min-h-[600px]`}
    >
      {/* Left Pane: Modern Chats List */}
      <aside
        className={`relative flex flex-col min-h-0 border-b md:border-b-0 md:border-r border-slate-200/70 dark:border-slate-800/80 ${
          mobileThreadOpen ? 'hidden md:flex' : 'flex'
        }`}
      >
        {/* Search + Filter Bar + Symmetrical Quick Create Strip */}
        <div className="px-3.5 pt-3 pb-2.5 space-y-2.5 border-b border-slate-100 dark:border-slate-800/80 bg-white/95 dark:bg-slate-900/95 shrink-0">
          {/* Search / Ask USY FX AI Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchUnifiedPlaceholder}
              aria-label={t.searchUnifiedPlaceholder}
              className="w-full min-h-[42px] pl-10 pr-4 rounded-2xl bg-slate-100/90 dark:bg-slate-800/85 border border-transparent focus:border-emerald-500/40 focus:bg-white dark:focus:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 transition-all"
            />
          </div>

          {/* Interactive Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {(
              [
                { id: 'all', label: t.filterAll, count: 0 },
                { id: 'private', label: t.filterPrivate, count: unreadPrivateFilterCount },
                { id: 'groups', label: t.filterGroups, count: unreadGroupsFilterCount },
                { id: 'channels', label: t.filterChannels, count: unreadChannelsFilterCount },
              ] as const
            ).map((tabItem) => {
              const active = filter === tabItem.id;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setFilter(tabItem.id)}
                  className={`min-h-[34px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-emerald-600 text-white shadow-xs shadow-emerald-600/20'
                      : 'bg-slate-100/85 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700/80'
                  }`}
                >
                  <span>{tabItem.label}</span>
                  {tabItem.count > 0 && (
                    <span className="tabular-nums opacity-90">
                      {tabItem.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Non-clipping 3-Column Quick Action Strip */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100/75 dark:bg-slate-800/50 border border-slate-200/50 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onOpenRoomModal('private')}
              title={t.newPrivateChat}
              aria-label={t.newPrivateChat}
              className="min-h-[34px] px-2 rounded-xl bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-emerald-50/80 dark:hover:bg-emerald-950/60 text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors min-w-0 shadow-[0_1px_1px_rgba(15,23,42,0.03)]"
            >
              <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{t.newPrivateAction}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenRoomModal('group')}
              title={t.createGroup}
              aria-label={t.createGroup}
              className="min-h-[34px] px-2 rounded-xl bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-emerald-50/80 dark:hover:bg-emerald-950/60 text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors min-w-0 shadow-[0_1px_1px_rgba(15,23,42,0.03)]"
            >
              <Users className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{t.newGroupAction}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenRoomModal('channel')}
              title={t.createChannel}
              aria-label={t.createChannel}
              className="min-h-[34px] px-2 rounded-xl bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-emerald-50/80 dark:hover:bg-emerald-950/60 text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors min-w-0 shadow-[0_1px_1px_rgba(15,23,42,0.03)]"
            >
              <Megaphone className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{t.newChannelAction}</span>
            </button>
          </div>
          {onOpenArena && (
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-0.5">
              {(
                [
                  { id: 'quiz', label: language === 'ha' ? 'Quiz & Rank' : 'Quiz & Rank', icon: Trophy },
                  { id: 'market', label: language === 'ha' ? 'Kasuwa' : 'Market', icon: TrendingUp },
                  { id: 'spaces', label: language === 'ha' ? 'Audio Live' : 'Audio Live', icon: Headphones },
                  { id: 'referral', label: language === 'ha' ? 'Gayyata' : 'Rewards', icon: Gift },
                  { id: 'journal', label: language === 'ha' ? 'Journal' : 'Journal', icon: NotebookPen },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenArena(item.id)}
                    className="min-h-[32px] px-2.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <Icon className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
          {isAdmin && onOpenAdminDriveStudio && (
            <button
              type="button"
              onClick={onOpenAdminDriveStudio}
              className="w-full min-h-[38px] px-3 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 hover:border-sky-400 text-sky-800 dark:text-sky-300 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <HardDrive className="w-4 h-4 shrink-0" />
              <span className="truncate">{t.adminDriveStudioTitle}</span>
            </button>
          )}
        </div>

        {/* Scrollable Unified List */}
        <div className="flex-1 overflow-y-auto px-2 py-1.5 space-y-0.5 pb-24 md:pb-4">
          {searchQuery.trim() && (
            <button
              type="button"
              onClick={() => {
                const text = searchQuery.trim();
                setSearchQuery('');
                onSelectConversation({ kind: 'deep_think' }, true);
                void sendDeepThinkPrompt(text);
              }}
              className="w-full text-left px-3 py-3 rounded-2xl flex items-center gap-3 bg-emerald-50/80 dark:bg-emerald-950/35 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/55 transition-colors mb-1"
            >
              <Avatar name={t.deepThinkTitle} size="sm" isAi />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {t.askDeepThinkAction}
                </p>
                <p className="text-sm text-slate-800 dark:text-slate-100 truncate">
                  {searchQuery.trim()}
                </p>
              </div>
            </button>
          )}

          {/* Private 1-on-1 Chats */}
          {showPrivateRows &&
            visiblePeers.map((peer) => {
              const isActive =
                activeConversation.kind === 'dm' &&
                activeConversation.userId === peer.id;
              const summary = threadSummaryByPeer.get(peer.id);
              const unreadCount = summary?.unreadCount ?? 0;
              return (
                <div
                  key={`dm-${peer.id}`}
                  className={`px-2.5 rounded-2xl flex items-center gap-1.5 transition-all min-h-[70px] ${
                    isActive
                      ? 'bg-emerald-500/10 dark:bg-emerald-500/15 ring-1 ring-emerald-500/20'
                      : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      onSelectConversation({ kind: 'dm', userId: peer.id }, true)
                    }
                    className="flex-1 min-w-0 py-3 flex items-center gap-3 text-left"
                  >
                    <Avatar
                      name={peer.name}
                      src={peer.avatarUrl}
                      size="md"
                      online={peer.isOnline}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-semibold text-[15px] text-slate-900 dark:text-slate-100 truncate">
                          {peer.name}
                        </span>
                        {summary?.updatedAt && (
                          <span
                            className={`text-xs tabular-nums shrink-0 ${
                              unreadCount > 0
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : 'text-slate-400'
                            }`}
                          >
                            {summary.updatedAt}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p
                          className={`text-[13px] truncate inline-flex items-center gap-1 min-w-0 ${
                            unreadCount > 0
                              ? 'text-slate-800 dark:text-slate-200 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">
                            {summary?.lastMessage ||
                              `${peer.handle} · ${t.privateChatLabel}`}
                          </span>
                        </p>
                        {unreadCount > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold tabular-nums inline-flex items-center justify-center shrink-0">
                            {unreadCount > 99 ? '99+' : unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onStartCall(peer, 'audio')}
                      aria-label={`${t.audioCallBtn} ${peer.name}`}
                      title={t.audioCallBtn}
                      className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 dark:text-slate-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-400 flex items-center justify-center transition-colors"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(peer, 'video')}
                      aria-label={`${t.videoCallBtn} ${peer.name}`}
                      title={t.videoCallBtn}
                      className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 dark:text-slate-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-400 flex items-center justify-center transition-colors"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}

          {showPrivateRows && !q && visiblePeers.length === 0 && (
            <div className="px-4 py-5 text-center space-y-2.5 bg-slate-50/70 dark:bg-slate-900/50">
              <div className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
                <Lock className="w-4 h-4" />
              </div>
              <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.noFriendsYetTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
                {t.noFriendsYetDesc}
              </p>
              <button
                type="button"
                onClick={onOpenFriendsTab}
                className="min-h-[38px] px-4 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 inline-flex items-center gap-1.5 transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{t.findFriendsBtn}</span>
              </button>
            </div>
          )}

          {showDeepThinkRow && (
            <button
              type="button"
              onClick={() => onSelectConversation({ kind: 'deep_think' }, true)}
              className={`w-full text-left px-3 py-3 rounded-2xl flex items-center gap-3 transition-all min-h-[70px] ${
                activeConversation.kind === 'deep_think'
                  ? 'bg-emerald-500/10 dark:bg-emerald-500/15 ring-1 ring-emerald-500/20'
                  : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
              }`}
            >
              <Avatar name={t.deepThinkTitle} size="md" isAi />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-semibold text-[15px] text-slate-900 dark:text-slate-100 truncate">
                    {t.deepThinkTitle}
                  </span>
                  <span className="text-xs text-slate-400 tabular-nums shrink-0">
                    {deepThinkMessages[deepThinkMessages.length - 1]?.timestamp}
                  </span>
                </div>
                <p className="text-[13px] text-emerald-700 dark:text-emerald-400 truncate mt-0.5">
                  {deepThinkMessages[deepThinkMessages.length - 1]?.text ||
                    t.deepThinkTagline}
                </p>
              </div>
            </button>
          )}

          {/* Group Chats */}
          {showGroupRows &&
            visibleGroups.map((grp) => {
              const isActive =
                activeConversation.kind === 'group' &&
                activeConversation.groupId === grp.id;
              const readSeq = readSeqByRoom.get(`group_${grp.id}`) ?? 0;
              const unreadCount =
                grp.lastSenderId !== currentUserId && grp.messageSeq > readSeq
                  ? grp.messageSeq - readSeq
                  : 0;
              return (
                <button
                  key={`grp-${grp.id}`}
                  type="button"
                  onClick={() =>
                    onSelectConversation({ kind: 'group', groupId: grp.id }, true)
                  }
                  className={`w-full text-left px-3 py-3 rounded-2xl flex items-center gap-3 transition-all min-h-[70px] ${
                    isActive
                      ? 'bg-emerald-500/10 dark:bg-emerald-500/15 ring-1 ring-emerald-500/20'
                      : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="w-11 h-11 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-semibold text-[15px] text-slate-900 dark:text-slate-100 truncate">
                        {grp.name}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {activeGroupMeets?.[grp.id] && (
                          <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold inline-flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                            <span>LIVE · {activeGroupMeets[grp.id].count}</span>
                          </span>
                        )}
                        <span
                          className={`text-xs tabular-nums ${
                            unreadCount > 0
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-slate-400'
                          }`}
                        >
                          {grp.updatedAt}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p
                        className={`text-[13px] truncate min-w-0 ${
                          unreadCount > 0
                            ? 'text-slate-800 dark:text-slate-200 font-medium'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {grp.lastMessage ||
                          `${grp.memberIds.length} ${t.membersWord}`}
                      </p>
                      {unreadCount > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold tabular-nums inline-flex items-center justify-center shrink-0">
                          {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}

          {/* Channels */}
          {showChannelRows &&
            visibleChannels.map((ch) => {
              const isActive =
                activeConversation.kind === 'channel' &&
                activeConversation.channelId === ch.id;
              const readSeq = readSeqByRoom.get(`channel_${ch.id}`) ?? 0;
              const unreadCount =
                ch.creatorId !== currentUserId &&
                followedChannelIds.has(ch.id) &&
                ch.messageSeq > readSeq
                  ? ch.messageSeq - readSeq
                  : 0;
              return (
                <button
                  key={`ch-${ch.id}`}
                  type="button"
                  onClick={() =>
                    onSelectConversation(
                      { kind: 'channel', channelId: ch.id },
                      true,
                    )
                  }
                  className={`w-full text-left px-3 py-3 rounded-2xl flex items-center gap-3 transition-all min-h-[70px] ${
                    isActive
                      ? 'bg-emerald-500/10 dark:bg-emerald-500/15 ring-1 ring-emerald-500/20'
                      : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                      ch.isVip
                        ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400'
                        : 'bg-teal-100 dark:bg-teal-950/70 text-teal-700 dark:text-teal-400'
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
                        <span className="font-display font-semibold text-[15px] text-slate-900 dark:text-slate-100 truncate">
                          {ch.name}
                        </span>
                        {ch.isVip && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[10px] font-bold uppercase shrink-0">
                            {ch.vipBillingCycle === 'once'
                              ? `${t.vipBadge} · ${t.vipOnceShort}`
                              : ch.vipBillingCycle === 'weekly'
                                ? `${t.vipBadge} · ${t.vipWeeklyBadge}`
                                : t.vipBadge}
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-xs tabular-nums shrink-0 ${
                          unreadCount > 0
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : 'text-slate-400'
                        }`}
                      >
                        {ch.updatedAt}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p
                        className={`text-[13px] truncate min-w-0 ${
                          unreadCount > 0
                            ? 'text-slate-800 dark:text-slate-200 font-medium'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {ch.lastMessage ||
                          `${ch.followersCount} ${t.followersWord}`}
                      </p>
                      {unreadCount > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold tabular-nums inline-flex items-center justify-center shrink-0">
                          {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}

          {filter === 'groups' && visibleGroups.length === 0 && (
            <div className="p-6 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {t.emptyGroupsTitle}
              </p>
              <button
                type="button"
                onClick={() => onOpenRoomModal('group')}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>{t.createGroup}</span>
              </button>
            </div>
          )}

          {filter === 'channels' && visibleChannels.length === 0 && (
            <div className="p-6 text-center space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.emptyChannelsDesc}
              </p>
              <button
                type="button"
                onClick={() => onOpenRoomModal('channel')}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>{t.createChannel}</span>
              </button>
            </div>
          )}
        </div>

        {/* Single Modern Emerald FAB & Unified Quick Action Menu */}
        {fabMenuOpen && (
          <div className="absolute bottom-20 right-4 z-20 w-60 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/80 dark:border-slate-700/80 rounded-2xl shadow-xl p-1.5 space-y-1">
            <button
              type="button"
              onClick={() => {
                setFabMenuOpen(false);
                onSelectConversation({ kind: 'deep_think' }, true);
              }}
              className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-left text-sm font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/70 transition-colors"
            >
              <BrainCircuit className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{t.deepThinkTitle}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFabMenuOpen(false);
                onOpenRoomModal('private');
              }}
              className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-left text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="truncate">{t.newPrivateChat}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFabMenuOpen(false);
                onOpenRoomModal('group');
              }}
              className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-left text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Users className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="truncate">{t.createGroup}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFabMenuOpen(false);
                onOpenRoomModal('channel');
              }}
              className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-left text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Megaphone className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="truncate">{t.createChannel}</span>
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setFabMenuOpen((prev) => !prev)}
          aria-label="New chat, group, or channel"
          className="md:hidden absolute bottom-4 right-4 z-20 w-14 h-14 rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/25 flex items-center justify-center hover:bg-emerald-700 active:scale-95 transition-all"
        >
          {fabMenuOpen ? (
            <X className="w-5 h-5" />
          ) : (
            <MessageSquarePlus className="w-5 h-5" />
          )}
        </button>
      </aside>

      {/* Right Pane: Active Thread (Deep Think / Private 1-on-1 / Group / Channel) */}
      <div
        className={`flex flex-col min-h-0 ${
          mobileThreadOpen ? 'flex' : 'hidden md:flex'
        }`}
      >
        {/* Thread Header */}
        <div className="px-3.5 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200/70 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl flex items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex-1 flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onCloseMobileThread}
              aria-label="Back to chats"
              className="md:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            {activeConversation.kind === 'dm' && activePeer ? (
              <>
                <Avatar
                  name={activePeer.name}
                  src={activePeer.avatarUrl}
                  size="sm"
                  online={activePeer.isOnline}
                />
                <div className="min-w-0">
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                    {activePeer.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate inline-flex items-center gap-1.5">
                    {activePeer.isOnline ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span>{t.onlineLabel}</span>
                        <span aria-hidden="true" className="text-slate-400">·</span>
                      </span>
                    ) : (
                      <Lock className="w-3 h-3 shrink-0" />
                    )}
                    <span className="truncate">
                      {t.privateChatLabel} · {activePeer.handle}
                    </span>
                  </p>
                </div>
              </>
            ) : activeConversation.kind === 'group' && activeGroup ? (
              <>
                <div className="w-9 h-9 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                    {activeGroup.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                    {activeGroup.memberIds.length} {t.membersWord}
                    {activeGroup.description
                      ? ` · ${activeGroup.description}`
                      : ''}
                  </p>
                </div>
              </>
            ) : activeConversation.kind === 'channel' && activeChannel ? (
              <>
                <div
                  className={`hidden sm:flex w-9 h-9 rounded-full items-center justify-center shrink-0 ${
                    activeChannel.isVip
                      ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400'
                      : 'bg-teal-100 dark:bg-teal-950/70 text-teal-700 dark:text-teal-400'
                  }`}
                >
                  {activeChannel.isVip ? (
                    <Crown className="w-4 h-4" />
                  ) : (
                    <Megaphone className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {activeChannel.name}
                    </h3>
                    {activeChannel.isVip && (
                      <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[10px] font-bold uppercase shrink-0">
                        {t.vipBadge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                    {activeChannel.followersCount} {t.followersWord} ·{' '}
                    {activeChannel.creatorName}
                    {activeChannel.isVip
                      ? (() => {
                          const lbl = formatNgnChannelPriceLabel(
                            activeChannel.priceNgn,
                            activeChannel.vipBillingCycle,
                            activeChannel.vipPriceLabel,
                          );
                          return lbl ? ` · ${lbl}` : '';
                        })()
                      : ''}
                  </p>
                </div>
              </>
            ) : activeConversation.kind === 'dm' && !activePeer ? (
              <>
                <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                    {t.friendsOnlyLockedTitle}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {t.friendsTitle}
                  </p>
                </div>
              </>
            ) : (
              <>
                <Avatar name={t.deepThinkTitle} size="sm" isAi />
                <div className="min-w-0">
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                    {t.deepThinkTitle}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {t.deepThinkHeaderSub}
                  </p>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {activeConversation.kind === 'dm' && activePeer && (
              <>
                <button
                  type="button"
                  onClick={() => setLiveMapModalOpen(true)}
                  aria-label={t.liveMapBtn}
                  title={t.liveMapBtn}
                  className={`relative min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center transition-colors ${
                    partnerLiveLocation || liveShareSession?.peerId === activePeer.id
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-500/30'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-400'
                  }`}
                >
                  <MapPin className="w-5 h-5" />
                  {(partnerLiveLocation ||
                    liveShareSession?.peerId === activePeer.id) && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(activePeer, 'video')}
                  aria-label={t.videoCallBtn}
                  title={t.videoCallBtn}
                  className="min-h-[42px] min-w-[42px] rounded-xl text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-400 flex items-center justify-center transition-colors"
                >
                  <Video className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(activePeer, 'audio')}
                  aria-label={t.audioCallBtn}
                  title={t.audioCallBtn}
                  className="min-h-[42px] min-w-[42px] rounded-xl text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-400 flex items-center justify-center transition-colors"
                >
                  <Phone className="w-5 h-5" />
                </button>
              </>
            )}

            {activeInviteRoom && (
              <button
                type="button"
                onClick={() =>
                  setInviteBannerRoomKey((prev) =>
                    prev === activeInviteRoom.roomKey
                      ? null
                      : activeInviteRoom.roomKey,
                  )
                }
                aria-expanded={inviteBannerRoomKey === activeInviteRoom.roomKey}
                aria-label={t.inviteLinkTitle}
                title={t.inviteLinkTitle}
                className={`min-h-[38px] min-w-[38px] sm:min-w-0 px-2 sm:px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors ${
                  inviteBannerRoomKey === activeInviteRoom.roomKey
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{t.inviteLinkTitle}</span>
              </button>
            )}

            {activeSummaryRoomKey && (
              <button
                type="button"
                onClick={() => void handleSummarizeRoom()}
                disabled={summarizingRoomKey === activeSummaryRoomKey}
                aria-label={t.summarizeChatBtn}
                title={t.summarizeChatBtn}
                className="min-h-[38px] min-w-[38px] sm:min-w-0 px-2 sm:px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-60 inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
              >
                {summarizingRoomKey === activeSummaryRoomKey ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">
                  {summarizingRoomKey === activeSummaryRoomKey
                    ? t.summarizingLabel
                    : t.summarizeChatBtn}
                </span>
              </button>
            )}

            {activeGroup && (
              <>
                {onStartGroupMeet && (
                  <>
                    <button
                      type="button"
                      onClick={() => onStartGroupMeet(activeGroup, 'video')}
                      aria-label={language === 'ha' ? 'Live Video Meet (Google Meet)' : 'Group Live Video Meet'}
                      title={language === 'ha' ? 'Live Video & Screen Share' : 'Live Video & Screen Share'}
                      className="min-h-[38px] min-w-[38px] sm:min-w-0 px-2 sm:px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                    >
                      <Video className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">
                        {activeGroupMeets?.[activeGroup.id]
                          ? language === 'ha'
                            ? 'Shiga Video'
                            : 'Join Meet'
                          : language === 'ha'
                            ? 'Live Video'
                            : 'Live Meet'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartGroupMeet(activeGroup, 'audio')}
                      aria-label={language === 'ha' ? 'Live Audio Meet' : 'Group Live Audio'}
                      title={language === 'ha' ? 'Live Audio (Murya)' : 'Live Audio'}
                      className="min-h-[38px] min-w-[38px] rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 inline-flex items-center justify-center shrink-0 transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </>
                )}
                {onOpenChannelGroupBot && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenChannelGroupBot('group', activeGroup.id)
                    }
                    aria-label="Channel & Group Bot"
                    title="USY FX Bot"
                    className={`min-h-[38px] min-w-[38px] sm:min-w-0 px-2 sm:px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors ${
                      groupAutoReplyMap?.[activeGroup.id]
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Bot className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Bot</span>
                  </button>
                )}
                {activeGroup.creatorId === currentUserId && (
                  <button
                    type="button"
                    onClick={() => onOpenRoomModal('group_members', activeGroup)}
                    aria-label={t.manageMembersBtn}
                    title={t.manageMembersBtn}
                    className="min-h-[38px] min-w-[38px] sm:min-w-0 px-2 sm:px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t.manageMembersBtn}</span>
                  </button>
                )}
              </>
            )}

            {activeChannel &&
              (isChannelOwner || isAdmin) &&
              onOpenChannelGroupBot && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenChannelGroupBot('channel', activeChannel.id)
                  }
                  aria-label="Channel Auto-Post Bot"
                  title="USY FX Bot"
                  className="min-h-[38px] min-w-[38px] sm:min-w-0 px-2 sm:px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                >
                  <Bot className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Bot</span>
                </button>
              )}

            {activeChannel && isChannelOwner && activeChannel.isVip && (
              <button
                type="button"
                onClick={() => onOpenVipManager(activeChannel)}
                aria-label={t.manageVipBtn}
                title={t.manageVipBtn}
                className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                <Crown className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">{t.vipBadge}</span>
                <span className="hidden sm:inline">{t.manageVipBtn}</span>
                {creatorPendingReceiptsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-white text-amber-700 text-[10px] font-bold tabular-nums">
                    {creatorPendingReceiptsCount}
                  </span>
                )}
              </button>
            )}

            {activeChannel && !isChannelOwner && (
              <button
                type="button"
                onClick={() =>
                  onToggleFollowChannel(activeChannel.id, isChannelFollowed)
                }
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors shrink-0 whitespace-nowrap ${
                  isChannelFollowed
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                {isChannelFollowed ? t.followingBtn : t.followBtn}
              </button>
            )}
          </div>
        </div>

        {/* Active Live Group Meet Join Banner */}
        {activeGroup && activeGroupMeets?.[activeGroup.id] && onStartGroupMeet && (
          <div className="px-4 py-2.5 border-b border-emerald-500/30 bg-emerald-50/90 dark:bg-emerald-950/40 shrink-0 flex items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-2.5">
              <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold inline-flex items-center gap-1 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                <span>LIVE</span>
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  {language === 'ha'
                    ? `Taron Bidiyo & Screen Yana Gudana · ${activeGroupMeets[activeGroup.id].hostName}`
                    : `Live Group Meet · Hosted by ${activeGroupMeets[activeGroup.id].hostName}`}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {activeGroupMeets[activeGroup.id].count}{' '}
                  {language === 'ha' ? 'mutane suna ciki' : 'in room'}
                  {activeGroupMeets[activeGroup.id].screenSharing
                    ? language === 'ha'
                      ? ' · Ana nuna screen'
                      : ' · Screen sharing active'
                    : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onStartGroupMeet(activeGroup, 'audio')}
                className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer"
              >
                {language === 'ha' ? 'Audio' : 'Audio'}
              </button>
              <button
                type="button"
                onClick={() => onStartGroupMeet(activeGroup, 'video')}
                className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                {language === 'ha' ? 'Shiga Video' : 'Join Video'}
              </button>
            </div>
          </div>
        )}

        {/* Invite Link Banner (Group Chats & Channels) */}
        {activeInviteRoom &&
          inviteBannerRoomKey === activeInviteRoom.roomKey && (
            <div className="px-4 py-3 border-b border-emerald-200/80 dark:border-emerald-800/60 bg-slate-50 dark:bg-slate-900/90 shrink-0">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200 min-w-0">
                  <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">
                    {t.inviteLinkTitle} · {activeInviteRoom.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setInviteBannerRoomKey(null)}
                  aria-label={t.cancel}
                  className="p-1 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={activeInviteRoom.url}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label={t.inviteLinkTitle}
                  className="flex-1 min-w-0 min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-100 select-all focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                {shorteningInviteRoomKey === activeInviteRoom.roomKey && (
                  <span className="text-xs text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 shrink-0">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{t.shorteningLinkLabel}</span>
                  </span>
                )}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextToClipboard(activeInviteRoom.url);
                      if (ok) {
                        setCopiedInviteRoomKey(activeInviteRoom.roomKey);
                        window.setTimeout(
                          () =>
                            setCopiedInviteRoomKey((curr) =>
                              curr === activeInviteRoom.roomKey ? null : curr,
                            ),
                          2200,
                        );
                      }
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    {copiedInviteRoomKey === activeInviteRoom.roomKey ? (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {copiedInviteRoomKey === activeInviteRoom.roomKey
                        ? t.linkCopiedToast
                        : t.copyInviteLinkBtn}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const outcome = await shareOrCopyInviteLink({
                        title: activeInviteRoom.name,
                        text: `${t.inviteLinkTitle}: ${activeInviteRoom.name}`,
                        url: activeInviteRoom.url,
                      });
                      if (outcome === 'copied') {
                        setCopiedInviteRoomKey(activeInviteRoom.roomKey);
                        window.setTimeout(
                          () =>
                            setCopiedInviteRoomKey((curr) =>
                              curr === activeInviteRoom.roomKey ? null : curr,
                            ),
                          2200,
                        );
                      }
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.shareInviteLinkBtn}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

        {/* AI Chat Summary Banner (Group Chats & Channels) */}
        {activeSummaryRoomKey &&
          (summaryOpenRoomKey === activeSummaryRoomKey ||
            summarizingRoomKey === activeSummaryRoomKey) && (
            <div className="px-4 py-3 border-b border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/75 dark:bg-emerald-950/35 shrink-0">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.chatSummaryTitle}</span>
                  {summaryByRoomKey[activeSummaryRoomKey] && (
                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/70 text-[10px] font-semibold tabular-nums">
                      {summaryByRoomKey[activeSummaryRoomKey].messageCount}{' '}
                      {t.summaryMessagesWord}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSummaryOpenRoomKey(null)}
                  aria-label={t.cancel}
                  className="p-1 rounded-lg text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {summarizingRoomKey === activeSummaryRoomKey ? (
                <p className="mt-1.5 text-xs text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t.summarizingLabel}</span>
                </p>
              ) : summaryErrorByRoomKey[activeSummaryRoomKey] ? (
                <p className="mt-1.5 text-xs text-rose-700 dark:text-rose-300">
                  {summaryErrorByRoomKey[activeSummaryRoomKey]}
                </p>
              ) : (
                summaryByRoomKey[activeSummaryRoomKey] && (
                  <p className="mt-1.5 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-wrap max-h-40 overflow-y-auto">
                    {summaryByRoomKey[activeSummaryRoomKey].summary}
                  </p>
                )
              )}
            </div>
          )}

        {/* Live Location Sharing Status Banner inside active 1-on-1 DM */}
        {activeConversation.kind === 'dm' &&
          activePeer &&
          (partnerLiveLocation || liveShareSession?.peerId === activePeer.id) && (
            <div className="shrink-0 px-3 sm:px-4 py-2 bg-emerald-50/90 dark:bg-emerald-950/40 border-b border-emerald-200/80 dark:border-emerald-800/70 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setLiveMapModalOpen(true)}
                className="flex-1 min-w-0 flex items-center gap-2 text-left"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <MapPin className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 truncate">
                  {partnerLiveLocation
                    ? `${activePeer.name} ${t.liveMapPartnerSharingBanner}`
                    : t.liveMapYouSharingBanner}
                </span>
                {partnerLiveLocation && myLiveLocation && (
                  <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0 tabular-nums">
                    {formatDistanceLabel(
                      computeDistanceMeters(
                        myLiveLocation.lat,
                        myLiveLocation.lng,
                        partnerLiveLocation.lat,
                        partnerLiveLocation.lng,
                      ),
                    )}
                  </span>
                )}
              </button>
              {liveShareSession?.peerId === activePeer.id && (
                <button
                  type="button"
                  onClick={() => void onStopLiveShare()}
                  className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold shrink-0 transition-colors"
                >
                  {t.liveMapStopBtn}
                </button>
              )}
            </div>
          )}

        {/* Messages Viewport */}
        <div
          ref={messagesViewportRef}
          className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-slate-50/80 dark:bg-slate-950/60"
        >
          {activeConversation.kind === 'deep_think' && (
            <>
              {deepThinkMessages.map((msg) => {
                const isMe = msg.sender === 'me';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      isMe ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
                        msg.error
                          ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                          : isMe
                            ? 'rounded-br-sm bg-emerald-600 text-white'
                            : 'rounded-bl-sm bg-white dark:bg-slate-800/95 text-slate-800 dark:text-slate-100 border border-slate-200/75 dark:border-slate-700/75'
                      }`}
                    >
                      {msg.text}
                    </div>
                    <div className="mt-1 px-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400 tabular-nums">
                      <span>{msg.timestamp}</span>
                      {isMe && (
                        <span
                          title={thinking ? t.msgSentLabel : t.msgReadLabel}
                          aria-label={thinking ? t.msgSentLabel : t.msgReadLabel}
                          className={
                            thinking
                              ? 'text-slate-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {thinking ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <CheckCheck className="w-3.5 h-3.5" />
                          )}
                        </span>
                      )}
                      {!msg.error && msg.text.trim() && (
                        <button
                          type="button"
                          onClick={() =>
                            setOpenTranslateMsgId((prev) =>
                              prev === msg.id ? null : msg.id,
                            )
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          <Languages className="w-3 h-3" />
                          <span>{t.translateBtn}</span>
                        </button>
                      )}
                    </div>
                    {!msg.error &&
                      renderMessageTranslationBlock(
                        msg.id,
                        msg.text,
                        isMe ? 'right' : 'left',
                      )}
                  </div>
                );
              })}
              {thinking && (
                <div className="flex items-start">
                  <div className="rounded-2xl px-4 py-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-600 dark:text-slate-300 inline-flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                    <span>{t.deepThinkTyping}</span>
                  </div>
                </div>
              )}
            </>
          )}

          {activeConversation.kind === 'dm' && !activePeer && (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 px-5 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Lock className="w-6 h-6" />
              </div>
              <p className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {t.friendsOnlyLockedTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
                {t.friendsOnlyLockedDesc}
              </p>
              <button
                type="button"
                onClick={onOpenFriendsTab}
                className="min-h-[42px] px-5 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-700 inline-flex items-center gap-2 transition-colors"
              >
                <UserPlus className="w-4 h-4" />
                <span>{t.findFriendsBtn}</span>
              </button>
            </div>
          )}

          {activeConversation.kind === 'dm' && activePeer && (
            <>
              {dmMessages.length === 0 && activePendingOutgoing.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
                  <Lock className="w-6 h-6 text-emerald-600 mb-2" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    {t.emptyChatTitlePrefix} {activePeer.name}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {t.emptyChatHint}
                  </p>
                </div>
              ) : (
                <>
                  {dmMessages.map((msg) => {
                    const isMe = msg.sender === 'me';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isMe ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl ${
                            msg.mediaType ? 'p-2 space-y-2' : 'px-4 py-2.5'
                          } text-sm leading-relaxed whitespace-pre-wrap break-words shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
                            isMe
                              ? 'rounded-br-sm bg-emerald-600 text-white'
                              : 'rounded-bl-sm bg-white dark:bg-slate-800/95 text-slate-800 dark:text-slate-100 border border-slate-200/75 dark:border-slate-700/75'
                          }`}
                        >
                          {msg.audioData ? (
                            <VoiceNotePlayer
                              src={msg.audioData}
                              durationSec={msg.audioDuration}
                              isMe={isMe}
                              label={t.voiceMessageLabel}
                            />
                          ) : msg.mediaType ? (
                            <>
                              <ChatMediaBubble
                                mediaType={msg.mediaType}
                                mediaId={msg.mediaId}
                                mediaUrl={msg.mediaUrl}
                                mediaMimeType={msg.mediaMimeType}
                                mediaPoster={msg.mediaPoster}
                                mediaDuration={msg.mediaDuration}
                                caption={msg.text}
                                isMe={isMe}
                                t={t}
                              />
                              {msg.text.trim() && (
                                <p className="px-2 pb-1">{msg.text}</p>
                              )}
                            </>
                          ) : (
                            msg.text
                          )}
                        </div>
                        {!msg.audioData &&
                          msg.text &&
                          extractYouTubeVideoIds(msg.text).map((vid) => (
                            <YouTubeEmbed key={vid} videoId={vid} compact />
                          ))}
                        <div className="mt-1 px-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400 tabular-nums">
                          <span>{msg.timestamp}</span>
                          {isMe && (
                            <span
                              title={
                                msg.pending
                                  ? t.msgSendingLabel
                                  : msg.read
                                    ? t.msgReadLabel
                                    : t.msgSentLabel
                              }
                              aria-label={
                                msg.pending
                                  ? t.msgSendingLabel
                                  : msg.read
                                    ? t.msgReadLabel
                                    : t.msgSentLabel
                              }
                              className={
                                msg.read && !msg.pending
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-400'
                              }
                            >
                              {msg.pending ? (
                                <Clock className="w-3.5 h-3.5" />
                              ) : msg.read ? (
                                <CheckCheck className="w-3.5 h-3.5" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                            </span>
                          )}
                          {msg.audioData ? (
                            <button
                              type="button"
                              disabled={transcribingMsgId === msg.id}
                              onClick={() =>
                                void handleTranscribeVoice(msg.id, msg.audioData!)
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-50"
                            >
                              {transcribingMsgId === msg.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Captions className="w-3 h-3" />
                              )}
                              <span>
                                {transcribingMsgId === msg.id
                                  ? t.transcribingLabel
                                  : t.transcribeBtn}
                              </span>
                            </button>
                          ) : (
                            msg.text.trim() && (
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenTranslateMsgId((prev) =>
                                    prev === msg.id ? null : msg.id,
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                              >
                                <Languages className="w-3 h-3" />
                                <span>{t.translateBtn}</span>
                              </button>
                            )
                          )}
                        </div>
                        {msg.audioData
                          ? renderVoiceTranscriptBlock(
                              msg.id,
                              isMe ? 'right' : 'left',
                            )
                          : renderMessageTranslationBlock(
                              msg.id,
                              msg.text,
                              isMe ? 'right' : 'left',
                            )}
                      </div>
                    );
                  })}
                  {activePendingOutgoing.map((item) =>
                    renderPendingOutgoingItem(item, 'bubble'),
                  )}
                </>
              )}
            </>
          )}

          {activeConversation.kind === 'group' && (
            <>
              {groupMessages.length === 0 &&
              activePendingOutgoing.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
                  <Users className="w-6 h-6 text-emerald-600 mb-2" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    {activeGroup?.name}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {t.emptyChatHint}
                  </p>
                </div>
              ) : (
                <>
                  {groupMessages.map((msg) => {
                    const isMe = msg.senderId === currentUserId;
                    const isRead =
                      isMe &&
                      !msg.pending &&
                      msg.ms > 0 &&
                      maxOtherGroupReadMs >= msg.ms;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isMe ? 'items-end' : 'items-start'
                        }`}
                      >
                        {!isMe && (
                          <span className="px-1 mb-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            {msg.senderName}
                          </span>
                        )}
                        <div
                          className={`max-w-[85%] rounded-2xl ${
                            msg.mediaType ? 'p-2 space-y-2' : 'px-4 py-2.5'
                          } text-sm leading-relaxed whitespace-pre-wrap break-words shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
                            isMe
                              ? 'rounded-br-sm bg-emerald-600 text-white'
                              : 'rounded-bl-sm bg-white dark:bg-slate-800/95 text-slate-800 dark:text-slate-100 border border-slate-200/75 dark:border-slate-700/75'
                          }`}
                        >
                          {msg.audioData ? (
                            <VoiceNotePlayer
                              src={msg.audioData}
                              durationSec={msg.audioDuration}
                              isMe={isMe}
                              label={t.voiceMessageLabel}
                            />
                          ) : msg.mediaType ? (
                            <>
                              <ChatMediaBubble
                                mediaType={msg.mediaType}
                                mediaId={msg.mediaId}
                                mediaUrl={msg.mediaUrl}
                                mediaMimeType={msg.mediaMimeType}
                                mediaPoster={msg.mediaPoster}
                                mediaDuration={msg.mediaDuration}
                                caption={msg.text}
                                isMe={isMe}
                                t={t}
                              />
                              {msg.text.trim() && (
                                <p className="px-2 pb-1">{msg.text}</p>
                              )}
                            </>
                          ) : (
                            msg.text
                          )}
                        </div>
                        {!msg.audioData &&
                          msg.text &&
                          extractYouTubeVideoIds(msg.text).map((vid) => (
                            <YouTubeEmbed key={vid} videoId={vid} compact />
                          ))}
                        <div className="mt-1 px-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400 tabular-nums">
                          <span>{msg.timestamp}</span>
                          {isMe && (
                            <span
                              title={
                                msg.pending
                                  ? t.msgSendingLabel
                                  : isRead
                                    ? t.msgReadLabel
                                    : t.msgSentLabel
                              }
                              aria-label={
                                msg.pending
                                  ? t.msgSendingLabel
                                  : isRead
                                    ? t.msgReadLabel
                                    : t.msgSentLabel
                              }
                              className={
                                isRead
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-400'
                              }
                            >
                              {msg.pending ? (
                                <Clock className="w-3.5 h-3.5" />
                              ) : isRead ? (
                                <CheckCheck className="w-3.5 h-3.5" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                            </span>
                          )}
                          {msg.audioData ? (
                            <button
                              type="button"
                              disabled={transcribingMsgId === msg.id}
                              onClick={() =>
                                void handleTranscribeVoice(msg.id, msg.audioData!)
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-50"
                            >
                              {transcribingMsgId === msg.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Captions className="w-3 h-3" />
                              )}
                              <span>
                                {transcribingMsgId === msg.id
                                  ? t.transcribingLabel
                                  : t.transcribeBtn}
                              </span>
                            </button>
                          ) : (
                            msg.text.trim() && (
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenTranslateMsgId((prev) =>
                                    prev === msg.id ? null : msg.id,
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                              >
                                <Languages className="w-3 h-3" />
                                <span>{t.translateBtn}</span>
                              </button>
                            )
                          )}
                        </div>
                        {msg.audioData
                          ? renderVoiceTranscriptBlock(
                              msg.id,
                              isMe ? 'right' : 'left',
                            )
                          : renderMessageTranslationBlock(
                              msg.id,
                              msg.text,
                              isMe ? 'right' : 'left',
                            )}
                      </div>
                    );
                  })}
                  {activePendingOutgoing.map((item) =>
                    renderPendingOutgoingItem(item, 'bubble'),
                  )}
                </>
              )}
            </>
          )}

          {activeConversation.kind === 'channel' && activeChannel && (
            <>
              {!canReadActiveChannel ? (
                (() => {
                  const channelCycle: VipBillingCycle =
                    activeChannel.vipBillingCycle === 'once'
                      ? 'once'
                      : activeChannel.vipBillingCycle === 'weekly'
                        ? 'weekly'
                        : 'monthly';
                  const isWeekly = channelCycle === 'weekly';
                  const effectivePriceNgn =
                    typeof activeChannel.priceNgn === 'number' &&
                    Number.isFinite(activeChannel.priceNgn) &&
                    activeChannel.priceNgn >= 100
                      ? Math.round(activeChannel.priceNgn)
                      : 0;
                  const formattedPrice = formatNgnChannelPriceLabel(
                    effectivePriceNgn || undefined,
                    channelCycle,
                    activeChannel.vipPriceLabel,
                  );
                  const scheduleLabel =
                    channelCycle === 'once'
                      ? t.vipOnceBadge
                      : isWeekly
                        ? t.vipBillingWeeklyLabel
                        : t.vipBillingMonthlyLabel;
                  const hasPaystackKey =
                    runtimePaystackReady || Boolean(getPaystackPublicKey());
                  const accountEmail = auth.currentUser?.email || '';
                  const effectiveEmail = (accountEmail || paystackEmailInput).trim();
                  const paystackBusy = paystackStage !== 'idle';

                  const handlePayWithPaystack = async () => {
                    if (paystackBusy || effectivePriceNgn < 100) return;
                    const resolvedKey = await ensurePaystackPublicKey();
                    if (!resolvedKey) {
                      setPaystackError(t.paystackMissingKeyErr);
                      return;
                    }
                    setRuntimePaystackReady(true);
                    setPaystackError(null);
                    setPaystackStage('checkout');
                    try {
                      const reference = await openPaystackCheckout({
                        email: effectiveEmail,
                        amountNgn: effectivePriceNgn,
                        channelId: activeChannel.id,
                        channelName: activeChannel.name,
                        billingCycle: channelCycle,
                        userId: currentUserId,
                        subaccountCode: activeChannel.paystackSubaccountCode,
                      });
                      setPaystackStage('verifying');
                      const verified = await verifyPaystackPaymentOnServer({
                        reference,
                        channelId: activeChannel.id,
                        expectedAmountNgn: effectivePriceNgn,
                        billingCycle: channelCycle,
                        expectedSubaccountCode: activeChannel.paystackSubaccountCode,
                        categoryHint: 'VIP Class',
                        customerName: currentUser.name,
                        details: `VIP Channel: ${activeChannel.name} (${channelCycle})`,
                      });
                      await completePaystackChannelJoin({
                        reference: verified.reference,
                        channel: activeChannel,
                        user: currentUser,
                        grossAmountNgn: verified.grossAmountNgn,
                        platformFeeNgn: verified.platformFeeNgn,
                        creatorShareNgn: verified.creatorShareNgn,
                        billingCycle: verified.billingCycle,
                        durationDays: verified.durationDays,
                        subaccountCode: verified.subaccountCode,
                        subaccountSettled: verified.subaccountSettled,
                      });
                      onShowToast?.(t.paystackSuccessToast);
                    } catch (err) {
                      if (
                        err instanceof Error &&
                        err.message === 'PAYSTACK_CANCELLED'
                      ) {
                        return;
                      }
                      setPaystackError(
                        extractReadableError(
                          err,
                          'Unable to complete Paystack payment.',
                        ),
                      );
                    } finally {
                      setPaystackStage('idle');
                    }
                  };

                  const manualSection = (
                    <div className="space-y-4">
                      {activeChannel.vipPaymentInfo && (
                        <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 p-3.5 space-y-2">
                          <p className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                            {t.vipHowToPayTitle}
                          </p>
                          <p className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words leading-relaxed">
                            {activeChannel.vipPaymentInfo}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {(() => {
                              const match = activeChannel.vipPaymentInfo.match(
                                /https?:\/\/[^\s)]+/i,
                              );
                              const safePaymentUrl =
                                match && /^https?:\/\//i.test(match[0])
                                  ? match[0]
                                  : '';
                              return safePaymentUrl ? (
                                <a
                                  href={safePaymentUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[40px] px-3.5 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 inline-flex items-center gap-1.5"
                                >
                                  <span>{t.vipOpenPaymentLink}</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              ) : null;
                            })()}
                            <button
                              type="button"
                              onClick={() => {
                                if (navigator.clipboard?.writeText) {
                                  navigator.clipboard
                                    .writeText(activeChannel.vipPaymentInfo || '')
                                    .catch(() => {});
                                }
                                setCopiedVipInfo(true);
                                window.setTimeout(
                                  () => setCopiedVipInfo(false),
                                  2500,
                                );
                              }}
                              className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1.5"
                            >
                              {copiedVipInfo ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>{t.vipCopiedToast}</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>{t.vipCopyPaymentInfo}</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Latest Submitted Receipt Status */}
                      {myVipReceipts.length > 0 && (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2">
                          {(() => {
                            const latest = myVipReceipts[0];
                            return (
                              <>
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold inline-flex items-center gap-1 ${
                                      latest.status === 'approved'
                                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                                        : latest.status === 'rejected'
                                          ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300'
                                          : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                                    }`}
                                  >
                                    <Clock className="w-3 h-3" />
                                    <span>
                                      {latest.status === 'approved'
                                        ? isOneTimeChannel
                                          ? t.vipApprovedLifetimeStatus
                                          : t.vipApprovedStatus
                                        : latest.status === 'rejected'
                                          ? t.vipRejectedStatus
                                          : t.vipPendingStatus}
                                    </span>
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold inline-flex items-center gap-1 ${
                                      latest.aiVerdict === 'match'
                                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                                        : latest.aiVerdict === 'mismatch'
                                          ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300'
                                          : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                                    }`}
                                  >
                                    {latest.aiVerdict === 'match' ? (
                                      <CheckCircle2 className="w-3 h-3" />
                                    ) : latest.aiVerdict === 'mismatch' ? (
                                      <XCircle className="w-3 h-3" />
                                    ) : (
                                      <AlertTriangle className="w-3 h-3" />
                                    )}
                                    <span>
                                      {latest.aiVerdict === 'match'
                                        ? t.vipVerdictMatch
                                        : latest.aiVerdict === 'mismatch'
                                          ? t.vipVerdictMismatch
                                          : latest.aiVerdict === 'review'
                                            ? t.vipVerdictReview
                                            : t.vipVerdictUnavailable}
                                    </span>
                                  </span>
                                </div>
                                {latest.aiSummary && (
                                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                                    {latest.aiSummary}
                                  </p>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      )}

                      {/* Submit Payment Receipt Form */}
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (receiptSubmitting) return;
                          if (!receiptAmount.trim() && !receiptImage) {
                            setReceiptError(t.vipErrNeedAmountOrImage);
                            return;
                          }
                          setReceiptError(null);
                          setReceiptSubmitting(true);
                          try {
                            await submitChannelVipReceipt({
                              channelId: activeChannel.id,
                              creatorId: activeChannel.creatorId,
                              channelName: activeChannel.name,
                              vipPriceLabel: formattedPrice,
                              vipPaymentInfo: activeChannel.vipPaymentInfo,
                              user: currentUser,
                              amountText: receiptAmount,
                              referenceText: receiptRef,
                              note: receiptNote,
                              receiptImage: receiptImage || undefined,
                              language,
                            });
                            setReceiptRef('');
                            setReceiptNote('');
                            setReceiptImage('');
                            if (receiptFileInputRef.current) {
                              receiptFileInputRef.current.value = '';
                            }
                            onShowToast?.(
                              isOneTimeChannel
                                ? t.vipReceiptSentOnceToast
                                : t.vipReceiptSentToast,
                            );
                          } catch (err) {
                            setReceiptError(
                              err instanceof Error
                                ? err.message
                                : 'Unable to submit receipt.',
                            );
                          } finally {
                            setReceiptSubmitting(false);
                          }
                        }}
                        className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3"
                      >
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                          <ReceiptText className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>{t.vipSubmitReceiptTitle}</span>
                        </div>

                        {receiptError && (
                          <div className="rounded-xl p-2.5 text-xs font-medium bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                            {receiptError}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label
                              htmlFor="vip-receipt-amount"
                              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                            >
                              {t.vipAmountPaidLabel}
                            </label>
                            <input
                              id="vip-receipt-amount"
                              type="text"
                              maxLength={60}
                              value={receiptAmount}
                              onChange={(e) => setReceiptAmount(e.target.value)}
                              placeholder={formattedPrice || '₦2,000'}
                              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="vip-receipt-ref"
                              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                            >
                              {t.vipReferenceLabel}
                            </label>
                            <input
                              id="vip-receipt-ref"
                              type="text"
                              maxLength={120}
                              value={receiptRef}
                              onChange={(e) => setReceiptRef(e.target.value)}
                              placeholder="OPay / Ref / Suna"
                              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="vip-receipt-note"
                            className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                          >
                            {t.vipNoteLabel}
                          </label>
                          <input
                            id="vip-receipt-note"
                            type="text"
                            maxLength={500}
                            value={receiptNote}
                            onChange={(e) => setReceiptNote(e.target.value)}
                            placeholder="..."
                            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>

                        <div className="space-y-2">
                          <input
                            ref={receiptFileInputRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              setReceiptError(null);
                              try {
                                const compressed =
                                  await compressReceiptImage(file);
                                setReceiptImage(compressed);
                              } catch (err) {
                                setReceiptError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to load receipt image.',
                                );
                              }
                            }}
                          />

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => receiptFileInputRef.current?.click()}
                              className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center gap-1.5"
                            >
                              <ImagePlus className="w-4 h-4 text-amber-600" />
                              <span>
                                {receiptImage
                                  ? t.vipChangeReceiptBtn
                                  : t.vipPickReceiptBtn}
                              </span>
                            </button>

                            {receiptImage && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReceiptImage('');
                                  if (receiptFileInputRef.current) {
                                    receiptFileInputRef.current.value = '';
                                  }
                                }}
                                className="min-h-[40px] px-2.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                              >
                                {t.cancel}
                              </button>
                            )}
                          </div>

                          {receiptImage && (
                            <img
                              src={receiptImage}
                              alt={t.vipReceiptImageLabel}
                              className="max-h-36 rounded-xl border border-slate-200 dark:border-slate-700 object-contain"
                            />
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={receiptSubmitting}
                          className="w-full min-h-[44px] px-4 rounded-xl bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors"
                        >
                          {receiptSubmitting ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{t.vipVerifyingReceiptBtn}</span>
                            </>
                          ) : (
                            <>
                              <ReceiptText className="w-4 h-4" />
                              <span>{t.vipSubmitReceiptBtn}</span>
                            </>
                          )}
                        </button>
                      </form>
                    </div>
                  );

                  return (
                    <div className="py-2 sm:py-4 flex justify-center">
                      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-800/70 p-5 sm:p-6 space-y-4 shadow-sm">
                        {isVipExpired && (
                          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3.5 space-y-1">
                            <div className="flex items-center gap-2 text-rose-800 dark:text-rose-300 font-bold text-xs">
                              <AlertTriangle className="w-4 h-4 shrink-0" />
                              <span>{t.vipExpiredTitle}</span>
                            </div>
                            <p className="text-xs text-rose-700 dark:text-rose-200 leading-relaxed">
                              {vipDocState.accessMode === 'weekly' || isWeekly
                                ? t.vipExpiredWeeklyDesc
                                : t.vipExpiredDesc}
                            </p>
                          </div>
                        )}

                        <div className="flex items-start gap-3">
                          <div className="w-11 h-11 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                            <Crown className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                                {activeChannel.name}
                              </h4>
                              <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[10px] font-bold uppercase">
                                {scheduleLabel}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {t.vipLockedTitle}
                            </p>
                            {formattedPrice && (
                              <p className="mt-1.5 font-display text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                {formattedPrice}
                              </p>
                            )}
                          </div>
                        </div>

                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {activeChannel.description ||
                            (isOneTimeChannel
                              ? t.vipLockedOnceDesc
                              : t.vipLockedDesc)}
                        </p>

                        {effectivePriceNgn >= 100 && (
                          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                              <span className="inline-flex items-center gap-1.5">
                                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span>{t.paystackSecuredNote}</span>
                              </span>
                            </div>

                            {!hasPaystackKey ? (
                              <div className="rounded-xl p-3 text-xs font-medium bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800">
                                {t.paystackMissingKeyErr}
                              </div>
                            ) : (
                              <>
                                {!accountEmail && (
                                  <div>
                                    <label
                                      htmlFor="paystack-receipt-email"
                                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                                    >
                                      {t.paystackEmailLabel}
                                    </label>
                                    <input
                                      id="paystack-receipt-email"
                                      type="email"
                                      value={paystackEmailInput}
                                      onChange={(e) =>
                                        setPaystackEmailInput(e.target.value)
                                      }
                                      placeholder={t.paystackEmailPlaceholder}
                                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                    />
                                  </div>
                                )}

                                {paystackError && (
                                  <div className="rounded-xl p-2.5 text-xs font-medium bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                    {paystackError}
                                  </div>
                                )}

                                <button
                                  type="button"
                                  disabled={paystackBusy}
                                  onClick={() => void handlePayWithPaystack()}
                                  className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
                                >
                                  {paystackBusy ? (
                                    <>
                                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                      <span>
                                        {paystackStage === 'verifying'
                                          ? t.verifyingPaystackBtn
                                          : t.processingPaystackBtn}
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <CreditCard className="w-4 h-4 shrink-0" />
                                      <span>
                                        {isVipExpired
                                          ? t.renewAndJoinBtn
                                          : t.payAndJoinBtn}{' '}
                                        · {formatNaira(effectivePriceNgn)}
                                      </span>
                                    </>
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        )}

                        {effectivePriceNgn >= 100 ? (
                          <details className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 px-3.5 py-2.5">
                            <summary className="cursor-pointer text-xs font-semibold text-slate-600 dark:text-slate-300 select-none">
                              {t.manualTransferToggle}
                            </summary>
                            <div className="mt-3">{manualSection}</div>
                          </details>
                        ) : (
                          manualSection
                        )}

                        <EducationalDisclaimer variant="checkout" />

                        <div className="pt-1 space-y-2 border-t border-slate-100 dark:border-slate-800">
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {t.vipWaitingActivation}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              onSelectConversation(
                                { kind: 'dm', userId: activeChannel.creatorId },
                                true,
                              )
                            }
                            className={`w-full min-h-[42px] px-4 rounded-xl text-xs font-semibold transition-colors ${
                              effectivePriceNgn >= 100
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                                : 'bg-emerald-600 text-white hover:bg-emerald-700'
                            }`}
                          >
                            {t.vipMessageCreatorBtn}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <>
                  {activeChannel.isVip && (
                    <div className="space-y-2">
                      <div className="rounded-xl px-3.5 py-2 bg-amber-50 dark:bg-amber-950/35 border border-amber-200/70 dark:border-amber-800/50 text-xs font-medium text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-2">
                          <Crown className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {vipDocState.exists && vipDocState.accessMode === 'lifetime'
                              ? t.vipLifetimeBanner
                              : vipDaysLeft !== null
                                ? `${
                                    vipDocState.accessMode === 'weekly' ||
                                    activeChannel.vipBillingCycle === 'weekly'
                                      ? t.vipAutoLockWeeklyBanner
                                      : t.vipAutoLockBanner
                                  } ${vipDaysLeft} ${t.vipDaysWord}`
                                : isOneTimeChannel
                                  ? t.vipLifetimeBanner
                                  : t.vipBroadcastHint}
                          </span>
                        </span>
                      </div>
                      <EducationalDisclaimer variant="banner" />
                    </div>
                  )}

                  {channelPosts.length === 0 &&
                  activePendingOutgoing.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
                      {activeChannel.isVip ? (
                        <Crown className="w-6 h-6 text-amber-600 mb-2" />
                      ) : (
                        <Megaphone className="w-6 h-6 text-teal-600 mb-2" />
                      )}
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                        {activeChannel.name}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {activeChannel.description || t.channelReadOnlyHint}
                      </p>
                    </div>
                  ) : (
                    <>
                      {channelPosts.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-2xl p-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2"
                        >
                          {item.audioData ? (
                            <VoiceNotePlayer
                              src={item.audioData}
                              durationSec={item.audioDuration}
                              label={t.voiceMessageLabel}
                            />
                          ) : (
                            <>
                              {item.mediaType && (
                                <ChatMediaBubble
                                  mediaType={item.mediaType}
                                  mediaId={item.mediaId}
                                  mediaUrl={item.mediaUrl}
                                  mediaMimeType={item.mediaMimeType}
                                  mediaPoster={item.mediaPoster}
                                  mediaDuration={item.mediaDuration}
                                  caption={item.text}
                                  t={t}
                                />
                              )}
                              {item.text.trim() && (
                                <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-wrap break-words">
                                  {item.text}
                                </p>
                              )}
                              {item.text &&
                                extractYouTubeVideoIds(item.text).map((vid) => (
                                  <YouTubeEmbed key={vid} videoId={vid} />
                                ))}
                              {item.text &&
                                extractGoogleDriveVideoIds(item.text).map(
                                  (driveId) => (
                                    <GoogleDriveVideoPlayer
                                      key={driveId}
                                      driveId={driveId}
                                      lang={language}
                                      compact
                                    />
                                  ),
                                )}
                            </>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
                            <div className="flex flex-wrap items-center gap-2">
                              <span>
                                {item.authorName} · {item.timestamp}
                              </span>
                              {item.audioData ? (
                                <button
                                  type="button"
                                  disabled={transcribingMsgId === item.id}
                                  onClick={() =>
                                    void handleTranscribeVoice(
                                      item.id,
                                      item.audioData!,
                                    )
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-50"
                                >
                                  {transcribingMsgId === item.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Captions className="w-3 h-3" />
                                  )}
                                  <span>
                                    {transcribingMsgId === item.id
                                      ? t.transcribingLabel
                                      : t.transcribeBtn}
                                  </span>
                                </button>
                              ) : (
                                item.text.trim() && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenTranslateMsgId((prev) =>
                                        prev === item.id ? null : item.id,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                                  >
                                    <Languages className="w-3 h-3" />
                                    <span>{t.translateBtn}</span>
                                  </button>
                                )
                              )}
                            </div>
                            {item.authorId === currentUserId && (
                              <span
                                title={
                                  item.pending
                                    ? t.msgSendingLabel
                                    : activeChannel.followersCount > 0
                                      ? t.msgReadLabel
                                      : t.msgSentLabel
                                }
                                aria-label={
                                  item.pending
                                    ? t.msgSendingLabel
                                    : activeChannel.followersCount > 0
                                      ? t.msgReadLabel
                                      : t.msgSentLabel
                                }
                                className={
                                  !item.pending && activeChannel.followersCount > 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-400'
                                }
                              >
                                {item.pending ? (
                                  <Clock className="w-3.5 h-3.5" />
                                ) : activeChannel.followersCount > 0 ? (
                                  <CheckCheck className="w-3.5 h-3.5" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                              </span>
                            )}
                          </div>
                          {item.audioData
                            ? renderVoiceTranscriptBlock(item.id, 'full')
                            : renderMessageTranslationBlock(
                                item.id,
                                item.text,
                                'full',
                              )}
                        </div>
                      ))}
                      {activePendingOutgoing.map((item) =>
                        renderPendingOutgoingItem(item, 'card'),
                      )}
                    </>
                  )}
                </>
              )}
            </>
          )}

        </div>

        {/* Hidden Media File Inputs for Private Chat, Groups & Channels */}
        <input
          ref={imageInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          onChange={(e) => void handlePickChatPhoto(e)}
          className="hidden"
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,video/*"
          onChange={(e) => void handlePickChatVideo(e)}
          className="hidden"
        />

        {/* Voice or Media Error Notice */}
        {(voiceError || mediaError) && (
          <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/50 border-t border-rose-200 dark:border-rose-800 flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300 shrink-0">
            <span>{mediaError || voiceError}</span>
            <button
              type="button"
              onClick={() => {
                setVoiceError(null);
                setMediaError(null);
              }}
              aria-label={t.cancel}
              className="p-1 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/60"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quick Metadata Inspection Strip (~100ms while selecting media) */}
        {processingMedia && (
          <div className="px-4 py-2 bg-emerald-50/90 dark:bg-emerald-950/40 border-t border-emerald-200/80 dark:border-emerald-800/60 flex items-center gap-2 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 shrink-0">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>{t.loadingVideoLabel}</span>
          </div>
        )}

        {/* Pending Media Attachment Preview Card */}
        {pendingAttachment && !recording && (
          <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/95 flex items-center gap-3 shrink-0">
            <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-slate-900 border border-slate-200 dark:border-slate-700 shrink-0">
              {pendingAttachment.kind === 'image' ? (
                <img
                  src={pendingAttachment.previewUrl}
                  alt={t.chatPhotoLabel}
                  className="w-full h-full object-cover"
                />
              ) : (
                <>
                  {pendingAttachment.meta.posterDataUrl ? (
                    <img
                      src={pendingAttachment.meta.posterDataUrl}
                      alt={t.chatVideoLabel}
                      className="w-full h-full object-cover opacity-90"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white">
                      <Film className="w-5 h-5" />
                    </div>
                  )}
                  <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-slate-950/80 text-white text-[9px] font-bold tabular-nums">
                    {formatMediaDuration(pendingAttachment.meta.durationSec)}
                  </span>
                </>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                {pendingAttachment.kind === 'image'
                  ? t.photoBtn
                  : t.chatVideoLabel}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {(pendingAttachment.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                {pendingAttachment.kind === 'video' &&
                pendingAttachment.meta.durationSec > 0
                  ? ` · ${formatMediaDuration(pendingAttachment.meta.durationSec)}`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={clearPendingAttachment}
              aria-label={t.removeMediaBtn}
              className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Photo / Video Attachment Picker Tray */}
        {attachMenuOpen &&
          activeConversation.kind !== 'deep_think' &&
          !recording && (
            <div className="px-3 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 space-y-1.5 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={processingMedia}
                  className="flex-1 min-w-[120px] min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-400 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
                >
                  <ImagePlus className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{t.photoBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  disabled={processingMedia}
                  className="flex-1 min-w-[150px] min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-400 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
                >
                  <Film className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>
                    {activeConversation.kind === 'channel'
                      ? t.channelVideoBtn
                      : t.chatVideoBtn}
                  </span>
                </button>
                {activeConversation.kind === 'channel' && isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !channelDriveDrawerOpen;
                      setChannelDriveDrawerOpen(next);
                      setAttachMenuOpen(false);
                      if (
                        next &&
                        channelDriveConnected &&
                        channelDriveVideos.length === 0
                      ) {
                        void loadChannelDriveVideos('');
                      }
                    }}
                    className="flex-1 min-w-[160px] min-h-[44px] px-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 hover:border-sky-400 text-xs font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <HardDrive className="w-4 h-4 shrink-0" />
                    <span>{t.adminChannelDriveBtn}</span>
                  </button>
                )}
                {activeConversation.kind === 'channel' &&
                  !isAdmin &&
                  isChannelOwner && (
                    <button
                      type="button"
                      onClick={() => {
                        setChannelEmailDrawerOpen((prev) => !prev);
                        setAttachMenuOpen(false);
                      }}
                      className="flex-1 min-w-[160px] min-h-[44px] px-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 hover:border-sky-400 text-xs font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <Mail className="w-4 h-4 shrink-0" />
                      <span>{t.creatorSendEmailDriveBtn}</span>
                    </button>
                  )}
              </div>
              {activeConversation.kind === 'channel' && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium px-0.5">
                  {t.channelVideoLimitHint}
                </p>
              )}
            </div>
          )}

        {/* Non-Admin Channel Owner: Email Long Video to Admin Drive */}
        {activeConversation.kind === 'channel' &&
          activeChannel &&
          channelEmailDrawerOpen &&
          !isAdmin &&
          isChannelOwner &&
          !recording && (
            <div className="px-3 py-3 border-t border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-slate-900 space-y-2.5 shrink-0">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <Mail className="w-4 h-4 text-sky-600 dark:text-sky-400 mt-0.5 shrink-0" />
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {t.creatorSendEmailDriveTitle}
                    </p>
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {t.creatorSendEmailChannelDesc}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setChannelEmailDrawerOpen(false)}
                  aria-label={t.cancel}
                  className="p-1 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`mailto:${ADMIN_DRIVE_EMAIL}?subject=${encodeURIComponent(
                    `[USY FX ${activeChannel.isVip ? 'VIP Channel' : 'Channel'} Video] ${activeChannel.name}`,
                  )}&body=${encodeURIComponent(
                    [
                      'Hello USY FX Admin,',
                      '',
                      'Please upload this video to Admin Google Drive for my channel:',
                      `Creator: ${currentUserName} (${auth.currentUser?.email || currentUser.handle})`,
                      `Channel: ${activeChannel.name} (ID: ${activeChannel.id})`,
                      `Type: ${activeChannel.isVip ? 'VIP Channel' : 'Public Channel'}`,
                      '',
                      '(Attach or share the video file with this email)',
                    ].join('\n'),
                  )}`}
                  className="min-h-[38px] px-3.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{t.creatorEmailActionBtn}</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    void copyTextToClipboard(ADMIN_DRIVE_EMAIL).then(() => {
                      onShowToast?.(ADMIN_DRIVE_EMAIL);
                    });
                  }}
                  className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t.creatorCopyAdminEmailBtn}</span>
                </button>
              </div>
            </div>
          )}

        {/* Admin Google Drive Drawer for Channels & VIP Channels */}
        {activeConversation.kind === 'channel' &&
          activeChannel &&
          channelDriveDrawerOpen &&
          isAdmin &&
          !recording && (
            <div className="px-3 py-3 border-t border-sky-200 dark:border-sky-800/70 bg-white dark:bg-slate-900 space-y-2.5 shrink-0 max-h-[52vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 text-[11px] font-bold shrink-0">
                    <HardDrive className="w-3 h-3" />
                    <span>{t.adminDriveBadge}</span>
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Folder: {activeChannel.isVip ? 'VIP Channel' : 'Channel'} -{' '}
                    {activeChannel.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setChannelDriveDrawerOpen(false)}
                  aria-label={t.cancel}
                  className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {channelDriveError && (
                <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 px-2.5 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {channelDriveError}
                </div>
              )}

              {!channelDriveConnected ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {t.adminDriveCourseHint}
                  </p>
                  <button
                    type="button"
                    disabled={channelDriveConnecting}
                    onClick={() => void handleConnectChannelDrive()}
                    className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-xs shrink-0"
                  >
                    {channelDriveConnecting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <HardDrive className="w-4 h-4 text-sky-600" />
                    )}
                    <span>{t.coursesDriveConnectBtn}</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-sky-800 dark:text-sky-300 truncate">
                      {t.coursesDriveConnectedAs}{' '}
                      {channelDriveEmail || 'Google Drive'}
                    </span>
                    <button
                      type="button"
                      onClick={handleDisconnectChannelDrive}
                      className="text-rose-600 dark:text-rose-400 hover:underline font-semibold"
                    >
                      {t.coursesDriveDisconnectBtn}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={channelDriveInputRef}
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,video/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          setChannelPendingDriveFile(file);
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={channelDriveUploading}
                      onClick={() => channelDriveInputRef.current?.click()}
                      className="min-h-[38px] px-3 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{t.coursesDriveUploadNewBtn}</span>
                    </button>

                    <div className="flex-1 min-w-[150px] flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={channelDriveSearch}
                          onChange={(e) => setChannelDriveSearch(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void loadChannelDriveVideos(channelDriveSearch);
                            }
                          }}
                          placeholder={t.coursesDriveSearchPlaceholder}
                          className="w-full min-h-[36px] pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={channelDriveLoadingList}
                        onClick={() =>
                          void loadChannelDriveVideos(channelDriveSearch)
                        }
                        aria-label={t.coursesDrivePickExistingBtn}
                        className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${channelDriveLoadingList ? 'animate-spin' : ''}`}
                        />
                      </button>
                    </div>
                  </div>

                  {channelPendingDriveFile && (
                    <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 p-2.5 space-y-2">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {t.coursesDriveConfirmTitle}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        {t.coursesDriveConfirmDesc}
                      </p>
                      <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {channelPendingDriveFile.name} (
                        {Math.max(
                          1,
                          Math.round(
                            channelPendingDriveFile.size / (1024 * 1024),
                          ),
                        )}{' '}
                        MB)
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleConfirmChannelDriveUpload()}
                          className="min-h-[34px] px-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
                        >
                          {t.coursesDriveConfirmBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => setChannelPendingDriveFile(null)}
                          className="min-h-[34px] px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          {t.cancel}
                        </button>
                      </div>
                    </div>
                  )}

                  {channelDriveUploading && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                        <span>{t.coursesDriveUploadingLabel}</span>
                        <div className="flex items-center gap-2">
                          <span className="tabular-nums">
                            {channelDriveUploadPct}%
                          </span>
                          <button
                            type="button"
                            onClick={() => channelDriveAbortRef.current?.abort()}
                            className="text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-0.5"
                          >
                            <X className="w-3 h-3" />
                            <span>{t.cancel}</span>
                          </button>
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          className="h-full bg-sky-600 transition-all duration-200"
                          style={{
                            width: `${Math.max(4, channelDriveUploadPct)}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="max-h-48 overflow-y-auto space-y-1.5">
                    {channelDriveLoadingList ? (
                      <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-500">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Loading Drive videos...</span>
                      </div>
                    ) : channelDriveVideos.length === 0 ? (
                      <div className="py-4 text-center text-xs text-slate-500 flex flex-col items-center gap-1">
                        <FolderOpen className="w-5 h-5 text-slate-400" />
                        <span>{t.coursesDriveEmpty}</span>
                      </div>
                    ) : (
                      channelDriveVideos.map((file) => {
                        const sizeMb =
                          file.sizeBytes > 0
                            ? file.sizeBytes >= 1024 * 1024 * 1024
                              ? `${(file.sizeBytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
                              : `${Math.max(1, Math.round(file.sizeBytes / (1024 * 1024)))} MB`
                            : '';
                        const durStr = file.durationSec
                          ? formatMediaDuration(file.durationSec)
                          : '';
                        return (
                          <div
                            key={file.id}
                            className="rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/60 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {file.name}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                                {durStr && (
                                  <span className="tabular-nums">{durStr}</span>
                                )}
                                {sizeMb && (
                                  <span className="tabular-nums">{sizeMb}</span>
                                )}
                                <span
                                  className={
                                    file.shared
                                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                      : 'text-amber-600 dark:text-amber-400 font-semibold'
                                  }
                                >
                                  {file.shared ? 'Shared' : 'Private in Drive'}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  handleInsertDriveLinkInComposer(
                                    file.name,
                                    file.webViewLink,
                                  )
                                }
                                className="min-h-[32px] px-2.5 rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 text-[11px] font-semibold"
                              >
                                {t.adminChannelDriveInsertBtn}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handlePublishDriveBroadcast(
                                    file.name,
                                    file.webViewLink,
                                  )
                                }
                                className="min-h-[32px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                              >
                                {t.adminChannelDrivePostBtn}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          )}

        {/* Composer or Locked / Channel Read-Only Footer */}
        {activeConversation.kind === 'dm' && !activePeer ? (
          <div className="px-4 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-xs text-slate-500 dark:text-slate-400 shrink-0">
            {t.friendsOnlyLockedTitle}
          </div>
        ) : activeConversation.kind === 'channel' && !canPostInChannel ? (
          <div className="px-4 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-xs text-slate-500 dark:text-slate-400 shrink-0">
            {t.channelReadOnlyHint}
          </div>
        ) : recording ? (
          <div className="p-3 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={cancelVoiceRecording}
              aria-label={t.cancelRecording}
              className="min-h-[44px] min-w-[44px] px-3 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/60 inline-flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-4 h-4" />
              <span className="hidden sm:inline">{t.cancelRecording}</span>
            </button>

            <div className="flex-1 flex items-center justify-center gap-2 min-w-0 text-sm font-medium text-slate-800 dark:text-slate-100">
              <Mic className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="truncate text-xs sm:text-sm">
                {t.recordingVoice}
              </span>
              <span className="tabular-nums font-semibold text-rose-600 dark:text-rose-400 shrink-0">
                {Math.floor(recordSec / 60)}:
                {String(recordSec % 60).padStart(2, '0')}
              </span>
            </div>

            <button
              type="button"
              onClick={finishAndSendVoiceRecording}
              aria-label={t.sendVoiceNote}
              className="min-h-[44px] min-w-[44px] px-4 rounded-full bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline text-sm font-medium">
                {t.send}
              </span>
            </button>
          </div>
        ) : (
          <div className="shrink-0 border-t border-slate-200/70 dark:border-slate-800/80 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl">
            {activeConversation.kind === 'deep_think' && (
              <div className="px-2.5 sm:px-3 pt-2 pb-1 space-y-2 border-b border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    disabled={thinking}
                    onClick={() => void handleBotLiveDataPlansChip()}
                    className="min-h-[32px] px-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Wifi className="w-3 h-3 shrink-0" />
                    <span>
                      {language === 'ha' ? 'Farashin Data' : 'Live Data Plans'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLotCalcOpen((prev) => !prev)}
                    className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                      lotCalcOpen
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Calculator className="w-3 h-3 shrink-0" />
                    <span>
                      {language === 'ha' ? 'Lissafin Lot Size' : 'Lot Size Calc'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={thinking}
                    onClick={() =>
                      void sendDeepThinkPrompt(
                        language === 'ha'
                          ? 'Yaya ake shiga VIP Channel da Usy FX Academy?'
                          : 'How do I join VIP Channels and Usy FX Academy courses?',
                      )
                    }
                    className="min-h-[32px] px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Crown className="w-3 h-3 text-amber-500 shrink-0" />
                    <span>
                      {language === 'ha' ? 'Shiga VIP & Academy' : 'VIP & Academy'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={thinking}
                    onClick={() =>
                      void sendDeepThinkPrompt(
                        language === 'ha'
                          ? 'Yaya ake saka kuɗi a Wallet da biyan kuɗin wuta ko Data?'
                          : 'How do I fund my Wallet and buy Data or Bills?',
                      )
                    }
                    className="min-h-[32px] px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Wallet className="w-3 h-3 text-emerald-600 shrink-0" />
                    <span>
                      {language === 'ha' ? 'Saka Kuɗi a Wallet' : 'Wallet Guide'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={thinking}
                    onClick={() =>
                      void sendDeepThinkPrompt(
                        language === 'ha'
                          ? 'Koyar da ni menene Pip, Stop Loss, da 1% Risk Management a Forex.'
                          : 'Teach me what Pip, Stop Loss, and 1% Risk Management mean in Forex.',
                      )
                    }
                    className="min-h-[32px] px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3 h-3 text-emerald-600 shrink-0" />
                    <span>
                      {language === 'ha' ? 'Pips & Stop Loss' : 'Pips & Risk'}
                    </span>
                  </button>
                </div>

                {lotCalcOpen && (
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex flex-wrap items-end gap-2">
                    <div className="w-24">
                      <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        Balance ($)
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="any"
                        value={lotBalance}
                        onChange={(e) => setLotBalance(e.target.value)}
                        className="w-full min-h-[32px] px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="w-20">
                      <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        Risk (%)
                      </label>
                      <input
                        type="number"
                        min="0.1"
                        max="100"
                        step="any"
                        value={lotRiskPct}
                        onChange={(e) => setLotRiskPct(e.target.value)}
                        className="w-full min-h-[32px] px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="w-20">
                      <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        SL (Pips)
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="any"
                        value={lotSlPips}
                        onChange={(e) => setLotSlPips(e.target.value)}
                        className="w-full min-h-[32px] px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleBotComputeLotSize}
                      className="min-h-[32px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      {language === 'ha' ? 'Lissafa' : 'Calculate'}
                    </button>
                  </div>
                )}
              </div>
            )}
          <form
            onSubmit={handleSend}
            className="p-2.5 sm:p-3 flex items-center gap-1.5 sm:gap-2"
          >
            {activeConversation.kind === 'deep_think' && (
              <BrainCircuit
                className="w-5 h-5 text-emerald-600 shrink-0 hidden sm:block ml-1"
                aria-hidden="true"
              />
            )}
            {activeConversation.kind !== 'deep_think' && (
              <button
                type="button"
                onClick={() => setAttachMenuOpen((prev) => !prev)}
                disabled={processingMedia}
                aria-label={t.attachMediaBtn}
                title={
                  activeConversation.kind === 'channel'
                    ? t.channelVideoLimitHint
                    : t.attachMediaBtn
                }
                aria-expanded={attachMenuOpen}
                className={`min-h-[44px] min-w-[44px] rounded-full transition-colors inline-flex items-center justify-center shrink-0 disabled:opacity-40 ${
                  attachMenuOpen || pendingAttachment
                    ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100/90 dark:bg-slate-800/90 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60'
                }`}
              >
                <ImagePlus className="w-5 h-5" />
              </button>
            )}
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                activeConversation.kind === 'deep_think'
                  ? t.askDeepThinkPlaceholder
                  : activeConversation.kind === 'channel'
                    ? t.broadcastPlaceholder
                    : t.writeMessagePlaceholder
              }
              aria-label={t.writeMessagePlaceholder}
              className="flex-1 min-w-0 min-h-[44px] px-4 rounded-2xl bg-slate-100/90 dark:bg-slate-800/85 border border-transparent focus:border-emerald-500/40 focus:bg-white dark:focus:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 transition-all"
            />
            {activeConversation.kind !== 'deep_think' && !pendingAttachment && (
              <button
                type="button"
                onClick={() => void startVoiceRecording()}
                disabled={processingMedia}
                aria-label={t.voiceMicLabel}
                title={t.voiceMicLabel}
                className="min-h-[44px] min-w-[44px] rounded-full bg-slate-100/90 dark:bg-slate-800/90 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 disabled:opacity-40 transition-colors inline-flex items-center justify-center shrink-0"
              >
                <Mic className="w-5 h-5" />
              </button>
            )}
            <button
              type="submit"
              disabled={
                (!input.trim() && !pendingAttachment) ||
                (activeConversation.kind === 'deep_think' && thinking) ||
                processingMedia
              }
              aria-label={t.send}
              className="min-h-[44px] min-w-[44px] px-3.5 sm:px-4 rounded-full bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs shadow-emerald-600/20 disabled:opacity-40 disabled:pointer-events-none transition-all inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {activeConversation.kind === 'deep_think' && thinking ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span className="hidden sm:inline text-sm font-medium">
                {t.send}
              </span>
            </button>
          </form>
          </div>
        )}
      </div>

      {activeConversation.kind === 'dm' && activePeer && (
        <LiveChatLocationModal
          isOpen={liveMapModalOpen}
          peer={activePeer}
          currentUser={currentUser}
          partnerLocation={partnerLiveLocation}
          myLocation={myLiveLocation}
          isSharingWithPeer={liveShareSession?.peerId === activePeer.id}
          isStartingShare={liveShareStartingPeerId === activePeer.id}
          geoError={liveShareGeoError}
          language={language}
          t={t}
          onClose={() => setLiveMapModalOpen(false)}
          onStartSharing={(dur) => {
            void onStartLiveShare(activePeer.id, activePeer.name, dur);
          }}
          onStopSharing={() => {
            void onStopLiveShare();
          }}
          onRefreshGps={() => {
            void onRefreshLiveShare();
          }}
        />
      )}
    </section>
  );
}
