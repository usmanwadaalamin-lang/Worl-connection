import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Briefcase,
  Check,
  Copy,
  Crown,
  Languages,
  Loader2,
  Megaphone,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  DataWalletSummary,
  ProAiPassItem,
  ProAiTaskId,
} from '../../types/social';
import { Language, Translations } from '../../lib/i18n';
import {
  formatNaira,
  openPaystackCheckout,
  verifyPaystackPaymentOnServer,
} from '../../lib/paystack';
import {
  debitDataWalletForPurchase,
  finalizeDataPurchaseTransaction,
  refundFailedDataPurchase,
} from '../../lib/firestoreSocial';
import {
  activateProAiMonthlyPass,
  subscribeUserProAiPass,
} from '../../lib/firestoreServices';
import { runProAiTaskOnServer } from '../../lib/servicesApi';

interface ProAiAssistantPanelProps {
  userId: string;
  userEmail: string;
  isAdmin: boolean;
  language: Language;
  wallet: DataWalletSummary | null;
  t: Translations;
  onOpenFundWallet: () => void;
  onToast: (msg: string) => void;
}

const TASK_META: Array<{
  id: ProAiTaskId;
  priceNgn: number;
  icon: typeof Briefcase;
}> = [
  { id: 'cv', priceNgn: 200, icon: Briefcase },
  { id: 'ad_copy', priceNgn: 150, icon: Megaphone },
  { id: 'translate_pro', priceNgn: 100, icon: Languages },
  { id: 'exam_tutor', priceNgn: 150, icon: BookOpen },
];

export function ProAiAssistantPanel({
  userId,
  userEmail,
  isAdmin,
  language,
  wallet,
  t,
  onOpenFundWallet,
  onToast,
}: ProAiAssistantPanelProps) {
  const [pass, setPass] = useState<ProAiPassItem | null>(null);
  const [selectedTask, setSelectedTask] = useState<ProAiTaskId>('cv');
  const [prompt, setPrompt] = useState('');
  const [output, setOutput] = useState('');
  const [paystackEmailInput, setPaystackEmailInput] = useState('');
  const [running, setRunning] = useState(false);
  const [buyingPass, setBuyingPass] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);

  const walletBalance = wallet?.balanceNgn ?? 0;
  const hasUnlimitedAccess = isAdmin || (pass !== null && pass.expiresAtMs > Date.now());

  useEffect(() => {
    const unsub = subscribeUserProAiPass(userId, setPass);
    return () => unsub();
  }, [userId]);

  const taskLabels: Record<ProAiTaskId, string> = {
    cv: t.proAiTaskCv,
    ad_copy: t.proAiTaskAd,
    translate_pro: t.proAiTaskTranslate,
    exam_tutor: t.proAiTaskTutor,
  };

  const currentTaskMeta = TASK_META.find((item) => item.id === selectedTask) || TASK_META[0];

  const handleBuyMonthlyPass = async (method: 'wallet' | 'paystack') => {
    setErrorMsg('');
    const passPrice = 1500;
    if (method === 'wallet' && walletBalance < passPrice) {
      setErrorMsg(t.insufficientWalletHint);
      return;
    }
    const effectiveEmail = userEmail.trim() || paystackEmailInput.trim();
    if (method === 'paystack' && (!effectiveEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(effectiveEmail))) {
      setErrorMsg('Enter a valid email address for your Paystack receipt.');
      return;
    }

    setBuyingPass(true);
    try {
      let paystackRef: string | undefined;
      if (method === 'paystack') {
        const ref = await openPaystackCheckout({
          email: effectiveEmail,
          amountNgn: passPrice,
          channelId: 'svc_pro_ai_pass',
          channelName: 'Pro AI 30-Day Unlimited Pass',
          billingCycle: 'monthly',
          userId,
        });
        const verified = await verifyPaystackPaymentOnServer({
          reference: ref,
          channelId: 'svc_pro_ai_pass',
          expectedAmountNgn: passPrice,
          billingCycle: 'monthly',
        });
        paystackRef = verified.reference;
      }

      await activateProAiMonthlyPass({
        userId,
        paymentMethod: method,
        paystackReference: paystackRef,
      });
      onToast(t.proAiPassActiveBanner);
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYSTACK_CANCELLED') {
        return;
      }
      setErrorMsg(
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Unable to activate 30-day Pro AI pass.',
      );
    } finally {
      setBuyingPass(false);
    }
  };

  const handleRunTask = async () => {
    setErrorMsg('');
    const cleanPrompt = prompt.trim();
    if (cleanPrompt.length < 5) {
      setErrorMsg('Please enter at least a few words describing what you need.');
      return;
    }

    if (!hasUnlimitedAccess && walletBalance < currentTaskMeta.priceNgn) {
      setErrorMsg(t.insufficientWalletHint);
      return;
    }

    setRunning(true);
    let debitedWalletRef = '';
    try {
      if (!hasUnlimitedAccess) {
        const walletTxId = `WC_PROAI_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        debitedWalletRef = await debitDataWalletForPurchase({
          userId,
          reference: walletTxId,
          networkId: 'pro_ai',
          networkName: 'PRO_AI',
          planId: selectedTask,
          planName: taskLabels[selectedTask].slice(0, 100),
          validity: 'One-time Pro AI Task',
          phone: '',
          amountNgn: currentTaskMeta.priceNgn,
          note: `Pro AI (${selectedTask})`,
        });
      }

      const res = await runProAiTaskOnServer({
        task: selectedTask,
        prompt: cleanPrompt,
        language,
        paymentMethod: 'wallet',
        paymentRef: debitedWalletRef || undefined,
      });

      if (debitedWalletRef) {
        await finalizeDataPurchaseTransaction({
          reference: debitedWalletRef,
          note: `Pro AI ${selectedTask} completed`,
        });
      }
      setOutput(res.result);
    } catch (err) {
      if (debitedWalletRef) {
        await refundFailedDataPurchase({
          userId,
          reference: debitedWalletRef,
          reason:
            err instanceof Error
              ? err.message.slice(0, 200)
              : 'Pro AI task failed — refunded to wallet',
        });
      }
      setErrorMsg(
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Pro AI could not complete this request.',
      );
    } finally {
      setRunning(false);
    }
  };

  const handleCopyOutput = async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {t.proAiTitle}
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">{t.proAiSub}</p>
      </div>

      {hasUnlimitedAccess ? (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Crown className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                {t.proAiPassActiveBanner}
              </div>
              {pass?.expiresAt && !isAdmin && (
                <div className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
                  Expires: {pass.expiresAt}
                </div>
              )}
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold">
            UNLIMITED
          </span>
        </div>
      ) : (
        <div className="rounded-2xl border border-violet-200 dark:border-violet-800/60 bg-gradient-to-br from-violet-50 to-indigo-50 dark:from-violet-950/40 dark:to-indigo-950/30 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Crown className="w-5 h-5 text-violet-600 dark:text-violet-400 shrink-0" />
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {t.proAiBuyPassBtn}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Unlimited CV, Ad Copy, EN↔HA Translation &amp; WAEC/JAMB Tutor for 30 days
                </div>
              </div>
            </div>
          </div>
          {!userEmail.trim() && (
            <input
              type="email"
              value={paystackEmailInput}
              onChange={(e) => setPaystackEmailInput(e.target.value)}
              placeholder={t.paystackEmailPlaceholder}
              className="w-full min-h-[42px] px-3 rounded-xl border border-violet-200 dark:border-violet-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
            />
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={buyingPass || walletBalance < 1500}
              onClick={() => void handleBuyMonthlyPass('wallet')}
              className="min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-bold px-3 py-2 flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
            >
              {buyingPass ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wallet className="w-4 h-4" />
              )}
              <span>{t.payFromWalletBtn} · ₦1,500</span>
            </button>
            <button
              type="button"
              disabled={buyingPass}
              onClick={() => void handleBuyMonthlyPass('paystack')}
              className="min-h-[44px] rounded-xl border border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-900 hover:bg-violet-50 dark:hover:bg-slate-800 disabled:opacity-50 text-violet-700 dark:text-violet-300 text-xs font-bold px-3 py-2 flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
            >
              <span>{t.payViaPaystackBtn} · ₦1,500</span>
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {TASK_META.map((item) => {
          const Icon = item.icon;
          const active = selectedTask === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedTask(item.id)}
              className={`min-h-[48px] p-2.5 rounded-xl border text-left flex items-center gap-2 transition cursor-pointer ${
                active
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 ring-1 ring-emerald-500/40'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 hover:border-slate-300'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="text-xs font-semibold leading-snug">
                {taskLabels[item.id]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="space-y-2.5">
        <textarea
          rows={4}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={t.proAiPromptPlaceholder}
          className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500 resize-y"
        />

        {!hasUnlimitedAccess && walletBalance < currentTaskMeta.priceNgn && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            <span>
              Wallet: {formatNaira(walletBalance)} (needs {formatNaira(currentTaskMeta.priceNgn)})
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

        <button
          type="button"
          disabled={running || (!hasUnlimitedAccess && walletBalance < currentTaskMeta.priceNgn)}
          onClick={() => void handleRunTask()}
          className="min-h-[44px] w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm px-4 py-2.5 flex items-center justify-center gap-2 transition cursor-pointer tabular-nums"
        >
          {running ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t.proAiRunningLabel}</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>
                {t.proAiRunTaskBtn}{' '}
                {hasUnlimitedAccess ? '' : `· ${formatNaira(currentTaskMeta.priceNgn)}`}
              </span>
            </>
          )}
        </button>
      </div>

      {output && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              {t.proAiOutputLabel}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyOutput()}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <div className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
            {output}
          </div>
        </div>
      )}
    </div>
  );
}
