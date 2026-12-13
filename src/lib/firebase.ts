import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function hasValidFirebaseConfigShape(): boolean {
  const projectId = String(firebaseConfig.projectId || '').trim();
  const apiKey = String(firebaseConfig.apiKey || '').trim();
  const dbId = String(firebaseConfig.firestoreDatabaseId || '').trim();
  if (!projectId || !apiKey || !dbId) return false;
  if (projectId === 'remixed-project-id' || apiKey.includes('YOUR_')) {
    return false;
  }
  return true;
}

if (typeof window !== 'undefined' && hasValidFirebaseConfigShape()) {
  const g = globalThis as typeof globalThis & {
    __wcFirestoreLogFilterInstalled?: boolean;
  };
  if (!g.__wcFirestoreLogFilterInstalled) {
    g.__wcFirestoreLogFilterInstalled = true;
    const originalConsoleError = console.error.bind(console);
    console.error = (...args: unknown[]) => {
      const combined = args
        .map((item) => (typeof item === 'string' ? item : ''))
        .join(' ');
      if (
        combined.includes('@firebase/firestore') &&
        combined.includes('Could not reach Cloud Firestore backend.')
      ) {
        console.warn(...args);
        return;
      }
      originalConsoleError(...args);
    };
  }
}

function createFirestoreDb() {
  const networkSettings =
    typeof window !== 'undefined'
      ? {
          experimentalAutoDetectLongPolling: true,
          ignoreUndefinedProperties: true,
        }
      : { ignoreUndefinedProperties: true };

  try {
    return initializeFirestore(
      app,
      {
        ...networkSettings,
        localCache: memoryLocalCache(),
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreDb();
export const auth = getAuth(app);
export const storage = getStorage(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isTransientOfflineError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  if (code === 'unavailable') return true;
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();
  return (
    msg.includes('client is offline') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('could not reach cloud firestore') ||
    msg.includes('offline_transient')
  );
}

async function waitBrieflyForOnline(delayMs: number): Promise<void> {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await new Promise<void>((resolve) => {
      const timer = window.setTimeout(() => {
        window.removeEventListener('online', onOnline);
        resolve();
      }, delayMs);
      const onOnline = () => {
        window.clearTimeout(timer);
        window.removeEventListener('online', onOnline);
        resolve();
      };
      window.addEventListener('online', onOnline, { once: true });
    });
    return;
  }
  await new Promise((resolve) => window.setTimeout(resolve, delayMs));
}

export async function retryOnOffline<T>(
  fn: () => Promise<T>,
  attempts = 3,
): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isTransientOfflineError(error) || i === attempts - 1) {
        throw error;
      }
      await waitBrieflyForOnline(900 * (i + 1));
    }
  }
  throw lastError;
}

async function waitForBootSettle(): Promise<void> {
  if (typeof window === 'undefined') return;

  const waitLoad =
    typeof document !== 'undefined' && document.readyState !== 'complete'
      ? new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 2500);
          window.addEventListener(
            'load',
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        })
      : Promise.resolve();

  const waitVisible =
    typeof document !== 'undefined' && document.visibilityState === 'hidden'
      ? new Promise<void>((resolve) => {
          const onVis = () => {
            if (document.visibilityState === 'visible') {
              document.removeEventListener('visibilitychange', onVis);
              resolve();
            }
          };
          document.addEventListener('visibilitychange', onVis);
        })
      : Promise.resolve();

  const waitAuth = Promise.race([
    auth.authStateReady().catch(() => undefined),
    new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
  ]);

  await Promise.all([waitLoad, waitVisible, waitAuth]);
}

async function verifyFirestoreEndpointReachable(): Promise<
  'reachable' | 'misconfigured' | 'network_error'
> {
  if (typeof fetch !== 'function') return 'network_error';
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId,
    )}/databases/${encodeURIComponent(
      firebaseConfig.firestoreDatabaseId,
    )}/documents/test/connection?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (res.status === 200 || res.status === 401 || res.status === 403) {
      return 'reachable';
    }
    if (res.status === 400 || res.status === 404) {
      return 'misconfigured';
    }
    return 'network_error';
  } catch {
    return 'network_error';
  }
}

async function testConnection() {
  if (!hasValidFirebaseConfigShape()) {
    console.error('Please check your Firebase configuration.');
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }

  await waitForBootSettle();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const isOfflineErr =
      msg.includes('the client is offline') || msg.includes('unavailable');
    if (!isOfflineErr) {
      // Reached Firestore backend (e.g., permission-denied on test/connection) -> healthy connection.
      return;
    }

    const endpointStatus = await verifyFirestoreEndpointReachable();
    if (endpointStatus === 'misconfigured') {
      console.error('Please check your Firebase configuration.');
      return;
    }
    if (endpointStatus === 'reachable') {
      await new Promise((resolve) => window.setTimeout(resolve, 1500));
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch {
        // Ignore transient delay on weak mobile connections; SDK auto-reconnects.
      }
      return;
    }

    if (typeof navigator === 'undefined' || navigator.onLine) {
      console.warn(
        'Firestore endpoint temporarily unreachable; the SDK will reconnect automatically.',
      );
    }
  }
}

void testConnection();
