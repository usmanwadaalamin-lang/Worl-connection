import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebase';

export const PROP_TERMINAL_URL = 'https://usyfx-teminal-2.onrender.com';

export interface PropChallengeTier {
  accountSize: number;
  label: string;
  priceNgn: number;
  badge?: string;
}

export const PROP_CHALLENGE_RULES = {
  competitionName: 'Usy FX Challenge',
  profitTargetPct: 10,
  phase2TargetPct: 0,
  maxDailyLossPct: 5,
  maxDrawdownPct: 10,
  minTradingDays: 3,
} as const;

export const PROP_CHALLENGE_TIERS: readonly PropChallengeTier[] = [
  { accountSize: 5000, label: '$5,000', priceNgn: 15000 },
  { accountSize: 10000, label: '$10,000', priceNgn: 25000, badge: 'Popular' },
  { accountSize: 25000, label: '$25,000', priceNgn: 50000 },
  { accountSize: 50000, label: '$50,000', priceNgn: 85000 },
];

export interface PropProvisionResponse {
  ok: boolean;
  loginId: string;
  password: string | null;
  alreadyProvisioned: boolean;
  accountSize: number;
  traderName: string;
  traderEmail: string;
  paymentReference: string;
  amountNgn: number;
  terminalUrl: string;
  emailed: boolean;
  emailProvider?: string | null;
  emailError?: string;
  status: 'success';
}

export interface PropChallengeReceipt {
  id: string;
  paymentReference: string;
  loginId: string;
  accountSizeLabel: string;
  traderName: string;
  traderEmail: string;
  amountNgn: number;
  status: string;
  paymentMethod: string;
  createdAtLabel: string;
  createdAtMs: number;
}

export interface PropChallengeMeta {
  tiers: PropChallengeTier[];
  terminalUrl: string;
  configured: boolean;
}

function cleanTxDocId(raw: string): string {
  const sanitized = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  if (sanitized.length >= 4) return sanitized;
  return `PROP_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const current = auth.currentUser;
  if (!current) {
    throw new Error('Please sign in first to continue.');
  }
  const token = await current.getIdToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchPropChallengeMeta(): Promise<PropChallengeMeta> {
  try {
    const res = await fetch('/api/propfirm/tiers', {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error('tiers_fetch_failed');
    const data = (await res.json()) as {
      tiers?: PropChallengeTier[];
      terminalUrl?: string;
      configured?: boolean;
    };
    return {
      tiers:
        Array.isArray(data.tiers) && data.tiers.length > 0
          ? data.tiers
          : [...PROP_CHALLENGE_TIERS],
      terminalUrl:
        typeof data.terminalUrl === 'string' && data.terminalUrl.startsWith('https://')
          ? data.terminalUrl
          : PROP_TERMINAL_URL,
      configured: Boolean(data.configured),
    };
  } catch {
    return {
      tiers: [...PROP_CHALLENGE_TIERS],
      terminalUrl: PROP_TERMINAL_URL,
      configured: true,
    };
  }
}

export async function provisionPropChallengeViaServer(params: {
  paymentReference: string;
  accountSize: number;
  traderName: string;
  traderEmail: string;
}): Promise<PropProvisionResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/propfirm/provision', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      paymentReference: params.paymentReference.trim(),
      accountSize: params.accountSize,
      traderName: params.traderName.trim(),
      traderEmail: params.traderEmail.trim(),
    }),
    // Generous client timeout to accommodate server 60s wake-up + 1 retry on Render Free Tier
    signal: AbortSignal.timeout(135_000),
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<
    PropProvisionResponse & { error?: string }
  >;
  if (!res.ok || !payload.ok || !payload.loginId) {
    throw new Error(
      payload.error ||
        `Unable to provision your competition account (HTTP ${res.status}).`,
    );
  }
  return payload as PropProvisionResponse;
}

export async function adminIssuePropChallengeViaServer(params: {
  accountSize: number;
  traderName: string;
  traderEmail: string;
  paymentReference?: string;
  amountNgn?: number;
}): Promise<PropProvisionResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/propfirm/admin-issue', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      accountSize: params.accountSize,
      traderName: params.traderName.trim(),
      traderEmail: params.traderEmail.trim(),
      paymentReference: params.paymentReference?.trim() || undefined,
      amountNgn:
        typeof params.amountNgn === 'number' && Number.isFinite(params.amountNgn)
          ? Math.round(params.amountNgn)
          : undefined,
    }),
    signal: AbortSignal.timeout(135_000),
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<
    PropProvisionResponse & { error?: string }
  >;
  if (!res.ok || !payload.ok || !payload.loginId) {
    throw new Error(
      payload.error || `Unable to issue account (HTTP ${res.status}).`,
    );
  }
  return payload as PropProvisionResponse;
}

export async function sendAdminPropTestEmail(toEmail?: string): Promise<{
  ok: boolean;
  provider?: string | null;
  to?: string;
  error?: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/propfirm/test-email', {
    method: 'POST',
    headers,
    body: JSON.stringify({ to: toEmail?.trim() || undefined }),
    signal: AbortSignal.timeout(25_000),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    provider?: string | null;
    to?: string;
    error?: string;
  };
  if (!res.ok || !payload.ok) {
    return {
      ok: false,
      provider: payload.provider ?? null,
      error: payload.error || `Test email failed (HTTP ${res.status}).`,
    };
  }
  return {
    ok: true,
    provider: payload.provider ?? null,
    to: payload.to,
  };
}

/**
 * Persists a password-free order receipt in the existing Firestore `transactions`
 * ledger collection so both buyer history and the Admin Business Ledger stay in sync
 * without expanding firestore.rules.
 */
export async function savePropChallengeReceiptToFirestore(params: {
  actorUid: string;
  targetUserId: string;
  paymentReference: string;
  loginId: string;
  accountSize: number;
  traderName: string;
  traderEmail: string;
  amountNgn: number;
  entrySource: 'auto' | 'manual';
  paymentMethod: 'paystack' | 'bank_transfer' | 'cash';
}): Promise<void> {
  const txId = cleanTxDocId(
    `${params.entrySource === 'manual' ? 'PROP_MAN' : 'PROP'}_${params.paymentReference}`,
  );
  const txRef = doc(db, 'transactions', txId);

  // If this payment reference was already saved previously, avoid overwriting it
  // (regular users only have create permission on `transactions`).
  try {
    const existing = await getDoc(txRef);
    if (existing.exists()) return;
  } catch {
    // Proceed to attempt create if get wasn't cached/allowed
  }

  const safeAmount = Math.max(
    0,
    Math.min(100_000_000, Math.round(Number(params.amountNgn) || 0)),
  );
  const formattedSize = `$${Math.round(params.accountSize).toLocaleString('en-US')}`;
  // Strictly NEVER include any raw password in details or any other Firestore field.
  const details =
    `Prop Challenge ${formattedSize} | Login: ${params.loginId.trim()} | ${params.traderEmail.trim()}`
      .slice(0, 300);

  try {
    await setDoc(txRef, {
      transactionId: txId,
      userId: cleanTxDocId(params.targetUserId),
      category: 'Services',
      customerName: params.traderName.trim().slice(0, 100) || 'Trader',
      customerEmail: params.traderEmail.trim().slice(0, 254),
      details,
      amountNgn: safeAmount,
      profitNgn: safeAmount,
      status: 'success',
      reference: params.paymentReference.trim().slice(0, 128) || txId,
      paymentMethod: params.paymentMethod,
      entrySource: params.entrySource,
      createdBy: cleanTxDocId(params.actorUid),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    // Permission error on duplicate reference retry is safe to ignore
    if (code !== 'permission-denied') {
      console.warn('Could not save Prop Challenge receipt to Firestore:', err);
    }
  }
}

function parsePropReceiptDetails(details: string): {
  loginId: string;
  accountSizeLabel: string;
} {
  const sizeMatch = details.match(/Prop Challenge\s+(\$[0-9,]+)/i);
  const loginMatch = details.match(/Login:\s*([A-Za-z0-9\-_]+)/i);
  return {
    accountSizeLabel: sizeMatch ? sizeMatch[1] : 'Challenge',
    loginId: loginMatch ? loginMatch[1] : '—',
  };
}

export function subscribeMyPropChallengeReceipts(params: {
  userId: string;
  onUpdate: (receipts: PropChallengeReceipt[]) => void;
}): () => void {
  const { userId, onUpdate } = params;
  if (!userId) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, 'transactions'),
    where('userId', '==', userId),
    limit(100),
  );

  return onSnapshot(
    q,
    (snap) => {
      const items: PropChallengeReceipt[] = [];
      for (const d of snap.docs) {
        const data = d.data();
        const details = String(data.details ?? '');
        if (!/^Prop Challenge\b/i.test(details)) continue;
        const parsed = parsePropReceiptDetails(details);
        const ts = data.createdAt;
        let createdAtMs = 0;
        let createdAtLabel = 'Just now';
        if (ts instanceof Timestamp) {
          const dt = ts.toDate();
          createdAtMs = dt.getTime();
          createdAtLabel = dt.toLocaleString('en-NG', {
            year: 'numeric',
            month: 'short',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          });
        }
        items.push({
          id: d.id,
          paymentReference: String(data.reference ?? d.id),
          loginId: parsed.loginId,
          accountSizeLabel: parsed.accountSizeLabel,
          traderName: String(data.customerName ?? 'Trader'),
          traderEmail: String(data.customerEmail ?? ''),
          amountNgn: Math.max(0, Math.round(Number(data.amountNgn ?? 0))),
          status: String(data.status ?? 'success'),
          paymentMethod: String(data.paymentMethod ?? 'paystack'),
          createdAtLabel,
          createdAtMs,
        });
      }
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(items);
    },
    () => {
      onUpdate([]);
    },
  );
}
