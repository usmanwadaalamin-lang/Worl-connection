import { auth } from './firebase';
import { getRuntimePublicConfig, loadPublicConfig } from './publicConfig';
import { LedgerCategory, PaystackBankOption, VipBillingCycle } from '../types/social';

declare global {
  interface Window {
    PaystackPop?: {
      setup: (options: {
        key: string;
        email: string;
        amount: number;
        currency: string;
        ref: string;
        subaccount?: string;
        bearer?: 'account' | 'subaccount';
        metadata?: Record<string, unknown>;
        callback: (response: { reference?: string }) => void;
        onClose: () => void;
      }) => {
        openIframe: () => void;
      };
    };
  }
}


export interface VerifiedPaystackResult {
  verified: boolean;
  reference: string;
  channelId: string;
  billingCycle: VipBillingCycle;
  durationDays: number;
  currency: 'NGN';
  grossAmountNgn: number;
  platformFeeNgn: number;
  creatorShareNgn: number;
  subaccountCode: string;
  subaccountSettled: boolean;
  paidAt: string;
  customerEmail: string;
}

export interface ResolvedBankAccountResult {
  resolved: boolean;
  accountNumber: string;
  accountName: string;
  bankCode: string;
}

export interface CreatedSubaccountResult {
  ok: boolean;
  subaccountCode: string;
  accountName: string;
  settlementBank: string;
  percentageCharge: number;
}

export interface PaystackPayoutResponse {
  transferred: boolean;
  status: 'pending' | 'processing' | 'paid';
  transferCode?: string;
  reference?: string;
  message?: string;
  error?: string;
}

const PAYSTACK_INLINE_SRC = 'https://js.paystack.co/v1/inline.js';

export function getPaystackPublicKey(): string {
  const runtimeKey = getRuntimePublicConfig().paystackPublicKey;
  if (runtimeKey) return runtimeKey;

  const raw = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY;
  if (typeof raw !== 'string') return '';
  let cleaned = raw.trim().replace(/^['"]+|['"]+$/g, '').trim();
  if (cleaned.startsWith('VITE_PAYSTACK_PUBLIC_KEY=')) {
    cleaned = cleaned
      .slice('VITE_PAYSTACK_PUBLIC_KEY='.length)
      .trim()
      .replace(/^['"]+|['"]+$/g, '')
      .trim();
  }
  return cleaned;
}

export async function ensurePaystackPublicKey(): Promise<string> {
  const existing = getPaystackPublicKey();
  if (existing && (existing.startsWith('pk_live_') || existing.startsWith('pk_test_'))) {
    return existing;
  }
  await loadPublicConfig();
  return getPaystackPublicKey();
}

export function formatNaira(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `₦${safe.toLocaleString('en-NG')}`;
}

export function generatePaystackReference(channelId: string): string {
  const cleanChannel = channelId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18) || 'ch';
  const rand = Math.random().toString(36).slice(2, 9);
  return `WC_${cleanChannel}_${Date.now()}_${rand}`;
}

export function matchBankCodeByName(
  banks: PaystackBankOption[],
  bankName?: string,
  explicitCode?: string,
): string {
  if (explicitCode && banks.some((b) => b.code === explicitCode.trim())) {
    return explicitCode.trim();
  }
  const clean = (bankName || '').trim().toLowerCase();
  if (!clean) return '';
  const exact = banks.find((b) => b.name.toLowerCase() === clean);
  if (exact) return exact.code;
  const partial = banks.find(
    (b) =>
      b.name.toLowerCase().includes(clean) || clean.includes(b.name.toLowerCase()),
  );
  if (partial) return partial.code;
  if (clean.includes('opay')) return '999992';
  if (clean.includes('palmpay')) return '999991';
  if (clean.includes('moniepoint')) return '50515';
  if (clean.includes('kuda')) return '50211';
  if (clean.includes('gtb') || clean.includes('guaranty')) return '058';
  if (clean.includes('access')) return '044';
  if (clean.includes('uba')) return '033';
  if (clean.includes('zenith')) return '057';
  if (clean.includes('first bank')) return '011';
  return '';
}

let paystackScriptPromise: Promise<void> | null = null;

export function loadPaystackInlineScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Paystack checkout requires a browser environment.'));
  }
  if (window.PaystackPop) {
    return Promise.resolve();
  }
  if (paystackScriptPromise) {
    return paystackScriptPromise;
  }

  paystackScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${PAYSTACK_INLINE_SRC}"]`,
    );
    if (existing) {
      if (window.PaystackPop) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          paystackScriptPromise = null;
          reject(new Error('Unable to load Paystack checkout script.'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = PAYSTACK_INLINE_SRC;
    script.async = true;
    script.onload = () => {
      if (window.PaystackPop) {
        resolve();
      } else {
        paystackScriptPromise = null;
        reject(new Error('Paystack inline checkout failed to initialize.'));
      }
    };
    script.onerror = () => {
      paystackScriptPromise = null;
      reject(
        new Error(
          'Unable to load Paystack script. Please check your internet connection.',
        ),
      );
    };
    document.head.appendChild(script);
  });

  return paystackScriptPromise;
}

export interface PaystackConfigStatus {
  secretKeyConfigured: boolean;
  publicKeyConfigured: boolean;
  secretKeyError: string | null;
  keyMode: 'live' | 'test' | 'unconfigured';
}

export async function fetchPaystackStatus(): Promise<PaystackConfigStatus> {
  let publicKeyConfigured = Boolean(getPaystackPublicKey());
  try {
    const [res, runtimeCfg] = await Promise.all([
      fetch('/api/paystack-subaccount?action=status', {
        method: 'GET',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
      }),
      loadPublicConfig(),
    ]);
    if (runtimeCfg.paystackPublicKey) {
      publicKeyConfigured = true;
    }
    const data = (await res.json().catch(() => ({}))) as {
      secretKeyConfigured?: unknown;
      publicKeyConfigured?: unknown;
      secretKeyError?: unknown;
      keyMode?: unknown;
    };
    if (res.ok) {
      return {
        secretKeyConfigured: Boolean(data.secretKeyConfigured),
        publicKeyConfigured:
          publicKeyConfigured || Boolean(data.publicKeyConfigured),
        secretKeyError:
          typeof data.secretKeyError === 'string' ? data.secretKeyError : null,
        keyMode:
          data.keyMode === 'live' || data.keyMode === 'test'
            ? data.keyMode
            : 'unconfigured',
      };
    }
  } catch {
    // Ignore transient network errors
  }
  return {
    secretKeyConfigured: false,
    publicKeyConfigured,
    secretKeyError: null,
    keyMode: 'unconfigured',
  };
}

export async function fetchNigerianBanks(): Promise<PaystackBankOption[]> {
  try {
    const res = await fetch('/api/paystack-subaccount?action=banks', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = (await res.json().catch(() => ({}))) as {
      banks?: PaystackBankOption[];
    };
    if (res.ok && Array.isArray(data.banks) && data.banks.length > 0) {
      return data.banks;
    }
  } catch {
    // Retry directly against Paystack live public Nigerian banks endpoint
  }

  try {
    const directRes = await fetch(
      'https://api.paystack.co/bank?country=nigeria&perPage=200',
      {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      },
    );
    const directPayload = (await directRes.json().catch(() => ({}))) as {
      status?: boolean;
      data?: Array<{ name?: unknown; code?: unknown; active?: unknown }>;
    };
    if (
      directRes.ok &&
      directPayload.status &&
      Array.isArray(directPayload.data)
    ) {
      const seenCodes = new Set<string>();
      const banks: PaystackBankOption[] = [];
      for (const item of directPayload.data) {
        if (item.active === false) continue;
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        const code = typeof item.code === 'string' ? item.code.trim() : '';
        if (!name || !code || seenCodes.has(code)) continue;
        seenCodes.add(code);
        banks.push({ name, code });
      }
      if (banks.length > 0) {
        banks.sort((a, b) => a.name.localeCompare(b.name));
        return banks;
      }
    }
  } catch {
    // Upstream unreachable
  }
  return [];
}

export async function resolveNigerianBankAccount(params: {
  bankCode: string;
  accountNumber: string;
}): Promise<ResolvedBankAccountResult> {
  const res = await fetch('/api/paystack-subaccount', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'resolve',
      bankCode: params.bankCode.trim(),
      accountNumber: params.accountNumber.replace(/\D/g, ''),
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as Partial<
    ResolvedBankAccountResult & { error?: string }
  >;
  if (!res.ok || !payload.resolved || !payload.accountName) {
    throw new Error(
      typeof payload.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : 'Could not verify bank account name with Paystack.',
    );
  }
  return payload as ResolvedBankAccountResult;
}

export async function createPaystackSubaccount(params: {
  businessName: string;
  bankCode: string;
  accountNumber: string;
  existingSubaccountCode?: string;
}): Promise<CreatedSubaccountResult> {
  const res = await fetch('/api/paystack-subaccount', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'create_subaccount',
      businessName: params.businessName.trim().slice(0, 80) || 'USY FX Creator',
      bankCode: params.bankCode.trim(),
      accountNumber: params.accountNumber.replace(/\D/g, ''),
      existingSubaccountCode: params.existingSubaccountCode?.trim() || '',
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as Partial<
    CreatedSubaccountResult & { error?: string }
  >;
  if (!res.ok || !payload.ok || !payload.subaccountCode) {
    throw new Error(
      typeof payload.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : 'Unable to link Paystack split payout subaccount.',
    );
  }
  return payload as CreatedSubaccountResult;
}

export async function initiatePaystackPayout(params: {
  amountNgn: number;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  creatorName: string;
  reference?: string;
}): Promise<PaystackPayoutResponse> {
  try {
    const res = await fetch('/api/paystack-payout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amountNgn: Math.round(params.amountNgn),
        bankCode: params.bankCode.trim(),
        bankName: params.bankName.trim(),
        accountNumber: params.accountNumber.replace(/\D/g, ''),
        accountName: params.accountName.trim(),
        creatorName: params.creatorName.trim(),
        reference: params.reference?.trim() || undefined,
      }),
    });
    const payload = (await res.json().catch(() => ({}))) as Partial<PaystackPayoutResponse>;
    if (!res.ok) {
      return {
        transferred: false,
        status: 'pending',
        error:
          typeof payload.error === 'string' && payload.error.trim()
            ? payload.error.trim()
            : 'Paystack transfer service unavailable; saved as pending request.',
      };
    }
    return {
      transferred: Boolean(payload.transferred),
      status:
        payload.status === 'paid'
          ? 'paid'
          : payload.status === 'processing'
            ? 'processing'
            : 'pending',
      transferCode:
        typeof payload.transferCode === 'string' ? payload.transferCode : undefined,
      reference:
        typeof payload.reference === 'string' ? payload.reference : undefined,
      message: typeof payload.message === 'string' ? payload.message : undefined,
      error: typeof payload.error === 'string' ? payload.error : undefined,
    };
  } catch (err) {
    return {
      transferred: false,
      status: 'pending',
      error:
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Unable to reach Paystack payout server.',
    };
  }
}

export async function openPaystackCheckout(params: {
  email: string;
  amountNgn: number;
  channelId: string;
  channelName: string;
  billingCycle: VipBillingCycle;
  userId: string;
  subaccountCode?: string;
}): Promise<string> {
  const publicKey = await ensurePaystackPublicKey();
  if (!publicKey) {
    throw new Error(
      'Paystack public key (VITE_PAYSTACK_PUBLIC_KEY) is not configured yet.',
    );
  }
  if (publicKey.startsWith('sk_')) {
    throw new Error(
      'Invalid key: You entered a Secret Key (sk_...) in VITE_PAYSTACK_PUBLIC_KEY. Use your Live Public Key (pk_live_...) in VITE_PAYSTACK_PUBLIC_KEY, and put sk_live_... in PAYSTACK_SECRET_KEY.',
    );
  }
  if (!publicKey.startsWith('pk_live_') && !publicKey.startsWith('pk_test_')) {
    throw new Error(
      'Invalid key: VITE_PAYSTACK_PUBLIC_KEY must start with pk_live_ (or pk_test_). Check your Environment Variables and redeploy.',
    );
  }

  const cleanEmail = params.email.trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('A valid email address is required for Paystack checkout.');
  }

  const safeAmountNgn = Math.round(params.amountNgn);
  if (!Number.isFinite(safeAmountNgn) || safeAmountNgn < 100) {
    throw new Error('Minimum Paystack payment amount is ₦100.');
  }

  await loadPaystackInlineScript();

  if (!window.PaystackPop) {
    throw new Error('Paystack checkout is unavailable right now.');
  }

  const ref = generatePaystackReference(params.channelId);
  const cleanSubaccount = (params.subaccountCode || '').trim();
  const hasValidSubaccount = /^ACCT_[a-zA-Z0-9]+$/.test(cleanSubaccount);

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    try {
      const setupOptions: Parameters<NonNullable<Window['PaystackPop']>['setup']>[0] = {
        key: publicKey,
        email: cleanEmail,
        amount: safeAmountNgn * 100,
        currency: 'NGN',
        ref,
        metadata: {
          channelId: params.channelId,
          channelName: params.channelName,
          billingCycle: params.billingCycle,
          userId: params.userId,
          creatorSubaccount: hasValidSubaccount ? cleanSubaccount : undefined,
        },
        callback: (response) => {
          if (settled) return;
          settled = true;
          const returnedRef =
            typeof response?.reference === 'string' && response.reference.trim()
              ? response.reference.trim()
              : ref;
          resolve(returnedRef);
        },
        onClose: () => {
          if (settled) return;
          settled = true;
          reject(new Error('PAYSTACK_CANCELLED'));
        },
      };

      if (hasValidSubaccount) {
        setupOptions.subaccount = cleanSubaccount;
        setupOptions.bearer = 'account';
      }

      const handler = window.PaystackPop!.setup(setupOptions);
      handler.openIframe();
    } catch (err) {
      if (!settled) {
        settled = true;
        const rawMsg =
          err instanceof Error ? err.message.trim() : '';
        if (/invalid key/i.test(rawMsg)) {
          reject(
            new Error(
              'Paystack rejected this public key ("Invalid key"). Confirm your Paystack account is activated for Live payments, copy the exact Live Public Key (pk_live_...) from Paystack Settings -> API Keys & Webhooks, save it in VITE_PAYSTACK_PUBLIC_KEY, and Redeploy.',
            ),
          );
          return;
        }
        reject(
          err instanceof Error
            ? err
            : new Error('Unable to launch Paystack checkout window.'),
        );
      }
    }
  });
}

export async function verifyPaystackPaymentOnServer(params: {
  reference: string;
  channelId: string;
  expectedAmountNgn: number;
  billingCycle: VipBillingCycle;
  expectedSubaccountCode?: string;
  categoryHint?: LedgerCategory;
  customerName?: string;
  details?: string;
  profitNgn?: number;
}): Promise<VerifiedPaystackResult> {
  const qs = new URLSearchParams({
    reference: params.reference.trim(),
    channelId: params.channelId.trim(),
    expectedAmountNgn: String(Math.round(params.expectedAmountNgn)),
    billingCycle: params.billingCycle,
  });
  if (params.expectedSubaccountCode?.trim()) {
    qs.set('expectedSubaccountCode', params.expectedSubaccountCode.trim());
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    } catch {
      // Proceed without auth header if token lookup fails transiently
    }
  }

  const res = await fetch(`/api/verify-paystack?${qs.toString()}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      reference: params.reference,
      channelId: params.channelId,
      expectedAmountNgn: Math.round(params.expectedAmountNgn),
      billingCycle: params.billingCycle,
      expectedSubaccountCode: params.expectedSubaccountCode?.trim() || undefined,
      categoryHint: params.categoryHint,
      customerName: params.customerName?.trim() || undefined,
      details: params.details?.trim() || undefined,
      profitNgn:
        typeof params.profitNgn === 'number' && Number.isFinite(params.profitNgn)
          ? Math.round(params.profitNgn)
          : undefined,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<
    VerifiedPaystackResult & { error?: string }
  >;

  if (!res.ok || !payload.verified) {
    throw new Error(
      typeof payload.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : 'Paystack payment verification failed on the server.',
    );
  }

  return payload as VerifiedPaystackResult;
}
