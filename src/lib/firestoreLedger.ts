import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  LedgerCategory,
  LedgerEntrySource,
  LedgerPaymentMethod,
  LedgerStatus,
  LedgerTransactionItem,
} from '../types/social';

const VALID_CATEGORIES = new Set<LedgerCategory>([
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
]);

const VALID_STATUSES = new Set<LedgerStatus>([
  'success',
  'pending',
  'failed',
  'refunded',
  'recorded',
]);

const VALID_PAYMENT_METHODS = new Set<LedgerPaymentMethod>([
  'paystack',
  'wallet',
  'bank_transfer',
  'cash',
  'gateway',
  'expense',
]);

function cleanLedgerId(raw: string, prefix = 'MAN'): string {
  const sanitized = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  if (sanitized.length >= 4) return sanitized;
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function formatLedgerTimestamp(ts: unknown): { label: string; ms: number } {
  if (ts instanceof Timestamp) {
    const date = ts.toDate();
    return {
      ms: date.getTime(),
      label: date.toLocaleString('en-NG', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
  }
  return { label: 'Just now', ms: Date.now() };
}

export function subscribeAllLedgerTransactions(params: {
  isAdmin: boolean;
  onUpdate: (items: LedgerTransactionItem[]) => void;
  onError?: (err: unknown) => void;
}): () => void {
  const { isAdmin, onUpdate, onError } = params;
  if (!isAdmin) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, 'transactions'),
    orderBy('createdAt', 'desc'),
    limit(500),
  );

  return onSnapshot(
    q,
    (snap) => {
      const list: LedgerTransactionItem[] = snap.docs.map((d) => {
        const data = d.data();
        const created = formatLedgerTimestamp(data.createdAt);
        const updated = formatLedgerTimestamp(data.updatedAt);

        const rawCategory = String(data.category ?? 'Manual Income') as LedgerCategory;
        const category: LedgerCategory = VALID_CATEGORIES.has(rawCategory)
          ? rawCategory
          : 'Manual Income';

        const rawStatus = String(data.status ?? 'success') as LedgerStatus;
        const status: LedgerStatus = VALID_STATUSES.has(rawStatus)
          ? rawStatus
          : 'success';

        const rawMethod = String(data.paymentMethod ?? 'paystack') as LedgerPaymentMethod;
        const paymentMethod: LedgerPaymentMethod = VALID_PAYMENT_METHODS.has(rawMethod)
          ? rawMethod
          : 'paystack';

        const entrySource: LedgerEntrySource =
          data.entrySource === 'manual' ? 'manual' : 'auto';

        return {
          id: d.id,
          transactionId: String(data.transactionId ?? d.id),
          userId: String(data.userId ?? ''),
          category,
          customerName: String(data.customerName ?? 'Customer'),
          customerEmail: String(data.customerEmail ?? ''),
          details: String(data.details ?? ''),
          amountNgn: Math.max(0, Math.round(Number(data.amountNgn ?? 0))),
          profitNgn: Math.round(Number(data.profitNgn ?? 0)),
          status,
          reference: String(data.reference ?? d.id),
          paymentMethod,
          entrySource,
          createdBy: String(data.createdBy ?? ''),
          createdAt: created.label,
          createdAtMs: created.ms,
          updatedAtMs: updated.ms,
        };
      });
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list);
    },
    (error) => {
      const code = (error as { code?: string })?.code;
      if (code === 'permission-denied') {
        onUpdate([]);
        onError?.(error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, 'transactions');
      onError?.(error);
    },
  );
}

export async function createManualLedgerTransaction(params: {
  adminUid: string;
  userId?: string;
  category: LedgerCategory;
  customerName: string;
  customerEmail?: string;
  details: string;
  amountNgn: number;
  profitNgn: number;
  status: LedgerStatus;
  reference?: string;
  paymentMethod?: LedgerPaymentMethod;
}): Promise<string> {
  const safeAmount = Math.max(
    0,
    Math.min(100000000, Math.round(Number(params.amountNgn) || 0)),
  );
  const safeProfit = Math.max(
    -100000000,
    Math.min(
      100000000,
      Math.round(
        params.category === 'Manual Expense'
          ? -Math.abs(Number(params.profitNgn) || safeAmount)
          : Number(params.profitNgn) || 0,
      ),
    ),
  );
  const rawRef =
    params.reference?.trim() ||
    `MAN_${Date.now()}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const transactionId = cleanLedgerId(`MAN_${rawRef}`, 'MAN');

  const paymentMethod: LedgerPaymentMethod =
    params.paymentMethod && VALID_PAYMENT_METHODS.has(params.paymentMethod)
      ? params.paymentMethod
      : params.category === 'Manual Expense'
        ? 'expense'
        : 'bank_transfer';

  try {
    await setDoc(doc(db, 'transactions', transactionId), {
      transactionId,
      userId: cleanLedgerId(params.userId?.trim() || params.adminUid, 'USR'),
      category: params.category,
      customerName: params.customerName.trim().slice(0, 100) || 'Customer',
      customerEmail: (params.customerEmail || '').trim().slice(0, 254),
      details: params.details.trim().slice(0, 300) || params.category,
      amountNgn: safeAmount,
      profitNgn: safeProfit,
      status: params.status,
      reference: rawRef.slice(0, 128),
      paymentMethod,
      entrySource: 'manual',
      createdBy: params.adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return transactionId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `transactions/${transactionId}`);
  }
}

export async function updateLedgerTransaction(params: {
  transactionId: string;
  category: LedgerCategory;
  customerName: string;
  customerEmail: string;
  details: string;
  amountNgn: number;
  profitNgn: number;
  status: LedgerStatus;
  reference: string;
  paymentMethod: LedgerPaymentMethod;
}): Promise<void> {
  const safeAmount = Math.max(
    0,
    Math.min(100000000, Math.round(Number(params.amountNgn) || 0)),
  );
  const safeProfit = Math.max(
    -100000000,
    Math.min(
      100000000,
      Math.round(
        params.category === 'Manual Expense'
          ? -Math.abs(Number(params.profitNgn) || safeAmount)
          : Number(params.profitNgn) || 0,
      ),
    ),
  );
  try {
    await updateDoc(doc(db, 'transactions', params.transactionId), {
      category: params.category,
      customerName: params.customerName.trim().slice(0, 100) || 'Customer',
      customerEmail: params.customerEmail.trim().slice(0, 254),
      details: params.details.trim().slice(0, 300) || params.category,
      amountNgn: safeAmount,
      profitNgn: safeProfit,
      status: params.status,
      reference: params.reference.trim().slice(0, 128) || params.transactionId,
      paymentMethod: params.paymentMethod,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `transactions/${params.transactionId}`,
    );
  }
}

export async function deleteLedgerTransaction(
  transactionId: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'transactions', transactionId));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `transactions/${transactionId}`,
    );
  }
}
