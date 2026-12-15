import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Megaphone, Radio, Wifi, WifiOff, X } from 'lucide-react';
import { DataTransactionItem, DataWalletSummary } from '../types/social';
import { Language } from '../lib/i18n';
import {
  DataPromoConfig,
  DEFAULT_DATA_PROMO_CONFIG,
  saveAdminDataPromoConfig,
} from '../lib/growthHub';
import { auth } from '../lib/firebase';
import { extractReadableError } from '../lib/thinkApi';
import { useBackHandler } from '../lib/backNavigation';

interface NetworkInfoLike {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

function getNetworkConnection(): NetworkInfoLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    connection?: NetworkInfoLike;
    mozConnection?: NetworkInfoLike;
    webkitConnection?: NetworkInfoLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection || null;
}

function parseValidityMs(validity?: string): number | null {
  if (!validity) return null;
  const lower = validity.toLowerCase();
  const dayMatch = lower.match(/(\d+)\s*(day|days|kwana)/);
  if (dayMatch) {
    return Number(dayMatch[1]) * 24 * 60 * 60 * 1000;
  }
  const hourMatch = lower.match(/(\d+)\s*(hr|hour|hours|awa)/);
  if (hourMatch) {
    return Number(hourMatch[1]) * 60 * 60 * 1000;
  }
  if (lower.includes('month') || lower.includes('wata')) {
    return 30 * 24 * 60 * 60 * 1000;
  }
  if (lower.includes('week') || lower.includes('mako')) {
    return 7 * 24 * 60 * 60 * 1000;
  }
  if (lower.includes('daily') || lower.includes('yau')) {
    return 24 * 60 * 60 * 1000;
  }
  return null;
}

const SNOOZE_KEY = 'usyfx_low_data_promo_snooze_until_v1';

interface LowDataPromoBannerProps {
  config: DataPromoConfig;
  language: Language;
  dataTransactions: DataTransactionItem[];
  wallet: DataWalletSummary | null;
  forcePreview?: boolean;
  onDismissPreview?: () => void;
  onOpenBuyData: () => void;
}

export const LowDataPromoBanner: React.FC<LowDataPromoBannerProps> = ({
  config,
  language,
  dataTransactions,
  wallet,
  forcePreview = false,
  onDismissPreview,
  onOpenBuyData,
}) => {
  const isHa = language === 'ha';
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [netTick, setNetTick] = useState(0);
  const [probeState, setProbeState] = useState<{
    kind: 'ok' | 'slow' | 'stalled';
    latencyMs: number | null;
  }>({ kind: 'ok', latencyMs: null });
  const [snoozedUntil, setSnoozedUntil] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(SNOOZE_KEY);
      return raw ? Number(raw) || 0 : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const conn = getNetworkConnection();
    const onConnChange = () => setNetTick((v) => v + 1);
    conn?.addEventListener?.('change', onConnChange);

    let cancelled = false;
    const runProbe = async () => {
      if (cancelled || typeof document === 'undefined' || document.visibilityState !== 'visible') {
        return;
      }
      if (!navigator.onLine) {
        setProbeState({ kind: 'stalled', latencyMs: null });
        return;
      }
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 4000);
      const started = performance.now();
      try {
        const res = await fetch('/api/growth/data-promo?ping=1', {
          cache: 'no-store',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        const elapsed = Math.round(performance.now() - started);
        if (!cancelled) {
          if (!res.ok) {
            setProbeState({ kind: 'stalled', latencyMs: elapsed });
          } else if (elapsed >= 1800) {
            setProbeState({ kind: 'slow', latencyMs: elapsed });
          } else {
            setProbeState({ kind: 'ok', latencyMs: elapsed });
          }
        }
      } catch {
        if (!cancelled) {
          setProbeState({ kind: 'stalled', latencyMs: null });
        }
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    const initialTimer = window.setTimeout(() => {
      void runProbe();
    }, 1500);
    const intervalId = window.setInterval(() => {
      void runProbe();
    }, 45000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void runProbe();
      }
    };
    window.addEventListener('online', runProbe);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('online', runProbe);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
      conn?.removeEventListener?.('change', onConnChange);
    };
  }, []);

  const signalStatus = useMemo(() => {
    const conn = getNetworkConnection();
    const eff = (conn?.effectiveType || '').toLowerCase();
    const saveData = Boolean(conn?.saveData);
    const downlink = typeof conn?.downlink === 'number' ? conn.downlink : null;
    const rtt = typeof conn?.rtt === 'number' ? conn.rtt : null;

    if (!isOnline) {
      return {
        triggered: true,
        kind: 'offline' as const,
        reasonHa: 'Network ya katse ko datarka ta ƙare (Offline)',
        reasonEn: 'Connection dropped or data exhausted (Offline)',
      };
    }

    if (saveData) {
      return {
        triggered: true,
        kind: 'low' as const,
        reasonHa: 'An kunna Data Saver — alamun ƙarancin data',
        reasonEn: 'Data Saver is active — low mobile data detected',
      };
    }

    if (
      eff === 'slow-2g' ||
      eff === '2g' ||
      eff === '3g' ||
      (downlink !== null && downlink > 0 && downlink < 1.5) ||
      (rtt !== null && rtt >= 450)
    ) {
      const speedTag = eff ? eff.toUpperCase() : 'Slow';
      return {
        triggered: true,
        kind: 'slow' as const,
        reasonHa: `Network yana nauyi (${speedTag}) — datarka na iya kusa ƙarewa`,
        reasonEn: `Slow connection (${speedTag}) — mobile data may be running low`,
      };
    }

    if (probeState.kind === 'stalled') {
      return {
        triggered: true,
        kind: 'offline' as const,
        reasonHa: 'Network ya tsaya ko datarka ta ƙare (No Data Response)',
        reasonEn: 'Network stalled or mobile data exhausted',
      };
    }

    if (probeState.kind === 'slow') {
      return {
        triggered: true,
        kind: 'slow' as const,
        reasonHa: `Network yana tafiya a hankali (${probeState.latencyMs ?? ''}ms) — datarka na iya kusa ƙarewa`,
        reasonEn: `High network latency (${probeState.latencyMs ?? ''}ms) — data may be running low`,
      };
    }

    // Check recent successful in-app data bundle nearing expiry
    const latestPurchase = dataTransactions.find(
      (tx) => tx.type === 'purchase' && tx.status === 'success' && tx.validity,
    );
    if (latestPurchase) {
      const durationMs = parseValidityMs(latestPurchase.validity);
      if (durationMs && durationMs > 0) {
        const elapsed = Date.now() - latestPurchase.createdAtMs;
        if (elapsed >= durationMs * 0.8 && elapsed <= durationMs * 1.25) {
          return {
            triggered: true,
            kind: 'expiring' as const,
            reasonHa: `Datar da ka saya (${latestPurchase.networkName || ''} ${latestPurchase.planName || ''}) ta kusa ƙarewa`,
            reasonEn: `Your ${latestPurchase.networkName || ''} ${latestPurchase.planName || ''} plan is nearing expiry`,
          };
        }
      }
    }

    return {
      triggered: false,
      kind: 'normal' as const,
      reasonHa: '',
      reasonEn: '',
    };
  }, [isOnline, netTick, probeState, dataTransactions]);

  const isSnoozed = !forcePreview && Date.now() < snoozedUntil && isOnline;
  const shouldShow =
    forcePreview ||
    (config.enabled &&
      !isSnoozed &&
      (config.mode === 'always_show' || signalStatus.triggered));

  if (!shouldShow) return null;

  const handleDismiss = () => {
    if (forcePreview) {
      onDismissPreview?.();
      return;
    }
    const until = Date.now() + 4 * 60 * 60 * 1000;
    setSnoozedUntil(until);
    try {
      localStorage.setItem(SNOOZE_KEY, String(until));
    } catch {
      // ignore storage errors
    }
  };

  const headline = isHa ? config.headlineHa : config.headlineEn;
  const offerText = isHa ? config.promoOfferHa : config.promoOfferEn;
  const ctaText = isHa ? config.ctaHa : config.ctaEn;
  const walletHint =
    wallet && wallet.balanceNgn > 0
      ? isHa
        ? `Wallet: ₦${wallet.balanceNgn.toLocaleString('en-NG')}`
        : `Wallet: ₦${wallet.balanceNgn.toLocaleString('en-NG')}`
      : null;

  const reasonLabel = forcePreview
    ? isHa
      ? 'Gwajin Tallan Low-Data (Admin Preview)'
      : 'Low-Data Promo Preview'
    : isHa
      ? signalStatus.reasonHa || 'Tallan Data Mai Sauƙi · MTN · Airtel · Glo · 9mobile'
      : signalStatus.reasonEn || 'Fast & Affordable Mobile Data Promo';

  return (
    <aside
      aria-label={isHa ? 'Tallan Data' : 'Data Offer Banner'}
      className="mb-3 rounded-2xl border border-amber-500/40 bg-amber-50/90 dark:bg-amber-950/35 px-3.5 py-3 shadow-xs"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 mt-0.5">
            {signalStatus.kind === 'offline' ? (
              <WifiOff className="w-4 h-4" />
            ) : (
              <Wifi className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex flex-wrap items-center gap-1.5">
              <span>{reasonLabel}</span>
              {walletHint && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{walletHint}</span>
                </>
              )}
            </p>
            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
              {headline}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
              {offerText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <button
            type="button"
            onClick={onOpenBuyData}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
          >
            <Wifi className="w-3.5 h-3.5" />
            <span>{ctaText}</span>
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={isHa ? 'Rufe talla' : 'Dismiss banner'}
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};

interface DataPromoAdminModalProps {
  isOpen: boolean;
  config: DataPromoConfig;
  language: Language;
  onClose: () => void;
  onUpdated: (next: DataPromoConfig) => void;
  onTriggerPreview: () => void;
  onToast: (msg: string) => void;
}

export const DataPromoAdminModal: React.FC<DataPromoAdminModalProps> = ({
  isOpen,
  config,
  language,
  onClose,
  onUpdated,
  onTriggerPreview,
  onToast,
}) => {
  useBackHandler(isOpen, onClose);
  const isHa = language === 'ha';

  const [enabled, setEnabled] = useState(config.enabled);
  const [mode, setMode] = useState<DataPromoConfig['mode']>(config.mode);
  const [headlineHa, setHeadlineHa] = useState(config.headlineHa);
  const [headlineEn, setHeadlineEn] = useState(config.headlineEn);
  const [promoOfferHa, setPromoOfferHa] = useState(config.promoOfferHa);
  const [promoOfferEn, setPromoOfferEn] = useState(config.promoOfferEn);
  const [ctaHa, setCtaHa] = useState(config.ctaHa);
  const [ctaEn, setCtaEn] = useState(config.ctaEn);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setEnabled(config.enabled);
      setMode(config.mode);
      setHeadlineHa(config.headlineHa);
      setHeadlineEn(config.headlineEn);
      setPromoOfferHa(config.promoOfferHa);
      setPromoOfferEn(config.promoOfferEn);
      setCtaHa(config.ctaHa);
      setCtaEn(config.ctaEn);
    }
  }, [isOpen, config]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Authentication required.');
      const next = await saveAdminDataPromoConfig(token, {
        enabled,
        mode,
        headlineHa: headlineHa.trim() || DEFAULT_DATA_PROMO_CONFIG.headlineHa,
        headlineEn: headlineEn.trim() || DEFAULT_DATA_PROMO_CONFIG.headlineEn,
        promoOfferHa: promoOfferHa.trim() || DEFAULT_DATA_PROMO_CONFIG.promoOfferHa,
        promoOfferEn: promoOfferEn.trim() || DEFAULT_DATA_PROMO_CONFIG.promoOfferEn,
        ctaHa: ctaHa.trim() || DEFAULT_DATA_PROMO_CONFIG.ctaHa,
        ctaEn: ctaEn.trim() || DEFAULT_DATA_PROMO_CONFIG.ctaEn,
      });
      onUpdated(next);
      onToast(isHa ? 'An adana tsarin tallan data!' : 'Low-data promo settings saved!');
      onClose();
    } catch (err) {
      onToast(extractReadableError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isHa ? 'Tsarin Tallan Data' : 'Low-Data Promo Settings'}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-4 shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {isHa ? 'Tallan Data Lokacin Ƙarancin Network' : 'Low-Data Promo Manager'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isHa
                  ? 'Yana gano slow network, Data Saver, offline ko kusa ƙarewar data.'
                  : 'Automatically promotes your data bundles on slow, offline, or expiring connections.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          <label className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 cursor-pointer">
            <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isHa ? 'Kunna Tallan Data a App' : 'Enable Low-Data Promo Banner'}
            </span>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
          </label>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isHa ? 'Lokacin Nuna Talla' : 'Trigger Mode'}
            </label>
            <select
              value={mode}
              onChange={(e) =>
                setMode(e.target.value === 'always_show' ? 'always_show' : 'smart_low_data')
              }
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold"
            >
              <option value="smart_low_data">
                {isHa
                  ? 'Kai tsaye idan data/network ya yi ƙasa ko ta kusa ƙarewa'
                  : 'Auto-detect Slow/Low Data, Data Saver, Offline & Expiring Plan'}
              </option>
              <option value="always_show">
                {isHa
                  ? 'Nuna wa duka masu amfani a kullum'
                  : 'Show promo banner to all users'}
              </option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isHa ? 'Babban Taken Talla (Hausa)' : 'Headline (Hausa)'}
            </label>
            <input
              type="text"
              value={headlineHa}
              onChange={(e) => setHeadlineHa(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isHa ? 'Bayanin Farashi / Garabasa (Hausa)' : 'Offer Details (Hausa)'}
            </label>
            <input
              type="text"
              value={promoOfferHa}
              onChange={(e) => setPromoOfferHa(e.target.value)}
              placeholder="Misali: MTN 1GB ₦450 · Airtel · Glo · 9mobile!"
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isHa ? 'Taken Talla (English)' : 'Headline (English)'}
            </label>
            <input
              type="text"
              value={headlineEn}
              onChange={(e) => setHeadlineEn(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isHa ? 'Bayanin Garabasa (English)' : 'Offer Details (English)'}
            </label>
            <input
              type="text"
              value={promoOfferEn}
              onChange={(e) => setPromoOfferEn(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {isHa ? 'Rubutun Maɓalli (HA)' : 'Button Label (HA)'}
              </label>
              <input
                type="text"
                value={ctaHa}
                onChange={(e) => setCtaHa(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {isHa ? 'Rubutun Maɓalli (EN)' : 'Button Label (EN)'}
              </label>
              <input
                type="text"
                value={ctaEn}
                onChange={(e) => setCtaEn(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                onTriggerPreview();
                onClose();
              }}
              className="min-h-[42px] px-3.5 rounded-xl bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>{isHa ? 'Gwada Tallan Yanzu' : 'Preview Banner'}</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isHa ? 'Adana Tsari' : 'Save Settings'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
