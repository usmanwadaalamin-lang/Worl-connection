import { auth } from './firebase';
import {
  BuyDataReceiptResponse,
  DataGatewayProvider,
  SmePlugCatalogResponse,
} from '../types/social';

export const NIGERIAN_PHONE_REGEX = /^0[789]\d{9}$/;

export function normalizeNigerianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('234') && digits.length === 13) {
    return `0${digits.slice(3)}`;
  }
  return digits.slice(0, 11);
}

export function isValidNigerianPhone(raw: string): boolean {
  return NIGERIAN_PHONE_REGEX.test(normalizeNigerianPhone(raw));
}

export async function fetchSmePlugCatalog(
  forceRefresh = false,
  provider?: DataGatewayProvider,
): Promise<SmePlugCatalogResponse> {
  const qs = new URLSearchParams();
  if (forceRefresh) qs.set('refresh', '1');
  if (provider) qs.set('provider', provider);
  const query = qs.toString();
  const endpoint = query ? `/api/buy-data?${query}` : '/api/buy-data';
  const res = await fetch(endpoint, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  const payload = (await res.json().catch(() => ({}))) as Partial<
    SmePlugCatalogResponse & { error?: string }
  >;

  if (!res.ok) {
    throw new Error(
      typeof payload.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : 'Unable to fetch mobile data plans right now.',
    );
  }

  return {
    configured: Boolean(payload.configured),
    bilalsadasubConfigured: Boolean(payload.bilalsadasubConfigured),
    vtpassConfigured: Boolean(payload.vtpassConfigured),
    smeplugConfigured: Boolean(payload.smeplugConfigured),
    provider:
      payload.provider === 'bilalsadasub'
        ? 'bilalsadasub'
        : payload.provider === 'smeplug'
          ? 'smeplug'
          : 'vtpass',
    source:
      payload.source === 'bilalsadasub'
        ? 'bilalsadasub'
        : payload.source === 'vtpass'
          ? 'vtpass'
          : payload.source === 'smeplug'
            ? 'smeplug'
            : payload.source === 'unconfigured'
              ? 'unconfigured'
              : 'error',
    warning: typeof payload.warning === 'string' ? payload.warning : undefined,
    networks: Array.isArray(payload.networks) ? payload.networks : [],
    plans: Array.isArray(payload.plans) ? payload.plans : [],
  };
}

export async function purchaseSmePlugData(params: {
  kind?: 'data' | 'airtime';
  provider?: DataGatewayProvider;
  networkId: string;
  planId?: string;
  planToken?: string;
  amountNgn?: number;
  phone: string;
  customerReference?: string;
  paymentMethod?: 'wallet' | 'smeplug_direct';
}): Promise<BuyDataReceiptResponse> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to continue.');
  }
  const idToken = await currentUser.getIdToken();
  const cleanPhone = normalizeNigerianPhone(params.phone);
  if (!NIGERIAN_PHONE_REGEX.test(cleanPhone)) {
    throw new Error(
      'Enter a valid 11-digit Nigerian phone number (e.g., 08012345678).',
    );
  }

  const res = await fetch('/api/buy-data', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      kind: params.kind === 'airtime' ? 'airtime' : 'data',
      provider: params.provider,
      networkId: params.networkId,
      planId: params.planId,
      planToken: params.planToken,
      amountNgn: params.amountNgn,
      phone: cleanPhone,
      customerReference: params.customerReference,
      paymentMethod:
        params.paymentMethod === 'smeplug_direct' ? 'smeplug_direct' : 'wallet',
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<
    BuyDataReceiptResponse & { error?: string }
  >;

  if (!res.ok || !payload.ok) {
    throw new Error(
      typeof payload.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : 'Purchase could not be completed. Please try again.',
    );
  }

  return payload as BuyDataReceiptResponse;
}

export async function purchaseSmePlugAirtime(params: {
  provider?: DataGatewayProvider;
  networkId: string;
  amountNgn: number;
  phone: string;
  customerReference?: string;
  paymentMethod?: 'wallet' | 'smeplug_direct';
}): Promise<BuyDataReceiptResponse> {
  return purchaseSmePlugData({
    kind: 'airtime',
    provider: params.provider,
    networkId: params.networkId,
    planId: 'airtime',
    amountNgn: Math.round(params.amountNgn),
    phone: params.phone,
    customerReference: params.customerReference,
    paymentMethod: params.paymentMethod,
  });
}
