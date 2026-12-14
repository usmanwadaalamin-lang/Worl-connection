import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calculator, RotateCcw, TrendingUp } from 'lucide-react';
import { Language } from '../../lib/i18n';

interface AcademyLotSizeCalculatorProps {
  lang: Language;
}

interface PairSpec {
  symbol: string;
  label: string;
  category: 'Major' | 'Gold' | 'JPY' | 'Cross';
  defaultPipValueUsdPerLot: number;
  pipSizeLabel: string;
  unitsPerLot: number;
  unitLabel: string;
  noteEn: string;
  noteHa: string;
}

const CURRENCY_PAIRS: PairSpec[] = [
  {
    symbol: 'EUR/USD',
    label: 'EUR/USD',
    category: 'Major',
    defaultPipValueUsdPerLot: 10,
    pipSizeLabel: '0.0001',
    unitsPerLot: 100_000,
    unitLabel: 'units',
    noteEn: 'Fixed $10.00 per pip per 1.00 standard lot (USD quote).',
    noteHa: 'Dala $10.00 ga kowane pip a kan 1.00 standard lot.',
  },
  {
    symbol: 'GBP/USD',
    label: 'GBP/USD',
    category: 'Major',
    defaultPipValueUsdPerLot: 10,
    pipSizeLabel: '0.0001',
    unitsPerLot: 100_000,
    unitLabel: 'units',
    noteEn: 'Fixed $10.00 per pip per 1.00 standard lot (USD quote).',
    noteHa: 'Dala $10.00 ga kowane pip a kan 1.00 standard lot.',
  },
  {
    symbol: 'AUD/USD',
    label: 'AUD/USD',
    category: 'Major',
    defaultPipValueUsdPerLot: 10,
    pipSizeLabel: '0.0001',
    unitsPerLot: 100_000,
    unitLabel: 'units',
    noteEn: 'Fixed $10.00 per pip per 1.00 standard lot (USD quote).',
    noteHa: 'Dala $10.00 ga kowane pip a kan 1.00 standard lot.',
  },
  {
    symbol: 'NZD/USD',
    label: 'NZD/USD',
    category: 'Major',
    defaultPipValueUsdPerLot: 10,
    pipSizeLabel: '0.0001',
    unitsPerLot: 100_000,
    unitLabel: 'units',
    noteEn: 'Fixed $10.00 per pip per 1.00 standard lot (USD quote).',
    noteHa: 'Dala $10.00 ga kowane pip a kan 1.00 standard lot.',
  },
  {
    symbol: 'XAU/USD',
    label: 'XAU/USD (Gold)',
    category: 'Gold',
    defaultPipValueUsdPerLot: 10,
    pipSizeLabel: '0.10',
    unitsPerLot: 100,
    unitLabel: 'oz',
    noteEn: '100 oz standard contract · 1 pip = $0.10 price move ($10/pip per 1.00 lot).',
    noteHa: '100 oz a kowace standard lot · pip 1 = motsin $0.10 ($10/pip).',
  },
  {
    symbol: 'USD/JPY',
    label: 'USD/JPY',
    category: 'JPY',
    defaultPipValueUsdPerLot: 6.67,
    pipSizeLabel: '0.01',
    unitsPerLot: 100_000,
    unitLabel: 'units',
    noteEn: 'Approx. $6.67/pip at 150.00 USD/JPY (adjust pip value below if needed).',
    noteHa: 'Kusan $6.67/pip idan USD/JPY yana 150.00 (kana iya gyara darajar pip).',
  },
  {
    symbol: 'EUR/JPY',
    label: 'EUR/JPY',
    category: 'JPY',
    defaultPipValueUsdPerLot: 6.67,
    pipSizeLabel: '0.01',
    unitsPerLot: 100_000,
    unitLabel: 'units',
    noteEn: 'Approx. $6.67/pip at 150.00 USD/JPY (adjust pip value below if needed).',
    noteHa: 'Kusan $6.67/pip idan USD/JPY yana 150.00 (kana iya gyara darajar pip).',
  },
  {
    symbol: 'GBP/JPY',
    label: 'GBP/JPY',
    category: 'JPY',
    defaultPipValueUsdPerLot: 6.67,
    pipSizeLabel: '0.01',
    unitsPerLot: 100_000,
    unitLabel: 'units',
    noteEn: 'Approx. $6.67/pip at 150.00 USD/JPY (adjust pip value below if needed).',
    noteHa: 'Kusan $6.67/pip idan USD/JPY yana 150.00 (kana iya gyara darajar pip).',
  },
  {
    symbol: 'USD/CAD',
    label: 'USD/CAD',
    category: 'Major',
    defaultPipValueUsdPerLot: 7.25,
    pipSizeLabel: '0.0001',
    unitsPerLot: 100_000,
    unitLabel: 'units',
    noteEn: 'Approx. $7.25/pip at 1.3800 USD/CAD (adjust pip value below if needed).',
    noteHa: 'Kusan $7.25/pip idan USD/CAD yana 1.3800 (kana iya gyara darajar pip).',
  },
  {
    symbol: 'USD/CHF',
    label: 'USD/CHF',
    category: 'Major',
    defaultPipValueUsdPerLot: 11.36,
    pipSizeLabel: '0.0001',
    unitsPerLot: 100_000,
    unitLabel: 'units',
    noteEn: 'Approx. $11.36/pip at 0.8800 USD/CHF (adjust pip value below if needed).',
    noteHa: 'Kusan $11.36/pip idan USD/CHF yana 0.8800 (kana iya gyara darajar pip).',
  },
  {
    symbol: 'EUR/GBP',
    label: 'EUR/GBP',
    category: 'Cross',
    defaultPipValueUsdPerLot: 12.7,
    pipSizeLabel: '0.0001',
    unitsPerLot: 100_000,
    unitLabel: 'units',
    noteEn: 'Approx. $12.70/pip at 1.2700 GBP/USD (adjust pip value below if needed).',
    noteHa: 'Kusan $12.70/pip idan GBP/USD yana 1.2700 (kana iya gyara darajar pip).',
  },
];

const RISK_PRESETS = [0.5, 1, 2, 3, 5];
const BALANCE_PRESETS = [100, 500, 1000, 5000, 10000];
const SL_PRESETS = [10, 20, 30, 50, 100];

export const AcademyLotSizeCalculator: React.FC<AcademyLotSizeCalculatorProps> = ({
  lang,
}) => {
  const isHa = lang === 'ha';

  const [balanceInput, setBalanceInput] = useState('1000');
  const [riskPctInput, setRiskPctInput] = useState('1');
  const [stopLossInput, setStopLossInput] = useState('25');
  const [selectedSymbol, setSelectedSymbol] = useState('EUR/USD');
  const [customPipValueInput, setCustomPipValueInput] = useState('');

  const pairSpec = useMemo(
    () =>
      CURRENCY_PAIRS.find((p) => p.symbol === selectedSymbol) ?? CURRENCY_PAIRS[0],
    [selectedSymbol],
  );

  const balance = Math.max(0, Number(balanceInput) || 0);
  const riskPct = Math.max(0, Math.min(100, Number(riskPctInput) || 0));
  const stopLossPips = Math.max(0, Number(stopLossInput) || 0);

  const effectivePipValuePerLot = useMemo(() => {
    const parsed = Number(customPipValueInput);
    if (customPipValueInput.trim() !== '' && Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
    return pairSpec.defaultPipValueUsdPerLot;
  }, [customPipValueInput, pairSpec.defaultPipValueUsdPerLot]);

  const results = useMemo(() => {
    const riskAmountUsd = balance * (riskPct / 100);
    const valid =
      balance > 0 && riskPct > 0 && stopLossPips > 0 && effectivePipValuePerLot > 0;
    const standardLots = valid
      ? riskAmountUsd / (stopLossPips * effectivePipValuePerLot)
      : 0;
    const miniLots = standardLots * 10;
    const microLots = standardLots * 100;
    const positionUnits = standardLots * pairSpec.unitsPerLot;
    const positionPipValue = standardLots * effectivePipValuePerLot;

    const minBrokerLot = 0.01;
    const minLotRiskUsd =
      valid && standardLots > 0 && standardLots < minBrokerLot
        ? minBrokerLot * stopLossPips * effectivePipValuePerLot
        : 0;
    const minLotRiskPct =
      balance > 0 && minLotRiskUsd > 0 ? (minLotRiskUsd / balance) * 100 : 0;

    return {
      valid,
      riskAmountUsd,
      standardLots,
      miniLots,
      microLots,
      positionUnits,
      positionPipValue,
      minLotRiskUsd,
      minLotRiskPct,
      reward1to2Usd: riskAmountUsd * 2,
      reward1to3Usd: riskAmountUsd * 3,
    };
  }, [
    balance,
    riskPct,
    stopLossPips,
    effectivePipValuePerLot,
    pairSpec.unitsPerLot,
  ]);

  const handlePairChange = (nextSymbol: string) => {
    setSelectedSymbol(nextSymbol);
    setCustomPipValueInput('');
  };

  const handleReset = () => {
    setBalanceInput('1000');
    setRiskPctInput('1');
    setStopLossInput('25');
    setSelectedSymbol('EUR/USD');
    setCustomPipValueInput('');
  };

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Calculator className="w-4 h-4 shrink-0" />
            <span>
              {isHa ? 'Kula da Riba da Asara' : 'Position Sizing & Risk Tool'}
            </span>
          </div>
          <h2 className="font-display font-bold text-lg sm:text-xl text-slate-900 dark:text-white">
            {isHa
              ? 'Lissafin Lot Size da Adadin Haɗari ($)'
              : 'Forex Lot Size & Risk Calculator'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            {isHa
              ? 'Shigar da kuɗin asusunka, kashi na haɗari (%), Stop Loss (pips), da pair domin samun daidaitaccen Lot Size nan take.'
              : 'Enter your account balance, risk percentage, stop loss in pips, and pair to compute your exact position size instantly.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 self-start sm:self-center cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{isHa ? 'Mayar da Farko' : 'Reset'}</span>
        </button>
      </div>

      {/* Main Split: Inputs + Live Output */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Input Controls */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          {/* Currency Pair Selector */}
          <div className="space-y-1.5">
            <label
              htmlFor="lot-pair-select"
              className="block text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              {isHa ? 'Zaɓi Pair / Kasuwa' : 'Currency Pair / Instrument'}
            </label>
            <select
              id="lot-pair-select"
              value={selectedSymbol}
              onChange={(e) => handlePairChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {CURRENCY_PAIRS.map((pair) => (
                <option key={pair.symbol} value={pair.symbol}>
                  {pair.label} · (${pair.defaultPipValueUsdPerLot.toFixed(2)}/pip per 1.00 lot)
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isHa ? pairSpec.noteHa : pairSpec.noteEn}
            </p>
          </div>

          {/* Account Balance ($) */}
          <div className="space-y-1.5">
            <label
              htmlFor="lot-balance-input"
              className="block text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              {isHa ? 'Kuɗin Asusu (Account Balance $)' : 'Account Balance ($)'}
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                $
              </span>
              <input
                id="lot-balance-input"
                type="number"
                min="0"
                step="any"
                value={balanceInput}
                onChange={(e) => setBalanceInput(e.target.value)}
                placeholder="1000"
                className="w-full pl-8 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {BALANCE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setBalanceInput(String(preset))}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold tabular-nums border transition-colors cursor-pointer ${
                    Number(balanceInput) === preset
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  ${preset.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          {/* Risk (%) + Stop Loss (pips) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="lot-risk-input"
                className="block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                {isHa ? 'Kashi na Haɗari (Risk %)' : 'Risk Percentage (%)'}
              </label>
              <div className="relative">
                <input
                  id="lot-risk-input"
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={riskPctInput}
                  onChange={(e) => setRiskPctInput(e.target.value)}
                  placeholder="1"
                  className="w-full pl-3.5 pr-8 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                  %
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {RISK_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRiskPctInput(String(preset))}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold tabular-nums border transition-colors cursor-pointer ${
                      Number(riskPctInput) === preset
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="lot-sl-input"
                className="block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                {isHa ? 'Stop Loss (Pips)' : 'Stop Loss (Pips)'}
              </label>
              <div className="relative">
                <input
                  id="lot-sl-input"
                  type="number"
                  min="0"
                  step="any"
                  value={stopLossInput}
                  onChange={(e) => setStopLossInput(e.target.value)}
                  placeholder="25"
                  className="w-full pl-3.5 pr-12 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                  pips
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {SL_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setStopLossInput(String(preset))}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold tabular-nums border transition-colors cursor-pointer ${
                      Number(stopLossInput) === preset
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Optional Custom Pip Value Override */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label
              htmlFor="lot-pipvalue-input"
              className="text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              {isHa
                ? 'Darajar Pip ga 1.00 Lot ($)'
                : 'Pip Value per 1.00 Standard Lot ($)'}
            </label>
            <div className="flex items-center gap-2">
              <div className="relative w-32">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                  $
                </span>
                <input
                  id="lot-pipvalue-input"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={customPipValueInput}
                  onChange={(e) => setCustomPipValueInput(e.target.value)}
                  placeholder={pairSpec.defaultPipValueUsdPerLot.toFixed(2)}
                  className="w-full pl-7 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              {customPipValueInput && (
                <button
                  type="button"
                  onClick={() => setCustomPipValueInput('')}
                  className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                >
                  {isHa ? 'Default' : 'Default'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: Instant Calculation Results */}
        <div className="lg:col-span-6 space-y-4">
          {/* Primary Result Card */}
          <div className="rounded-2xl bg-slate-950 text-white border border-slate-800 p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-400">
              <span>{pairSpec.label} · 1 pip = {pairSpec.pipSizeLabel}</span>
              <span className="font-mono tabular-nums">
                ${effectivePipValuePerLot.toFixed(2)}/pip/lot
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-emerald-400">
                  {isHa ? 'Lot Size da Aka Shawarta' : 'Recommended Lot Size'}
                </p>
                <p className="font-mono text-3xl sm:text-4xl font-extrabold tracking-tight text-white tabular-nums">
                  {results.valid ? results.standardLots.toFixed(2) : '0.00'}
                </p>
                <p className="text-xs text-slate-400">
                  {isHa ? 'Standard Lots (1.00)' : 'Standard Lots'}
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-semibold text-amber-400">
                  {isHa ? 'Adadin Haɗari (Risk Amount)' : 'Risk Amount ($)'}
                </p>
                <p className="font-mono text-3xl sm:text-4xl font-extrabold tracking-tight text-white tabular-nums">
                  ${results.riskAmountUsd.toFixed(2)}
                </p>
                <p className="text-xs text-slate-400 tabular-nums">
                  {riskPct}% {isHa ? 'na asusun' : 'of'} ${balance.toLocaleString()}
                </p>
              </div>
            </div>

            {/* Secondary Lot & Unit Breakdown */}
            <div className="pt-4 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <p className="text-slate-400">{isHa ? 'Mini Lots (0.1)' : 'Mini Lots (0.1)'}</p>
                <p className="font-mono font-bold text-sm text-white tabular-nums mt-0.5">
                  {results.valid ? results.miniLots.toFixed(2) : '0.00'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">{isHa ? 'Micro Lots (0.01)' : 'Micro Lots (0.01)'}</p>
                <p className="font-mono font-bold text-sm text-white tabular-nums mt-0.5">
                  {results.valid ? results.microLots.toFixed(2) : '0.00'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">{isHa ? 'Adadin Units' : 'Position Size'}</p>
                <p className="font-mono font-bold text-sm text-white tabular-nums mt-0.5">
                  {results.valid
                    ? `${Math.round(results.positionUnits).toLocaleString()} ${pairSpec.unitLabel}`
                    : `0 ${pairSpec.unitLabel}`}
                </p>
              </div>
              <div>
                <p className="text-slate-400">{isHa ? 'Kowane Pip' : 'Trade Pip Value'}</p>
                <p className="font-mono font-bold text-sm text-emerald-400 tabular-nums mt-0.5">
                  ${results.valid ? results.positionPipValue.toFixed(2) : '0.00'}/pip
                </p>
              </div>
            </div>

            {/* Minimum 0.01 Broker Lot Warning */}
            {results.valid && results.standardLots > 0 && results.standardLots < 0.01 && (
              <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 p-3 flex items-start gap-2.5 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {isHa
                    ? `Lot size da aka lissafa (${results.standardLots.toFixed(3)}) ya yi ƙasa da mafi ƙarancin 0.01 a MT4/MT5. Idan ka buɗe 0.01 lot da ${stopLossPips} pips SL, haɗarinka zai kai $${results.minLotRiskUsd.toFixed(2)} (${results.minLotRiskPct.toFixed(1)}%).`
                    : `Calculated size (${results.standardLots.toFixed(3)}) is below the 0.01 broker minimum. Opening 0.01 lot with a ${stopLossPips}-pip SL risks $${results.minLotRiskUsd.toFixed(2)} (${results.minLotRiskPct.toFixed(1)}% of balance).`}
                </span>
              </div>
            )}
          </div>

          {/* Risk-to-Reward Quick Targets */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
              <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>
                {isHa
                  ? 'Manufar Riba (Risk-to-Reward Targets)'
                  : 'Reward Targets at Standard Ratios'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3 space-y-0.5">
                <p className="text-slate-500 dark:text-slate-400">
                  1:2 R:R ({stopLossPips * 2} pips)
                </p>
                <p className="font-mono font-bold text-base text-emerald-600 dark:text-emerald-400 tabular-nums">
                  +${results.reward1to2Usd.toFixed(2)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3 space-y-0.5">
                <p className="text-slate-500 dark:text-slate-400">
                  1:3 R:R ({stopLossPips * 3} pips)
                </p>
                <p className="font-mono font-bold text-base text-emerald-600 dark:text-emerald-400 tabular-nums">
                  +${results.reward1to3Usd.toFixed(2)}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isHa
                ? 'Formula: Lot Size = (Balance × Risk%) ÷ (Stop Loss Pips × Pip Value).'
                : 'Formula: Lot Size = (Account Balance × Risk%) ÷ (Stop Loss Pips × Pip Value).'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
