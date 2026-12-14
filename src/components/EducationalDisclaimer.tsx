import { ShieldAlert } from 'lucide-react';

export const USY_FX_EDUCATIONAL_DISCLAIMER =
  'Usy FX Academy provides Forex education and learning tools only, not financial advice or guaranteed returns. / Usy FX Academy yana koyar da ilimi ne kawai, ba shawarar zuba jari ko garantin riba ba.';

interface EducationalDisclaimerProps {
  variant?: 'footer' | 'banner' | 'checkout' | 'dark-checkout';
  className?: string;
}

export function EducationalDisclaimer({
  variant = 'banner',
  className = '',
}: EducationalDisclaimerProps) {
  if (variant === 'footer') {
    return (
      <p
        className={`text-[10px] sm:text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 ${className}`}
      >
        {USY_FX_EDUCATIONAL_DISCLAIMER}
      </p>
    );
  }

  if (variant === 'dark-checkout') {
    return (
      <div
        className={`rounded-xl border border-amber-400/35 bg-slate-900/75 px-3 py-2 text-[11px] leading-relaxed text-amber-100 flex items-start gap-2 ${className}`}
      >
        <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
        <span>{USY_FX_EDUCATIONAL_DISCLAIMER}</span>
      </div>
    );
  }

  if (variant === 'checkout') {
    return (
      <div
        className={`rounded-xl border border-amber-200/90 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/35 px-3 py-2 text-[11px] leading-relaxed text-amber-900 dark:text-amber-200 flex items-start gap-2 ${className}`}
      >
        <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <span>{USY_FX_EDUCATIONAL_DISCLAIMER}</span>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300 flex items-start gap-2.5 ${className}`}
    >
      <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
      <span>{USY_FX_EDUCATIONAL_DISCLAIMER}</span>
    </div>
  );
}
