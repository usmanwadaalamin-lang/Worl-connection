export interface RuntimePublicConfig {
  paystackPublicKey: string;
  paystackPublicKeyMode: 'live' | 'test' | 'unconfigured';
  paystackPublicKeyError: string | null;
  cloudinaryCloudName: string;
  cloudinaryUploadPreset: string;
}

const DEFAULT_RUNTIME_CONFIG: RuntimePublicConfig = {
  paystackPublicKey: '',
  paystackPublicKeyMode: 'unconfigured',
  paystackPublicKeyError: null,
  cloudinaryCloudName: '',
  cloudinaryUploadPreset: '',
};

let cachedConfig: RuntimePublicConfig | null = null;
let inflightPromise: Promise<RuntimePublicConfig> | null = null;

function sanitizePaystackPublicKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let cleaned = raw.trim().replace(/^['"]+|['"]+$/g, '').trim();
  if (cleaned.startsWith('VITE_PAYSTACK_PUBLIC_KEY=')) {
    cleaned = cleaned
      .slice('VITE_PAYSTACK_PUBLIC_KEY='.length)
      .trim()
      .replace(/^['"]+|['"]+$/g, '')
      .trim();
  }
  if (cleaned.startsWith('PAYSTACK_PUBLIC_KEY=')) {
    cleaned = cleaned
      .slice('PAYSTACK_PUBLIC_KEY='.length)
      .trim()
      .replace(/^['"]+|['"]+$/g, '')
      .trim();
  }
  if (cleaned.startsWith('sk_')) return '';
  return cleaned.startsWith('pk_live_') || cleaned.startsWith('pk_test_')
    ? cleaned
    : '';
}

export function getRuntimePublicConfig(): RuntimePublicConfig {
  return cachedConfig ?? DEFAULT_RUNTIME_CONFIG;
}

export async function loadPublicConfig(
  forceRefresh = false,
): Promise<RuntimePublicConfig> {
  if (!forceRefresh && cachedConfig) {
    return cachedConfig;
  }
  if (!forceRefresh && inflightPromise) {
    return inflightPromise;
  }

  inflightPromise = (async () => {
    try {
      const res = await fetch('/api/public-config', {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        return cachedConfig ?? DEFAULT_RUNTIME_CONFIG;
      }
      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const paystackPublicKey = sanitizePaystackPublicKey(
        data.paystackPublicKey,
      );
      const next: RuntimePublicConfig = {
        paystackPublicKey,
        paystackPublicKeyMode: paystackPublicKey.startsWith('pk_live_')
          ? 'live'
          : paystackPublicKey.startsWith('pk_test_')
            ? 'test'
            : 'unconfigured',
        paystackPublicKeyError:
          typeof data.paystackPublicKeyError === 'string' &&
          data.paystackPublicKeyError.trim()
            ? data.paystackPublicKeyError.trim()
            : null,
        cloudinaryCloudName:
          typeof data.cloudinaryCloudName === 'string'
            ? data.cloudinaryCloudName.trim()
            : '',
        cloudinaryUploadPreset:
          typeof data.cloudinaryUploadPreset === 'string'
            ? data.cloudinaryUploadPreset.trim()
            : '',
      };
      cachedConfig = next;
      return next;
    } catch {
      return cachedConfig ?? DEFAULT_RUNTIME_CONFIG;
    } finally {
      inflightPromise = null;
    }
  })();

  return inflightPromise;
}
