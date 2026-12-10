import { auth } from './firebase';
import { BillsCatalogResponse, ProAiTaskId } from '../types/social';

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in first.');
  }
  const idToken = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

export async function fetchBillsCatalog(): Promise<BillsCatalogResponse> {
  const res = await fetch('/api/bills', {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  const payload = (await res.json().catch(() => ({}))) as Partial<
    BillsCatalogResponse & { error?: string }
  >;
  if (!res.ok || !Array.isArray(payload.providers)) {
    throw new Error(
      typeof payload.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : 'Unable to load bills catalog.',
    );
  }
  return {
    vtpassConfigured: Boolean(payload.vtpassConfigured),
    bilalsadasubConfigured: Boolean(payload.bilalsadasubConfigured),
    liveBillingConfigured: Boolean(
      payload.liveBillingConfigured ?? payload.vtpassConfigured,
    ),
    catalogSource: payload.catalogSource === 'live' ? 'live' : 'fallback',
    providers: payload.providers,
    fees: payload.fees || { electricity: 100, tv: 100, exam: 200 },
  };
}

export interface VerifyBillAccountResponse {
  verified: boolean;
  vtpassConfigured: boolean;
  liveBillingConfigured?: boolean;
  noLookupNeeded?: boolean;
  customerName?: string;
  address?: string;
  currentBouquet?: string;
  accountStatus?: string;
  meterType?: string;
  minAmount?: number;
  message?: string;
}

export async function verifyBillAccountOnServer(params: {
  providerId: string;
  packageCode: string;
  accountRef: string;
  signal?: AbortSignal;
}): Promise<VerifyBillAccountResponse> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/bills', {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      action: 'verify',
      providerId: params.providerId,
      packageCode: params.packageCode,
      accountRef: params.accountRef.trim(),
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as Partial<
    VerifyBillAccountResponse & { error?: string }
  >;
  if (!res.ok) {
    throw new Error(payload.error || 'Could not verify account number.');
  }
  return {
    verified: Boolean(payload.verified),
    vtpassConfigured: Boolean(payload.vtpassConfigured),
    liveBillingConfigured: Boolean(
      payload.liveBillingConfigured ?? payload.vtpassConfigured,
    ),
    noLookupNeeded: Boolean(payload.noLookupNeeded),
    customerName: payload.customerName,
    address: payload.address,
    currentBouquet: payload.currentBouquet,
    accountStatus: payload.accountStatus,
    meterType: payload.meterType,
    minAmount:
      typeof payload.minAmount === 'number' && payload.minAmount > 0
        ? payload.minAmount
        : undefined,
    message: payload.message,
  };
}

export async function executeBillPaymentOnServer(params: {
  providerId: string;
  packageCode: string;
  accountRef: string;
  amountNgn: number;
  phone?: string;
  paymentMethod: 'wallet' | 'paystack';
  paymentRef: string;
}): Promise<{
  ok: boolean;
  mode: 'vtpass' | 'bilalsadasub' | 'admin_queue';
  status: 'pending' | 'delivered';
  tokenOrPin?: string;
  message: string;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/bills', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      action: 'pay',
      providerId: params.providerId,
      packageCode: params.packageCode,
      accountRef: params.accountRef.trim(),
      amountNgn: Math.round(params.amountNgn),
      phone: params.phone?.trim() || '',
      paymentMethod: params.paymentMethod,
      paymentRef: params.paymentRef,
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    mode?: 'vtpass' | 'bilalsadasub' | 'admin_queue';
    status?: 'pending' | 'delivered';
    tokenOrPin?: string;
    message?: string;
    error?: string;
  };
  if (!res.ok || !payload.ok) {
    throw new Error(payload.error || 'Unable to process bill order.');
  }
  return {
    ok: true,
    mode:
      payload.mode === 'vtpass'
        ? 'vtpass'
        : payload.mode === 'bilalsadasub'
          ? 'bilalsadasub'
          : 'admin_queue',
    status: payload.status === 'delivered' ? 'delivered' : 'pending',
    tokenOrPin: payload.tokenOrPin,
    message: payload.message || 'Bill order processed.',
  };
}

export async function runProAiTaskOnServer(params: {
  task: ProAiTaskId;
  prompt: string;
  language: 'ha' | 'en';
  paymentMethod?: 'wallet' | 'paystack';
  paymentRef?: string;
}): Promise<{ result: string; authorizedBy: string }> {
  const headers = await getBearerHeaders();
  let res: Response;
  try {
    res = await fetch('/api/pro-ai', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(35000),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
      throw new Error('Pro AI timed out. Please try again.');
    }
    throw new Error('Unable to reach Pro AI server. Check your internet connection.');
  }

  const rawText = await res.text().catch(() => '');
  let payload: {
    ok?: boolean;
    result?: string;
    authorizedBy?: string;
    error?: string;
  } = {};
  if (rawText) {
    try {
      payload = JSON.parse(rawText) as typeof payload;
    } catch {
      payload = {};
    }
  }

  if (!res.ok || !payload.ok || !payload.result) {
    throw new Error(
      (typeof payload.error === 'string' && payload.error.trim()) ||
        `Pro AI could not complete your request (HTTP ${res.status}).`,
    );
  }
  return {
    result: payload.result,
    authorizedBy: payload.authorizedBy || 'payment',
  };
}
