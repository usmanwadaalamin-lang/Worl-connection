import { Language } from '../lib/i18n';

interface LanguageSwitcherProps {
  language: Language;
  onChange: (lang: Language) => void;
  compact?: boolean;
}

// App is English-only; component retained as a no-op for compatibility.
export function LanguageSwitcher(_props: LanguageSwitcherProps) {
  return null;
}
