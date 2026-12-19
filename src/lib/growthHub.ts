import { extractReadableError } from './thinkApi';

export type ArenaTabId = 'quiz' | 'market' | 'spaces' | 'referral' | 'journal' | 'prop';

export interface UserArenaProgress {
  xp: number;
  streakDays: number;
  lastCheckInDate: string | null; // YYYY-MM-DD
  quizzesCompleted: number;
  bestQuizScorePct: number;
  completedQuizRoundDates: string[];
}

export interface QuizQuestion {
  id: string;
  category: 'Risk' | 'Pips & Lots' | 'Price Action' | 'Sessions' | 'Psychology';
  questionHa: string;
  questionEn: string;
  optionsHa: [string, string, string, string];
  optionsEn: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  explanationHa: string;
  explanationEn: string;
}

export interface LeaderboardEntry {
  uid: string;
  name: string;
  handle: string;
  avatarUrl: string;
  verified: boolean;
  xp: number;
  streakDays: number;
  quizzesPassed: number;
  journalCount: number;
  referralsCount: number;
  updatedAtMs: number;
}

export interface MarketTickerItem {
  symbol: string;
  label: string;
  priceDisplay: string;
  changePct24h: number | null;
  category: 'FX' | 'NGN' | 'Crypto' | 'Metals';
  noteHa: string;
  noteEn: string;
  live: boolean;
}

export interface EconomicCalendarEvent {
  id: string;
  currency: string;
  titleEn: string;
  titleHa: string;
  impact: 'High' | 'Medium' | 'Low';
  scheduledAtIso: string;
  timeWindowLabel: string;
  forecastLabel: string;
  previousLabel: string;
  meaningHa: string;
  meaningEn: string;
  learningTipHa: string;
  learningTipEn: string;
}

export interface MarketNewsItem {
  id: string;
  title: string;
  source: string;
  link: string;
  publishedAtIso: string;
  publishedLabel: string;
  category: 'FX & Fed' | 'NGN & CBN' | 'Gold & Commodities' | 'Crypto';
}

export interface ReferralClaimRecord {
  id: string;
  referrerUid: string;
  referredUid: string;
  referredName: string;
  referredHandle: string;
  rewardNgn: number;
  createdAtMs: number;
}

export interface ReferralRedemptionRecord {
  id: string;
  uid: string;
  userName: string;
  tierId: 'bronze' | 'silver' | 'gold';
  rewardTitle: string;
  rewardNgn: number;
  destination: string;
  status: 'recorded' | 'fulfilled';
  createdAtMs: number;
}

export interface ReferralHubState {
  invites: ReferralClaimRecord[];
  inviteCount: number;
  totalEarnedNgn: number;
  totalRedeemedNgn: number;
  availableRewardNgn: number;
  redemptions: ReferralRedemptionRecord[];
  wasReferred: boolean;
  referredByUid: string | null;
}

export interface AdminReferrerSummary {
  referrerUid: string;
  referrerName: string;
  referrerHandle: string;
  inviteCount: number;
  totalEarnedNgn: number;
  totalRedeemedNgn: number;
  availableRewardNgn: number;
  lastInviteAtMs: number;
  invites: ReferralClaimRecord[];
}

export interface AdminReferralsOverview {
  totalClaims: number;
  totalRewardNgn: number;
  pendingRedemptionsCount: number;
  referrers: AdminReferrerSummary[];
  redemptions: ReferralRedemptionRecord[];
}

export interface AudioSpaceParticipant {
  uid: string;
  name: string;
  handle: string;
  avatarUrl: string;
  role: 'host' | 'speaker' | 'listener';
  handRaised: boolean;
  joinedAtMs: number;
}

export interface AudioSpaceClip {
  id: string;
  speakerUid: string;
  speakerName: string;
  audioData: string;
  durationSec: number;
  createdAtMs: number;
}

export interface AudioSpaceMessage {
  id: string;
  senderUid: string;
  senderName: string;
  text: string;
  createdAtMs: number;
}

export interface LiveAudioSpace {
  id: string;
  hostUid: string;
  hostName: string;
  hostHandle: string;
  hostAvatarUrl: string;
  title: string;
  topic: string;
  category: 'Forex Class' | 'Market Talk' | 'Q&A' | 'Community';
  language: 'ha' | 'en' | 'bilingual';
  status: 'live' | 'ended';
  participants: AudioSpaceParticipant[];
  clips: AudioSpaceClip[];
  messages: AudioSpaceMessage[];
  reactions: { clap: number; fire: number; bulb: number; heart: number };
  createdAtMs: number;
  updatedAtMs: number;
}

export type PracticeOutcome = 'win' | 'loss' | 'breakeven' | 'studying';
export type PracticeEmotion = 'Calm' | 'Disciplined' | 'FOMO' | 'Impatient' | 'Confident';

export interface PracticeJournalEntry {
  id: string;
  pair: string;
  accountType?: 'live' | 'demo';
  direction: 'buy' | 'sell' | 'buy_demo' | 'sell_demo';
  session: 'London' | 'New York' | 'Asian' | 'Overlap';
  riskPct: number;
  rrRatio: number;
  pnlLabel?: string;
  outcome: PracticeOutcome;
  emotion: PracticeEmotion;
  setupReason: string;
  lessonLearned: string;
  createdAtMs: number;
}

const ARENA_PROGRESS_PREFIX = 'usyfx_arena_progress_v1_';
const JOURNAL_PREFIX = 'usyfx_practice_journal_v1_';
const NEWS_ALERT_PREFIX = 'usyfx_news_alerts_v1_';
const PENDING_REF_KEY = 'usyfx_pending_referral_uid_v1';
const VALID_UID_RE = /^[a-zA-Z0-9_-]{3,128}$/;

export function getTodayDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getYesterdayDateStr(): string {
  const d = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function loadUserArenaProgress(uid: string): UserArenaProgress {
  const fallback: UserArenaProgress = {
    xp: 0,
    streakDays: 0,
    lastCheckInDate: null,
    quizzesCompleted: 0,
    bestQuizScorePct: 0,
    completedQuizRoundDates: [],
  };
  if (typeof window === 'undefined' || !uid) return fallback;
  try {
    const raw = localStorage.getItem(`${ARENA_PROGRESS_PREFIX}${uid}`);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<UserArenaProgress>;
    return {
      xp: Math.max(0, Number(p.xp) || 0),
      streakDays: Math.max(0, Number(p.streakDays) || 0),
      lastCheckInDate: typeof p.lastCheckInDate === 'string' ? p.lastCheckInDate : null,
      quizzesCompleted: Math.max(0, Number(p.quizzesCompleted) || 0),
      bestQuizScorePct: Math.max(0, Math.min(100, Number(p.bestQuizScorePct) || 0)),
      completedQuizRoundDates: Array.isArray(p.completedQuizRoundDates)
        ? p.completedQuizRoundDates.filter((s): s is string => typeof s === 'string').slice(-30)
        : [],
    };
  } catch {
    return fallback;
  }
}

export function saveUserArenaProgress(uid: string, next: UserArenaProgress): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    localStorage.setItem(`${ARENA_PROGRESS_PREFIX}${uid}`, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
}

export function getArenaRankInfo(xp: number, lang: 'ha' | 'en'): {
  title: string;
  level: number;
  nextThreshold: number;
  progressPct: number;
} {
  if (xp < 150) {
    return {
      title: lang === 'ha' ? 'Mafari (Rookie)' : 'Rookie Learner',
      level: 1,
      nextThreshold: 150,
      progressPct: Math.round((xp / 150) * 100),
    };
  }
  if (xp < 500) {
    return {
      title: lang === 'ha' ? 'Mai Himma (Rising Trader)' : 'Rising Scholar',
      level: 2,
      nextThreshold: 500,
      progressPct: Math.round(((xp - 150) / 350) * 100),
    };
  }
  if (xp < 1200) {
    return {
      title: lang === 'ha' ? 'Gwani (Market Analyst)' : 'Market Analyst',
      level: 3,
      nextThreshold: 1200,
      progressPct: Math.round(((xp - 500) / 700) * 100),
    };
  }
  return {
    title: lang === 'ha' ? 'Jagora (USY FX Champion)' : 'USY FX Champion',
    level: 4,
    nextThreshold: 2500,
    progressPct: Math.min(100, Math.round(((xp - 1200) / 1300) * 100)),
  };
}

export function loadPracticeJournal(uid: string): PracticeJournalEntry[] {
  if (typeof window === 'undefined' || !uid) return [];
  try {
    const raw = localStorage.getItem(`${JOURNAL_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is PracticeJournalEntry => Boolean(item && typeof item.id === 'string'))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}

export function savePracticeJournal(uid: string, entries: PracticeJournalEntry[]): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    localStorage.setItem(`${JOURNAL_PREFIX}${uid}`, JSON.stringify(entries.slice(0, 120)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadNewsAlerts(uid: string): string[] {
  if (typeof window === 'undefined' || !uid) return [];
  try {
    const raw = localStorage.getItem(`${NEWS_ALERT_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveNewsAlerts(uid: string, ids: string[]): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    localStorage.setItem(`${NEWS_ALERT_PREFIX}${uid}`, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

export function capturePendingReferralFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const refParam = (url.searchParams.get('ref') || '').trim();
    if (refParam && VALID_UID_RE.test(refParam)) {
      localStorage.setItem(PENDING_REF_KEY, refParam);
      url.searchParams.delete('ref');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      return refParam;
    }
    const existing = localStorage.getItem(PENDING_REF_KEY);
    return existing && VALID_UID_RE.test(existing) ? existing : null;
  } catch {
    return null;
  }
}

export function clearPendingReferralUid(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(PENDING_REF_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function buildUserReferralLink(uid: string): string {
  if (typeof window === 'undefined' || !uid) return '';
  return `${window.location.origin}/?ref=${encodeURIComponent(uid)}`;
}

export function buildUserReferralCode(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `USY-${clean.slice(0, 6) || 'MEMBER'}`;
}

export const FOREX_QUIZ_BANK: QuizQuestion[] = [
  {
    id: 'q1',
    category: 'Risk',
    questionHa: 'Wanne adadin haɗari (Risk per trade) ne ya fi dacewa ga mai koyon Forex don kare asusunsa?',
    questionEn: 'What risk percentage per practice trade is widely taught for sustainable capital protection?',
    optionsHa: ['1% zuwa 2% na asusu', '25% na asusu', '50% idan ana da tabbas', '100% don sauri'],
    optionsEn: ['1% to 2% of account balance', '25% of account balance', '50% when confident', '100% for fast growth'],
    correctIndex: 0,
    explanationHa: 'Yin haɗarin 1%–2% kawai a kowane setup yana kare asusu daga rushewa idan aka yi asara sau da yawa a jere.',
    explanationEn: 'Risking 1%–2% keeps drawdowns small so a string of losses does not wipe out the account.',
  },
  {
    id: 'q2',
    category: 'Pips & Lots',
    questionHa: 'Idan asusunka yana da $500 kuma kana son risk 1% ($5) da Stop Loss 25 pips (pip value $10/std lot), wanne lot size ya dace?',
    questionEn: 'On a $500 balance risking 1% ($5) with a 25-pip stop loss ($10/pip per std lot), what is the position size?',
    optionsHa: ['0.02 lots (2 micro lots)', '0.20 lots (2 mini lots)', '1.00 standard lot', '0.50 lots'],
    optionsEn: ['0.02 lots (2 micro lots)', '0.20 lots (2 mini lots)', '1.00 standard lot', '0.50 lots'],
    correctIndex: 0,
    explanationHa: '$5 ÷ (25 pips × $10) = 0.02 lots. Lissafin lot size kafin shiga kasuwa yana kiyaye risk ɗinka.',
    explanationEn: '$5 ÷ (25 pips × $10) = 0.02 lots. Always compute position size before opening a demo setup.',
  },
  {
    id: 'q3',
    category: 'Price Action',
    questionHa: 'Me ake nufi da "Break of Structure (BOS)" a tsarin Price Action / SMC?',
    questionEn: 'In Price Action / Market Structure, what does "Break of Structure (BOS)" indicate?',
    optionsHa: [
      'Farashi ya karya matakin da ya gabata don ci gaba da trend',
      'Kasuwa ta rufe a ƙarshen mako',
      'Broker ya rufe asusun mutum',
      'Spread ya yi ƙanƙanta sosai',
    ],
    optionsEn: [
      'Price breaks a prior swing high/low in the direction of the trend',
      'The weekend market close',
      'A broker closing a demo account',
      'Zero spread during news',
    ],
    correctIndex: 0,
    explanationHa: 'BOS yana nuna ci gaban trend (kamar karya Higher High a Uptrend ko Lower Low a Downtrend).',
    explanationEn: 'BOS confirms trend continuation when price closes past a previous swing high or low.',
  },
  {
    id: 'q4',
    category: 'Sessions',
    questionHa: 'Wanne lokaci ne kasuwar London da New York suke haɗuwa (Overlap) inda liquidity ya fi yawa?',
    questionEn: 'Which trading window represents the London–New York session overlap with peak FX liquidity?',
    optionsHa: [
      '1:00 PM zuwa 5:00 PM WAT (Lokacin Najeriya)',
      '11:00 PM zuwa 2:00 AM WAT',
      'Asabar da safe',
      '5:00 AM zuwa 7:00 AM WAT',
    ],
    optionsEn: [
      '1:00 PM to 5:00 PM WAT (Nigerian time)',
      '11:00 PM to 2:00 AM WAT',
      'Saturday mornings',
      '5:00 AM to 7:00 AM WAT',
    ],
    correctIndex: 0,
    explanationHa: 'Tsakanin 1:00 PM da 5:00 PM WAT, bankunan London da New York suna buɗe tare, wanda ke sa spreads su ragu kuma motsi ya bayyana.',
    explanationEn: 'Between 1:00 PM and 5:00 PM WAT, both London and New York desks are active, bringing tighter spreads and cleaner liquidity.',
  },
  {
    id: 'q5',
    category: 'Psychology',
    questionHa: 'Me ake nufi da "Revenge Trading" a ilimin tunanin kasuwa?',
    questionEn: 'What does "Revenge Trading" mean in trading psychology?',
    optionsHa: [
      'Shiga wani trade da gaggawa cikin fushi don rama asarar da aka yi',
      'Yin amfani da Stop Loss mai kyau',
      'Rubuta darasi a cikin Trading Journal',
      'Rufe chart bayan an gama nazari',
    ],
    optionsEn: [
      'Jumping into impulsive trades out of anger to win back a loss quickly',
      'Using a pre-planned stop loss',
      'Recording a trade review in a journal',
      'Closing charts after daily analysis',
    ],
    correctIndex: 0,
    explanationHa: 'Revenge trading yana ɓata tsari da dokokin risk management. Idan ka yi asara, huta ka duba journal ɗinka.',
    explanationEn: 'Revenge trading overrides risk rules; stepping back and reviewing your journal protects discipline.',
  },
  {
    id: 'q6',
    category: 'Pips & Lots',
    questionHa: 'A mafi yawan currency pairs kamar EUR/USD, wanne lamba bayan decimal ke wakiltar pip guda?',
    questionEn: 'On most major pairs like EUR/USD, which decimal place represents 1 standard pip?',
    optionsHa: ['Lamba ta 4 bayan decimal (0.0001)', 'Lamba ta 1 bayan decimal (0.1)', 'Lamba ta 2 (0.01)', 'Lamba ta 6 (0.000001)'],
    optionsEn: ['The 4th decimal place (0.0001)', 'The 1st decimal place (0.1)', 'The 2nd decimal place (0.01)', 'The 6th decimal place (0.000001)'],
    correctIndex: 0,
    explanationHa: 'A EUR/USD, GBP/USD da sauransu, 0.0001 pip guda ne (yayin da pairs masu JPY ke amfani da 0.01).',
    explanationEn: 'Non-JPY pairs use 0.0001 for 1 pip, whereas JPY pairs like USD/JPY use 0.01.',
  },
  {
    id: 'q7',
    category: 'Risk',
    questionHa: 'Idan kana amfani da Risk-to-Reward Ratio na 1:3, nawa ne ribar da kake nema idan ka yi risk $10?',
    questionEn: 'With a 1:3 Risk-to-Reward ratio, what is your target gain when risking $10?',
    optionsHa: ['$30', '$10', '$13', '$3'],
    optionsEn: ['$30', '$10', '$13', '$3'],
    correctIndex: 0,
    explanationHa: '1:3 yana nufin kowace $1 ta haɗari tana da nufin $3; $10 × 3 = $30.',
    explanationEn: '1:3 aims for 3 units of reward per 1 unit risked ($10 × 3 = $30).',
  },
  {
    id: 'q8',
    category: 'Price Action',
    questionHa: 'Wanne candle pattern ke nuna ƙarfin masu saye (Buyers) a matakin Support?',
    questionEn: 'Which candlestick pattern near Support signals strong buyer rejection of lower prices?',
    optionsHa: ['Bullish Pin Bar / Hammer', 'Bearish Engulfing', 'Shooting Star a Resistance', 'Doji mai tsawo a sama'],
    optionsEn: ['Bullish Pin Bar / Hammer', 'Bearish Engulfing', 'Shooting Star at Resistance', 'Bearish Marubozu'],
    correctIndex: 0,
    explanationHa: 'Bullish Hammer yana da dogon wutsiya a ƙasa wanda ke nuna farashi ya sauka amma masu saye sun tura shi sama.',
    explanationEn: 'A Bullish Hammer shows a long lower wick where buyers rejected lower prices.',
  },
  {
    id: 'q9',
    category: 'Sessions',
    questionHa: 'Me ya sa ake shawartar masu koyo su kula da labarin US NFP (Non-Farm Payrolls)?',
    questionEn: 'Why do learners pay special attention to the monthly US Non-Farm Payrolls (NFP) release?',
    optionsHa: [
      'Yana haifar da babban motsi da faɗaɗar spread a USD da Gold',
      'Yana sa kasuwa ta tsaya cak har tsawon kwana 3',
      'Yana shafar Naira kawai ba Dala ba',
      'Yana rage darajar demo account',
    ],
    optionsEn: [
      'It triggers sharp volatility and wider spreads on USD pairs and Gold',
      'It halts markets for 3 days',
      'It only affects Naira',
      'It resets demo accounts',
    ],
    correctIndex: 0,
    explanationHa: 'NFP yana fitowa ranar Juma’ar farko ta wata; yana sa spreads su faɗaɗa kuma candles su yi tsalle da sauri.',
    explanationEn: 'NFP often causes rapid spikes and wider spreads around release time.',
  },
  {
    id: 'q10',
    category: 'Psychology',
    questionHa: 'Me ake nufi da FOMO a cikin kasuwar Forex?',
    questionEn: 'What does FOMO stand for when analyzing charts?',
    optionsHa: [
      'Fear Of Missing Out — tsoron kada a bar ka a baya har ka shiga trade babu shiri',
      'Fast Order Market Option',
      'Forex Official Margin Order',
      'First Open Market Order',
    ],
    optionsEn: [
      'Fear Of Missing Out — chasing a big candle without waiting for confirmation',
      'Fast Order Market Option',
      'Forex Official Margin Order',
      'First Open Market Order',
    ],
    correctIndex: 0,
    explanationHa: 'Bin dogon candle da ya riga ya tashi saboda FOMO yana sa mutum ya shiga a mummunan wuri.',
    explanationEn: 'Chasing already-extended moves out of FOMO usually leads to poor entries and wide stops.',
  },
];

export function pickQuizRound(roundSeed: number, count = 5): QuizQuestion[] {
  const pool = [...FOREX_QUIZ_BANK];
  // Deterministic rotation so replay gives fresh questions
  const start = (roundSeed * 3) % pool.length;
  const rotated = [...pool.slice(start), ...pool.slice(0, start)];
  return rotated.slice(0, Math.min(count, rotated.length));
}

export async function fetchMarketPulse(forceRefresh = false): Promise<{
  updatedAtMs: number;
  sourceNote: string;
  tickers: MarketTickerItem[];
  events: EconomicCalendarEvent[];
  newsFeed: MarketNewsItem[];
  disclaimer: string;
}> {
  const res = await fetch(`/api/market-pulse${forceRefresh ? '?refresh=1' : ''}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) {
    throw new Error(extractReadableError(data, 'Unable to load market pulse.'));
  }
  return {
    updatedAtMs: Number(data.updatedAtMs) || Date.now(),
    sourceNote: String(data.sourceNote || ''),
    tickers: Array.isArray(data.tickers) ? data.tickers : [],
    events: Array.isArray(data.events) ? data.events : [],
    newsFeed: Array.isArray(data.newsFeed) ? data.newsFeed : [],
    disclaimer: String(data.disclaimer || ''),
  };
}

export async function fetchGrowthHubState(uid: string): Promise<{
  leaderboard: LeaderboardEntry[];
  referrals: ReferralHubState;
  journal: PracticeJournalEntry[];
}> {
  const res = await fetch(`/api/growth/hub?uid=${encodeURIComponent(uid)}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) {
    throw new Error(extractReadableError(data, 'Unable to load community hub.'));
  }
  return {
    leaderboard: Array.isArray(data.leaderboard) ? data.leaderboard : [],
    referrals: data.referrals as ReferralHubState,
    journal: Array.isArray(data.journal) ? data.journal : [],
  };
}

export async function saveJournalEntryOnServer(params: {
  uid: string;
  entry: PracticeJournalEntry;
}): Promise<PracticeJournalEntry[]> {
  const res = await fetch('/api/growth/journal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) {
    return [];
  }
  return Array.isArray(data.journal) ? data.journal : [];
}

export async function deleteJournalEntryOnServer(params: {
  uid: string;
  entryId: string;
}): Promise<PracticeJournalEntry[]> {
  const res = await fetch('/api/growth/journal/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) {
    return [];
  }
  return Array.isArray(data.journal) ? data.journal : [];
}

export async function syncLeaderboardStats(params: {
  uid: string;
  name: string;
  handle: string;
  avatarUrl: string;
  verified: boolean;
  xp: number;
  streakDays: number;
  quizzesPassed: number;
  journalCount: number;
}): Promise<LeaderboardEntry[]> {
  const res = await fetch('/api/growth/leaderboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    throw new Error(extractReadableError(data, 'Unable to sync leaderboard.'));
  }
  return Array.isArray(data.leaderboard) ? data.leaderboard : [];
}

export async function claimReferralOnServer(params: {
  referrerUid: string;
  referredUid: string;
  referredName: string;
  referredHandle: string;
}): Promise<{ ok: boolean; alreadyClaimed?: boolean; welcomeBonusXp?: number }> {
  const res = await fetch('/api/growth/referral/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    return { ok: false };
  }
  return data as { ok: boolean; alreadyClaimed?: boolean; welcomeBonusXp?: number };
}

export async function redeemReferralReward(params: {
  uid: string;
  userName: string;
  tierId: 'bronze' | 'silver' | 'gold';
  destination: string;
}): Promise<ReferralRedemptionRecord> {
  const res = await fetch('/api/growth/referral/redeem', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) {
    throw new Error(extractReadableError(data, 'Unable to redeem reward right now.'));
  }
  return data.redemption as ReferralRedemptionRecord;
}

export async function fetchAdminReferralsOverview(
  idToken: string,
): Promise<AdminReferralsOverview> {
  const res = await fetch('/api/growth/admin/referrals', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) {
    throw new Error(extractReadableError(data, 'Unable to load admin referral tracker.'));
  }
  return {
    totalClaims: Number(data.totalClaims) || 0,
    totalRewardNgn: Number(data.totalRewardNgn) || 0,
    pendingRedemptionsCount: Number(data.pendingRedemptionsCount) || 0,
    referrers: Array.isArray(data.referrers) ? data.referrers : [],
    redemptions: Array.isArray(data.redemptions) ? data.redemptions : [],
  };
}

export async function updateAdminRedemptionStatus(params: {
  idToken: string;
  redemptionId: string;
  status: 'recorded' | 'fulfilled';
}): Promise<ReferralRedemptionRecord> {
  const res = await fetch('/api/growth/admin/mark-paid', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({
      redemptionId: params.redemptionId,
      status: params.status,
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) {
    throw new Error(extractReadableError(data, 'Unable to update payout status.'));
  }
  return data.redemption as ReferralRedemptionRecord;
}

export async function fetchAudioSpaces(): Promise<LiveAudioSpace[]> {
  const res = await fetch('/api/spaces', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) {
    throw new Error(extractReadableError(data, 'Unable to load audio spaces.'));
  }
  return Array.isArray(data.spaces) ? data.spaces : [];
}

export async function createAudioSpace(params: {
  hostUid: string;
  hostName: string;
  hostHandle: string;
  hostAvatarUrl: string;
  title: string;
  topic: string;
  category: LiveAudioSpace['category'];
  language: LiveAudioSpace['language'];
}): Promise<LiveAudioSpace> {
  const res = await fetch('/api/spaces/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) {
    throw new Error(extractReadableError(data, 'Unable to start audio space.'));
  }
  return data.space as LiveAudioSpace;
}

export async function performAudioSpaceAction(params: {
  spaceId: string;
  action: 'join' | 'leave' | 'raise_hand' | 'set_role' | 'speak_clip' | 'chat' | 'react' | 'end';
  actorUid: string;
  actorName: string;
  actorHandle: string;
  actorAvatarUrl: string;
  targetUid?: string;
  role?: 'speaker' | 'listener';
  audioData?: string;
  durationSec?: number;
  text?: string;
  reaction?: 'clap' | 'fire' | 'bulb' | 'heart';
}): Promise<LiveAudioSpace> {
  const res = await fetch('/api/spaces/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) {
    throw new Error(extractReadableError(data, 'Unable to update audio space.'));
  }
  return data.space as LiveAudioSpace;
}

// ============================================================================
// 4. LOW-DATA PROMO BANNER CONFIG (Tallan Data Lokacin Ƙarancin Network)
// ============================================================================

export interface DataPromoConfig {
  enabled: boolean;
  mode: 'smart_low_data' | 'always_show';
  headlineHa: string;
  headlineEn: string;
  promoOfferHa: string;
  promoOfferEn: string;
  ctaHa: string;
  ctaEn: string;
  updatedAtMs: number;
}

export const DEFAULT_DATA_PROMO_CONFIG: DataPromoConfig = {
  enabled: true,
  mode: 'smart_low_data',
  headlineHa: 'Datarka ta kusa ƙarewa ko network ya yi nauyi? Sayi Data mai sauƙi nan take!',
  headlineEn: 'Mobile data running low or slow? Top up fast & affordable bundles right here!',
  promoOfferHa: 'MTN · Airtel · Glo · 9mobile — Sauƙin farashi, tura kai tsaye cikin daƙiƙa!',
  promoOfferEn: 'MTN · Airtel · Glo · 9mobile — Instant delivery inside USY FX Data Hub.',
  ctaHa: 'Sayi Data Yanzu',
  ctaEn: 'Buy Data Now',
  updatedAtMs: 0,
};

export async function fetchDataPromoConfig(): Promise<DataPromoConfig> {
  try {
    const res = await fetch('/api/growth/data-promo', {
      headers: { Accept: 'application/json' },
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok || !data?.config) {
      return { ...DEFAULT_DATA_PROMO_CONFIG };
    }
    return { ...DEFAULT_DATA_PROMO_CONFIG, ...data.config };
  } catch {
    return { ...DEFAULT_DATA_PROMO_CONFIG };
  }
}

export async function saveAdminDataPromoConfig(
  idToken: string,
  patch: Partial<DataPromoConfig>,
): Promise<DataPromoConfig> {
  const res = await fetch('/api/growth/admin/data-promo', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok || !data?.config) {
    throw new Error(extractReadableError(data, 'Unable to save low-data promo settings.'));
  }
  return { ...DEFAULT_DATA_PROMO_CONFIG, ...data.config };
}

