import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Link2,
  Loader2,
  Lock,
  Megaphone,
  Search,
  Share2,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  GroupRoom,
  PaystackBankOption,
  UserProfile,
  VipBillingCycle,
} from '../types/social';
import { Translations } from '../lib/i18n';
import {
  buildRoomInviteLink,
  copyTextToClipboard,
  getCachedShortInviteLink,
  RoomInviteKind,
  shareOrCopyInviteLink,
  shortenRoomInviteLink,
} from '../lib/inviteLinks';
import { Avatar } from './Avatar';
import { formatNgnChannelPriceLabel } from '../lib/firestoreSocial';
import {
  createPaystackSubaccount,
  fetchNigerianBanks,
  fetchPaystackStatus,
  matchBankCodeByName,
  NIGERIAN_BANKS_FALLBACK,
  PaystackConfigStatus,
  resolveNigerianBankAccount,
} from '../lib/paystack';

export type RoomModalMode = 'group' | 'channel' | 'private' | 'group_members';

interface CreateRoomModalProps {
  mode: RoomModalMode | null;
  users: UserProfile[];
  confirmedFriendIds: Set<string>;
  currentUserId: string;
  currentUserName?: string;
  existingGroup?: GroupRoom | null;
  defaultBankDetails?: {
    bankCode?: string;
    bankName?: string;
    accountNumber?: string;
    accountName?: string;
    paystackSubaccountCode?: string;
  };
  t: Translations;
  onClose: () => void;
  onCreateGroup: (params: {
    name: string;
    description: string;
    memberIds: string[];
  }) => Promise<string | void>;
  onUpdateGroupMembers?: (params: {
    groupId: string;
    memberIds: string[];
  }) => Promise<void>;
  onCreateChannel: (params: {
    name: string;
    description: string;
    isVip?: boolean;
    vipBillingCycle?: VipBillingCycle;
    vipPriceLabel?: string;
    vipPaymentInfo?: string;
    priceNgn?: number;
    bankCode?: string;
    bankName?: string;
    accountNumber?: string;
    accountName?: string;
    paystackSubaccountCode?: string;
  }) => Promise<string | void>;
  onStartPrivateChat: (userId: string) => void;
  onOpenCreatedRoom?: (kind: RoomInviteKind, roomId: string) => void;
}

export function CreateRoomModal({
  mode,
  users,
  confirmedFriendIds,
  currentUserId,
  currentUserName,
  existingGroup,
  defaultBankDetails,
  t,
  onClose,
  onCreateGroup,
  onUpdateGroupMembers,
  onCreateChannel,
  onStartPrivateChat,
  onOpenCreatedRoom,
}: CreateRoomModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isVipChannel, setIsVipChannel] = useState(false);
  const [vipBillingCycle, setVipBillingCycle] =
    useState<VipBillingCycle>('monthly');
  const [priceNgnInput, setPriceNgnInput] = useState('1000');
  const [banks, setBanks] = useState<PaystackBankOption[]>(NIGERIAN_BANKS_FALLBACK);
  const [bankCode, setBankCode] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [resolvingAccount, setResolvingAccount] = useState(false);
  const [accountVerified, setAccountVerified] = useState(false);
  const [vipPaymentInfo, setVipPaymentInfo] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdInvite, setCreatedInvite] = useState<{
    kind: RoomInviteKind;
    id: string;
    name: string;
    url: string;
  } | null>(null);
  const [shorteningInvite, setShorteningInvite] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [paystackStatus, setPaystackStatus] =
    useState<PaystackConfigStatus | null>(null);

  useEffect(() => {
    if (mode !== 'channel') return;
    let active = true;
    void fetchPaystackStatus().then((status) => {
      if (active) setPaystackStatus(status);
    });
    void fetchNigerianBanks().then((list) => {
      if (!active || list.length === 0) return;
      setBanks(list);
      setBankCode((prevCode) => {
        if (prevCode && list.some((b) => b.code === prevCode)) return prevCode;
        return matchBankCodeByName(
          list,
          defaultBankDetails?.bankName,
          defaultBankDetails?.bankCode,
        );
      });
    });
    return () => {
      active = false;
    };
    // Fetch bank list and Paystack status when Create Channel opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (!mode) {
      setCreatedInvite(null);
      setShorteningInvite(false);
      setInviteCopied(false);
      return;
    }
    setName('');
    setDescription('');
    setIsVipChannel(false);
    setVipBillingCycle('monthly');
    setPriceNgnInput('1000');
    const matchedCode = matchBankCodeByName(
      banks,
      defaultBankDetails?.bankName,
      defaultBankDetails?.bankCode,
    );
    const matchedBank = banks.find((b) => b.code === matchedCode);
    setBankCode(matchedCode);
    setBankName(matchedBank?.name ?? defaultBankDetails?.bankName ?? '');
    setAccountNumber(defaultBankDetails?.accountNumber ?? '');
    setAccountName(defaultBankDetails?.accountName ?? '');
    setAccountVerified(false);
    setVipPaymentInfo('');
    setMemberSearch('');
    setError(null);
    setCreatedInvite(null);
    setShorteningInvite(false);
    setInviteCopied(false);
    if (mode === 'group_members' && existingGroup) {
      setSelectedIds(
        existingGroup.memberIds.filter((id) => id !== currentUserId),
      );
    } else {
      setSelectedIds([]);
    }
    // Reset only when modal mode/target changes, never when async banks list loads
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, existingGroup, currentUserId]);

  const createdKind = createdInvite?.kind ?? null;
  const createdId = createdInvite?.id ?? null;

  useEffect(() => {
    if (!createdKind || !createdId) return;
    const cached = getCachedShortInviteLink(createdKind, createdId);
    if (cached) {
      setCreatedInvite((prev) =>
        prev && prev.id === createdId && prev.kind === createdKind
          ? { ...prev, url: cached }
          : prev,
      );
      return;
    }
    let active = true;
    setShorteningInvite(true);
    void shortenRoomInviteLink(createdKind, createdId)
      .then((res) => {
        if (!active) return;
        setCreatedInvite((prev) =>
          prev && prev.id === createdId && prev.kind === createdKind
            ? { ...prev, url: res.url }
            : prev,
        );
      })
      .finally(() => {
        if (active) setShorteningInvite(false);
      });
    return () => {
      active = false;
    };
  }, [createdKind, createdId]);

  if (!mode) return null;

  const peers = users.filter((u) => {
    if (u.id === currentUserId) return false;
    if (mode === 'group_members' && existingGroup?.memberIds.includes(u.id)) {
      return true;
    }
    return confirmedFriendIds.has(u.id);
  });
  const q = memberSearch.trim().toLowerCase();
  const filteredPeers = q
    ? peers.filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          u.handle.toLowerCase().includes(q),
      )
    : peers;

  const toggleMember = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handleVerifyBankAccount = async () => {
    if (resolvingAccount) return;
    setError(null);
    const digits = accountNumber.replace(/\D/g, '');
    if (!bankCode || digits.length < 10) {
      setError(t.errBankDetailsRequired);
      return;
    }
    setResolvingAccount(true);
    try {
      const resolved = await resolveNigerianBankAccount({
        bankCode,
        accountNumber: digits,
      });
      setAccountNumber(resolved.accountNumber);
      setAccountName(resolved.accountName);
      setAccountVerified(true);
    } catch (err) {
      setAccountVerified(false);
      setError(
        err instanceof Error ? err.message : 'Unable to verify bank account.',
      );
    } finally {
      setResolvingAccount(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (mode === 'group_members' && existingGroup && onUpdateGroupMembers) {
      setSubmitting(true);
      try {
        await onUpdateGroupMembers({
          groupId: existingGroup.id,
          memberIds: selectedIds,
        });
        onClose();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to update members.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!name.trim()) {
      setError(
        mode === 'group' ? t.groupNameLabel : t.channelNameLabel,
      );
      return;
    }

    let parsedPriceNgn: number | undefined;
    if (mode === 'channel' && isVipChannel) {
      parsedPriceNgn = Math.round(Number(priceNgnInput));
      if (!Number.isFinite(parsedPriceNgn) || parsedPriceNgn < 100) {
        setError(t.errMinPriceNgn);
        return;
      }
      if (
        bankName.trim().length < 2 ||
        accountNumber.replace(/\D/g, '').length < 10 ||
        accountName.trim().length < 2
      ) {
        setError(t.errBankDetailsRequired);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'group') {
        const cleanName = name.trim();
        const createdId = await onCreateGroup({
          name: cleanName,
          description: description.trim(),
          memberIds: selectedIds,
        });
        if (typeof createdId === 'string' && createdId) {
          setCreatedInvite({
            kind: 'group',
            id: createdId,
            name: cleanName,
            url: buildRoomInviteLink('group', createdId),
          });
          return;
        }
      } else if (mode === 'channel') {
        const cleanName = name.trim();
        const cleanAccDigits = accountNumber.replace(/\D/g, '');
        let subaccountCode =
          defaultBankDetails?.paystackSubaccountCode?.trim() || undefined;

        if (isVipChannel && bankCode && cleanAccDigits.length >= 10) {
          try {
            const subRes = await createPaystackSubaccount({
              businessName: currentUserName || cleanName,
              bankCode,
              accountNumber: cleanAccDigits,
              existingSubaccountCode: subaccountCode,
            });
            subaccountCode = subRes.subaccountCode;
          } catch (subErr) {
            const msg = subErr instanceof Error ? subErr.message : '';
            if (
              msg &&
              !/PAYSTACK_SECRET_KEY|not configured/i.test(msg)
            ) {
              setError(msg);
              setSubmitting(false);
              return;
            }
          }
        }

        const priceLabel =
          isVipChannel && typeof parsedPriceNgn === 'number'
            ? formatNgnChannelPriceLabel(parsedPriceNgn, vipBillingCycle)
            : undefined;
        const createdId = await onCreateChannel({
          name: cleanName,
          description: description.trim(),
          isVip: isVipChannel,
          vipBillingCycle: isVipChannel ? vipBillingCycle : undefined,
          vipPriceLabel: priceLabel,
          vipPaymentInfo: isVipChannel ? vipPaymentInfo.trim() : undefined,
          priceNgn: isVipChannel ? parsedPriceNgn : undefined,
          bankCode: isVipChannel && bankCode ? bankCode : undefined,
          bankName: isVipChannel ? bankName.trim() : undefined,
          accountNumber: isVipChannel ? cleanAccDigits : undefined,
          accountName: isVipChannel ? accountName.trim() : undefined,
          paystackSubaccountCode: isVipChannel ? subaccountCode : undefined,
        });
        if (typeof createdId === 'string' && createdId) {
          setCreatedInvite({
            kind: 'channel',
            id: createdId,
            name: cleanName,
            url: buildRoomInviteLink('channel', createdId),
          });
          return;
        }
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete action.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const title = createdInvite
    ? createdInvite.kind === 'group'
      ? t.groupInviteReadyTitle
      : t.channelInviteReadyTitle
    : mode === 'private'
      ? t.newPrivateChat
      : mode === 'group'
        ? t.createGroup
        : mode === 'group_members'
          ? `${t.manageMembersBtn} · ${existingGroup?.name ?? ''}`
          : t.createChannel;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-xl overflow-hidden max-h-[88vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              {createdInvite ? (
                <Link2 className="w-4 h-4" />
              ) : mode === 'private' ? (
                <Lock className="w-4 h-4" />
              ) : mode === 'channel' ? (
                <Megaphone className="w-4 h-4" />
              ) : (
                <Users className="w-4 h-4" />
              )}
            </div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {createdInvite ? (
          <div className="p-5 space-y-4 overflow-y-auto">
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/35 p-4 space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Check className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {createdInvite.name}
                  </p>
                  <p className="text-xs text-emerald-800 dark:text-emerald-300">
                    {t.inviteLinkDesc}
                  </p>
                </div>
              </div>

              <input
                type="text"
                readOnly
                value={createdInvite.url}
                onFocus={(e) => e.currentTarget.select()}
                aria-label={t.inviteLinkTitle}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-xs sm:text-sm font-mono text-slate-800 dark:text-slate-100 select-all focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />

              {shorteningInvite && (
                <p className="text-xs text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>{t.shorteningLinkLabel}</span>
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(createdInvite.url);
                    if (ok) {
                      setInviteCopied(true);
                      window.setTimeout(() => setInviteCopied(false), 2200);
                    }
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  {inviteCopied ? (
                    <Check className="w-4 h-4 shrink-0" />
                  ) : (
                    <Copy className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {inviteCopied ? t.linkCopiedToast : t.copyInviteLinkBtn}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    const outcome = await shareOrCopyInviteLink({
                      title: createdInvite.name,
                      text: `${t.inviteLinkTitle}: ${createdInvite.name}`,
                      url: createdInvite.url,
                    });
                    if (outcome === 'copied') {
                      setInviteCopied(true);
                      window.setTimeout(() => setInviteCopied(false), 2200);
                    }
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>{t.shareInviteLinkBtn}</span>
                </button>
              </div>
            </div>

            <div className="pt-1 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onOpenCreatedRoom) {
                    onOpenCreatedRoom(createdInvite.kind, createdInvite.id);
                  }
                  onClose();
                }}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap"
              >
                {t.openRoomBtn}
              </button>
            </div>
          </div>
        ) : mode === 'private' ? (
          <div className="p-5 space-y-3 overflow-y-auto">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.startPrivateChatHint}
            </p>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder={t.searchPeoplePlaceholder}
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
              {filteredPeers.length === 0 ? (
                <p className="py-8 px-3 text-center text-sm text-slate-500 dark:text-slate-400">
                  {q ? t.noSearchResultsHint : t.noFriendsYetDesc}
                </p>
              ) : (
                filteredPeers.map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => {
                      onStartPrivateChat(user.id);
                      onClose();
                    }}
                    className="w-full min-h-[56px] py-2.5 px-2 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-xl transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        name={user.name}
                        src={user.avatarUrl}
                        size="sm"
                        online={user.isOnline}
                      />
                      <div className="min-w-0">
                        <p className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                          {user.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {user.handle}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                      <Lock className="w-3.5 h-3.5" />
                      <span>{t.privateChatLabel}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="p-5 space-y-4 overflow-y-auto"
          >
            {error && (
              <div className="rounded-xl p-3 text-sm bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                {error}
              </div>
            )}

            {mode !== 'group_members' && (
              <>
                <div>
                  <label
                    htmlFor="room-name"
                    className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    {mode === 'group' ? t.groupNameLabel : t.channelNameLabel}
                  </label>
                  <input
                    id="room-name"
                    type="text"
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={
                      mode === 'group' ? t.groupNameLabel : t.channelNameLabel
                    }
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="room-desc"
                    className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    {mode === 'group' ? t.groupDescLabel : t.channelDescLabel}
                  </label>
                  <textarea
                    id="room-desc"
                    rows={2}
                    maxLength={280}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={
                      mode === 'group' ? t.groupDescLabel : t.channelDescLabel
                    }
                    className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 resize-none"
                  />
                </div>

                {mode === 'channel' && (
                  <div className="rounded-2xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 p-3.5 space-y-3">
                    <div>
                      <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        {t.channelTierLabel}
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setIsVipChannel(false)}
                          className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                            !isVipChannel
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <Megaphone className="w-3.5 h-3.5 shrink-0" />
                          <span>{t.channelTierFreeLabel}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setIsVipChannel(true)}
                          className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                            isVipChannel
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <Crown className="w-3.5 h-3.5 shrink-0" />
                          <span>{t.channelTierPaidLabel}</span>
                        </button>
                      </div>
                      <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {isVipChannel
                          ? t.vipChannelToggleHint
                          : t.createChannelSub}
                      </p>
                    </div>

                    {isVipChannel && (
                      <div className="space-y-3 pt-2.5 border-t border-amber-200/70 dark:border-amber-800/50">
                        <div>
                          <label
                            htmlFor="vip-price-ngn"
                            className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1"
                          >
                            {t.priceNgnLabel}
                          </label>
                          <div className="relative">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-500 dark:text-slate-400 pointer-events-none">
                              ₦
                            </span>
                            <input
                              id="vip-price-ngn"
                              type="number"
                              min={100}
                              step={50}
                              required
                              value={priceNgnInput}
                              onChange={(e) => setPriceNgnInput(e.target.value)}
                              placeholder="1000"
                              className="w-full min-h-[44px] pl-8 pr-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                        </div>

                        <div>
                          <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                            {t.vipBillingTypeLabel}
                          </span>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <button
                              type="button"
                              onClick={() => setVipBillingCycle('weekly')}
                              className={`p-2.5 rounded-xl border text-left transition-colors ${
                                vipBillingCycle === 'weekly'
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <p className="text-xs font-bold">
                                {t.vipBillingWeeklyLabel}
                              </p>
                              <p
                                className={`text-[11px] mt-0.5 ${
                                  vipBillingCycle === 'weekly'
                                    ? 'text-amber-50'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {t.vipBillingWeeklyHint}
                              </p>
                            </button>

                            <button
                              type="button"
                              onClick={() => setVipBillingCycle('monthly')}
                              className={`p-2.5 rounded-xl border text-left transition-colors ${
                                vipBillingCycle === 'monthly'
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <p className="text-xs font-bold">
                                {t.vipBillingMonthlyLabel}
                              </p>
                              <p
                                className={`text-[11px] mt-0.5 ${
                                  vipBillingCycle === 'monthly'
                                    ? 'text-amber-50'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {t.vipBillingMonthlyHint}
                              </p>
                            </button>

                            <button
                              type="button"
                              onClick={() => setVipBillingCycle('once')}
                              className={`p-2.5 rounded-xl border text-left transition-colors ${
                                vipBillingCycle === 'once'
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <p className="text-xs font-bold">
                                {t.vipBillingOnceLabel}
                              </p>
                              <p
                                className={`text-[11px] mt-0.5 ${
                                  vipBillingCycle === 'once'
                                    ? 'text-amber-50'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {t.vipBillingOnceHint}
                              </p>
                            </button>
                          </div>
                        </div>

                        <div className="rounded-xl bg-white/80 dark:bg-slate-900/70 border border-amber-200/70 dark:border-amber-800/50 p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                              {t.creatorBankSectionTitle}
                            </p>
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md">
                              <ShieldCheck className="w-3 h-3" />
                              <span>90% Auto-Split</span>
                            </span>
                          </div>

                          {paystackStatus &&
                            (!paystackStatus.secretKeyConfigured ||
                              !paystackStatus.publicKeyConfigured) && (
                              <div className="rounded-lg p-2.5 text-[11px] font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                {paystackStatus.secretKeyError ||
                                  t.paystackKeysMissingBanner}
                              </div>
                            )}

                          <div>
                            <label
                              htmlFor="vip-bank-select"
                              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                            >
                              {t.selectBankLabel}
                            </label>
                            <select
                              id="vip-bank-select"
                              value={bankCode}
                              onChange={(e) => {
                                const nextCode = e.target.value;
                                setBankCode(nextCode);
                                const found = banks.find((b) => b.code === nextCode);
                                setBankName(found ? found.name : '');
                                setAccountVerified(false);
                              }}
                              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            >
                              <option value="">-- {t.selectBankLabel} --</option>
                              {banks.map((b) => (
                                <option key={b.code} value={b.code}>
                                  {b.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label
                              htmlFor="vip-acc-num"
                              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                            >
                              {t.accountNumberLabel}
                            </label>
                            <div className="flex gap-2">
                              <input
                                id="vip-acc-num"
                                type="text"
                                inputMode="numeric"
                                maxLength={10}
                                value={accountNumber}
                                onChange={(e) => {
                                  setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
                                  setAccountVerified(false);
                                }}
                                placeholder="0123456789"
                                className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                              />
                              <button
                                type="button"
                                disabled={
                                  resolvingAccount ||
                                  !bankCode ||
                                  accountNumber.replace(/\D/g, '').length < 10
                                }
                                onClick={() => void handleVerifyBankAccount()}
                                className="min-h-[40px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0"
                              >
                                {resolvingAccount ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    <span>{t.verifyingAccountBtn}</span>
                                  </>
                                ) : (
                                  <span>{t.verifyAccountBtn}</span>
                                )}
                              </button>
                            </div>
                          </div>

                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <label
                                htmlFor="vip-acc-name"
                                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                              >
                                {t.accountNameLabel}
                              </label>
                              {accountVerified && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>{t.accountVerifiedLabel}</span>
                                </span>
                              )}
                            </div>
                            <input
                              id="vip-acc-name"
                              type="text"
                              maxLength={100}
                              value={accountName}
                              onChange={(e) => setAccountName(e.target.value)}
                              placeholder="Full Account Name"
                              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="vip-payment"
                            className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1"
                          >
                            {t.vipPaymentInfoField}
                          </label>
                          <textarea
                            id="vip-payment"
                            rows={2}
                            maxLength={500}
                            value={vipPaymentInfo}
                            onChange={(e) => setVipPaymentInfo(e.target.value)}
                            placeholder={t.vipPaymentInfoPlaceholder}
                            className="w-full p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {(mode === 'group' || mode === 'group_members') && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {t.selectMembersLabel}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {selectedIds.length + 1} {t.membersWord}
                  </span>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder={t.searchPeoplePlaceholder}
                    className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl px-2">
                  {filteredPeers.length === 0 ? (
                    <p className="py-5 px-3 text-center text-xs text-slate-500 dark:text-slate-400">
                      {q ? t.noSearchResultsHint : t.noFriendsYetDesc}
                    </p>
                  ) : (
                    filteredPeers.map((peer) => {
                      const checked = selectedIds.includes(peer.id);
                      return (
                        <button
                          key={peer.id}
                          type="button"
                          onClick={() => toggleMember(peer.id)}
                          className="w-full min-h-[52px] py-2 px-2 flex items-center justify-between gap-3 text-left"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar
                              name={peer.name}
                              src={peer.avatarUrl}
                              size="sm"
                              online={peer.isOnline}
                            />
                            <div className="min-w-0">
                              <p className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                                {peer.name}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {peer.handle}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`w-6 h-6 rounded-lg flex items-center justify-center border transition-colors shrink-0 ${
                              checked
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 dark:border-slate-600 text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {submitting
                  ? t.saving
                  : mode === 'group'
                    ? t.createGroup
                    : mode === 'group_members'
                      ? t.save
                      : t.createChannel}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
