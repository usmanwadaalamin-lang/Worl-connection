import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export type DeveloperApiScope = 'data:read' | 'fx:tools' | 'ai:read';

export interface DeveloperApiKeyItem {
  keyHash: string;
  keyPrefix: string;
  ownerId: string;
  ownerName: string;
  label: string;
  scopes: DeveloperApiScope[];
  status: 'active' | 'revoked';
  rateLimitPerMin: number;
  createdAtLabel: string;
  createdAtMs: number;
}

const VALID_SCOPES = new Set<DeveloperApiScope>([
  'data:read',
  'fx:tools',
  'ai:read',
]);

function formatKeyDate(ts: unknown): { label: string; ms: number } {
  if (ts instanceof Timestamp) {
    const d = ts.toDate();
    return {
      ms: d.getTime(),
      label: d.toLocaleString('en-NG', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
  }
  return { label: 'Just now', ms: Date.now() };
}

export function subscribeDeveloperApiKeys(params: {
  isAdmin: boolean;
  onUpdate: (items: DeveloperApiKeyItem[]) => void;
  onError?: (err: unknown) => void;
}): () => void {
  const { isAdmin, onUpdate, onError } = params;
  if (!isAdmin) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, 'developerApiKeys'),
    orderBy('createdAt', 'desc'),
    limit(50),
  );

  return onSnapshot(
    q,
    (snap) => {
      const items: DeveloperApiKeyItem[] = snap.docs.map((d) => {
        const data = d.data();
        const created = formatKeyDate(data.createdAt);
        const scopes = Array.isArray(data.scopes)
          ? data.scopes.filter((s): s is DeveloperApiScope =>
              VALID_SCOPES.has(s as DeveloperApiScope),
            )
          : (['data:read'] as DeveloperApiScope[]);
        return {
          keyHash: typeof data.keyHash === 'string' ? data.keyHash : d.id,
          keyPrefix:
            typeof data.keyPrefix === 'string'
              ? data.keyPrefix
              : 'usyfx_live_...',
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
          ownerName:
            typeof data.ownerName === 'string' ? data.ownerName : 'Admin',
          label: typeof data.label === 'string' ? data.label : 'API Key',
          scopes: scopes.length > 0 ? scopes : ['data:read'],
          status: data.status === 'revoked' ? 'revoked' : 'active',
          rateLimitPerMin:
            typeof data.rateLimitPerMin === 'number'
              ? data.rateLimitPerMin
              : 60,
          createdAtLabel: created.label,
          createdAtMs: created.ms,
        };
      });
      onUpdate(items);
    },
    (err) => {
      onError?.(err);
      try {
        handleFirestoreError(err, OperationType.LIST, 'developerApiKeys');
      } catch {
        // Logged via handleFirestoreError
      }
    },
  );
}

export async function issueDeveloperApiKey(params: {
  label: string;
  scopes: DeveloperApiScope[];
  rateLimitPerMin: number;
  ownerName: string;
}): Promise<{
  apiKey: string;
  record: {
    keyHash: string;
    keyPrefix: string;
    label: string;
    scopes: DeveloperApiScope[];
    status: 'active';
    rateLimitPerMin: number;
  };
}> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in again.');
  }
  const idToken = await user.getIdToken();

  const cleanLabel = params.label.trim().slice(0, 80);
  const cleanScopes = Array.from(
    new Set(params.scopes.filter((s) => VALID_SCOPES.has(s))),
  ).slice(0, 3);
  const cleanRate = Math.max(
    1,
    Math.min(300, Math.round(params.rateLimitPerMin || 60)),
  );

  const res = await fetch('/api/pro-ai?op=issue-dev-key', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      label: cleanLabel,
      scopes: cleanScopes,
      rateLimitPerMin: cleanRate,
      ownerName: params.ownerName.trim().slice(0, 80),
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    apiKey?: string;
    record?: {
      keyHash: string;
      keyPrefix: string;
      label: string;
      scopes: DeveloperApiScope[];
      status: 'active';
      rateLimitPerMin: number;
    };
  };

  if (!res.ok || !payload.ok || !payload.apiKey || !payload.record) {
    throw new Error(
      payload.error || `Unable to create API key (HTTP ${res.status}).`,
    );
  }

  return {
    apiKey: payload.apiKey,
    record: payload.record,
  };
}

export async function toggleDeveloperApiKeyStatus(params: {
  keyHash: string;
  nextStatus: 'active' | 'revoked';
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'developerApiKeys', params.keyHash), {
      status: params.nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `developerApiKeys/${params.keyHash}`,
    );
  }
}

export async function deleteDeveloperApiKey(keyHash: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'developerApiKeys', keyHash));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `developerApiKeys/${keyHash}`,
    );
  }
}
