import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  KeyRound,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { Language } from '../../lib/i18n';
import {
  deleteDeveloperApiKey,
  DeveloperApiKeyItem,
  DeveloperApiScope,
  issueDeveloperApiKey,
  subscribeDeveloperApiKeys,
  toggleDeveloperApiKeyStatus,
} from '../../lib/firestoreDeveloperKeys';
import { useBackHandler } from '../../lib/backNavigation';

interface DeveloperApiModalProps {
  isOpen: boolean;
  isAdmin: boolean;
  adminName: string;
  lang: Language;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

type TestEndpointId = 'health' | 'data-plans' | 'fx/lot-size' | 'ai/ask';

const ALL_SCOPES: Array<{
  id: DeveloperApiScope;
  enTitle: string;
  haTitle: string;
  enDesc: string;
  haDesc: string;
}> = [
  {
    id: 'data:read',
    enTitle: 'data:read',
    haTitle: 'data:read',
    enDesc: 'Read live Nigerian mobile data plans catalog',
    haDesc: 'Karanta jerin tsare-tsaren data na layukan Najeriya',
  },
  {
    id: 'fx:tools',
    enTitle: 'fx:tools',
    haTitle: 'fx:tools',
    enDesc: 'Calculate Forex lot size, risk & R:R ratio',
    haDesc: 'Lissafin Forex Lot Size, haɗari da riba (R:R)',
  },
  {
    id: 'ai:read',
    enTitle: 'ai:read',
    haTitle: 'ai:read',
    enDesc: 'Educational Forex Q&A assistant (HA/EN)',
    haDesc: 'Tambayoyin koyon Forex ta AI (Hausa/Turanci)',
  },
];

export const DeveloperApiModal: React.FC<DeveloperApiModalProps> = ({
  isOpen,
  isAdmin,
  adminName,
  lang,
  onClose,
  onNotify,
}) => {
  const ha = lang === 'ha';
  useBackHandler(isOpen, onClose);

  const [keys, setKeys] = useState<DeveloperApiKeyItem[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(true);
  const [keysError, setKeysError] = useState<string | null>(null);

  const [labelInput, setLabelInput] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<DeveloperApiScope[]>([
    'data:read',
    'fx:tools',
    'ai:read',
  ]);
  const [rateLimitInput, setRateLimitInput] = useState('60');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [newlyIssuedKey, setNewlyIssuedKey] = useState<string | null>(null);
  const [newlyIssuedLabel, setNewlyIssuedLabel] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyHash, setBusyHash] = useState<string | null>(null);

  // Interactive API Tester state (in-memory only)
  const [activeTab, setActiveTab] = useState<'keys' | 'docs'>('keys');
  const [testKeyInput, setTestKeyInput] = useState('');
  const [testEndpoint, setTestEndpoint] = useState<TestEndpointId>('health');
  const [testBodyInput, setTestBodyInput] = useState(
    JSON.stringify(
      {
        pair: 'EURUSD',
        accountBalance: 500,
        riskPercent: 1,
        stopLossPips: 25,
        takeProfitPips: 75,
      },
      null,
      2,
    ),
  );
  const [testRunning, setTestRunning] = useState(false);
  const [testStatus, setTestStatus] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<string>('');

  useEffect(() => {
    if (!isOpen || !isAdmin) return;
    setLoadingKeys(true);
    setKeysError(null);
    const unsub = subscribeDeveloperApiKeys({
      isAdmin,
      onUpdate: (items) => {
        setKeys(items);
        setLoadingKeys(false);
      },
      onError: (err) => {
        setLoadingKeys(false);
        setKeysError(
          err instanceof Error ? err.message : 'Unable to load API keys.',
        );
      },
    });
    return () => unsub();
  }, [isOpen, isAdmin]);

  useEffect(() => {
    if (testEndpoint === 'fx/lot-size') {
      setTestBodyInput(
        JSON.stringify(
          {
            pair: 'EURUSD',
            accountBalance: 500,
            riskPercent: 1,
            stopLossPips: 25,
            takeProfitPips: 75,
          },
          null,
          2,
        ),
      );
    } else if (testEndpoint === 'ai/ask') {
      setTestBodyInput(
        JSON.stringify(
          {
            prompt: ha
              ? 'Menene ma’anar Pip da Lot Size a Forex?'
              : 'Explain what a pip and lot size mean in Forex.',
            language: ha ? 'ha' : 'en',
          },
          null,
          2,
        ),
      );
    }
  }, [testEndpoint, ha]);

  const baseOrigin = useMemo(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
    return 'https://your-usyfx-domain.com';
  }, []);

  const sampleKeyForSnippet =
    newlyIssuedKey || testKeyInput.trim() || 'usyfx_live_YOUR_API_KEY_HERE';

  const curlSnippet = useMemo(() => {
    const url = `${baseOrigin}/api/v1/${testEndpoint}`;
    if (testEndpoint === 'health' || testEndpoint === 'data-plans') {
      return `curl -X GET "${url}" \\\n  -H "x-api-key: ${sampleKeyForSnippet}"`;
    }
    return `curl -X POST "${url}" \\\n  -H "Content-Type: application/json" \\\n  -H "x-api-key: ${sampleKeyForSnippet}" \\\n  -d '${testBodyInput.replace(/\s+/g, ' ').trim()}'`;
  }, [baseOrigin, sampleKeyForSnippet, testBodyInput, testEndpoint]);

  const jsSnippet = useMemo(() => {
    const url = `${baseOrigin}/api/v1/${testEndpoint}`;
    if (testEndpoint === 'health' || testEndpoint === 'data-plans') {
      return `const res = await fetch("${url}", {\n  headers: { "x-api-key": "${sampleKeyForSnippet}" }\n});\nconst data = await res.json();\nconsole.log(data);`;
    }
    return `const res = await fetch("${url}", {\n  method: "POST",\n  headers: {\n    "Content-Type": "application/json",\n    "x-api-key": "${sampleKeyForSnippet}"\n  },\n  body: JSON.stringify(${testBodyInput.trim()})\n});\nconst data = await res.json();\nconsole.log(data);`;
  }, [baseOrigin, sampleKeyForSnippet, testBodyInput, testEndpoint]);

  if (!isOpen || !isAdmin) return null;

  const toggleScope = (scope: DeveloperApiScope) => {
    setSelectedScopes((prev) => {
      if (prev.includes(scope)) {
        return prev.length > 1 ? prev.filter((s) => s !== scope) : prev;
      }
      return [...prev, scope];
    });
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
      onNotify(ha ? 'An kwafa!' : 'Copied!');
    } catch {
      onNotify(ha ? 'Ba a iya kwafa ba.' : 'Unable to copy.');
    }
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    const cleanLabel = labelInput.trim();
    if (cleanLabel.length < 2) {
      setCreateError(
        ha
          ? 'Shigar da sunan maɓallin API (aƙalla haruffa 2).'
          : 'Enter a key label (at least 2 characters).',
      );
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      const result = await issueDeveloperApiKey({
        label: cleanLabel,
        scopes: selectedScopes,
        rateLimitPerMin: Number(rateLimitInput) || 60,
        ownerName: adminName || 'USY FX Admin',
      });
      setNewlyIssuedKey(result.apiKey);
      setNewlyIssuedLabel(result.record.label);
      setTestKeyInput(result.apiKey);
      setLabelInput('');
      onNotify(
        ha
          ? 'An ƙirƙiri sabon maɓallin API na USY FX!'
          : 'New USY FX API key created!',
      );
    } catch (err) {
      setCreateError(
        err instanceof Error
          ? err.message
          : ha
            ? 'Ba a iya ƙirƙirar maɓallin API ba.'
            : 'Unable to create API key.',
      );
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (item: DeveloperApiKeyItem) => {
    if (busyHash) return;
    const nextStatus = item.status === 'active' ? 'revoked' : 'active';
    setBusyHash(item.keyHash);
    try {
      await toggleDeveloperApiKeyStatus({
        keyHash: item.keyHash,
        nextStatus,
      });
      onNotify(
        nextStatus === 'revoked'
          ? ha
            ? 'An kashe maɓallin API.'
            : 'API key revoked.'
          : ha
            ? 'An sake kunna maɓallin API.'
            : 'API key reactivated.',
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to update API key.',
      );
    } finally {
      setBusyHash(null);
    }
  };

  const handleDeleteKey = async (item: DeveloperApiKeyItem) => {
    if (busyHash) return;
    setBusyHash(item.keyHash);
    try {
      await deleteDeveloperApiKey(item.keyHash);
      onNotify(ha ? 'An goge maɓallin API.' : 'API key deleted.');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to delete API key.',
      );
    } finally {
      setBusyHash(null);
    }
  };

  const handleRunLiveTest = async () => {
    const key = testKeyInput.trim();
    if (!key) {
      onNotify(
        ha
          ? 'Shigar da maɓallin API (usyfx_live_...) don gwadawa.'
          : 'Paste an API key (usyfx_live_...) to test.',
      );
      return;
    }
    setTestRunning(true);
    setTestStatus(null);
    setTestResult('');
    try {
      const isGet =
        testEndpoint === 'health' || testEndpoint === 'data-plans';
      const res = await fetch(`/api/v1/${testEndpoint}`, {
        method: isGet ? 'GET' : 'POST',
        headers: {
          'x-api-key': key,
          ...(isGet ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(isGet ? {} : { body: testBodyInput }),
      });
      setTestStatus(res.status);
      const text = await res.text();
      try {
        setTestResult(JSON.stringify(JSON.parse(text), null, 2));
      } catch {
        setTestResult(text);
      }
    } catch (err) {
      setTestStatus(0);
      setTestResult(
        err instanceof Error ? err.message : 'Network error during test.',
      );
    } finally {
      setTestRunning(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={ha ? 'Manajan API Key na USY FX' : 'USY FX Developer API Portal'}
    >
      <div className="w-full sm:max-w-3xl max-h-[92dvh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold truncate">
                {ha
                  ? 'USY FX Developer API & Maɓallan API'
                  : 'USY FX Developer API & Keys'}
              </h2>
              <p className="text-xs text-emerald-200/90 truncate">
                {ha
                  ? 'Ƙirƙiri maɓallan API na manhajarka domin haɗa wasu apps ko bots'
                  : 'Issue scoped API keys so external apps & partners can connect to USY FX'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 shrink-0 bg-slate-50/70 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab('keys')}
            className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'keys'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>
              {ha ? 'Maɓallan API' : 'API Keys'} ({keys.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('docs')}
            className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'docs'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>
              {ha ? 'Gwajin API & Takardu' : 'Docs & Live Tester'}
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {newlyIssuedKey && (
            <div className="rounded-2xl border-2 border-emerald-500/60 bg-emerald-50/90 dark:bg-emerald-950/40 p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-sm">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {ha
                      ? `Sabon Maɓallinka (${newlyIssuedLabel}) — Kwafi Yanzu!`
                      : `Your New API Key (${newlyIssuedLabel}) — Copy Now!`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setNewlyIssuedKey(null)}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {ha ? 'Rufe' : 'Dismiss'}
                </button>
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {ha
                    ? 'Don tsaro, ba a adana ainihin wannan maɓallin a database ba. Idan ka rufe nan ba za ka sake ganinsa duka ba.'
                    : 'For security, the full raw key is never stored and will not be shown again once dismissed.'}
                </span>
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-2.5 rounded-xl bg-slate-900 text-emerald-300 text-xs font-mono break-all select-all">
                  {newlyIssuedKey}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy('new-key', newlyIssuedKey)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'new-key' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{ha ? 'Kwafi' : 'Copy'}</span>
                </button>
              </div>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setTestKeyInput(newlyIssuedKey);
                    setActiveTab('docs');
                  }}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 underline underline-offset-2"
                >
                  {ha
                    ? 'Gwada wannan maɓallin yanzu →'
                    : 'Test this key in Live Tester →'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'keys' ? (
            <>
              {/* Create Key Form */}
              <form
                onSubmit={(e) => void handleCreateKey(e)}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                    {ha ? 'Ƙirƙiri Sabon Maɓallin API' : 'Create New API Key'}
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    SHA-256 Protected
                  </span>
                </div>

                {createError && (
                  <div className="rounded-xl p-2.5 text-xs font-medium bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                    {createError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="dev-key-label"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      {ha ? 'Sunan Manhaja / Aboki' : 'App / Partner Label'}
                    </label>
                    <input
                      id="dev-key-label"
                      type="text"
                      maxLength={80}
                      value={labelInput}
                      onChange={(e) => setLabelInput(e.target.value)}
                      placeholder={
                        ha
                          ? 'Misali: Partner Mobile App ko Telegram Bot'
                          : 'e.g. Partner Mobile App or Telegram Bot'
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="dev-key-rate"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      {ha ? 'Iyaka (req / minti)' : 'Rate Limit (req/min)'}
                    </label>
                    <input
                      id="dev-key-rate"
                      type="number"
                      min={1}
                      max={300}
                      value={rateLimitInput}
                      onChange={(e) => setRateLimitInput(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {ha ? 'Izinin Aiki (Scopes)' : 'Allowed Scopes'}
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {ALL_SCOPES.map((sc) => {
                      const active = selectedScopes.includes(sc.id);
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() => toggleScope(sc.id)}
                          className={`p-2.5 rounded-xl border text-left transition-all ${
                            active
                              ? 'border-emerald-500 bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <code className="text-xs font-bold">
                              {ha ? sc.haTitle : sc.enTitle}
                            </code>
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold ${
                                active
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-200 dark:bg-slate-700'
                              }`}
                            >
                              {active ? '✓' : ''}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] leading-snug opacity-85">
                            {ha ? sc.haDesc : sc.enDesc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={creating}
                    className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    {creating ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    <span>
                      {creating
                        ? ha
                          ? 'Ana ƙirƙira...'
                          : 'Generating...'
                        : ha
                          ? 'Ƙirƙiri API Key'
                          : 'Generate API Key'}
                    </span>
                  </button>
                </div>
              </form>

              {/* Issued Keys List */}
              <div className="space-y-2.5">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  {ha ? 'Maɓallan da Aka Ƙirƙira' : 'Issued API Keys'}
                </h3>

                {keysError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {keysError}
                  </p>
                )}

                {loadingKeys ? (
                  <div className="py-8 flex items-center justify-center text-slate-500 gap-2 text-xs">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{ha ? 'Ana lodawa...' : 'Loading API keys...'}</span>
                  </div>
                ) : keys.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {ha
                      ? 'Ba ka ƙirƙiri kowane Developer API Key tukuna ba. Yi amfani da fom ɗin sama don fara wa.'
                      : 'No Developer API keys created yet. Use the form above to generate your first key.'}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {keys.map((item) => {
                      const isBusy = busyHash === item.keyHash;
                      const isActive = item.status === 'active';
                      return (
                        <div
                          key={item.keyHash}
                          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                                {item.label}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                  isActive
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                }`}
                              >
                                {isActive
                                  ? ha
                                    ? 'Yana Aiki'
                                    : 'Active'
                                  : ha
                                    ? 'An Kashe'
                                    : 'Revoked'}
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {item.rateLimitPerMin} req/min
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                              <code className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px]">
                                {item.keyPrefix}••••••••••••
                              </code>
                              <span>·</span>
                              <span>{item.createdAtLabel}</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {item.scopes.map((sc) => (
                                <code
                                  key={sc}
                                  className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-700 dark:text-slate-300"
                                >
                                  {sc}
                                </code>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleStatus(item)}
                              className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                                isActive
                                  ? 'border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                  : 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                              }`}
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>
                                {isActive
                                  ? ha
                                    ? 'Dakatar'
                                    : 'Revoke'
                                  : ha
                                    ? 'Kunna'
                                    : 'Activate'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteKey(item)}
                              aria-label={ha ? 'Goge maɓalli' : 'Delete key'}
                              className="min-h-[36px] min-w-[36px] rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Live Tester & Docs Tab */
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  {ha
                    ? 'Gwada Tashoshin API Kai Tsaye'
                    : 'Interactive Endpoint Tester'}
                </h3>

                <div>
                  <label
                    htmlFor="api-tester-key"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {ha
                      ? 'Maɓallin API (x-api-key)'
                      : 'API Key Header (x-api-key)'}
                  </label>
                  <input
                    id="api-tester-key"
                    type="password"
                    value={testKeyInput}
                    onChange={(e) => setTestKeyInput(e.target.value)}
                    placeholder="usyfx_live_..."
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {ha ? 'Zaɓi Endpoint' : 'Select Endpoint'}
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'health', label: 'GET /health' },
                        { id: 'data-plans', label: 'GET /data-plans' },
                        { id: 'fx/lot-size', label: 'POST /fx/lot-size' },
                        { id: 'ai/ask', label: 'POST /ai/ask' },
                      ] as Array<{ id: TestEndpointId; label: string }>
                    ).map((ep) => (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() => setTestEndpoint(ep.id)}
                        className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-mono font-semibold transition-colors ${
                          testEndpoint === ep.id
                            ? 'border-emerald-500 bg-emerald-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {ep.label}
                      </button>
                    ))}
                  </div>
                </div>

                {(testEndpoint === 'fx/lot-size' ||
                  testEndpoint === 'ai/ask') && (
                  <div>
                    <label
                      htmlFor="api-tester-body"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      JSON Body
                    </label>
                    <textarea
                      id="api-tester-body"
                      rows={5}
                      value={testBodyInput}
                      onChange={(e) => setTestBodyInput(e.target.value)}
                      className="w-full p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={testRunning}
                    onClick={() => void handleRunLiveTest()}
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    {testRunning ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {testRunning
                        ? ha
                          ? 'Ana gwadawa...'
                          : 'Running...'
                        : ha
                          ? 'Gwada Endpoint'
                          : 'Run Live Test'}
                    </span>
                  </button>
                </div>

                {testStatus !== null && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {ha ? 'Sakamako' : 'Response'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-mono font-bold ${
                          testStatus >= 200 && testStatus < 300
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}
                      >
                        HTTP {testStatus}
                      </span>
                    </div>
                    <pre className="max-h-56 overflow-auto p-3 rounded-xl bg-slate-950 text-emerald-300 text-[11px] font-mono leading-relaxed">
                      {testResult}
                    </pre>
                  </div>
                )}
              </div>

              {/* Code Snippets */}
              <div className="space-y-3">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      cURL
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('curl', curlSnippet)}
                      className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{ha ? 'Kwafi' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre className="p-3 rounded-xl bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto">
                    {curlSnippet}
                  </pre>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      JavaScript (fetch)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('js', jsSnippet)}
                      className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{ha ? 'Kwafi' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre className="p-3 rounded-xl bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto">
                    {jsSnippet}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
