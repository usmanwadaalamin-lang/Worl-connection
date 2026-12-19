import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Copy,
  Crown,
  Download,
  Edit3,
  Filter,
  Lock,
  Plus,
  Search,
  Sheet,
  Smartphone,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  createManualLedgerTransaction,
  deleteLedgerTransaction,
  subscribeAllLedgerTransactions,
  updateLedgerTransaction,
} from '../../lib/firestoreLedger';
import { Language } from '../../lib/i18n';
import {
  ChannelRoom,
  LedgerCategory,
  LedgerPaymentMethod,
  LedgerStatus,
  LedgerTransactionItem,
  UserProfile,
} from '../../types/social';
import { AdminPropIssueCard } from './AdminPropIssueCard';

interface AdminBusinessLedgerProps {
  isAdmin: boolean;
  adminUid: string;
  users: UserProfile[];
  channels: ChannelRoom[];
  lang: Language;
  onNotify: (msg: string) => void;
}

type DateFilterKey = 'all' | 'today' | 'week' | 'month';

const ALL_CATEGORIES: LedgerCategory[] = [
  'VIP Class',
  'Course',
  'Airtime',
  'Data',
  'Electricity',
  'Exam Pin',
  'Manual Income',
  'Manual Expense',
  'Services',
  'Wallet Top-up',
];

const ALL_STATUSES: LedgerStatus[] = [
  'success',
  'pending',
  'failed',
  'refunded',
  'recorded',
];

const VTU_CATEGORIES = new Set<LedgerCategory>([
  'Airtime',
  'Data',
  'Electricity',
  'Exam Pin',
]);

function formatNgn(amount: number, showSign = false): string {
  const rounded = Math.round(amount);
  const absFormatted = `₦${Math.abs(rounded).toLocaleString('en-NG')}`;
  if (rounded < 0) return `-${absFormatted}`;
  if (showSign && rounded > 0) return `+${absFormatted}`;
  return absFormatted;
}

function getDateWindowStarts(): {
  todayStartMs: number;
  weekStartMs: number;
  monthStartMs: number;
} {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayOfWeek = todayStart.getDay();
  const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const weekStart = new Date(todayStart);
  weekStart.setDate(todayStart.getDate() - mondayOffset);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  return {
    todayStartMs: todayStart.getTime(),
    weekStartMs: weekStart.getTime(),
    monthStartMs: monthStart.getTime(),
  };
}

function csvEscape(value: string | number): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function getCategoryStyle(category: LedgerCategory): string {
  switch (category) {
    case 'VIP Class':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60';
    case 'Course':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60';
    case 'Data':
    case 'Airtime':
      return 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60';
    case 'Electricity':
    case 'Exam Pin':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60';
    case 'Manual Income':
      return 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/60';
    case 'Manual Expense':
      return 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

function getStatusStyle(status: LedgerStatus): string {
  switch (status) {
    case 'success':
    case 'recorded':
      return 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/40 dark:border-emerald-800/60';
    case 'pending':
      return 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/40 dark:border-amber-800/60';
    case 'failed':
    case 'refunded':
      return 'text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-950/40 dark:border-rose-800/60';
  }
}

export const AdminBusinessLedger: React.FC<AdminBusinessLedgerProps> = ({
  isAdmin,
  adminUid,
  users,
  channels,
  lang,
  onNotify,
}) => {
  const isHa = lang === 'ha';
  const [transactions, setTransactions] = useState<LedgerTransactionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | LedgerCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | LedgerStatus>('all');
  const [dateFilter, setDateFilter] = useState<DateFilterKey>('all');
  const [copiedRefId, setCopiedRefId] = useState<string | null>(null);

  // Manual entry / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<LedgerTransactionItem | null>(null);
  const [formCategory, setFormCategory] = useState<LedgerCategory>('Manual Income');
  const [formCustomerId, setFormCustomerId] = useState('');
  const [formCustomerName, setFormCustomerName] = useState('');
  const [formCustomerEmail, setFormCustomerEmail] = useState('');
  const [formDetails, setFormDetails] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formProfit, setFormProfit] = useState('');
  const [formStatus, setFormStatus] = useState<LedgerStatus>('recorded');
  const [formReference, setFormReference] = useState('');
  const [formPaymentMethod, setFormPaymentMethod] =
    useState<LedgerPaymentMethod>('bank_transfer');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showPropIssue, setShowPropIssue] = useState(false);

  useEffect(() => {
    if (!isAdmin) {
      setTransactions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = subscribeAllLedgerTransactions({
      isAdmin,
      onUpdate: (items) => {
        setTransactions(items);
        setLoading(false);
      },
      onError: () => {
        setLoading(false);
      },
    });
    return () => unsub();
  }, [isAdmin]);

  const totalVipUsers = useMemo(() => {
    const vipSet = new Set<string>();
    for (const u of users) {
      if (u.isVip) vipSet.add(u.id);
    }
    for (const ch of channels) {
      if (ch.isVip && Array.isArray(ch.vipMemberIds)) {
        for (const id of ch.vipMemberIds) {
          if (id) vipSet.add(id);
        }
      }
    }
    return vipSet.size;
  }, [users, channels]);

  const metrics = useMemo(() => {
    const { todayStartMs, monthStartMs } = getDateWindowStarts();
    let todayRevenue = 0;
    let todayProfit = 0;
    let monthRevenue = 0;
    let monthProfit = 0;
    let allTimeRevenue = 0;
    let allTimeProfit = 0;
    let allTimeExpenses = 0;
    let totalVtuOrders = 0;
    let vtuProfit = 0;

    for (const tx of transactions) {
      const isCounted = tx.status === 'success' || tx.status === 'recorded';
      const isExpense = tx.category === 'Manual Expense';

      if (VTU_CATEGORIES.has(tx.category) && tx.status !== 'failed' && tx.status !== 'refunded') {
        totalVtuOrders += 1;
        vtuProfit += tx.profitNgn;
      }

      if (!isCounted) continue;

      if (isExpense) {
        allTimeExpenses += tx.amountNgn;
        allTimeProfit -= Math.abs(tx.profitNgn || tx.amountNgn);
        if (tx.createdAtMs >= monthStartMs) {
          monthProfit -= Math.abs(tx.profitNgn || tx.amountNgn);
        }
        if (tx.createdAtMs >= todayStartMs) {
          todayProfit -= Math.abs(tx.profitNgn || tx.amountNgn);
        }
        continue;
      }

      allTimeRevenue += tx.amountNgn;
      allTimeProfit += tx.profitNgn;
      if (tx.createdAtMs >= monthStartMs) {
        monthRevenue += tx.amountNgn;
        monthProfit += tx.profitNgn;
      }
      if (tx.createdAtMs >= todayStartMs) {
        todayRevenue += tx.amountNgn;
        todayProfit += tx.profitNgn;
      }
    }

    return {
      todayRevenue,
      todayProfit,
      monthRevenue,
      monthProfit,
      allTimeRevenue,
      allTimeProfit,
      allTimeExpenses,
      totalVtuOrders,
      vtuProfit,
    };
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    const { todayStartMs, weekStartMs, monthStartMs } = getDateWindowStarts();
    const q = searchQuery.trim().toLowerCase();

    return transactions.filter((tx) => {
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) {
        return false;
      }
      if (statusFilter !== 'all' && tx.status !== statusFilter) {
        return false;
      }
      if (dateFilter === 'today' && tx.createdAtMs < todayStartMs) {
        return false;
      }
      if (dateFilter === 'week' && tx.createdAtMs < weekStartMs) {
        return false;
      }
      if (dateFilter === 'month' && tx.createdAtMs < monthStartMs) {
        return false;
      }
      if (q) {
        const haystack =
          `${tx.customerName} ${tx.customerEmail} ${tx.reference} ${tx.details} ${tx.category}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, searchQuery, categoryFilter, statusFilter, dateFilter]);

  const filteredTotals = useMemo(() => {
    let grossIncome = 0;
    let expenses = 0;
    let netProfit = 0;
    for (const tx of filteredTransactions) {
      if (tx.status === 'failed' || tx.status === 'refunded') continue;
      if (tx.category === 'Manual Expense') {
        expenses += tx.amountNgn;
        netProfit -= Math.abs(tx.profitNgn || tx.amountNgn);
      } else {
        grossIncome += tx.amountNgn;
        netProfit += tx.profitNgn;
      }
    }
    return { grossIncome, expenses, netProfit };
  }, [filteredTransactions]);

  const openCreateModal = () => {
    setEditingTx(null);
    setFormCategory('Manual Income');
    setFormCustomerId('');
    setFormCustomerName('');
    setFormCustomerEmail('');
    setFormDetails('');
    setFormAmount('');
    setFormProfit('');
    setFormStatus('recorded');
    setFormReference(`BANK_${Date.now().toString().slice(-6)}`);
    setFormPaymentMethod('bank_transfer');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (tx: LedgerTransactionItem) => {
    setEditingTx(tx);
    setFormCategory(tx.category);
    setFormCustomerId(tx.userId);
    setFormCustomerName(tx.customerName);
    setFormCustomerEmail(tx.customerEmail);
    setFormDetails(tx.details);
    setFormAmount(String(tx.amountNgn));
    setFormProfit(String(Math.abs(tx.profitNgn)));
    setFormStatus(tx.status);
    setFormReference(tx.reference);
    setFormPaymentMethod(tx.paymentMethod);
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const parsedAmount = Math.round(Number(formAmount));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError(
        isHa
          ? 'Shigar da adadin kuɗi (₦) mai inganci.'
          : 'Enter a valid amount (₦) greater than 0.',
      );
      return;
    }
    if (!formCustomerName.trim()) {
      setFormError(
        isHa
          ? 'Shigar da sunan abokin ciniki ko mai karɓa.'
          : 'Enter a customer or payee name.',
      );
      return;
    }
    if (!formDetails.trim()) {
      setFormError(
        isHa
          ? 'Shigar da bayanin wannan cinikin.'
          : 'Enter a brief description/details for this entry.',
      );
      return;
    }

    const rawProfit =
      formProfit.trim() === '' ? parsedAmount : Math.round(Number(formProfit));
    const finalProfit =
      formCategory === 'Manual Expense'
        ? -Math.abs(Number.isFinite(rawProfit) ? rawProfit : parsedAmount)
        : Number.isFinite(rawProfit)
          ? rawProfit
          : parsedAmount;

    setSaving(true);
    try {
      if (editingTx) {
        await updateLedgerTransaction({
          transactionId: editingTx.transactionId,
          category: formCategory,
          customerName: formCustomerName,
          customerEmail: formCustomerEmail,
          details: formDetails,
          amountNgn: parsedAmount,
          profitNgn: finalProfit,
          status: formStatus,
          reference: formReference || editingTx.reference,
          paymentMethod: formPaymentMethod,
        });
        onNotify(
          isHa ? 'An sabunta bayanin ledger.' : 'Ledger entry updated.',
        );
      } else {
        await createManualLedgerTransaction({
          adminUid,
          userId: formCustomerId || undefined,
          category: formCategory,
          customerName: formCustomerName,
          customerEmail: formCustomerEmail,
          details: formDetails,
          amountNgn: parsedAmount,
          profitNgn: finalProfit,
          status: formStatus,
          reference: formReference,
          paymentMethod:
            formCategory === 'Manual Expense' ? 'expense' : formPaymentMethod,
        });
        onNotify(
          isHa ? 'An ƙara sabon shigarwa a ledger!' : 'Manual entry recorded!',
        );
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save ledger entry.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRow = async (transactionId: string) => {
    setDeletingId(transactionId);
    try {
      await deleteLedgerTransaction(transactionId);
      setConfirmDeleteId(null);
      onNotify(isHa ? 'An goge layin ledger.' : 'Ledger row deleted.');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not delete ledger row.',
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownloadCsv = () => {
    const headers = [
      'Date & Time',
      'Category',
      'Customer Name',
      'Customer Email',
      'Details',
      'Amount (NGN)',
      'Profit (NGN)',
      'Status',
      'Payment Method',
      'Source',
      'Reference',
    ];
    const rows = filteredTransactions.map((tx) => {
      const isoDate =
        tx.createdAtMs > 0
          ? new Date(tx.createdAtMs).toISOString().replace('T', ' ').slice(0, 19)
          : tx.createdAt;
      return [
        csvEscape(isoDate),
        csvEscape(tx.category),
        csvEscape(tx.customerName),
        csvEscape(tx.customerEmail),
        csvEscape(tx.details),
        csvEscape(tx.category === 'Manual Expense' ? -tx.amountNgn : tx.amountNgn),
        csvEscape(tx.profitNgn),
        csvEscape(tx.status),
        csvEscape(tx.paymentMethod),
        csvEscape(tx.entrySource),
        csvEscape(tx.reference),
      ].join(',');
    });

    const csvContent = `\uFEFF${headers.map(csvEscape).join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `usy-fx-business-ledger-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify(
      isHa
        ? `An sauke CSV (${filteredTransactions.length} layuka).`
        : `Downloaded CSV (${filteredTransactions.length} rows).`,
    );
  };

  const handleCopyRef = (id: string, reference: string) => {
    if (!navigator.clipboard?.writeText) return;
    navigator.clipboard
      .writeText(reference)
      .then(() => {
        setCopiedRefId(id);
        window.setTimeout(() => {
          setCopiedRefId((prev) => (prev === id ? null : prev));
        }, 1600);
      })
      .catch(() => {});
  };

  if (!isAdmin) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center max-w-lg mx-auto my-8">
        <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto mb-3">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          {isHa ? 'Wurin Admin Kaɗai' : 'Admin Access Only'}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          {isHa
            ? 'Wannan littafin kuɗin kamfani na masu gudanarwa ne kawai.'
            : 'This private business ledger & analytics workspace is restricted to authorized administrators.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3.5 sm:px-5">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Sheet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                {isHa
                  ? 'Littafin Kuɗin Kasuwanci (Admin Ledger)'
                  : 'Admin Business Ledger & Analytics'}
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60">
                <Lock className="w-3 h-3" />
                {isHa ? 'Sirrin Admin' : 'Admin Only'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isHa
                ? 'Yana rubuta duk biyan Paystack, VTU Data/Kati, Wuta, da shigarwar banki kai tsaye.'
                : 'Auto-synced with Paystack checkouts, VTU Data/Airtime/Bills orders, plus manual transfers & expenses.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={filteredTransactions.length === 0}
            className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/80 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span>{isHa ? 'Sauke CSV' : 'Download CSV'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPropIssue((prev) => !prev)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer border ${
              showPropIssue
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-emerald-700 dark:border-emerald-700'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/80'
            }`}
          >
            <Crown className="w-4 h-4 text-amber-500" />
            <span>{isHa ? 'Samar da Prop Account' : 'Issue Prop Account'}</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{isHa ? '+ Ƙara Shigarwa' : '+ Add Manual Entry'}</span>
          </button>
        </div>
      </div>

      {showPropIssue && (
        <AdminPropIssueCard
          adminUid={adminUid}
          language={lang}
          onShowToast={onNotify}
        />
      )}

      {/* Top 5 KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{isHa ? 'Kuɗin Yau' : "Today's Revenue"}</span>
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight">
            {formatNgn(metrics.todayRevenue)}
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {isHa ? 'Riba:' : 'Net Profit:'}{' '}
            <span
              className={
                metrics.todayProfit >= 0
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-rose-600 dark:text-rose-400 font-semibold'
              }
            >
              {formatNgn(metrics.todayProfit, true)}
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{isHa ? 'Kuɗin Wannan Watan' : "This Month's Revenue"}</span>
            <Calendar className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight">
            {formatNgn(metrics.monthRevenue)}
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {isHa ? 'Riba:' : 'Net Profit:'}{' '}
            <span
              className={
                metrics.monthProfit >= 0
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-rose-600 dark:text-rose-400 font-semibold'
              }
            >
              {formatNgn(metrics.monthProfit, true)}
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{isHa ? 'Jimillar Duka Lokaci' : 'All-Time Revenue'}</span>
            <Wallet className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight">
            {formatNgn(metrics.allTimeRevenue)}
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {isHa ? 'Riba:' : 'Net Profit:'}{' '}
            <span
              className={
                metrics.allTimeProfit >= 0
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-rose-600 dark:text-rose-400 font-semibold'
              }
            >
              {formatNgn(metrics.allTimeProfit, true)}
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{isHa ? 'Jimillar VIP' : 'Total VIP Users'}</span>
            <Crown className="w-4 h-4 text-amber-500 shrink-0" />
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight">
            {totalVipUsers.toLocaleString('en-NG')}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {isHa ? 'Mambobin VIP & Academy' : 'Active VIP & Academy members'}
          </p>
        </div>

        <div className="col-span-2 md:col-span-1 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{isHa ? 'Jimillar Ododin VTU' : 'Total VTU Orders'}</span>
            <Smartphone className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight">
            {metrics.totalVtuOrders.toLocaleString('en-NG')}
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {isHa ? 'Ribar VTU:' : 'VTU Profit:'}{' '}
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              {formatNgn(metrics.vtuProfit, true)}
            </span>
          </p>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isHa
                  ? 'Nemi sunan abokin ciniki, email, ko reference...'
                  : 'Search customer name, email, details, or reference...'
              }
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Filter className="w-3.5 h-3.5" />
            </div>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'all' | LedgerCategory)
              }
              className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              <option value="all">
                {isHa ? 'Duk Nau’oi (Categories)' : 'All Categories'}
              </option>
              {ALL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | LedgerStatus)
              }
              className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              <option value="all">
                {isHa ? 'Duk Hali (Status)' : 'All Statuses'}
              </option>
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st.charAt(0).toUpperCase() + st.slice(1)}
                </option>
              ))}
            </select>

            <div
              role="group"
              aria-label="Date range filter"
              className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 p-0.5"
            >
              {(
                [
                  { id: 'all', en: 'All', ha: 'Duka' },
                  { id: 'today', en: 'Today', ha: 'Yau' },
                  { id: 'week', en: 'This Week', ha: 'Mako' },
                  { id: 'month', en: 'This Month', ha: 'Wata' },
                ] as const
              ).map((item) => {
                const active = dateFilter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDateFilter(item.id)}
                    className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {isHa ? item.ha : item.en}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Spreadsheet-Style Table */}
      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left min-w-[980px]">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3 whitespace-nowrap border-r border-slate-200/70 dark:border-slate-800">
                  {isHa ? 'Kwanan Wata' : 'Date & Time'}
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap border-r border-slate-200/70 dark:border-slate-800">
                  {isHa ? 'Nau’i' : 'Category'}
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap border-r border-slate-200/70 dark:border-slate-800">
                  {isHa ? 'Abokin Ciniki' : 'Customer Name / Email'}
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap border-r border-slate-200/70 dark:border-slate-800">
                  {isHa ? 'Bayani' : 'Details'}
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right border-r border-slate-200/70 dark:border-slate-800">
                  {isHa ? 'Kuɗi (₦)' : 'Amount (₦)'}
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right border-r border-slate-200/70 dark:border-slate-800">
                  {isHa ? 'Riba (₦)' : 'Profit (₦)'}
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap border-r border-slate-200/70 dark:border-slate-800">
                  {isHa ? 'Hali' : 'Status'}
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap border-r border-slate-200/70 dark:border-slate-800">
                  Reference
                </th>
                <th className="py-2.5 px-2.5 whitespace-nowrap text-center">
                  {isHa ? 'Gyara' : 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {loading ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-10 text-center text-slate-500 dark:text-slate-400"
                  >
                    {isHa
                      ? 'Ana loda bayanan kasuwanci...'
                      : 'Loading ledger entries...'}
                  </td>
                </tr>
              ) : filteredTransactions.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-10 text-center text-slate-500 dark:text-slate-400"
                  >
                    {transactions.length === 0
                      ? isHa
                        ? 'Babu ciniki a ledger tukuna. Duk biyan Paystack, VTU, da shigarwar hannu za su bayyana a nan.'
                        : 'No transactions logged yet. Completed Paystack payments, VTU orders, and manual entries will appear here automatically.'
                      : isHa
                        ? 'Babu layin da ya dace da neman da ka yi.'
                        : 'No transactions match your current search or filters.'}
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((tx) => {
                  const isExpense = tx.category === 'Manual Expense';
                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300 tabular-nums border-r border-slate-100 dark:border-slate-800/70">
                        {tx.createdAt}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap border-r border-slate-100 dark:border-slate-800/70">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getCategoryStyle(
                            tx.category,
                          )}`}
                        >
                          {tx.category}
                        </span>
                      </td>
                      <td className="py-2 px-3 border-r border-slate-100 dark:border-slate-800/70 max-w-[200px]">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {tx.customerName}
                        </p>
                        {tx.customerEmail && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {tx.customerEmail}
                          </p>
                        )}
                      </td>
                      <td className="py-2 px-3 text-slate-700 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800/70 max-w-[260px]">
                        <p className="truncate" title={tx.details}>
                          {tx.details}
                        </p>
                      </td>
                      <td
                        className={`py-2 px-3 whitespace-nowrap text-right font-semibold tabular-nums border-r border-slate-100 dark:border-slate-800/70 ${
                          isExpense
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {isExpense
                          ? formatNgn(-tx.amountNgn)
                          : formatNgn(tx.amountNgn)}
                      </td>
                      <td
                        className={`py-2 px-3 whitespace-nowrap text-right font-semibold tabular-nums border-r border-slate-100 dark:border-slate-800/70 ${
                          tx.profitNgn > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : tx.profitNgn < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {formatNgn(tx.profitNgn, true)}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap border-r border-slate-100 dark:border-slate-800/70">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border capitalize ${getStatusStyle(
                            tx.status,
                          )}`}
                        >
                          {tx.status}
                        </span>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap border-r border-slate-100 dark:border-slate-800/70">
                        <div className="inline-flex items-center gap-1.5 max-w-[160px]">
                          <span
                            className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate"
                            title={tx.reference}
                          >
                            {tx.reference}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyRef(tx.id, tx.reference)}
                            aria-label="Copy reference"
                            title="Copy reference"
                            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                          >
                            {copiedRefId === tx.id ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap text-center">
                        {confirmDeleteId === tx.transactionId ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={deletingId === tx.transactionId}
                              onClick={() => void handleDeleteRow(tx.transactionId)}
                              className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700"
                            >
                              {isHa ? 'Tabbatar' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px]"
                            >
                              {isHa ? 'A’a' : 'No'}
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(tx)}
                              aria-label="Edit entry"
                              title="Edit entry"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(tx.transactionId)}
                              aria-label="Delete entry"
                              title="Delete entry"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredTransactions.length > 0 && (
              <tfoot>
                <tr className="bg-slate-50 dark:bg-slate-800/90 border-t border-slate-200 dark:border-slate-800 text-xs font-bold">
                  <td
                    colSpan={4}
                    className="py-2.5 px-3 text-slate-600 dark:text-slate-300 border-r border-slate-200/70 dark:border-slate-800"
                  >
                    {isHa
                      ? `Jimilla (${filteredTransactions.length} layuka)`
                      : `Filtered Totals (${filteredTransactions.length} rows)`}
                    {filteredTotals.expenses > 0 && (
                      <span className="ml-2 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                        · {isHa ? 'Kashewa:' : 'Expenses:'}{' '}
                        {formatNgn(filteredTotals.expenses)}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-slate-900 dark:text-slate-100 border-r border-slate-200/70 dark:border-slate-800">
                    {formatNgn(filteredTotals.grossIncome)}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right tabular-nums border-r border-slate-200/70 dark:border-slate-800 ${
                      filteredTotals.netProfit >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatNgn(filteredTotals.netProfit, true)}
                  </td>
                  <td colSpan={3} className="py-2.5 px-3" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Add / Edit Manual Entry Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[75] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {editingTx
                    ? isHa
                      ? 'Gyara Bayanin Ledger'
                      : 'Edit Ledger Entry'
                    : isHa
                      ? 'Ƙara Sabon Shigarwa (Manual Entry)'
                      : 'Add Manual Ledger Entry'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isHa
                    ? 'Rubuta kuɗin tura banki kai tsaye ko kuɗin kashewar kamfani.'
                    : 'Record direct bank transfers, cash payments, or company expenses.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEntry} className="p-5 space-y-3.5">
              {formError && (
                <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isHa ? 'Nau’in Ciniki' : 'Category'}
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => {
                      const next = e.target.value as LedgerCategory;
                      setFormCategory(next);
                      if (next === 'Manual Expense') {
                        setFormPaymentMethod('expense');
                        setFormStatus('recorded');
                      } else if (formPaymentMethod === 'expense') {
                        setFormPaymentMethod('bank_transfer');
                      }
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {ALL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isHa ? 'Hali (Status)' : 'Status'}
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) =>
                      setFormStatus(e.target.value as LedgerStatus)
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {ALL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st.charAt(0).toUpperCase() + st.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!editingTx && users.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isHa
                      ? 'Zaɓi Memba (Ba dole ba)'
                      : 'Link App User (Optional)'}
                  </label>
                  <select
                    value={formCustomerId}
                    onChange={(e) => {
                      const uid = e.target.value;
                      setFormCustomerId(uid);
                      const picked = users.find((u) => u.id === uid);
                      if (picked) {
                        setFormCustomerName(picked.name);
                      }
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="">
                      {isHa ? '-- Rubuta suna da hannu --' : '-- Enter name manually --'}
                    </option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.handle})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {formCategory === 'Manual Expense'
                      ? isHa
                        ? 'Wanda Aka Biya (Payee)'
                        : 'Vendor / Payee'
                      : isHa
                        ? 'Sunan Abokin Ciniki'
                        : 'Customer Name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formCustomerName}
                    onChange={(e) => setFormCustomerName(e.target.value)}
                    placeholder={
                      formCategory === 'Manual Expense'
                        ? 'e.g. Server Hosting / Staff'
                        : 'e.g. Musa Ibrahim'
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isHa ? 'Imel / Lambar Waya (Ba dole ba)' : 'Email / Contact (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={formCustomerEmail}
                    onChange={(e) => setFormCustomerEmail(e.target.value)}
                    placeholder="customer@email.com"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {isHa ? 'Bayani (Details)' : 'Details'}
                </label>
                <input
                  type="text"
                  required
                  value={formDetails}
                  onChange={(e) => setFormDetails(e.target.value)}
                  placeholder={
                    formCategory === 'Manual Expense'
                      ? 'e.g. Monthly internet & marketing ad spend'
                      : 'e.g. Direct OPay transfer for VIP Signals Class'
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isHa ? 'Kuɗi (₦)' : 'Amount (₦)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    placeholder="5000"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {formCategory === 'Manual Expense'
                      ? isHa
                        ? 'Tasirin Kashewa (₦)'
                        : 'Expense Cost (₦)'
                      : isHa
                        ? 'Riba (₦)'
                        : 'Profit (₦)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formProfit}
                    onChange={(e) => setFormProfit(e.target.value)}
                    placeholder={formAmount || '5000'}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isHa ? 'Hanyar Biya' : 'Method'}
                  </label>
                  <select
                    value={formPaymentMethod}
                    onChange={(e) =>
                      setFormPaymentMethod(e.target.value as LedgerPaymentMethod)
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cash">Cash</option>
                    <option value="paystack">Paystack</option>
                    <option value="wallet">Wallet</option>
                    <option value="gateway">VTU Gateway</option>
                    <option value="expense">Expense</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Reference
                </label>
                <input
                  type="text"
                  value={formReference}
                  onChange={(e) => setFormReference(e.target.value)}
                  placeholder="OPAY_REF_12345"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {isHa ? 'Soke' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold"
                >
                  {saving
                    ? isHa
                      ? 'Ana ajiyewa...'
                      : 'Saving...'
                    : editingTx
                      ? isHa
                        ? 'Ajiye Gyara'
                        : 'Save Changes'
                      : isHa
                        ? 'Ajiye a Ledger'
                        : 'Save Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
