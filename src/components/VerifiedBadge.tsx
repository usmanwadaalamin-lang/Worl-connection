import { BadgeCheck } from 'lucide-react';

interface VerifiedBadgeProps {
  verified?: boolean;
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function VerifiedBadge({
  verified,
  label = 'Verified Member',
  size = 'sm',
  className = '',
}: VerifiedBadgeProps) {
  if (!verified) return null;
  const iconSize = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  return (
    <span
      title={label}
      aria-label={label}
      className={`inline-flex items-center justify-center shrink-0 text-sky-500 dark:text-sky-400 ${className}`}
    >
      <BadgeCheck className={`${iconSize} fill-sky-500/15 stroke-[2.25]`} />
    </span>
  );
}
