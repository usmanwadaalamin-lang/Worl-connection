import { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  Building2,
  CheckCircle2,
  Clock,
  Landmark,
  Loader2,
  Send,
  ShieldCheck,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  CreatorEarningsSummary,
  PaystackBankOption,
  PayoutRequestItem,
} from '../types/social';
import { Translations } from '../lib/i18n';
import {
  createPaystackSubaccount,
  fetchNigerianBanks,
  fetchPaystackStatus,
  formatNaira,
  initiatePaystackPayout,
  matchBankCodeByName,
  NIGERIAN_BANKS_FALLBACK,
  PaystackConfigStatus,
  resolveNigerianBankAccount,
} from '../lib/paystack';
import {
  adminUpdatePayoutRequest,
  requestCreatorPayout,
  saveCreatorBankDetails,
} from '../lib/firestoreSocial';
import { extractReadableError } from '../lib/thinkApi';

interface CreatorEarningsCardProps {
  creatorId: string;
  creatorName: string;
  earnings: CreatorEarningsSummary | null;
  payoutRequests: PayoutRequestItem[];
  paidChannelsCount: number;
  defaultBankCode?: string;
  defaultBankName?: string;
  defaultAccountNumber?: string;
  defaultAccountName?: string;
  isAdmin?: boolean;
  adminPayoutRequests?: PayoutRequestItem[];
  t: Translations;
  onShowToast?: (msg: string) => void;
}

export function CreatorEarningsCard({
  creatorId,
  creatorName,
  earnings,
  payoutRequests,
  paidChannelsCount,
  defaultBankCode,
  defaultBankName,
  defaultAccountNumber,
  defaultAccountName,
  isAdmin,
  adminPayoutRequests = [],
  t,
  onShowToast,
}: CreatorEarningsCardProps) {
  const [banks, setBanks] = useState<PaystackBankOption[]>(NIGERIAN_BANKS_FALLBACK);
  const [bankCode, setBankCode] = useState(
    earnings?.bankCode || defaultBankCode || '',
  );
  const [bankName, setBankName] = useState(
    earnings?.bankName || defaultBankName || '',
  );
  const [accountNumber, setAccountNumber] = useState(
    earnings?.accountNumber || defaultAccountNumber || '',
  );
  const [accountName, setAccountName] = useState(
    earnings?.accountName || defaultAccountName || '',
  );
  const [resolvingAccount, setResolvingAccount] = useState(false);
  const [accountVerified, setAccountVerified] = useState(false);
  const [savingBank, setSavingBank] = useState(false);
  const [requestingPayout, setRequestingPayout] = useState(false);
  const [adminBusyId, setAdminBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paystackStatus, setPaystackStatus] =
    useState<PaystackConfigStatus | null>(null);

  useEffect(() => {
    let active = true;
    void fetchPaystackStatus().then((status) => {
      if (active) setPaystackStatus(status);
    });
    void fetchNigerianBanks().then((list) => {
      if (!active || list.length === 0) return;
      setBanks(list);
      setBankCode((prevCode) => {
        if (prevCode && list.some((b) => b.code === prevCode)) return prevCode;
        return matchBankCodeByName(
          list,
          earnings?.bankName || defaultBankName,
          earnings?.bankCode || defaultBankCode,
        );
      });
    });
    return () => {
      active = false;
    };
    // Fetch bank directory and Paystack readiness once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creatorId]);

  useEffect(() => {
    const resolvedName = earnings?.bankName || defaultBankName || '';
    const resolvedCode = matchBankCodeByName(
      banks,
      resolvedName,
      earnings?.bankCode || defaultBankCode,
    );
    const matchedBank = banks.find((b) => b.code === resolvedCode);
    setBankCode((prev) => prev || resolvedCode);
    setBankName((prev) => prev || matchedBank?.name || resolvedName);
    setAccountNumber(
      (prev) => prev || earnings?.accountNumber || defaultAccountNumber || '',
    );
    setAccountName(
      (prev) => prev || earnings?.accountName || defaultAccountName || '',
    );
    // Sync empty defaults when persisted earnings arrive without wiping user edits
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    earnings?.bankCode,
    earnings?.bankName,
    earnings?.accountNumber,
    earnings?.accountName,
    defaultBankCode,
    defaultBankName,
    defaultAccountNumber,
    defaultAccountName,
  ]);

  const availableBalance = Math.max(0, earnings?.pendingPayoutNgn ?? 0);
  const autoSettledTotal = Math.max(0, earnings?.autoSettledNgn ?? 0);
  const totalEarned = Math.max(0, earnings?.totalEarnedNgn ?? 0);
  const grossSales = Math.max(0, earnings?.totalGrossNgn ?? 0);
  const platformFee = Math.max(0, earnings?.platformFeeNgn ?? 0);
  const totalRequested = Math.max(0, earnings?.totalRequestedNgn ?? 0);
  const paidMembersCount = Math.max(0, earnings?.paidMembersCount ?? 0);
  const hasActiveSubaccount = Boolean(
    earnings?.paystackSubaccountCode &&
      /^ACCT_[a-zA-Z0-9]+$/.test(earnings.paystackSubaccountCode),
  );

  const validateBank = (): boolean => {
    const b = bankName.trim();
    const num = accountNumber.replace(/\D/g, '');
    const acc = accountName.trim();
    if (b.length < 2 || num.length < 10 || acc.length < 2) {
      setError(t.errBankDetailsRequired);
      return false;
    }
    return true;
  };

  const handleVerifyBankAccount = async () => {
    if (resolvingAccount) return;
    setError(null);
    const digits = accountNumber.replace(/\D/g, '');
    if (!bankCode || digits.length < 10) {
      setError(t.errBankDetailsRequired);
      return;
    }
    setResolvingAccount(true);
    try {
      const resolved = await resolveNigerianBankAccount({
        bankCode,
        accountNumber: digits,
      });
      setAccountNumber(resolved.accountNumber);
      setAccountName(resolved.accountName);
      setAccountVerified(true);
    } catch (err) {
      setAccountVerified(false);
      setError(extractReadableError(err, 'Unable to verify bank account.'));
    } finally {
      setResolvingAccount(false);
    }
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingBank) return;
    setError(null);
    if (!validateBank()) return;
    setSavingBank(true);
    try {
      const cleanDigits = accountNumber.replace(/\D/g, '');
      const effectiveCode =
        bankCode || matchBankCodeByName(banks, bankName, earnings?.bankCode);
      let subaccountCode = earnings?.paystackSubaccountCode || undefined;
      let missingSecretNote: string | null = null;

      if (effectiveCode && cleanDigits.length >= 10) {
        try {
          const subRes = await createPaystackSubaccount({
            businessName: creatorName || accountName.trim(),
            bankCode: effectiveCode,
            accountNumber: cleanDigits,
            existingSubaccountCode: subaccountCode,
          });
          subaccountCode = subRes.subaccountCode;
        } catch (subErr) {
          const msg = subErr instanceof Error ? subErr.message : '';
          if (msg && /PAYSTACK_SECRET_KEY|not configured/i.test(msg)) {
            missingSecretNote = t.paystackKeysMissingSaveNote;
          } else if (msg) {
            setError(msg);
            setSavingBank(false);
            return;
          }
        }
      }

      await saveCreatorBankDetails({
        creatorId,
        bankCode: effectiveCode,
        bankName: bankName.trim(),
        accountNumber: cleanDigits,
        accountName: accountName.trim(),
        paystackSubaccountCode: subaccountCode,
      });
      if (missingSecretNote) {
        setError(missingSecretNote);
      }
      onShowToast?.(t.bankDetailsSavedToast);
    } catch (err) {
      setError(extractReadableError(err, 'Unable to save bank details.'));
    } finally {
      setSavingBank(false);
    }
  };

  const handleRequestPayout = async () => {
    if (requestingPayout) return;
    setError(null);
    if (availableBalance < 100) {
      setError(t.errNoPayoutBalance);
      return;
    }
    if (!validateBank()) return;

    setRequestingPayout(true);
    try {
      const cleanDigits = accountNumber.replace(/\D/g, '');
      const effectiveCode =
        bankCode || matchBankCodeByName(banks, bankName, earnings?.bankCode);
      const payoutRef = `WC_PAYOUT_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 8)}`;

      const transferRes = await initiatePaystackPayout({
        amountNgn: availableBalance,
        bankCode: effectiveCode,
        bankName: bankName.trim(),
        accountNumber: cleanDigits,
        accountName: accountName.trim(),
        creatorName,
        reference: payoutRef,
      });

      await requestCreatorPayout({
        requestId: payoutRef,
        creatorId,
        creatorName,
        amountNgn: availableBalance,
        bankCode: effectiveCode,
        bankName: bankName.trim(),
        accountNumber: cleanDigits,
        accountName: accountName.trim(),
        paystackSubaccountCode: earnings?.paystackSubaccountCode,
        status: transferRes.transferred ? 'processing' : 'pending',
        transferCode: transferRes.transferCode,
        transferReference: transferRes.reference || payoutRef,
        failureReason: transferRes.transferred ? undefined : transferRes.error,
      });

      onShowToast?.(
        transferRes.transferred
          ? t.payoutProcessingToast
          : t.payoutInstantFailedFallbackToast,
      );
    } catch (err) {
      setError(extractReadableError(err, 'Unable to submit payout request.'));
    } finally {
      setRequestingPayout(false);
    }
  };

  const handleAdminPayViaPaystack = async (req: PayoutRequestItem) => {
    if (adminBusyId) return;
    setError(null);
    setAdminBusyId(req.id);
    try {
      const effectiveCode =
        req.bankCode || matchBankCodeByName(banks, req.bankName);
      const transferRes = await initiatePaystackPayout({
        amountNgn: req.amountNgn,
        bankCode: effectiveCode,
        bankName: req.bankName,
        accountNumber: req.accountNumber,
        accountName: req.accountName,
        creatorName: req.creatorName,
        reference: req.id,
      });
      await adminUpdatePayoutRequest({
        requestId: req.id,
        status: transferRes.transferred ? transferRes.status : 'pending',
        transferCode: transferRes.transferCode,
        transferReference: transferRes.reference,
        failureReason: transferRes.transferred ? undefined : transferRes.error,
      });
      if (!transferRes.transferred && transferRes.error) {
        setError(transferRes.error);
      } else {
        onShowToast?.(t.payoutProcessingToast);
      }
    } catch (err) {
      setError(extractReadableError(err, 'Unable to initiate Paystack payout.'));
    } finally {
      setAdminBusyId(null);
    }
  };

  const handleAdminSetStatus = async (
    requestId: string,
    status: 'paid' | 'rejected',
  ) => {
    if (adminBusyId) return;
    setError(null);
    setAdminBusyId(requestId);
    try {
      await adminUpdatePayoutRequest({ requestId, status });
    } catch (err) {
      setError(extractReadableError(err, 'Unable to update payout request.'));
    } finally {
      setAdminBusyId(null);
    }
  };

  const openAdminRequests = adminPayoutRequests.filter(
    (r) => r.status === 'pending' || r.status === 'processing',
  );

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {t.creatorEarningsTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.creatorEarningsSub}
            </p>
          </div>
        </div>
        {paidChannelsCount > 0 && (
          <span className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-[11px] font-bold text-amber-800 dark:text-amber-300 tabular-nums shrink-0">
            {paidChannelsCount} {t.vipBadge}
          </span>
        )}
      </div>

      {/* Subaccount Auto-Split Status Banner */}
      <div
        className={`rounded-xl px-3.5 py-2.5 border text-xs font-semibold flex items-center gap-2 ${
          hasActiveSubaccount
            ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300'
            : 'bg-amber-50/80 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300'
        }`}
      >
        <ShieldCheck className="w-4 h-4 shrink-0" />
        <span className="min-w-0">
          {hasActiveSubaccount
            ? `${t.autoSplitActiveBadge} (${earnings?.paystackSubaccountCode})`
            : t.autoSplitPendingBadge}
        </span>
      </div>

      {paystackStatus &&
        (!paystackStatus.secretKeyConfigured ||
          !paystackStatus.publicKeyConfigured) && (
          <div className="rounded-xl p-3 text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            {paystackStatus.secretKeyError || t.paystackKeysMissingBanner}
          </div>
        )}

      {error && (
        <div className="rounded-xl p-3 text-xs font-medium bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
          {error}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-4 space-y-1 shadow-xs">
          <p className="text-xs font-medium text-emerald-100">
            {t.autoSettledBalanceLabel}
          </p>
          <p className="font-display text-2xl font-bold tabular-nums">
            {formatNaira(autoSettledTotal)}
          </p>
          <p className="text-[11px] text-emerald-100/90 tabular-nums">
            {t.creatorBalanceLabel}: {formatNaira(availableBalance)} ·{' '}
            {t.grossRevenueLabel}: {formatNaira(grossSales)}
          </p>
        </div>

        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t.totalPaidMembersLabel}
            </span>
            <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {paidMembersCount}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            90%: {formatNaira(totalEarned)} · {t.platformFeeNoteLabel}:{' '}
            {formatNaira(platformFee)} · {t.requestedPayoutTotalLabel}:{' '}
            {formatNaira(totalRequested)}
          </p>
        </div>
      </div>

      {/* Bank Payout Details + Request Payout */}
      <form
        onSubmit={handleSaveBank}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3"
      >
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          <Landmark className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{t.creatorBankSectionTitle}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor={`payout-bank-${creatorId}`}
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              {t.selectBankLabel}
            </label>
            <select
              id={`payout-bank-${creatorId}`}
              value={bankCode}
              onChange={(e) => {
                const nextCode = e.target.value;
                setBankCode(nextCode);
                const found = banks.find((b) => b.code === nextCode);
                setBankName(found ? found.name : '');
                setAccountVerified(false);
              }}
              className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="">-- {t.selectBankLabel} --</option>
              {banks.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`payout-accnum-${creatorId}`}
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              {t.accountNumberLabel}
            </label>
            <div className="flex gap-2">
              <input
                id={`payout-accnum-${creatorId}`}
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={accountNumber}
                onChange={(e) => {
                  setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
                  setAccountVerified(false);
                }}
                placeholder="0123456789"
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="button"
                disabled={
                  resolvingAccount ||
                  !bankCode ||
                  accountNumber.replace(/\D/g, '').length < 10
                }
                onClick={() => void handleVerifyBankAccount()}
                className="min-h-[42px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0"
              >
                {resolvingAccount ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{t.verifyingAccountBtn}</span>
                  </>
                ) : (
                  <span>{t.verifyAccountBtn}</span>
                )}
              </button>
            </div>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label
              htmlFor={`payout-accname-${creatorId}`}
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
            >
              {t.accountNameLabel}
            </label>
            {accountVerified && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3 h-3" />
                <span>{t.accountVerifiedLabel}</span>
              </span>
            )}
          </div>
          <input
            id={`payout-accname-${creatorId}`}
            type="text"
            maxLength={100}
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            placeholder="Full Bank Account Name"
            className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={requestingPayout || availableBalance < 100}
            onClick={() => void handleRequestPayout()}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            {requestingPayout ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>{t.requestingPayoutBtn}</span>
              </>
            ) : (
              <>
                <ArrowDownToLine className="w-4 h-4 shrink-0" />
                <span>
                  {t.requestPayoutBtn}
                  {availableBalance >= 100
                    ? ` (${formatNaira(availableBalance)})`
                    : ''}
                </span>
              </>
            )}
          </button>

          <button
            type="submit"
            disabled={savingBank}
            className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {savingBank ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Building2 className="w-4 h-4 shrink-0 text-slate-500" />
            )}
            <span>{t.saveBankDetailsBtn}</span>
          </button>
        </div>
      </form>

      {/* Payout Request History */}
      {payoutRequests.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t.recentPayoutsTitle}
          </p>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900 overflow-hidden">
            {payoutRequests.slice(0, 6).map((req) => (
              <div
                key={req.id}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatNaira(req.amountNgn)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {req.bankName} · {req.accountNumber} · {req.createdAt}
                  </p>
                </div>
                <span
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shrink-0 ${
                    req.status === 'paid'
                      ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                      : req.status === 'rejected'
                        ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300'
                        : req.status === 'processing'
                          ? 'bg-blue-100 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300'
                          : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {req.status === 'paid' ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : req.status === 'rejected' ? (
                    <XCircle className="w-3 h-3" />
                  ) : (
                    <Clock className="w-3 h-3" />
                  )}
                  <span>
                    {req.status === 'paid'
                      ? t.payoutStatusPaid
                      : req.status === 'processing'
                        ? t.payoutStatusProcessing
                        : req.status === 'rejected'
                          ? t.payoutStatusRejected
                          : t.payoutStatusPending}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Admin Creator Payout Management */}
      {isAdmin && (
        <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              {t.adminPayoutsTitle} ({openAdminRequests.length})
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.adminPayoutsSub}
            </p>
          </div>
          {openAdminRequests.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.adminNoPendingPayouts}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900 overflow-hidden">
              {openAdminRequests.map((req) => {
                const busy = adminBusyId === req.id;
                return (
                  <div key={req.id} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {req.creatorName} · {formatNaira(req.amountNgn)}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {req.bankName} · {req.accountNumber} · {req.accountName}
                        </p>
                        {req.failureReason && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                            {req.failureReason}
                          </p>
                        )}
                      </div>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 shrink-0">
                        {req.status === 'processing'
                          ? t.payoutStatusProcessing
                          : t.payoutStatusPending}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAdminPayViaPaystack(req)}
                        className="min-h-[36px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center gap-1.5"
                      >
                        {busy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>{t.adminPayNowBtn}</span>
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAdminSetStatus(req.id, 'paid')}
                        className="min-h-[36px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50"
                      >
                        {t.adminMarkPaidBtn}
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAdminSetStatus(req.id, 'rejected')}
                        className="min-h-[36px] px-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/60 disabled:opacity-50"
                      >
                        {t.adminRejectPayoutBtn}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
