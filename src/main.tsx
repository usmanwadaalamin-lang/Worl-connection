import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { loadPublicConfig } from './lib/publicConfig.ts';
import './index.css';

// Google Maps Platform Case A Quota Defense (Tier 1 global listener)
if (typeof window !== 'undefined') {
  const win = window as Window & { gm_authFailure?: () => void };
  const prevAuthFailure = win.gm_authFailure;
  win.gm_authFailure = () => {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    if (typeof prevAuthFailure === 'function') {
      prevAuthFailure();
    }
  };
  const origConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    try {
      const joined = args
        .map((a) => {
          if (typeof a === 'string') return a;
          if (a instanceof Error) return a.message || a.name;
          return '';
        })
        .join(' ');
      if (
        joined.includes('OverQuotaMapError') ||
        joined.includes('QuotaExceededError')
      ) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    } catch {
      // Never block console.error
    }
    origConsoleError.apply(console, args);
  };
}

if (typeof window !== 'undefined') {
  void loadPublicConfig();
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    navigator.serviceWorker
      .getRegistrations()
      .then(async (registrations) => {
        if (registrations.length > 0) {
          await Promise.all(registrations.map((reg) => reg.unregister()));
          if ('caches' in window) {
            const keys = await caches.keys().catch(() => []);
            await Promise.all(
              keys
                .filter((k) => k.startsWith('usy-fx-'))
                .map((k) => caches.delete(k)),
            );
          }
        }
      })
      .catch(() => {});
  } else {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((registration) => {
          registration.update().catch(() => {});
          window.addEventListener('online', () => {
            registration.update().catch(() => {});
          });
        })
        .catch(() => {
          // Ignore registration issues in unsupported or restricted environments
        });
    });
  }
}
