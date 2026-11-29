import { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  Building2,
  CheckCircle2,
  Clock,
  Landmark,
  Loader2,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { CreatorEarningsSummary, PayoutRequestItem } from '../types/social';
import { Translations } from '../lib/i18n';
import { formatNaira } from '../lib/paystack';
import {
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
  defaultBankName?: string;
  defaultAccountNumber?: string;
  defaultAccountName?: string;
  t: Translations;
  onShowToast?: (msg: string) => void;
}

export function CreatorEarningsCard({
  creatorId,
  creatorName,
  earnings,
  payoutRequests,
  paidChannelsCount,
  defaultBankName,
  defaultAccountNumber,
  defaultAccountName,
  t,
  onShowToast,
}: CreatorEarningsCardProps) {
  const [bankName, setBankName] = useState(
    earnings?.bankName || defaultBankName || '',
  );
  const [accountNumber, setAccountNumber] = useState(
    earnings?.accountNumber || defaultAccountNumber || '',
  );
  const [accountName, setAccountName] = useState(
    earnings?.accountName || defaultAccountName || '',
  );
  const [savingBank, setSavingBank] = useState(false);
  const [requestingPayout, setRequestingPayout] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setBankName((prev) => earnings?.bankName || prev || defaultBankName || '');
    setAccountNumber(
      (prev) => earnings?.accountNumber || prev || defaultAccountNumber || '',
    );
    setAccountName(
      (prev) => earnings?.accountName || prev || defaultAccountName || '',
    );
  }, [
    earnings?.bankName,
    earnings?.accountNumber,
    earnings?.accountName,
    defaultBankName,
    defaultAccountNumber,
    defaultAccountName,
  ]);

  const availableBalance = Math.max(0, earnings?.pendingPayoutNgn ?? 0);
  const totalEarned = Math.max(0, earnings?.totalEarnedNgn ?? 0);
  const grossSales = Math.max(0, earnings?.totalGrossNgn ?? 0);
  const platformFee = Math.max(0, earnings?.platformFeeNgn ?? 0);
  const totalRequested = Math.max(0, earnings?.totalRequestedNgn ?? 0);
  const paidMembersCount = Math.max(0, earnings?.paidMembersCount ?? 0);

  const validateBank = (): boolean => {
    const b = bankName.trim();
    const num = accountNumber.trim();
    const acc = accountName.trim();
    if (b.length < 2 || num.length < 6 || acc.length < 2) {
      setError(t.errBankDetailsRequired);
      return false;
    }
    return true;
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingBank) return;
    setError(null);
    if (!validateBank()) return;
    setSavingBank(true);
    try {
      await saveCreatorBankDetails({
        creatorId,
        bankName: bankName.trim(),
        accountNumber: accountNumber.trim(),
        accountName: accountName.trim(),
      });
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
      await requestCreatorPayout({
        creatorId,
        creatorName,
        amountNgn: availableBalance,
        bankName: bankName.trim(),
        accountNumber: accountNumber.trim(),
        accountName: accountName.trim(),
      });
      onShowToast?.(t.payoutRequestedToast);
    } catch (err) {
      setError(extractReadableError(err, 'Unable to submit payout request.'));
    } finally {
      setRequestingPayout(false);
    }
  };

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

      {error && (
        <div className="rounded-xl p-3 text-xs font-medium bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
          {error}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-4 space-y-1 shadow-xs">
          <p className="text-xs font-medium text-emerald-100">
            {t.creatorBalanceLabel}
          </p>
          <p className="font-display text-2xl font-bold tabular-nums">
            {formatNaira(availableBalance)}
          </p>
          <p className="text-[11px] text-emerald-100/90 tabular-nums">
            {t.grossRevenueLabel}: {formatNaira(grossSales)} ·{' '}
            {t.platformFeeNoteLabel}: {formatNaira(platformFee)}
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
            90%: {formatNaira(totalEarned)} · {t.requestedPayoutTotalLabel}:{' '}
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
              {t.bankNameLabel}
            </label>
            <input
              id={`payout-bank-${creatorId}`}
              type="text"
              maxLength={80}
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="OPay / Access Bank / GTBank"
              className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div>
            <label
              htmlFor={`payout-accnum-${creatorId}`}
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              {t.accountNumberLabel}
            </label>
            <input
              id={`payout-accnum-${creatorId}`}
              type="text"
              inputMode="numeric"
              maxLength={20}
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              placeholder="0123456789"
              className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor={`payout-accname-${creatorId}`}
            className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
          >
            {t.accountNameLabel}
          </label>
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
    </div>
  );
}
