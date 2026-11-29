import { VipBillingCycle } from '../types/social';

declare global {
  interface Window {
    PaystackPop?: {
      setup: (options: {
        key: string;
        email: string;
        amount: number;
        currency: string;
        ref: string;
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
  paidAt: string;
  customerEmail: string;
}

const PAYSTACK_INLINE_SRC = 'https://js.paystack.co/v1/inline.js';

export function getPaystackPublicKey(): string {
  const key = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY;
  return typeof key === 'string' ? key.trim() : '';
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

export async function openPaystackCheckout(params: {
  email: string;
  amountNgn: number;
  channelId: string;
  channelName: string;
  billingCycle: VipBillingCycle;
  userId: string;
}): Promise<string> {
  const publicKey = getPaystackPublicKey();
  if (!publicKey) {
    throw new Error(
      'Paystack public key (VITE_PAYSTACK_PUBLIC_KEY) is not configured yet.',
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

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    try {
      const handler = window.PaystackPop!.setup({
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
      });
      handler.openIframe();
    } catch (err) {
      if (!settled) {
        settled = true;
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
}): Promise<VerifiedPaystackResult> {
  const res = await fetch('/api/verify-paystack', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      reference: params.reference,
      channelId: params.channelId,
      expectedAmountNgn: Math.round(params.expectedAmountNgn),
      billingCycle: params.billingCycle,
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
