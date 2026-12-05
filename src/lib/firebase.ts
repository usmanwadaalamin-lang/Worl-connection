import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentSingleTabManager,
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
        localCache: persistentLocalCache({
          tabManager: persistentSingleTabManager({ forceOwnership: true }),
        }),
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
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
}

export const db = createFirestoreDb();
export const auth = getAuth(app);
export const storage = getStorage(app);

if (typeof window !== 'undefined') {
  let hiddenAtMs = 0;
  let cyclingNetwork = false;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    void disableNetwork(db).catch(() => {});
  }

  window.addEventListener('offline', () => {
    void disableNetwork(db).catch(() => {});
  });

  window.addEventListener('online', () => {
    void enableNetwork(db).catch(() => {});
  });

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtMs = Date.now();
        return;
      }
      if (
        document.visibilityState === 'visible' &&
        hiddenAtMs > 0 &&
        Date.now() - hiddenAtMs >= 6000 &&
        !cyclingNetwork &&
        (typeof navigator === 'undefined' || navigator.onLine !== false)
      ) {
        hiddenAtMs = 0;
        cyclingNetwork = true;
        void disableNetwork(db)
          .catch(() => {})
          .finally(() => {
            window.setTimeout(() => {
              void enableNetwork(db)
                .catch(() => {})
                .finally(() => {
                  cyclingNetwork = false;
                });
            }, 120);
          });
      }
    });
  }
}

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
      void enableNetwork(db).catch(() => {});
    }
  }
}

void testConnection();
