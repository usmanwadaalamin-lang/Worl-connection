import { ArrowLeft, ShieldCheck, FileText } from 'lucide-react';
import { Language } from '../lib/i18n';
import { LanguageSwitcher } from './LanguageSwitcher';
import { EducationalDisclaimer } from './EducationalDisclaimer';

export type LegalDocKind = 'privacy' | 'terms';

interface LegalPageProps {
  kind: LegalDocKind;
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  onNavigateKind: (kind: LegalDocKind) => void;
  onBack: () => void;
}

export function LegalPage({
  kind,
  language,
  onChangeLanguage,
  onNavigateKind,
  onBack,
}: LegalPageProps) {
  const isPrivacy = kind === 'privacy';
  const isHa = language === 'ha';

  return (
    <div className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-4 py-6 sm:py-10">
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isHa ? 'Koma USY FX' : 'Back to USY FX'}</span>
          </button>

          <LanguageSwitcher
            language={language}
            onChange={onChangeLanguage}
            compact
          />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                {isPrivacy ? (
                  <ShieldCheck className="w-5 h-5" />
                ) : (
                  <FileText className="w-5 h-5" />
                )}
              </div>
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                  {isPrivacy
                    ? isHa
                      ? 'Dokar Sirri — USY FX'
                      : 'Privacy Policy — USY FX'
                    : isHa
                      ? 'Ka’idojin Amfani — USY FX'
                      : 'Terms of Service — USY FX'}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  USY FX Community &amp; Education Platform — operated under World Connection
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigateKind('privacy')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  isPrivacy
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {isHa ? 'Dokar Sirri' : 'Privacy Policy'}
              </button>
              <button
                type="button"
                onClick={() => onNavigateKind('terms')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  !isPrivacy
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {isHa ? 'Ka’idojin Amfani' : 'Terms of Service'}
              </button>
            </div>
          </div>

          {isPrivacy ? (
            <div className="space-y-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              <section className="space-y-1.5">
                <h2 className="font-semibold text-slate-900 dark:text-slate-100">
                  {isHa ? '1. Bayanan da Muke Karɓa' : '1. Information We Collect'}
                </h2>
                <p>
                  {isHa
                    ? 'Idan ka yi rajista ko ka shiga USY FX (ta Google, Email, ko Lambar Waya), muna adana sunanka, adireshin email ko lambar wayarka, da hoton profile don ƙirƙirar asusunka da kuma haɗa ka da ɗaliban kasuwanci da al’umma.'
                    : 'When you sign in to USY FX (via Google Sign-In, Email, or Phone), we store your display name, email address or phone number, and optional profile photo solely to create your account and enable community and educational interactions.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="font-semibold text-slate-900 dark:text-slate-100">
                  {isHa ? '2. Yadda Muke Amfani da Bayanai' : '2. How We Use Your Data'}
                </h2>
                <p>
                  {isHa
                    ? 'Ana amfani da bayananka ne kaɗai don ba ka damar yin hira (chat), kiran murya da bidiyo, shiga groups da channels na koyon trading, amfani da AI, da kuma biyan kuɗin Paystack a cikin USY FX. Ba ma sayar da bayananka ga kowa.'
                    : 'Your data is used strictly to power messaging, voice notes, voice/video calls, study groups, VIP channels, AI learning tools, and Paystack-verified services inside USY FX. We never sell your personal information to third parties.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="font-semibold text-slate-900 dark:text-slate-100">
                  {isHa ? '3. Tsaro, Biyan Kuɗi da Kulawa' : '3. Data Security, Payments & Control'}
                </h2>
                <p>
                  {isHa
                    ? 'Ana kiyaye asusunka da saƙonninka ta hanyar tsarin tsaro na Firebase Authentication da Cloud Firestore. Biyan kuɗi ta Paystack yana ƙarƙashin tsarin World Connection don tabbatar da tsaro da bin ƙa’ida. Kana iya sabunta sunanka ko bayananka a shafin Profile a kowane lokaci.'
                    : 'Accounts and messages are protected using Firebase Authentication and Cloud Firestore security rules. Payments processed via Paystack operate under the registered World Connection merchant entity for compliance clarity. You can update your profile details or sign out at any time from your Profile page.'}
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              <section className="space-y-1.5">
                <h2 className="font-semibold text-slate-900 dark:text-slate-100">
                  {isHa ? '1. Girmama Juna da Ilimi' : '1. Community & Educational Conduct'}
                </h2>
                <p>
                  {isHa
                    ? 'USY FX dandali ne na koyon kasuwanci (trading education), tattaunawa cikin girmamawa, da haɗin kai. Abubuwan da ake tattaunawa don ilimi ne kaɗai, kuma ana sa ran kowane memba ya guji cin zarafi, yaudara, ko yaɗa abubuwan da suka saɓa wa doka.'
                    : 'USY FX is a respectful trading education, AI learning, and community communication platform. Content shared on the platform is for educational purposes, and members agree not to post abusive content, spam, impersonation, or unlawful material.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="font-semibold text-slate-900 dark:text-slate-100">
                  {isHa ? '2. Asusun Mai Amfani' : '2. User Accounts'}
                </h2>
                <p>
                  {isHa
                    ? 'Kowanne mai amfani yana da alhakin kiyaye sirrin asusunsa da na’urar da yake shiga da ita. Ba a yarda a yi amfani da sunan wani ba don yaudara.'
                    : 'You are responsible for maintaining the security of your sign-in credentials and device access, and for all activity under your account.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="font-semibold text-slate-900 dark:text-slate-100">
                  {isHa ? '3. Sabis da Canje-Canje' : '3. Service Availability'}
                </h2>
                <p>
                  {isHa
                    ? 'Ana samar da USY FX a halin yanzu don taimakawa al’umma haɗuwa da koyon kasuwanci cikin sauƙi, kuma ana iya inganta fasaloli a kowane lokaci don ƙara inganci.'
                    : 'USY FX is provided to support trading education and community learning, and features may be updated or improved over time to enhance reliability and safety.'}
                </p>
              </section>
            </div>
          )}

          <footer className="pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 text-center space-y-2">
            <p>
              USY FX Community &amp; Education Platform — operated under World Connection
            </p>
            <EducationalDisclaimer variant="footer" />
          </footer>
        </div>
      </div>
    </div>
  );
}
