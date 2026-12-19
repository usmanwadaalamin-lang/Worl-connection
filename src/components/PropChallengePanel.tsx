import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  Mail,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Target,
  TrendingDown,
  Trophy,
  CalendarDays,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { Language } from '../lib/i18n';
import { openPaystackCheckout } from '../lib/paystack';
import { copyTextToClipboard } from '../lib/inviteLinks';
import {
  fetchPropChallengeMeta,
  PROP_CHALLENGE_RULES,
  PROP_CHALLENGE_TIERS,
  PROP_TERMINAL_URL,
  PropChallengeReceipt,
  PropChallengeTier,
  PropProvisionResponse,
  provisionPropChallengeViaServer,
  savePropChallengeReceiptToFirestore,
  subscribeMyPropChallengeReceipts,
} from '../lib/propFirm';
import { UserProfile } from '../types/social';
import { AdminPropIssueCard } from './admin/AdminPropIssueCard';

interface PropChallengePanelProps {
  currentUser: UserProfile;
  isAdmin?: boolean;
  language: Language;
  onShowToast: (msg: string) => void;
}

export const PropChallengePanel: React.FC<PropChallengePanelProps> = ({
  currentUser,
  isAdmin = false,
  language,
  onShowToast,
}) => {
  const isHa = language === 'ha';
  const [tiers, setTiers] = useState<PropChallengeTier[]>([...PROP_CHALLENGE_TIERS]);
  const [terminalUrl, setTerminalUrl] = useState<string>(PROP_TERMINAL_URL);
  const [serverConfigured, setServerConfigured] = useState<boolean>(true);
  const [selectedSize, setSelectedSize] = useState<number>(10000);
  const [traderName, setTraderName] = useState<string>(currentUser.name || '');
  const [traderEmail, setTraderEmail] = useState<string>(auth.currentUser?.email || '');
  const [checkoutStage, setCheckoutStage] = useState<
    'idle' | 'paying' | 'provisioning'
  >('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [pendingRetryRef, setPendingRetryRef] = useState<string | null>(null);
  const [provisionResult, setProvisionResult] = useState<PropProvisionResponse | null>(
    null,
  );
  const [copiedField, setCopiedField] = useState<'login' | 'password' | 'all' | null>(
    null,
  );
  const [receipts, setReceipts] = useState<PropChallengeReceipt[]>([]);

  useEffect(() => {
    let active = true;
    fetchPropChallengeMeta().then((meta) => {
      if (!active) return;
      setTiers(meta.tiers);
      setTerminalUrl(meta.terminalUrl);
      setServerConfigured(meta.configured);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!currentUser.id) return;
    return subscribeMyPropChallengeReceipts({
      userId: currentUser.id,
      onUpdate: setReceipts,
    });
  }, [currentUser.id]);

  useEffect(() => {
    if (!traderEmail && auth.currentUser?.email) {
      setTraderEmail(auth.currentUser.email);
    }
  }, [traderEmail]);

  const selectedTier =
    tiers.find((t) => t.accountSize === selectedSize) || tiers[0] || PROP_CHALLENGE_TIERS[1];

  const handleCopy = async (value: string, field: 'login' | 'password' | 'all') => {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedField(field);
      onShowToast(isHa ? 'An kwafa!' : 'Copied to clipboard.');
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2000);
    }
  };

  const runServerProvisioning = async (reference: string, tier: PropChallengeTier) => {
    setCheckoutStage('provisioning');
    setErrorMessage('');
    try {
      const result = await provisionPropChallengeViaServer({
        paymentReference: reference,
        accountSize: tier.accountSize,
        traderName: traderName.trim(),
        traderEmail: traderEmail.trim(),
      });

      setPendingRetryRef(null);
      setProvisionResult(result);

      // Persist password-free receipt in Firestore `transactions`
      await savePropChallengeReceiptToFirestore({
        actorUid: currentUser.id,
        targetUserId: currentUser.id,
        paymentReference: result.paymentReference,
        loginId: result.loginId,
        accountSize: result.accountSize,
        traderName: result.traderName,
        traderEmail: result.traderEmail,
        amountNgn: result.amountNgn,
        entrySource: 'auto',
        paymentMethod: 'paystack',
      });

      onShowToast(
        result.alreadyProvisioned
          ? isHa
            ? 'An riga an samar da wannan asusun.'
            : 'Account already provisioned for this reference.'
          : isHa
            ? 'An ƙirƙiri asusun gasa! Adana password ɗinka.'
            : 'Competition account ready! Save your login details now.',
      );
    } catch (err) {
      setPendingRetryRef(reference);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not provision account right now. Please retry with the same payment reference.',
      );
    } finally {
      setCheckoutStage('idle');
    }
  };

  const handleStartCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const cleanName = traderName.trim();
    const cleanEmail = traderEmail.trim().toLowerCase();
    if (cleanName.length < 2) {
      setErrorMessage(
        isHa ? 'Da fatan a shigar da cikakken suna.' : 'Please enter your full name.',
      );
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setErrorMessage(
        isHa
          ? 'Da fatan a shigar da ingantaccen email.'
          : 'Please enter a valid email address.',
      );
      return;
    }

    setCheckoutStage('paying');
    try {
      const ref = await openPaystackCheckout({
        email: cleanEmail,
        amountNgn: selectedTier.priceNgn,
        channelId: `prop_${selectedTier.accountSize}`,
        channelName: `Usy FX Challenge ${selectedTier.label}`,
        billingCycle: 'once',
        userId: currentUser.id,
      });

      setPendingRetryRef(ref);
      await runServerProvisioning(ref, selectedTier);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'PAYSTACK_CANCELLED') {
        setCheckoutStage('idle');
        return;
      }
      setErrorMessage(
        msg ||
          (isHa
            ? 'Ba a iya buɗe shafin biyan Paystack ba.'
            : 'Unable to open Paystack checkout.'),
      );
      setCheckoutStage('idle');
    }
  };

  const busy = checkoutStage !== 'idle';

  return (
    <div className="space-y-4">
      {/* Credentials Confirmation Screen */}
      {provisionResult && (
        <section
          aria-label="Trading Account Credentials"
          className="bg-white dark:bg-slate-900 border-2 border-emerald-500/80 rounded-3xl p-5 sm:p-6 space-y-5 shadow-sm"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                  {provisionResult.alreadyProvisioned
                    ? isHa
                      ? 'An Riga An Ƙirƙiri Wannan Asusun'
                      : 'Account Already Provisioned'
                    : isHa
                      ? 'Asusun Gasarka Yana Shirye!'
                      : 'Your Competition Account Is Ready!'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  ${provisionResult.accountSize.toLocaleString('en-US')} ·{' '}
                  {PROP_CHALLENGE_RULES.competitionName} · Ref:{' '}
                  <span className="font-mono">{provisionResult.paymentReference}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setProvisionResult(null)}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer self-start"
            >
              {isHa ? 'Sayi Wani' : 'Buy Another'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isHa ? 'Lambar Shiga (Login ID)' : 'Login ID'}
              </span>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {provisionResult.loginId}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(provisionResult.loginId, 'login')}
                  className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedField === 'login' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedField === 'login' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isHa ? 'Kalmar Sirri (One-Time Password)' : 'One-Time Password'}
              </span>
              {provisionResult.alreadyProvisioned || !provisionResult.password ? (
                <p className="text-xs text-amber-700 dark:text-amber-300 leading-relaxed pt-1">
                  {isHa
                    ? 'An riga an nuna password sau ɗaya a baya. Saboda tsaro, ba za a iya sake nuna ta ba.'
                    : 'This payment reference was already provisioned. For your security, the one-time password cannot be shown again.'}
                </p>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100 break-all">
                    {provisionResult.password}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(provisionResult.password || '', 'password')}
                    className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedField === 'password' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedField === 'password' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {!provisionResult.alreadyProvisioned && provisionResult.password && (
            <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 p-3.5 text-xs text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <p>
                {isHa
                  ? 'Da fatan a kwafi ko ka adana password ɗinka yanzu. Ba ma ajiye password a cikin database saboda tsaron asusunka.'
                  : 'Save your password now before leaving this screen. For security, we never store raw passwords in your order history.'}
                {provisionResult.emailed && (
                  <span className="inline-flex items-center gap-1 ml-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                    <Mail className="w-3.5 h-3.5" />
                    {isHa ? 'An tura maka ta email kuma.' : 'A copy was emailed to you.'}
                  </span>
                )}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={provisionResult.terminalUrl || terminalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[46px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span>{isHa ? 'Buɗe Trading Terminal' : 'Open Trading Terminal'}</span>
            </a>

            {provisionResult.password && !provisionResult.alreadyProvisioned && (
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    `Usy FX Challenge ($${provisionResult.accountSize.toLocaleString('en-US')})\nLogin ID: ${provisionResult.loginId}\nPassword: ${provisionResult.password}\nTerminal: ${provisionResult.terminalUrl || terminalUrl}\nRef: ${provisionResult.paymentReference}`,
                    'all',
                  )
                }
                className="min-h-[46px] px-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedField === 'all' ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                <span>{copiedField === 'all' ? 'Copied All' : 'Copy Login Details'}</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Main Challenge Store + Rules + Checkout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Tier Selection & Rules */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-emerald-600" />
                  <span>
                    {isHa ? 'Usy FX Prop Challenge Store' : 'Usy FX Prop Challenge Store'}
                  </span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  {isHa
                    ? 'Zaɓi girman asusun gasa, biya ta Paystack, ka karɓi Login ID (UFX-XXXXXX) kai tsaye.'
                    : 'Choose a competition account tier, pay with Paystack, and receive your UFX Login ID & password instantly.'}
                </p>
              </div>
              <a
                href={terminalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap self-start shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />
                <span>{isHa ? 'Trading Terminal' : 'Open Terminal'}</span>
              </a>
            </div>

            {!serverConfigured && (
              <div className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p>
                  {isHa
                    ? 'Ba a gama saita PROPFIRM_API_SECRET a server ba tukuna. Admin ya duba Environment Variables.'
                    : 'Automated provisioning is awaiting server configuration (PROPFIRM_API_SECRET). Contact Admin before checking out.'}
                </p>
              </div>
            )}

            {/* Tier Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {tiers.map((tier) => {
                const isSelected = tier.accountSize === selectedTier.accountSize;
                return (
                  <button
                    key={tier.accountSize}
                    type="button"
                    onClick={() => {
                      setSelectedSize(tier.accountSize);
                      setErrorMessage('');
                    }}
                    disabled={busy}
                    className={`text-left rounded-2xl border p-4 transition-all cursor-pointer min-h-[104px] flex flex-col justify-between ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {isHa ? 'Asusun Gasa' : 'Competition Account'}
                        </span>
                        <p className="font-display text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight">
                          {tier.label}
                        </p>
                      </div>
                      {tier.badge && (
                        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                          {tier.badge}
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline justify-between gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-700/70 mt-3">
                      <span className="text-base font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        ₦{tier.priceNgn.toLocaleString('en-NG')}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {isHa ? 'Biyan sau ɗaya' : 'One-time entry'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Rules Grid */}
            <div className="pt-2 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isHa ? 'Dokokin Gasar (Challenge Rules)' : 'Challenge Rules'}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                  <Target className="w-4 h-4 text-emerald-600 mb-1" />
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {PROP_CHALLENGE_RULES.profitTargetPct}%
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isHa ? 'Ribar da ake so' : 'Profit Target'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                  <TrendingDown className="w-4 h-4 text-amber-600 mb-1" />
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {PROP_CHALLENGE_RULES.maxDailyLossPct}%
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isHa ? 'Iyakar Asarar Rana' : 'Max Daily Loss'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                  <ShieldAlert className="w-4 h-4 text-rose-600 mb-1" />
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {PROP_CHALLENGE_RULES.maxDrawdownPct}%
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isHa ? 'Jimillar Drawdown' : 'Max Drawdown'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                  <CalendarDays className="w-4 h-4 text-sky-600 mb-1" />
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {PROP_CHALLENGE_RULES.minTradingDays}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isHa ? 'Mafi ƙarancin kwanaki' : 'Min Trading Days'}
                  </p>
                </div>
              </div>
            </div>

            {/* Educational fixed-prize competition disclaimer */}
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 border-t border-slate-200/70 dark:border-slate-800 pt-3">
              {isHa
                ? 'Sanarwa: Wannan gasar koyon ciniki ce mai kyaututtuka na musamman (educational fixed-prize trading competition) a cikin asusun kwaikwayo (simulated evaluation accounts). Ba zuba jari ne ba, kuma ba ya ba da garantin riba.'
                : 'Disclaimer: This is an educational fixed-prize trading competition conducted on simulated evaluation accounts. Entry fees cover competition participation and platform access only—not deposits, brokerage funding, or investment returns.'}
            </p>
          </div>
        </div>

        {/* Right: Checkout Form */}
        <div className="lg:col-span-5">
          <form
            onSubmit={handleStartCheckout}
            className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="space-y-1">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {isHa ? 'Cika Bayanai & Biya' : 'Checkout Details'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isHa
                  ? 'Za a turo Login ID da password ɗinka nan take bayan Paystack ya tabbatar da biyan.'
                  : 'Your credentials are issued immediately after server-side Paystack verification.'}
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 p-3.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isHa ? 'Kudirin da aka zaɓa' : 'Selected Tier'}
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {selectedTier.label} · {PROP_CHALLENGE_RULES.competitionName}
                </p>
              </div>
              <p className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                ₦{selectedTier.priceNgn.toLocaleString('en-NG')}
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="prop-trader-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {isHa ? 'Cikakken Suna (Trader Name)' : 'Trader Full Name'}
                </label>
                <input
                  id="prop-trader-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={traderName}
                  onChange={(e) => setTraderName(e.target.value)}
                  disabled={busy}
                  placeholder="e.g. Musa Ibrahim"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="prop-trader-email"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {isHa ? 'Imel (Trader Email)' : 'Trader Email'}
                </label>
                <input
                  id="prop-trader-email"
                  type="email"
                  required
                  maxLength={254}
                  value={traderEmail}
                  onChange={(e) => setTraderEmail(e.target.value)}
                  disabled={busy}
                  placeholder="trader@example.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 disabled:opacity-60"
                />
              </div>
            </div>

            {checkoutStage === 'provisioning' && (
              <div className="rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/50 p-3.5 flex items-start gap-2.5 text-xs text-sky-900 dark:text-sky-200">
                <Loader2 className="w-4 h-4 shrink-0 animate-spin mt-0.5 text-sky-600 dark:text-sky-400" />
                <p>
                  {isHa
                    ? 'Ana tabbatar da biyan kuɗi da tada Trading Terminal — wannan na iya ɗaukar har zuwa daƙiƙa 60.'
                    : 'Verifying your payment and waking up the Trading Terminal. This can take up to 60 seconds — please keep this screen open.'}
                </p>
              </div>
            )}

            {errorMessage && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 p-3.5 space-y-2 text-xs text-rose-800 dark:text-rose-200">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <p>{errorMessage}</p>
                </div>
                {pendingRetryRef && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runServerProvisioning(pendingRetryRef, selectedTier)}
                    className="min-h-[38px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>
                      {isHa
                        ? 'Sake gwada samar da asusu'
                        : 'Retry Account Provisioning'}
                    </span>
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {checkoutStage === 'paying'
                      ? isHa
                        ? 'Ana buɗe Paystack...'
                        : 'Opening Paystack...'
                      : isHa
                        ? 'Ana ƙirƙirar asusu...'
                        : 'Creating Your Account...'}
                  </span>
                </>
              ) : (
                <span>
                  {isHa
                    ? `Biya ₦${selectedTier.priceNgn.toLocaleString('en-NG')} ta Paystack`
                    : `Pay ₦${selectedTier.priceNgn.toLocaleString('en-NG')} with Paystack`}
                </span>
              )}
            </button>
          </form>
        </div>
      </div>

      {/* Admin-only manual provisioning for direct bank transfer buyers */}
      {isAdmin && (
        <AdminPropIssueCard
          adminUid={currentUser.id}
          language={language}
          terminalUrl={terminalUrl}
          onShowToast={onShowToast}
        />
      )}

      {/* Buyer Order Receipts History (Password-free) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-emerald-600" />
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {isHa ? 'Rasitan Asusun Gasa (Order History)' : 'Your Challenge Orders'}
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {receipts.length} {receipts.length === 1 ? 'order' : 'orders'}
          </span>
        </div>

        {receipts.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
            {isHa
              ? 'Babu odar asusun gasa tukuna. Idan ka siya, Login ID da reference za su bayyana a nan (ba tare da password ba).'
              : 'No challenge accounts purchased yet. Completed receipts appear here with your Login ID and reference (passwords are never stored).'}
          </p>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {receipts.map((item) => (
              <div
                key={item.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    <span>{item.accountSizeLabel}</span>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="font-mono text-emerald-700 dark:text-emerald-400">
                      {item.loginId}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 uppercase">
                      {item.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {item.traderEmail} · Ref: {item.paymentReference} · {item.createdAtLabel}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    ₦{item.amountNgn.toLocaleString('en-NG')}
                  </span>
                  <a
                    href={terminalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                  >
                    <span>Terminal</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
