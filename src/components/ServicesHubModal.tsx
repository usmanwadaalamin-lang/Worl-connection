import {
  BadgeCheck,
  GraduationCap,
  Plus,
  ShoppingBag,
  Sparkles,
  Store,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  DataWalletSummary,
  ServiceTabId,
  VerifiedBadgeItem,
} from '../types/social';
import { Language, Translations } from '../lib/i18n';
import { useBackHandler } from '../lib/backNavigation';
import { formatNaira } from '../lib/paystack';
import { BillsUtilitiesPanel } from './services/BillsUtilitiesPanel';
import { ProAiAssistantPanel } from './services/ProAiAssistantPanel';
import { MarketplaceEscrowPanel } from './services/MarketplaceEscrowPanel';
import { VerifiedBadgePanel } from './services/VerifiedBadgePanel';
import { PaidCoursesPanel } from './services/PaidCoursesPanel';
import { EducationalDisclaimer } from './EducationalDisclaimer';

interface ServicesHubModalProps {
  isOpen: boolean;
  activeTab: ServiceTabId;
  onSelectTab: (tab: ServiceTabId) => void;
  userId: string;
  userName: string;
  userHandle: string;
  userEmail: string;
  isAdmin: boolean;
  language: Language;
  wallet: DataWalletSummary | null;
  verifiedBadges: Record<string, VerifiedBadgeItem>;
  t: Translations;
  onClose: () => void;
  onOpenFundWallet: () => void;
  onOpenAcademy?: () => void;
  onToast: (msg: string) => void;
}

export function ServicesHubModal({
  isOpen,
  activeTab,
  onSelectTab,
  userId,
  userName,
  userHandle,
  userEmail,
  isAdmin,
  language,
  wallet,
  verifiedBadges,
  t,
  onClose,
  onOpenFundWallet,
  onOpenAcademy,
  onToast,
}: ServicesHubModalProps) {
  useBackHandler(isOpen, onClose);

  if (!isOpen) return null;

  const tabs: Array<{ id: ServiceTabId; label: string; icon: typeof Zap }> = [
    { id: 'bills', label: t.serviceTabBills, icon: Zap },
    { id: 'pro_ai', label: t.serviceTabProAi, icon: Sparkles },
    { id: 'escrow', label: t.serviceTabEscrow, icon: ShoppingBag },
    { id: 'verified', label: t.serviceTabVerified, icon: BadgeCheck },
    { id: 'courses', label: t.serviceTabCourses, icon: GraduationCap },
  ];

  const walletBalance = wallet?.balanceNgn ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t.servicesHubTitle}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-3xl max-h-[92dvh] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-950 shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Store className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-white truncate">
                  {t.servicesHubTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {t.servicesHubSubtitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Services Hub"
              className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Shared Wallet Banner */}
          <div className="rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Wallet className="w-4 h-4 shrink-0 opacity-90" />
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider opacity-85">
                  {t.walletBalanceLabel}
                </div>
                <div className="text-base font-bold tabular-nums leading-tight">
                  {formatNaira(walletBalance)}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenFundWallet}
              className="min-h-[36px] px-3 rounded-xl bg-white text-emerald-700 hover:bg-emerald-50 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.fundWalletBtn}</span>
            </button>
          </div>

          {/* 5-in-1 Service Tabs */}
          <div
            role="tablist"
            aria-label={t.servicesHubTitle}
            className="flex flex-wrap items-center gap-1.5 pb-0.5"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectTab(tab.id)}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                    active
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/70 dark:bg-slate-950">
          {activeTab === 'bills' && (
            <BillsUtilitiesPanel
              userId={userId}
              userName={userName}
              userEmail={userEmail}
              isAdmin={isAdmin}
              wallet={wallet}
              t={t}
              onOpenFundWallet={onOpenFundWallet}
              onToast={onToast}
            />
          )}

          {activeTab === 'pro_ai' && (
            <ProAiAssistantPanel
              userId={userId}
              userEmail={userEmail}
              isAdmin={isAdmin}
              language={language}
              wallet={wallet}
              t={t}
              onOpenFundWallet={onOpenFundWallet}
              onToast={onToast}
            />
          )}

          {activeTab === 'escrow' && (
            <MarketplaceEscrowPanel
              userId={userId}
              userName={userName}
              userHandle={userHandle}
              userEmail={userEmail}
              isAdmin={isAdmin}
              wallet={wallet}
              verifiedBadges={verifiedBadges}
              t={t}
              onOpenFundWallet={onOpenFundWallet}
              onToast={onToast}
            />
          )}

          {activeTab === 'verified' && (
            <VerifiedBadgePanel
              userId={userId}
              userName={userName}
              userEmail={userEmail}
              wallet={wallet}
              activeBadge={verifiedBadges[userId] ?? null}
              t={t}
              onOpenFundWallet={onOpenFundWallet}
              onToast={onToast}
            />
          )}

          {activeTab === 'courses' && (
            <div className="space-y-4">
              {onOpenAcademy && (
                <div className="rounded-2xl bg-slate-950 text-white p-4 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-display font-bold text-sm text-emerald-400">
                      Usy FX Academy Classroom
                    </p>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {language === 'ha'
                        ? 'Buɗe cikakken aji mai darussa, jarabawa, Q&A, da Certificate.'
                        : 'Open the full structured LMS with weekly modules, quizzes, Q&A, and certificates.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAcademy();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    <GraduationCap className="w-4 h-4" />
                    <span>{language === 'ha' ? 'Shiga Classroom' : 'Open Classroom'}</span>
                  </button>
                </div>
              )}
              <PaidCoursesPanel
                userId={userId}
                userName={userName}
                userHandle={userHandle}
                userEmail={userEmail}
                isAdmin={isAdmin}
                wallet={wallet}
                verifiedBadges={verifiedBadges}
                t={t}
                onOpenFundWallet={onOpenFundWallet}
                onToast={onToast}
              />
            </div>
          )}
          <div className="pt-4 mt-4 border-t border-slate-200/70 dark:border-slate-800">
            <EducationalDisclaimer variant="footer" />
          </div>
        </div>
      </div>
    </div>
  );
}
