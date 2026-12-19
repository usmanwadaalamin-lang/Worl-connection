import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BellRing,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  Gift,
  Hand,
  Headphones,
  LineChart,
  Loader2,
  Megaphone,
  Mic,
  MicOff,
  NotebookPen,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ChannelRoom, GroupRoom, UserProfile, VerifiedBadgeItem } from '../types/social';
import { Language } from '../lib/i18n';
import {
  ArenaTabId,
  AudioSpaceClip,
  buildUserReferralCode,
  buildUserReferralLink,
  createAudioSpace,
  EconomicCalendarEvent,
  fetchAudioSpaces,
  fetchGrowthHubState,
  fetchMarketPulse,
  getArenaRankInfo,
  getTodayDateStr,
  getYesterdayDateStr,
  LeaderboardEntry,
  LiveAudioSpace,
  loadNewsAlerts,
  loadPracticeJournal,
  loadUserArenaProgress,
  MarketNewsItem,
  MarketTickerItem,
  performAudioSpaceAction,
  pickQuizRound,
  PracticeEmotion,
  PracticeJournalEntry,
  PracticeOutcome,
  QuizQuestion,
  redeemReferralReward,
  ReferralHubState,
  saveJournalEntryOnServer,
  saveNewsAlerts,
  savePracticeJournal,
  saveUserArenaProgress,
  syncLeaderboardStats,
  updateAdminRedemptionStatus,
  AdminReferralsOverview,
  deleteJournalEntryOnServer,
  fetchAdminReferralsOverview,
  UserArenaProgress,
} from '../lib/growthHub';
import { auth } from '../lib/firebase';
import { extractReadableError, queryDeepThink } from '../lib/thinkApi';
import { copyTextToClipboard, shareOrCopyInviteLink } from '../lib/inviteLinks';
import { publishFirestoreChannelPost, sendFirestoreGroupMessage } from '../lib/firestoreSocial';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';
import { EducationalDisclaimer } from './EducationalDisclaimer';
import { PropChallengePanel } from './PropChallengePanel';

interface UsyFxArenaViewProps {
  currentUser: UserProfile;
  users: UserProfile[];
  channels: ChannelRoom[];
  groups: GroupRoom[];
  verifiedBadges: Record<string, VerifiedBadgeItem>;
  isAdmin?: boolean;
  language: Language;
  activeSubTab: ArenaTabId;
  onSubTabChange: (tab: ArenaTabId) => void;
  onBack?: () => void;
  onShowToast: (msg: string) => void;
}

const PAIRS_LIST = ['EUR/USD', 'XAU/USD', 'GBP/USD', 'USD/JPY', 'USD/NGN', 'BTC/USD', 'GBP/JPY'];
const SESSIONS_LIST: PracticeJournalEntry['session'][] = ['London', 'New York', 'Overlap', 'Asian'];
const EMOTIONS_LIST: PracticeEmotion[] = ['Calm', 'Disciplined', 'Confident', 'Impatient', 'FOMO'];

export const UsyFxArenaView: React.FC<UsyFxArenaViewProps> = ({
  currentUser,
  users,
  channels,
  groups,
  verifiedBadges,
  isAdmin = false,
  language,
  activeSubTab,
  onSubTabChange,
  onBack,
  onShowToast,
}) => {
  const isHa = language === 'ha';

  // ---- Shared Arena XP / Streak / Sync ----
  const [progress, setProgress] = useState<UserArenaProgress>(() =>
    loadUserArenaProgress(currentUser.id),
  );
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [referrals, setReferrals] = useState<ReferralHubState>({
    invites: [],
    inviteCount: 0,
    totalEarnedNgn: 0,
    totalRedeemedNgn: 0,
    availableRewardNgn: 0,
    redemptions: [],
    wasReferred: false,
    referredByUid: null,
  });
  const [journalEntries, setJournalEntries] = useState<PracticeJournalEntry[]>(() =>
    loadPracticeJournal(currentUser.id),
  );

  useEffect(() => {
    setProgress(loadUserArenaProgress(currentUser.id));
    setJournalEntries(loadPracticeJournal(currentUser.id));
    setNewsAlertIds(loadNewsAlerts(currentUser.id));
  }, [currentUser.id]);

  const syncStatsToServer = useCallback(
    async (nextProg: UserArenaProgress, jCount: number) => {
      try {
        const list = await syncLeaderboardStats({
          uid: currentUser.id,
          name: currentUser.name,
          handle: currentUser.handle,
          avatarUrl: currentUser.avatarUrl,
          verified: Boolean(verifiedBadges[currentUser.id]),
          xp: nextProg.xp,
          streakDays: nextProg.streakDays,
          quizzesPassed: nextProg.quizzesCompleted,
          journalCount: jCount,
        });
        if (list.length > 0) setLeaderboard(list);
      } catch {
        // Non-blocking background sync
      }
    },
    [
      currentUser.id,
      currentUser.name,
      currentUser.handle,
      currentUser.avatarUrl,
      verifiedBadges,
    ],
  );

  const loadHub = useCallback(async () => {
    try {
      const data = await fetchGrowthHubState(currentUser.id);
      setLeaderboard(data.leaderboard);
      setReferrals(data.referrals);
      if (Array.isArray(data.journal) && data.journal.length > 0) {
        setJournalEntries((prev) => {
          const seen = new Set(data.journal.map((j) => j.id));
          const merged = [...data.journal, ...prev.filter((j) => !seen.has(j.id))].sort(
            (a, b) => b.createdAtMs - a.createdAtMs,
          );
          savePracticeJournal(currentUser.id, merged);
          return merged;
        });
      }
    } catch {
      // Ignore transient errors
    }
  }, [currentUser.id]);

  useEffect(() => {
    void loadHub();
    void syncStatsToServer(progress, journalEntries.length);
  }, [currentUser.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const awardXp = useCallback(
    (deltaXp: number, mutator?: (prev: UserArenaProgress) => Partial<UserArenaProgress>) => {
      setProgress((prev) => {
        const extra = mutator ? mutator(prev) : {};
        const next: UserArenaProgress = {
          ...prev,
          ...extra,
          xp: Math.max(0, prev.xp + deltaXp),
        };
        saveUserArenaProgress(currentUser.id, next);
        void syncStatsToServer(next, journalEntries.length);
        return next;
      });
    },
    [currentUser.id, journalEntries.length, syncStatsToServer],
  );

  const todayStr = getTodayDateStr();
  const checkedInToday = progress.lastCheckInDate === todayStr;

  const handleDailyCheckIn = () => {
    if (checkedInToday) return;
    const yesterday = getYesterdayDateStr();
    const nextStreak =
      progress.lastCheckInDate === yesterday ? progress.streakDays + 1 : 1;
    awardXp(25, () => ({
      streakDays: nextStreak,
      lastCheckInDate: todayStr,
    }));
    onShowToast(
      isHa
        ? `An ba ka +25 XP! Streak ɗinka na yanzu: kwana ${nextStreak}.`
        : `+25 XP claimed! Current streak: ${nextStreak} day(s).`,
    );
  };

  // =========================================================================
  // 1. QUIZ & LEADERBOARD STATE
  // =========================================================================
  const [quizRoundSeed, setQuizRoundSeed] = useState(0);
  const quizQuestions: QuizQuestion[] = useMemo(
    () => pickQuizRound(quizRoundSeed, 5),
    [quizRoundSeed],
  );
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [roundCorrectCount, setRoundCorrectCount] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);

  const currentQuestion = quizQuestions[quizIndex];

  const handleAnswerQuiz = (optIndex: number) => {
    if (selectedOption !== null || !currentQuestion) return;
    setSelectedOption(optIndex);
    if (optIndex === currentQuestion.correctIndex) {
      setRoundCorrectCount((c) => c + 1);
      awardXp(20);
    }
  };

  const handleNextQuestion = () => {
    if (quizIndex + 1 < quizQuestions.length) {
      setQuizIndex((i) => i + 1);
      setSelectedOption(null);
      return;
    }
    const pct = Math.round((roundCorrectCount / quizQuestions.length) * 100);
    const bonus = pct >= 80 ? 50 : 10;
    awardXp(bonus, (prev) => ({
      quizzesCompleted: prev.quizzesCompleted + 1,
      bestQuizScorePct: Math.max(prev.bestQuizScorePct, pct),
    }));
    setQuizFinished(true);
    onShowToast(
      isHa
        ? `Ka gama zagaye! Maki ${pct}% (+${bonus} bonus XP)`
        : `Round complete! Score ${pct}% (+${bonus} bonus XP)`,
    );
  };

  const handleRestartQuiz = () => {
    setQuizRoundSeed((s) => s + 1);
    setQuizIndex(0);
    setSelectedOption(null);
    setRoundCorrectCount(0);
    setQuizFinished(false);
  };

  const mergedLeaderboard = useMemo(() => {
    const map = new Map<string, LeaderboardEntry>();
    for (const row of leaderboard) {
      map.set(row.uid, row);
    }
    // Ensure current user always appears accurately
    map.set(currentUser.id, {
      uid: currentUser.id,
      name: currentUser.name,
      handle: currentUser.handle,
      avatarUrl: currentUser.avatarUrl,
      verified: Boolean(verifiedBadges[currentUser.id]),
      xp: progress.xp,
      streakDays: progress.streakDays,
      quizzesPassed: progress.quizzesCompleted,
      journalCount: journalEntries.length,
      referralsCount: referrals.inviteCount,
      updatedAtMs: Date.now(),
    });
    return Array.from(map.values()).sort(
      (a, b) => b.xp - a.xp || b.streakDays - a.streakDays,
    );
  }, [
    leaderboard,
    currentUser,
    verifiedBadges,
    progress,
    journalEntries.length,
    referrals.inviteCount,
  ]);

  // =========================================================================
  // 2. MARKET PULSE, LIVE BREAKING NEWS & ECONOMIC CALENDAR STATE
  // =========================================================================
  const [marketTickers, setMarketTickers] = useState<MarketTickerItem[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<EconomicCalendarEvent[]>([]);
  const [marketNews, setMarketNews] = useState<MarketNewsItem[]>([]);
  const [marketSourceNote, setMarketSourceNote] = useState('');
  const [marketLoading, setMarketLoading] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [newsAlertIds, setNewsAlertIds] = useState<string[]>(() =>
    loadNewsAlerts(currentUser.id),
  );
  const [explainingEventId, setExplainingEventId] = useState<string | null>(null);
  const [eventAiText, setEventAiText] = useState<Record<string, string>>({});
  const [explainingNewsId, setExplainingNewsId] = useState<string | null>(null);
  const [newsAiText, setNewsAiText] = useState<Record<string, string>>({});
  const [newsCategoryFilter, setNewsCategoryFilter] = useState<
    'All' | MarketNewsItem['category']
  >('All');
  const [calCurrencyFilter, setCalCurrencyFilter] = useState<string>('ALL');
  const [calImpactFilter, setCalImpactFilter] = useState<'ALL' | 'High' | 'Medium' | 'Low'>('ALL');

  const refreshMarket = useCallback(
    async (forceRefresh = false) => {
      setMarketLoading(true);
      setMarketError(null);
      try {
        const data = await fetchMarketPulse(forceRefresh);
        setMarketTickers(data.tickers);
        setCalendarEvents(data.events);
        setMarketNews(data.newsFeed);
        setMarketSourceNote(data.sourceNote);
      } catch (err) {
        setMarketError(
          extractReadableError(
            err,
            isHa ? 'Ba a iya ɗauko farashin kasuwa ba.' : 'Unable to load market feed.',
          ),
        );
      } finally {
        setMarketLoading(false);
      }
    },
    [isHa],
  );

  useEffect(() => {
    if (activeSubTab === 'market' && marketTickers.length === 0 && !marketLoading) {
      void refreshMarket(false);
    }
  }, [activeSubTab, marketTickers.length, marketLoading, refreshMarket]);

  const toggleNewsAlert = (event: EconomicCalendarEvent) => {
    const exists = newsAlertIds.includes(event.id);
    const next = exists
      ? newsAlertIds.filter((id) => id !== event.id)
      : [...newsAlertIds, event.id];
    setNewsAlertIds(next);
    saveNewsAlerts(currentUser.id, next);
    onShowToast(
      exists
        ? isHa
          ? 'An cire tunatarwa.'
          : 'Reminder removed.'
        : isHa
          ? `An saita tunatarwa don ${event.titleHa}`
          : `Reminder set for ${event.titleEn}`,
    );
  };

  const handleExplainEventWithAi = async (event: EconomicCalendarEvent) => {
    if (explainingEventId) return;
    setExplainingEventId(event.id);
    try {
      const prompt = isHa
        ? `Fassara wannan labarin kasuwar duniya cikin Hausa mai sauƙin fahimta ga ɗalibin Forex: "${event.titleHa} (${event.titleEn})". Bayyana me yake auna, waɗanne kuɗaɗe yake motsawa (kamar USD, NGN, Gold, EUR), da abin da mai koyo zai kula da shi wajen risk management.`
        : `Explain this economic event clearly for a Forex student: "${event.titleEn}". Cover what it measures, which pairs typically react, and key risk-management lessons.`;
      const res = await queryDeepThink({ mode: 'market_explain', prompt });
      setEventAiText((prev) => ({ ...prev, [event.id]: res.answer }));
    } catch (err) {
      onShowToast(extractReadableError(err));
    } finally {
      setExplainingEventId(null);
    }
  };

  const handleExplainNewsWithAi = async (item: MarketNewsItem) => {
    if (explainingNewsId) return;
    setExplainingNewsId(item.id);
    try {
      const prompt = isHa
        ? `Fassara wannan sabon labarin kasuwar duniya cikin Hausa mai sauƙin fahimta ga mai cinikin Forex/Crypto: "${item.title}" (Source: ${item.source}). Bayyana me labarin ke nufi da waɗanne kuɗaɗe (USD, NGN, EUR, Gold ko Crypto) zai iya shafa.`
        : `Summarize what this breaking market news means for Forex/Crypto traders and which assets it could affect: "${item.title}" (Source: ${item.source}).`;
      const res = await queryDeepThink({ mode: 'market_explain', prompt });
      setNewsAiText((prev) => ({ ...prev, [item.id]: res.answer }));
    } catch (err) {
      onShowToast(extractReadableError(err));
    } finally {
      setExplainingNewsId(null);
    }
  };

  // =========================================================================
  // 3. LIVE AUDIO SPACES (Dandalin Murya)
  // =========================================================================
  const [spaces, setSpaces] = useState<LiveAudioSpace[]>([]);
  const [spacesLoading, setSpacesLoading] = useState(false);
  const [activeSpaceId, setActiveSpaceId] = useState<string | null>(null);
  const [createSpaceOpen, setCreateSpaceOpen] = useState(false);
  const [spaceTitle, setSpaceTitle] = useState('');
  const [spaceTopic, setSpaceTopic] = useState('');
  const [spaceCategory, setSpaceCategory] = useState<LiveAudioSpace['category']>('Forex Class');
  const [spaceLang, setSpaceLang] = useState<LiveAudioSpace['language']>('bilingual');
  const [creatingSpace, setCreatingSpace] = useState(false);
  const [spaceChatInput, setSpaceChatInput] = useState('');
  const [sendingSpaceChat, setSendingSpaceChat] = useState(false);
  const [spaceRecording, setSpaceRecording] = useState(false);
  const [spaceRecordSec, setSpaceRecordSec] = useState(0);
  const [sendingClip, setSendingClip] = useState(false);
  const [autoPlayAudio, setAutoPlayAudio] = useState(true);
  const [playingClipId, setPlayingClipId] = useState<string | null>(null);
  const [announceRoomTarget, setAnnounceRoomTarget] = useState('');
  const [announcingSpace, setAnnouncingSpace] = useState(false);

  const spaceMediaRecRef = useRef<MediaRecorder | null>(null);
  const spaceStreamRef = useRef<MediaStream | null>(null);
  const spaceChunksRef = useRef<BlobPart[]>([]);
  const spaceTimerRef = useRef<number | null>(null);
  const spaceStartMsRef = useRef<number>(0);
  const playedClipIdsRef = useRef<Set<string>>(new Set());
  const spaceAudioElRef = useRef<HTMLAudioElement | null>(null);

  const refreshSpaces = useCallback(async (quiet = false) => {
    if (!quiet) setSpacesLoading(true);
    try {
      const list = await fetchAudioSpaces();
      setSpaces(list);
    } catch {
      // Non-fatal
    } finally {
      if (!quiet) setSpacesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeSubTab !== 'spaces') return;
    void refreshSpaces(false);
    const id = window.setInterval(() => {
      void refreshSpaces(true);
    }, 5000);
    return () => window.clearInterval(id);
  }, [activeSubTab, refreshSpaces]);

  const activeSpace = useMemo(
    () => spaces.find((s) => s.id === activeSpaceId) ?? null,
    [spaces, activeSpaceId],
  );

  // Cleanup mic on unmount
  useEffect(() => {
    return () => {
      if (spaceTimerRef.current) window.clearInterval(spaceTimerRef.current);
      if (spaceStreamRef.current) {
        spaceStreamRef.current.getTracks().forEach((tr) => tr.stop());
      }
      if (spaceAudioElRef.current) {
        spaceAudioElRef.current.pause();
      }
    };
  }, []);

  // Auto-play newly arrived audio clips from speakers in the active space
  useEffect(() => {
    if (!activeSpace || !autoPlayAudio) return;
    const latest = activeSpace.clips[activeSpace.clips.length - 1];
    if (!latest || playedClipIdsRef.current.has(latest.id)) return;
    // Skip replaying our own just-sent clip immediately
    if (latest.speakerUid === currentUser.id) {
      playedClipIdsRef.current.add(latest.id);
      return;
    }
    playedClipIdsRef.current.add(latest.id);
    playSpaceClip(latest);
  }, [activeSpace, autoPlayAudio, currentUser.id]);

  const playSpaceClip = (clip: AudioSpaceClip) => {
    try {
      if (spaceAudioElRef.current) {
        spaceAudioElRef.current.pause();
      }
      const audio = new Audio(clip.audioData);
      spaceAudioElRef.current = audio;
      setPlayingClipId(clip.id);
      audio.onended = () => setPlayingClipId(null);
      audio.onerror = () => setPlayingClipId(null);
      void audio.play().catch(() => setPlayingClipId(null));
    } catch {
      setPlayingClipId(null);
    }
  };

  const handleCreateSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (spaceTitle.trim().length < 3 || creatingSpace) return;
    setCreatingSpace(true);
    try {
      const created = await createAudioSpace({
        hostUid: currentUser.id,
        hostName: currentUser.name,
        hostHandle: currentUser.handle,
        hostAvatarUrl: currentUser.avatarUrl,
        title: spaceTitle.trim(),
        topic: spaceTopic.trim(),
        category: spaceCategory,
        language: spaceLang,
      });
      setSpaces((prev) => [created, ...prev]);
      setActiveSpaceId(created.id);
      setCreateSpaceOpen(false);
      setSpaceTitle('');
      setSpaceTopic('');
      awardXp(25);
      onShowToast(
        isHa
          ? 'An buɗe Live Audio Space! (+25 XP)'
          : 'Live Audio Space started! (+25 XP)',
      );
    } catch (err) {
      onShowToast(extractReadableError(err));
    } finally {
      setCreatingSpace(false);
    }
  };

  const runSpaceAction = async (
    spaceId: string,
    action: Parameters<typeof performAudioSpaceAction>[0]['action'],
    extra: Partial<Parameters<typeof performAudioSpaceAction>[0]> = {},
  ) => {
    try {
      const updated = await performAudioSpaceAction({
        spaceId,
        action,
        actorUid: currentUser.id,
        actorName: currentUser.name,
        actorHandle: currentUser.handle,
        actorAvatarUrl: currentUser.avatarUrl,
        ...extra,
      });
      setSpaces((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      return updated;
    } catch (err) {
      onShowToast(extractReadableError(err));
      return null;
    }
  };

  const handleJoinSpace = async (sp: LiveAudioSpace) => {
    setActiveSpaceId(sp.id);
    // Mark existing clips as already played so we don't blast old history on join
    sp.clips.forEach((c) => playedClipIdsRef.current.add(c.id));
    await runSpaceAction(sp.id, 'join');
  };

  const stopSpaceHardware = () => {
    if (spaceTimerRef.current) {
      window.clearInterval(spaceTimerRef.current);
      spaceTimerRef.current = null;
    }
    if (spaceStreamRef.current) {
      spaceStreamRef.current.getTracks().forEach((tr) => tr.stop());
      spaceStreamRef.current = null;
    }
    spaceMediaRecRef.current = null;
  };

  const finishSpaceVoiceBroadcast = () => {
    const rec = spaceMediaRecRef.current;
    if (!rec || rec.state === 'inactive' || !activeSpace) {
      stopSpaceHardware();
      setSpaceRecording(false);
      return;
    }
    const durationSec = Math.max(1, Math.round((Date.now() - spaceStartMsRef.current) / 1000));
    const mime = rec.mimeType || 'audio/webm';
    const targetSpaceId = activeSpace.id;

    rec.onstop = () => {
      const chunks = [...spaceChunksRef.current];
      spaceChunksRef.current = [];
      stopSpaceHardware();
      setSpaceRecording(false);
      setSpaceRecordSec(0);
      const blob = new Blob(chunks, { type: mime });
      if (blob.size === 0) return;

      const reader = new FileReader();
      reader.onloadend = async () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (!result.startsWith('data:audio/') || result.length > 350000) {
          onShowToast(
            isHa
              ? 'Muryar ta yi nauyi ko ba a iya karanta ta ba.'
              : 'Voice segment too large or unreadable.',
          );
          return;
        }
        setSendingClip(true);
        const updated = await runSpaceAction(targetSpaceId, 'speak_clip', {
          audioData: result,
          durationSec,
        });
        setSendingClip(false);
        if (updated) {
          awardXp(10);
        }
      };
      reader.readAsDataURL(blob);
    };

    rec.stop();
  };

  const startSpaceVoiceBroadcast = async () => {
    if (spaceRecording || !activeSpace) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      spaceStreamRef.current = stream;
      const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(
        (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m),
      );
      const rec = preferred
        ? new MediaRecorder(stream, { mimeType: preferred, audioBitsPerSecond: 16000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 16000 });
      spaceChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) spaceChunksRef.current.push(ev.data);
      };
      spaceMediaRecRef.current = rec;
      spaceStartMsRef.current = Date.now();
      setSpaceRecordSec(0);
      setSpaceRecording(true);
      rec.start(250);
      spaceTimerRef.current = window.setInterval(() => {
        const sec = Math.floor((Date.now() - spaceStartMsRef.current) / 1000);
        setSpaceRecordSec(sec);
        if (sec >= 42) {
          finishSpaceVoiceBroadcast();
        }
      }, 400);
    } catch {
      stopSpaceHardware();
      setSpaceRecording(false);
      onShowToast(
        isHa
          ? 'Ba a ba da izinin Microphone ba. Duba settings na browser.'
          : 'Microphone permission required to speak live.',
      );
    }
  };

  const handleAnnounceSpaceToRoom = async () => {
    if (!activeSpace || !announceRoomTarget || announcingSpace) return;
    const [kind, roomId] = announceRoomTarget.split(':');
    if (!kind || !roomId) return;
    setAnnouncingSpace(true);
    try {
      const announceText = isHa
        ? `🎙️ LIVE AUDIO SPACE YANZU!\n"${activeSpace.title}"\nMai Gabatarwa: ${activeSpace.hostName}\n${activeSpace.topic}\n\nShiga sashen USY FX Arena -> Audio Spaces don sauraro ko ɗaga hannu kai tsaye!`
        : `🎙️ LIVE AUDIO SPACE NOW!\n"${activeSpace.title}"\nHost: ${activeSpace.hostName}\n${activeSpace.topic}\n\nOpen USY FX Arena -> Audio Spaces to listen or raise your hand live!`;
      if (kind === 'channel') {
        const ch = channels.find((c) => c.id === roomId);
        if (ch) {
          await publishFirestoreChannelPost({
            channelId: ch.id,
            authorId: currentUser.id,
            authorName: currentUser.name,
            text: announceText,
            knownChannelMeta: {
              isVip: Boolean(ch.isVip),
              creatorId: ch.creatorId,
              vipMemberIds: ch.vipMemberIds,
              messageSeq: ch.messageSeq,
            },
          });
        }
      } else if (kind === 'group') {
        const gr = groups.find((g) => g.id === roomId);
        if (gr) {
          await sendFirestoreGroupMessage({
            groupId: gr.id,
            senderId: currentUser.id,
            senderName: currentUser.name,
            text: announceText,
          });
        }
      }
      onShowToast(isHa ? 'An tura sanarwar Live Space!' : 'Live Space announced!');
      setAnnounceRoomTarget('');
    } catch (err) {
      onShowToast(extractReadableError(err));
    } finally {
      setAnnouncingSpace(false);
    }
  };

  // =========================================================================
  // 4. REFERRAL & REWARDS STATE
  // =========================================================================
  const referralCode = useMemo(() => buildUserReferralCode(currentUser.id), [currentUser.id]);
  const referralLink = useMemo(() => buildUserReferralLink(currentUser.id), [currentUser.id]);
  const [refCopied, setRefCopied] = useState(false);
  const [redeemTier, setRedeemTier] = useState<'bronze' | 'silver' | 'gold' | null>(null);
  const [redeemDest, setRedeemDest] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  // Admin Referral & Payouts Tracker State
  const [adminReferrals, setAdminReferrals] = useState<AdminReferralsOverview | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [updatingRedemptionId, setUpdatingRedemptionId] = useState<string | null>(null);

  const loadAdminReferrals = useCallback(async () => {
    if (!isAdmin) return;
    setAdminLoading(true);
    setAdminError('');
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Authentication required.');
      const data = await fetchAdminReferralsOverview(token);
      setAdminReferrals(data);
    } catch (err) {
      setAdminError(extractReadableError(err));
    } finally {
      setAdminLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin && activeSubTab === 'referral') {
      void loadAdminReferrals();
    }
  }, [isAdmin, activeSubTab, loadAdminReferrals]);

  const handleToggleAdminPaid = async (
    redemptionId: string,
    currentStatus: 'recorded' | 'fulfilled',
  ) => {
    if (!isAdmin || updatingRedemptionId) return;
    setUpdatingRedemptionId(redemptionId);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Authentication required.');
      const nextStatus = currentStatus === 'fulfilled' ? 'recorded' : 'fulfilled';
      await updateAdminRedemptionStatus({ idToken: token, redemptionId, status: nextStatus });
      await loadAdminReferrals();
      onShowToast(
        nextStatus === 'fulfilled'
          ? isHa
            ? 'An sa alamar An Biya!'
            : 'Marked as Paid!'
          : isHa
            ? 'An mayar Pending.'
            : 'Marked as Pending.',
      );
    } catch (err) {
      onShowToast(extractReadableError(err));
    } finally {
      setUpdatingRedemptionId(null);
    }
  };

  const handleCopyReferral = async () => {
    const ok = await copyTextToClipboard(referralLink);
    if (ok) {
      setRefCopied(true);
      onShowToast(isHa ? 'An kwafi Referral Link!' : 'Referral link copied!');
      window.setTimeout(() => setRefCopied(false), 2000);
    }
  };

  const handleShareReferral = async () => {
    const text = isHa
      ? `Shigo USY FX Academy & Community ka koyi ilimin Forex a Hausa/English kuma ka sayi data mai sauƙi. Yi amfani da link ɗina ka samu bonus XP:`
      : `Join me on USY FX Academy & Community to learn Forex responsibly and enjoy fast VTU data & AI tools:`;
    const res = await shareOrCopyInviteLink({
      title: 'USY FX Academy & Community',
      text,
      url: referralLink,
    });
    if (res === 'copied') {
      onShowToast(isHa ? 'An kwafi link ɗin gayyata!' : 'Invite link copied!');
    }
  };

  const handleRedeemTier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemTier || !redeemDest.trim() || redeeming) return;
    setRedeeming(true);
    try {
      await redeemReferralReward({
        uid: currentUser.id,
        userName: currentUser.name,
        tierId: redeemTier,
        destination: redeemDest.trim(),
      });
      setRedeemTier(null);
      setRedeemDest('');
      await loadHub();
      if (isAdmin) {
        void loadAdminReferrals();
      }
      onShowToast(
        isHa
          ? 'An karɓi buƙatar ladanka! Za a tura maka nan ba da jimawa ba.'
          : 'Reward claim recorded! Our team will process it shortly.',
      );
    } catch (err) {
      onShowToast(extractReadableError(err));
    } finally {
      setRedeeming(false);
    }
  };

  // =========================================================================
  // 5. LIVE & REAL TRADE JOURNAL STATE
  // =========================================================================
  const [jPair, setJPair] = useState('EUR/USD');
  const [jAccountType, setJAccountType] = useState<'live' | 'demo'>('live');
  const [jDirection, setJDirection] = useState<'buy' | 'sell' | 'buy_demo' | 'sell_demo'>('buy');
  const [jSession, setJSession] = useState<PracticeJournalEntry['session']>('London');
  const [jRiskPct, setJRiskPct] = useState('1');
  const [jRrRatio, setJRrRatio] = useState('2');
  const [jPnlLabel, setJPnlLabel] = useState('');
  const [jOutcome, setJOutcome] = useState<PracticeOutcome>('win');
  const [jEmotion, setJEmotion] = useState<PracticeEmotion>('Disciplined');
  const [jReason, setJReason] = useState('');
  const [jLesson, setJLesson] = useState('');
  const [jFilter, setJFilter] = useState<'all' | PracticeOutcome>('all');
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachFeedback, setCoachFeedback] = useState<string | null>(null);

  const handleAddJournalEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!jReason.trim() && !jLesson.trim()) {
      onShowToast(
        isHa
          ? 'Rubuta dalilin shiga cinikin ko darasin da aka koya.'
          : 'Write your trade setup reason or lesson learned.',
      );
      return;
    }
    const entry: PracticeJournalEntry = {
      id: `jr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      pair: jPair,
      accountType: jAccountType,
      direction: jDirection,
      session: jSession,
      riskPct: Math.max(0.1, Math.min(100, Number(jRiskPct) || 1)),
      rrRatio: Math.max(0.2, Math.min(50, Number(jRrRatio) || 1.5)),
      pnlLabel: jPnlLabel.trim().slice(0, 40) || undefined,
      outcome: jOutcome,
      emotion: jEmotion,
      setupReason: jReason.trim().slice(0, 300),
      lessonLearned: jLesson.trim().slice(0, 350),
      createdAtMs: Date.now(),
    };
    const next = [entry, ...journalEntries];
    setJournalEntries(next);
    savePracticeJournal(currentUser.id, next);
    void saveJournalEntryOnServer({ uid: currentUser.id, entry });
    setJReason('');
    setJLesson('');
    setJPnlLabel('');
    awardXp(30);
    onShowToast(isHa ? 'An adana a Trade Journal (+30 XP)!' : 'Saved to Trade Journal (+30 XP)!');
  };

  const handleDeleteJournalEntry = (id: string) => {
    const next = journalEntries.filter((j) => j.id !== id);
    setJournalEntries(next);
    savePracticeJournal(currentUser.id, next);
    void deleteJournalEntryOnServer({ uid: currentUser.id, entryId: id });
  };

  const journalStats = useMemo(() => {
    const decided = journalEntries.filter((j) => j.outcome === 'win' || j.outcome === 'loss');
    const wins = decided.filter((j) => j.outcome === 'win').length;
    const winRate = decided.length > 0 ? Math.round((wins / decided.length) * 100) : 0;
    const avgRr =
      journalEntries.length > 0
        ? (
            journalEntries.reduce((s, j) => s + j.rrRatio, 0) / journalEntries.length
          ).toFixed(1)
        : '0.0';
    const avgRisk =
      journalEntries.length > 0
        ? (
            journalEntries.reduce((s, j) => s + j.riskPct, 0) / journalEntries.length
          ).toFixed(1)
        : '0.0';
    return {
      total: journalEntries.length,
      winRate,
      avgRr,
      avgRisk,
    };
  }, [journalEntries]);

  const handleAskJournalCoach = async () => {
    if (journalEntries.length === 0 || coachLoading) return;
    setCoachLoading(true);
    try {
      const sample = journalEntries
        .slice(0, 8)
        .map(
          (j, idx) =>
            `${idx + 1}. ${j.pair} [${j.accountType === 'demo' ? 'Demo' : 'Live'}] (${j.direction}, ${j.session}) | Risk ${j.riskPct}% | R:R 1:${j.rrRatio}${j.pnlLabel ? ` | P&L ${j.pnlLabel}` : ''} | Outcome: ${j.outcome} | Emotion: ${j.emotion} | Setup: ${j.setupReason} | Lesson: ${j.lessonLearned}`,
        )
        .join('\n');
      const prompt = isHa
        ? `Duba wannan Trade Journal na trader ka ba da shawarar ilimi cikin Hausa mai ƙarfafawa game da kula da risk, lokacin shiga kasuwa, da tunanin trader:\n\nStats: Total ${journalStats.total}, Win rate ${journalStats.winRate}%, Avg Risk ${journalStats.avgRisk}%, Avg R:R 1:${journalStats.avgRr}\n\nRecent Entries:\n${sample}`
        : `Review this trader's Trade Journal and provide supportive educational coaching on risk management, session focus, and trading psychology:\n\nStats: Total ${journalStats.total}, Win rate ${journalStats.winRate}%, Avg Risk ${journalStats.avgRisk}%, Avg R:R 1:${journalStats.avgRr}\n\nRecent Entries:\n${sample}`;
      const res = await queryDeepThink({ mode: 'journal_coach', prompt });
      setCoachFeedback(res.answer);
    } catch (err) {
      onShowToast(extractReadableError(err));
    } finally {
      setCoachLoading(false);
    }
  };

  const rankInfo = getArenaRankInfo(progress.xp, language);
  const myOwnedChannels = channels.filter((c) => c.creatorId === currentUser.id);

  const arenaTabs: Array<{ id: ArenaTabId; label: string; icon: typeof Trophy }> = [
    { id: 'prop', label: isHa ? 'Prop Challenge' : 'Prop Challenge', icon: Award },
    { id: 'quiz', label: isHa ? 'Quiz & Rank' : 'Quiz & Rank', icon: Trophy },
    { id: 'market', label: isHa ? 'Kasuwa & Labarai' : 'Market & News', icon: TrendingUp },
    { id: 'spaces', label: isHa ? 'Audio Spaces' : 'Audio Spaces', icon: Headphones },
    { id: 'referral', label: isHa ? 'Gayyata & Lada' : 'Referral & Rewards', icon: Gift },
    { id: 'journal', label: isHa ? 'Littafin Ciniki' : 'Trade Journal', icon: NotebookPen },
  ];

  return (
    <section aria-label="USY FX Arena" className="space-y-4 pb-6">
      {/* Top Arena Banner + Progress Summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {isHa ? 'USY FX Arena & Kasuwa' : 'USY FX Arena & Community Hub'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {rankInfo.title} · <span className="tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">{progress.xp} XP</span> · <span className="tabular-nums">{progress.streakDays} {isHa ? 'kwana streak' : 'day streak'}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={handleDailyCheckIn}
              disabled={checkedInToday}
              className={`min-h-[42px] px-4 rounded-2xl text-xs font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                checkedInToday
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-default'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer'
              }`}
            >
              <Flame className="w-4 h-4 shrink-0" />
              <span>
                {checkedInToday
                  ? isHa
                    ? 'An karɓi na yau'
                    : 'Checked in today'
                  : isHa
                    ? 'Check-In (+25 XP)'
                    : 'Daily Check-In (+25 XP)'}
              </span>
            </button>
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="min-h-[42px] px-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer"
              >
                {isHa ? 'Koma Chat' : 'Back'}
              </button>
            )}
          </div>
        </div>

        {/* XP Level Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{isHa ? `Mataki na ${rankInfo.level}` : `Level ${rankInfo.level}`}</span>
            <span>{progress.xp} / {rankInfo.nextThreshold} XP</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${Math.max(4, rankInfo.progressPct)}%` }}
            />
          </div>
        </div>

        {/* 5 Feature Segmented Tabs */}
        <div
          role="tablist"
          aria-label="Arena Sections"
          className="flex flex-wrap items-center gap-1.5 pt-1"
        >
          {arenaTabs.map((item) => {
            const Icon = item.icon;
            const active = activeSubTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSubTabChange(item.id)}
                className={`min-h-[42px] px-3.5 rounded-2xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: WEEKLY FOREX QUIZ & LEADERBOARD */}
      {/* =================================================================== */}
      {activeSubTab === 'quiz' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Interactive Quiz Arena */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  {isHa ? 'Gasar Tambayoyin Forex (Quiz)' : 'Weekly Forex Knowledge Quiz'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isHa
                    ? 'Kowace amsa daidai = +20 XP · 80%+ = +50 Bonus XP'
                    : 'Every correct answer earns +20 XP · 80%+ earns +50 Bonus XP'}
                </p>
              </div>
              {!quizFinished && currentQuestion && (
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                  {quizIndex + 1} / {quizQuestions.length} · {currentQuestion.category}
                </span>
              )}
            </div>

            {quizFinished ? (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 p-6 text-center space-y-3">
                <Award className="w-10 h-10 text-emerald-600 mx-auto" />
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {isHa ? 'Sakamakon Zagayen:' : 'Round Score:'}{' '}
                  {roundCorrectCount} / {quizQuestions.length} (
                  {Math.round((roundCorrectCount / quizQuestions.length) * 100)}%)
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {isHa
                    ? 'Kwarewa tana ƙaruwa da yawan karatu da gwaji. Ci gaba da zagaye na gaba!'
                    : 'Consistent study builds real market literacy. Try the next set of questions!'}
                </p>
                <button
                  type="button"
                  onClick={handleRestartQuiz}
                  className="min-h-[44px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{isHa ? 'Fara Sabon Zagaye' : 'Start New Quiz Round'}</span>
                </button>
              </div>
            ) : (
              currentQuestion && (
                <div className="space-y-3.5">
                  <p className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                    {isHa ? currentQuestion.questionHa : currentQuestion.questionEn}
                  </p>

                  <div className="space-y-2">
                    {(isHa
                      ? currentQuestion.optionsHa
                      : currentQuestion.optionsEn
                    ).map((opt, idx) => {
                      const answered = selectedOption !== null;
                      const isCorrect = idx === currentQuestion.correctIndex;
                      const isPicked = idx === selectedOption;
                      let stateClass =
                        'bg-slate-50 dark:bg-slate-800/70 border-slate-200/80 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-emerald-500';
                      if (answered) {
                        if (isCorrect) {
                          stateClass =
                            'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-900 dark:text-emerald-200 font-semibold';
                        } else if (isPicked) {
                          stateClass =
                            'bg-rose-50 dark:bg-rose-950/50 border-rose-500 text-rose-800 dark:text-rose-200';
                        } else {
                          stateClass =
                            'bg-slate-50/50 dark:bg-slate-800/30 border-slate-200/50 dark:border-slate-800 text-slate-400';
                        }
                      }
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={answered}
                          onClick={() => handleAnswerQuiz(idx)}
                          className={`w-full min-h-[48px] px-4 py-3 rounded-2xl border text-left text-sm transition-all flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default ${stateClass}`}
                        >
                          <span>{opt}</span>
                          {answered && isCorrect && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {selectedOption !== null && (
                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-3.5 space-y-3">
                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                        {isHa
                          ? currentQuestion.explanationHa
                          : currentQuestion.explanationEn}
                      </p>
                      <button
                        type="button"
                        onClick={handleNextQuestion}
                        className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        {quizIndex + 1 < quizQuestions.length
                          ? isHa
                            ? 'Tambaya ta Gaba'
                            : 'Next Question'
                          : isHa
                            ? 'Kammala Zagaye'
                            : 'Finish Round'}
                      </button>
                    </div>
                  )}
                </div>
              )
            )}

            <EducationalDisclaimer variant="footer" />
          </div>

          {/* Live Top Learners Leaderboard */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  {isHa ? 'Jadawalin Gwaraza (Leaderboard)' : 'Top Learners Leaderboard'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isHa
                    ? 'Masu himma a Quiz, Journal, Spaces & Gayyata'
                    : 'Ranked by real XP from quizzes, streaks, journals & invites'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadHub()}
                aria-label="Refresh Leaderboard"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {mergedLeaderboard.slice(0, 15).map((row, idx) => {
                const isMe = row.uid === currentUser.id;
                const matchedUser = users.find((u) => u.id === row.uid);
                return (
                  <div
                    key={row.uid}
                    className={`py-2.5 px-2 flex items-center justify-between gap-3 rounded-xl ${
                      isMe ? 'bg-emerald-50/70 dark:bg-emerald-950/30' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 text-center font-display font-bold text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        #{idx + 1}
                      </span>
                      <Avatar
                        name={row.name}
                        src={matchedUser?.avatarUrl || row.avatarUrl}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate flex items-center gap-1">
                          <span className="truncate">
                            {row.name} {isMe ? (isHa ? '(Kai)' : '(You)') : ''}
                          </span>
                          <VerifiedBadge
                            verified={Boolean(verifiedBadges[row.uid] || row.verified)}
                            size="sm"
                          />
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                          {row.streakDays}d streak · {row.quizzesPassed} quiz · {row.referralsCount} invites
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                      {row.xp} XP
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: LIVE MARKET PULSE & ECONOMIC CALENDAR (HAUSA) */}
      {/* =================================================================== */}
      {activeSubTab === 'market' && (
        <div className="space-y-4">
          {/* Live Reference Rates */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  {isHa ? 'Farashin Kasuwa Kai-tsaye (Reference Rates)' : 'Live Market Reference Pulse'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {marketSourceNote ||
                    (isHa
                      ? 'Farashin canji na ilimi da nazarin kasuwa'
                      : 'Live educational market reference rates')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void refreshMarket(true)}
                disabled={marketLoading}
                className="min-h-[40px] px-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 self-start cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${marketLoading ? 'animate-spin' : ''}`} />
                <span>{isHa ? 'Sabunta Kai-tsaye' : 'Live Refresh'}</span>
              </button>
            </div>

            {marketError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{marketError}</p>
            )}

            {marketLoading && marketTickers.length === 0 ? (
              <div className="py-8 flex items-center justify-center text-slate-400 gap-2 text-sm">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{isHa ? 'Ana ɗauko farashi...' : 'Loading live rates...'}</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {marketTickers.map((tkr) => (
                  <div
                    key={tkr.symbol}
                    className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {tkr.symbol}
                      </span>
                      <span>{tkr.category}</span>
                    </div>
                    <p className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {tkr.priceDisplay}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {isHa ? tkr.noteHa : tkr.noteEn}
                      {typeof tkr.changePct24h === 'number' && (
                        <span
                          className={`ml-1.5 font-semibold tabular-nums ${
                            tkr.changePct24h >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          ({tkr.changePct24h >= 0 ? '+' : ''}
                          {tkr.changePct24h}%)
                        </span>
                      )}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* LIVE BREAKING MARKET NEWS FEED (Every Newly Released Story) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  {isHa
                    ? `Sabbin Labaran Kasuwa Kai-tsaye (${marketNews.length})`
                    : `Live Breaking Market News (${marketNews.length})`}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isHa
                    ? 'Duk wani sabon labarin Forex, Dala/Naira (CBN), Zinariya da Crypto da aka saki zai fito nan kai tsaye.'
                    : 'Real-time Forex, Naira/CBN, Federal Reserve, Gold & Crypto news releases as they break.'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(['All', 'FX & Fed', 'NGN & CBN', 'Gold & Commodities', 'Crypto'] as const).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setNewsCategoryFilter(cat)}
                      className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        newsCategoryFilter === cat
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {cat}
                    </button>
                  ),
                )}
              </div>
            </div>

            {marketNews.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                {isHa
                  ? 'Ana ɗauko sabbin labarai... Danna Sabunta Kai-tsaye idan bai nuna ba.'
                  : 'Fetching latest news releases... Click Live Refresh if needed.'}
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                {marketNews
                  .filter((n) =>
                    newsCategoryFilter === 'All' ? true : n.category === newsCategoryFilter,
                  )
                  .map((news) => {
                    const aiSummary = newsAiText[news.id];
                    const busy = explainingNewsId === news.id;
                    return (
                      <div
                        key={news.id}
                        className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {news.category} · {news.source}
                          </span>
                          <span className="tabular-nums">{news.publishedLabel}</span>
                        </div>
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                          {news.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleExplainNewsWithAi(news)}
                            className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isHa ? 'Fassara a Hausa (AI)' : 'Explain Impact (AI)'}
                            </span>
                          </button>
                          <a
                            href={news.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[34px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center"
                          >
                            {isHa ? 'Karanta Cikakken Labari ↗' : 'Read Full Article ↗'}
                          </a>
                        </div>
                        {aiSummary && (
                          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-500/30 text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                            {aiSummary}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* LIVE ALL-RELEASE ECONOMIC CALENDAR (Real-Time This Week Feed) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  {isHa
                    ? `Jadawalin Duk Labaran Tattalin Arziƙi (${calendarEvents.length})`
                    : `Live Global Economic Calendar (${calendarEvents.length})`}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isHa
                    ? 'Duk wani labarin kuɗaɗen ƙasashe na wannan mako (High, Medium & Low Impact) da lokacin Nigeria (WAT).'
                    : 'Every scheduled & released economic data point this week in Nigeria Time (WAT).'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Filter Currency"
                  value={calCurrencyFilter}
                  onChange={(e) => setCalCurrencyFilter(e.target.value)}
                  className="min-h-[36px] px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
                >
                  <option value="ALL">{isHa ? 'Duk Kuɗaɗe' : 'All Currencies'}</option>
                  {['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'NZD', 'CHF', 'CNY', 'NGN'].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter Impact"
                  value={calImpactFilter}
                  onChange={(e) =>
                    setCalImpactFilter(e.target.value as 'ALL' | 'High' | 'Medium' | 'Low')
                  }
                  className="min-h-[36px] px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
                >
                  <option value="ALL">{isHa ? 'Duk Tasiri (All)' : 'All Impacts'}</option>
                  <option value="High">High Impact</option>
                  <option value="Medium">Medium Impact</option>
                  <option value="Low">Low Impact</option>
                </select>
              </div>
            </div>

            <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
              {calendarEvents
                .filter((ev) =>
                  calCurrencyFilter === 'ALL' ? true : ev.currency === calCurrencyFilter,
                )
                .filter((ev) =>
                  calImpactFilter === 'ALL' ? true : ev.impact === calImpactFilter,
                )
                .map((ev) => {
                  const alertActive = newsAlertIds.includes(ev.id);
                  const aiAns = eventAiText[ev.id];
                  const isExplaining = explainingEventId === ev.id;
                  return (
                    <div
                      key={ev.id}
                      className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 p-4 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 tabular-nums">
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {ev.currency}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                ev.impact === 'High'
                                  ? 'font-semibold text-rose-600 dark:text-rose-400'
                                  : ev.impact === 'Medium'
                                    ? 'font-semibold text-amber-600 dark:text-amber-400'
                                    : 'font-semibold text-slate-500'
                              }
                            >
                              {ev.impact === 'High'
                                ? isHa
                                  ? 'Babban Tasiri (High)'
                                  : 'High Impact'
                                : ev.impact === 'Medium'
                                  ? isHa
                                    ? 'Matsakaici (Medium)'
                                    : 'Medium Impact'
                                  : isHa
                                    ? 'Ƙarami (Low)'
                                    : 'Low Impact'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{ev.timeWindowLabel}</span>
                          </div>
                          <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                            {isHa ? ev.titleHa : ev.titleEn}
                          </h3>
                        </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleNewsAlert(ev)}
                          className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                            alertActive
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {alertActive ? (
                            <BellRing className="w-3.5 h-3.5" />
                          ) : (
                            <Bell className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {alertActive
                              ? isHa
                                ? 'An Saita Alert'
                                : 'Alert On'
                              : isHa
                                ? 'Tunatarwa'
                                : 'Remind Me'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {isHa ? 'Hasashe (Forecast):' : 'Forecast:'}{' '}
                      <strong className="text-slate-800 dark:text-slate-200">{ev.forecastLabel}</strong> ·{' '}
                      {isHa ? 'Na Baya (Previous):' : 'Previous:'}{' '}
                      <strong className="text-slate-800 dark:text-slate-200">{ev.previousLabel}</strong>
                    </p>

                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                      {isHa ? ev.meaningHa : ev.meaningEn}
                    </p>

                    <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">
                      {isHa ? ev.learningTipHa : ev.learningTipEn}
                    </p>

                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={isExplaining}
                        onClick={() => void handleExplainEventWithAi(ev)}
                        className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isExplaining ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isHa
                            ? 'Tambayi USY FX AI ya Fadaɗa Bayani'
                            : 'Ask USY FX AI for Deep Lesson'}
                        </span>
                      </button>
                    </div>

                    {aiAns && (
                      <div className="mt-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-500/30 text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {aiAns}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <EducationalDisclaimer variant="footer" />
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: LIVE AUDIO SPACES (Dandalin Murya Kai-tsaye) */}
      {/* =================================================================== */}
      {activeSubTab === 'spaces' && (
        <div className="space-y-4">
          {!activeSpace ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                    {isHa ? 'Live Audio Spaces (Dandalin Murya)' : 'Live Audio Spaces'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isHa
                      ? 'Buɗe taron murya kai-tsaye don karatu ko tattaunawa da membobi.'
                      : 'Host or join live audio rooms for Q&A, Forex study sessions, and community talks.'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void refreshSpaces(false)}
                    className="min-h-[40px] px-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${spacesLoading ? 'animate-spin' : ''}`} />
                    <span>{isHa ? 'Sabunta' : 'Refresh'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateSpaceOpen((v) => !v)}
                    className="min-h-[40px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isHa ? 'Buɗe Live Space' : 'Start Live Space'}</span>
                  </button>
                </div>
              </div>

              {createSpaceOpen && (
                <form
                  onSubmit={handleCreateSpace}
                  className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 p-4 space-y-3"
                >
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isHa ? 'Fara Sabon Ɗakin Murya' : 'Create Live Audio Room'}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={95}
                      value={spaceTitle}
                      onChange={(e) => setSpaceTitle(e.target.value)}
                      placeholder={
                        isHa
                          ? 'Taken taron (misali: Koyon Risk Management a Hausa)'
                          : 'Room title (e.g. Risk Management Q&A)'
                      }
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                    />
                    <input
                      type="text"
                      maxLength={200}
                      value={spaceTopic}
                      onChange={(e) => setSpaceTopic(e.target.value)}
                      placeholder={
                        isHa
                          ? 'Ƙarin bayani akan maudu’i (ba dole ba)'
                          : 'Short topic description (optional)'
                      }
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={spaceCategory}
                      onChange={(e) =>
                        setSpaceCategory(e.target.value as LiveAudioSpace['category'])
                      }
                      className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium"
                    >
                      <option value="Forex Class">Forex Class</option>
                      <option value="Market Talk">Market Talk</option>
                      <option value="Q&A">Q&amp;A</option>
                      <option value="Community">Community</option>
                    </select>
                    <select
                      value={spaceLang}
                      onChange={(e) =>
                        setSpaceLang(e.target.value as LiveAudioSpace['language'])
                      }
                      className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium"
                    >
                      <option value="bilingual">Hausa &amp; English</option>
                      <option value="ha">Hausa</option>
                      <option value="en">English</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setCreateSpaceOpen(false)}
                      className="min-h-[40px] px-4 rounded-xl bg-slate-200 dark:bg-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      {isHa ? 'Soke' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      disabled={creatingSpace || spaceTitle.trim().length < 3}
                      className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {creatingSpace && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{isHa ? 'Fara Kai-tsaye' : 'Go Live'}</span>
                    </button>
                  </div>
                </form>
              )}

              {spaces.length === 0 ? (
                <div className="py-10 text-center space-y-2 border-t border-slate-100 dark:border-slate-800">
                  <Radio className="w-9 h-9 text-emerald-600 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {isHa
                      ? 'Babu Live Space da ke gudana a wannan lokacin.'
                      : 'No Live Audio Space running right now.'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isHa
                      ? 'Danna "Buɗe Live Space" a sama don ka zama na farko da ya fara taron murya!'
                      : 'Tap "Start Live Space" above to open the first room!'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {spaces.map((sp) => (
                    <div
                      key={sp.id}
                      className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span
                            className={`font-bold ${
                              sp.status === 'live'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {sp.status === 'live' ? 'LIVE' : isHa ? 'Ya Ƙare' : 'Ended'} · {sp.category}
                          </span>
                          <span className="tabular-nums">
                            {sp.participants.length} {isHa ? 'masu saurare' : 'listening'}
                          </span>
                        </div>
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                          {sp.title}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {sp.topic}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                        <div className="flex items-center gap-2 min-w-0">
                          <Avatar name={sp.hostName} src={sp.hostAvatarUrl} size="sm" />
                          <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                            {sp.hostName}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleJoinSpace(sp)}
                          className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                        >
                          {sp.status === 'live'
                            ? isHa
                              ? 'Shiga Sauraro'
                              : 'Join Room'
                            : isHa
                              ? 'Duba Tarihi'
                              : 'View Replay'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Active Audio Space Room View */
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 space-y-5">
              {(() => {
                const isHost = activeSpace.hostUid === currentUser.id;
                const meParticipant = activeSpace.participants.find(
                  (p) => p.uid === currentUser.id,
                );
                const canSpeak =
                  isHost || meParticipant?.role === 'speaker';
                const speakers = activeSpace.participants.filter(
                  (p) => p.role === 'host' || p.role === 'speaker',
                );
                const listeners = activeSpace.participants.filter(
                  (p) => p.role === 'listener',
                );
                const raisedHands = listeners.filter((l) => l.handRaised);

                return (
                  <>
                    {/* Room Top Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          {activeSpace.status === 'live'
                            ? 'LIVE AUDIO SPACE'
                            : isHa
                              ? 'TARON YA ƘARE'
                              : 'SPACE ENDED'}{' '}
                          · {activeSpace.category} · {activeSpace.participants.length}{' '}
                          {isHa ? 'membobi' : 'members'}
                        </p>
                        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                          {activeSpace.title}
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                          {activeSpace.topic}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setAutoPlayAudio((v) => !v)}
                          className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {autoPlayAudio ? (
                            <Volume2 className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <VolumeX className="w-4 h-4 text-slate-400" />
                          )}
                          <span>{autoPlayAudio ? 'Audio On' : 'Muted'}</span>
                        </button>
                        {isHost && activeSpace.status === 'live' && (
                          <button
                            type="button"
                            onClick={() => void runSpaceAction(activeSpace.id, 'end')}
                            className="min-h-[38px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                          >
                            {isHa ? 'Rufe Space' : 'End Space'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (!isHost) void runSpaceAction(activeSpace.id, 'leave');
                            setActiveSpaceId(null);
                          }}
                          className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                        >
                          {isHa ? 'Fita' : 'Leave'}
                        </button>
                      </div>
                    </div>

                    {/* Announce to Channel / Group */}
                    {(myOwnedChannels.length > 0 || groups.length > 0) &&
                      activeSpace.status === 'live' && (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-slate-50 dark:bg-slate-800/50 rounded-2xl p-3 border border-slate-200/70 dark:border-slate-800">
                          <Megaphone className="w-4 h-4 text-emerald-600 shrink-0 hidden sm:block" />
                          <select
                            value={announceRoomTarget}
                            onChange={(e) => setAnnounceRoomTarget(e.target.value)}
                            className="flex-1 min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                          >
                            <option value="">
                              {isHa
                                ? 'Zaɓi Channel ko Group don tura gayyatar wannan Live Space...'
                                : 'Announce this Live Space inside a Channel or Group...'}
                            </option>
                            {myOwnedChannels.map((c) => (
                              <option key={c.id} value={`channel:${c.id}`}>
                                Channel: {c.name}
                              </option>
                            ))}
                            {groups.map((g) => (
                              <option key={g.id} value={`group:${g.id}`}>
                                Group: {g.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!announceRoomTarget || announcingSpace}
                            onClick={() => void handleAnnounceSpaceToRoom()}
                            className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0"
                          >
                            {announcingSpace
                              ? '...'
                              : isHa
                                ? 'Tura Sanarwa'
                                : 'Announce'}
                          </button>
                        </div>
                      )}

                    {/* Stage: Speakers & Listeners */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-7 space-y-4">
                        <div className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {isHa ? 'Masu Magana a Dandali' : 'On Stage (Speakers)'}
                          </h3>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                            {speakers.map((p) => (
                              <div
                                key={p.uid}
                                className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-800 p-3 flex flex-col items-center text-center gap-1.5"
                              >
                                <Avatar name={p.name} src={p.avatarUrl} size="md" online />
                                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate max-w-full">
                                  {p.name}
                                </p>
                                <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                                  {p.role === 'host'
                                    ? isHa
                                      ? 'Mai Masauki (Host)'
                                      : 'Host'
                                    : isHa
                                      ? 'Mai Magana'
                                      : 'Speaker'}
                                </span>
                                {isHost && p.uid !== activeSpace.hostUid && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void runSpaceAction(activeSpace.id, 'set_role', {
                                        targetUid: p.uid,
                                        role: 'listener',
                                      })
                                    }
                                    className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                                  >
                                    {isHa ? 'Sauke Mic' : 'Move to Listener'}
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Host Queue: Raised Hands */}
                        {raisedHands.length > 0 && (
                          <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-3 space-y-2">
                            <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                              {isHa
                                ? `Masu Ɗaga Hannu (${raisedHands.length})`
                                : `Raised Hands (${raisedHands.length})`}
                            </p>
                            <div className="space-y-1.5">
                              {raisedHands.map((lh) => (
                                <div
                                  key={lh.uid}
                                  className="flex items-center justify-between gap-2 text-xs"
                                >
                                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                                    ✋ {lh.name}
                                  </span>
                                  {isHost && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runSpaceAction(activeSpace.id, 'set_role', {
                                          targetUid: lh.uid,
                                          role: 'speaker',
                                        })
                                      }
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                                    >
                                      {isHa ? 'Ba da Mic' : 'Allow Mic'}
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Live Mic Controls + Audio Clip Stream */}
                        {activeSpace.status === 'live' && (
                          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
                            {canSpeak ? (
                              spaceRecording ? (
                                <button
                                  type="button"
                                  onClick={finishSpaceVoiceBroadcast}
                                  className="min-h-[44px] px-4 rounded-2xl bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                                >
                                  <Square className="w-4 h-4" />
                                  <span className="tabular-nums">
                                    {isHa
                                      ? `Tura Murya (${spaceRecordSec}s)`
                                      : `Stop & Broadcast (${spaceRecordSec}s)`}
                                  </span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={sendingClip}
                                  onClick={() => void startSpaceVoiceBroadcast()}
                                  className="min-h-[44px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                                >
                                  {sendingClip ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Mic className="w-4 h-4" />
                                  )}
                                  <span>
                                    {isHa
                                      ? 'Yi Magana Kai-tsaye (Mic)'
                                      : 'Speak Live (Record Segment)'}
                                  </span>
                                </button>
                              )
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  void runSpaceAction(activeSpace.id, 'raise_hand')
                                }
                                className={`min-h-[44px] px-4 rounded-2xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
                                  meParticipant?.handRaised
                                    ? 'bg-amber-500 text-slate-950'
                                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                                }`}
                              >
                                <Hand className="w-4 h-4" />
                                <span>
                                  {meParticipant?.handRaised
                                    ? isHa
                                      ? 'An Ɗaga Hannu (Sauke)'
                                      : 'Hand Raised (Tap to Lower)'
                                    : isHa
                                      ? 'Ɗaga Hannu don Magana'
                                      : 'Raise Hand to Speak'}
                                </span>
                              </button>
                            )}

                            {/* Reactions */}
                            <div className="flex items-center gap-1.5">
                              {(
                                [
                                  { key: 'clap', emoji: '👏', count: activeSpace.reactions.clap },
                                  { key: 'fire', emoji: '🔥', count: activeSpace.reactions.fire },
                                  { key: 'bulb', emoji: '💡', count: activeSpace.reactions.bulb },
                                  { key: 'heart', emoji: '❤️', count: activeSpace.reactions.heart },
                                ] as const
                              ).map((rx) => (
                                <button
                                  key={rx.key}
                                  type="button"
                                  onClick={() =>
                                    void runSpaceAction(activeSpace.id, 'react', {
                                      reaction: rx.key,
                                    })
                                  }
                                  className="min-h-[38px] px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold tabular-nums cursor-pointer"
                                >
                                  {rx.emoji} {rx.count}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Voice Stream Feed */}
                        <div className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {isHa ? 'Muryoyin da Aka Yi' : 'Live Voice Segments'} ({activeSpace.clips.length})
                          </h3>
                          {activeSpace.clips.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {isHa
                                ? 'Ba a fara yin magana da murya ba tukuna. Host zai iya danna Mic.'
                                : 'No voice segments broadcast yet. Host or speakers can tap Speak Live.'}
                            </p>
                          ) : (
                            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                              {[...activeSpace.clips].reverse().map((clip) => (
                                <div
                                  key={clip.id}
                                  className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                      🎙️ {clip.speakerName}
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                      {clip.durationSec}s
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => playSpaceClip(clip)}
                                    className="min-h-[36px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                                  >
                                    <Play className="w-3.5 h-3.5" />
                                    <span>
                                      {playingClipId === clip.id
                                        ? isHa
                                          ? 'Yana Kunne'
                                          : 'Playing'
                                        : isHa
                                          ? 'Saurara'
                                          : 'Play'}
                                    </span>
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right Column: Listeners + Live Room Chat */}
                      <div className="lg:col-span-5 flex flex-col gap-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 p-3.5">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          {isHa ? 'Tattaunawar Cikin Space' : 'Live Room Chat'}
                        </h3>
                        <div className="flex-1 min-h-[200px] max-h-72 overflow-y-auto space-y-2 pr-1">
                          {activeSpace.messages.map((m) => (
                            <div
                              key={m.id}
                              className="rounded-xl bg-white dark:bg-slate-900 px-3 py-2 border border-slate-200/60 dark:border-slate-800 text-xs"
                            >
                              <span className="font-bold text-emerald-700 dark:text-emerald-400 mr-1.5">
                                {m.senderName}:
                              </span>
                              <span className="text-slate-700 dark:text-slate-200">
                                {m.text}
                              </span>
                            </div>
                          ))}
                        </div>
                        {activeSpace.status === 'live' && (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (!spaceChatInput.trim() || sendingSpaceChat) return;
                              setSendingSpaceChat(true);
                              const txt = spaceChatInput.trim();
                              setSpaceChatInput('');
                              await runSpaceAction(activeSpace.id, 'chat', { text: txt });
                              setSendingSpaceChat(false);
                            }}
                            className="flex items-center gap-2"
                          >
                            <input
                              type="text"
                              value={spaceChatInput}
                              onChange={(e) => setSpaceChatInput(e.target.value)}
                              placeholder={
                                isHa ? 'Rubuta tambaya ko sako...' : 'Type a question or comment...'
                              }
                              className="flex-1 min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                            />
                            <button
                              type="submit"
                              disabled={!spaceChatInput.trim() || sendingSpaceChat}
                              className="min-h-[40px] min-w-[40px] rounded-xl bg-emerald-600 text-white flex items-center justify-center disabled:opacity-40 cursor-pointer"
                            >
                              <Send className="w-4 h-4" />
                            </button>
                          </form>
                        )}
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: REFERRAL & AMBASSADOR REWARDS */}
      {/* =================================================================== */}
      {activeSubTab === 'referral' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {isHa ? 'Gayyaci Abokai Ka Samu Lada (Referral & Rewards)' : 'Invite Friends & Earn Rewards'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {isHa
                  ? 'Duk abokin da ya yi rajista ta link ɗinka yana ba ka +150 XP da kuma ₦100 a lissafin ladanka (tare da +50 XP na maraba ga abokin).'
                  : 'Every friend who signs up with your link earns you +150 XP and ₦100 reward credit (plus +50 welcome XP for your friend).'}
              </p>
            </div>

            {/* Referral Code & Link Box */}
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {isHa ? 'Lambar Gayyatarka (Referral Code):' : 'Your Referral Code:'}
                </span>
                <span className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-400">
                  {referralCode}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={referralLink}
                  aria-label="Referral Link"
                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-700 dark:text-slate-300"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyReferral()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {refCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{refCopied ? (isHa ? 'An Kwafi' : 'Copied') : isHa ? 'Kwafi' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareReferral()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>{isHa ? 'Raba Link' : 'Share'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Summary KPIs */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 p-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isHa ? 'Waɗanda Ka Gayyata' : 'Friends Invited'}
                </p>
                <p className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {referrals.inviteCount}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 p-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isHa ? 'Ladan da Aka Tara' : 'Total Earned'}
                </p>
                <p className="font-display text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  ₦{referrals.totalEarnedNgn.toLocaleString('en-NG')}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 p-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isHa ? 'Sauran Lada' : 'Available'}
                </p>
                <p className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  ₦{referrals.availableRewardNgn.toLocaleString('en-NG')}
                </p>
              </div>
            </div>

            {/* Ambassador Tiers */}
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isHa ? 'Matakan Ladan Jakadu (Ambassador Milestones)' : 'Ambassador Reward Tiers'}
              </h3>
              {(
                [
                  {
                    id: 'bronze',
                    titleHa: 'Bronze · Abokai 3 → Garabasar Data ₦300',
                    titleEn: 'Bronze · 3 Invites → ₦300 Data Voucher',
                    req: 3,
                    amt: 300,
                  },
                  {
                    id: 'silver',
                    titleHa: 'Silver · Abokai 10 → Ladan Jakada ₦1,000',
                    titleEn: 'Silver · 10 Invites → ₦1,000 Ambassador Bonus',
                    req: 10,
                    amt: 1000,
                  },
                  {
                    id: 'gold',
                    titleHa: 'Gold · Abokai 25 → Ragin VIP / Data ₦2,500',
                    titleEn: 'Gold · 25 Invites → ₦2,500 VIP / Data Credit',
                    req: 25,
                    amt: 2500,
                  },
                ] as const
              ).map((tier) => {
                const pct = Math.min(100, Math.round((referrals.inviteCount / tier.req) * 100));
                const canRedeem =
                  referrals.inviteCount >= tier.req &&
                  referrals.availableRewardNgn >= tier.amt;
                return (
                  <div
                    key={tier.id}
                    className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {isHa ? tier.titleHa : tier.titleEn}
                      </p>
                      <button
                        type="button"
                        disabled={!canRedeem}
                        onClick={() => setRedeemTier(tier.id)}
                        className="min-h-[34px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-35 cursor-pointer shrink-0"
                      >
                        {isHa ? 'Karɓi Lada' : 'Claim'}
                      </button>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-600"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {Math.min(referrals.inviteCount, tier.req)} / {tier.req}{' '}
                      {isHa ? 'abokai' : 'invites'}
                    </p>
                  </div>
                );
              })}
            </div>

            {redeemTier && (
              <form
                onSubmit={handleRedeemTier}
                className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-500/40 p-4 space-y-3"
              >
                <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  {isHa
                    ? 'Shigar da Lambar Wayarka (don Data) ko Email:'
                    : 'Enter Phone Number (for Data) or Account Email:'}
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    value={redeemDest}
                    onChange={(e) => setRedeemDest(e.target.value)}
                    placeholder="e.g. 0803... or name@email.com"
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={redeeming}
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                  >
                    {redeeming ? '...' : isHa ? 'Aika Buƙata' : 'Submit Claim'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRedeemTier(null)}
                    className="min-h-[42px] px-3 rounded-xl bg-slate-200 dark:bg-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    {isHa ? 'Soke' : 'Cancel'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Right Column: Invited Friends & Redemptions */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {isHa ? 'Tarihin Gayyatarka' : 'Your Invited Friends'}
            </h3>
            {referrals.invites.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                {isHa
                  ? 'Ba ka gayyaci kowa ba tukuna. Raba link ɗinka a WhatsApp ko Groups!'
                  : 'No referrals claimed yet. Share your link on WhatsApp or with classmates!'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {referrals.invites.map((inv) => (
                  <div key={inv.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {inv.referredName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {inv.referredHandle}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                      +₦{inv.rewardNgn}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {referrals.redemptions.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {isHa ? 'Ladan da Aka Nema' : 'Claimed Rewards'}
                </h4>
                {referrals.redemptions.map((rd) => (
                  <div
                    key={rd.id}
                    className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {rd.rewardTitle}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">{rd.destination}</p>
                    </div>
                    <span className="font-semibold text-emerald-600 shrink-0">
                      {rd.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Admin-only Referrers & Payout Requests Overview */}
          {isAdmin && (
            <div className="lg:col-span-12 bg-white dark:bg-slate-900 border border-emerald-500/30 dark:border-emerald-500/30 rounded-3xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                    {isHa
                      ? 'Admin: Duka Masu Gayyata & Masu Neman Biya'
                      : 'Admin: All Referrers & Reward Payout Requests'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isHa
                      ? 'Kai kaɗai (Admin) ke ganin wannan sashe don duba waɗanda suka yi gayyata da lambobin biyan su.'
                      : 'Only visible to Owner Admin. Track every referrer, invited users, and reward payout claims.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadAdminReferrals()}
                  disabled={adminLoading}
                  className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${adminLoading ? 'animate-spin' : ''}`} />
                  <span>{isHa ? 'Sabunta' : 'Refresh'}</span>
                </button>
              </div>

              {adminError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{adminError}</p>
              )}

              {adminReferrals && (
                <>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500">
                        {isHa ? 'Jimlar Gayyata' : 'Total Invites'}
                      </p>
                      <p className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {adminReferrals.totalClaims}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500">
                        {isHa ? 'Jimlar Ladan (₦)' : 'Total Rewards'}
                      </p>
                      <p className="font-display text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        ₦{adminReferrals.totalRewardNgn.toLocaleString('en-NG')}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500">
                        {isHa ? 'Jiran Biya' : 'Pending Claims'}
                      </p>
                      <p className="font-display text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                        {adminReferrals.pendingRedemptionsCount}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Referrers List */}
                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 p-4 space-y-2.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {isHa ? 'Jerin Masu Gayyata' : 'Referrers Leaderboard'} (
                        {adminReferrals.referrers.length})
                      </h4>
                      {adminReferrals.referrers.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          {isHa
                            ? 'Babu wanda ya gayyaci kowa tukuna.'
                            : 'No completed referrals recorded yet.'}
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                          {adminReferrals.referrers.map((ref) => {
                            const matched = users.find((u) => u.id === ref.referrerUid);
                            const displayName = matched?.name || ref.referrerName;
                            const displayHandle = matched?.handle || ref.referrerHandle;
                            const code = buildUserReferralCode(ref.referrerUid);
                            return (
                              <div
                                key={ref.referrerUid}
                                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-3 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                      {displayName}{' '}
                                      {displayHandle ? (
                                        <span className="text-xs font-normal text-slate-500">
                                          {displayHandle}
                                        </span>
                                      ) : null}
                                    </p>
                                    <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                                      {code}
                                    </p>
                                  </div>
                                  <div className="text-right shrink-0 tabular-nums">
                                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                      {ref.inviteCount} {isHa ? 'mutane' : 'invites'}
                                    </p>
                                    <p className="text-[11px] text-emerald-600 font-semibold">
                                      ₦{ref.totalEarnedNgn.toLocaleString('en-NG')} (
                                      {isHa ? 'saura' : 'avail'} ₦
                                      {ref.availableRewardNgn.toLocaleString('en-NG')})
                                    </p>
                                  </div>
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {isHa ? 'Waɗanda ya kawo:' : 'Invited:'}{' '}
                                  {ref.invites.map((inv) => inv.referredName).join(', ')}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Reward Payout Requests */}
                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 p-4 space-y-2.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {isHa ? 'Masu Neman Biya (Payout Claims)' : 'Reward Claim Requests'} (
                        {adminReferrals.redemptions.length})
                      </h4>
                      {adminReferrals.redemptions.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          {isHa
                            ? 'Babu buƙatar karɓar lada tukuna.'
                            : 'No reward payout claims submitted yet.'}
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                          {adminReferrals.redemptions.map((rd) => {
                            const paid = rd.status === 'fulfilled';
                            const busy = updatingRedemptionId === rd.id;
                            return (
                              <div
                                key={rd.id}
                                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-3 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {rd.userName} · ₦{rd.rewardNgn.toLocaleString('en-NG')}
                                  </p>
                                  <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400 truncate">
                                    {rd.destination}
                                  </p>
                                  <p className="text-[11px] text-slate-500 truncate">
                                    {rd.rewardTitle}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleToggleAdminPaid(rd.id, rd.status)}
                                  className={`min-h-[34px] px-3 rounded-xl text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50 ${
                                    paid
                                      ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                  }`}
                                >
                                  {busy
                                    ? '...'
                                    : paid
                                      ? isHa
                                        ? 'An Biya ✓'
                                        : 'Paid ✓'
                                      : isHa
                                        ? 'Sanya An Biya'
                                        : 'Mark Paid'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 5: REAL & DEMO TRADE JOURNAL */}
      {/* =================================================================== */}
      {activeSubTab === 'journal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Log New Trade Entry */}
          <form
            onSubmit={handleAddJournalEntry}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 space-y-3.5"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {isHa ? 'Littafin Bibiyar Ciniki (Trade Journal)' : 'Live Trade Journal'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isHa
                  ? 'Adana tarihin cinikinka na gaske (Real/Live) ko Demo don bibiyar riba, risk da tunani (+30 XP).'
                  : 'Log your real live trades or practice setups to track win rate, risk, P&L, and lessons (+30 XP).'}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {isHa ? 'Nau’in Asusu' : 'Account'}
                </label>
                <select
                  value={jAccountType}
                  onChange={(e) => {
                    const nextAcc = e.target.value === 'demo' ? 'demo' : 'live';
                    setJAccountType(nextAcc);
                    setJDirection(nextAcc === 'live' ? 'buy' : 'buy_demo');
                  }}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  <option value="live">{isHa ? 'Na Gaske (Live)' : 'Real (Live)'}</option>
                  <option value="demo">Demo</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Pair / Asset
                </label>
                <select
                  value={jPair}
                  onChange={(e) => setJPair(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  {PAIRS_LIST.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {isHa ? 'Yanayi' : 'Direction'}
                </label>
                <select
                  value={jDirection}
                  onChange={(e) =>
                    setJDirection(
                      e.target.value as 'buy' | 'sell' | 'buy_demo' | 'sell_demo',
                    )
                  }
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  {jAccountType === 'live' ? (
                    <>
                      <option value="buy">Buy (Live)</option>
                      <option value="sell">Sell (Live)</option>
                    </>
                  ) : (
                    <>
                      <option value="buy_demo">Buy (Demo)</option>
                      <option value="sell_demo">Sell (Demo)</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Session
                </label>
                <select
                  value={jSession}
                  onChange={(e) =>
                    setJSession(e.target.value as PracticeJournalEntry['session'])
                  }
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  {SESSIONS_LIST.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Risk %
                </label>
                <input
                  type="number"
                  step="0.25"
                  min="0.1"
                  max="100"
                  value={jRiskPct}
                  onChange={(e) => setJRiskPct(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  R:R (1:X)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="20"
                  value={jRrRatio}
                  onChange={(e) => setJRrRatio(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {isHa ? 'Sakamako' : 'Outcome'}
                </label>
                <select
                  value={jOutcome}
                  onChange={(e) => setJOutcome(e.target.value as PracticeOutcome)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  <option value="win">Win (Riba)</option>
                  <option value="loss">Loss (Asara)</option>
                  <option value="breakeven">Break-Even</option>
                  <option value="studying">Review / Study</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {isHa ? 'Riba / Asara' : 'P&L ($/₦)'}
                </label>
                <input
                  type="text"
                  value={jPnlLabel}
                  onChange={(e) => setJPnlLabel(e.target.value)}
                  placeholder="+$45 / ₦20k"
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {isHa ? 'Tunani' : 'Mindset'}
                </label>
                <select
                  value={jEmotion}
                  onChange={(e) => setJEmotion(e.target.value as PracticeEmotion)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  {EMOTIONS_LIST.map((em) => (
                    <option key={em} value={em}>
                      {em}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <textarea
              rows={2}
              value={jReason}
              onChange={(e) => setJReason(e.target.value)}
              placeholder={
                isHa
                  ? 'Dalilin shiga ciniki (misali: Support + Bullish Pin Bar)'
                  : 'Setup reason (e.g. Support retest + BOS confirmation)'
              }
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm resize-none"
            />
            <textarea
              rows={2}
              value={jLesson}
              onChange={(e) => setJLesson(e.target.value)}
              placeholder={
                isHa
                  ? 'Darasin da aka koya (misali: Jira candle ya rufe kafin shiga)'
                  : 'Lesson learned (e.g. Waited for 15m close instead of chasing)'
              }
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm resize-none"
            />

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              {isHa ? 'Adana Ciniki (+30 XP)' : 'Save Trade Entry (+30 XP)'}
            </button>

            <EducationalDisclaimer variant="footer" />
          </form>

          {/* Right Column: Analytics, AI Coach & Entries */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 p-3">
                <p className="text-[11px] text-slate-500">
                  {isHa ? 'Jimillar Ciniki' : 'Total Trades'}
                </p>
                <p className="font-display text-lg font-bold tabular-nums">{journalStats.total}</p>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 p-3">
                <p className="text-[11px] text-slate-500">Win Rate</p>
                <p className="font-display text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {journalStats.winRate}%
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 p-3">
                <p className="text-[11px] text-slate-500">Avg Risk</p>
                <p className="font-display text-lg font-bold tabular-nums">{journalStats.avgRisk}%</p>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 p-3">
                <p className="text-[11px] text-slate-500">Avg R:R</p>
                <p className="font-display text-lg font-bold tabular-nums">1:{journalStats.avgRr}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(['all', 'win', 'loss', 'studying'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setJFilter(f)}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                      jFilter === f
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {f === 'all' ? (isHa ? 'Duka' : 'All') : f}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={journalEntries.length === 0 || coachLoading}
                onClick={() => void handleAskJournalCoach()}
                className="min-h-[38px] px-3.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                {coachLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>
                  {isHa ? 'Nemi Shawarar AI' : 'AI Coach Review'}
                </span>
              </button>
            </div>

            {coachFeedback && (
              <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-500/30 p-4 text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {coachFeedback}
              </div>
            )}

            {journalEntries.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {isHa
                  ? 'Babu rubutu a Littafin Ciniki tukuna. Fara adana cinikinka na farko!'
                  : 'Your trade journal is empty. Log your first trade to start tracking progress!'}
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                {journalEntries
                  .filter((j) => (jFilter === 'all' ? true : j.outcome === jFilter))
                  .map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap tabular-nums">
                          <span>{item.pair}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 dark:text-emerald-400">
                            {item.accountType === 'demo' ? 'Demo' : 'Live'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.direction === 'buy'
                              ? 'Buy'
                              : item.direction === 'sell'
                                ? 'Sell'
                                : item.direction === 'buy_demo'
                                  ? 'Buy Demo'
                                  : 'Sell Demo'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              item.outcome === 'win'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : item.outcome === 'loss'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-500'
                            }
                          >
                            {item.outcome.toUpperCase()}
                            {item.pnlLabel ? ` (${item.pnlLabel})` : ''}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.session} · Risk {item.riskPct}% · 1:{item.rrRatio} · {item.emotion}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteJournalEntry(item.id)}
                          aria-label="Delete journal entry"
                          className="text-slate-400 hover:text-rose-600 cursor-pointer p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {item.setupReason && (
                        <p className="text-xs text-slate-700 dark:text-slate-300">
                          <strong>{isHa ? 'Dalili:' : 'Setup:'}</strong> {item.setupReason}
                        </p>
                      )}
                      {item.lessonLearned && (
                        <p className="text-xs text-emerald-700 dark:text-emerald-400">
                          <strong>{isHa ? 'Darasi:' : 'Lesson:'}</strong> {item.lessonLearned}
                        </p>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'prop' && (
        <PropChallengePanel
          currentUser={currentUser}
          isAdmin={isAdmin}
          language={language}
          onShowToast={onShowToast}
        />
      )}
    </section>
  );
};
