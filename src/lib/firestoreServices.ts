import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  Transaction,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isTransientOfflineError,
  OperationType,
  retryOnOffline,
} from './firebase';
import {
  BillCategory,
  BillOrderItem,
  CourseCategory,
  CourseEnrollmentItem,
  CourseItem,
  CourseLessonItem,
  EscrowOrderItem,
  MarketplaceCategory,
  MarketplaceListingItem,
  ProAiPassItem,
  VerifiedBadgeItem,
  VerifiedBadgePlanId,
} from '../types/social';

function formatTs(val: unknown): { label: string; ms: number } {
  if (val && typeof (val as { toMillis?: unknown }).toMillis === 'function') {
    const ms = (val as { toMillis: () => number }).toMillis();
    return {
      label: new Date(ms).toLocaleDateString('en-NG', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      ms,
    };
  }
  return { label: 'Just now', ms: Date.now() };
}

function cleanId(raw: string, prefix: string): string {
  const trimmed = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  if (trimmed.length >= 4) return trimmed;
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export async function applyAtomicServicePayment(params: {
  tx: Transaction;
  userId: string;
  serviceKey: 'bills' | 'pro_ai' | 'escrow' | 'verified' | 'course';
  targetId: string;
  amountNgn: number;
  paymentMethod: 'wallet' | 'paystack';
  paystackReference?: string;
  planName: string;
}): Promise<string> {
  const safeAmount = Math.max(100, Math.round(params.amountNgn));
  if (params.paymentMethod === 'paystack') {
    const payRef = cleanId(params.paystackReference || '', `WC_${params.serviceKey.toUpperCase()}`);
    const servicePayRef = doc(db, 'servicePayments', payRef);
    params.tx.set(servicePayRef, {
      reference: payRef,
      userId: params.userId,
      serviceType: params.serviceKey,
      targetId: cleanId(params.targetId, params.serviceKey),
      amountNgn: safeAmount,
      currency: 'NGN',
      status: 'success',
      createdAt: serverTimestamp(),
    });
    return payRef;
  }

  const walletRef = doc(db, 'dataWallets', params.userId);
  const walletSnap = await params.tx.get(walletRef);
  if (!walletSnap.exists()) {
    throw new Error('Your wallet balance is ₦0. Please fund your wallet first.');
  }
  const prev = walletSnap.data();
  const prevBalance = Math.max(0, Math.round(Number(prev.balanceNgn ?? 0)));
  const prevFunded = Math.max(0, Math.round(Number(prev.totalFundedNgn ?? 0)));
  const prevSpent = Math.max(0, Math.round(Number(prev.totalSpentNgn ?? 0)));
  if (prevBalance < safeAmount) {
    throw new Error(
      `Insufficient wallet balance (₦${prevBalance.toLocaleString('en-NG')} available, ₦${safeAmount.toLocaleString('en-NG')} required).`,
    );
  }

  const txId = cleanId(
    `WC_${params.serviceKey.toUpperCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    'WC_SVC',
  );
  const dataTxRef = doc(db, 'dataTransactions', txId);

  params.tx.set(dataTxRef, {
    reference: txId,
    userId: params.userId,
    type: 'purchase',
    networkId: params.serviceKey,
    networkName: params.serviceKey.toUpperCase().slice(0, 20),
    planId: cleanId(params.targetId, params.serviceKey).slice(0, 64),
    planName: params.planName.slice(0, 100),
    validity: 'Service Payment',
    phone: '',
    amountNgn: safeAmount,
    paymentMethod: 'wallet',
    status: 'success',
    note: params.planName.slice(0, 240),
    createdAt: serverTimestamp(),
  });

  params.tx.update(walletRef, {
    balanceNgn: prevBalance - safeAmount,
    totalFundedNgn: prevFunded,
    totalSpentNgn: prevSpent + safeAmount,
    lastTransactionId: txId,
    updatedAt: serverTimestamp(),
  });

  return txId;
}

export async function recordPaystackServicePayment(params: {
  userId: string;
  serviceType: 'bills' | 'pro_ai' | 'escrow' | 'verified' | 'course';
  targetId: string;
  amountNgn: number;
  paystackReference: string;
}): Promise<string> {
  const payRef = cleanId(
    params.paystackReference,
    `WC_${params.serviceType.toUpperCase()}`,
  );
  const servicePayRef = doc(db, 'servicePayments', payRef);
  const safeAmount = Math.max(100, Math.round(params.amountNgn));
  try {
    await setDoc(servicePayRef, {
      reference: payRef,
      userId: params.userId,
      serviceType: params.serviceType,
      targetId: cleanId(params.targetId, params.serviceType),
      amountNgn: safeAmount,
      currency: 'NGN',
      status: 'success',
      createdAt: serverTimestamp(),
    });
    return payRef;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `servicePayments/${payRef}`);
  }
}

// ============================================================================
// 1. BILLS & UTILITIES
// ============================================================================

export function subscribeUserBillOrders(
  userId: string,
  onUpdate: (orders: BillOrderItem[]) => void,
): () => void {
  const q = query(collection(db, 'billOrders'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const items: BillOrderItem[] = snap.docs.map((d) => mapBillOrderDoc(d.id, d.data()));
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(items.slice(0, 40));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'billOrders'),
  );
}

export function subscribeAdminPendingBillOrders(
  isAdmin: boolean,
  onUpdate: (orders: BillOrderItem[]) => void,
): () => void {
  if (!isAdmin) {
    onUpdate([]);
    return () => {};
  }
  const q = query(collection(db, 'billOrders'), where('status', '==', 'pending'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => mapBillOrderDoc(d.id, d.data()));
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'billOrders'),
  );
}

function mapBillOrderDoc(id: string, data: Record<string, unknown>): BillOrderItem {
  const { label, ms } = formatTs(data.createdAt);
  return {
    id,
    orderId: String(data.orderId ?? id),
    userId: String(data.userId ?? ''),
    userName: String(data.userName ?? 'Member'),
    category: (data.category as BillCategory) || 'electricity',
    providerId: String(data.providerId ?? ''),
    providerName: String(data.providerName ?? ''),
    accountRef: String(data.accountRef ?? ''),
    customerName: typeof data.customerName === 'string' ? data.customerName : undefined,
    packageName: String(data.packageName ?? ''),
    amountNgn: Math.round(Number(data.amountNgn ?? 0)),
    feeNgn: Math.round(Number(data.feeNgn ?? 0)),
    totalNgn: Math.round(Number(data.totalNgn ?? 0)),
    paymentMethod: data.paymentMethod === 'paystack' ? 'paystack' : 'wallet',
    paymentRef: String(data.paymentRef ?? ''),
    tokenOrPin: typeof data.tokenOrPin === 'string' ? data.tokenOrPin : undefined,
    status:
      data.status === 'delivered'
        ? 'delivered'
        : data.status === 'refunded'
          ? 'refunded'
          : 'pending',
    note: typeof data.note === 'string' ? data.note : undefined,
    fulfilledBy: typeof data.fulfilledBy === 'string' ? data.fulfilledBy : undefined,
    createdAt: label,
    createdAtMs: ms,
  };
}

export async function createPaidBillOrder(params: {
  orderId: string;
  userId: string;
  userName: string;
  category: BillCategory;
  providerId: string;
  providerName: string;
  accountRef: string;
  customerName?: string;
  packageName: string;
  amountNgn: number;
  feeNgn: number;
  paymentMethod: 'wallet' | 'paystack';
  paystackReference?: string;
  tokenOrPin?: string;
  status: 'pending' | 'delivered';
  existingWalletTxRef?: string;
}): Promise<string> {
  const safeOrderId = cleanId(params.orderId, 'BILL');
  const orderRef = doc(db, 'billOrders', safeOrderId);
  const totalNgn = Math.round(params.amountNgn) + Math.round(params.feeNgn);

  try {
    await runTransaction(db, async (tx) => {
      let paymentRef = params.existingWalletTxRef || '';
      if (!paymentRef) {
        paymentRef = await applyAtomicServicePayment({
          tx,
          userId: params.userId,
          serviceKey: 'bills',
          targetId: safeOrderId,
          amountNgn: totalNgn,
          paymentMethod: params.paymentMethod,
          paystackReference: params.paystackReference,
          planName: `${params.providerName} · ${params.packageName}`,
        });
      } else if (params.paymentMethod === 'wallet') {
        const dataTxRef = doc(db, 'dataTransactions', paymentRef);
        tx.update(dataTxRef, {
          status: 'success',
          note: `${params.providerName} (${params.accountRef})`.slice(0, 240),
        });
      }

      const payload: Record<string, unknown> = {
        orderId: safeOrderId,
        userId: params.userId,
        userName: params.userName.trim().slice(0, 80) || 'Member',
        category: params.category,
        providerId: params.providerId.slice(0, 40),
        providerName: params.providerName.slice(0, 80),
        accountRef: params.accountRef.trim().slice(0, 40),
        packageName: params.packageName.slice(0, 100),
        amountNgn: Math.round(params.amountNgn),
        feeNgn: Math.round(params.feeNgn),
        totalNgn,
        paymentMethod: params.paymentMethod,
        paymentRef,
        status: params.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (params.customerName?.trim()) {
        payload.customerName = params.customerName.trim().slice(0, 100);
      }
      if (params.tokenOrPin?.trim()) {
        payload.tokenOrPin = params.tokenOrPin.trim().slice(0, 160);
      }
      tx.set(orderRef, payload);
    });

    return safeOrderId;
  } catch (err) {
    if (err instanceof Error && /wallet balance|insufficient/i.test(err.message)) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `billOrders/${safeOrderId}`);
  }
}

export async function adminDeliverBillOrder(params: {
  orderId: string;
  adminId: string;
  tokenOrPin: string;
  note?: string;
}): Promise<void> {
  const orderRef = doc(db, 'billOrders', params.orderId);
  try {
    const updateData: Record<string, unknown> = {
      status: 'delivered',
      tokenOrPin: params.tokenOrPin.trim().slice(0, 160),
      fulfilledBy: params.adminId,
      updatedAt: serverTimestamp(),
    };
    if (params.note?.trim()) {
      updateData.note = params.note.trim().slice(0, 240);
    }
    await updateDoc(orderRef, updateData);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `billOrders/${params.orderId}`);
  }
}

export async function adminRefundBillOrder(params: {
  orderId: string;
  adminId: string;
  reason?: string;
}): Promise<void> {
  const orderRef = doc(db, 'billOrders', params.orderId);
  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('Order not found.');
      const order = orderSnap.data();
      if (order.status !== 'pending') {
        throw new Error('Only pending bill orders can be refunded.');
      }

      if (order.paymentMethod === 'wallet') {
        const walletRef = doc(db, 'dataWallets', String(order.userId));
        const walletSnap = await tx.get(walletRef);
        if (walletSnap.exists()) {
          const prev = walletSnap.data();
          const refundAmt = Math.round(Number(order.totalNgn ?? 0));
          tx.update(walletRef, {
            balanceNgn: Math.max(0, Math.round(Number(prev.balanceNgn ?? 0)) + refundAmt),
            totalFundedNgn: Math.max(0, Math.round(Number(prev.totalFundedNgn ?? 0))),
            totalSpentNgn: Math.max(0, Math.round(Number(prev.totalSpentNgn ?? 0)) - refundAmt),
            lastTransactionId: params.orderId,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(orderRef, {
        status: 'refunded',
        fulfilledBy: params.adminId,
        note: (params.reason?.trim() || 'Refunded to wallet by Admin').slice(0, 240),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `billOrders/${params.orderId}`);
  }
}

// ============================================================================
// 2. PRO AI PASS (30 DAYS)
// ============================================================================

export function subscribeUserProAiPass(
  userId: string,
  onUpdate: (pass: ProAiPassItem | null) => void,
): () => void {
  const passRef = doc(db, 'proAiPasses', userId);
  return onSnapshot(
    passRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const data = snap.data();
      const expTs = data.expiresAt as { toMillis?: () => number } | undefined;
      const expMs = typeof expTs?.toMillis === 'function' ? expTs.toMillis() : 0;
      if (!expMs || expMs <= Date.now()) {
        onUpdate(null);
        return;
      }
      onUpdate({
        userId,
        planId: 'monthly',
        paymentMethod: data.paymentMethod === 'paystack' ? 'paystack' : 'wallet',
        lastPaymentRef: String(data.lastPaymentRef ?? ''),
        expiresAtMs: expMs,
        expiresAt: new Date(expMs).toLocaleDateString('en-NG', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        }),
      });
    },
    (err) => handleFirestoreError(err, OperationType.GET, `proAiPasses/${userId}`),
  );
}

export async function activateProAiMonthlyPass(params: {
  userId: string;
  paymentMethod: 'wallet' | 'paystack';
  paystackReference?: string;
}): Promise<void> {
  const passRef = doc(db, 'proAiPasses', params.userId);
  const priceNgn = 1500;
  try {
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(passRef);
      const paymentRef = await applyAtomicServicePayment({
        tx,
        userId: params.userId,
        serviceKey: 'pro_ai',
        targetId: params.userId,
        amountNgn: priceNgn,
        paymentMethod: params.paymentMethod,
        paystackReference: params.paystackReference,
        planName: 'Pro AI 30-Day Unlimited Pass',
      });

      const baseMs =
        existingSnap.exists() &&
        typeof existingSnap.data().expiresAt?.toMillis === 'function' &&
        existingSnap.data().expiresAt.toMillis() > Date.now()
          ? existingSnap.data().expiresAt.toMillis()
          : Date.now();
      const nextExp = Timestamp.fromMillis(baseMs + 30 * 24 * 60 * 60 * 1000);

      if (existingSnap.exists()) {
        tx.update(passRef, {
          planId: 'monthly',
          paymentMethod: params.paymentMethod,
          lastPaymentRef: paymentRef,
          expiresAt: nextExp,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(passRef, {
          userId: params.userId,
          planId: 'monthly',
          paymentMethod: params.paymentMethod,
          lastPaymentRef: paymentRef,
          expiresAt: nextExp,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    if (err instanceof Error && /wallet balance|insufficient/i.test(err.message)) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `proAiPasses/${params.userId}`);
  }
}

// ============================================================================
// 3. VERIFIED BLUE BADGE
// ============================================================================

export function subscribeActiveVerifiedBadges(
  onUpdate: (verifiedMap: Record<string, VerifiedBadgeItem>) => void,
): () => void {
  const q = query(collection(db, 'verifiedBadges'), where('status', '==', 'active'));
  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      const next: Record<string, VerifiedBadgeItem> = {};
      snap.docs.forEach((d) => {
        const data = d.data();
        const expMs =
          typeof data.expiresAt?.toMillis === 'function'
            ? data.expiresAt.toMillis()
            : 0;
        if (expMs > now) {
          next[d.id] = {
            userId: d.id,
            planId: data.planId === 'annual' ? 'annual' : 'monthly',
            status: 'active',
            expiresAtMs: expMs,
            expiresAt: new Date(expMs).toLocaleDateString('en-NG', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            }),
          };
        }
      });
      onUpdate(next);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'verifiedBadges'),
  );
}

export async function activateVerifiedBadgeSubscription(params: {
  userId: string;
  planId: VerifiedBadgePlanId;
  paymentMethod: 'wallet' | 'paystack';
  paystackReference?: string;
}): Promise<void> {
  const badgeRef = doc(db, 'verifiedBadges', params.userId);
  const priceNgn = params.planId === 'annual' ? 10000 : 1000;
  const days = params.planId === 'annual' ? 365 : 30;
  try {
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(badgeRef);
      const paymentRef = await applyAtomicServicePayment({
        tx,
        userId: params.userId,
        serviceKey: 'verified',
        targetId: params.userId,
        amountNgn: priceNgn,
        paymentMethod: params.paymentMethod,
        paystackReference: params.paystackReference,
        planName:
          params.planId === 'annual'
            ? 'Verified Blue Badge (Annual)'
            : 'Verified Blue Badge (Monthly)',
      });

      const baseMs =
        existingSnap.exists() &&
        typeof existingSnap.data().expiresAt?.toMillis === 'function' &&
        existingSnap.data().expiresAt.toMillis() > Date.now()
          ? existingSnap.data().expiresAt.toMillis()
          : Date.now();
      const nextExp = Timestamp.fromMillis(baseMs + days * 24 * 60 * 60 * 1000);

      if (existingSnap.exists()) {
        tx.update(badgeRef, {
          planId: params.planId,
          paymentMethod: params.paymentMethod,
          lastPaymentRef: paymentRef,
          status: 'active',
          expiresAt: nextExp,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(badgeRef, {
          userId: params.userId,
          planId: params.planId,
          paymentMethod: params.paymentMethod,
          lastPaymentRef: paymentRef,
          status: 'active',
          expiresAt: nextExp,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    if (err instanceof Error && /wallet balance|insufficient/i.test(err.message)) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `verifiedBadges/${params.userId}`);
  }
}

// ============================================================================
// 4. ESCROW MARKETPLACE
// ============================================================================

export function subscribeMarketplaceListings(
  onUpdate: (listings: MarketplaceListingItem[]) => void,
): () => void {
  const q = query(
    collection(db, 'marketplaceListings'),
    where('status', 'in', ['active', 'sold']),
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: MarketplaceListingItem[] = snap.docs.map((d) => {
        const data = d.data();
        const { label, ms } = formatTs(data.createdAt);
        return {
          id: d.id,
          listingId: String(data.listingId ?? d.id),
          sellerId: String(data.sellerId ?? ''),
          sellerName: String(data.sellerName ?? 'Seller'),
          sellerHandle: String(data.sellerHandle ?? '@member'),
          title: String(data.title ?? ''),
          description: String(data.description ?? ''),
          category: (data.category as MarketplaceCategory) || 'other',
          priceNgn: Math.round(Number(data.priceNgn ?? 100)),
          location: String(data.location ?? 'Nigeria'),
          imageUrl: typeof data.imageUrl === 'string' && data.imageUrl ? data.imageUrl : undefined,
          status:
            data.status === 'sold'
              ? 'sold'
              : data.status === 'paused'
                ? 'paused'
                : 'active',
          createdAt: label,
          createdAtMs: ms,
        };
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'marketplaceListings'),
  );
}

export async function createMarketplaceListing(params: {
  sellerId: string;
  sellerName: string;
  sellerHandle: string;
  title: string;
  description: string;
  category: MarketplaceCategory;
  priceNgn: number;
  location: string;
  imageUrl?: string;
}): Promise<string> {
  const listingRef = doc(collection(db, 'marketplaceListings'));
  const safeId = cleanId(listingRef.id, 'MKT');
  const docRef = doc(db, 'marketplaceListings', safeId);
  try {
    const payload: Record<string, unknown> = {
      listingId: safeId,
      sellerId: params.sellerId,
      sellerName: params.sellerName.trim().slice(0, 80) || 'Seller',
      sellerHandle: /^@[a-zA-Z0-9_]+$/.test(params.sellerHandle)
        ? params.sellerHandle
        : '@member',
      title: params.title.trim().slice(0, 100),
      description: params.description.trim().slice(0, 1000),
      category: params.category,
      priceNgn: Math.max(100, Math.round(params.priceNgn)),
      location: params.location.trim().slice(0, 80) || 'Nigeria',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.imageUrl && params.imageUrl.length <= 160000) {
      payload.imageUrl = params.imageUrl;
    }
    await setDoc(docRef, payload);
    return safeId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `marketplaceListings/${safeId}`);
  }
}

export async function deleteMarketplaceListing(listingId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'marketplaceListings', listingId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `marketplaceListings/${listingId}`);
  }
}

export function subscribeUserEscrowOrders(
  userId: string,
  isAdmin: boolean,
  onUpdate: (orders: EscrowOrderItem[]) => void,
): () => void {
  if (isAdmin) {
    return onSnapshot(
      collection(db, 'escrowOrders'),
      (snap) => {
        const items = snap.docs.map((d) => mapEscrowOrderDoc(d.id, d.data()));
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        onUpdate(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'escrowOrders'),
    );
  }

  let buyerOrders: EscrowOrderItem[] = [];
  let sellerOrders: EscrowOrderItem[] = [];
  const emit = () => {
    const map = new Map<string, EscrowOrderItem>();
    [...buyerOrders, ...sellerOrders].forEach((o) => map.set(o.id, o));
    const merged = Array.from(map.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
    onUpdate(merged);
  };

  const unsubBuyer = onSnapshot(
    query(collection(db, 'escrowOrders'), where('buyerId', '==', userId)),
    (snap) => {
      buyerOrders = snap.docs.map((d) => mapEscrowOrderDoc(d.id, d.data()));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'escrowOrders'),
  );
  const unsubSeller = onSnapshot(
    query(collection(db, 'escrowOrders'), where('sellerId', '==', userId)),
    (snap) => {
      sellerOrders = snap.docs.map((d) => mapEscrowOrderDoc(d.id, d.data()));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'escrowOrders'),
  );
  return () => {
    unsubBuyer();
    unsubSeller();
  };
}

function mapEscrowOrderDoc(id: string, data: Record<string, unknown>): EscrowOrderItem {
  const { label, ms } = formatTs(data.createdAt);
  return {
    id,
    orderId: String(data.orderId ?? id),
    listingId: String(data.listingId ?? ''),
    listingTitle: String(data.listingTitle ?? 'Item'),
    buyerId: String(data.buyerId ?? ''),
    buyerName: String(data.buyerName ?? 'Buyer'),
    sellerId: String(data.sellerId ?? ''),
    sellerName: String(data.sellerName ?? 'Seller'),
    grossAmountNgn: Math.round(Number(data.grossAmountNgn ?? 0)),
    platformFeeNgn: Math.round(Number(data.platformFeeNgn ?? 0)),
    sellerShareNgn: Math.round(Number(data.sellerShareNgn ?? 0)),
    paymentMethod: data.paymentMethod === 'paystack' ? 'paystack' : 'wallet',
    paymentRef: String(data.paymentRef ?? ''),
    deliveryNote: typeof data.deliveryNote === 'string' ? data.deliveryNote : undefined,
    disputeReason: typeof data.disputeReason === 'string' ? data.disputeReason : undefined,
    status: (data.status as EscrowOrderItem['status']) || 'escrow_held',
    createdAt: label,
    createdAtMs: ms,
  };
}

export async function createEscrowOrder(params: {
  listing: MarketplaceListingItem;
  buyerId: string;
  buyerName: string;
  paymentMethod: 'wallet' | 'paystack';
  paystackReference?: string;
}): Promise<string> {
  const orderId = cleanId(
    `ESC_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    'ESC',
  );
  const orderRef = doc(db, 'escrowOrders', orderId);
  const gross = Math.max(100, Math.round(params.listing.priceNgn));
  const platformFeeNgn = Math.round(gross * 0.05);
  const sellerShareNgn = gross - platformFeeNgn;

  try {
    await runTransaction(db, async (tx) => {
      const paymentRef = await applyAtomicServicePayment({
        tx,
        userId: params.buyerId,
        serviceKey: 'escrow',
        targetId: orderId,
        amountNgn: gross,
        paymentMethod: params.paymentMethod,
        paystackReference: params.paystackReference,
        planName: `Escrow: ${params.listing.title}`,
      });

      tx.set(orderRef, {
        orderId,
        listingId: params.listing.listingId,
        listingTitle: params.listing.title.slice(0, 100),
        buyerId: params.buyerId,
        buyerName: params.buyerName.trim().slice(0, 80) || 'Buyer',
        sellerId: params.listing.sellerId,
        sellerName: params.listing.sellerName.slice(0, 80) || 'Seller',
        grossAmountNgn: gross,
        platformFeeNgn,
        sellerShareNgn,
        paymentMethod: params.paymentMethod,
        paymentRef,
        status: 'escrow_held',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    return orderId;
  } catch (err) {
    if (err instanceof Error && /wallet balance|insufficient/i.test(err.message)) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `escrowOrders/${orderId}`);
  }
}

export async function markEscrowOrderShipped(params: {
  orderId: string;
  deliveryNote: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'escrowOrders', params.orderId), {
      status: 'shipped',
      deliveryNote: params.deliveryNote.trim().slice(0, 300) || 'Dispatched by seller',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `escrowOrders/${params.orderId}`);
  }
}

export async function releaseEscrowOrderToSeller(params: {
  orderId: string;
}): Promise<void> {
  const orderRef = doc(db, 'escrowOrders', params.orderId);
  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('Order not found.');
      const order = orderSnap.data();
      if (order.status === 'released' || order.status === 'refunded') {
        throw new Error('This escrow order is already finalized.');
      }
      const sellerId = String(order.sellerId);
      const earningsRef = doc(db, 'creatorEarnings', sellerId);
      const earningsSnap = await tx.get(earningsRef);

      const gross = Math.round(Number(order.grossAmountNgn ?? 0));
      const fee = Math.round(Number(order.platformFeeNgn ?? 0));
      const share = Math.round(Number(order.sellerShareNgn ?? 0));

      tx.update(orderRef, {
        status: 'released',
        updatedAt: serverTimestamp(),
      });

      if (earningsSnap.exists()) {
        const prev = earningsSnap.data();
        tx.update(earningsRef, {
          totalGrossNgn: Number(prev.totalGrossNgn ?? 0) + gross,
          platformFeeNgn: Number(prev.platformFeeNgn ?? 0) + fee,
          totalEarnedNgn: Number(prev.totalEarnedNgn ?? 0) + share,
          pendingPayoutNgn: Number(prev.pendingPayoutNgn ?? 0) + share,
          paidMembersCount: Number(prev.paidMembersCount ?? 0) + 1,
          lastTransactionId: params.orderId,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(earningsRef, {
          creatorId: sellerId,
          totalGrossNgn: gross,
          platformFeeNgn: fee,
          totalEarnedNgn: share,
          pendingPayoutNgn: share,
          autoSettledNgn: 0,
          totalRequestedNgn: 0,
          paidMembersCount: 1,
          lastTransactionId: params.orderId,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `escrowOrders/${params.orderId}`);
  }
}

export async function disputeEscrowOrder(params: {
  orderId: string;
  reason: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'escrowOrders', params.orderId), {
      status: 'disputed',
      disputeReason: params.reason.trim().slice(0, 400) || 'Buyer/Seller raised a dispute',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `escrowOrders/${params.orderId}`);
  }
}

export async function adminRefundEscrowOrder(params: {
  orderId: string;
  reason?: string;
}): Promise<void> {
  const orderRef = doc(db, 'escrowOrders', params.orderId);
  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('Order not found.');
      const order = orderSnap.data();
      if (order.status === 'released' || order.status === 'refunded') {
        throw new Error('Order already finalized.');
      }

      if (order.paymentMethod === 'wallet') {
        const walletRef = doc(db, 'dataWallets', String(order.buyerId));
        const walletSnap = await tx.get(walletRef);
        if (walletSnap.exists()) {
          const prev = walletSnap.data();
          const refundAmt = Math.round(Number(order.grossAmountNgn ?? 0));
          tx.update(walletRef, {
            balanceNgn: Math.max(0, Math.round(Number(prev.balanceNgn ?? 0)) + refundAmt),
            totalFundedNgn: Math.max(0, Math.round(Number(prev.totalFundedNgn ?? 0))),
            totalSpentNgn: Math.max(0, Math.round(Number(prev.totalSpentNgn ?? 0)) - refundAmt),
            lastTransactionId: params.orderId,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(orderRef, {
        status: 'refunded',
        disputeReason: (params.reason?.trim() || 'Refunded to buyer by Admin').slice(0, 400),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `escrowOrders/${params.orderId}`);
  }
}

// ============================================================================
// 5. PAID COURSES & WORKSHOPS
// ============================================================================

export function subscribeActiveCourses(
  userId: string,
  onUpdate: (courses: CourseItem[]) => void,
): () => void {
  const q = query(collection(db, 'courses'), where('status', '==', 'active'));
  return onSnapshot(
    q,
    (snap) => {
      const items: CourseItem[] = snap.docs
        .map((d) => mapCourseDoc(d.id, d.data()))
        .filter((c) => c.status === 'active' || c.creatorId === userId);
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'courses'),
  );
}

function mapCourseDoc(id: string, data: Record<string, unknown>): CourseItem {
  const { label, ms } = formatTs(data.createdAt);
  return {
    id,
    courseId: String(data.courseId ?? id),
    creatorId: String(data.creatorId ?? ''),
    creatorName: String(data.creatorName ?? 'Instructor'),
    creatorHandle: String(data.creatorHandle ?? '@instructor'),
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    category: (data.category as CourseCategory) || 'skills',
    priceNgn: Math.round(Number(data.priceNgn ?? 100)),
    lessonsCount: Math.round(Number(data.lessonsCount ?? 0)),
    enrolledCount: Math.round(Number(data.enrolledCount ?? 0)),
    lessonIds: Array.isArray(data.lessonIds)
      ? data.lessonIds.filter((x): x is string => typeof x === 'string')
      : [],
    lessonPreviews: Array.isArray(data.lessonPreviews)
      ? data.lessonPreviews.filter((x): x is string => typeof x === 'string')
      : [],
    coverImageUrl:
      typeof data.coverImageUrl === 'string' && data.coverImageUrl
        ? data.coverImageUrl
        : undefined,
    status: data.status === 'draft' ? 'draft' : 'active',
    createdAt: label,
    createdAtMs: ms,
  };
}

export function subscribeUserCourseEnrollments(
  userId: string,
  onUpdate: (enrolledCourseIds: Set<string>) => void,
): () => void {
  const q = query(collection(db, 'courseEnrollments'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const next = new Set<string>();
      snap.docs.forEach((d) => {
        const cid = d.data().courseId;
        if (typeof cid === 'string') next.add(cid);
      });
      onUpdate(next);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'courseEnrollments'),
  );
}

export async function createPaidCourseWithInitialLesson(params: {
  creatorId: string;
  creatorName: string;
  creatorHandle: string;
  title: string;
  description: string;
  category: CourseCategory;
  priceNgn: number;
  firstLessonTitle: string;
  firstLessonContent: string;
  firstLessonDuration: string;
  firstLessonVideoUrl?: string;
}): Promise<string> {
  const courseId = cleanId(
    `CRS_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    'CRS',
  );
  const lessonId = cleanId(
    `LSN_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    'LSN',
  );
  const courseRef = doc(db, 'courses', courseId);
  const lessonRef = doc(db, 'courses', courseId, 'lessons', lessonId);

  const lTitle = params.firstLessonTitle.trim().slice(0, 120) || 'Lesson 1';
  const lDuration = params.firstLessonDuration.trim().slice(0, 30) || '15 mins';

  try {
    await runTransaction(db, async (tx) => {
      const rawHandle = params.creatorHandle.trim();
      const safeCreatorHandle =
        rawHandle.length >= 2 &&
        rawHandle.length <= 40 &&
        /^@[a-zA-Z0-9_]+$/.test(rawHandle)
          ? rawHandle
          : '@instructor';

      tx.set(courseRef, {
        courseId,
        creatorId: params.creatorId,
        creatorName: params.creatorName.trim().slice(0, 80) || 'Instructor',
        creatorHandle: safeCreatorHandle,
        title: params.title.trim().slice(0, 100),
        description: params.description.trim().slice(0, 1000),
        category: params.category,
        priceNgn: Math.min(10000000, Math.max(100, Math.round(params.priceNgn))),
        lessonsCount: 1,
        enrolledCount: 0,
        lessonIds: [lessonId],
        lessonPreviews: [`1. ${lTitle} (${lDuration})`],
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const lessonPayload: Record<string, unknown> = {
        lessonId,
        courseId,
        creatorId: params.creatorId,
        orderIndex: 1,
        title: lTitle,
        content: params.firstLessonContent.trim().slice(0, 6000),
        durationLabel: lDuration,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const trimmedVideo = (params.firstLessonVideoUrl ?? '')
        .replace(/[\r\n]+/g, '')
        .trim();
      if (trimmedVideo) {
        if (!/^https?:\/\//i.test(trimmedVideo)) {
          throw new Error('Video URL must start with https:// or http://');
        }
        if (trimmedVideo.length > 512) {
          throw new Error('Video URL is too long (max 512 characters).');
        }
        lessonPayload.videoUrl = trimmedVideo;
      }
      tx.set(lessonRef, lessonPayload);
    });

    return courseId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `courses/${courseId}`);
  }
}

export async function addLessonToCourse(params: {
  course: CourseItem;
  creatorId: string;
  title: string;
  content: string;
  durationLabel: string;
  videoUrl?: string;
}): Promise<string> {
  if (params.course.lessonIds.length >= 25) {
    throw new Error('Maximum 25 lessons per course reached.');
  }
  const lessonId = cleanId(
    `LSN_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    'LSN',
  );
  const courseRef = doc(db, 'courses', params.course.courseId);
  const lessonRef = doc(db, 'courses', params.course.courseId, 'lessons', lessonId);
  const nextIdx = params.course.lessonIds.length + 1;
  const cleanTitle = params.title.trim().slice(0, 120);
  const cleanDur = params.durationLabel.trim().slice(0, 30) || '15 mins';

  try {
    await runTransaction(db, async (tx) => {
      const courseSnap = await tx.get(courseRef);
      if (!courseSnap.exists()) throw new Error('Course not found.');
      const prevIds = Array.isArray(courseSnap.data().lessonIds)
        ? (courseSnap.data().lessonIds as string[])
        : [];
      const prevPrevs = Array.isArray(courseSnap.data().lessonPreviews)
        ? (courseSnap.data().lessonPreviews as string[])
        : [];

      const lessonPayload: Record<string, unknown> = {
        lessonId,
        courseId: params.course.courseId,
        creatorId: params.creatorId,
        orderIndex: nextIdx,
        title: cleanTitle,
        content: params.content.trim().slice(0, 6000),
        durationLabel: cleanDur,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const trimmedVideo = (params.videoUrl ?? '')
        .replace(/[\r\n]+/g, '')
        .trim();
      if (trimmedVideo) {
        if (!/^https?:\/\//i.test(trimmedVideo)) {
          throw new Error('Video URL must start with https:// or http://');
        }
        if (trimmedVideo.length > 512) {
          throw new Error('Video URL is too long (max 512 characters).');
        }
        lessonPayload.videoUrl = trimmedVideo;
      }

      tx.set(lessonRef, lessonPayload);
      tx.update(courseRef, {
        lessonsCount: prevIds.length + 1,
        lessonIds: [...prevIds, lessonId],
        lessonPreviews: [...prevPrevs, `${nextIdx}. ${cleanTitle} (${cleanDur})`],
        updatedAt: serverTimestamp(),
      });
    });
    return lessonId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `courses/${params.course.courseId}`);
  }
}

export async function enrollInPaidCourse(params: {
  course: CourseItem;
  userId: string;
  userName: string;
  paymentMethod: 'wallet' | 'paystack';
  paystackReference?: string;
}): Promise<void> {
  const enrollmentId = `${params.course.courseId}_${params.userId}`;
  const enrollmentRef = doc(db, 'courseEnrollments', enrollmentId);
  const courseRef = doc(db, 'courses', params.course.courseId);
  const earningsRef = doc(db, 'creatorEarnings', params.course.creatorId);

  const gross = Math.max(100, Math.round(params.course.priceNgn));
  const platformFeeNgn = Math.round(gross * 0.1);
  const creatorShareNgn = gross - platformFeeNgn;

  try {
    await runTransaction(db, async (tx) => {
      const [courseSnap, existingEnrollSnap, earningsSnap] = await Promise.all([
        tx.get(courseRef),
        tx.get(enrollmentRef),
        tx.get(earningsRef),
      ]);
      if (!courseSnap.exists()) throw new Error('Course not found.');
      if (existingEnrollSnap.exists()) {
        throw new Error('You are already enrolled in this course.');
      }

      const paymentRef = await applyAtomicServicePayment({
        tx,
        userId: params.userId,
        serviceKey: 'course',
        targetId: params.course.courseId,
        amountNgn: gross,
        paymentMethod: params.paymentMethod,
        paystackReference: params.paystackReference,
        planName: `Course: ${params.course.title}`,
      });

      tx.set(enrollmentRef, {
        enrollmentId,
        courseId: params.course.courseId,
        courseTitle: params.course.title.slice(0, 100),
        creatorId: params.course.creatorId,
        userId: params.userId,
        userName: params.userName.trim().slice(0, 80) || 'Student',
        grossAmountNgn: gross,
        platformFeeNgn,
        creatorShareNgn,
        paymentMethod: params.paymentMethod,
        paymentRef,
        createdAt: serverTimestamp(),
      });

      const currentEnrolled = Number(courseSnap.data().enrolledCount ?? 0);
      tx.update(courseRef, {
        enrolledCount: currentEnrolled + 1,
      });

      if (earningsSnap.exists()) {
        const prev = earningsSnap.data();
        tx.update(earningsRef, {
          totalGrossNgn: Number(prev.totalGrossNgn ?? 0) + gross,
          platformFeeNgn: Number(prev.platformFeeNgn ?? 0) + platformFeeNgn,
          totalEarnedNgn: Number(prev.totalEarnedNgn ?? 0) + creatorShareNgn,
          pendingPayoutNgn: Number(prev.pendingPayoutNgn ?? 0) + creatorShareNgn,
          paidMembersCount: Number(prev.paidMembersCount ?? 0) + 1,
          lastTransactionId: enrollmentId,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(earningsRef, {
          creatorId: params.course.creatorId,
          totalGrossNgn: gross,
          platformFeeNgn,
          totalEarnedNgn: creatorShareNgn,
          pendingPayoutNgn: creatorShareNgn,
          autoSettledNgn: 0,
          totalRequestedNgn: 0,
          paidMembersCount: 1,
          lastTransactionId: enrollmentId,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    if (err instanceof Error && /wallet balance|insufficient|already enrolled/i.test(err.message)) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `courseEnrollments/${enrollmentId}`);
  }
}

export async function fetchUnlockedCourseLessons(
  course: CourseItem,
): Promise<CourseLessonItem[]> {
  if (!course.lessonIds.length) return [];
  const snaps = await Promise.all(
    course.lessonIds.map(async (lid) => {
      try {
        return await retryOnOffline(() =>
          getDoc(doc(db, 'courses', course.courseId, 'lessons', lid)),
        );
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === 'permission-denied') return null;
        if (isTransientOfflineError(err)) {
          throw new Error('Connection temporarily offline. Please try again.');
        }
        throw err;
      }
    }),
  );
  const lessons: CourseLessonItem[] = [];
  snaps.forEach((snap) => {
    if (!snap || !snap.exists()) return;
    const data = snap.data();
    const { label } = formatTs(data.createdAt);
    lessons.push({
      id: snap.id,
      lessonId: String(data.lessonId ?? snap.id),
      courseId: String(data.courseId ?? course.courseId),
      creatorId: String(data.creatorId ?? course.creatorId),
      orderIndex: Math.round(Number(data.orderIndex ?? 1)),
      title: String(data.title ?? ''),
      content: String(data.content ?? ''),
      videoUrl: typeof data.videoUrl === 'string' && data.videoUrl ? data.videoUrl : undefined,
      durationLabel: String(data.durationLabel ?? '15 mins'),
      createdAt: label,
    });
  });
  lessons.sort((a, b) => a.orderIndex - b.orderIndex);
  return lessons;
}

export type { CourseEnrollmentItem };
