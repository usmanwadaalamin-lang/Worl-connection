import type { IncomingMessage, ServerResponse } from 'http';
import nodemailer from 'nodemailer';
import {
  getFirebaseAppletConfig,
  readJsonBody,
  resolvePaystackSecretKey,
  sendJson,
  verifyFirebaseBearerUser,
} from './apiHandlers.ts';

export interface PropChallengeTier {
  accountSize: number;
  label: string;
  priceNgn: number;
  badge?: string;
}

export const DEFAULT_PROPFIRM_TERMINAL_URL = 'https://usyfx-teminal-2.onrender.com';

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

const PAYSTACK_REF_RE = /^[a-zA-Z0-9._\-]{4,128}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const OWNER_ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL || 'usmanwadaalamin@gmail.com'
).toLowerCase();
const PROPFIRM_TIMEOUT_MS = 60_000;

interface ApiRequestLike extends IncomingMessage {
  method?: string;
  url?: string;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

interface ApiResponseLike extends ServerResponse {
  status?: (code: number) => ApiResponseLike;
  json?: (payload: unknown) => unknown;
}

export interface PropProvisionRequestPayload {
  accountSize: number;
  traderName: string;
  traderEmail: string;
  competitionName: string;
  paymentReference: string;
  profitTargetPct: number;
  phase2TargetPct: number;
  maxDailyLossPct: number;
  maxDrawdownPct: number;
  minTradingDays: number;
}

export interface PropProvisionResult {
  loginId: string;
  password: string | null;
  alreadyProvisioned: boolean;
  accountSize: number;
}

function cleanEnvValue(raw: string | undefined): string {
  return (raw || '').trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function isBlockedPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === '169.254.169.254' || lower === 'metadata.google.internal') {
    return true;
  }
  if (/^10\./.test(lower) || /^192\.168\./.test(lower)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(lower)) return true;
  if (/^169\.254\./.test(lower)) return true;
  if (/^0\./.test(lower)) return true;
  return false;
}

export function resolvePropFirmBaseUrl(): { baseUrl: string; error?: string } {
  const raw = cleanEnvValue(process.env.PROPFIRM_APP_URL) || DEFAULT_PROPFIRM_TERMINAL_URL;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { baseUrl: '', error: 'Invalid PROPFIRM_APP_URL configured on the server.' };
  }
  const host = parsed.hostname.toLowerCase();
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(isLocal && parsed.protocol === 'http:')) {
    return {
      baseUrl: '',
      error: 'PROPFIRM_APP_URL must use HTTPS.',
    };
  }
  if (!isLocal && isBlockedPrivateHost(host)) {
    return {
      baseUrl: '',
      error: 'PROPFIRM_APP_URL points to a disallowed internal address.',
    };
  }
  return { baseUrl: parsed.origin };
}

function resolvePropFirmSecret(): { secret: string; error?: string } {
  const secret = cleanEnvValue(process.env.PROPFIRM_API_SECRET);
  if (!secret) {
    return {
      secret: '',
      error: 'PROPFIRM_API_SECRET is not configured on the server yet.',
    };
  }
  return { secret };
}

function getTierBySize(accountSize: number): PropChallengeTier | null {
  return PROP_CHALLENGE_TIERS.find((t) => t.accountSize === accountSize) || null;
}

function sanitizeTraderName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}

function sanitizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]/g, '').trim().toLowerCase().slice(0, 254);
}

function sanitizeHeaderSafeText(raw: string): string {
  return raw.replace(/[\r\n]+/g, ' ').trim();
}

function isRetryableNetworkError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name || '';
  const message = (err as { message?: string }).message || '';
  if (name === 'TimeoutError' || name === 'AbortError') return true;
  if (err instanceof TypeError) return true;
  return /fetch failed|timeout|timed out|network|econnreset|socket hang up/i.test(message);
}

/**
 * Calls the external Prop Firm Trading Terminal provisioning endpoint with a 60s
 * timeout and a single retry on HTTP 502/503 or network/timeout errors so Render
 * Free Tier instances have time to wake up.
 */
export async function callPropFirmProvision(
  payload: PropProvisionRequestPayload,
  opts?: { fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<PropProvisionResult> {
  const { baseUrl, error: urlError } = resolvePropFirmBaseUrl();
  if (urlError || !baseUrl) {
    throw Object.assign(new Error(urlError || 'Trading terminal URL is invalid.'), {
      status: 500,
    });
  }
  const { secret, error: secretError } = resolvePropFirmSecret();
  if (secretError || !secret) {
    throw Object.assign(new Error(secretError || 'Trading terminal secret is missing.'), {
      status: 500,
    });
  }

  const endpoint = `${baseUrl}/api/propfirm/provision`;
  const fetchFn = opts?.fetchImpl || fetch;
  const timeoutMs = Math.max(1000, opts?.timeoutMs ?? PROPFIRM_TIMEOUT_MS);
  const maxAttempts = 2;
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-propfirm-secret': secret,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if ((response.status === 502 || response.status === 503) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }

      const rawText = await response.text().catch(() => '');
      let data: Record<string, unknown> = {};
      if (rawText) {
        try {
          const parsed = JSON.parse(rawText);
          if (parsed && typeof parsed === 'object') {
            data = parsed as Record<string, unknown>;
          }
        } catch {
          data = {};
        }
      }

      if (!response.ok) {
        const msg =
          typeof data.error === 'string' && data.error.trim()
            ? data.error.trim().slice(0, 220)
            : typeof data.message === 'string' && data.message.trim()
              ? data.message.trim().slice(0, 220)
              : `Trading terminal returned HTTP ${response.status}.`;
        throw Object.assign(new Error(msg), {
          status: response.status >= 400 && response.status < 600 ? response.status : 502,
        });
      }

      const nested =
        data.account && typeof data.account === 'object'
          ? (data.account as Record<string, unknown>)
          : data;

      const loginId = String(
        nested.loginId ?? nested.login_id ?? data.loginId ?? data.login_id ?? '',
      ).trim();
      if (!loginId) {
        throw Object.assign(
          new Error('Trading terminal did not return a loginId.'),
          { status: 502 },
        );
      }

      const alreadyProvisioned = Boolean(
        data.alreadyProvisioned ?? nested.alreadyProvisioned ?? false,
      );
      const rawPassword = nested.password ?? data.password;
      const password =
        !alreadyProvisioned && typeof rawPassword === 'string' && rawPassword.length > 0
          ? rawPassword
          : null;

      return {
        loginId,
        password,
        alreadyProvisioned,
        accountSize:
          Number(nested.accountSize ?? data.accountSize ?? payload.accountSize) ||
          payload.accountSize,
      };
    } catch (err) {
      if (attempt < maxAttempts && isRetryableNetworkError(err)) {
        await new Promise((r) => setTimeout(r, 1500));
        lastError = err instanceof Error ? err : new Error('Terminal timeout');
        continue;
      }
      if (isRetryableNetworkError(err)) {
        throw Object.assign(
          new Error(
            'Trading terminal took too long to wake up. Please wait a moment and click Retry with the same payment reference.',
          ),
          { status: 504 },
        );
      }
      throw err;
    }
  }

  throw Object.assign(
    lastError || new Error('Unable to reach the trading terminal.'),
    { status: 502 },
  );
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseSenderAddress(rawFrom: string): { name: string; email: string } {
  const cleaned = sanitizeHeaderSafeText(rawFrom);
  const angleMatch = cleaned.match(/^(.+?)\s*<([^>]+)>$/);
  if (angleMatch) {
    return {
      name: angleMatch[1].replace(/^["']|["']$/g, '').trim() || 'Usy FX Academy',
      email: angleMatch[2].trim(),
    };
  }
  return { name: 'Usy FX Academy', email: cleaned };
}

function getConfiguredEmailProvider(): 'webhook' | 'brevo' | 'resend' | 'smtp' | null {
  if (cleanEnvValue(process.env.EMAIL_WEBHOOK_URL)) return 'webhook';
  if (cleanEnvValue(process.env.BREVO_API_KEY)) return 'brevo';
  if (cleanEnvValue(process.env.RESEND_API_KEY)) return 'resend';
  if (
    cleanEnvValue(process.env.SMTP_HOST) &&
    cleanEnvValue(process.env.SMTP_USER) &&
    cleanEnvValue(process.env.SMTP_PASS)
  ) {
    return 'smtp';
  }
  return null;
}

interface EmailDeliveryResult {
  sent: boolean;
  provider: 'webhook' | 'brevo' | 'resend' | 'smtp' | null;
  error?: string;
}

async function sendEmailViaConfiguredProviders(params: {
  to: string;
  toName: string;
  subject: string;
  textContent: string;
  htmlContent: string;
}): Promise<EmailDeliveryResult> {
  const safeTo = sanitizeHeaderSafeText(params.to);
  if (!safeTo || !EMAIL_RE.test(safeTo)) {
    return { sent: false, provider: null, error: 'Invalid recipient email address.' };
  }

  const errors: string[] = [];

  // 0. Optional Google Apps Script Gmail Web App (no API key needed; HTTPS port 443)
  const webhookUrlRaw = cleanEnvValue(process.env.EMAIL_WEBHOOK_URL);
  if (webhookUrlRaw) {
    try {
      const parsedWebhook = new URL(webhookUrlRaw);
      const allowedHost = parsedWebhook.hostname.toLowerCase() === 'script.google.com';
      if (parsedWebhook.protocol !== 'https:' || !allowedHost) {
        errors.push('EMAIL_WEBHOOK_URL must be an https://script.google.com/... Web App URL.');
      } else {
        const res = await fetch(parsedWebhook.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: safeTo,
            subject: sanitizeHeaderSafeText(params.subject),
            text: params.textContent,
            html: params.htmlContent,
          }),
          redirect: 'follow',
          signal: AbortSignal.timeout(15_000),
        });
        const respText = await res.text().catch(() => '');
        if (res.ok && !/error|exception|unauthorized/i.test(respText.slice(0, 120))) {
          return { sent: true, provider: 'webhook' };
        }
        const msg = `Gmail Webhook HTTP ${res.status}: ${respText.slice(0, 180)}`;
        console.warn(msg);
        errors.push(msg);
      }
    } catch (err) {
      const msg = `Gmail Webhook error: ${err instanceof Error ? err.message : String(err)}`;
      console.warn(msg);
      errors.push(msg);
    }
  }

  // 1. Brevo HTTPS API (works on Render Free Tier port 443, supports free Gmail sender)
  const brevoKey = cleanEnvValue(process.env.BREVO_API_KEY);
  if (brevoKey) {
    const rawFrom =
      cleanEnvValue(process.env.EMAIL_FROM) ||
      cleanEnvValue(process.env.BREVO_FROM) ||
      cleanEnvValue(process.env.SMTP_FROM) ||
      OWNER_ADMIN_EMAIL;
    const sender = parseSenderAddress(rawFrom);
    if (!EMAIL_RE.test(sender.email)) {
      errors.push('Brevo EMAIL_FROM is not a valid email address.');
    } else if (!brevoKey.startsWith('xkeysib-')) {
      errors.push(
        'BREVO_API_KEY does not start with "xkeysib-". Copy the full API Key from Brevo -> SMTP & API -> API Keys (not an SMTP key or secret ID).',
      );
    } else {
      try {
        const res = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'api-key': brevoKey,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            sender: { name: sender.name, email: sender.email },
            to: [{ email: safeTo, name: sanitizeHeaderSafeText(params.toName || 'Trader') }],
            subject: sanitizeHeaderSafeText(params.subject),
            textContent: params.textContent,
            htmlContent: params.htmlContent,
          }),
          signal: AbortSignal.timeout(12_000),
        });
        if (res.ok) return { sent: true, provider: 'brevo' };
        const errBody = await res.text().catch(() => '');
        const msg = `Brevo HTTP ${res.status}: ${errBody.slice(0, 220)}`;
        console.warn('Brevo email API failed:', msg);
        errors.push(msg);
      } catch (err) {
        const msg = `Brevo network error: ${err instanceof Error ? err.message : String(err)}`;
        console.warn(msg);
        errors.push(msg);
      }
    }
  }

  // 2. Resend HTTPS API (works on Render Free Tier port 443)
  const resendKey = cleanEnvValue(process.env.RESEND_API_KEY);
  if (resendKey) {
    const from = sanitizeHeaderSafeText(
      cleanEnvValue(process.env.EMAIL_FROM) ||
        cleanEnvValue(process.env.RESEND_FROM) ||
        cleanEnvValue(process.env.SMTP_FROM) ||
        'Usy FX Academy <onboarding@resend.dev>',
    );
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [safeTo],
          subject: sanitizeHeaderSafeText(params.subject),
          text: params.textContent,
          html: params.htmlContent,
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (res.ok) return { sent: true, provider: 'resend' };
      const errBody = await res.text().catch(() => '');
      const msg = `Resend HTTP ${res.status}: ${errBody.slice(0, 220)}`;
      console.warn('Resend email API failed:', msg);
      errors.push(msg);
    } catch (err) {
      const msg = `Resend network error: ${err instanceof Error ? err.message : String(err)}`;
      console.warn(msg);
      errors.push(msg);
    }
  }

  // 3. Standard SMTP fallback (works on paid Render plans / non-blocked hosts)
  const host = cleanEnvValue(process.env.SMTP_HOST);
  const user = cleanEnvValue(process.env.SMTP_USER);
  const pass = cleanEnvValue(process.env.SMTP_PASS);
  if (host && user && pass && !brevoKey && !resendKey) {
    const portNum = Number(cleanEnvValue(process.env.SMTP_PORT) || '587');
    const port = Number.isFinite(portNum) && portNum > 0 && portNum <= 65535 ? portNum : 587;
    const from = sanitizeHeaderSafeText(
      cleanEnvValue(process.env.SMTP_FROM) || cleanEnvValue(process.env.EMAIL_FROM) || user,
    );

    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
      });

      await transporter.sendMail({
        from,
        to: safeTo,
        subject: sanitizeHeaderSafeText(params.subject),
        text: params.textContent,
        html: params.htmlContent,
      });
      return { sent: true, provider: 'smtp' };
    } catch (err) {
      const msg = `SMTP error (note: Render Free Tier blocks ports 25/465/587): ${err instanceof Error ? err.message : String(err)}`;
      console.warn(msg);
      errors.push(msg);
    }
  }

  return {
    sent: false,
    provider: getConfiguredEmailProvider(),
    error: errors.join(' | ') || 'No email provider configured (set BREVO_API_KEY or RESEND_API_KEY).',
  };
}

async function trySendPropCredentialsEmail(params: {
  to: string;
  traderName: string;
  loginId: string;
  password: string | null;
  accountSize: number;
  paymentReference: string;
  terminalUrl: string;
}): Promise<EmailDeliveryResult> {
  if (!params.password) {
    return { sent: false, provider: getConfiguredEmailProvider() };
  }

  const formattedSize = `$${params.accountSize.toLocaleString('en-US')}`;
  const safeName = escapeHtml(params.traderName || 'Trader');
  const safeLogin = escapeHtml(params.loginId);
  const safePass = escapeHtml(params.password);
  const safeRef = escapeHtml(params.paymentReference);
  const safeUrl = escapeHtml(params.terminalUrl);
  const subject = `Your Usy FX Challenge Account (${formattedSize})`;
  const textContent = [
    `Hello ${params.traderName || 'Trader'},`,
    '',
    `Your ${formattedSize} Usy FX Challenge trading account is ready.`,
    '',
    `Login ID: ${params.loginId}`,
    `One-Time Password: ${params.password}`,
    `Payment Reference: ${params.paymentReference}`,
    `Trading Terminal: ${params.terminalUrl}`,
    '',
    'Rules: 10% Profit Target | 5% Daily Loss Limit | 10% Max Drawdown | 3 Min Trading Days.',
    'Please save your password securely. This is an educational fixed-prize trading competition.',
  ].join('\n');
  const htmlContent = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a;">
      <h2 style="margin:0 0 12px;font-size:20px;">Your Usy FX Challenge Account</h2>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.5;">Hello ${safeName}, your <strong>${escapeHtml(formattedSize)}</strong> competition account has been created.</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin:0 0 16px;font-family:ui-monospace,SFMono-Regular,monospace;font-size:14px;">
        <div style="margin-bottom:8px;"><strong>Login ID:</strong> ${safeLogin}</div>
        <div style="margin-bottom:8px;"><strong>Password:</strong> ${safePass}</div>
        <div style="font-size:12px;color:#475569;"><strong>Reference:</strong> ${safeRef}</div>
      </div>
      <p style="margin:0 0 16px;">
        <a href="${safeUrl}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:700;font-size:14px;">Open Trading Terminal</a>
      </p>
      <p style="margin:0;font-size:12px;color:#64748b;line-height:1.5;">
        Rules: 10% Profit Target &middot; 5% Daily Loss Limit &middot; 10% Max Drawdown &middot; 3 Min Trading Days.<br/>
        Educational fixed-prize trading competition. Please store your password safely.
      </p>
    </div>
  `;

  return sendEmailViaConfiguredProviders({
    to: params.to,
    toName: params.traderName || 'Trader',
    subject,
    textContent,
    htmlContent,
  });
}

async function verifyAdminCaller(req: ApiRequestLike): Promise<{
  uid: string;
  email: string;
  idToken: string;
}> {
  const user = await verifyFirebaseBearerUser(req);
  if (user.emailVerified && user.email.toLowerCase() === OWNER_ADMIN_EMAIL) {
    return { uid: user.uid, email: user.email, idToken: user.idToken };
  }

  // Fallback check: verify role === 'admin' on Firestore users/{uid} document
  const { projectId, firestoreDatabaseId } = getFirebaseAppletConfig();
  if (projectId) {
    try {
      const dbSegment = encodeURIComponent(firestoreDatabaseId || '(default)');
      const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${dbSegment}/documents/users/${encodeURIComponent(user.uid)}`;
      const docRes = await fetch(docUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${user.idToken}`,
        },
        signal: AbortSignal.timeout(8000),
      });
      if (docRes.ok) {
        const docData = (await docRes.json().catch(() => ({}))) as {
          fields?: {
            role?: { stringValue?: string };
          };
        };
        if (docData.fields?.role?.stringValue === 'admin') {
          return { uid: user.uid, email: user.email, idToken: user.idToken };
        }
      }
    } catch {
      // Fall through to 403
    }
  }

  throw Object.assign(new Error('Admin access required.'), { status: 403 });
}

async function verifyPaystackTransactionServerSide(params: {
  reference: string;
  expectedAmountNgn: number;
}): Promise<{ amountNgn: number; email: string }> {
  const { secretKey, error: keyError } = resolvePaystackSecretKey();
  if (keyError || !secretKey) {
    throw Object.assign(
      new Error(keyError || 'Paystack secret key is not configured on the server.'),
      { status: 500 },
    );
  }

  const verifyUrl = `https://api.paystack.co/transaction/verify/${encodeURIComponent(params.reference)}`;
  const verifyRes = await fetch(verifyUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(15_000),
  });

  const payload = (await verifyRes.json().catch(() => ({}))) as {
    status?: boolean;
    message?: string;
    data?: {
      status?: string;
      amount?: number;
      currency?: string;
      reference?: string;
      customer?: { email?: string };
    };
  };

  if (!verifyRes.ok || !payload.status || !payload.data) {
    throw Object.assign(
      new Error(payload.message || 'Could not verify Paystack payment reference.'),
      { status: 400 },
    );
  }

  if (payload.data.status !== 'success') {
    throw Object.assign(
      new Error(`Payment is not completed yet (status: ${String(payload.data.status || 'unknown')}).`),
      { status: 400 },
    );
  }

  if ((payload.data.currency || '').toUpperCase() !== 'NGN') {
    throw Object.assign(new Error('Payment currency must be NGN.'), { status: 400 });
  }

  const paidKobo = Number(payload.data.amount || 0);
  const expectedKobo = Math.round(params.expectedAmountNgn) * 100;
  if (!Number.isFinite(paidKobo) || paidKobo < expectedKobo) {
    throw Object.assign(
      new Error(
        `Verified payment amount (₦${Math.round(paidKobo / 100).toLocaleString('en-NG')}) is less than required tier price (₦${params.expectedAmountNgn.toLocaleString('en-NG')}).`,
      ),
      { status: 400 },
    );
  }

  return {
    amountNgn: Math.round(paidKobo / 100),
    email: typeof payload.data.customer?.email === 'string'
      ? payload.data.customer.email.toLowerCase()
      : '',
  };
}

export async function handlePropFirmTiers(
  req: ApiRequestLike,
  res: ApiResponseLike,
): Promise<void> {
  if ((req.method || 'GET').toUpperCase() !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  const { baseUrl } = resolvePropFirmBaseUrl();
  sendJson(res, 200, {
    ok: true,
    tiers: PROP_CHALLENGE_TIERS,
    rules: PROP_CHALLENGE_RULES,
    terminalUrl: baseUrl || DEFAULT_PROPFIRM_TERMINAL_URL,
    configured: Boolean(cleanEnvValue(process.env.PROPFIRM_API_SECRET)),
    emailConfigured: Boolean(getConfiguredEmailProvider()),
  });
}

export async function handlePropFirmPurchase(
  req: ApiRequestLike,
  res: ApiResponseLike,
): Promise<void> {
  if ((req.method || 'POST').toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  try {
    await verifyFirebaseBearerUser(req);
  } catch (err) {
    const status = (err as { status?: number })?.status || 401;
    sendJson(res, status, {
      error: err instanceof Error ? err.message : 'Authentication required.',
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = (await readJsonBody(req)) as Record<string, unknown>;
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  const paymentReference = String(body.paymentReference ?? body.reference ?? '').trim();
  if (!PAYSTACK_REF_RE.test(paymentReference)) {
    sendJson(res, 400, { error: 'Valid Paystack payment reference is required.' });
    return;
  }

  const requestedSize = Math.round(Number(body.accountSize));
  const tier = getTierBySize(requestedSize);
  if (!tier) {
    sendJson(res, 400, {
      error: 'Invalid account tier. Allowed sizes are $5,000, $10,000, $25,000, and $50,000.',
    });
    return;
  }

  const traderName = sanitizeTraderName(body.traderName);
  if (traderName.length < 2) {
    sendJson(res, 400, { error: 'Please enter your full name (at least 2 characters).' });
    return;
  }

  const traderEmail = sanitizeEmail(body.traderEmail);
  if (!EMAIL_RE.test(traderEmail)) {
    sendJson(res, 400, { error: 'Please enter a valid email address.' });
    return;
  }

  // 1. STRICTLY verify Paystack payment on the backend before calling the terminal app
  let verifiedPayment: { amountNgn: number; email: string };
  try {
    verifiedPayment = await verifyPaystackTransactionServerSide({
      reference: paymentReference,
      expectedAmountNgn: tier.priceNgn,
    });
  } catch (err) {
    const status = (err as { status?: number })?.status || 400;
    sendJson(res, status, {
      error: err instanceof Error ? err.message : 'Paystack verification failed.',
    });
    return;
  }

  // 2. Call external Prop Firm Terminal provisioning endpoint
  const { baseUrl } = resolvePropFirmBaseUrl();
  const terminalUrl = baseUrl || DEFAULT_PROPFIRM_TERMINAL_URL;
  let provision: PropProvisionResult;
  try {
    provision = await callPropFirmProvision({
      accountSize: tier.accountSize,
      traderName,
      traderEmail,
      competitionName: PROP_CHALLENGE_RULES.competitionName,
      paymentReference,
      profitTargetPct: PROP_CHALLENGE_RULES.profitTargetPct,
      phase2TargetPct: PROP_CHALLENGE_RULES.phase2TargetPct,
      maxDailyLossPct: PROP_CHALLENGE_RULES.maxDailyLossPct,
      maxDrawdownPct: PROP_CHALLENGE_RULES.maxDrawdownPct,
      minTradingDays: PROP_CHALLENGE_RULES.minTradingDays,
    });
  } catch (err) {
    const status = (err as { status?: number })?.status || 502;
    sendJson(res, status, {
      error:
        err instanceof Error
          ? err.message
          : 'Failed to provision trading competition account.',
      paymentReference,
    });
    return;
  }

  // 3. Best-effort email delivery wrapped in try/catch
  const emailResult: EmailDeliveryResult =
    !provision.alreadyProvisioned && provision.password
      ? await trySendPropCredentialsEmail({
          to: traderEmail,
          traderName,
          loginId: provision.loginId,
          password: provision.password,
          accountSize: provision.accountSize,
          paymentReference,
          terminalUrl,
        })
      : { sent: false, provider: getConfiguredEmailProvider() };

  sendJson(res, 200, {
    ok: true,
    loginId: provision.loginId,
    password: provision.password,
    alreadyProvisioned: provision.alreadyProvisioned,
    accountSize: provision.accountSize,
    traderName,
    traderEmail,
    paymentReference,
    amountNgn: verifiedPayment.amountNgn,
    terminalUrl,
    emailed: emailResult.sent,
    emailProvider: emailResult.provider,
    emailError: emailResult.error,
    status: 'success',
  });
}

export async function handlePropFirmAdminIssue(
  req: ApiRequestLike,
  res: ApiResponseLike,
): Promise<void> {
  if ((req.method || 'POST').toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  try {
    await verifyAdminCaller(req);
  } catch (err) {
    const status = (err as { status?: number })?.status || 403;
    sendJson(res, status, {
      error: err instanceof Error ? err.message : 'Admin access required.',
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = (await readJsonBody(req)) as Record<string, unknown>;
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  const accountSize = Math.round(Number(body.accountSize));
  if (!Number.isFinite(accountSize) || accountSize < 1000 || accountSize > 500000) {
    sendJson(res, 400, {
      error: 'Account size must be between $1,000 and $500,000.',
    });
    return;
  }

  const traderName = sanitizeTraderName(body.traderName);
  if (traderName.length < 2) {
    sendJson(res, 400, { error: 'Trader name is required (at least 2 characters).' });
    return;
  }

  const traderEmail = sanitizeEmail(body.traderEmail);
  if (!EMAIL_RE.test(traderEmail)) {
    sendJson(res, 400, { error: 'Valid trader email is required.' });
    return;
  }

  const rawRef = String(body.paymentReference ?? '').trim();
  const paymentReference = rawRef
    ? rawRef.replace(/[^a-zA-Z0-9._\-]/g, '_').slice(0, 128)
    : `BANK_${Date.now()}_${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

  if (paymentReference.length < 4) {
    sendJson(res, 400, { error: 'Payment reference must be at least 4 characters.' });
    return;
  }

  const tier = getTierBySize(accountSize);
  const rawAmount = Number(body.amountNgn);
  const amountNgn =
    Number.isFinite(rawAmount) && rawAmount >= 0 && rawAmount <= 100_000_000
      ? Math.round(rawAmount)
      : tier?.priceNgn ?? 0;

  const { baseUrl } = resolvePropFirmBaseUrl();
  const terminalUrl = baseUrl || DEFAULT_PROPFIRM_TERMINAL_URL;

  let provision: PropProvisionResult;
  try {
    provision = await callPropFirmProvision({
      accountSize,
      traderName,
      traderEmail,
      competitionName: PROP_CHALLENGE_RULES.competitionName,
      paymentReference,
      profitTargetPct: PROP_CHALLENGE_RULES.profitTargetPct,
      phase2TargetPct: PROP_CHALLENGE_RULES.phase2TargetPct,
      maxDailyLossPct: PROP_CHALLENGE_RULES.maxDailyLossPct,
      maxDrawdownPct: PROP_CHALLENGE_RULES.maxDrawdownPct,
      minTradingDays: PROP_CHALLENGE_RULES.minTradingDays,
    });
  } catch (err) {
    const status = (err as { status?: number })?.status || 502;
    sendJson(res, status, {
      error:
        err instanceof Error
          ? err.message
          : 'Failed to provision account on trading terminal.',
      paymentReference,
    });
    return;
  }

  const emailResult: EmailDeliveryResult =
    !provision.alreadyProvisioned && provision.password
      ? await trySendPropCredentialsEmail({
          to: traderEmail,
          traderName,
          loginId: provision.loginId,
          password: provision.password,
          accountSize: provision.accountSize,
          paymentReference,
          terminalUrl,
        })
      : { sent: false, provider: getConfiguredEmailProvider() };

  sendJson(res, 200, {
    ok: true,
    loginId: provision.loginId,
    password: provision.password,
    alreadyProvisioned: provision.alreadyProvisioned,
    accountSize: provision.accountSize,
    traderName,
    traderEmail,
    paymentReference,
    amountNgn,
    terminalUrl,
    emailed: emailResult.sent,
    emailProvider: emailResult.provider,
    emailError: emailResult.error,
    status: 'success',
  });
}

export async function handlePropFirmTestEmail(
  req: ApiRequestLike,
  res: ApiResponseLike,
): Promise<void> {
  if ((req.method || 'POST').toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  let adminUser: { uid: string; email: string; idToken: string };
  try {
    adminUser = await verifyAdminCaller(req);
  } catch (err) {
    const status = (err as { status?: number })?.status || 403;
    sendJson(res, status, {
      error: err instanceof Error ? err.message : 'Admin access required.',
    });
    return;
  }

  let body: Record<string, unknown> = {};
  try {
    body = ((await readJsonBody(req)) || {}) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const recipient = sanitizeEmail(body.to || adminUser.email);
  if (!EMAIL_RE.test(recipient)) {
    sendJson(res, 400, { error: 'Please provide a valid recipient email address.' });
    return;
  }

  const result = await sendEmailViaConfiguredProviders({
    to: recipient,
    toName: 'USY FX Admin',
    subject: 'Usy FX Challenge Email Test',
    textContent: `Your Usy FX Challenge email integration (${getConfiguredEmailProvider() || 'none'}) is working properly!`,
    htmlContent: `<div style="font-family:system-ui,sans-serif;padding:20px;color:#0f172a;"><h2>Email Test Successful</h2><p>Your Usy FX Challenge email integration is working properly via <strong>${escapeHtml(getConfiguredEmailProvider() || 'unknown')}</strong>.</p></div>`,
  });

  if (!result.sent) {
    sendJson(res, 502, {
      ok: false,
      provider: result.provider,
      error: result.error || 'Failed to send test email.',
    });
    return;
  }

  sendJson(res, 200, {
    ok: true,
    provider: result.provider,
    to: recipient,
  });
}

export async function handlePropFirmRouter(
  req: ApiRequestLike,
  res: ApiResponseLike,
): Promise<void> {
  const rawUrl = String(req.url || '/api/propfirm');
  let pathname = '';
  let sub = '';
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    pathname = parsed.pathname;
    sub = (parsed.searchParams.get('sub') || '').replace(/^\/+|\/+$/g, '');
  } catch {
    pathname = rawUrl;
  }

  const normalizedSub = sub.toLowerCase();
  if (normalizedSub === 'tiers' || pathname.endsWith('/api/propfirm/tiers')) {
    await handlePropFirmTiers(req, res);
    return;
  }
  if (
    normalizedSub === 'test-email' ||
    pathname.endsWith('/api/propfirm/test-email')
  ) {
    await handlePropFirmTestEmail(req, res);
    return;
  }
  if (
    normalizedSub === 'admin-issue' ||
    pathname.endsWith('/api/propfirm/admin-issue')
  ) {
    await handlePropFirmAdminIssue(req, res);
    return;
  }
  if (
    normalizedSub === 'provision' ||
    pathname.endsWith('/api/propfirm/provision') ||
    pathname.endsWith('/api/propfirm')
  ) {
    await handlePropFirmPurchase(req, res);
    return;
  }

  sendJson(res, 404, { error: 'Prop firm API endpoint not found.' });
}
