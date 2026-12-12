import { useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  DataWalletSummary,
  VerifiedBadgeItem,
  VerifiedBadgePlanId,
} from '../../types/social';
import { Translations } from '../../lib/i18n';
import {
  formatNaira,
  openPaystackCheckout,
  verifyPaystackPaymentOnServer,
} from '../../lib/paystack';
import { activateVerifiedBadgeSubscription } from '../../lib/firestoreServices';
import { VerifiedBadge } from '../VerifiedBadge';

interface VerifiedBadgePanelProps {
  userId: string;
  userName: string;
  userEmail: string;
  wallet: DataWalletSummary | null;
  activeBadge: VerifiedBadgeItem | null;
  t: Translations;
  onOpenFundWallet: () => void;
  onToast: (msg: string) => void;
}

export function VerifiedBadgePanel({
  userId,
  userName,
  userEmail,
  wallet,
  activeBadge,
  t,
  onOpenFundWallet,
  onToast,
}: VerifiedBadgePanelProps) {
  const [selectedPlan, setSelectedPlan] = useState<VerifiedBadgePlanId>('monthly');
  const [paystackEmailInput, setPaystackEmailInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const walletBalance = wallet?.balanceNgn ?? 0;
  const priceNgn = selectedPlan === 'annual' ? 10000 : 1000;
  const isVerified = Boolean(activeBadge && activeBadge.expiresAtMs > Date.now());

  const handleActivate = async (method: 'wallet' | 'paystack') => {
    setErrorMsg('');
    if (method === 'wallet' && walletBalance < priceNgn) {
      setErrorMsg(t.insufficientWalletHint);
      return;
    }
    const effectiveEmail = userEmail.trim() || paystackEmailInput.trim();
    if (method === 'paystack' && (!effectiveEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(effectiveEmail))) {
      setErrorMsg('Enter a valid email address for your Paystack receipt.');
      return;
    }

    setSubmitting(true);
    try {
      let paystackRef: string | undefined;
      if (method === 'paystack') {
        const ref = await openPaystackCheckout({
          email: effectiveEmail,
          amountNgn: priceNgn,
          channelId: `svc_verified_${selectedPlan}`,
          channelName: `USY FX Blue Badge (${selectedPlan})`,
          billingCycle: selectedPlan === 'annual' ? 'once' : 'monthly',
          userId,
        });
        const verified = await verifyPaystackPaymentOnServer({
          reference: ref,
          channelId: `svc_verified_${selectedPlan}`,
          expectedAmountNgn: priceNgn,
          billingCycle: selectedPlan === 'annual' ? 'once' : 'monthly',
          categoryHint: 'Services',
          details: `USY FX Blue Badge (${selectedPlan})`,
          profitNgn: priceNgn,
        });
        paystackRef = verified.reference;
      }

      await activateVerifiedBadgeSubscription({
        userId,
        planId: selectedPlan,
        paymentMethod: method,
        paystackReference: paystackRef,
      });

      onToast(t.verifiedActiveLabel);
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYSTACK_CANCELLED') {
        return;
      }
      setErrorMsg(
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Unable to activate verified badge right now.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
          <span>{t.verifiedBadgeTitle}</span>
          <VerifiedBadge verified size="md" label={t.verifiedMemberTag} />
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t.verifiedBadgeSub}
        </p>
      </div>

      <div className="rounded-2xl border border-sky-200 dark:border-sky-800/60 bg-gradient-to-br from-sky-50 to-blue-50 dark:from-sky-950/30 dark:to-blue-950/20 p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <BadgeCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>{userName}</span>
              <VerifiedBadge verified={isVerified} label={t.verifiedMemberTag} size="md" />
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              {isVerified && activeBadge
                ? `${t.verifiedActiveLabel} · Valid until ${activeBadge.expiresAt}`
                : 'Preview how your verified name appears across USY FX'}
            </div>
          </div>
        </div>
        {isVerified && (
          <span className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-bold shrink-0">
            ACTIVE
          </span>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {(
          [
            {
              id: 'monthly' as VerifiedBadgePlanId,
              label: t.verifiedMonthlyPlan,
              price: 1000,
              note: 'Ideal for monthly creators & sellers',
            },
            {
              id: 'annual' as VerifiedBadgePlanId,
              label: t.verifiedAnnualPlan,
              price: 10000,
              note: 'Best value · 2 months free',
            },
          ] as const
        ).map((plan) => {
          const active = selectedPlan === plan.id;
          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => setSelectedPlan(plan.id)}
              className={`min-h-[76px] p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                active
                  ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 ring-1 ring-sky-500/40'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {plan.label}
                </span>
                {active && <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {plan.note}
              </div>
            </button>
          );
        })}
      </div>

      {!userEmail.trim() && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            {t.paystackEmailLabel}
          </label>
          <input
            type="email"
            value={paystackEmailInput}
            onChange={(e) => setPaystackEmailInput(e.target.value)}
            placeholder={t.paystackEmailPlaceholder}
            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
          />
        </div>
      )}

      {walletBalance < priceNgn && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          <span>
            Wallet: {formatNaira(walletBalance)} (needs {formatNaira(priceNgn)})
          </span>
          <button
            type="button"
            onClick={onOpenFundWallet}
            className="font-bold underline cursor-pointer shrink-0"
          >
            + {t.fundWalletBtn}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={submitting || walletBalance < priceNgn}
          onClick={() => void handleActivate('wallet')}
          className="min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold text-sm px-4 py-2.5 flex items-center justify-center gap-2 transition cursor-pointer tabular-nums"
        >
          {submitting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Wallet className="w-4 h-4" />
          )}
          <span>
            {t.payFromWalletBtn} · {formatNaira(priceNgn)}
          </span>
        </button>

        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleActivate('paystack')}
          className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-800 dark:text-slate-100 font-semibold text-sm px-4 py-2.5 flex items-center justify-center gap-2 transition cursor-pointer tabular-nums"
        >
          <ShieldCheck className="w-4 h-4 text-sky-600" />
          <span>
            {t.payViaPaystackBtn} · {formatNaira(priceNgn)}
          </span>
        </button>
      </div>
    </div>
  );
}
