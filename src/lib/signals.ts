import type {
  GoPayEmasQuote,
  GoPayQuoteOptions,
  PricePoint,
  RecommendationContext,
  RecommendationSignal,
  SignalCategoryScore,
  SignalFactor,
  SignalPositionAdvice,
  StrategyHorizon,
} from "./types";

const DEFAULT_DIGITAL_SPREAD_PCT = 2.5;
const DEFAULT_DIGITAL_MARKUP_PCT = 1.2;
const DEFAULT_BUY_TAX_PCT = 0.25; // PMK 48/2023 PPh 22 NPWP reference rate

function roundToNearestHundred(value: number): number {
  return Math.round(value / 100) * 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampNonNegative(value: number, fallback = 0): number {
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

export function formatRp(
  amount: number | null | undefined,
  options?: { withPrefix?: boolean; fallback?: string }
): string {
  const { withPrefix = true, fallback = "--" } = options ?? {};
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return fallback;
  }
  const rounded = Math.round(amount);
  const absFormatted = Math.abs(rounded).toLocaleString("id-ID");
  const sign = rounded < 0 ? "-" : "";
  return withPrefix ? `${sign}Rp ${absFormatted}` : `${sign}${absFormatted}`;
}

export function formatRpSigned(
  amount: number | null | undefined,
  options?: { withPrefix?: boolean; fallback?: string }
): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return options?.fallback ?? "--";
  }
  const rounded = Math.round(amount);
  const formatted = formatRp(rounded, options);
  return rounded > 0 ? `+${formatted}` : formatted;
}

export function formatRpPerGram(
  amount: number | null | undefined,
  options?: { fallback?: string }
): string {
  const fallback = options?.fallback ?? "--";
  const base = formatRp(amount, { withPrefix: true, fallback });
  return base === fallback ? base : `${base}/g`;
}

export function formatRpCompact(
  amount: number | null | undefined,
  options?: { fallback?: string }
): string {
  const fallback = options?.fallback ?? "--";
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return fallback;
  }
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toLocaleString("id-ID", {
      maximumFractionDigits: 2,
    })} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toLocaleString("id-ID", {
      maximumFractionDigits: 2,
    })} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${(abs / 1_000).toLocaleString("id-ID", {
      maximumFractionDigits: 1,
    })} rb`;
  }
  return formatRp(amount, { withPrefix: true, fallback });
}

function finalizeGoPayQuote(params: {
  buyIdrPerGram: number;
  sellIdrPerGram: number;
  mode: "estimated" | "custom";
  basisLabel: string;
  updatedAt: string;
  options?: GoPayQuoteOptions;
}): GoPayEmasQuote {
  const buyIdrPerGram = Math.max(0, Math.round(params.buyIdrPerGram));
  const sellIdrPerGram = Math.max(0, Math.round(params.sellIdrPerGram));
  const spreadIdr = Math.max(0, buyIdrPerGram - sellIdrPerGram);
  const spreadPct =
    buyIdrPerGram > 0
      ? Number(((spreadIdr / buyIdrPerGram) * 100).toFixed(2))
      : 0;

  const buyTaxPct = clampNonNegative(
    params.options?.buyTaxPct ?? DEFAULT_BUY_TAX_PCT,
    DEFAULT_BUY_TAX_PCT
  );
  const sellTaxPct = clampNonNegative(params.options?.sellTaxPct ?? 0, 0);
  const adminFeeIdr = Math.max(0, Math.round(params.options?.adminFeeIdr ?? 0));

  const buyTaxIdrPerGram = Math.round(buyIdrPerGram * (buyTaxPct / 100));
  const sellTaxIdrPerGram = Math.round(sellIdrPerGram * (sellTaxPct / 100));
  const effectiveBuyIdrPerGram = buyIdrPerGram + buyTaxIdrPerGram;
  const effectiveSellIdrPerGram = Math.max(0, sellIdrPerGram - sellTaxIdrPerGram);
  const effectiveSpreadIdr = Math.max(
    0,
    effectiveBuyIdrPerGram - effectiveSellIdrPerGram
  );
  const effectiveSpreadPct =
    effectiveBuyIdrPerGram > 0
      ? Number(((effectiveSpreadIdr / effectiveBuyIdrPerGram) * 100).toFixed(2))
      : 0;
  const breakEvenRisePct =
    effectiveSellIdrPerGram > 0
      ? Number(
          (
            ((effectiveBuyIdrPerGram - effectiveSellIdrPerGram) /
              effectiveSellIdrPerGram) *
            100
          ).toFixed(2)
        )
      : 0;

  const feeParts = [
    buyTaxPct > 0 ? `PPh 22 buy ${buyTaxPct.toFixed(2)}%` : "No buy tax",
    sellTaxPct > 0 ? `sell tax ${sellTaxPct.toFixed(2)}%` : null,
    adminFeeIdr > 0 ? `${formatRp(adminFeeIdr)} admin/tx` : "Rp 0 admin/tx",
  ].filter(Boolean);

  return {
    buyIdrPerGram,
    sellIdrPerGram,
    spreadIdr,
    spreadPct,
    buyTaxPct,
    buyTaxIdrPerGram,
    sellTaxPct,
    sellTaxIdrPerGram,
    adminFeeIdr,
    effectiveBuyIdrPerGram,
    effectiveSellIdrPerGram,
    effectiveSpreadIdr,
    effectiveSpreadPct,
    breakEvenRisePct,
    feeNotes: feeParts.join(" · "),
    mode: params.mode,
    basisLabel: params.basisLabel,
    updatedAt: params.updatedAt,
  };
}

export function deriveEstimatedGoPayQuote(
  spotIdrPerGram: number,
  updatedAt: string,
  spreadPctOrOptions: number | GoPayQuoteOptions = DEFAULT_DIGITAL_SPREAD_PCT,
  extraOptions?: GoPayQuoteOptions
): GoPayEmasQuote {
  const options: GoPayQuoteOptions =
    typeof spreadPctOrOptions === "number"
      ? { ...extraOptions, spreadPct: spreadPctOrOptions }
      : { ...spreadPctOrOptions, ...extraOptions };

  const spreadPct = Math.min(
    25,
    clampNonNegative(options.spreadPct ?? DEFAULT_DIGITAL_SPREAD_PCT, DEFAULT_DIGITAL_SPREAD_PCT)
  );
  const markupPct = Math.min(
    25,
    clampNonNegative(options.markupPct ?? DEFAULT_DIGITAL_MARKUP_PCT, DEFAULT_DIGITAL_MARKUP_PCT)
  );

  const safeSpot = Math.max(0, spotIdrPerGram);
  const buyIdrPerGram = roundToNearestHundred(safeSpot * (1 + markupPct / 100));
  const sellIdrPerGram = roundToNearestHundred(
    buyIdrPerGram * (1 - spreadPct / 100)
  );

  return finalizeGoPayQuote({
    buyIdrPerGram,
    sellIdrPerGram,
    mode: "estimated",
    basisLabel: `Estimated from live IDR spot (${spreadPct.toFixed(1)}% digital spread model)`,
    updatedAt,
    options,
  });
}

export function buildCustomGoPayQuote(
  buyIdrPerGram: number,
  sellIdrPerGram: number,
  updatedAt: string,
  options?: GoPayQuoteOptions
): GoPayEmasQuote {
  return finalizeGoPayQuote({
    buyIdrPerGram,
    sellIdrPerGram,
    mode: "custom",
    basisLabel: "User-entered GoPay Emas in-app rate",
    updatedAt,
    options,
  });
}

export interface QuoteTransactionBreakdown {
  grams: number;
  grossBuyIdr: number;
  buyTaxIdr: number;
  adminFeeIdr: number;
  totalBuyOutlayIdr: number;
  effectiveBuyPerGramIdr: number;
  grossSellIdr: number;
  sellTaxIdr: number;
  netSellProceedsIdr: number;
  instantSpreadLossIdr: number;
  breakEvenRisePct: number;
}

export function calculateNetQuoteBreakdown(
  grams: number,
  quote: GoPayEmasQuote
): QuoteTransactionBreakdown {
  const safeGrams = Math.max(0, Number.isFinite(grams) ? grams : 0);
  const grossBuyIdr = Math.round(safeGrams * quote.buyIdrPerGram);
  const buyTaxIdr = Math.round(safeGrams * quote.buyTaxIdrPerGram);
  const adminFeeIdr = safeGrams > 0 ? quote.adminFeeIdr : 0;
  const totalBuyOutlayIdr = grossBuyIdr + buyTaxIdr + adminFeeIdr;
  const effectiveBuyPerGramIdr =
    safeGrams > 0 ? Math.round(totalBuyOutlayIdr / safeGrams) : quote.effectiveBuyIdrPerGram;

  const grossSellIdr = Math.round(safeGrams * quote.sellIdrPerGram);
  const sellTaxIdr = Math.round(safeGrams * quote.sellTaxIdrPerGram);
  const netSellProceedsIdr = Math.max(0, grossSellIdr - sellTaxIdr);
  const instantSpreadLossIdr = totalBuyOutlayIdr - netSellProceedsIdr;
  const breakEvenRisePct =
    netSellProceedsIdr > 0
      ? Number(
          (((totalBuyOutlayIdr - netSellProceedsIdr) / netSellProceedsIdr) * 100).toFixed(2)
        )
      : quote.breakEvenRisePct;

  return {
    grams: safeGrams,
    grossBuyIdr,
    buyTaxIdr,
    adminFeeIdr,
    totalBuyOutlayIdr,
    effectiveBuyPerGramIdr,
    grossSellIdr,
    sellTaxIdr,
    netSellProceedsIdr,
    instantSpreadLossIdr,
    breakEvenRisePct,
  };
}

export function enrichHistoryWithMovingAverages(history: PricePoint[]): PricePoint[] {
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const closes: number[] = [];
  let sum7 = 0;
  let sum20 = 0;

  return sorted.map((pt) => {
    const validClose = Number.isFinite(pt.spotIdrPerGram) && pt.spotIdrPerGram > 0;
    if (validClose) {
      closes.push(pt.spotIdrPerGram);
      sum7 += pt.spotIdrPerGram;
      sum20 += pt.spotIdrPerGram;
      if (closes.length > 7) sum7 -= closes[closes.length - 8];
      if (closes.length > 20) sum20 -= closes[closes.length - 21];
    }

    const sma7Idr =
      validClose && closes.length >= 7 ? Math.round(sum7 / 7) : null;
    const sma20Idr =
      validClose && closes.length >= 20 ? Math.round(sum20 / 20) : null;

    return {
      ...pt,
      sma7Idr,
      sma20Idr,
    };
  });
}

function simpleMovingAverage(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const slice = values.slice(-period);
  const sum = slice.reduce((acc, v) => acc + v, 0);
  return Math.round(sum / period);
}

function computeEmaSeries(values: number[], period: number): number[] {
  if (values.length < period) return [];
  const k = 2 / (period + 1);
  const initialSma =
    values.slice(0, period).reduce((acc, v) => acc + v, 0) / period;
  const out: number[] = [initialSma];
  for (let i = period; i < values.length; i++) {
    const prev = out[out.length - 1];
    out.push(values[i] * k + prev * (1 - k));
  }
  return out;
}

function computeMacd(values: number[]) {
  if (values.length < 35) {
    // Fallback when fewer than 35 points: compute raw EMA12/EMA26 if >= 26
    const ema12All = computeEmaSeries(values, 12);
    const ema26All = computeEmaSeries(values, 26);
    const ema12Idr = ema12All.length > 0 ? Math.round(ema12All[ema12All.length - 1]) : null;
    const ema26Idr = ema26All.length > 0 ? Math.round(ema26All[ema26All.length - 1]) : null;
    const macdLineIdr =
      ema12Idr !== null && ema26Idr !== null ? ema12Idr - ema26Idr : null;
    return {
      ema12Idr,
      ema26Idr,
      macdLineIdr,
      macdSignalIdr: null,
      macdHistogramIdr: null,
      macdHistogramSlopeIdr: null,
    };
  }

  const ema12 = computeEmaSeries(values, 12);
  const ema26 = computeEmaSeries(values, 26);
  // Align ema12 (starts at index 11) with ema26 (starts at index 25 -> offset 14)
  const macdSeries = ema26.map((v26, idx) => ema12[idx + 14] - v26);
  const signalSeries = computeEmaSeries(macdSeries, 9);

  const ema12Idr = Math.round(ema12[ema12.length - 1]);
  const ema26Idr = Math.round(ema26[ema26.length - 1]);
  const macdLineIdr = Math.round(macdSeries[macdSeries.length - 1]);
  const macdSignalIdr =
    signalSeries.length > 0
      ? Math.round(signalSeries[signalSeries.length - 1])
      : null;

  const histogramSeries =
    signalSeries.length > 0
      ? signalSeries.map((sig, idx) => macdSeries[idx + 8] - sig)
      : [];
  const macdHistogramIdr =
    histogramSeries.length > 0
      ? Math.round(histogramSeries[histogramSeries.length - 1])
      : null;
  const macdHistogramSlopeIdr =
    histogramSeries.length >= 3
      ? Math.round(
          histogramSeries[histogramSeries.length - 1] -
            histogramSeries[histogramSeries.length - 3]
        )
      : null;

  return {
    ema12Idr,
    ema26Idr,
    macdLineIdr,
    macdSignalIdr,
    macdHistogramIdr,
    macdHistogramSlopeIdr,
  };
}

function computeBollinger20(values: number[], currentSpotIdr: number) {
  if (values.length < 20 || currentSpotIdr <= 0) {
    return {
      bollingerUpperIdr: null,
      bollingerLowerIdr: null,
      zScore20d: null,
    };
  }
  const slice = values.slice(-20);
  const mean = slice.reduce((acc, v) => acc + v, 0) / slice.length;
  const variance =
    slice.reduce((acc, v) => acc + (v - mean) ** 2, 0) / slice.length;
  const stdDev = Math.sqrt(variance);
  if (!Number.isFinite(stdDev) || stdDev <= 0) {
    return {
      bollingerUpperIdr: Math.round(mean),
      bollingerLowerIdr: Math.round(mean),
      zScore20d: 0,
    };
  }
  return {
    bollingerUpperIdr: Math.round(mean + 2 * stdDev),
    bollingerLowerIdr: Math.round(mean - 2 * stdDev),
    zScore20d: Number(((currentSpotIdr - mean) / stdDev).toFixed(2)),
  };
}

function computeRsi14(values: number[]): number | null {
  const period = 14;
  if (values.length <= period) return null;

  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(1));
}

function computeAtr14(points: PricePoint[]): number | null {
  const period = 14;
  if (points.length <= period) return null;

  const trueRanges: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const prevClose = points[i - 1].spotIdrPerGram;
    const curClose = points[i].spotIdrPerGram;
    const curHigh =
      points[i].highIdrPerGram && points[i].highIdrPerGram! >= curClose
        ? points[i].highIdrPerGram!
        : curClose;
    const curLow =
      points[i].lowIdrPerGram && points[i].lowIdrPerGram! <= curClose
        ? points[i].lowIdrPerGram!
        : curClose;

    const tr = Math.max(
      curHigh - curLow,
      Math.abs(curHigh - prevClose),
      Math.abs(curLow - prevClose)
    );
    trueRanges.push(tr);
  }

  if (trueRanges.length < period) return null;

  let atr =
    trueRanges.slice(0, period).reduce((acc, v) => acc + v, 0) / period;
  for (let i = period; i < trueRanges.length; i++) {
    atr = (atr * (period - 1) + trueRanges[i]) / period;
  }

  return Math.round(atr);
}

function compute30DayRangeMetrics(points: PricePoint[], currentSpotIdr: number) {
  if (points.length === 0 || currentSpotIdr <= 0) {
    return {
      high30dIdr: null,
      low30dIdr: null,
      range30dIdr: null,
      range30dPct: null,
      positionIn30dRangePct: null,
    };
  }

  const window30 = points.slice(-30);
  let high30dIdr = -Infinity;
  let low30dIdr = Infinity;

  for (const pt of window30) {
    const ptHigh =
      pt.highIdrPerGram && pt.highIdrPerGram > pt.spotIdrPerGram
        ? pt.highIdrPerGram
        : pt.spotIdrPerGram;
    const ptLow =
      pt.lowIdrPerGram && pt.lowIdrPerGram < pt.spotIdrPerGram
        ? pt.lowIdrPerGram
        : pt.spotIdrPerGram;
    if (ptHigh > high30dIdr) high30dIdr = ptHigh;
    if (ptLow < low30dIdr) low30dIdr = ptLow;
  }

  const range30dIdr = Math.max(0, Math.round(high30dIdr - low30dIdr));
  const range30dPct =
    low30dIdr > 0
      ? Number((((high30dIdr - low30dIdr) / low30dIdr) * 100).toFixed(2))
      : null;
  const positionIn30dRangePct =
    range30dIdr > 0
      ? Number(
          clamp(((currentSpotIdr - low30dIdr) / range30dIdr) * 100, 0, 100).toFixed(1)
        )
      : 50;

  return {
    high30dIdr: Math.round(high30dIdr),
    low30dIdr: Math.round(low30dIdr),
    range30dIdr,
    range30dPct,
    positionIn30dRangePct,
  };
}

function computePercentChangeOverLookback(
  points: PricePoint[],
  selector: (pt: PricePoint) => number | undefined,
  lookbackBars: number
): number | null {
  const valid = points
    .map(selector)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
  if (valid.length <= lookbackBars) return null;
  const latest = valid[valid.length - 1];
  const earlier = valid[valid.length - 1 - lookbackBars];
  if (earlier <= 0) return null;
  return Number((((latest - earlier) / earlier) * 100).toFixed(2));
}

function getHorizonWeights(horizon: StrategyHorizon) {
  if (horizon === "swing") {
    return { trend: 15, momentum: 30, volatility: 25, macro: 10, cost: 20 };
  }
  if (horizon === "long") {
    return { trend: 20, momentum: 15, volatility: 30, macro: 20, cost: 15 };
  }
  return { trend: 20, momentum: 25, volatility: 25, macro: 15, cost: 15 };
}

function buildPositionAdvice(
  context: RecommendationContext | undefined,
  gopayQuote: GoPayEmasQuote | null,
  action: "BUY" | "HOLD" | "SELL",
  compositeScore: number
): SignalPositionAdvice | null {
  const avgBuy = context?.avgBuyPriceIdr;
  if (!avgBuy || !Number.isFinite(avgBuy) || avgBuy <= 0 || !gopayQuote) {
    return null;
  }

  const effectiveSell = gopayQuote.effectiveSellIdrPerGram;
  const netProfitPerGramIdr = Math.round(effectiveSell - avgBuy);
  const netReturnPct = Number((((effectiveSell - avgBuy) / avgBuy) * 100).toFixed(2));
  const targetPct =
    context?.targetProfitPct && context.targetProfitPct >= 0
      ? context.targetProfitPct
      : 8;

  if (netReturnPct >= targetPct) {
    return {
      status: "take_profit",
      headline: `Your position cleared +${targetPct}% target (+${netReturnPct.toFixed(2)}% net)`,
      detail:
        action === "SELL"
          ? `Both market indicators (score ${compositeScore}) and your ${formatRpPerGram(avgBuy)} cost basis support taking profit at ${formatRpPerGram(effectiveSell)}.`
          : `Your holdings sit +${formatRpPerGram(netProfitPerGramIdr)} above cost basis even before a market sell signal. Consider locking partial profits or raising a trailing floor.`,
      netReturnPct,
      netProfitPerGramIdr,
      breakEvenSellIdr: Math.round(avgBuy),
    };
  }

  if (netProfitPerGramIdr > 0) {
    return {
      status: "above_breakeven",
      headline: `Above spread break-even (+${netReturnPct.toFixed(2)}% net)`,
      detail:
        action === "SELL"
          ? `Market momentum is extended (score ${compositeScore}); trimming a portion locks in ${formatRpPerGram(netProfitPerGramIdr)} net gain even if short of your ${targetPct}% goal.`
          : `You are net positive by ${formatRpPerGram(netProfitPerGramIdr)}. Hold toward ${formatRpPerGram(Math.round(avgBuy * (1 + targetPct / 100)))} (${targetPct}% goal).`,
      netReturnPct,
      netProfitPerGramIdr,
      breakEvenSellIdr: Math.round(avgBuy),
    };
  }

  if (action === "BUY") {
    return {
      status: "average_down",
      headline: `Underwater (${netReturnPct.toFixed(2)}%) aligns with DCA dip`,
      detail: `Effective Sell (${formatRpPerGram(effectiveSell)}) is below your ${formatRpPerGram(avgBuy)} modal. Buying small DCA tranches at today's dip lowers your break-even price.`,
      netReturnPct,
      netProfitPerGramIdr,
      breakEvenSellIdr: Math.round(avgBuy),
    };
  }

  return {
    status: "underwater_hold",
    headline: `Blocked by spread (${netReturnPct.toFixed(2)}% vs your modal)`,
    detail:
      action === "SELL"
        ? `Market technicals look stretched, but selling at ${formatRpPerGram(effectiveSell)} would lock a loss below your ${formatRpPerGram(avgBuy)} cost basis. Hold until Sell clears break-even unless reducing risk.`
        : `Selling now locks in a ${formatRpPerGram(Math.abs(netProfitPerGramIdr))} loss per gram. Hold for GoPay Sell to clear ${formatRpPerGram(avgBuy)}.`,
    netReturnPct,
    netProfitPerGramIdr,
    breakEvenSellIdr: Math.round(avgBuy),
  };
}

export function computeRecommendationSignal(
  history: PricePoint[],
  gopayQuote: GoPayEmasQuote | null,
  context?: RecommendationContext
): RecommendationSignal {
  const horizon: StrategyHorizon = context?.horizon ?? "dca";
  const validPoints = [...history]
    .filter((pt) => pt && Number.isFinite(pt.spotIdrPerGram) && pt.spotIdrPerGram > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const series = validPoints.map((pt) => pt.spotIdrPerGram);
  const currentSpotIdr = series.at(-1) ?? 0;

  const sma7Idr = simpleMovingAverage(series, 7);
  const sma20Idr = simpleMovingAverage(series, 20);
  const sma30Idr = simpleMovingAverage(series, 30);
  const sma50Idr = simpleMovingAverage(series, 50);

  const macd = computeMacd(series);
  const bollinger = computeBollinger20(series, currentSpotIdr);
  const rsi14 = computeRsi14(series);
  const atr14Idr = computeAtr14(validPoints);
  const atr14Pct =
    atr14Idr !== null && currentSpotIdr > 0
      ? Number(((atr14Idr / currentSpotIdr) * 100).toFixed(2))
      : null;

  const roc5Pct = computePercentChangeOverLookback(
    validPoints,
    (pt) => pt.spotIdrPerGram,
    5
  );
  const xauUsdChange7dPct = computePercentChangeOverLookback(
    validPoints,
    (pt) => pt.spotUsdPerOz,
    7
  );
  const usdIdrChange7dPct = computePercentChangeOverLookback(
    validPoints,
    (pt) => pt.usdIdrRate,
    7
  );

  const rangeMetrics = compute30DayRangeMetrics(validPoints, currentSpotIdr);

  const deviationFrom30dPct =
    sma30Idr && currentSpotIdr > 0
      ? Number((((currentSpotIdr - sma30Idr) / sma30Idr) * 100).toFixed(2))
      : null;

  const spreadPct = gopayQuote?.spreadPct ?? DEFAULT_DIGITAL_SPREAD_PCT;
  const effectiveSpreadPct =
    gopayQuote?.effectiveSpreadPct ??
    Number((spreadPct + DEFAULT_BUY_TAX_PCT).toFixed(2));
  const breakEvenRisePct =
    gopayQuote?.breakEvenRisePct ??
    Number(((effectiveSpreadPct / (100 - effectiveSpreadPct)) * 100).toFixed(2));

  const spreadToRecoverIdr = gopayQuote
    ? gopayQuote.effectiveSpreadIdr
    : Math.round(currentSpotIdr * (effectiveSpreadPct / 100));
  const estimatedSpreadRecoveryDays =
    atr14Idr && atr14Idr > 0 && spreadToRecoverIdr > 0
      ? Number((spreadToRecoverIdr / atr14Idr).toFixed(1))
      : null;

  const antam1gIdr =
    context?.antam1gIdr ?? validPoints.at(-1)?.antam1gIdr ?? null;
  const digitalVsAntam1gDiscountPct =
    antam1gIdr && antam1gIdr > 0 && gopayQuote
      ? Number(
          (
            ((antam1gIdr - gopayQuote.effectiveBuyIdrPerGram) / antam1gIdr) *
            100
          ).toFixed(1)
        )
      : null;

  const emptyMetrics = {
    currentSpotIdr,
    sma7Idr,
    sma20Idr,
    sma30Idr,
    sma50Idr,
    ema12Idr: macd.ema12Idr,
    ema26Idr: macd.ema26Idr,
    macdLineIdr: macd.macdLineIdr,
    macdSignalIdr: macd.macdSignalIdr,
    macdHistogramIdr: macd.macdHistogramIdr,
    bollingerUpperIdr: bollinger.bollingerUpperIdr,
    bollingerLowerIdr: bollinger.bollingerLowerIdr,
    zScore20d: bollinger.zScore20d,
    roc5Pct,
    rsi14,
    deviationFrom30dPct,
    ...rangeMetrics,
    atr14Idr,
    atr14Pct,
    xauUsdChange7dPct,
    usdIdrChange7dPct,
    digitalVsAntam1gDiscountPct,
    spreadPct,
    effectiveSpreadPct,
    breakEvenRisePct,
    estimatedSpreadRecoveryDays,
  };

  if (series.length < 7 || currentSpotIdr === 0) {
    return {
      action: "HOLD",
      strength: "Watch",
      horizon,
      headline: "Waiting for sufficient price history",
      summary:
        "Sync daily prices to compute moving averages, MACD, Bollinger Z-Score, ATR volatility, and RSI-14.",
      suggestedTranche: "Wait for initial sync",
      nextTriggerLabel: "Requires at least 15 daily price observations",
      buyZoneIdr: null,
      sellZoneIdr: null,
      confidence: "Low",
      score: 0,
      compositeScore: 0,
      categories: [],
      positionAdvice: null,
      metrics: emptyMetrics,
      reasons: [
        {
          label: "Sample size",
          value: `${series.length} days`,
          bias: "hold",
          detail:
            "At least 15 daily observations are needed for RSI-14, ATR-14, and multi-pillar scoring.",
        },
      ],
    };
  }

  const reasons: SignalFactor[] = [];
  const weights = getHorizonWeights(horizon);

  // Pillar 1: Trend Structure (-100..+100)
  let trendScore = 0;
  let fallingKnifeWarning = false;

  if (sma7Idr !== null && sma20Idr !== null) {
    const crossPct = ((sma7Idr - sma20Idr) / sma20Idr) * 100;
    const spotVsSma20Pct = ((currentSpotIdr - sma20Idr) / sma20Idr) * 100;

    if (
      spotVsSma20Pct <= -3.0 &&
      roc5Pct !== null &&
      roc5Pct <= -2.0 &&
      (macd.macdHistogramSlopeIdr === null || macd.macdHistogramSlopeIdr <= 0)
    ) {
      fallingKnifeWarning = true;
      trendScore = 10; // Deep discount, but momentum still sliding
      reasons.push({
        label: "Falling-knife guard",
        value: `5D ${roc5Pct > 0 ? "+" : ""}${roc5Pct}%`,
        bias: "hold",
        detail: `Spot sits ${spotVsSma20Pct.toFixed(1)}% under 20D SMA while 5-day momentum is still falling; stagger entries instead of buying all at once.`,
      });
    } else if (sma20Idr && sma50Idr && sma20Idr > sma50Idr && currentSpotIdr <= sma7Idr) {
      trendScore += 55;
      reasons.push({
        label: "Primary uptrend pullback",
        value: `7D ${crossPct >= 0 ? "+" : ""}${crossPct.toFixed(2)}%`,
        bias: "buy",
        detail: `20D SMA (${formatRp(sma20Idr)}) leads 50D SMA (${formatRp(sma50Idr)}) while spot cooled below 7D average.`,
      });
    } else if (currentSpotIdr < sma7Idr && sma7Idr >= sma20Idr) {
      trendScore += 40;
      reasons.push({
        label: "7D vs 20D trend",
        value: `+${crossPct.toFixed(2)}%`,
        bias: "buy",
        detail: `Short pullback under 7D SMA (${formatRpPerGram(sma7Idr)}) inside an active 20D uptrend.`,
      });
    } else if (crossPct >= 2.5 && spotVsSma20Pct >= 2.5) {
      trendScore -= 60;
      reasons.push({
        label: "7D vs 20D extension",
        value: `+${crossPct.toFixed(2)}%`,
        bias: "sell",
        detail: `7D SMA runs +${crossPct.toFixed(2)}% above 20D SMA (${formatRpPerGram(sma20Idr)}); rally is extended.`,
      });
    } else if (spotVsSma20Pct <= -1.5) {
      trendScore += 30;
      reasons.push({
        label: "Below 20D trend",
        value: `${spotVsSma20Pct.toFixed(2)}%`,
        bias: "buy",
        detail: `Trading below 20D SMA (${formatRpPerGram(sma20Idr)}) with stabilizing short-term slope.`,
      });
    } else {
      trendScore = crossPct >= 0 ? 5 : -10;
      reasons.push({
        label: "7D vs 20D trend",
        value: `${crossPct > 0 ? "+" : ""}${crossPct.toFixed(2)}%`,
        bias: "hold",
        detail: `7D (${formatRp(sma7Idr)}) tracks near 20D (${formatRp(sma20Idr)}).`,
      });
    }
  }

  // Pillar 2: Momentum (RSI-14 + MACD Histogram & Turn) (-100..+100)
  let momentumScore = 0;
  if (rsi14 !== null) {
    if (rsi14 <= 32) momentumScore += 75;
    else if (rsi14 <= 40) momentumScore += 50;
    else if (rsi14 <= 47) momentumScore += 25;
    else if (rsi14 >= 72) momentumScore -= 80;
    else if (rsi14 >= 64) momentumScore -= 45;
    else if (rsi14 >= 58) momentumScore -= 15;

    reasons.push({
      label: "RSI (14-day)",
      value: `${rsi14}`,
      bias: rsi14 <= 46 ? "buy" : rsi14 >= 62 ? "sell" : "hold",
      detail:
        rsi14 <= 35
          ? "Oversold zone (<= 35), historically favorable for lowering average buy cost."
          : rsi14 <= 46
            ? "Cool momentum (< 46) allows accumulation without chasing rallies."
            : rsi14 >= 70
              ? "Overbought (>= 70); elevated risk of short-term pullback."
              : rsi14 >= 62
                ? "Elevated momentum (62-69); partial profit-taking is viable above break-even."
                : "Neutral momentum band (47-61).",
    });
  }

  if (macd.macdHistogramIdr !== null) {
    const turningUp =
      macd.macdHistogramSlopeIdr !== null && macd.macdHistogramSlopeIdr > 0;
    const turningDown =
      macd.macdHistogramSlopeIdr !== null && macd.macdHistogramSlopeIdr < 0;

    if (macd.macdHistogramIdr < 0 && turningUp) {
      momentumScore += 25;
      reasons.push({
        label: "MACD turning point",
        value: `${formatRpSigned(macd.macdHistogramIdr)}`,
        bias: "buy",
        detail:
          "Negative MACD histogram is shrinking upward, signaling bearish pressure is fading.",
      });
    } else if (macd.macdHistogramIdr > 0 && turningDown) {
      momentumScore -= 25;
      reasons.push({
        label: "MACD deceleration",
        value: `${formatRpSigned(macd.macdHistogramIdr)}`,
        bias: "sell",
        detail:
          "Positive MACD histogram is rolling over, indicating upside momentum is cooling.",
      });
    }
  }
  momentumScore = clamp(momentumScore, -100, 100);

  // Pillar 3: Mean Reversion & Volatility (30D SMA, Bollinger Z-Score, 30D Band) (-100..+100)
  let volatilityScore = 0;
  if (deviationFrom30dPct !== null && sma30Idr !== null) {
    if (deviationFrom30dPct <= -3.0) volatilityScore += 55;
    else if (deviationFrom30dPct <= -1.2) volatilityScore += 35;
    else if (deviationFrom30dPct < -0.25) volatilityScore += 15;
    else if (deviationFrom30dPct >= 4.5) volatilityScore -= 60;
    else if (deviationFrom30dPct >= 2.2) volatilityScore -= 35;

    reasons.push({
      label: "vs 30-day average",
      value: `${deviationFrom30dPct > 0 ? "+" : ""}${deviationFrom30dPct}%`,
      bias:
        deviationFrom30dPct < -0.25
          ? "buy"
          : deviationFrom30dPct >= 2.0
            ? "sell"
            : "hold",
      detail: `Spot vs 30D mean (${formatRpPerGram(sma30Idr)}).`,
    });
  }

  if (bollinger.zScore20d !== null) {
    if (bollinger.zScore20d <= -1.5) volatilityScore += 45;
    else if (bollinger.zScore20d <= -0.75) volatilityScore += 20;
    else if (bollinger.zScore20d >= 1.6) volatilityScore -= 45;
    else if (bollinger.zScore20d >= 1.0) volatilityScore -= 20;

    reasons.push({
      label: "Bollinger Z-Score (20D)",
      value: `${bollinger.zScore20d > 0 ? "+" : ""}${bollinger.zScore20d}σ`,
      bias:
        bollinger.zScore20d <= -0.75
          ? "buy"
          : bollinger.zScore20d >= 1.0
            ? "sell"
            : "hold",
      detail: `20D envelope ${formatRp(bollinger.bollingerLowerIdr)} to ${formatRp(bollinger.bollingerUpperIdr)}/g.`,
    });
  }

  if (
    rangeMetrics.positionIn30dRangePct !== null &&
    rangeMetrics.low30dIdr !== null &&
    rangeMetrics.high30dIdr !== null
  ) {
    const pos = rangeMetrics.positionIn30dRangePct;
    if (pos <= 20) volatilityScore += 15;
    else if (pos >= 88) volatilityScore -= 15;
    reasons.push({
      label: "30D range & ATR-14",
      value: `${pos.toFixed(0)}% band`,
      bias: pos <= 25 ? "buy" : pos >= 85 ? "sell" : "hold",
      detail: `Support ${formatRp(rangeMetrics.low30dIdr)} to Resistance ${formatRp(rangeMetrics.high30dIdr)}${atr14Idr ? ` · ATR ${formatRp(atr14Idr)}/g (${atr14Pct}%)` : ""}.`,
    });
  }
  volatilityScore = clamp(volatilityScore, -100, 100);

  // Pillar 4: Indonesian Macro (Global XAU/USD vs USD/IDR Currency Decomposition) (-100..+100)
  let macroScore = 0;
  if (xauUsdChange7dPct !== null && usdIdrChange7dPct !== null) {
    if (xauUsdChange7dPct <= -1.2 && usdIdrChange7dPct <= 0.4) {
      macroScore = 65;
      reasons.push({
        label: "XAU/USD vs USD/IDR (7D)",
        value: `XAU ${xauUsdChange7dPct}% · FX ${usdIdrChange7dPct > 0 ? "+" : ""}${usdIdrChange7dPct}%`,
        bias: "buy",
        detail:
          "Global gold cooled while Rupiah stayed steady/stronger, creating a cleaner domestic IDR discount.",
      });
    } else if (xauUsdChange7dPct <= 0.3 && usdIdrChange7dPct >= 1.5) {
      macroScore = -55;
      reasons.push({
        label: "FX-driven local spike (7D)",
        value: `XAU ${xauUsdChange7dPct > 0 ? "+" : ""}${xauUsdChange7dPct}% · FX +${usdIdrChange7dPct}%`,
        bias: "sell",
        detail:
          "Local IDR price jumped mainly from USD/IDR Rupiah depreciation rather than global gold demand; avoid chasing FX spikes.",
      });
    } else if (xauUsdChange7dPct >= 2.5 && usdIdrChange7dPct >= 0.8) {
      macroScore = -45;
      reasons.push({
        label: "Dual XAU + FX surge (7D)",
        value: `XAU +${xauUsdChange7dPct}% · FX +${usdIdrChange7dPct}%`,
        bias: "sell",
        detail:
          "Both global gold and USD/IDR rallied simultaneously; favorable conditions to lock profits.",
      });
    } else {
      macroScore = xauUsdChange7dPct < 0 ? 15 : -10;
      reasons.push({
        label: "XAU/USD vs USD/IDR (7D)",
        value: `XAU ${xauUsdChange7dPct > 0 ? "+" : ""}${xauUsdChange7dPct}% · FX ${usdIdrChange7dPct > 0 ? "+" : ""}${usdIdrChange7dPct}%`,
        bias: "hold",
        detail: "Global bullion and Rupiah exchange rate are moving in balanced range.",
      });
    }
  }

  // Pillar 5: GoPay Emas Spread, Recovery Days & ANTAM Physical Comparison (-100..+100)
  let costScore = 0;
  if (effectiveSpreadPct <= 2.35) costScore += 45;
  else if (effectiveSpreadPct <= 3.0) costScore += 20;
  else if (effectiveSpreadPct >= 4.0) costScore -= 55;
  else costScore -= 15;

  if (estimatedSpreadRecoveryDays !== null) {
    if (estimatedSpreadRecoveryDays <= 2.5) costScore += 25;
    else if (estimatedSpreadRecoveryDays >= 6.0) costScore -= 30;
  }

  if (digitalVsAntam1gDiscountPct !== null && digitalVsAntam1gDiscountPct >= 10) {
    costScore += 25;
    reasons.push({
      label: "GoPay vs ANTAM 1g bar",
      value: `${digitalVsAntam1gDiscountPct}% cheaper`,
      bias: "buy",
      detail: `Effective GoPay Buy (${formatRpPerGram(gopayQuote?.effectiveBuyIdrPerGram)}) saves ${digitalVsAntam1gDiscountPct}% vs ANTAM 1g physical bar (${formatRpPerGram(antam1gIdr)}).`,
    });
  }

  costScore = clamp(costScore, -100, 100);
  reasons.push({
    label: "GoPay spread & fee drag",
    value: `${effectiveSpreadPct.toFixed(2)}%`,
    bias: effectiveSpreadPct > 3.5 ? "hold" : "buy",
    detail: `Requires +${breakEvenRisePct.toFixed(2)}% gain from Sell price to clear spread${gopayQuote?.buyTaxPct ? ` & ${gopayQuote.buyTaxPct}% tax` : ""}${estimatedSpreadRecoveryDays !== null ? ` (~${estimatedSpreadRecoveryDays} ATR days)` : ""}.`,
  });

  const categories: SignalCategoryScore[] = [
    {
      id: "trend",
      label: "Trend Structure",
      score: Math.round(trendScore),
      weightPct: weights.trend,
      bias: trendScore >= 15 ? "buy" : trendScore <= -15 ? "sell" : "hold",
      summary: fallingKnifeWarning
        ? "Pullback still sliding; wait for slope stabilization."
        : trendScore >= 15
          ? "Constructive dip within trend."
          : trendScore <= -15
            ? "Extended above short-term moving averages."
            : "Neutral moving-average alignment.",
    },
    {
      id: "momentum",
      label: "Momentum (RSI & MACD)",
      score: Math.round(momentumScore),
      weightPct: weights.momentum,
      bias: momentumScore >= 15 ? "buy" : momentumScore <= -15 ? "sell" : "hold",
      summary:
        rsi14 !== null
          ? `RSI ${rsi14}${macd.macdHistogramIdr !== null ? ` · MACD hist ${formatRpSigned(macd.macdHistogramIdr)}` : ""}`
          : "Insufficient bars for momentum.",
    },
    {
      id: "volatility",
      label: "Bollinger & 30D Band",
      score: Math.round(volatilityScore),
      weightPct: weights.volatility,
      bias: volatilityScore >= 15 ? "buy" : volatilityScore <= -15 ? "sell" : "hold",
      summary:
        bollinger.zScore20d !== null
          ? `Z-Score ${bollinger.zScore20d > 0 ? "+" : ""}${bollinger.zScore20d}σ · ${rangeMetrics.positionIn30dRangePct?.toFixed(0) ?? "--"}% of 30D band`
          : "Building 20-day standard deviation window.",
    },
    {
      id: "macro",
      label: "XAU/USD vs Rupiah FX",
      score: Math.round(macroScore),
      weightPct: weights.macro,
      bias: macroScore >= 15 ? "buy" : macroScore <= -15 ? "sell" : "hold",
      summary:
        xauUsdChange7dPct !== null && usdIdrChange7dPct !== null
          ? `7D XAU ${xauUsdChange7dPct > 0 ? "+" : ""}${xauUsdChange7dPct}% · USD/IDR ${usdIdrChange7dPct > 0 ? "+" : ""}${usdIdrChange7dPct}%`
          : "FX decomposition pending.",
    },
    {
      id: "cost",
      label: "GoPay Spread Efficiency",
      score: Math.round(costScore),
      weightPct: weights.cost,
      bias: costScore >= 15 ? "buy" : costScore <= -15 ? "sell" : "hold",
      summary: `Eff. spread ${effectiveSpreadPct.toFixed(2)}%${estimatedSpreadRecoveryDays !== null ? ` (~${estimatedSpreadRecoveryDays} ATR days)` : ""}`,
    },
  ];

  let compositeScore = Math.round(
    (trendScore * weights.trend +
      momentumScore * weights.momentum +
      volatilityScore * weights.volatility +
      macroScore * weights.macro +
      costScore * weights.cost) /
      100
  );

  // Active swing discipline: penalize buying if spread > 3.75% or recovery > 6 ATR days
  if (
    horizon === "swing" &&
    compositeScore > 0 &&
    (effectiveSpreadPct >= 3.75 ||
      (estimatedSpreadRecoveryDays !== null && estimatedSpreadRecoveryDays > 6))
  ) {
    compositeScore = Math.min(compositeScore, 14);
  }

  // Horizon thresholds
  const buyThreshold = horizon === "long" ? 15 : horizon === "swing" ? 25 : 20;
  const sellThreshold = horizon === "long" ? -35 : horizon === "swing" ? -18 : -22;

  let action: RecommendationSignal["action"] = "HOLD";
  if (compositeScore >= buyThreshold) action = "BUY";
  else if (compositeScore <= sellThreshold) action = "SELL";

  const absScore = Math.abs(compositeScore);
  const strength: RecommendationSignal["strength"] =
    absScore >= 45 ? "Strong" : absScore >= 20 ? "Standard" : "Watch";

  const confidence: RecommendationSignal["confidence"] =
    absScore >= 42 ? "High" : absScore >= 20 ? "Moderate" : "Low";

  let headline = "Hold position or wait for clearer range";
  let summary =
    "Mixed signals across trend, Bollinger bands, and spread cost. Existing holders can hold past break-even; wait for a cleaner pullback before adding lump sums.";
  let suggestedTranche = "Hold existing balance · pause lump-sum buys";

  if (action === "BUY") {
    if (fallingKnifeWarning) {
      headline = "Discounted zone, but momentum is still falling";
      summary =
        "Spot is discounted below its 20-day average, yet short-term downward velocity remains elevated. Split your GoPay Emas budget into smaller staged DCA tranches.";
      suggestedTranche = "Split DCA (0.5x now, 0.5x once 5D slope flattens)";
    } else if (strength === "Strong") {
      headline = "High-conviction DCA / accumulate window";
      summary =
        "Multiple pillars align: cool momentum, discounted band position, and efficient GoPay Emas spread recovery support accelerating accumulation.";
      suggestedTranche = "Accelerated DCA (1.5x normal tranche)";
    } else {
      headline = "Favorable DCA / accumulate window";
      summary =
        "Indonesian spot gold sits at a constructive discount to recent averages with manageable spread drag.";
      suggestedTranche = "Standard DCA entry (1.0x tranche)";
    }
  } else if (action === "SELL") {
    if (strength === "Strong") {
      headline = "Strong profit-taking / trim window";
      summary =
        "Price is stretched above Bollinger/30D averages with overheated momentum. Lock in gains on positions that clear your GoPay Emas Sell hurdle.";
      suggestedTranche = "Trim 40% to 50% of net-profitable holdings";
    } else {
      headline = "Partial profit-taking / trim window";
      summary =
        "Momentum and band extension favor trimming gains if your GoPay Emas Sell price exceeds your average buy cost.";
      suggestedTranche = "Trim 20% to 35% of net-profitable holdings";
    }
  }

  const buyZoneIdr =
    bollinger.bollingerLowerIdr && sma20Idr
      ? roundToNearestHundred((bollinger.bollingerLowerIdr + sma20Idr) / 2)
      : sma30Idr
        ? roundToNearestHundred(sma30Idr * 0.99)
        : null;

  const sellZoneIdr =
    bollinger.bollingerUpperIdr && sma20Idr
      ? roundToNearestHundred((bollinger.bollingerUpperIdr + sma20Idr * 1.03) / 2)
      : sma30Idr
        ? roundToNearestHundred(sma30Idr * 1.035)
        : null;

  const nextTriggerLabel =
    action === "BUY"
      ? `Trim signal triggers near ${formatRpPerGram(sellZoneIdr)}`
      : action === "SELL"
        ? `Re-entry DCA zone opens below ${formatRpPerGram(buyZoneIdr)}`
        : `Buy zone <= ${formatRpPerGram(buyZoneIdr)} · Sell zone >= ${formatRpPerGram(sellZoneIdr)}`;

  const positionAdvice = buildPositionAdvice(
    context,
    gopayQuote,
    action,
    compositeScore
  );

  return {
    action,
    strength,
    horizon,
    headline,
    summary,
    suggestedTranche,
    nextTriggerLabel,
    buyZoneIdr,
    sellZoneIdr,
    confidence,
    score: Math.round(compositeScore / 15),
    compositeScore,
    categories,
    positionAdvice,
    metrics: emptyMetrics,
    reasons,
  };
}
