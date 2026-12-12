import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  GraduationCap,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Tv,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  BillCategory,
  BillOrderItem,
  BillsCatalogResponse,
  DataWalletSummary,
} from '../../types/social';
import { Translations } from '../../lib/i18n';
import { db } from '../../lib/firebase';
import {
  formatNaira,
  openPaystackCheckout,
  verifyPaystackPaymentOnServer,
} from '../../lib/paystack';
import {
  debitDataWalletForPurchase,
  refundFailedDataPurchase,
} from '../../lib/firestoreSocial';
import {
  adminDeliverBillOrder,
  adminRefundBillOrder,
  createPaidBillOrder,
  subscribeAdminPendingBillOrders,
  subscribeUserBillOrders,
} from '../../lib/firestoreServices';
import {
  executeBillPaymentOnServer,
  fetchBillsCatalog,
  verifyBillAccountOnServer,
} from '../../lib/servicesApi';

interface BillsUtilitiesPanelProps {
  userId: string;
  userName: string;
  userEmail: string;
  isAdmin: boolean;
  wallet: DataWalletSummary | null;
  t: Translations;
  onOpenFundWallet: () => void;
  onToast: (msg: string) => void;
}

export function BillsUtilitiesPanel({
  userId,
  userName,
  userEmail,
  isAdmin,
  wallet,
  t,
  onOpenFundWallet,
  onToast,
}: BillsUtilitiesPanelProps) {
  const [category, setCategory] = useState<BillCategory>('electricity');
  const [catalog, setCatalog] = useState<BillsCatalogResponse | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [providerId, setProviderId] = useState('');
  const [packageCode, setPackageCode] = useState('');
  const [customElecAmount, setCustomElecAmount] = useState('2000');
  const [accountRef, setAccountRef] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [paystackEmailInput, setPaystackEmailInput] = useState('');

  const [verifyingAccount, setVerifyingAccount] = useState(false);
  const [verifiedCustomerName, setVerifiedCustomerName] = useState('');
  const [verifiedDetails, setVerifiedDetails] = useState<{
    address?: string;
    currentBouquet?: string;
    accountStatus?: string;
    meterType?: string;
    minAmount?: number;
  } | null>(null);
  const [verifyNote, setVerifyNote] = useState('');
  const [verifyErrorMsg, setVerifyErrorMsg] = useState('');
  const verifyAbortRef = useRef<AbortController | null>(null);
  const verifySeqRef = useRef(0);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [orders, setOrders] = useState<BillOrderItem[]>([]);
  const [adminPending, setAdminPending] = useState<BillOrderItem[]>([]);
  const [tokenInputs, setTokenInputs] = useState<Record<string, string>>({});
  const [adminBusyId, setAdminBusyId] = useState<string | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  const walletBalance = wallet?.balanceNgn ?? 0;

  useEffect(() => {
    let active = true;
    setLoadingCatalog(true);
    fetchBillsCatalog()
      .then((res) => {
        if (!active) return;
        setCatalog(res);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : 'Unable to load bills catalog.',
        );
      })
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsub = subscribeUserBillOrders(userId, setOrders);
    return () => unsub();
  }, [userId]);

  useEffect(() => {
    const unsub = subscribeAdminPendingBillOrders(isAdmin, setAdminPending);
    return () => unsub();
  }, [isAdmin]);

  const categoryProviders = useMemo(
    () => (catalog?.providers ?? []).filter((p) => p.category === category),
    [catalog, category],
  );

  useEffect(() => {
    if (!categoryProviders.length) {
      setProviderId('');
      return;
    }
    setProviderId((prev) =>
      prev && categoryProviders.some((p) => p.providerId === prev)
        ? prev
        : categoryProviders[0].providerId,
    );
    setVerifiedCustomerName('');
    setVerifiedDetails(null);
    setVerifyNote('');
    setVerifyErrorMsg('');
  }, [categoryProviders]);

  const activeProvider = useMemo(
    () => categoryProviders.find((p) => p.providerId === providerId) ?? null,
    [categoryProviders, providerId],
  );

  useEffect(() => {
    if (!activeProvider || !activeProvider.packages.length) {
      setPackageCode('');
      return;
    }
    setPackageCode(activeProvider.packages[0].code);
    setVerifiedCustomerName('');
    setVerifiedDetails(null);
    setVerifyNote('');
    setVerifyErrorMsg('');
  }, [activeProvider]);

  const selectedPackage = useMemo(
    () => activeProvider?.packages.find((pk) => pk.code === packageCode) ?? null,
    [activeProvider, packageCode],
  );

  const amountNgn = useMemo(() => {
    if (category === 'electricity') {
      const custom = Math.round(Number(customElecAmount.replace(/[^\d]/g, '')));
      if (Number.isFinite(custom) && custom >= 100) {
        return Math.min(500000, custom);
      }
      return selectedPackage?.amountNgn ?? 1000;
    }
    return selectedPackage?.amountNgn ?? 1000;
  }, [category, customElecAmount, selectedPackage]);

  const feeNgn = activeProvider?.feeNgn ?? catalog?.fees?.[category] ?? 100;
  const totalNgn = amountNgn + feeNgn;
  const vtpassConfigured = Boolean(
    catalog?.liveBillingConfigured ?? catalog?.vtpassConfigured,
  );

  const handleSelectPackage = (code: string) => {
    setPackageCode(code);
    setVerifiedCustomerName('');
    setVerifiedDetails(null);
    setVerifyNote('');
    setVerifyErrorMsg('');
    const pkg = activeProvider?.packages.find((p) => p.code === code);
    if (category === 'electricity' && pkg && pkg.amountNgn >= 100) {
      setCustomElecAmount(String(pkg.amountNgn));
    }
  };

  const runVerification = useCallback(
    async (
      targetProviderId: string,
      targetPackageCode: string,
      rawAccountRef: string,
      isAuto: boolean,
    ) => {
      const cleanRef = rawAccountRef.replace(/\D/g, '').trim();
      if (!targetProviderId || cleanRef.length < 6) {
        if (!isAuto) {
          setErrorMsg('Enter a meter, smartcard IUC, or profile number first.');
        }
        return;
      }

      verifyAbortRef.current?.abort();
      const controller = new AbortController();
      verifyAbortRef.current = controller;
      const seq = (verifySeqRef.current += 1);

      if (!isAuto) {
        setErrorMsg('');
      }
      setVerifyErrorMsg('');
      setVerifyingAccount(true);
      setVerifyNote('');
      try {
        const res = await verifyBillAccountOnServer({
          providerId: targetProviderId,
          packageCode: targetPackageCode || 'prepaid',
          accountRef: cleanRef,
          signal: controller.signal,
        });
        if (verifySeqRef.current !== seq) return;
        if (res.verified) {
          setVerifiedCustomerName(res.customerName || '');
          setVerifiedDetails({
            address: res.address,
            currentBouquet: res.currentBouquet,
            accountStatus: res.accountStatus,
            meterType: res.meterType,
            minAmount: res.minAmount,
          });
          setVerifyNote(res.message || '');
          setVerifyErrorMsg('');
        } else {
          setVerifiedCustomerName('');
          setVerifiedDetails(null);
          setVerifyNote(res.message || '');
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof Error && err.name === 'AbortError')
        ) {
          return;
        }
        if (verifySeqRef.current !== seq) return;
        const msg =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : 'Unable to verify meter or smartcard number.';
        setVerifiedCustomerName('');
        setVerifiedDetails(null);
        setVerifyNote('');
        setVerifyErrorMsg(msg);
      } finally {
        if (verifySeqRef.current === seq) {
          setVerifyingAccount(false);
        }
      }
    },
    [],
  );

  const handleVerifyAccount = async () => {
    if (!activeProvider || !accountRef.trim()) {
      setErrorMsg('Enter a meter, smartcard IUC, or profile number first.');
      return;
    }
    await runVerification(
      activeProvider.providerId,
      packageCode || 'prepaid',
      accountRef,
      false,
    );
  };

  useEffect(() => {
    const cleanDigits = accountRef.replace(/\D/g, '').trim();
    const minAutoLen =
      activeProvider?.providerId === 'waec' || activeProvider?.providerId === 'neco'
        ? 11
        : 10;

    if (!activeProvider || cleanDigits.length < minAutoLen) {
      verifyAbortRef.current?.abort();
      setVerifyingAccount(false);
      setVerifyErrorMsg('');
      return;
    }

    const timer = window.setTimeout(() => {
      void runVerification(
        activeProvider.providerId,
        packageCode || 'prepaid',
        cleanDigits,
        true,
      );
    }, 600);

    return () => {
      window.clearTimeout(timer);
    };
  }, [accountRef, activeProvider, packageCode, runVerification]);

  useEffect(() => {
    return () => {
      verifyAbortRef.current?.abort();
    };
  }, []);

  const handleSubmitOrder = async (method: 'wallet' | 'paystack') => {
    setErrorMsg('');
    if (!activeProvider) {
      setErrorMsg('Please select a provider.');
      return;
    }
    const cleanRef = accountRef.trim();
    if (cleanRef.length < 6) {
      setErrorMsg('Please enter a valid meter, smartcard IUC, or registration phone number.');
      return;
    }
    if (amountNgn < 100 || amountNgn > 500000) {
      setErrorMsg('Amount must be between ₦100 and ₦500,000.');
      return;
    }

    if (method === 'wallet' && walletBalance < totalNgn) {
      setErrorMsg(t.insufficientWalletHint);
      return;
    }

    const effectiveEmail = userEmail.trim() || paystackEmailInput.trim();
    if (method === 'paystack' && (!effectiveEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(effectiveEmail))) {
      setErrorMsg('Enter a valid email address for your Paystack receipt.');
      return;
    }

    setSubmitting(true);
    const orderId = `BILL_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const packageTitle =
      category === 'electricity'
        ? `${selectedPackage?.name || 'Prepaid'} (${formatNaira(amountNgn)})`
        : selectedPackage?.name || activeProvider.providerName;

    let debitedWalletRef = '';

    try {
      if (method === 'wallet') {
        const walletTxId = `WC_BILLS_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        debitedWalletRef = await debitDataWalletForPurchase({
          userId,
          reference: walletTxId,
          networkId: 'bills',
          networkName: activeProvider.providerName.slice(0, 40),
          planId: activeProvider.providerId,
          planName: packageTitle.slice(0, 100),
          validity: category.toUpperCase(),
          phone: cleanRef.slice(0, 20),
          amountNgn: totalNgn,
          note: `${activeProvider.providerName} (${cleanRef})`,
        });

        try {
          const apiRes = await executeBillPaymentOnServer({
            providerId: activeProvider.providerId,
            packageCode: packageCode || 'prepaid',
            accountRef: cleanRef,
            amountNgn,
            phone: contactPhone.trim() || cleanRef,
            paymentMethod: 'wallet',
            paymentRef: debitedWalletRef,
          });

          await createPaidBillOrder({
            orderId,
            userId,
            userName,
            category,
            providerId: activeProvider.providerId,
            providerName: activeProvider.providerName,
            accountRef: cleanRef,
            customerName: verifiedCustomerName || undefined,
            packageName: packageTitle,
            amountNgn,
            feeNgn,
            paymentMethod: 'wallet',
            existingWalletTxRef: debitedWalletRef,
            tokenOrPin: apiRes.tokenOrPin?.trim() || undefined,
            status: apiRes.status === 'delivered' ? 'delivered' : 'pending',
          });
        } catch (innerErr) {
          await refundFailedDataPurchase({
            userId,
            reference: debitedWalletRef,
            reason:
              innerErr instanceof Error
                ? innerErr.message.slice(0, 200)
                : 'Bill vending failed — refunded to wallet',
          });
          throw innerErr;
        }
      } else {
        const payRef = await openPaystackCheckout({
          email: effectiveEmail,
          amountNgn: totalNgn,
          channelId: 'svc_bills',
          channelName: `${activeProvider.providerName} Bill`,
          billingCycle: 'once',
          userId,
        });
        const verified = await verifyPaystackPaymentOnServer({
          reference: payRef,
          channelId: 'svc_bills',
          expectedAmountNgn: totalNgn,
          billingCycle: 'once',
          categoryHint:
            category === 'electricity'
              ? 'Electricity'
              : category === 'exam'
                ? 'Exam Pin'
                : 'Services',
          customerName: verifiedCustomerName || userName,
          details: `${activeProvider.providerName} ${packageTitle} (${cleanRef})`,
          profitNgn: feeNgn,
        });

        await createPaidBillOrder({
          orderId,
          userId,
          userName,
          category,
          providerId: activeProvider.providerId,
          providerName: activeProvider.providerName,
          accountRef: cleanRef,
          customerName: verifiedCustomerName || undefined,
          packageName: packageTitle,
          amountNgn,
          feeNgn,
          paymentMethod: 'paystack',
          paystackReference: verified.reference,
          status: 'pending',
        });

        if (vtpassConfigured) {
          try {
            const apiRes = await executeBillPaymentOnServer({
              providerId: activeProvider.providerId,
              packageCode: packageCode || 'prepaid',
              accountRef: cleanRef,
              amountNgn,
              phone: contactPhone.trim() || cleanRef,
              paymentMethod: 'paystack',
              paymentRef: verified.reference,
            });
            if (apiRes.status === 'delivered' && apiRes.tokenOrPin && apiRes.tokenOrPin.trim().length >= 4) {
              await updateDoc(doc(db, 'billOrders', orderId), {
                status: 'delivered',
                tokenOrPin: apiRes.tokenOrPin.trim().slice(0, 160),
                note: apiRes.message.slice(0, 240),
                updatedAt: serverTimestamp(),
              });
            }
          } catch {
            // Order remains safely queued for Admin delivery
          }
        }
      }

      onToast(t.billsOrderSubmittedToast);
      setAccountRef('');
      setVerifiedCustomerName('');
      setVerifiedDetails(null);
      setVerifyNote('');
      setVerifyErrorMsg('');
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYSTACK_CANCELLED') {
        return;
      }
      setErrorMsg(
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Unable to submit bill order.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyToken = async (orderId: string, token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopiedOrderId(orderId);
      window.setTimeout(() => setCopiedOrderId(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleAdminDeliver = async (order: BillOrderItem) => {
    const token = (tokenInputs[order.orderId] || '').trim();
    if (!token) {
      setErrorMsg('Enter the Electricity Token, Smartcard activation note, or Exam PIN first.');
      return;
    }
    setAdminBusyId(order.orderId);
    setErrorMsg('');
    try {
      await adminDeliverBillOrder({
        orderId: order.orderId,
        adminId: userId,
        tokenOrPin: token,
      });
      setTokenInputs((prev) => ({ ...prev, [order.orderId]: '' }));
      onToast('Token / PIN delivered to customer!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to deliver order.');
    } finally {
      setAdminBusyId(null);
    }
  };

  const handleAdminRefund = async (order: BillOrderItem) => {
    setAdminBusyId(order.orderId);
    setErrorMsg('');
    try {
      await adminRefundBillOrder({
        orderId: order.orderId,
        adminId: userId,
      });
      onToast('Bill order refunded!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to refund order.');
    } finally {
      setAdminBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t.serviceTabBills}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            NEPA/DisCo, DStv/GOtv/Startimes &amp; WAEC/JAMB/NECO PINs
          </p>
        </div>
        <div className="flex gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
          {[
            { id: 'electricity' as BillCategory, label: t.billsElectricityTab, icon: Zap },
            { id: 'tv' as BillCategory, label: t.billsTvTab, icon: Tv },
            { id: 'exam' as BillCategory, label: t.billsExamTab, icon: GraduationCap },
          ].map((item) => {
            const Icon = item.icon;
            const active = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCategory(item.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {!loadingCatalog && !vtpassConfigured && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
          {t.billsQueueNotice}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {loadingCatalog ? (
        <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading live billers...</span>
        </div>
      ) : categoryProviders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 p-6 text-center space-y-2">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Unable to load live billers for this category right now.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.billsProviderLabel}
              </label>
              <select
                value={providerId}
                onChange={(e) => setProviderId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              >
                {categoryProviders.map((prov) => (
                  <option key={prov.providerId} value={prov.providerId}>
                    {prov.providerName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.billsPackageLabel}
              </label>
              <select
                value={packageCode}
                onChange={(e) => handleSelectPackage(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              >
                {(activeProvider?.packages ?? []).map((pk) => (
                  <option key={pk.code} value={pk.code}>
                    {pk.name} ({formatNaira(pk.amountNgn)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {category === 'electricity' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Amount (₦100 – ₦500,000)
              </label>
              <input
                type="number"
                min={100}
                max={500000}
                value={customElecAmount}
                onChange={(e) => setCustomElecAmount(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {t.billsAccountRefLabel}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={20}
                value={accountRef}
                onChange={(e) => {
                  const cleanDigits = e.target.value.replace(/\D/g, '').slice(0, 20);
                  setAccountRef(cleanDigits);
                  setVerifiedCustomerName('');
                  setVerifiedDetails(null);
                  setVerifyNote('');
                  setVerifyErrorMsg('');
                }}
                placeholder={t.billsMeterPlaceholder}
                className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                disabled={verifyingAccount || accountRef.trim().length < 6}
                onClick={() => void handleVerifyAccount()}
                className="min-h-[44px] px-3.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-50 transition cursor-pointer shrink-0 flex items-center gap-1.5"
              >
                {verifyingAccount ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{t.billsVerifyingBtn}</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{t.billsVerifyBtn}</span>
                  </>
                )}
              </button>
            </div>
            {verifyingAccount && (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-emerald-600" />
                <span>{t.billsAutoVerifyingHint}</span>
              </p>
            )}
            {!verifyingAccount && verifyErrorMsg && (
              <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400 font-medium flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{verifyErrorMsg}</span>
              </p>
            )}
            {!verifyingAccount && (verifiedCustomerName || verifyNote) && (
              <div className="mt-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300 space-y-0.5">
                <div className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {verifiedCustomerName || verifyNote}
                  </span>
                </div>
                {verifiedDetails?.address && (
                  <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300/90 pl-5">
                    {verifiedDetails.address}
                  </p>
                )}
                {(verifiedDetails?.currentBouquet ||
                  verifiedDetails?.accountStatus ||
                  verifiedDetails?.meterType ||
                  verifiedDetails?.minAmount) && (
                  <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300/90 pl-5 flex flex-wrap gap-x-2 gap-y-0.5">
                    {verifiedDetails.currentBouquet && (
                      <span>Plan: {verifiedDetails.currentBouquet}</span>
                    )}
                    {verifiedDetails.accountStatus && (
                      <span>Status: {verifiedDetails.accountStatus}</span>
                    )}
                    {verifiedDetails.meterType && (
                      <span>Type: {verifiedDetails.meterType}</span>
                    )}
                    {verifiedDetails.minAmount && (
                      <span>Min: {formatNaira(verifiedDetails.minAmount)}</span>
                    )}
                  </p>
                )}
                {verifiedCustomerName && verifyNote && (
                  <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300/90 pl-5">
                    {verifyNote}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Contact Phone (Optional)
              </label>
              <input
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="08012345678"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              />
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
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                />
              </div>
            )}
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-slate-600 dark:text-slate-300 space-x-3 tabular-nums">
              <span>Bill: {formatNaira(amountNgn)}</span>
              <span>·</span>
              <span>
                {t.billsServiceFeeLabel}: {formatNaira(feeNgn)}
              </span>
            </div>
            <div className="font-bold text-sm text-slate-900 dark:text-white tabular-nums">
              {t.billsTotalLabel}: {formatNaira(totalNgn)}
            </div>
          </div>

          {walletBalance < totalNgn && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              <span>
                Wallet: {formatNaira(walletBalance)} (needs {formatNaira(totalNgn)})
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
              disabled={submitting || !activeProvider || !selectedPackage || walletBalance < totalNgn}
              onClick={() => void handleSubmitOrder('wallet')}
              className="min-h-[44px] w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm px-4 py-2.5 flex items-center justify-center gap-2 transition cursor-pointer tabular-nums"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wallet className="w-4 h-4" />
              )}
              <span>
                {t.payFromWalletBtn} · {formatNaira(totalNgn)}
              </span>
            </button>

            <button
              type="button"
              disabled={submitting || !activeProvider || !selectedPackage}
              onClick={() => void handleSubmitOrder('paystack')}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-800 dark:text-slate-100 font-semibold text-sm px-4 py-2.5 flex items-center justify-center gap-2 transition cursor-pointer tabular-nums"
            >
              <span>
                {t.payViaPaystackBtn} · {formatNaira(totalNgn)}
              </span>
            </button>
          </div>
        </div>
      )}

      {isAdmin && adminPending.length > 0 && (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/20 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-indigo-900 dark:text-indigo-200">
              {t.billsAdminQueueTitle} ({adminPending.length})
            </h4>
            <RefreshCw className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="space-y-2.5">
            {adminPending.map((order) => (
              <div
                key={order.orderId}
                className="rounded-xl bg-white dark:bg-slate-900 border border-indigo-100 dark:border-slate-800 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {order.providerName}
                    </span>{' '}
                    <span className="text-slate-500">· {order.packageName}</span>
                  </div>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatNaira(order.totalNgn)} ({order.paymentMethod})
                  </span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Customer: {order.userName} · Ref/Meter:{' '}
                  <span className="font-mono font-semibold">{order.accountRef}</span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={tokenInputs[order.orderId] || ''}
                    onChange={(e) =>
                      setTokenInputs((prev) => ({
                        ...prev,
                        [order.orderId]: e.target.value,
                      }))
                    }
                    placeholder={`${t.billsTokenLabel}...`}
                    className="flex-1 min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={adminBusyId === order.orderId}
                      onClick={() => void handleAdminDeliver(order)}
                      className="min-h-[40px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t.billsDeliverBtn}
                    </button>
                    <button
                      type="button"
                      disabled={adminBusyId === order.orderId}
                      onClick={() => void handleAdminRefund(order)}
                      className="min-h-[40px] px-3 rounded-lg border border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-400 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t.billsRefundBtn}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2.5">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {t.billsMyOrdersTitle}
        </h4>
        {orders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-5 text-center text-xs text-slate-500 dark:text-slate-400">
            No utility or exam PIN orders yet.
          </div>
        ) : (
          <div className="space-y-2">
            {orders.map((order) => (
              <div
                key={order.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {order.providerName} · {order.packageName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {order.accountRef} · {order.createdAt}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatNaira(order.totalNgn)}
                    </div>
                    <span
                      className={`inline-block mt-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                        order.status === 'delivered'
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : order.status === 'refunded'
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {order.status === 'delivered'
                        ? 'Delivered'
                        : order.status === 'refunded'
                          ? 'Refunded'
                          : 'Pending Token'}
                    </span>
                  </div>
                </div>

                {order.tokenOrPin && (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-3 py-2">
                    <div className="text-xs font-mono font-bold text-emerald-900 dark:text-emerald-200 break-all">
                      {t.billsTokenLabel}: {order.tokenOrPin}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyToken(order.orderId, order.tokenOrPin!)}
                      className="p-1.5 rounded-md hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 cursor-pointer shrink-0"
                      aria-label="Copy token"
                    >
                      {copiedOrderId === order.orderId ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
