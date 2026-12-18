export interface DenominationRow {
  weightGrams: number;
  label: string;
  antamTotalIdr: number | null;
  antamPerGramIdr: number | null;
  antamWithTaxIdr: number | null;
  pegadaianTotalIdr: number | null;
  pegadaianPerGramIdr: number | null;
}

export interface PricePoint {
  date: string; // YYYY-MM-DD
  spotIdrPerGram: number;
  highIdrPerGram?: number;
  lowIdrPerGram?: number;
  spotUsdPerOz?: number;
  usdIdrRate?: number;
  antam1gIdr?: number;
  antamBuybackIdr?: number;
  sma7Idr?: number | null;
  sma20Idr?: number | null;
  source: string;
}

export interface GoPayQuoteOptions {
  spreadPct?: number;
  markupPct?: number;
  buyTaxPct?: number;
  sellTaxPct?: number;
  adminFeeIdr?: number;
}

export interface GoPayEmasQuote {
  buyIdrPerGram: number;
  sellIdrPerGram: number;
  spreadIdr: number;
  spreadPct: number;
  buyTaxPct: number;
  buyTaxIdrPerGram: number;
  sellTaxPct: number;
  sellTaxPctLabel?: string;
  sellTaxIdrPerGram: number;
  adminFeeIdr: number;
  effectiveBuyIdrPerGram: number;
  effectiveSellIdrPerGram: number;
  effectiveSpreadIdr: number;
  effectiveSpreadPct: number;
  breakEvenRisePct: number;
  feeNotes: string;
  mode: "estimated" | "custom";
  basisLabel: string;
  updatedAt: string;
}

export type SignalAction = "BUY" | "HOLD" | "SELL";
export type StrategyHorizon = "dca" | "swing" | "long";

export interface SignalFactor {
  label: string;
  value: string;
  bias: "buy" | "hold" | "sell";
  detail: string;
}

export interface SignalCategoryScore {
  id: "trend" | "momentum" | "volatility" | "macro" | "cost";
  label: string;
  score: number; // -100 to +100
  weightPct: number;
  bias: "buy" | "hold" | "sell";
  summary: string;
}

export interface SignalPositionAdvice {
  status: "take_profit" | "above_breakeven" | "underwater_hold" | "average_down";
  headline: string;
  detail: string;
  netReturnPct: number;
  netProfitPerGramIdr: number;
  breakEvenSellIdr: number;
}

export interface RecommendationContext {
  horizon?: StrategyHorizon;
  avgBuyPriceIdr?: number | null;
  holdingsGrams?: number | null;
  targetProfitPct?: number | null;
  antam1gIdr?: number | null;
  antamBuybackIdr?: number | null;
}

export interface RecommendationSignal {
  action: SignalAction;
  strength: "Strong" | "Standard" | "Watch";
  horizon: StrategyHorizon;
  headline: string;
  summary: string;
  suggestedTranche: string;
  nextTriggerLabel: string;
  buyZoneIdr: number | null;
  sellZoneIdr: number | null;
  confidence: "High" | "Moderate" | "Low";
  score: number;
  compositeScore: number; // -100 to +100
  categories: SignalCategoryScore[];
  positionAdvice: SignalPositionAdvice | null;
  metrics: {
    currentSpotIdr: number;
    sma7Idr: number | null;
    sma20Idr: number | null;
    sma30Idr: number | null;
    sma50Idr: number | null;
    ema12Idr: number | null;
    ema26Idr: number | null;
    macdLineIdr: number | null;
    macdSignalIdr: number | null;
    macdHistogramIdr: number | null;
    bollingerUpperIdr: number | null;
    bollingerLowerIdr: number | null;
    zScore20d: number | null;
    roc5Pct: number | null;
    rsi14: number | null;
    deviationFrom30dPct: number | null;
    high30dIdr: number | null;
    low30dIdr: number | null;
    range30dIdr: number | null;
    range30dPct: number | null;
    positionIn30dRangePct: number | null;
    atr14Idr: number | null;
    atr14Pct: number | null;
    xauUsdChange7dPct: number | null;
    usdIdrChange7dPct: number | null;
    digitalVsAntam1gDiscountPct: number | null;
    spreadPct: number;
    effectiveSpreadPct: number;
    breakEvenRisePct: number;
    estimatedSpreadRecoveryDays: number | null;
  };
  reasons: SignalFactor[];
}

export interface CronRunEntry {
  id: string;
  ranAt: string;
  trigger: "cron" | "boot" | "manual";
  status: "ok" | "fallback" | "error";
  primaryTarget: string;
  activeSource: string;
  rowsParsed: number;
  notes: string;
}

export interface MarketCacheFile {
  lastSyncedAt: string | null;
  spotIdrPerGram: number | null;
  spotUsdPerOz: number | null;
  spotDailyChangeIdr: number | null;
  usdIdrRate: number | null;
  antamBuybackIdr: number | null;
  antamUpdatedLabel: string | null;
  pegadaianUpdatedLabel: string | null;
  activeSource: string;
  requiresLogamMuliaKey: boolean;
  denominations: DenominationRow[];
  history: PricePoint[];
  cronLogs: CronRunEntry[];
}

export interface GoldMarketPayload extends MarketCacheFile {
  gopayQuote: GoPayEmasQuote;
  signal: RecommendationSignal;
  cronSchedule: string;
  cronActive: boolean;
}
