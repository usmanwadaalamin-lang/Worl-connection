import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Crown,
  ImagePlus,
  Loader2,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { analyzeForexChart } from '../../lib/thinkApi';
import { Language } from '../../lib/i18n';

interface AcademyChartAnalyzerProps {
  userId: string;
  lang: Language;
  isVip: boolean;
  isAdmin: boolean;
  onNotify?: (msg: string) => void;
}

const FREE_CHART_ANALYSIS_LIMIT = 2;

function getUsageStorageKey(userId: string): string {
  return `usyfx_chart_analyzer_uses_v1_${userId || 'guest'}`;
}

function readUsedCount(userId: string): number {
  try {
    const raw = window.localStorage.getItem(getUsageStorageKey(userId));
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function writeUsedCount(userId: string, count: number): void {
  try {
    window.localStorage.setItem(getUsageStorageKey(userId), String(Math.max(0, count)));
  } catch {
    // Ignore storage quota errors
  }
}

async function compressChartImage(file: File): Promise<{
  dataUrl: string;
  fileName: string;
}> {
  const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
  if (!allowedTypes.includes(file.type.toLowerCase())) {
    throw new Error('Please upload a PNG, JPEG, or WebP chart screenshot.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Image file is larger than 15 MB. Please choose a smaller screenshot.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  // Keep already-compact PNG/WebP/JPEG intact when under ~900 KB
  if (rawDataUrl.length <= 900_000) {
    return { dataUrl: rawDataUrl, fileName: file.name };
  }

  // Downscale large phone/desktop screenshots cleanly on canvas for reliable upload
  const compressedUrl = await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1600;
      let targetW = img.naturalWidth || img.width;
      let targetH = img.naturalHeight || img.height;
      if (targetW > maxDim || targetH > maxDim) {
        const scale = Math.min(maxDim / targetW, maxDim / targetH);
        targetW = Math.max(1, Math.round(targetW * scale));
        targetH = Math.max(1, Math.round(targetH * scale));
      }
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const encoded = canvas.toDataURL('image/jpeg', 0.86);
      resolve(encoded.length < rawDataUrl.length ? encoded : rawDataUrl);
    };
    img.onerror = () => reject(new Error('Could not process chart image.'));
    img.src = rawDataUrl;
  });

  return { dataUrl: compressedUrl, fileName: file.name };
}

const SAMPLE_PROMPTS = {
  ha: [
    'Menene yanayin trend, Support da Resistance a kan wannan chart?',
    'Fassara min candlestick patterns da price action da ke ciki.',
    'Ina liquidity zones ko break of structure yake a wannan chart?',
  ],
  en: [
    'Explain the trend direction and key support/resistance zones.',
    'What candlestick patterns and price action signals are visible here?',
    'Break down the market structure and key swing levels for study.',
  ],
};

function renderFormattedLine(line: string, idx: number) {
  const trimmed = line.trim();
  if (!trimmed) {
    return <div key={idx} className="h-2" />;
  }

  // Strip basic markdown bold markers cleanly into strong spans
  const renderInlineBold = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, pIdx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={pIdx} className="font-bold text-slate-900 dark:text-white">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={pIdx}>{part}</React.Fragment>;
    });
  };

  if (/^#{1,3}\s+/.test(trimmed)) {
    const headingText = trimmed.replace(/^#{1,3}\s+/, '');
    return (
      <h4
        key={idx}
        className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-white pt-2"
      >
        {renderInlineBold(headingText)}
      </h4>
    );
  }

  if (/^(\d+\.|[-•*])\s+/.test(trimmed)) {
    const bulletBody = trimmed.replace(/^[-•*]\s+/, '');
    return (
      <div key={idx} className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200 leading-relaxed pl-1">
        <span className="text-emerald-600 dark:text-emerald-400 font-bold select-none mt-0.5">
          •
        </span>
        <span className="flex-1">{renderInlineBold(bulletBody)}</span>
      </div>
    );
  }

  return (
    <p key={idx} className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
      {renderInlineBold(trimmed)}
    </p>
  );
}

export const AcademyChartAnalyzer: React.FC<AcademyChartAnalyzerProps> = ({
  userId,
  lang,
  isVip,
  isAdmin,
  onNotify,
}) => {
  const isHa = lang === 'ha';
  const hasUnlimitedAccess = isVip || isAdmin;

  const [usedCount, setUsedCount] = useState<number>(() => readUsedCount(userId));
  useEffect(() => {
    setUsedCount(readUsedCount(userId));
  }, [userId]);

  const remainingFree = Math.max(0, FREE_CHART_ANALYSIS_LIMIT - usedCount);
  const canAnalyze = hasUnlimitedAccess || remainingFree > 0;

  const [answerLang, setAnswerLang] = useState<'ha' | 'en'>(lang === 'ha' ? 'ha' : 'en');
  const [pairHint, setPairHint] = useState('');
  const [question, setQuestion] = useState('');
  const [imageData, setImageData] = useState<string>('');
  const [imageName, setImageName] = useState<string>('');
  const [dragActive, setDragActive] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [resultText, setResultText] = useState('');
  const [resultDisclaimer, setResultDisclaimer] = useState('');
  const [copied, setCopied] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSelectFile = async (file: File | undefined | null) => {
    if (!file) return;
    setErrorMsg('');
    try {
      const { dataUrl, fileName } = await compressChartImage(file);
      setImageData(dataUrl);
      setImageName(fileName);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isHa
            ? 'Ba a iya buɗe wannan hoton ba.'
            : 'Unable to load the selected chart screenshot.',
      );
    }
  };

  const handleClear = () => {
    setImageData('');
    setImageName('');
    setQuestion('');
    setPairHint('');
    setErrorMsg('');
    setResultText('');
    setResultDisclaimer('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (analyzing) return;

    if (!canAnalyze) {
      setErrorMsg(
        isHa
          ? 'Ka gama gwajin kyauta guda 2. Buɗe VIP don ci gaba da amfani da AI Chart Analyzer ba iyaka.'
          : 'You have used your 2 free chart analyses. Upgrade to VIP for unlimited access.',
      );
      return;
    }

    if (!imageData) {
      setErrorMsg(
        isHa
          ? 'Da fatan za a zaɓi hoton Forex chart (MT4/MT5/TradingView) tukuna.'
          : 'Please upload a Forex chart screenshot (MT4/MT5/TradingView) first.',
      );
      return;
    }

    setAnalyzing(true);
    setErrorMsg('');
    try {
      const response = await analyzeForexChart({
        imageData,
        question: question.trim(),
        language: answerLang,
        pairHint: pairHint.trim(),
      });

      setResultText(response.analysis);
      setResultDisclaimer(response.disclaimer);

      if (!hasUnlimitedAccess) {
        const nextCount = usedCount + 1;
        setUsedCount(nextCount);
        writeUsedCount(userId, nextCount);
      }

      onNotify?.(
        isHa
          ? 'An kammala nazarin chart don koyo!'
          : 'Educational chart breakdown ready!',
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isHa
            ? 'Ba a iya nazarin wannan chart a yanzu ba.'
            : 'Unable to analyze this chart right now.',
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCopy = async () => {
    if (!resultText) return;
    try {
      await navigator.clipboard.writeText(resultText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const cleanedAnalysisLines = useMemo(() => {
    if (!resultText) return [];
    return resultText.split('\n');
  }, [resultText]);

  return (
    <section className="space-y-4">
      {/* Tool Header & Access Summary */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>
              {isHa ? 'Nazarin Chart na AI · Koyo Kaɗai' : 'AI Forex Chart Analyzer · Study Tool'}
            </span>
          </div>
          <h2 className="font-display font-bold text-lg sm:text-xl text-slate-900 dark:text-white">
            {isHa
              ? 'Duba Tsarin Kasuwa, Support/Resistance da Candlesticks'
              : 'Break Down MT4, MT5 & TradingView Charts Instantly'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {isHa
              ? 'Loda hoton chart ɗinka ka yi tambaya cikin Hausa ko Turanci domin samun bayanin yanayin kasuwa don koyo.'
              : 'Upload a Forex chart screenshot and ask a question in Hausa or English to understand market structure, zones, and candlestick patterns.'}
          </p>
        </div>

        {/* Access Tier Status */}
        <div className="shrink-0">
          {isAdmin ? (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-700 dark:text-sky-300 text-xs font-bold whitespace-nowrap">
              <Shield className="w-4 h-4" />
              <span>{isHa ? 'Malami · Ba Iyaka' : 'Admin · Unlimited Access'}</span>
            </div>
          ) : isVip ? (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-xs font-bold whitespace-nowrap">
              <Crown className="w-4 h-4" />
              <span>{isHa ? 'VIP · Amfani Ba Iyaka' : 'VIP · Unlimited Access'}</span>
            </div>
          ) : (
            <div
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold whitespace-nowrap tabular-nums ${
                remainingFree > 0
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
              }`}
            >
              <span>
                {isHa
                  ? `Gwajin Kyauta: ${remainingFree} / ${FREE_CHART_ANALYSIS_LIMIT} ya rage`
                  : `Free Trial: ${remainingFree} / ${FREE_CHART_ANALYSIS_LIMIT} tries left`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Free Limit Reached Callout */}
      {!canAnalyze && (
        <div className="rounded-2xl bg-slate-950 text-white border border-amber-500/40 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider">
              <Crown className="w-4 h-4" />
              <span>{isHa ? 'Buɗe VIP Don Ci Gaba' : 'VIP Required for Unlimited Analysis'}</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              {isHa
                ? 'Ka gama gwajin kyauta guda 2 na AI Chart Analyzer. Daliban VIP suna da damar bincikar hotunan chart ba iyaka tare da dukkan darussan VIP.'
                : 'You have used both free chart analysis tries. Unlock VIP membership inside Usy FX Academy for unlimited AI chart breakdowns and VIP courses.'}
            </p>
          </div>
        </div>
      )}

      {/* Main Two-Column Analyzer Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Upload + Question Form */}
        <form
          onSubmit={(e) => void handleAnalyze(e)}
          className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-4"
        >
          {/* Screenshot Dropzone / Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {isHa ? '1. Hoton Chart (MT4 / MT5 / TradingView)' : '1. Chart Screenshot (MT4 / MT5 / TradingView)'}
              </label>
              {imageData && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isHa ? 'Cire' : 'Clear'}</span>
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleSelectFile(e.target.files?.[0])}
              className="hidden"
            />

            {!imageData ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  void handleSelectFile(e.dataTransfer.files?.[0]);
                }}
                className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors cursor-pointer space-y-2.5 ${
                  dragActive
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                    : 'border-slate-300 dark:border-slate-700 hover:border-emerald-500/70 bg-slate-50/70 dark:bg-slate-950/60'
                }`}
              >
                <div className="w-11 h-11 rounded-2xl bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <ImagePlus className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {isHa ? 'Latsa ka loda hoton chart' : 'Click or drop chart screenshot'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    PNG, JPEG, WebP · {isHa ? 'Hoton MT4, MT5 ko TradingView' : 'MT4, MT5 or TradingView'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950">
                <img
                  src={imageData}
                  alt={imageName || 'Forex chart preview'}
                  className="w-full max-h-64 object-contain mx-auto"
                />
                <div className="px-3 py-2 bg-slate-900/90 border-t border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-300">
                  <span className="truncate">{imageName || 'chart-screenshot'}</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 text-emerald-400 hover:underline font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isHa ? 'Sauya' : 'Replace'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Preferred Response Language & Optional Pair Hint */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                {isHa ? 'Harshen Amsa' : 'Explanation Language'}
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setAnswerLang('ha')}
                  className={`py-1.5 px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    answerLang === 'ha'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Hausa
                </button>
                <button
                  type="button"
                  onClick={() => setAnswerLang('en')}
                  className={`py-1.5 px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    answerLang === 'en'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  English
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="chart-pair-hint"
                className="block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                {isHa ? 'Pair / Timeframe (Ba dole ba)' : 'Pair / Timeframe (Optional)'}
              </label>
              <input
                id="chart-pair-hint"
                type="text"
                value={pairHint}
                onChange={(e) => setPairHint(e.target.value)}
                maxLength={60}
                placeholder="e.g. XAUUSD · H1"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Question Input + Sample Chips */}
          <div className="space-y-2">
            <label
              htmlFor="chart-question-input"
              className="block text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              {isHa ? '2. Tambayarka (Hausa ko English)' : '2. Your Question (Hausa or English)'}
            </label>
            <textarea
              id="chart-question-input"
              rows={3}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={1500}
              placeholder={
                answerLang === 'ha'
                  ? 'Misali: Menene trend da wuraren Support/Resistance a wannan chart?'
                  : 'e.g. What is the trend, support/resistance zones, and candlestick setup here?'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-y"
            />
            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_PROMPTS[answerLang].map((sample, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setQuestion(sample)}
                  className="text-left px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-[11px] font-medium text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700 transition-colors cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={analyzing || !canAnalyze || !imageData}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isHa ? 'Ana Nazari...' : 'Analyzing Chart...'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{isHa ? 'Bincika Chart' : 'Analyze Chart'}</span>
                </>
              )}
            </button>
            {(imageData || question || resultText) && (
              <button
                type="button"
                onClick={handleClear}
                disabled={analyzing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isHa ? 'Sabonta' : 'Reset'}</span>
              </button>
            )}
          </div>
        </form>

        {/* Right: Structured Educational Analysis Output */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-6 min-h-[340px] flex flex-col justify-between space-y-4">
          {!resultText && !analyzing && (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Sparkles className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md">
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                  {isHa
                    ? 'Sakamakon Nazarin Chart Zai Bayyana Anan'
                    : 'Your Educational Chart Breakdown Appears Here'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isHa
                    ? 'Loda hoton MT4, MT5 ko TradingView a gefen hagu sannan ka danna "Bincika Chart" domin ganin trend, support/resistance da candlestick patterns.'
                    : 'Upload an MT4, MT5, or TradingView screenshot on the left and click "Analyze Chart" to inspect trend structure, key zones, and candlestick patterns.'}
                </p>
              </div>
            </div>
          )}

          {analyzing && (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12 space-y-3">
              <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
              <div className="space-y-1">
                <p className="font-display font-bold text-sm text-slate-900 dark:text-white">
                  {isHa
                    ? 'Ana karanta tsarin chart da kyandir...'
                    : 'Reading chart structure, zones & candlesticks...'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isHa ? 'Wannan zai ɗauki sakan kaɗan.' : 'This usually takes a few seconds.'}
                </p>
              </div>
            </div>
          )}

          {resultText && !analyzing && (
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                      {isHa ? 'Bayanin Tsarin Chart (Don Koyo)' : 'Chart Structure Breakdown'}
                    </h3>
                    {pairHint && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{pairHint}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{isHa ? 'An Kwafi' : 'Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{isHa ? 'Kwafi' : 'Copy'}</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="space-y-1.5">
                  {cleanedAnalysisLines.map((line, i) => renderFormattedLine(line, i))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
                <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {resultDisclaimer || 'Educational purposes only, not financial advice.'}
                  </span>
                  {isHa && (
                    <span className="block text-[11px] mt-0.5">
                      Don koyo da horo kawai — ba shawarar kuɗi ko umarnin saye/sayarwa ba ce.
                    </span>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
