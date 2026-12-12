import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MapPin,
  Package,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  Upload,
  Wallet,
} from 'lucide-react';
import {
  DataWalletSummary,
  EscrowOrderItem,
  MarketplaceCategory,
  MarketplaceListingItem,
  VerifiedBadgeItem,
} from '../../types/social';
import { Translations } from '../../lib/i18n';
import {
  formatNaira,
  openPaystackCheckout,
  verifyPaystackPaymentOnServer,
} from '../../lib/paystack';
import {
  adminRefundEscrowOrder,
  createEscrowOrder,
  createMarketplaceListing,
  deleteMarketplaceListing,
  disputeEscrowOrder,
  markEscrowOrderShipped,
  releaseEscrowOrderToSeller,
  subscribeMarketplaceListings,
  subscribeUserEscrowOrders,
} from '../../lib/firestoreServices';
import { VerifiedBadge } from '../VerifiedBadge';

interface MarketplaceEscrowPanelProps {
  userId: string;
  userName: string;
  userHandle: string;
  userEmail: string;
  isAdmin: boolean;
  wallet: DataWalletSummary | null;
  verifiedBadges: Record<string, VerifiedBadgeItem>;
  t: Translations;
  onOpenFundWallet: () => void;
  onToast: (msg: string) => void;
}

const CATEGORIES: Array<{ id: MarketplaceCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'electronics', label: 'Electronics' },
  { id: 'fashion', label: 'Fashion' },
  { id: 'services', label: 'Services' },
  { id: 'digital', label: 'Digital' },
  { id: 'other', label: 'Other' },
];

async function compressListingImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a JPG, PNG, or WebP image.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to read image file.'));
      el.src = objectUrl;
    });
    const maxEdge = 720;
    const scale = Math.min(1, maxEdge / Math.max(1, img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to process image.');
    ctx.drawImage(img, 0, 0, width, height);

    for (const q of [0.78, 0.62, 0.45, 0.32]) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= 150000) {
        return dataUrl;
      }
    }
    throw new Error('Image is too large even after compression. Choose a smaller photo.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function MarketplaceEscrowPanel({
  userId,
  userName,
  userHandle,
  userEmail,
  isAdmin,
  wallet,
  verifiedBadges,
  t,
  onOpenFundWallet,
  onToast,
}: MarketplaceEscrowPanelProps) {
  const [subTab, setSubTab] = useState<'browse' | 'sell' | 'orders'>('browse');
  const [categoryFilter, setCategoryFilter] = useState<MarketplaceCategory | 'all'>('all');
  const [listings, setListings] = useState<MarketplaceListingItem[]>([]);
  const [orders, setOrders] = useState<EscrowOrderItem[]>([]);
  const [paystackEmailInput, setPaystackEmailInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Sell form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<MarketplaceCategory>('electronics');
  const [priceText, setPriceText] = useState('');
  const [location, setLocation] = useState('Kano, Nigeria');
  const [imageUrl, setImageUrl] = useState('');
  const [creatingListing, setCreatingListing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Order note/dispute inputs
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const walletBalance = wallet?.balanceNgn ?? 0;

  useEffect(() => {
    const unsubListings = subscribeMarketplaceListings(setListings);
    const unsubOrders = subscribeUserEscrowOrders(userId, isAdmin, setOrders);
    return () => {
      unsubListings();
      unsubOrders();
    };
  }, [userId, isAdmin]);

  const filteredListings = useMemo(() => {
    if (categoryFilter === 'all') return listings;
    return listings.filter((item) => item.category === categoryFilter);
  }, [listings, categoryFilter]);

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    try {
      const compressed = await compressListingImage(file);
      setImageUrl(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process image.');
    }
  };

  const handleCreateListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanTitle = title.trim();
    const cleanDesc = description.trim();
    const cleanLoc = location.trim();
    const priceNgn = Math.round(Number(priceText.replace(/[^\d]/g, '')));

    if (cleanTitle.length < 3) {
      setErrorMsg('Item title must be at least 3 characters.');
      return;
    }
    if (cleanDesc.length < 5) {
      setErrorMsg('Please enter at least 5 characters describing your item.');
      return;
    }
    if (!Number.isFinite(priceNgn) || priceNgn < 100) {
      setErrorMsg('Minimum item price is ₦100.');
      return;
    }
    if (cleanLoc.length < 2) {
      setErrorMsg('Please enter your city/location.');
      return;
    }

    setCreatingListing(true);
    try {
      await createMarketplaceListing({
        sellerId: userId,
        sellerName: userName,
        sellerHandle: userHandle,
        title: cleanTitle,
        description: cleanDesc,
        category,
        priceNgn,
        location: cleanLoc,
        imageUrl: imageUrl || undefined,
      });
      setTitle('');
      setDescription('');
      setPriceText('');
      setImageUrl('');
      setSubTab('browse');
      onToast('Listing published with Escrow protection!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create listing.');
    } finally {
      setCreatingListing(false);
    }
  };

  const handleBuyEscrow = async (
    listing: MarketplaceListingItem,
    method: 'wallet' | 'paystack',
  ) => {
    setErrorMsg('');
    if (listing.sellerId === userId) {
      setErrorMsg('You cannot purchase your own listing.');
      return;
    }
    if (method === 'wallet' && walletBalance < listing.priceNgn) {
      setErrorMsg(t.insufficientWalletHint);
      return;
    }
    const effectiveEmail = userEmail.trim() || paystackEmailInput.trim();
    if (method === 'paystack' && (!effectiveEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(effectiveEmail))) {
      setErrorMsg('Enter a valid email address for your Paystack receipt.');
      return;
    }

    setBusyId(listing.listingId);
    try {
      let paystackRef: string | undefined;
      if (method === 'paystack') {
        const ref = await openPaystackCheckout({
          email: effectiveEmail,
          amountNgn: listing.priceNgn,
          channelId: `svc_escrow_${listing.listingId}`,
          channelName: `Escrow: ${listing.title}`,
          billingCycle: 'once',
          userId,
        });
        const verified = await verifyPaystackPaymentOnServer({
          reference: ref,
          channelId: `svc_escrow_${listing.listingId}`,
          expectedAmountNgn: listing.priceNgn,
          billingCycle: 'once',
          categoryHint: 'Services',
          customerName: userName,
          details: `Escrow: ${listing.title}`,
        });
        paystackRef = verified.reference;
      }

      await createEscrowOrder({
        listing,
        buyerId: userId,
        buyerName: userName,
        paymentMethod: method,
        paystackReference: paystackRef,
      });
      onToast('Funds locked safely in Escrow! Track delivery in My Escrow Orders.');
      setSubTab('orders');
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYSTACK_CANCELLED') {
        return;
      }
      setErrorMsg(
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Unable to complete escrow order.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleOrderAction = async (
    order: EscrowOrderItem,
    action: 'ship' | 'release' | 'dispute' | 'refund',
  ) => {
    setErrorMsg('');
    setBusyId(order.orderId);
    const note = (noteInputs[order.orderId] || '').trim();
    try {
      if (action === 'ship') {
        await markEscrowOrderShipped({
          orderId: order.orderId,
          deliveryNote: note || 'Shipped / Dispatched to buyer',
        });
        onToast('Order marked as shipped!');
      } else if (action === 'release') {
        await releaseEscrowOrderToSeller({ orderId: order.orderId });
        onToast('Escrow funds released to seller!');
      } else if (action === 'dispute') {
        await disputeEscrowOrder({
          orderId: order.orderId,
          reason: note || 'Item issue reported for Admin review',
        });
        onToast('Dispute opened for Admin review.');
      } else if (action === 'refund') {
        await adminRefundEscrowOrder({
          orderId: order.orderId,
          reason: note || 'Refunded to buyer by Admin',
        });
        onToast('Escrow order refunded!');
      }
      setNoteInputs((prev) => ({ ...prev, [order.orderId]: '' }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update escrow order.');
    } finally {
      setBusyId(null);
    }
  };

  const statusBadge = (status: EscrowOrderItem['status']) => {
    switch (status) {
      case 'escrow_held':
        return {
          label: t.escrowHeldLabel,
          cls: 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300',
        };
      case 'shipped':
        return {
          label: t.escrowShippedLabel,
          cls: 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300',
        };
      case 'released':
        return {
          label: t.escrowReleasedLabel,
          cls: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300',
        };
      case 'disputed':
        return {
          label: t.escrowDisputedLabel,
          cls: 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300',
        };
      case 'refunded':
        return {
          label: t.escrowRefundedLabel,
          cls: 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
        };
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t.escrowTitle}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.escrowSub}</p>
        </div>

        <div className="flex gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
          {[
            { id: 'browse' as const, label: t.escrowBrowseTab },
            { id: 'sell' as const, label: t.escrowSellTab },
            { id: 'orders' as const, label: `${t.escrowOrdersTab} (${orders.length})` },
          ].map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setSubTab(tabItem.id)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                subTab === tabItem.id
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {tabItem.label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {subTab === 'browse' && (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                  categoryFilter === cat.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {!userEmail.trim() && (
            <input
              type="email"
              value={paystackEmailInput}
              onChange={(e) => setPaystackEmailInput(e.target.value)}
              placeholder={`${t.paystackEmailLabel}: ${t.paystackEmailPlaceholder}`}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
            />
          )}

          {filteredListings.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
              <ShoppingBag className="w-8 h-8 mx-auto text-slate-400" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                No items listed yet
              </p>
              <button
                type="button"
                onClick={() => setSubTab('sell')}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>{t.escrowSellTab}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredListings.map((item) => {
                const isOwn = item.sellerId === userId;
                const isSellerVerified = Boolean(verifiedBadges[item.sellerId]);
                const hasImage = Boolean(item.imageUrl && !brokenImages[item.listingId]);
                return (
                  <div
                    key={item.listingId}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden flex flex-col"
                  >
                    {hasImage ? (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({
                            ...prev,
                            [item.listingId]: true,
                          }))
                        }
                        className="w-full h-40 object-cover bg-slate-100 dark:bg-slate-800"
                      />
                    ) : (
                      <div className="w-full h-28 bg-gradient-to-br from-emerald-50 to-slate-100 dark:from-slate-800 dark:to-slate-900 flex items-center justify-center text-emerald-600/50 dark:text-emerald-400/40">
                        <Package className="w-9 h-9" />
                      </div>
                    )}

                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100 line-clamp-1">
                            {item.title}
                          </h4>
                          <span className="font-bold text-sm text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                            {formatNaira(item.priceNgn)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {item.description}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                            {item.sellerName}
                            <VerifiedBadge
                              verified={isSellerVerified}
                              label={t.verifiedMemberTag}
                            />
                          </span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5">
                            <MapPin className="w-3 h-3" />
                            {item.location}
                          </span>
                        </div>
                      </div>

                      {isOwn || isAdmin ? (
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <span className="text-[11px] font-semibold text-slate-500">
                            {isOwn ? 'Your Listing' : 'Admin Control'}
                          </span>
                          <button
                            type="button"
                            onClick={() => void deleteMarketplaceListing(item.listingId)}
                            className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t.deleteAdBtn}</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                          {walletBalance < item.priceNgn && (
                            <div className="flex items-center justify-between text-[11px] text-amber-700 dark:text-amber-300">
                              <span>Wallet: {formatNaira(walletBalance)}</span>
                              <button
                                type="button"
                                onClick={onOpenFundWallet}
                                className="font-bold underline cursor-pointer"
                              >
                                + {t.fundWalletBtn}
                              </button>
                            </div>
                          )}
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              disabled={
                                busyId === item.listingId || walletBalance < item.priceNgn
                              }
                              onClick={() => void handleBuyEscrow(item, 'wallet')}
                              className="min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold px-2 py-1.5 flex items-center justify-center gap-1 cursor-pointer"
                            >
                              {busyId === item.listingId ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Wallet className="w-3.5 h-3.5" />
                              )}
                              <span>Wallet</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === item.listingId}
                              onClick={() => void handleBuyEscrow(item, 'paystack')}
                              className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-800 dark:text-slate-100 text-xs font-semibold px-2 py-1.5 flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Paystack</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'sell' && (
        <form
          onSubmit={(e) => void handleCreateListing(e)}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-3.5"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.escrowFeeNote}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Item / Service Name
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Samsung Galaxy A15 (128GB)"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Price (NGN, min ₦100)
              </label>
              <input
                type="number"
                required
                min={100}
                value={priceText}
                onChange={(e) => setPriceText(e.target.value)}
                placeholder="25000"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MarketplaceCategory)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              >
                {CATEGORIES.filter((c) => c.id !== 'all').map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                City / Location
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Description
            </label>
            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Condition, warranty, and delivery details..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handlePickPhoto(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-emerald-600" />
              <span>{imageUrl ? 'Change Photo' : 'Add Product Photo'}</span>
            </button>
            {imageUrl && (
              <span className="text-xs text-emerald-600 font-medium inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Photo attached
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={creatingListing}
            className="min-h-[44px] w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm px-4 py-2.5 flex items-center justify-center gap-2 cursor-pointer"
          >
            {creatingListing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>Publish to Escrow Market</span>
          </button>
        </form>
      )}

      {subTab === 'orders' && (
        <div className="space-y-2.5">
          {orders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No escrow orders yet.
            </div>
          ) : (
            orders.map((order) => {
              const badge = statusBadge(order.status);
              const isBuyer = order.buyerId === userId;
              const isSeller = order.sellerId === userId;
              const finalized = order.status === 'released' || order.status === 'refunded';
              return (
                <div
                  key={order.orderId}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                        {order.listingTitle}
                      </h4>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Buyer: {order.buyerName} · Seller: {order.sellerName} · {order.createdAt}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-sm text-slate-900 dark:text-white tabular-nums">
                        {formatNaira(order.grossAmountNgn)}
                      </div>
                      <span
                        className={`inline-block mt-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    Seller receives: {formatNaira(order.sellerShareNgn)} (95%) · Escrow fee:{' '}
                    {formatNaira(order.platformFeeNgn)} (5%)
                  </div>

                  {order.deliveryNote && (
                    <div className="rounded-lg bg-blue-50 dark:bg-blue-950/30 px-3 py-1.5 text-xs text-blue-800 dark:text-blue-300">
                      Delivery note: {order.deliveryNote}
                    </div>
                  )}
                  {order.disputeReason && (
                    <div className="rounded-lg bg-rose-50 dark:bg-rose-950/30 px-3 py-1.5 text-xs text-rose-800 dark:text-rose-300">
                      Dispute: {order.disputeReason}
                    </div>
                  )}

                  {!finalized && (
                    <div className="space-y-2 pt-1">
                      <input
                        type="text"
                        value={noteInputs[order.orderId] || ''}
                        onChange={(e) =>
                          setNoteInputs((prev) => ({
                            ...prev,
                            [order.orderId]: e.target.value,
                          }))
                        }
                        placeholder="Delivery tracking note or dispute reason (optional)..."
                        className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                      />
                      <div className="flex flex-wrap gap-2">
                        {isSeller && order.status === 'escrow_held' && (
                          <button
                            type="button"
                            disabled={busyId === order.orderId}
                            onClick={() => void handleOrderAction(order, 'ship')}
                            className="min-h-[38px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>{t.escrowMarkShippedBtn}</span>
                          </button>
                        )}
                        {(isBuyer || isAdmin) && (
                          <button
                            type="button"
                            disabled={busyId === order.orderId}
                            onClick={() => void handleOrderAction(order, 'release')}
                            className="min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{t.escrowConfirmReleaseBtn}</span>
                          </button>
                        )}
                        {(isBuyer || isSeller) && order.status !== 'disputed' && (
                          <button
                            type="button"
                            disabled={busyId === order.orderId}
                            onClick={() => void handleOrderAction(order, 'dispute')}
                            className="min-h-[38px] px-3 rounded-xl border border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>{t.escrowDisputeBtn}</span>
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={busyId === order.orderId}
                            onClick={() => void handleOrderAction(order, 'refund')}
                            className="min-h-[38px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            Admin Refund Buyer
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
