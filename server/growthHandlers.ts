import fs from 'fs';
import os from 'os';
import path from 'path';
import type { IncomingMessage, ServerResponse } from 'http';
import {
  readJsonBody,
  sendJson,
  verifyFirebaseBearerUser,
  type ApiRequestLike,
  type ApiResponseLike,
} from './apiHandlers.ts';

const OWNER_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'usmanwadaalamin@gmail.com').toLowerCase();

async function verifyOwnerAdminCaller(req: ApiRequestLike | IncomingMessage): Promise<{
  uid: string;
  email: string;
} | null> {
  try {
    const user = await verifyFirebaseBearerUser(req);
    if (!user.emailVerified || user.email.toLowerCase() !== OWNER_ADMIN_EMAIL) {
      return null;
    }
    return { uid: user.uid, email: user.email };
  } catch {
    return null;
  }
}

const GROWTH_STORE_PATH = path.join(os.tmpdir(), 'usyfx-growth-hub-v1.json');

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

export interface TradeJournalRecord {
  id: string;
  pair: string;
  accountType?: 'live' | 'demo';
  direction: 'buy' | 'sell' | 'buy_demo' | 'sell_demo';
  session: 'London' | 'New York' | 'Asian' | 'Overlap';
  riskPct: number;
  rrRatio: number;
  pnlLabel?: string;
  outcome: 'win' | 'loss' | 'breakeven' | 'studying';
  emotion: 'Calm' | 'Disciplined' | 'Confident' | 'Impatient' | 'FOMO';
  setupReason: string;
  lessonLearned: string;
  aiReview?: string;
  createdAtMs: number;
}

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

const DEFAULT_DATA_PROMO: DataPromoConfig = {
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

interface PersistedGrowthStore {
  leaderboard: Record<string, LeaderboardEntry>;
  referralClaims: ReferralClaimRecord[];
  referralRedemptions: ReferralRedemptionRecord[];
  spaces: LiveAudioSpace[];
  journalByUid: Record<string, TradeJournalRecord[]>;
  dataPromo: DataPromoConfig;
}

function createEmptyStore(): PersistedGrowthStore {
  return {
    leaderboard: {},
    referralClaims: [],
    referralRedemptions: [],
    spaces: [],
    journalByUid: {},
    dataPromo: { ...DEFAULT_DATA_PROMO },
  };
}

let memoryStore: PersistedGrowthStore | null = null;

function loadGrowthStore(): PersistedGrowthStore {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(GROWTH_STORE_PATH)) {
      const raw = fs.readFileSync(GROWTH_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedGrowthStore>;
      memoryStore = {
        leaderboard:
          parsed.leaderboard && typeof parsed.leaderboard === 'object'
            ? parsed.leaderboard
            : {},
        referralClaims: Array.isArray(parsed.referralClaims)
          ? parsed.referralClaims
          : [],
        referralRedemptions: Array.isArray(parsed.referralRedemptions)
          ? parsed.referralRedemptions
          : [],
        spaces: Array.isArray(parsed.spaces) ? parsed.spaces : [],
        journalByUid:
          parsed.journalByUid && typeof parsed.journalByUid === 'object'
            ? parsed.journalByUid
            : {},
        dataPromo:
          parsed.dataPromo && typeof parsed.dataPromo === 'object'
            ? { ...DEFAULT_DATA_PROMO, ...parsed.dataPromo }
            : { ...DEFAULT_DATA_PROMO },
      };
      return memoryStore;
    }
  } catch {
    // Start fresh if store file cannot be parsed
  }
  memoryStore = createEmptyStore();
  return memoryStore;
}

function saveGrowthStore(store: PersistedGrowthStore): void {
  memoryStore = store;
  try {
    fs.writeFileSync(GROWTH_STORE_PATH, JSON.stringify(store), 'utf8');
  } catch {
    // Non-fatal in ephemeral read-only filesystems
  }
}

function sanitizeUid(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9_-]{3,128}$/.test(trimmed) ? trimmed : '';
}

function sanitizeString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

// ============================================================================
// 1. LIVE MARKET PULSE & ECONOMIC CALENDAR (Hausa + English Educational)
// ============================================================================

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

interface MarketCache {
  fetchedAtMs: number;
  tickers: MarketTickerItem[];
  events: EconomicCalendarEvent[];
  newsFeed: MarketNewsItem[];
  sourceNote: string;
}

let marketCache: MarketCache | null = null;

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatWatLabel(isoDate: string): string {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return isoDate;
  try {
    const formatted = new Intl.DateTimeFormat('en-NG', {
      timeZone: 'Africa/Lagos',
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(ts));
    return `${formatted} WAT`;
  } catch {
    return new Date(ts).toUTCString();
  }
}

function describeCalendarEvent(title: string, currency: string): {
  titleHa: string;
  meaningHa: string;
  meaningEn: string;
  learningTipHa: string;
  learningTipEn: string;
} {
  const lower = title.toLowerCase();
  if (lower.includes('cpi') || lower.includes('inflation')) {
    return {
      titleHa: `${currency}: Rahoton Hauhawar Farashi (${title})`,
      meaningHa: `Yana auna yadda farashin kaya ke ƙaruwa ko raguwa a ƙasar ${currency}. Babban banki yana amfani da shi wajen yanke shawarar interest rate.`,
      meaningEn: `Measures consumer inflation for ${currency}, directly guiding central bank interest rate expectations.`,
      learningTipHa: `Kula: Idan ya fito sama da hasashe, kuɗin ${currency} yakan ƙaru da sauri; ka kula da faɗaɗar spread.`,
      learningTipEn: `Note: Higher-than-forecast readings often strengthen ${currency}; watch volatility at release.`,
    };
  }
  if (
    lower.includes('non-farm') ||
    lower.includes('nfp') ||
    lower.includes('employment') ||
    lower.includes('unemployment') ||
    lower.includes('jobless') ||
    lower.includes('payroll')
  ) {
    return {
      titleHa: `${currency}: Labarin Aikin Yi (${title})`,
      meaningHa: `Yana nuna ƙarfin kasuwar aikin yi ta ${currency}. Labarin aiki mai ƙarfi yakan ƙara wa kuɗin ƙasa daraja.`,
      meaningEn: `Tracks labor-market strength and job growth for ${currency}, a primary driver of central bank policy.`,
      learningTipHa: `Kula: Yana kawo motsi mai zafi a pairs na ${currency} da Zinariya (XAU/USD).`,
      learningTipEn: `Note: Strong labor surprises frequently spark sharp directional swings across ${currency} pairs.`,
    };
  }
  if (
    lower.includes('rate') ||
    lower.includes('fomc') ||
    lower.includes('monetary') ||
    lower.includes('boj') ||
    lower.includes('boe') ||
    lower.includes('ecb') ||
    lower.includes('press conference') ||
    lower.includes('policy')
  ) {
    return {
      titleHa: `${currency}: Shawarar Babban Banki (${title})`,
      meaningHa: `Matakin kuɗin ruwa ko jawabin Babban Bankin ${currency}. Yana sa kasuwa ta juya sosai a cikin mintuna kaɗan.`,
      meaningEn: `Central bank interest rate decision or policy statement for ${currency}.`,
      learningTipHa: `Kula: Karanta jawabin da ke biye da sanarwar (forward guidance) don ganin alkiblar mako.`,
      learningTipEn: `Note: Policy guidance and tone often drive multi-session ${currency} trends.`,
    };
  }
  if (lower.includes('gdp')) {
    return {
      titleHa: `${currency}: Ci Gaban Tattalin Arziƙi — GDP (${title})`,
      meaningHa: `Yana auna jimlar ƙarfin tattalin arziƙin ƙasar ${currency} a cikin zango.`,
      meaningEn: `Measures broad economic growth and output for ${currency}.`,
      learningTipHa: `Kula: GDP mai kyau yana nuna lafiyar tattalin arziƙin ${currency}.`,
      learningTipEn: `Note: Stronger GDP growth typically supports ${currency} sentiment.`,
    };
  }
  if (
    lower.includes('pmi') ||
    lower.includes('manufacturing') ||
    lower.includes('services') ||
    lower.includes('retail') ||
    lower.includes('sales') ||
    lower.includes('ppi')
  ) {
    return {
      titleHa: `${currency}: Rahoton Ciniki da Masana'antu (${title})`,
      meaningHa: `Yana nuna yadda masana'antu ko cinikin yau da kullum ke gudana a ƙasar ${currency}.`,
      meaningEn: `Tracks business activity, producer prices, or consumer spending momentum for ${currency}.`,
      learningTipHa: `Kula: Lambobin da suka fi hasashe suna nuna ƙarfin kasuwanci a ${currency}.`,
      learningTipEn: `Note: Above-forecast readings point to healthier domestic demand in ${currency}.`,
    };
  }
  return {
    titleHa: `${currency}: ${title}`,
    meaningHa: `Sabon rahoton tattalin arziƙi na ${currency} wanda ke taimaka wa nazarin kasuwar Forex.`,
    meaningEn: `Scheduled ${currency} economic data release tracked by Forex traders.`,
    learningTipHa: `Kula da lokacin fitowarsa don tsara risk management da kyau.`,
    learningTipEn: `Compare actual outcome against forecast and previous figures at release time.`,
  };
}

function buildFallbackEvents(): EconomicCalendarEvent[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'fallback-cbn',
      currency: 'NGN',
      titleEn: 'CBN Nigeria FX & Monetary Watch',
      titleHa: 'NGN: Kula da Farashin Dala da Manufar CBN',
      impact: 'High',
      scheduledAtIso: nowIso,
      timeWindowLabel: formatWatLabel(nowIso),
      forecastLabel: '-',
      previousLabel: '-',
      meaningHa: 'Yana bin diddigin motsin Naira a kan Dala da matakan Babban Bankin Najeriya.',
      meaningEn: 'Tracks Nigerian Naira FX liquidity and CBN monetary updates.',
      learningTipHa: 'Kula da sanarwar CBN da farashin USD/NGN a kullum.',
      learningTipEn: 'Monitor CBN circulars alongside daily USD/NGN rates.',
    },
  ];
}

async function fetchLiveEconomicCalendar(): Promise<EconomicCalendarEvent[]> {
  try {
    const res = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {
      signal: AbortSignal.timeout(7000),
      headers: { Accept: 'application/json', 'User-Agent': 'USYFX-App/1.0' },
    });
    if (!res.ok) return buildFallbackEvents();
    const raw = (await res.json()) as Array<{
      title?: string;
      country?: string;
      date?: string;
      impact?: string;
      forecast?: string;
      previous?: string;
    }>;
    if (!Array.isArray(raw) || raw.length === 0) return buildFallbackEvents();

    const events: EconomicCalendarEvent[] = raw
      .filter((item) => item && typeof item.title === 'string' && typeof item.date === 'string')
      .map((item, idx) => {
        const titleEn = item.title!.trim();
        const currency = (item.country || 'USD').toUpperCase();
        const impact: 'High' | 'Medium' | 'Low' =
          item.impact === 'High' ? 'High' : item.impact === 'Medium' ? 'Medium' : 'Low';
        const iso = item.date!;
        const desc = describeCalendarEvent(titleEn, currency);
        return {
          id: `ff_${idx}_${currency}_${Date.parse(iso) || idx}`,
          currency,
          titleEn,
          titleHa: desc.titleHa,
          impact,
          scheduledAtIso: iso,
          timeWindowLabel: formatWatLabel(iso),
          forecastLabel: item.forecast && item.forecast.trim() ? item.forecast.trim() : '-',
          previousLabel: item.previous && item.previous.trim() ? item.previous.trim() : '-',
          meaningHa: desc.meaningHa,
          meaningEn: desc.meaningEn,
          learningTipHa: desc.learningTipHa,
          learningTipEn: desc.learningTipEn,
        };
      })
      .sort((a, b) => (Date.parse(a.scheduledAtIso) || 0) - (Date.parse(b.scheduledAtIso) || 0));

    return events;
  } catch {
    return buildFallbackEvents();
  }
}

function classifyNewsCategory(title: string): MarketNewsItem['category'] {
  const lower = title.toLowerCase();
  if (lower.includes('naira') || lower.includes('ngn') || lower.includes('cbn') || lower.includes('nigeria')) {
    return 'NGN & CBN';
  }
  if (lower.includes('gold') || lower.includes('xau') || lower.includes('oil') || lower.includes('silver')) {
    return 'Gold & Commodities';
  }
  if (lower.includes('bitcoin') || lower.includes('btc') || lower.includes('crypto') || lower.includes('ethereum')) {
    return 'Crypto';
  }
  return 'FX & Fed';
}

async function fetchLiveMarketNews(): Promise<MarketNewsItem[]> {
  try {
    const rssUrls = [
      'https://news.google.com/rss/search?q=forex+OR+%22Federal+Reserve%22+OR+%22Gold+price%22+OR+%22EUR%2FUSD%22+OR+inflation&hl=en-US&gl=US&ceid=US:en',
      'https://news.google.com/rss/search?q=Naira+OR+%22USD+NGN%22+OR+%22CBN%22+OR+Bitcoin&hl=en-NG&gl=NG&ceid=NG:en',
    ];
    const results = await Promise.all(
      rssUrls.map(async (url) => {
        try {
          const r = await fetch(url, {
            signal: AbortSignal.timeout(7000),
            headers: { 'User-Agent': 'Mozilla/5.0' },
          });
          if (!r.ok) return '';
          return await r.text();
        } catch {
          return '';
        }
      }),
    );

    const parsed: MarketNewsItem[] = [];
    const seenTitles = new Set<string>();

    for (const xml of results) {
      if (!xml) continue;
      for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
        const block = match[1];
        const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '';
        const rawLink = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '';
        const rawDate = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '';
        const rawSource = block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || '';

        const title = decodeXmlEntities(rawTitle);
        const link = decodeXmlEntities(rawLink);
        const source = decodeXmlEntities(rawSource) || 'Market Wire';
        const ts = Date.parse(decodeXmlEntities(rawDate));
        if (!title || !link || !Number.isFinite(ts)) continue;
        const norm = title.toLowerCase();
        if (seenTitles.has(norm)) continue;
        seenTitles.add(norm);

        const iso = new Date(ts).toISOString();
        parsed.push({
          id: `news_${ts}_${Math.random().toString(36).slice(2, 6)}`,
          title,
          source,
          link,
          publishedAtIso: iso,
          publishedLabel: formatWatLabel(iso),
          category: classifyNewsCategory(title),
        });
      }
    }

    parsed.sort(
      (a, b) => Date.parse(b.publishedAtIso) - Date.parse(a.publishedAtIso),
    );
    return parsed.slice(0, 35);
  } catch {
    return [];
  }
}

async function fetchLiveMarketTickers(): Promise<{ tickers: MarketTickerItem[]; sourceNote: string }> {
  const now = Date.now();
  if (marketCache && now - marketCache.fetchedAtMs < 3 * 60 * 1000) {
    return { tickers: marketCache.tickers, sourceNote: marketCache.sourceNote };
  }

  type CryptoRates = Record<string, { usd?: number; usd_24h_change?: number }>;

  const [fxRates, cryptoData] = await Promise.all([
    (async (): Promise<Record<string, number> | null> => {
      try {
        const res = await fetch('https://open.er-api.com/v6/latest/USD', {
          signal: AbortSignal.timeout(5000),
          headers: { Accept: 'application/json' },
        });
        if (res.ok) {
          const json = (await res.json()) as { rates?: Record<string, number> };
          if (json && json.rates && typeof json.rates === 'object') {
            return json.rates;
          }
        }
      } catch {
        // Ignore network errors cleanly
      }
      return null;
    })(),
    (async (): Promise<CryptoRates | null> => {
      try {
        const res = await fetch(
          'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,pax-gold&vs_currencies=usd&include_24hr_change=true',
          {
            signal: AbortSignal.timeout(5000),
            headers: { Accept: 'application/json' },
          },
        );
        if (res.ok) {
          const json = (await res.json()) as CryptoRates;
          if (json && typeof json === 'object') {
            return json;
          }
        }
      } catch {
        // Ignore network errors cleanly
      }
      return null;
    })(),
  ]);

  const usdToNgn = fxRates?.['NGN'];
  const usdToEur = fxRates?.['EUR'];
  const usdToGbp = fxRates?.['GBP'];
  const usdToJpy = fxRates?.['JPY'];

  const btc = cryptoData?.['bitcoin'];
  const eth = cryptoData?.['ethereum'];
  const paxg = cryptoData?.['pax-gold'];

  const tickers: MarketTickerItem[] = [
    {
      symbol: 'USD/NGN',
      label: 'Dala zuwa Naira',
      priceDisplay:
        typeof usdToNgn === 'number' && Number.isFinite(usdToNgn)
          ? `₦${usdToNgn.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`
          : 'Unavailable',
      changePct24h: null,
      category: 'NGN',
      noteHa: 'Farashin canjin Dalar Amurka 1 zuwa Naira.',
      noteEn: 'Reference US Dollar to Nigerian Naira exchange rate.',
      live: typeof usdToNgn === 'number',
    },
    {
      symbol: 'EUR/USD',
      label: 'Euro / US Dollar',
      priceDisplay:
        typeof usdToEur === 'number' && usdToEur > 0
          ? (1 / usdToEur).toFixed(4)
          : 'Unavailable',
      changePct24h: null,
      category: 'FX',
      noteHa: 'Pair mafi girman hada-hada a duniya (Major FX).',
      noteEn: 'World’s most traded major currency pair.',
      live: typeof usdToEur === 'number',
    },
    {
      symbol: 'GBP/USD',
      label: 'British Pound / USD',
      priceDisplay:
        typeof usdToGbp === 'number' && usdToGbp > 0
          ? (1 / usdToGbp).toFixed(4)
          : 'Unavailable',
      changePct24h: null,
      category: 'FX',
      noteHa: 'Yana motsi sosai a lokacin kasuwar London.',
      noteEn: 'Active major pair during London & New York sessions.',
      live: typeof usdToGbp === 'number',
    },
    {
      symbol: 'USD/JPY',
      label: 'US Dollar / Japanese Yen',
      priceDisplay:
        typeof usdToJpy === 'number' && Number.isFinite(usdToJpy)
          ? usdToJpy.toFixed(2)
          : 'Unavailable',
      changePct24h: null,
      category: 'FX',
      noteHa: 'Babban pair na kasuwar Tokyo & New York.',
      noteEn: 'Key liquidity gauge between Tokyo and New York sessions.',
      live: typeof usdToJpy === 'number',
    },
    {
      symbol: 'XAU/USD',
      label: 'Gold Spot Proxy (1 oz)',
      priceDisplay:
        typeof paxg?.usd === 'number' && Number.isFinite(paxg.usd)
          ? `$${paxg.usd.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
          : 'Unavailable',
      changePct24h:
        typeof paxg?.usd_24h_change === 'number'
          ? Number(paxg.usd_24h_change.toFixed(2))
          : null,
      category: 'Metals',
      noteHa: 'Zinariya tana kula da CPI, FOMC, da NFP.',
      noteEn: 'Gold price reacts sharply to inflation & US rate outlook.',
      live: typeof paxg?.usd === 'number',
    },
    {
      symbol: 'BTC/USD',
      label: 'Bitcoin',
      priceDisplay:
        typeof btc?.usd === 'number' && Number.isFinite(btc.usd)
          ? `$${btc.usd.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
          : 'Unavailable',
      changePct24h:
        typeof btc?.usd_24h_change === 'number'
          ? Number(btc.usd_24h_change.toFixed(2))
          : null,
      category: 'Crypto',
      noteHa: 'Babban kuɗin intanet na Crypto (24/7 market).',
      noteEn: 'Benchmark 24/7 digital asset market.',
      live: typeof btc?.usd === 'number',
    },
    {
      symbol: 'ETH/USD',
      label: 'Ethereum',
      priceDisplay:
        typeof eth?.usd === 'number' && Number.isFinite(eth.usd)
          ? `$${eth.usd.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
          : 'Unavailable',
      changePct24h:
        typeof eth?.usd_24h_change === 'number'
          ? Number(eth.usd_24h_change.toFixed(2))
          : null,
      category: 'Crypto',
      noteHa: 'Babban network na smart contracts.',
      noteEn: 'Leading smart-contract digital asset.',
      live: typeof eth?.usd === 'number',
    },
  ];

  const hasAnyLive = tickers.some((t) => t.live);
  const sourceNote = hasAnyLive
    ? 'Live FX, Economic Calendar & Breaking News Feeds (Real-Time Reference)'
    : 'Live rate feeds temporarily unavailable — check network or refresh shortly.';

  return { tickers, sourceNote };
}

export async function handleMarketPulse(
  req: ApiRequestLike | IncomingMessage,
  res: ApiResponseLike | ServerResponse,
): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  if (method !== 'GET') {
    sendJson(res, 405, { error: 'Use GET for /api/market-pulse.' });
    return;
  }

  const parsedUrl = new URL(req.url || '/api/market-pulse', 'http://localhost');
  const forceRefresh = parsedUrl.searchParams.get('refresh') === '1';
  const now = Date.now();

  if (!forceRefresh && marketCache && now - marketCache.fetchedAtMs < 2 * 60 * 1000) {
    sendJson(res, 200, {
      ok: true,
      updatedAtMs: marketCache.fetchedAtMs,
      sourceNote: marketCache.sourceNote,
      tickers: marketCache.tickers,
      events: marketCache.events,
      newsFeed: marketCache.newsFeed,
      disclaimer:
        'Usy FX Academy provides Forex education and market intelligence tools only, not financial advice or guaranteed returns. / Usy FX Academy yana ba da ilimi da labaran kasuwa ne kawai, ba shawarar zuba jari ko garantin riba ba.',
    });
    return;
  }

  const [tickerBundle, events, newsFeed] = await Promise.all([
    fetchLiveMarketTickers(),
    fetchLiveEconomicCalendar(),
    fetchLiveMarketNews(),
  ]);

  marketCache = {
    fetchedAtMs: now,
    tickers: tickerBundle.tickers,
    events,
    newsFeed,
    sourceNote: tickerBundle.sourceNote,
  };

  sendJson(res, 200, {
    ok: true,
    updatedAtMs: now,
    sourceNote: tickerBundle.sourceNote,
    tickers: tickerBundle.tickers,
    events,
    newsFeed,
    disclaimer:
      'Usy FX Academy provides Forex education and market intelligence tools only, not financial advice or guaranteed returns. / Usy FX Academy yana ba da ilimi da labaran kasuwa ne kawai, ba shawarar zuba jari ko garantin riba ba.',
  });
}

// ============================================================================
// 2. GROWTH HUB: LEADERBOARD + REFERRAL & REWARDS
// ============================================================================

export async function handleGrowthHub(
  req: ApiRequestLike | IncomingMessage,
  res: ApiResponseLike | ServerResponse,
): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const parsedUrl = new URL(req.url || '/api/growth/hub', 'http://localhost');
  const subParam = (parsedUrl.searchParams.get('sub') || '').replace(/^\/+|\/+$/g, '');
  const subPath =
    subParam ||
    parsedUrl.pathname.replace(/^\/api\/growth\/?/, '').replace(/\/+$/, '');
  const store = loadGrowthStore();

  if (method === 'GET' && (subPath === '' || subPath === 'hub')) {
    const uid = sanitizeUid(parsedUrl.searchParams.get('uid'));
    const leaderboard = Object.values(store.leaderboard)
      .sort((a, b) => b.xp - a.xp || b.streakDays - a.streakDays)
      .slice(0, 50);

    const myReferrals = uid
      ? store.referralClaims
          .filter((r) => r.referrerUid === uid)
          .sort((a, b) => b.createdAtMs - a.createdAtMs)
      : [];
    const myRedemptions = uid
      ? store.referralRedemptions
          .filter((r) => r.uid === uid)
          .sort((a, b) => b.createdAtMs - a.createdAtMs)
      : [];
    const claimedBy = uid
      ? store.referralClaims.find((r) => r.referredUid === uid) ?? null
      : null;

    const totalEarnedNgn = myReferrals.reduce((sum, r) => sum + r.rewardNgn, 0);
    const totalRedeemedNgn = myRedemptions.reduce((sum, r) => sum + r.rewardNgn, 0);

    const journal = uid && Array.isArray(store.journalByUid[uid]) ? store.journalByUid[uid] : [];

    sendJson(res, 200, {
      ok: true,
      leaderboard,
      journal,
      referrals: {
        invites: myReferrals,
        inviteCount: myReferrals.length,
        totalEarnedNgn,
        totalRedeemedNgn,
        availableRewardNgn: Math.max(0, totalEarnedNgn - totalRedeemedNgn),
        redemptions: myRedemptions,
        wasReferred: Boolean(claimedBy),
        referredByUid: claimedBy?.referrerUid ?? null,
      },
    });
    return;
  }

  if (method === 'GET' && subPath === 'admin/referrals') {
    const admin = await verifyOwnerAdminCaller(req);
    if (!admin) {
      sendJson(res, 403, { error: 'Owner admin access required.' });
      return;
    }

    const grouped = new Map<
      string,
      {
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
    >();

    for (const claim of store.referralClaims) {
      const lbEntry = store.leaderboard[claim.referrerUid];
      const existing = grouped.get(claim.referrerUid);
      if (!existing) {
        grouped.set(claim.referrerUid, {
          referrerUid: claim.referrerUid,
          referrerName: lbEntry?.name || 'USY FX Member',
          referrerHandle: lbEntry?.handle || '',
          inviteCount: 1,
          totalEarnedNgn: claim.rewardNgn,
          totalRedeemedNgn: 0,
          availableRewardNgn: claim.rewardNgn,
          lastInviteAtMs: claim.createdAtMs,
          invites: [claim],
        });
      } else {
        existing.inviteCount += 1;
        existing.totalEarnedNgn += claim.rewardNgn;
        existing.lastInviteAtMs = Math.max(existing.lastInviteAtMs, claim.createdAtMs);
        existing.invites.push(claim);
      }
    }

    for (const red of store.referralRedemptions) {
      const entry = grouped.get(red.uid);
      if (entry) {
        entry.totalRedeemedNgn += red.rewardNgn;
      }
    }

    const referrers = Array.from(grouped.values())
      .map((item) => ({
        ...item,
        availableRewardNgn: Math.max(0, item.totalEarnedNgn - item.totalRedeemedNgn),
        invites: [...item.invites].sort((a, b) => b.createdAtMs - a.createdAtMs),
      }))
      .sort((a, b) => b.inviteCount - a.inviteCount || b.lastInviteAtMs - a.lastInviteAtMs);

    const redemptions = [...store.referralRedemptions].sort(
      (a, b) => b.createdAtMs - a.createdAtMs,
    );
    const totalClaims = store.referralClaims.length;
    const totalRewardNgn = store.referralClaims.reduce((sum, r) => sum + r.rewardNgn, 0);
    const pendingRedemptionsCount = redemptions.filter((r) => r.status === 'recorded').length;

    sendJson(res, 200, {
      ok: true,
      totalClaims,
      totalRewardNgn,
      pendingRedemptionsCount,
      referrers,
      redemptions,
    });
    return;
  }

  if (method === 'GET' && subPath === 'data-promo') {
    sendJson(res, 200, {
      ok: true,
      config: store.dataPromo || { ...DEFAULT_DATA_PROMO },
    });
    return;
  }

  if (method !== 'POST') {
    sendJson(res, 405, { error: 'Unsupported method for /api/growth.' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON body.' });
    return;
  }

  if (subPath === 'leaderboard') {
    const uid = sanitizeUid(body.uid);
    if (!uid) {
      sendJson(res, 400, { error: 'Valid uid is required.' });
      return;
    }
    const name = sanitizeString(body.name, 80) || 'USY FX Learner';
    const handle = sanitizeString(body.handle, 40) || '@learner';
    const avatarUrl = sanitizeString(body.avatarUrl, 500);
    const verified = Boolean(body.verified);
    const xp = Math.max(0, Math.min(500000, Math.round(Number(body.xp) || 0)));
    const streakDays = Math.max(0, Math.min(3650, Math.round(Number(body.streakDays) || 0)));
    const quizzesPassed = Math.max(0, Math.min(10000, Math.round(Number(body.quizzesPassed) || 0)));
    const journalCount = Math.max(0, Math.min(10000, Math.round(Number(body.journalCount) || 0)));
    const referralsCount = store.referralClaims.filter((r) => r.referrerUid === uid).length;

    const existing = store.leaderboard[uid];
    store.leaderboard[uid] = {
      uid,
      name,
      handle,
      avatarUrl,
      verified,
      xp: Math.max(existing?.xp ?? 0, xp),
      streakDays: Math.max(existing?.streakDays ?? 0, streakDays),
      quizzesPassed: Math.max(existing?.quizzesPassed ?? 0, quizzesPassed),
      journalCount: Math.max(existing?.journalCount ?? 0, journalCount),
      referralsCount,
      updatedAtMs: Date.now(),
    };

    // Trim store cleanly if huge
    const allEntries = Object.values(store.leaderboard);
    if (allEntries.length > 300) {
      allEntries.sort((a, b) => b.xp - a.xp);
      store.leaderboard = Object.fromEntries(allEntries.slice(0, 250).map((e) => [e.uid, e]));
    }

    saveGrowthStore(store);
    const leaderboard = Object.values(store.leaderboard)
      .sort((a, b) => b.xp - a.xp || b.streakDays - a.streakDays)
      .slice(0, 50);
    sendJson(res, 200, { ok: true, entry: store.leaderboard[uid], leaderboard });
    return;
  }

  if (subPath === 'referral/claim') {
    const referrerUid = sanitizeUid(body.referrerUid);
    const referredUid = sanitizeUid(body.referredUid);
    const referredName = sanitizeString(body.referredName, 80) || 'New Member';
    const referredHandle = sanitizeString(body.referredHandle, 40) || '@member';

    if (!referrerUid || !referredUid) {
      sendJson(res, 400, { error: 'Both referrerUid and referredUid are required.' });
      return;
    }
    if (referrerUid === referredUid) {
      sendJson(res, 200, { ok: false, reason: 'self_referral' });
      return;
    }
    const alreadyClaimed = store.referralClaims.some((r) => r.referredUid === referredUid);
    if (alreadyClaimed) {
      sendJson(res, 200, { ok: true, alreadyClaimed: true });
      return;
    }

    const claim: ReferralClaimRecord = {
      id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      referrerUid,
      referredUid,
      referredName,
      referredHandle,
      rewardNgn: 100,
      createdAtMs: Date.now(),
    };
    store.referralClaims.unshift(claim);
    if (store.referralClaims.length > 600) {
      store.referralClaims = store.referralClaims.slice(0, 600);
    }

    if (store.leaderboard[referrerUid]) {
      store.leaderboard[referrerUid].referralsCount += 1;
      store.leaderboard[referrerUid].xp += 150;
      store.leaderboard[referrerUid].updatedAtMs = Date.now();
    }
    if (store.leaderboard[referredUid]) {
      store.leaderboard[referredUid].xp += 50;
      store.leaderboard[referredUid].updatedAtMs = Date.now();
    }

    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, claim, welcomeBonusXp: 50, referrerBonusXp: 150 });
    return;
  }

  if (subPath === 'referral/redeem') {
    const uid = sanitizeUid(body.uid);
    const userName = sanitizeString(body.userName, 80) || 'Member';
    const destination = sanitizeString(body.destination, 120);
    const tierId =
      body.tierId === 'bronze' || body.tierId === 'silver' || body.tierId === 'gold'
        ? body.tierId
        : null;

    if (!uid || !tierId || !destination) {
      sendJson(res, 400, { error: 'User, reward tier, and phone/email destination are required.' });
      return;
    }

    const tierConfig = {
      bronze: { minInvites: 3, rewardNgn: 300, rewardTitle: 'Bronze Reward · ₦300 Data / Bonus' },
      silver: { minInvites: 10, rewardNgn: 1000, rewardTitle: 'Silver Reward · ₦1,000 Ambassador Bonus' },
      gold: { minInvites: 25, rewardNgn: 2500, rewardTitle: 'Gold Reward · ₦2,500 VIP / Data Credit' },
    }[tierId];

    const myInvites = store.referralClaims.filter((r) => r.referrerUid === uid).length;
    if (myInvites < tierConfig.minInvites) {
      sendJson(res, 400, {
        error: `You need ${tierConfig.minInvites} invited friends to unlock ${tierConfig.rewardTitle}.`,
      });
      return;
    }

    const totalEarned = myInvites * 100;
    const totalRedeemed = store.referralRedemptions
      .filter((r) => r.uid === uid)
      .reduce((sum, r) => sum + r.rewardNgn, 0);
    if (totalEarned - totalRedeemed < tierConfig.rewardNgn) {
      sendJson(res, 400, {
        error: 'Available referral reward balance is not enough for this redemption.',
      });
      return;
    }

    const record: ReferralRedemptionRecord = {
      id: `red_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      uid,
      userName,
      tierId,
      rewardTitle: tierConfig.rewardTitle,
      rewardNgn: tierConfig.rewardNgn,
      destination,
      status: 'recorded',
      createdAtMs: Date.now(),
    };
    store.referralRedemptions.unshift(record);
    if (store.referralRedemptions.length > 300) {
      store.referralRedemptions = store.referralRedemptions.slice(0, 300);
    }
    saveGrowthStore(store);

    sendJson(res, 200, { ok: true, redemption: record });
    return;
  }

  if (subPath === 'admin/mark-paid') {
    const admin = await verifyOwnerAdminCaller(req);
    if (!admin) {
      sendJson(res, 403, { error: 'Owner admin access required.' });
      return;
    }
    const redemptionId = sanitizeString(body.redemptionId, 80);
    const nextStatus = body.status === 'recorded' ? 'recorded' : 'fulfilled';
    const record = store.referralRedemptions.find((r) => r.id === redemptionId);
    if (!record) {
      sendJson(res, 404, { error: 'Redemption request not found.' });
      return;
    }
    record.status = nextStatus;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, redemption: record });
    return;
  }

  if (subPath === 'journal') {
    const uid = sanitizeUid(body.uid);
    const entryRaw = body.entry as Partial<TradeJournalRecord> | undefined;
    if (!uid || !entryRaw || typeof entryRaw.pair !== 'string') {
      sendJson(res, 400, { error: 'Valid uid and trade journal entry are required.' });
      return;
    }
    const existingList = Array.isArray(store.journalByUid[uid]) ? store.journalByUid[uid] : [];
    const entryId = sanitizeString(entryRaw.id, 80) || `trd_${Date.now()}`;
    const record: TradeJournalRecord = {
      id: entryId,
      pair: sanitizeString(entryRaw.pair, 24) || 'EUR/USD',
      accountType: entryRaw.accountType === 'demo' ? 'demo' : 'live',
      direction:
        entryRaw.direction === 'sell' ||
        entryRaw.direction === 'buy_demo' ||
        entryRaw.direction === 'sell_demo'
          ? entryRaw.direction
          : 'buy',
      session:
        entryRaw.session === 'New York' ||
        entryRaw.session === 'Overlap' ||
        entryRaw.session === 'Asian'
          ? entryRaw.session
          : 'London',
      riskPct: Math.max(0.1, Math.min(100, Number(entryRaw.riskPct) || 1)),
      rrRatio: Math.max(0.1, Math.min(50, Number(entryRaw.rrRatio) || 1.5)),
      pnlLabel: sanitizeString(entryRaw.pnlLabel, 40),
      outcome:
        entryRaw.outcome === 'loss' ||
        entryRaw.outcome === 'breakeven' ||
        entryRaw.outcome === 'studying'
          ? entryRaw.outcome
          : 'win',
      emotion:
        entryRaw.emotion === 'Disciplined' ||
        entryRaw.emotion === 'Confident' ||
        entryRaw.emotion === 'Impatient' ||
        entryRaw.emotion === 'FOMO'
          ? entryRaw.emotion
          : 'Calm',
      setupReason: sanitizeString(entryRaw.setupReason, 600),
      lessonLearned: sanitizeString(entryRaw.lessonLearned, 600),
      aiReview: sanitizeString(entryRaw.aiReview, 1200),
      createdAtMs: Number(entryRaw.createdAtMs) || Date.now(),
    };
    const nextList = [record, ...existingList.filter((item) => item.id !== record.id)].slice(0, 120);
    store.journalByUid[uid] = nextList;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, entry: record, journal: nextList });
    return;
  }

  if (subPath === 'journal/delete') {
    const uid = sanitizeUid(body.uid);
    const entryId = sanitizeString(body.entryId, 80);
    if (!uid || !entryId) {
      sendJson(res, 400, { error: 'Valid uid and entryId are required.' });
      return;
    }
    const existingList = Array.isArray(store.journalByUid[uid]) ? store.journalByUid[uid] : [];
    const nextList = existingList.filter((item) => item.id !== entryId);
    store.journalByUid[uid] = nextList;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, journal: nextList });
    return;
  }

  if (subPath === 'admin/data-promo') {
    const admin = await verifyOwnerAdminCaller(req);
    if (!admin) {
      sendJson(res, 403, { error: 'Owner admin access required.' });
      return;
    }
    const prev = store.dataPromo || { ...DEFAULT_DATA_PROMO };
    const nextConfig: DataPromoConfig = {
      enabled: typeof body.enabled === 'boolean' ? body.enabled : prev.enabled,
      mode: body.mode === 'always_show' ? 'always_show' : 'smart_low_data',
      headlineHa: sanitizeString(body.headlineHa, 180) || prev.headlineHa,
      headlineEn: sanitizeString(body.headlineEn, 180) || prev.headlineEn,
      promoOfferHa: sanitizeString(body.promoOfferHa, 220) || prev.promoOfferHa,
      promoOfferEn: sanitizeString(body.promoOfferEn, 220) || prev.promoOfferEn,
      ctaHa: sanitizeString(body.ctaHa, 40) || prev.ctaHa,
      ctaEn: sanitizeString(body.ctaEn, 40) || prev.ctaEn,
      updatedAtMs: Date.now(),
    };
    store.dataPromo = nextConfig;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, config: nextConfig });
    return;
  }

  sendJson(res, 404, { error: `Unknown growth endpoint: ${subPath}` });
}

// ============================================================================
// 3. LIVE AUDIO SPACES (Dandalin Murya Kai-tsaye)
// ============================================================================

export async function handleAudioSpaces(
  req: ApiRequestLike | IncomingMessage,
  res: ApiResponseLike | ServerResponse,
): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const store = loadGrowthStore();

  // Auto-expire inactive spaces older than 12 hours
  const cutoff = Date.now() - 12 * 60 * 60 * 1000;
  for (const sp of store.spaces) {
    if (sp.status === 'live' && sp.updatedAtMs < cutoff) {
      sp.status = 'ended';
    }
  }

  if (method === 'GET') {
    const spaces = [...store.spaces]
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'live' ? -1 : 1;
        return b.updatedAtMs - a.updatedAtMs;
      })
      .slice(0, 25);
    sendJson(res, 200, { ok: true, spaces });
    return;
  }

  if (method !== 'POST') {
    sendJson(res, 405, { error: 'Unsupported method for /api/spaces.' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON payload.' });
    return;
  }

  const parsedUrl = new URL(req.url || '/api/spaces', 'http://localhost');
  const subParam = (parsedUrl.searchParams.get('sub') || '').replace(/^\/+|\/+$/g, '');
  const subPath =
    subParam ||
    parsedUrl.pathname.replace(/^\/api\/spaces\/?/, '').replace(/\/+$/, '');

  // Create new space
  if (!subPath || subPath === 'create') {
    const hostUid = sanitizeUid(body.hostUid);
    const title = sanitizeString(body.title, 100);
    if (!hostUid || title.length < 3) {
      sendJson(res, 400, { error: 'Room title (min 3 chars) and hostUid are required.' });
      return;
    }
    const hostName = sanitizeString(body.hostName, 80) || 'Host';
    const hostHandle = sanitizeString(body.hostHandle, 40) || '@host';
    const hostAvatarUrl = sanitizeString(body.hostAvatarUrl, 500);
    const topic = sanitizeString(body.topic, 220) || 'Live Forex Q&A and Community Session';
    const category =
      body.category === 'Forex Class' ||
      body.category === 'Market Talk' ||
      body.category === 'Q&A' ||
      body.category === 'Community'
        ? body.category
        : 'Forex Class';
    const language =
      body.language === 'ha' || body.language === 'en' || body.language === 'bilingual'
        ? body.language
        : 'bilingual';

    const now = Date.now();
    const space: LiveAudioSpace = {
      id: `space_${now}_${Math.random().toString(36).slice(2, 7)}`,
      hostUid,
      hostName,
      hostHandle,
      hostAvatarUrl,
      title,
      topic,
      category,
      language,
      status: 'live',
      participants: [
        {
          uid: hostUid,
          name: hostName,
          handle: hostHandle,
          avatarUrl: hostAvatarUrl,
          role: 'host',
          handRaised: false,
          joinedAtMs: now,
        },
      ],
      clips: [],
      messages: [
        {
          id: `smsg_${now}`,
          senderUid: hostUid,
          senderName: hostName,
          text:
            language === 'en'
              ? `Welcome to "${title}"! Tap Raise Hand if you want to speak.`
              : `Barka da zuwa "${title}"! Danna Ɗaga Hannu idan kana son magana.`,
          createdAtMs: now,
        },
      ],
      reactions: { clap: 0, fire: 0, bulb: 0, heart: 0 },
      createdAtMs: now,
      updatedAtMs: now,
    };

    store.spaces.unshift(space);
    if (store.spaces.length > 35) {
      store.spaces = store.spaces.slice(0, 35);
    }
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }

  // Space actions: /api/spaces/action
  const spaceId = sanitizeString(body.spaceId, 80);
  const action = sanitizeString(body.action, 40);
  const actorUid = sanitizeUid(body.actorUid);

  const space = store.spaces.find((s) => s.id === spaceId);
  if (!space) {
    sendJson(res, 404, { error: 'Audio space not found.' });
    return;
  }
  if (!actorUid) {
    sendJson(res, 400, { error: 'actorUid is required.' });
    return;
  }

  const actorName = sanitizeString(body.actorName, 80) || 'Member';
  const actorHandle = sanitizeString(body.actorHandle, 40) || '@member';
  const actorAvatarUrl = sanitizeString(body.actorAvatarUrl, 500);
  const now = Date.now();

  if (action === 'join') {
    const existing = space.participants.find((p) => p.uid === actorUid);
    if (!existing) {
      space.participants.push({
        uid: actorUid,
        name: actorName,
        handle: actorHandle,
        avatarUrl: actorAvatarUrl,
        role: actorUid === space.hostUid ? 'host' : 'listener',
        handRaised: false,
        joinedAtMs: now,
      });
    }
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }

  if (action === 'leave') {
    if (actorUid !== space.hostUid) {
      space.participants = space.participants.filter((p) => p.uid !== actorUid);
    }
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }

  if (action === 'raise_hand') {
    let p = space.participants.find((item) => item.uid === actorUid);
    if (!p) {
      p = {
        uid: actorUid,
        name: actorName,
        handle: actorHandle,
        avatarUrl: actorAvatarUrl,
        role: 'listener',
        handRaised: true,
        joinedAtMs: now,
      };
      space.participants.push(p);
    } else {
      p.handRaised = !p.handRaised;
    }
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }

  if (action === 'set_role') {
    if (actorUid !== space.hostUid) {
      sendJson(res, 403, { error: 'Only the host can promote or mute speakers.' });
      return;
    }
    const targetUid = sanitizeUid(body.targetUid);
    const nextRole = body.role === 'speaker' ? 'speaker' : 'listener';
    const target = space.participants.find((p) => p.uid === targetUid);
    if (target && target.uid !== space.hostUid) {
      target.role = nextRole;
      target.handRaised = false;
    }
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }

  if (action === 'speak_clip') {
    if (space.status !== 'live') {
      sendJson(res, 400, { error: 'This audio space has ended.' });
      return;
    }
    const participant = space.participants.find((p) => p.uid === actorUid);
    const allowed =
      actorUid === space.hostUid ||
      participant?.role === 'host' ||
      participant?.role === 'speaker';
    if (!allowed) {
      sendJson(res, 403, { error: 'Raise your hand and wait for the host to approve mic access.' });
      return;
    }
    const audioData = typeof body.audioData === 'string' ? body.audioData : '';
    if (!audioData.startsWith('data:audio/') || audioData.length > 360000) {
      sendJson(res, 400, { error: 'Invalid or oversized audio segment.' });
      return;
    }
    const durationSec = Math.max(1, Math.min(60, Math.round(Number(body.durationSec) || 5)));
    space.clips.push({
      id: `clip_${now}_${Math.random().toString(36).slice(2, 6)}`,
      speakerUid: actorUid,
      speakerName: actorName,
      audioData,
      durationSec,
      createdAtMs: now,
    });
    if (space.clips.length > 30) {
      space.clips = space.clips.slice(-30);
    }
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }

  if (action === 'chat') {
    const text = sanitizeString(body.text, 400);
    if (!text) {
      sendJson(res, 400, { error: 'Message text is required.' });
      return;
    }
    space.messages.push({
      id: `smsg_${now}_${Math.random().toString(36).slice(2, 6)}`,
      senderUid: actorUid,
      senderName: actorName,
      text,
      createdAtMs: now,
    });
    if (space.messages.length > 60) {
      space.messages = space.messages.slice(-60);
    }
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }

  if (action === 'react') {
    const key =
      body.reaction === 'clap' ||
      body.reaction === 'fire' ||
      body.reaction === 'bulb' ||
      body.reaction === 'heart'
        ? body.reaction
        : 'clap';
    space.reactions[key] += 1;
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }

  if (action === 'end') {
    if (actorUid !== space.hostUid) {
      sendJson(res, 403, { error: 'Only the host can end this live space.' });
      return;
    }
    space.status = 'ended';
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }

  sendJson(res, 400, { error: `Unknown audio space action: ${action}` });
}
