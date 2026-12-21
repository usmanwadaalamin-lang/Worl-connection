import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { Language } from '../../lib/i18n';
import { copyTextToClipboard } from '../../lib/inviteLinks';
import {
  adminIssuePropChallengeViaServer,
  PROP_CHALLENGE_TIERS,
  PROP_TERMINAL_URL,
  PropProvisionResponse,
  savePropChallengeReceiptToFirestore,
  sendAdminPropTestEmail,
} from '../../lib/propFirm';

interface AdminPropIssueCardProps {
  adminUid: string;
  language: Language;
  terminalUrl?: string;
  onShowToast: (msg: string) => void;
}

export const AdminPropIssueCard: React.FC<AdminPropIssueCardProps> = ({
  adminUid,
  language,
  terminalUrl = PROP_TERMINAL_URL,
  onShowToast,
}) => {
  const isHa = language === 'ha';
  const [accountSize, setAccountSize] = useState<number>(10000);
  const [traderName, setTraderName] = useState<string>('');
  const [traderEmail, setTraderEmail] = useState<string>('');
  const [amountNgn, setAmountNgn] = useState<string>('25000');
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [issuing, setIssuing] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [issued, setIssued] = useState<PropProvisionResponse | null>(null);
  const [copied, setCopied] = useState<'login' | 'password' | 'all' | null>(null);
  const [testingEmail, setTestingEmail] = useState<boolean>(false);
  const [testEmailStatus, setTestEmailStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const handleTestEmail = async () => {
    setTestingEmail(true);
    setTestEmailStatus(null);
    try {
      const target = traderEmail.trim() || undefined;
      const res = await sendAdminPropTestEmail(target);
      if (res.ok) {
        const msg = `Test email sent to ${res.to || target || 'your email'} via ${res.provider || 'email provider'}.`;
        setTestEmailStatus({ ok: true, message: msg });
        onShowToast('Test email sent!');
      } else {
        setTestEmailStatus({
          ok: false,
          message: res.error || 'Email test failed.',
        });
      }
    } catch (err) {
      setTestEmailStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to send test email.',
      });
    } finally {
      setTestingEmail(false);
    }
  };

  const handleSelectSize = (size: number) => {
    setAccountSize(size);
    const tier = PROP_CHALLENGE_TIERS.find((t) => t.accountSize === size);
    if (tier) setAmountNgn(String(tier.priceNgn));
  };

  const handleCopy = async (text: string, which: 'login' | 'password' | 'all') => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(which);
      onShowToast(isHa ? 'An kwafa!' : 'Copied!');
      window.setTimeout(() => {
        setCopied((prev) => (prev === which ? null : prev));
      }, 2000);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIssued(null);

    const cleanName = traderName.trim();
    const cleanEmail = traderEmail.trim().toLowerCase();
    if (cleanName.length < 2) {
      setError('Trader name is required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setError('Valid trader email is required.');
      return;
    }

    setIssuing(true);
    try {
      const result = await adminIssuePropChallengeViaServer({
        accountSize,
        traderName: cleanName,
        traderEmail: cleanEmail,
        paymentReference: paymentReference.trim() || undefined,
        amountNgn: Number(amountNgn) || 0,
      });

      setIssued(result);
      await savePropChallengeReceiptToFirestore({
        actorUid: adminUid,
        targetUserId: adminUid,
        paymentReference: result.paymentReference,
        loginId: result.loginId,
        accountSize: result.accountSize,
        traderName: result.traderName,
        traderEmail: result.traderEmail,
        amountNgn: result.amountNgn,
        entrySource: 'manual',
        paymentMethod: 'bank_transfer',
      });

      onShowToast(
        result.alreadyProvisioned
          ? 'Reference already provisioned (password not re-issued).'
          : `Issued ${result.loginId} successfully.`,
      );
      setTraderName('');
      setTraderEmail('');
      setPaymentReference('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to issue account.');
    } finally {
      setIssuing(false);
    }
  };

  return (
    <section
      aria-label="Admin Issue Prop Challenge Account"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              Admin: Issue Prop Challenge Account (Bank Transfer)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manually provision an account for verified direct bank transfer buyers. Saves a password-free receipt to the Business Ledger.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleTestEmail}
          disabled={testingEmail}
          className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
        >
          {testingEmail ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Mail className="w-3.5 h-3.5 text-emerald-600" />
          )}
          <span>{testingEmail ? 'Sending...' : 'Send Test Email'}</span>
        </button>
      </div>

      {testEmailStatus && (
        <div
          className={`rounded-xl border p-3 text-xs flex items-start gap-2 ${
            testEmailStatus.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/50 text-rose-800 dark:text-rose-200'
          }`}
        >
          {testEmailStatus.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="break-all">{testEmailStatus.message}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Account Tier
          </label>
          <select
            value={accountSize}
            onChange={(e) => handleSelectSize(Number(e.target.value))}
            disabled={issuing}
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100"
          >
            {PROP_CHALLENGE_TIERS.map((t) => (
              <option key={t.accountSize} value={t.accountSize}>
                {t.label} (₦{t.priceNgn.toLocaleString('en-NG')})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Trader Name
          </label>
          <input
            type="text"
            required
            value={traderName}
            onChange={(e) => setTraderName(e.target.value)}
            disabled={issuing}
            placeholder="Full name"
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Trader Email
          </label>
          <input
            type="email"
            required
            value={traderEmail}
            onChange={(e) => setTraderEmail(e.target.value)}
            disabled={issuing}
            placeholder="buyer@example.com"
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Amount Received (₦)
          </label>
          <input
            type="number"
            min={0}
            value={amountNgn}
            onChange={(e) => setAmountNgn(e.target.value)}
            disabled={issuing}
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Bank Reference (optional)
          </label>
          <input
            type="text"
            value={paymentReference}
            onChange={(e) => setPaymentReference(e.target.value)}
            disabled={issuing}
            placeholder="Auto-generated if blank"
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 font-mono"
          />
        </div>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={issuing}
            className="w-full min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {issuing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Issuing (up to 60s)...</span>
              </>
            ) : (
              <span>Issue Account</span>
            )}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {issued && (
        <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              ${issued.accountSize.toLocaleString('en-US')} account ready for{' '}
              {issued.traderName} ({issued.paymentReference})
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 px-3 py-2 flex items-center justify-between gap-2">
              <span className="truncate">Login: {issued.loginId}</span>
              <button
                type="button"
                onClick={() => handleCopy(issued.loginId, 'login')}
                className="text-emerald-700 dark:text-emerald-400 cursor-pointer shrink-0"
                aria-label="Copy Login ID"
              >
                {copied === 'login' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 px-3 py-2 flex items-center justify-between gap-2">
              <span className="truncate">
                {issued.alreadyProvisioned || !issued.password
                  ? 'Password already issued once'
                  : `Pass: ${issued.password}`}
              </span>
              {issued.password && !issued.alreadyProvisioned && (
                <button
                  type="button"
                  onClick={() => handleCopy(issued.password || '', 'password')}
                  className="text-emerald-700 dark:text-emerald-400 cursor-pointer shrink-0"
                  aria-label="Copy Password"
                >
                  {copied === 'password' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {issued.password && !issued.alreadyProvisioned && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      `Usy FX Challenge ($${issued.accountSize.toLocaleString('en-US')})\nLogin ID: ${issued.loginId}\nPassword: ${issued.password}\nTerminal: ${issued.terminalUrl || terminalUrl}\nRef: ${issued.paymentReference}`,
                      'all',
                    )
                  }
                  className="min-h-[34px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copied === 'all' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied === 'all' ? 'Copied All' : 'Copy Credentials'}</span>
                </button>
                <a
                  href={`mailto:${encodeURIComponent(issued.traderEmail)}?subject=${encodeURIComponent(`Your Usy FX Challenge Account ($${issued.accountSize.toLocaleString('en-US')})`)}&body=${encodeURIComponent(`Hello ${issued.traderName},\n\nYour $${issued.accountSize.toLocaleString('en-US')} Usy FX Challenge account is ready!\n\nLogin ID: ${issued.loginId}\nPassword: ${issued.password}\nReference: ${issued.paymentReference}\nTrading Terminal: ${issued.terminalUrl || terminalUrl}\n\nRules: 10% Profit Target | 5% Daily Loss | 10% Max Drawdown | 3 Min Trading Days.\nPlease save your password securely.`)}`}
                  className="min-h-[34px] px-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Send via Email App</span>
                </a>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`Hello ${issued.traderName}, your $${issued.accountSize.toLocaleString('en-US')} Usy FX Challenge account is ready!\n\nLogin ID: ${issued.loginId}\nPassword: ${issued.password}\nTerminal: ${issued.terminalUrl || terminalUrl}\nRef: ${issued.paymentReference}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[34px] px-3 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <span>Send via WhatsApp</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </>
            )}
            <a
              href={issued.terminalUrl || terminalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[34px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1"
            >
              <span>Open Terminal</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          {!issued.alreadyProvisioned && (
            <p
              className={`text-[11px] break-all ${
                issued.emailed
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              {issued.emailed
                ? `Email sent to ${issued.traderEmail} via ${issued.emailProvider || 'email provider'}.`
                : `Email not sent${issued.emailError ? `: ${issued.emailError}` : '.'}`}
            </p>
          )}
        </div>
      )}
    </section>
  );
};
