import * as cheerio from "cheerio";
import type { DenominationRow, PricePoint } from "./types";

/**
 * Parses Indonesian-formatted numbers such as "2.480.600.000", "Rp2.421.000",
 * or "3.697,79" into standard JS numbers.
 */
export function parseIndonesianNumber(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/Rp\.?/gi, "")
    .replace(/\/gr(am|m)?/gi, "")
    .replace(/\([^)]*\)/g, "")
    .trim();

  const match = cleaned.match(/[\d.,]+/);
  if (!match) return null;

  let token = match[0].replace(/^[.,]+|[.,]+$/g, "");
  if (!token) return null;

  if (token.includes(".") && token.includes(",")) {
    // Compare last separator to handle both ID ("68.179.708,77") and EN ("3,706.56")
    const lastDot = token.lastIndexOf(".");
    const lastComma = token.lastIndexOf(",");
    if (lastComma > lastDot) {
      token = token.replace(/\./g, "").replace(",", ".");
    } else {
      token = token.replace(/,/g, "");
    }
  } else if (token.includes(".")) {
    // Check if dots look like thousands grouping (e.g. 2.480.600 or 2.471.000) vs decimal weight (0.5)
    const parts = token.split(".");
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      token = token.replace(/\./g, "");
    }
  } else if (token.includes(",")) {
    const parts = token.split(",");
    if (parts.length > 2) {
      token = token.replace(/,/g, "");
    } else {
      token = token.replace(",", ".");
    }
  }

  const num = Number.parseFloat(token);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseWeightGrams(text: string): number | null {
  const normalized = text.replace(/\s+/g, " ").replace(",", ".").trim();
  // Require the cell to represent a weight (e.g., "0.5 gr", "1 gram", "10", "1 kg")
  const match = normalized.match(/^(\d+(?:\.\d+)?)\s*(g|gr|gram|kg)?$/i);
  if (!match) return null;
  const rawVal = Number.parseFloat(match[1]);
  if (!Number.isFinite(rawVal) || rawVal <= 0) return null;
  const unit = match[2]?.toLowerCase();
  const grams = unit === "kg" ? rawVal * 1000 : rawVal;
  return grams > 0 && grams <= 1000 ? grams : null;
}

export interface LogamMuliaParseResult {
  denominations: DenominationRow[];
  buybackIdr: number | null;
  updatedLabel: string | null;
}

/**
 * Parses daily ANTAM Logam Mulia HTML tables from logammulia.com when SSR HTML
 * or custom proxy HTML is available.
 */
export function parseLogamMuliaHtml(html: string): LogamMuliaParseResult {
  const $ = cheerio.load(html);
  const byWeight = new Map<number, DenominationRow>();

  $("table tr").each((_, tr) => {
    const cells = $(tr)
      .find("th, td")
      .map((__, el) => $(el).text().replace(/\s+/g, " ").trim())
      .get();

    if (cells.length < 2) return;
    const weight = parseWeightGrams(cells[0]);
    if (!weight) return;
    if (byWeight.has(weight)) return;

    const basePrice = parseIndonesianNumber(cells[1]);
    const taxPrice = cells[2] ? parseIndonesianNumber(cells[2]) : null;
    if (!basePrice) return;

    byWeight.set(weight, {
      weightGrams: weight,
      label: `${weight} g`,
      antamTotalIdr: basePrice,
      antamPerGramIdr: Math.round(basePrice / weight),
      antamWithTaxIdr: taxPrice ?? Math.round(basePrice * 1.0025),
      pegadaianTotalIdr: null,
      pegadaianPerGramIdr: null,
    });
  });

  const bodyText = $("body").text().replace(/\s+/g, " ");
  const buybackMatch = bodyText.match(
    /(?:buyback|pembelian kembali)[^0-9]{0,40}(?:Rp\.?\s*)?([\d.,]{5,})/i
  );
  const updatedMatch = bodyText.match(
    /(?:perubahan terakhir|update terakhir|harga berlaku)[^:]*:\s*(.{5,60}?)(?=\s+(?:harga|buyback|pembelian)\b|\s*[|\n]|$)/i
  );

  const denominations = Array.from(byWeight.values()).sort(
    (a, b) => a.weightGrams - b.weightGrams
  );

  return {
    denominations,
    buybackIdr: buybackMatch ? parseIndonesianNumber(buybackMatch[1]) : null,
    updatedLabel: updatedMatch ? updatedMatch[1].trim() : null,
  };
}

/**
 * Parses JSON payloads from an authenticated LOGAMMULIA_API_URL when the user
 * provides an API key later.
 */
export function parseLogamMuliaApiJson(payload: unknown): LogamMuliaParseResult | null {
  if (!payload || typeof payload !== "object") return null;
  const obj = payload as Record<string, unknown>;
  const list = Array.isArray(obj.data)
    ? obj.data
    : Array.isArray(obj.prices)
      ? obj.prices
      : Array.isArray(payload)
        ? payload
        : null;

  if (!list) return null;

  const denominations: DenominationRow[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const weight = Number(row.weight ?? row.gram ?? row.weightGrams ?? 0);
    const total = Number(row.price ?? row.basePrice ?? row.antamTotalIdr ?? 0);
    if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(total) || total <= 0) {
      continue;
    }
    const tax = Number(row.priceWithTax ?? row.pphPrice ?? Math.round(total * 1.0025));
    denominations.push({
      weightGrams: weight,
      label: `${weight} g`,
      antamTotalIdr: total,
      antamPerGramIdr: Math.round(total / weight),
      antamWithTaxIdr: Number.isFinite(tax) ? tax : Math.round(total * 1.0025),
      pegadaianTotalIdr: null,
      pegadaianPerGramIdr: null,
    });
  }

  if (denominations.length === 0) return null;
  denominations.sort((a, b) => a.weightGrams - b.weightGrams);

  const buybackRaw = Number(obj.buyback ?? obj.buybackPrice ?? 0);
  return {
    denominations,
    buybackIdr: Number.isFinite(buybackRaw) && buybackRaw > 0 ? buybackRaw : null,
    updatedLabel: typeof obj.updatedAt === "string" ? obj.updatedAt : null,
  };
}

export interface HargaEmasOrgResult {
  spotIdrPerGram: number | null;
  spotUsdPerOz: number | null;
  spotDailyChangeIdr: number | null;
  antamBuybackIdr: number | null;
  antamUpdatedLabel: string | null;
  pegadaianUpdatedLabel: string | null;
  denominations: DenominationRow[];
}

/**
 * Fallback parser for public SSR Indonesian gold price tables at harga-emas.org.
 */
export function parseHargaEmasOrgHtml(html: string): HargaEmasOrgResult {
  const $ = cheerio.load(html);
  const tables = $("table");

  let spotIdrPerGram: number | null = null;
  let spotUsdPerOz: number | null = null;
  let spotDailyChangeIdr: number | null = null;
  let antamBuybackIdr: number | null = null;
  let antamUpdatedLabel: string | null = null;
  let pegadaianUpdatedLabel: string | null = null;
  const denomByWeight = new Map<number, DenominationRow>();

  tables.each((_, table) => {
    const tableText = $(table).text();

    // Table 0: Global Spot USD & IDR
    if (tableText.includes("Ounce (oz)") && tableText.includes("Gram (gr)")) {
      $(table)
        .find("tr")
        .each((__, tr) => {
          const cells = $(tr)
            .find("th, td")
            .map((___, c) => $(c).text().replace(/\s+/g, " ").trim())
            .get();

          if (cells[0]?.includes("Ounce")) {
            spotUsdPerOz = parseIndonesianNumber(cells[1] ?? "");
          }
          if (cells[0]?.includes("Gram (gr)")) {
            spotIdrPerGram = parseIndonesianNumber(cells[2] ?? "");
            const deltaMatch = (cells[2] ?? "").match(/\(\s*([+-]?[\d.,]+)\s*\)/);
            if (deltaMatch) {
              const rawDelta = deltaMatch[1];
              const sign = rawDelta.startsWith("-") ? -1 : 1;
              const unsigned = rawDelta.replace(/^[+-]/, "");
              const absVal = parseIndonesianNumber(unsigned);
              if (absVal !== null) {
                spotDailyChangeIdr = sign * absVal;
              } else if (/^0+(?:[.,]0+)?$/.test(unsigned)) {
                spotDailyChangeIdr = 0;
              }
            }
          }
        });
    }

    // Table 1: Antam & Pegadaian daily table
    if (tableText.includes("Antam") && tableText.includes("Pegadaian")) {
      $(table)
        .find("tr")
        .each((__, tr) => {
          const cells = $(tr)
            .find("th, td")
            .map((___, c) => $(c).text().replace(/\s+/g, " ").trim())
            .get();

          const joined = cells.join(" ");
          if (joined.includes("Update harga LM Antam")) {
            const antamUpdateM = joined.match(/Update harga LM Antam:\s*([^\n]+?)(?=Harga pembelian|$)/i);
            if (antamUpdateM) antamUpdatedLabel = antamUpdateM[1].trim();
            const buybackM = joined.match(/Harga pembelian kembali\s*:?\s*Rp\.?\s*([\d.,]+)/i);
            if (buybackM) antamBuybackIdr = parseIndonesianNumber(buybackM[1]);
          }
          if (joined.includes("Update harga LM Pegadaian")) {
            const pegM = joined.match(/Update harga LM Pegadaian:\s*([^\n]+)/i);
            if (pegM) pegadaianUpdatedLabel = pegM[1].trim();
          }

          if (cells.length >= 3) {
            const weight = parseWeightGrams(cells[0]);
            if (!weight) return;

            const antamTotal = parseIndonesianNumber(cells[1]);
            const pegadaianTotal = parseIndonesianNumber(cells[2]);
            if (!antamTotal && !pegadaianTotal) return;

            const prev = denomByWeight.get(weight);
            const nextAntam = antamTotal ?? prev?.antamTotalIdr ?? null;
            const nextPegadaian = pegadaianTotal ?? prev?.pegadaianTotalIdr ?? null;

            denomByWeight.set(weight, {
              weightGrams: weight,
              label: `${weight} g`,
              antamTotalIdr: nextAntam,
              antamPerGramIdr: nextAntam ? Math.round(nextAntam / weight) : null,
              antamWithTaxIdr: nextAntam ? Math.round(nextAntam * 1.0025) : null,
              pegadaianTotalIdr: nextPegadaian,
              pegadaianPerGramIdr: nextPegadaian ? Math.round(nextPegadaian / weight) : null,
            });
          }
        });
    }
  });

  const denominations = Array.from(denomByWeight.values()).sort(
    (a, b) => a.weightGrams - b.weightGrams
  );

  return {
    spotIdrPerGram,
    spotUsdPerOz,
    spotDailyChangeIdr,
    antamBuybackIdr,
    antamUpdatedLabel,
    pegadaianUpdatedLabel,
    denominations,
  };
}

const TROY_OUNCE_IN_GRAMS = 31.1034768;

/**
 * Fetches 3 months of real daily XAU (GC=F) and USD/IDR (IDR=X) closes
 * to compute historical IDR/gram spot prices for moving averages, ATR, and RSI.
 */
export async function fetchYahooHistoricalIdrGold(): Promise<{
  points: PricePoint[];
  latestUsdIdr: number | null;
}> {
  const headers = {
    "User-Agent": "Mozilla/5.0 (compatible; EmasTracker/1.0)",
    Accept: "application/json",
  };

  const [gcRes, fxRes] = await Promise.all([
    fetch("https://query1.finance.yahoo.com/v8/finance/chart/GC=F?range=3mo&interval=1d", {
      headers,
      signal: AbortSignal.timeout(8000),
    }),
    fetch("https://query1.finance.yahoo.com/v8/finance/chart/IDR=X?range=3mo&interval=1d", {
      headers,
      signal: AbortSignal.timeout(8000),
    }),
  ]);

  if (!gcRes.ok || !fxRes.ok) {
    throw new Error(`Historical feed status: GC=${gcRes.status}, FX=${fxRes.status}`);
  }

  type YahooQuote = {
    close?: (number | null)[];
    high?: (number | null)[];
    low?: (number | null)[];
  };
  const gcJson = (await gcRes.json()) as {
    chart?: { result?: Array<{ timestamp?: number[]; indicators?: { quote?: YahooQuote[] } }> };
  };
  const fxJson = (await fxRes.json()) as {
    chart?: { result?: Array<{ timestamp?: number[]; indicators?: { quote?: YahooQuote[] } }> };
  };

  const gcResult = gcJson.chart?.result?.[0];
  const fxResult = fxJson.chart?.result?.[0];
  if (!gcResult?.timestamp || !fxResult?.timestamp) {
    return { points: [], latestUsdIdr: null };
  }

  const fxByDate = new Map<string, number>();
  const fxCloses = fxResult.indicators?.quote?.[0]?.close ?? [];
  let firstValidFx: number | null = null;
  let lastValidFx: number | null = null;
  fxResult.timestamp.forEach((ts, idx) => {
    const close = fxCloses[idx];
    if (typeof close === "number" && Number.isFinite(close) && close > 1000) {
      const dateStr = new Date(ts * 1000).toISOString().slice(0, 10);
      fxByDate.set(dateStr, close);
      if (firstValidFx === null) firstValidFx = close;
      lastValidFx = close;
    }
  });

  const pointsByDate = new Map<string, PricePoint>();
  const gcQuote = gcResult.indicators?.quote?.[0];
  const gcCloses = gcQuote?.close ?? [];
  const gcHighs = gcQuote?.high ?? [];
  const gcLows = gcQuote?.low ?? [];
  let runningFx = firstValidFx ?? lastValidFx ?? 16000;

  gcResult.timestamp.forEach((ts, idx) => {
    const xauUsd = gcCloses[idx];
    if (typeof xauUsd !== "number" || !Number.isFinite(xauUsd) || xauUsd <= 0) return;
    const dateStr = new Date(ts * 1000).toISOString().slice(0, 10);
    const matchedFx = fxByDate.get(dateStr);
    if (matchedFx) runningFx = matchedFx;

    const spotIdrPerGram = Math.round((xauUsd * runningFx) / TROY_OUNCE_IN_GRAMS);
    const xauHigh = gcHighs[idx];
    const xauLow = gcLows[idx];
    const highIdrPerGram =
      typeof xauHigh === "number" && Number.isFinite(xauHigh) && xauHigh > 0
        ? Math.max(spotIdrPerGram, Math.round((xauHigh * runningFx) / TROY_OUNCE_IN_GRAMS))
        : undefined;
    const lowIdrPerGram =
      typeof xauLow === "number" && Number.isFinite(xauLow) && xauLow > 0
        ? Math.min(spotIdrPerGram, Math.round((xauLow * runningFx) / TROY_OUNCE_IN_GRAMS))
        : undefined;

    pointsByDate.set(dateStr, {
      date: dateStr,
      spotIdrPerGram,
      highIdrPerGram,
      lowIdrPerGram,
      spotUsdPerOz: Number(xauUsd.toFixed(2)),
      usdIdrRate: Math.round(runningFx),
      source: "yahoo-xau-idr",
    });
  });

  const points = Array.from(pointsByDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  return { points, latestUsdIdr: lastValidFx ? Math.round(lastValidFx) : null };
}
