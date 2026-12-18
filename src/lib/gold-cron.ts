import cron from "node-cron";
import {
  fetchYahooHistoricalIdrGold,
  parseHargaEmasOrgHtml,
  parseLogamMuliaApiJson,
  parseLogamMuliaHtml,
} from "./logammulia-parser";
import {
  buildCustomGoPayQuote,
  computeRecommendationSignal,
  deriveEstimatedGoPayQuote,
  enrichHistoryWithMovingAverages,
} from "./signals";
import { mergePriceHistory, readMarketCache, writeMarketCache } from "./storage";
import type {
  CronRunEntry,
  GoldMarketPayload,
  GoPayQuoteOptions,
  MarketCacheFile,
  PricePoint,
} from "./types";

const LOGAMMULIA_URL = "https://www.logammulia.com/id/harga-emas-hari-ini";
const HARGA_EMAS_URL = "https://www.harga-emas.org/";
const DEFAULT_CRON_SCHEDULE = process.env.GOLD_CRON_SCHEDULE || "5 9 * * *";

declare global {
  var __emasTrackerCronStarted: boolean | undefined;
  var __emasTrackerSyncInFlight: Promise<MarketCacheFile> | null | undefined;
}

function getJakartaDateString(): string {
  // Returns YYYY-MM-DD in Asia/Jakarta (WIB)
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function syncGoldPrices(
  trigger: CronRunEntry["trigger"] = "manual"
): Promise<MarketCacheFile> {
  if (globalThis.__emasTrackerSyncInFlight) {
    return globalThis.__emasTrackerSyncInFlight;
  }

  const runPromise = (async (): Promise<MarketCacheFile> => {
    const existing = await readMarketCache();
    const nowIso = new Date().toISOString();
    const todayWib = getJakartaDateString();

    let denominations = existing.denominations;
    let freshBuybackIdr: number | null = null;
    let freshAntamUpdatedLabel: string | null = null;
    let pegadaianUpdatedLabel = existing.pegadaianUpdatedLabel;
    let spotIdrPerGram = existing.spotIdrPerGram;
    let spotUsdPerOz = existing.spotUsdPerOz;
    let spotDailyChangeIdr = existing.spotDailyChangeIdr;
    let usdIdrRate = existing.usdIdrRate;
    let history = existing.history;

    let activeSource = existing.activeSource;
    let requiresLogamMuliaKey = false;
    let status: CronRunEntry["status"] = "ok";
    const notesParts: string[] = [];

    // 1. Try optional user-configured LOGAMMULIA_API_URL / API key if provided
    const customApiUrl = process.env.LOGAMMULIA_API_URL?.trim();
    const customApiKey = process.env.LOGAMMULIA_API_KEY?.trim();
    let logamMuliaRowsCount = 0;

    if (customApiUrl) {
      try {
        const headers: Record<string, string> = {
          Accept: "application/json, text/html",
          "User-Agent": "EmasTrackerCron/1.0",
        };
        if (customApiKey) {
          headers["Authorization"] = `Bearer ${customApiKey}`;
          headers["x-api-key"] = customApiKey;
        }
        const res = await fetch(customApiUrl, {
          headers,
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const ct = res.headers.get("content-type") || "";
          const parsed = ct.includes("json")
            ? parseLogamMuliaApiJson(await res.json())
            : parseLogamMuliaHtml(await res.text());
          if (parsed && parsed.denominations.length > 0) {
            denominations = parsed.denominations;
            freshBuybackIdr = parsed.buybackIdr ?? freshBuybackIdr;
            freshAntamUpdatedLabel = parsed.updatedLabel ?? freshAntamUpdatedLabel;
            logamMuliaRowsCount = parsed.denominations.length;
            activeSource = "logammulia-api";
            notesParts.push(`Parsed ${logamMuliaRowsCount} rows from LOGAMMULIA_API_URL.`);
          }
        } else {
          notesParts.push(`LOGAMMULIA_API_URL returned HTTP ${res.status}.`);
        }
      } catch (err) {
        notesParts.push(
          `LOGAMMULIA_API_URL error: ${err instanceof Error ? err.message : "unknown"}.`
        );
      }
    }

    // 2. Try parsing public HTML table from logammulia.com directly
    if (logamMuliaRowsCount === 0) {
      try {
        const lmRes = await fetch(LOGAMMULIA_URL, {
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; EmasTrackerBot/1.0)",
            Accept: "text/html",
          },
          signal: AbortSignal.timeout(8000),
        });
        if (lmRes.ok) {
          const lmHtml = await lmRes.text();
          const parsedLm = parseLogamMuliaHtml(lmHtml);
          if (parsedLm.denominations.length > 0) {
            denominations = parsedLm.denominations;
            freshBuybackIdr = parsedLm.buybackIdr ?? freshBuybackIdr;
            freshAntamUpdatedLabel = parsedLm.updatedLabel ?? freshAntamUpdatedLabel;
            logamMuliaRowsCount = parsedLm.denominations.length;
            activeSource = "logammulia.com";
            notesParts.push(`Parsed ${logamMuliaRowsCount} rows directly from logammulia.com.`);
          } else {
            requiresLogamMuliaKey = true;
            notesParts.push(
              "logammulia.com served client-rendered Nuxt shell without SSR price tables (set LOGAMMULIA_API_KEY in .env.local when ready)."
            );
          }
        } else {
          requiresLogamMuliaKey = true;
          notesParts.push(`logammulia.com returned HTTP ${lmRes.status}.`);
        }
      } catch (err) {
        requiresLogamMuliaKey = true;
        notesParts.push(
          `logammulia.com fetch failed: ${err instanceof Error ? err.message : "unknown"}.`
        );
      }
    }

    // 3. Fallback to public SSR daily Antam + Spot IDR tables from harga-emas.org
    let hargaEmasParsedCount = 0;
    let heBuybackIdr: number | null = null;
    let heUpdatedLabel: string | null = null;
    try {
      const heRes = await fetch(HARGA_EMAS_URL, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; EmasTrackerBot/1.0)",
          Accept: "text/html",
        },
        signal: AbortSignal.timeout(8000),
      });
      if (heRes.ok) {
        const heHtml = await heRes.text();
        const he = parseHargaEmasOrgHtml(heHtml);
        if (he.spotIdrPerGram) spotIdrPerGram = he.spotIdrPerGram;
        if (he.spotUsdPerOz) spotUsdPerOz = he.spotUsdPerOz;
        if (he.spotDailyChangeIdr !== null) spotDailyChangeIdr = he.spotDailyChangeIdr;
        if (he.antamBuybackIdr) heBuybackIdr = he.antamBuybackIdr;
        if (he.antamUpdatedLabel) heUpdatedLabel = he.antamUpdatedLabel;
        if (he.pegadaianUpdatedLabel) pegadaianUpdatedLabel = he.pegadaianUpdatedLabel;

        if (logamMuliaRowsCount === 0 && he.denominations.length > 0) {
          denominations = he.denominations;
          hargaEmasParsedCount = he.denominations.length;
          activeSource = "harga-emas.org (Antam & Spot IDR fallback)";
          status = "fallback";
          notesParts.push(
            `Parsed ${hargaEmasParsedCount} Antam/Pegadaian rows and live IDR spot from harga-emas.org.`
          );
        } else if (he.spotIdrPerGram) {
          notesParts.push("Updated live IDR/gram spot benchmark from harga-emas.org.");
        }
      } else {
        notesParts.push(`harga-emas.org returned HTTP ${heRes.status}.`);
      }
    } catch (err) {
      notesParts.push(
        `harga-emas.org fetch failed: ${err instanceof Error ? err.message : "unknown"}.`
      );
    }

    const antamBuybackIdr = freshBuybackIdr ?? heBuybackIdr ?? existing.antamBuybackIdr;
    const antamUpdatedLabel =
      freshAntamUpdatedLabel ?? heUpdatedLabel ?? existing.antamUpdatedLabel;

    // 4. Fetch 3-month daily XAU/IDR spot series for moving averages, ATR & RSI
    try {
      const yahoo = await fetchYahooHistoricalIdrGold();
      if (yahoo.latestUsdIdr) usdIdrRate = yahoo.latestUsdIdr;
      const incoming: PricePoint[] = [...yahoo.points];

      const antam1g = denominations.find((d) => d.weightGrams === 1)?.antamTotalIdr ?? undefined;
      if (spotIdrPerGram) {
        const todayYahoo = yahoo.points.find((pt) => pt.date === todayWib);
        const highIdrPerGram = todayYahoo?.highIdrPerGram
          ? Math.max(todayYahoo.highIdrPerGram, spotIdrPerGram)
          : undefined;
        const lowIdrPerGram = todayYahoo?.lowIdrPerGram
          ? Math.min(todayYahoo.lowIdrPerGram, spotIdrPerGram)
          : undefined;

        incoming.push({
          date: todayWib,
          spotIdrPerGram,
          highIdrPerGram,
          lowIdrPerGram,
          spotUsdPerOz: spotUsdPerOz ?? undefined,
          usdIdrRate: usdIdrRate ?? undefined,
          antam1gIdr: antam1g,
          antamBuybackIdr: antamBuybackIdr ?? undefined,
          source: activeSource,
        });
      }
      if (incoming.length > 0) {
        history = mergePriceHistory(history, incoming, 120);
      }
    } catch (err) {
      notesParts.push(
        `Historical series skipped: ${err instanceof Error ? err.message : "unknown"}.`
      );
    }

    const totalRows = logamMuliaRowsCount || hargaEmasParsedCount;
    if (totalRows === 0 && !spotIdrPerGram) {
      status = "error";
    }

    const logEntry: CronRunEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ranAt: nowIso,
      trigger,
      status,
      primaryTarget: LOGAMMULIA_URL,
      activeSource,
      rowsParsed: totalRows,
      notes: notesParts.join(" "),
    };

    const nextCache: MarketCacheFile = {
      lastSyncedAt: status === "error" ? existing.lastSyncedAt : nowIso,
      spotIdrPerGram,
      spotUsdPerOz,
      spotDailyChangeIdr,
      usdIdrRate,
      antamBuybackIdr,
      antamUpdatedLabel,
      pegadaianUpdatedLabel,
      activeSource,
      requiresLogamMuliaKey,
      denominations,
      history,
      cronLogs: [logEntry, ...existing.cronLogs].slice(0, 15),
    };

    await writeMarketCache(nextCache);
    return nextCache;
  })();

  globalThis.__emasTrackerSyncInFlight = runPromise;
  try {
    return await runPromise;
  } finally {
    globalThis.__emasTrackerSyncInFlight = null;
  }
}

export function ensureCronStarted(): void {
  if (globalThis.__emasTrackerCronStarted) return;
  globalThis.__emasTrackerCronStarted = true;

  if (!cron.validate(DEFAULT_CRON_SCHEDULE)) {
    console.warn(`[emas-tracker] Invalid GOLD_CRON_SCHEDULE: ${DEFAULT_CRON_SCHEDULE}`);
    return;
  }

  cron.schedule(
    DEFAULT_CRON_SCHEDULE,
    () => {
      syncGoldPrices("cron").catch((err) => {
        console.error("[emas-tracker] Daily cron sync failed:", err);
      });
    },
    { timezone: "Asia/Jakarta" }
  );
}

const STALE_MS = 1000 * 60 * 60 * 6; // 6 hours

export interface MarketPayloadQuoteInput extends GoPayQuoteOptions {
  customBuy?: number;
  customSell?: number;
  horizon?: "dca" | "swing" | "long";
}

export async function getMarketPayload(
  forceSync = false,
  quoteInput?: MarketPayloadQuoteInput
): Promise<GoldMarketPayload> {
  ensureCronStarted();
  let cache = await readMarketCache();

  const isStale =
    !cache.lastSyncedAt ||
    Date.now() - new Date(cache.lastSyncedAt).getTime() > STALE_MS ||
    cache.history.length === 0;

  if (forceSync || isStale) {
    cache = await syncGoldPrices(forceSync ? "manual" : "boot");
  }

  const enrichedHistory = enrichHistoryWithMovingAverages(cache.history);
  const latestSpot =
    cache.spotIdrPerGram ?? enrichedHistory.at(-1)?.spotIdrPerGram ?? 0;
  const quoteUpdatedAt = cache.lastSyncedAt ?? new Date().toISOString();

  const hasCustomQuote =
    typeof quoteInput?.customBuy === "number" &&
    Number.isFinite(quoteInput.customBuy) &&
    quoteInput.customBuy > 0 &&
    typeof quoteInput?.customSell === "number" &&
    Number.isFinite(quoteInput.customSell) &&
    quoteInput.customSell > 0;

  const gopayQuote = hasCustomQuote
    ? buildCustomGoPayQuote(
        quoteInput!.customBuy!,
        quoteInput!.customSell!,
        new Date().toISOString(),
        quoteInput
      )
    : deriveEstimatedGoPayQuote(latestSpot, quoteUpdatedAt, quoteInput ?? {});

  const antam1gIdr =
    cache.denominations.find((d) => d.weightGrams === 1)?.antamTotalIdr ?? null;
  const signal = computeRecommendationSignal(enrichedHistory, gopayQuote, {
    horizon: quoteInput?.horizon ?? "dca",
    antam1gIdr,
    antamBuybackIdr: cache.antamBuybackIdr,
  });

  return {
    ...cache,
    history: enrichedHistory,
    gopayQuote,
    signal,
    cronSchedule: DEFAULT_CRON_SCHEDULE,
    cronActive: Boolean(globalThis.__emasTrackerCronStarted),
  };
}
