import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  History,
  Loader2,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wallet,
  Wifi,
  X,
} from 'lucide-react';
import {
  BuyDataReceiptResponse,
  DataGatewayProvider,
  DataTransactionItem,
  DataWalletSummary,
  SmePlugDataPlanItem,
  SmePlugNetworkItem,
} from '../types/social';
import { Translations } from '../lib/i18n';
import { useBackHandler } from '../lib/backNavigation';
import {
  fetchSmePlugCatalog,
  isValidNigerianPhone,
  normalizeNigerianPhone,
  purchaseSmePlugAirtime,
  purchaseSmePlugData,
} from '../lib/smeplug';
import {
  formatNaira,
  openPaystackCheckout,
  verifyPaystackPaymentOnServer,
} from '../lib/paystack';
import {
  debitDataWalletForPurchase,
  finalizeDataPurchaseTransaction,
  recordDataPurchaseTransaction,
  recordDataWalletTopup,
  refundFailedDataPurchase,
} from '../lib/firestoreSocial';
import { EducationalDisclaimer } from './EducationalDisclaimer';

interface BuyDataModalProps {
  isOpen: boolean;
  initialShowFund?: boolean;
  userId: string;
  userEmail: string;
  isAdmin: boolean;
  wallet: DataWalletSummary | null;
  transactions: DataTransactionItem[];
  t: Translations;
  onClose: () => void;
  onToast: (msg: string) => void;
}

const TOPUP_PRESETS = [100, 200, 500, 1000, 2000, 5000];
const AIRTIME_PRESETS = [100, 200, 500, 1000, 2000];

function getNetworkAccent(name: string): {
  activeClass: string;
  dotClass: string;
} {
  const lower = name.toLowerCase();
  if (lower.includes('mtn')) {
    return {
      activeClass:
        'bg-amber-400/20 border-amber-500 text-amber-800 dark:text-amber-300 ring-2 ring-amber-400/40',
      dotClass: 'bg-amber-500',
    };
  }
  if (lower.includes('airtel')) {
    return {
      activeClass:
        'bg-rose-500/15 border-rose-500 text-rose-800 dark:text-rose-300 ring-2 ring-rose-500/35',
      dotClass: 'bg-rose-500',
    };
  }
  if (lower.includes('glo')) {
    return {
      activeClass:
        'bg-emerald-500/15 border-emerald-500 text-emerald-800 dark:text-emerald-300 ring-2 ring-emerald-500/35',
      dotClass: 'bg-emerald-500',
    };
  }
  return {
    activeClass:
      'bg-teal-500/15 border-teal-500 text-teal-800 dark:text-teal-300 ring-2 ring-teal-500/35',
    dotClass: 'bg-teal-500',
  };
}

export function BuyDataModal({
  isOpen,
  initialShowFund = false,
  userId,
  userEmail,
  isAdmin,
  wallet,
  transactions,
  t,
  onClose,
  onToast,
}: BuyDataModalProps) {
  useBackHandler(isOpen, onClose);

  const [activeTab, setActiveTab] = useState<'buy' | 'history'>('buy');
  const [serviceType, setServiceType] = useState<'data' | 'airtime'>('data');
  const [selectedProvider, setSelectedProvider] = useState<DataGatewayProvider>('bilalsadasub');
  const [bilalsadasubConfigured, setBilalsadasubConfigured] = useState(false);
  const [vtpassConfigured, setVtpassConfigured] = useState(false);
  const [smeplugConfigured, setSmeplugConfigured] = useState(false);
  const [networks, setNetworks] = useState<SmePlugNetworkItem[]>([]);
  const [plans, setPlans] = useState<SmePlugDataPlanItem[]>([]);
  const [catalogConfigured, setCatalogConfigured] = useState(true);
  const [catalogWarning, setCatalogWarning] = useState('');
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  const [selectedNetworkId, setSelectedNetworkId] = useState('');
  const [selectedPlanType, setSelectedPlanType] = useState('ALL');
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [airtimeAmountText, setAirtimeAmountText] = useState('100');
  const [phone, setPhone] = useState('');
  const [useAdminDirect, setUseAdminDirect] = useState(false);

  const [showFundPanel, setShowFundPanel] = useState(false);
  const [topupAmountText, setTopupAmountText] = useState('1000');
  const [paystackEmailInput, setPaystackEmailInput] = useState('');
  const [showManualVerify, setShowManualVerify] = useState(false);
  const [manualPaystackRef, setManualPaystackRef] = useState('');
  const [pendingTopup, setPendingTopup] = useState<{
    reference: string;
    amountNgn: number;
  } | null>(null);
  const [fundingWallet, setFundingWallet] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [receipt, setReceipt] = useState<BuyDataReceiptResponse | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  const walletBalance = wallet?.balanceNgn ?? 0;
  const effectivePaystackEmail = (userEmail.trim() || paystackEmailInput.trim());
  const pendingTopupStorageKey = `wc_pending_data_topup_${userId}`;

  useEffect(() => {
    if (!isOpen || !userId) return;
    try {
      const raw = window.localStorage.getItem(pendingTopupStorageKey);
      if (!raw) {
        setPendingTopup(null);
        return;
      }
      const parsed = JSON.parse(raw) as { reference?: string; amountNgn?: number };
      if (
        typeof parsed?.reference === 'string' &&
        parsed.reference.trim().length >= 4 &&
        typeof parsed?.amountNgn === 'number' &&
        parsed.amountNgn >= 100
      ) {
        setPendingTopup({
          reference: parsed.reference.trim(),
          amountNgn: Math.round(parsed.amountNgn),
        });
      } else {
        setPendingTopup(null);
      }
    } catch {
      setPendingTopup(null);
    }
  }, [isOpen, userId, pendingTopupStorageKey]);

  const loadCatalog = useCallback(
    async (forceRefresh = false, providerOverride?: DataGatewayProvider) => {
      setLoadingCatalog(true);
      setErrorMsg('');
      try {
        const data = await fetchSmePlugCatalog(forceRefresh, providerOverride);
        setNetworks(data.networks);
        setPlans(data.plans);
        setCatalogConfigured(data.configured);
        setBilalsadasubConfigured(Boolean(data.bilalsadasubConfigured));
        setVtpassConfigured(Boolean(data.vtpassConfigured));
        setSmeplugConfigured(Boolean(data.smeplugConfigured));
        if (
          data.provider === 'bilalsadasub' ||
          data.provider === 'vtpass' ||
          data.provider === 'smeplug'
        ) {
          setSelectedProvider(data.provider);
        }
        setCatalogWarning(data.warning || '');

        if (data.networks.length > 0) {
          setSelectedNetworkId((prev) =>
            prev && data.networks.some((n) => n.id === prev)
              ? prev
              : data.networks[0].id,
          );
        } else {
          setSelectedNetworkId('');
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : 'Unable to load mobile data plans.',
        );
      } finally {
        setLoadingCatalog(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    if (initialShowFund) {
      setActiveTab('buy');
      setShowFundPanel(true);
    }
    void loadCatalog(false);
  }, [isOpen, initialShowFund, loadCatalog]);

  const networkPlans = useMemo(
    () => plans.filter((p) => p.networkId === selectedNetworkId),
    [plans, selectedNetworkId],
  );

  const availablePlanTypes = useMemo(() => {
    const types = Array.from(
      new Set(networkPlans.map((p) => p.planType.trim()).filter(Boolean)),
    );
    return types;
  }, [networkPlans]);

  useEffect(() => {
    setSelectedPlanType('ALL');
  }, [selectedNetworkId]);

  const filteredPlans = useMemo(() => {
    if (selectedPlanType === 'ALL') return networkPlans;
    if (selectedPlanType === '1GB+') {
      return networkPlans.filter((p) =>
        /\b\d+(?:\.\d+)?\s*(?:GB|TB)/i.test(`${p.dataSize} ${p.name}`),
      );
    }
    return networkPlans.filter((p) => p.planType === selectedPlanType);
  }, [networkPlans, selectedPlanType]);

  useEffect(() => {
    if (filteredPlans.length === 0) {
      setSelectedPlanId('');
      return;
    }
    setSelectedPlanId((prev) =>
      prev && filteredPlans.some((p) => p.planId === prev)
        ? prev
        : filteredPlans[0].planId,
    );
  }, [filteredPlans]);

  const selectedPlan = useMemo(
    () =>
      filteredPlans.find((p) => p.planId === selectedPlanId) ??
      networkPlans.find((p) => p.planId === selectedPlanId) ??
      null,
    [filteredPlans, networkPlans, selectedPlanId],
  );

  const selectedNetwork = useMemo(
    () => networks.find((n) => n.id === selectedNetworkId) ?? null,
    [networks, selectedNetworkId],
  );

  const airtimeAmountNgn = useMemo(() => {
    const parsed = Math.round(Number(airtimeAmountText.replace(/[^\d]/g, '')));
    return Number.isFinite(parsed) ? parsed : 0;
  }, [airtimeAmountText]);

  const airtimeValid = airtimeAmountNgn >= 50 && airtimeAmountNgn <= 50000;
  const activePurchaseAmountNgn =
    serviceType === 'airtime'
      ? airtimeAmountNgn
      : (selectedPlan?.priceNgn ?? 0);

  const normalizedPhone = normalizeNigerianPhone(phone);
  const phoneValid = isValidNigerianPhone(normalizedPhone);
  const hasSufficientWallet =
    serviceType === 'airtime'
      ? airtimeValid && walletBalance >= airtimeAmountNgn
      : selectedPlan
        ? walletBalance >= selectedPlan.priceNgn
        : false;

  const handleCopyReference = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const completeTopupVerification = async (
    reference: string,
    expectedAmountNgn: number,
  ) => {
    const verified = await verifyPaystackPaymentOnServer({
      reference,
      channelId: 'data_wallet_topup',
      expectedAmountNgn,
      billingCycle: 'once',
      categoryHint: 'Wallet Top-up',
      details: `VTU Wallet Top-up (₦${Math.round(expectedAmountNgn).toLocaleString('en-NG')})`,
      profitNgn: 0,
    });

    await recordDataWalletTopup({
      userId,
      amountNgn: verified.grossAmountNgn,
      paystackReference: verified.reference,
    });

    try {
      window.localStorage.removeItem(pendingTopupStorageKey);
    } catch {
      // Ignore storage errors
    }
    setPendingTopup(null);
    setManualPaystackRef('');
    setShowManualVerify(false);
    setShowFundPanel(false);
    onToast(t.walletFundedSuccess);
  };

  const handleVerifySavedOrManualTopup = async (
    reference: string,
    expectedAmountNgn: number,
  ) => {
    const cleanRef = reference.trim();
    const safeAmount = Math.max(100, Math.round(expectedAmountNgn));
    if (!cleanRef || cleanRef.length < 4) {
      setErrorMsg('Enter a valid Paystack transaction reference.');
      return;
    }
    setErrorMsg('');
    setFundingWallet(true);
    try {
      await completeTopupVerification(cleanRef, safeAmount);
    } catch (err) {
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Unable to verify Paystack reference right now.';
      if (/already been credited/i.test(msg)) {
        try {
          window.localStorage.removeItem(pendingTopupStorageKey);
        } catch {
          // Ignore storage errors
        }
        setPendingTopup(null);
      }
      setErrorMsg(msg);
    } finally {
      setFundingWallet(false);
    }
  };

  const handleFundWallet = async () => {
    const amountNgn = Math.round(Number(topupAmountText.replace(/[^\d]/g, '')));
    if (!Number.isFinite(amountNgn) || amountNgn < 100) {
      setErrorMsg('Minimum Paystack wallet deposit is ₦100.');
      return;
    }
    if (!effectivePaystackEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(effectivePaystackEmail)) {
      setErrorMsg('Please enter a valid email address for your Paystack receipt.');
      return;
    }

    setErrorMsg('');
    setFundingWallet(true);
    try {
      const ref = await openPaystackCheckout({
        email: effectivePaystackEmail,
        amountNgn,
        channelId: 'data_wallet_topup',
        channelName: 'USY FX Data Wallet',
        billingCycle: 'once',
        userId,
      });

      const pendingItem = { reference: ref, amountNgn };
      setPendingTopup(pendingItem);
      try {
        window.localStorage.setItem(
          pendingTopupStorageKey,
          JSON.stringify(pendingItem),
        );
      } catch {
        // Ignore storage errors
      }

      await completeTopupVerification(ref, amountNgn);
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYSTACK_CANCELLED') {
        return;
      }
      setErrorMsg(
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Unable to fund wallet right now.',
      );
    } finally {
      setFundingWallet(false);
    }
  };

  const handleBuyData = async (mode: 'wallet' | 'smeplug_direct') => {
    setErrorMsg('');
    if (!catalogConfigured || networks.length === 0) {
      setErrorMsg(catalogWarning || t.smePlugNotConfiguredNotice);
      return;
    }
    if (!selectedNetworkId) {
      setErrorMsg('Please select a mobile network.');
      return;
    }
    if (!phoneValid) {
      setErrorMsg(t.phoneInvalidErr);
      return;
    }

    if (serviceType === 'airtime') {
      if (!airtimeValid) {
        setErrorMsg('Enter an airtime amount between ₦50 and ₦50,000.');
        return;
      }
      if (mode === 'wallet' && walletBalance < airtimeAmountNgn) {
        setErrorMsg(t.insufficientWalletHint);
        return;
      }
    } else {
      if (!selectedPlan) {
        setErrorMsg('Please select a mobile data plan.');
        return;
      }
      if (mode === 'wallet' && walletBalance < selectedPlan.priceNgn) {
        setErrorMsg(t.insufficientWalletHint);
        return;
      }
    }

    setSubmitting(true);
    let debitedWalletTxId = '';

    const purchaseNetworkId =
      serviceType === 'airtime'
        ? selectedNetworkId
        : selectedPlan!.networkId;
    const purchaseNetworkName =
      serviceType === 'airtime'
        ? selectedNetwork?.name || `Network ${selectedNetworkId}`
        : selectedPlan!.networkName;
    const purchasePlanId =
      serviceType === 'airtime' ? 'airtime' : selectedPlan!.planId;
    const purchasePlanName =
      serviceType === 'airtime'
        ? `${purchaseNetworkName} ${formatNaira(airtimeAmountNgn)} Airtime`
        : selectedPlan!.name;
    const purchaseValidity =
      serviceType === 'airtime' ? 'Instant Airtime' : selectedPlan!.validity;
    const purchaseAmountNgn =
      serviceType === 'airtime' ? airtimeAmountNgn : selectedPlan!.priceNgn;

    const customerReference = `WC_${serviceType === 'airtime' ? 'AIRTIME' : 'DATA'}_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 7)}`.replace(/[^a-zA-Z0-9_-]/g, '');

    try {
      // Bank-style debit-first when paying from wallet:
      // Deduct immediately in Firestore BEFORE calling SMEPlug so balance updates like a bank
      // and cannot remain un-deducted if network hiccups after delivery.
      if (mode === 'wallet') {
        debitedWalletTxId = await debitDataWalletForPurchase({
          userId,
          reference: customerReference,
          networkId: purchaseNetworkId,
          networkName: purchaseNetworkName,
          planId: purchasePlanId,
          planName: purchasePlanName,
          validity: purchaseValidity,
          phone: normalizedPhone,
          amountNgn: purchaseAmountNgn,
          note: `Debited ${formatNaira(purchaseAmountNgn)} from wallet for ${purchasePlanName}`,
        });
      }

      const res =
        serviceType === 'airtime'
          ? await purchaseSmePlugAirtime({
              provider: selectedProvider,
              networkId: purchaseNetworkId,
              amountNgn: airtimeAmountNgn,
              phone: normalizedPhone,
              customerReference: debitedWalletTxId || customerReference,
              paymentMethod: mode,
            })
          : await purchaseSmePlugData({
              kind: 'data',
              provider: selectedPlan?.provider || selectedProvider,
              networkId: purchaseNetworkId,
              planId: selectedPlan!.planId,
              planToken: selectedPlan!.planToken,
              phone: normalizedPhone,
              customerReference: debitedWalletTxId || customerReference,
              paymentMethod: mode,
            });

      if (mode === 'wallet' && debitedWalletTxId) {
        await finalizeDataPurchaseTransaction({
          reference: debitedWalletTxId,
          providerReference: res.providerReference,
          note: res.message,
        });
      } else {
        await recordDataPurchaseTransaction({
          userId,
          reference: res.reference,
          providerReference: res.providerReference,
          networkId: res.networkId,
          networkName: res.networkName,
          planId: res.planId,
          planName: res.planName,
          validity: res.validity,
          phone: res.phone,
          amountNgn: res.amountNgn,
          paymentMethod: mode,
          status: res.status,
          note: res.message,
        });
      }

      setReceipt(res);
      onToast(res.message);
    } catch (err) {
      const rawMessage =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Unable to complete purchase right now.';

      if (/unavailable or outdated/i.test(rawMessage)) {
        void loadCatalog(true);
      }

      if (mode === 'wallet' && debitedWalletTxId) {
        const refunded = await refundFailedDataPurchase({
          userId,
          reference: debitedWalletTxId,
          reason: `Reversed (${rawMessage})`,
        });
        if (refunded) {
          setErrorMsg(`${rawMessage} — ${t.walletRefundedNotice}`);
          return;
        }
      }

      setErrorMsg(rawMessage);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.buyDataTitle}
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg max-h-[92dvh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Wifi className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 truncate">
                {t.buyDataTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {t.buyDataSubtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('buy')}
            className={`flex-1 min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              activeTab === 'buy'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{t.buyDataTabBuy}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex-1 min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              activeTab === 'history'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>
              {t.buyDataTabHistory}
              {transactions.length > 0 ? ` (${transactions.length})` : ''}
            </span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Wallet Summary Card */}
          <div className="rounded-2xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-900 text-white p-4 border border-emerald-800/70">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300/90 flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5" />
                  <span>{t.walletBalanceLabel}</span>
                </p>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                  {formatNaira(walletBalance)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setShowFundPanel((v) => !v);
                }}
                className="min-h-[38px] px-3.5 rounded-xl bg-white text-emerald-900 text-xs font-bold hover:bg-emerald-50 inline-flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.fundWalletBtn}</span>
              </button>
            </div>

            {showFundPanel && (
              <div className="mt-3 pt-3 border-t border-white/15 space-y-2.5">
                <p className="text-xs font-semibold text-emerald-100">
                  {t.fundWalletTitle}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {TOPUP_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTopupAmountText(String(preset))}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                        Number(topupAmountText) === preset
                          ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                          : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                      }`}
                    >
                      {formatNaira(preset)}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={topupAmountText}
                    onChange={(e) =>
                      setTopupAmountText(e.target.value.replace(/\D/g, '').slice(0, 7))
                    }
                    placeholder={t.fundWalletAmountLabel}
                    className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-white/10 border border-white/25 text-white placeholder:text-white/50 text-sm font-semibold focus:outline-none focus:border-emerald-300"
                  />
                  <button
                    type="button"
                    disabled={fundingWallet}
                    onClick={() => void handleFundWallet()}
                    className="h-10 px-4 rounded-xl bg-emerald-400 text-slate-950 text-xs font-bold hover:bg-emerald-300 disabled:opacity-60 inline-flex items-center gap-1.5 shrink-0"
                  >
                    {fundingWallet ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{t.fundingWalletLabel}</span>
                      </>
                    ) : (
                      <span>{t.fundWalletConfirmBtn}</span>
                    )}
                  </button>
                </div>
                {!userEmail.trim() && (
                  <input
                    type="email"
                    value={paystackEmailInput}
                    onChange={(e) => setPaystackEmailInput(e.target.value)}
                    placeholder="Email for Paystack receipt (e.g. name@gmail.com)"
                    className="w-full h-9 px-3 rounded-xl bg-white/10 border border-white/25 text-white placeholder:text-white/50 text-xs focus:outline-none focus:border-emerald-300"
                  />
                )}
                <p className="text-[11px] text-emerald-200/85 leading-snug">
                  {t.fundWalletExactHint}
                </p>
                <EducationalDisclaimer variant="dark-checkout" className="mt-1" />

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowManualVerify((v) => !v)}
                    className="text-[11px] font-semibold text-emerald-300 hover:text-white underline underline-offset-2"
                  >
                    {showManualVerify
                      ? 'Hide reference check'
                      : 'Already paid? Verify Paystack reference'}
                  </button>
                  {showManualVerify && (
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        type="text"
                        value={manualPaystackRef}
                        onChange={(e) => setManualPaystackRef(e.target.value)}
                        placeholder="Paystack ref (e.g. WC_data_wallet_...)"
                        className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-white/10 border border-white/25 text-white placeholder:text-white/50 text-xs focus:outline-none focus:border-emerald-300"
                      />
                      <button
                        type="button"
                        disabled={fundingWallet || !manualPaystackRef.trim()}
                        onClick={() =>
                          void handleVerifySavedOrManualTopup(
                            manualPaystackRef,
                            Number(topupAmountText.replace(/[^\d]/g, '')) || 100,
                          )
                        }
                        className="h-9 px-3 rounded-xl bg-white text-emerald-900 text-xs font-bold hover:bg-emerald-50 disabled:opacity-50 shrink-0"
                      >
                        Verify
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {pendingTopup && (
              <div className="mt-3 pt-3 border-t border-white/15 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-amber-200">
                    Uncredited Paystack deposit ({formatNaira(pendingTopup.amountNgn)})
                  </p>
                  <p className="text-[10px] font-mono text-emerald-200/80 truncate">
                    {pendingTopup.reference}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={fundingWallet}
                  onClick={() =>
                    void handleVerifySavedOrManualTopup(
                      pendingTopup.reference,
                      pendingTopup.amountNgn,
                    )
                  }
                  className="h-8 px-3 rounded-lg bg-amber-300 text-slate-950 text-[11px] font-bold hover:bg-amber-200 disabled:opacity-50 shrink-0"
                >
                  {fundingWallet ? 'Verifying...' : 'Verify & Credit'}
                </button>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activeTab === 'buy' ? (
            receipt ? (
              /* Success Receipt */
              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <h3 className="font-display font-bold text-sm text-emerald-900 dark:text-emerald-200">
                      {receipt.kind === 'airtime'
                        ? t.receiptAirtimeTitle
                        : t.receiptTitle}
                    </h3>
                    <p className="text-xs text-emerald-700 dark:text-emerald-300/90">
                      {receipt.message}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/70 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t.receiptRefLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyReference(receipt.reference)}
                      className="font-mono font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1 hover:text-emerald-600"
                    >
                      <span className="truncate max-w-[180px]">{receipt.reference}</span>
                      {copiedRef ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </button>
                  </div>

                  {receipt.providerReference &&
                    receipt.providerReference !== receipt.reference && (
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">
                          {t.receiptProviderRefLabel}
                        </span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {receipt.providerReference}
                        </span>
                      </div>
                    )}

                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t.receiptNetworkLabel}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {receipt.networkName}
                    </span>
                  </div>

                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t.receiptPlanLabel}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                      {receipt.planName} ({receipt.validity})
                    </span>
                  </div>

                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t.receiptPhoneLabel}
                    </span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {receipt.phone}
                    </span>
                  </div>

                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t.receiptAmountLabel}
                    </span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatNaira(receipt.amountNgn)}
                    </span>
                  </div>

                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t.receiptStatusLabel}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 font-bold uppercase text-[10px]">
                      {receipt.providerStatus || receipt.status}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setReceipt(null);
                    setErrorMsg('');
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
                >
                  {receipt.kind === 'airtime'
                    ? t.buyAnotherAirtimeBtn
                    : t.buyAnotherDataBtn}
                </button>
              </div>
            ) : (
              /* Purchase Form */
              <div className="space-y-4">
                {/* Service Type Switcher: Data vs Airtime (Kati) */}
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80">
                  <button
                    type="button"
                    onClick={() => {
                      setServiceType('data');
                      setErrorMsg('');
                    }}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                      serviceType === 'data'
                        ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Wifi className="w-3.5 h-3.5" />
                    <span>{t.serviceTypeData}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setServiceType('airtime');
                      setErrorMsg('');
                    }}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                      serviceType === 'airtime'
                        ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{t.serviceTypeAirtime}</span>
                  </button>
                </div>

                {/* Gateway Switcher */}
                {(([bilalsadasubConfigured, vtpassConfigured, smeplugConfigured].filter(Boolean).length >= 2) || isAdmin) && (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-1 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/70">
                      {(bilalsadasubConfigured || isAdmin) && (
                        <button
                          type="button"
                          disabled={loadingCatalog}
                          onClick={() => {
                            if (!bilalsadasubConfigured) {
                              setErrorMsg(
                                'USY FX Fast route is not active on this server yet.',
                              );
                              return;
                            }
                            if (selectedProvider === 'bilalsadasub') return;
                            setSelectedProvider('bilalsadasub');
                            setSelectedPlanType('ALL');
                            void loadCatalog(false, 'bilalsadasub');
                          }}
                          className={`min-h-[34px] px-2 rounded-lg text-[11px] font-bold transition-all ${
                            selectedProvider === 'bilalsadasub' && bilalsadasubConfigured
                              ? 'bg-emerald-600 text-white shadow-sm'
                              : 'text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40'
                          }`}
                        >
                          USY FX Fast
                        </button>
                      )}
                      {(vtpassConfigured || isAdmin) && (
                        <button
                          type="button"
                          disabled={loadingCatalog}
                          onClick={() => {
                            if (!vtpassConfigured) {
                              setErrorMsg(
                                'USY FX Direct route is not active on this server yet.',
                              );
                              return;
                            }
                            if (selectedProvider === 'vtpass') return;
                            setSelectedProvider('vtpass');
                            setSelectedPlanType('ALL');
                            void loadCatalog(false, 'vtpass');
                          }}
                          className={`min-h-[34px] px-2 rounded-lg text-[11px] font-bold transition-all ${
                            selectedProvider === 'vtpass' && vtpassConfigured
                              ? 'bg-emerald-600 text-white shadow-sm'
                              : 'text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40'
                          }`}
                        >
                          USY FX Direct
                        </button>
                      )}
                      {(smeplugConfigured || isAdmin) && (
                        <button
                          type="button"
                          disabled={loadingCatalog}
                          onClick={() => {
                            if (!smeplugConfigured) {
                              setErrorMsg(
                                'USY FX Plus route is not active on this server yet.',
                              );
                              return;
                            }
                            if (selectedProvider === 'smeplug') return;
                            setSelectedProvider('smeplug');
                            setSelectedPlanType('ALL');
                            void loadCatalog(false, 'smeplug');
                          }}
                          className={`min-h-[34px] px-2 rounded-lg text-[11px] font-bold transition-all ${
                            selectedProvider === 'smeplug' && smeplugConfigured
                              ? 'bg-emerald-600 text-white shadow-sm'
                              : 'text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40'
                          }`}
                        >
                          USY FX Plus
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {!catalogConfigured && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                    {t.smePlugNotConfiguredNotice}
                  </div>
                )}
                {catalogConfigured && catalogWarning && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                    {catalogWarning}
                  </div>
                )}

                {/* Network Selection */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {t.selectNetworkLabel}
                    </label>
                    <button
                      type="button"
                      disabled={loadingCatalog}
                      onClick={() => void loadCatalog(true, selectedProvider)}
                      className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${loadingCatalog ? 'animate-spin' : ''}`}
                      />
                      <span>{t.refreshPlansBtn}</span>
                    </button>
                  </div>

                  {networks.length === 0 ? (
                    <div className="py-5 px-3 text-center text-xs text-slate-500 dark:text-slate-400 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                      {loadingCatalog
                        ? t.plansLoadingLabel
                        : catalogWarning || t.noPlansForNetwork}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {networks.map((net) => {
                        const active = net.id === selectedNetworkId;
                        const accent = getNetworkAccent(net.name);
                        return (
                          <button
                            key={net.id}
                            type="button"
                            onClick={() => {
                              setSelectedNetworkId(net.id);
                              setErrorMsg('');
                            }}
                            className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 transition-all ${
                              active
                                ? accent.activeClass
                                : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${accent.dotClass}`}
                            />
                            <span>{net.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Phone Number Input */}
                <div>
                  <label
                    htmlFor="smeplug-phone-input"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.dataPhoneLabel}
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="smeplug-phone-input"
                      type="tel"
                      inputMode="numeric"
                      maxLength={11}
                      value={phone}
                      onChange={(e) => {
                        setPhone(normalizeNigerianPhone(e.target.value));
                        setErrorMsg('');
                      }}
                      placeholder={t.phoneNumberPlaceholder}
                      className="w-full h-11 pl-10 pr-10 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                    />
                    {phoneValid && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    )}
                  </div>
                </div>

                {/* Data Plan Selection OR Airtime Amount Input */}
                {serviceType === 'airtime' ? (
                  <div className="space-y-2.5">
                    <label
                      htmlFor="smeplug-airtime-amount"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                    >
                      {t.airtimeAmountLabel}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {AIRTIME_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setAirtimeAmountText(String(preset));
                            setErrorMsg('');
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                            airtimeAmountNgn === preset
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                          }`}
                        >
                          {formatNaira(preset)}
                        </button>
                      ))}
                    </div>
                    <input
                      id="smeplug-airtime-amount"
                      type="number"
                      min={50}
                      max={50000}
                      step={50}
                      value={airtimeAmountText}
                      onChange={(e) => {
                        setAirtimeAmountText(e.target.value);
                        setErrorMsg('');
                      }}
                      placeholder="100"
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t.airtimeAmountHint}
                    </p>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300 shrink-0">
                        {t.selectPlanLabel}
                      </label>
                      <div className="flex items-center gap-1 overflow-x-auto">
                        <button
                          type="button"
                          onClick={() => setSelectedPlanType('ALL')}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${
                            selectedPlanType === 'ALL'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          All
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedPlanType('1GB+')}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${
                            selectedPlanType === '1GB+'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          1GB+
                        </button>
                        {availablePlanTypes.map((planType) => (
                          <button
                            key={planType}
                            type="button"
                            onClick={() => setSelectedPlanType(planType)}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${
                              selectedPlanType === planType
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {planType}
                          </button>
                        ))}
                      </div>
                    </div>

                    {loadingCatalog && plans.length === 0 ? (
                      <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                        <span>{t.plansLoadingLabel}</span>
                      </div>
                    ) : filteredPlans.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                        {t.noPlansForNetwork}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-0.5">
                        {filteredPlans.map((plan) => {
                          const selected = plan.planId === selectedPlan?.planId;
                          return (
                            <button
                              key={`${plan.networkId}_${plan.planId}`}
                              type="button"
                              onClick={() => {
                                setSelectedPlanId(plan.planId);
                                setErrorMsg('');
                              }}
                              className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                                selected
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 ring-1 ring-emerald-500'
                                  : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                              }`}
                            >
                                <div className="min-w-0">
                                  <p className="font-display font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                                    {plan.dataSize}
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    {plan.planType} • {plan.validity}
                                  </p>
                                  {isAdmin &&
                                    typeof plan.wholesalePriceNgn === 'number' &&
                                    typeof plan.profitNgn === 'number' && (
                                      <p className="mt-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                        Cost {formatNaira(plan.wholesalePriceNgn)} + {formatNaira(plan.profitNgn)} profit
                                      </p>
                                    )}
                                </div>
                                <span className="font-display font-bold text-sm text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                                  {formatNaira(plan.priceNgn)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {isAdmin &&
                        selectedPlan &&
                        typeof selectedPlan.wholesalePriceNgn === 'number' &&
                        typeof selectedPlan.profitNgn === 'number' && (
                          <div className="mt-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-900 dark:text-emerald-200">
                            <span>
                              Wholesale:{' '}
                              <strong className="tabular-nums">
                                {formatNaira(selectedPlan.wholesalePriceNgn)}
                              </strong>
                            </span>
                            <span>
                              Profit:{' '}
                              <strong className="tabular-nums text-emerald-700 dark:text-emerald-400">
                                +{formatNaira(selectedPlan.profitNgn)}
                              </strong>
                            </span>
                            <span>
                              Sell:{' '}
                              <strong className="tabular-nums">
                                {formatNaira(selectedPlan.priceNgn)}
                              </strong>
                            </span>
                          </div>
                        )}
                    </div>
                  )}

                {/* Admin Merchant Balance Toggle */}
                {isAdmin && (
                  <label className="flex items-center gap-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useAdminDirect}
                      onChange={(e) => setUseAdminDirect(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-medium">
                      {selectedProvider === 'bilalsadasub'
                        ? 'Use USY FX Fast wallet directly (Admin — skips user wallet)'
                        : selectedProvider === 'vtpass'
                          ? 'Use USY FX Direct balance directly (Admin — skips user wallet)'
                          : t.adminDirectSmePlugToggle}
                    </span>
                  </label>
                )}

                {/* Action Buttons */}
                {activePurchaseAmountNgn > 0 && !useAdminDirect && !hasSufficientWallet && (
                  <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2.5">
                    <span className="leading-snug">{t.insufficientWalletHint}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg('');
                        setShowFundPanel(true);
                      }}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700 inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{t.fundWalletBtn}</span>
                    </button>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  {useAdminDirect ? (
                    <button
                      type="button"
                      disabled={
                        submitting ||
                        !catalogConfigured ||
                        !selectedNetworkId ||
                        !phoneValid ||
                        (serviceType === 'airtime' ? !airtimeValid : !selectedPlan)
                      }
                      onClick={() => void handleBuyData('smeplug_direct')}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>
                            {serviceType === 'airtime'
                              ? t.buyingAirtimeLabel
                              : t.buyingDataLabel}
                          </span>
                        </>
                      ) : (
                        <>
                          {serviceType === 'airtime' ? (
                            <Phone className="w-4 h-4" />
                          ) : (
                            <Wifi className="w-4 h-4" />
                          )}
                          <span>
                            {serviceType === 'airtime'
                              ? t.serviceTypeAirtime
                              : t.serviceTypeData}
                            {activePurchaseAmountNgn > 0
                              ? ` • ${formatNaira(activePurchaseAmountNgn)}`
                              : ''}
                          </span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        submitting ||
                        !catalogConfigured ||
                        !selectedNetworkId ||
                        !phoneValid ||
                        !hasSufficientWallet ||
                        (serviceType === 'airtime' ? !airtimeValid : !selectedPlan)
                      }
                      onClick={() => void handleBuyData('wallet')}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>
                            {serviceType === 'airtime'
                              ? t.buyingAirtimeLabel
                              : t.buyingDataLabel}
                          </span>
                        </>
                      ) : (
                        <>
                          {serviceType === 'airtime' ? (
                            <Phone className="w-4 h-4" />
                          ) : (
                            <Wifi className="w-4 h-4" />
                          )}
                          <span>
                            {serviceType === 'airtime'
                              ? t.buyAirtimeSubmitBtn
                              : t.buyDataSubmitBtn}
                            {activePurchaseAmountNgn > 0
                              ? ` • ${formatNaira(activePurchaseAmountNgn)}`
                              : ''}
                          </span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            )
          ) : (
            /* Transaction History Tab */
            <div className="space-y-2.5">
              {transactions.length === 0 ? (
                <div className="py-10 px-4 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                  <History className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                  <p className="font-display font-semibold text-sm text-slate-700 dark:text-slate-300">
                    {t.txHistoryEmptyTitle}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {t.txHistoryEmptyDesc}
                  </p>
                </div>
              ) : (
                transactions.map((tx) => {
                  const isTopup = tx.type === 'topup';
                  const isFailed = tx.status === 'failed';
                  const rawLabel = tx.planName || t.txTypePurchase;
                  const netName = tx.networkName || '';
                  const purchaseTitle =
                    netName && !rawLabel.toLowerCase().startsWith(netName.toLowerCase())
                      ? `${netName} ${rawLabel}`
                      : rawLabel;
                  return (
                    <div
                      key={tx.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                            {isTopup ? t.txTypeTopup : purchaseTitle}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              isFailed
                                ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                                : tx.status === 'processing'
                                  ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                                  : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {isFailed ? 'Reversed' : tx.status}
                          </span>
                        </div>

                        {tx.phone && (
                          <p className="mt-0.5 text-xs font-mono text-slate-600 dark:text-slate-300">
                            {tx.phone}
                            {tx.validity ? ` • ${tx.validity}` : ''}
                          </p>
                        )}
                        {isFailed && tx.note && (
                          <p className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-400">
                            {tx.note}
                          </p>
                        )}
                        <p className="mt-1 text-[11px] font-mono text-slate-400 dark:text-slate-500 truncate">
                          {tx.reference} • {tx.createdAt}
                        </p>
                      </div>

                      <span
                        className={`font-display font-bold text-sm tabular-nums shrink-0 ${
                          isFailed
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : isTopup
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {isTopup ? '+' : isFailed ? '' : '-'}
                        {formatNaira(tx.amountNgn)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
