import fs from "node:fs/promises";
import path from "node:path";
import type { MarketCacheFile, PricePoint } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const CACHE_PATH = path.join(DATA_DIR, "market-cache.json");

const EMPTY_CACHE: MarketCacheFile = {
  lastSyncedAt: null,
  spotIdrPerGram: null,
  spotUsdPerOz: null,
  spotDailyChangeIdr: null,
  usdIdrRate: null,
  antamBuybackIdr: null,
  antamUpdatedLabel: null,
  pegadaianUpdatedLabel: null,
  activeSource: "not-synced",
  requiresLogamMuliaKey: false,
  denominations: [],
  history: [],
  cronLogs: [],
};

let writeQueue = Promise.resolve();

export async function readMarketCache(): Promise<MarketCacheFile> {
  try {
    const raw = await fs.readFile(CACHE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<MarketCacheFile> | null;
    if (!parsed || typeof parsed !== "object") {
      return { ...EMPTY_CACHE };
    }
    return {
      ...EMPTY_CACHE,
      ...parsed,
      denominations: Array.isArray(parsed.denominations)
        ? parsed.denominations.filter(
            (row) =>
              row &&
              typeof row.weightGrams === "number" &&
              Number.isFinite(row.weightGrams) &&
              row.weightGrams > 0
          )
        : [],
      history: Array.isArray(parsed.history)
        ? parsed.history.filter(
            (pt) =>
              pt &&
              typeof pt.date === "string" &&
              pt.date.length >= 10 &&
              typeof pt.spotIdrPerGram === "number" &&
              Number.isFinite(pt.spotIdrPerGram) &&
              pt.spotIdrPerGram > 0
          )
        : [],
      cronLogs: Array.isArray(parsed.cronLogs) ? parsed.cronLogs : [],
    };
  } catch {
    return { ...EMPTY_CACHE };
  }
}

export async function writeMarketCache(next: MarketCacheFile): Promise<void> {
  const nextWrite = writeQueue
    .catch(() => undefined)
    .then(async () => {
      await fs.mkdir(DATA_DIR, { recursive: true });
      const tmpPath = `${CACHE_PATH}.${process.pid}.${Date.now()}.tmp`;
      try {
        await fs.writeFile(tmpPath, JSON.stringify(next, null, 2), "utf8");
        await fs.rename(tmpPath, CACHE_PATH);
      } catch (err) {
        await fs.unlink(tmpPath).catch(() => undefined);
        throw err;
      }
    });
  writeQueue = nextWrite.catch(() => undefined);
  return nextWrite;
}

export function mergePriceHistory(
  existing: PricePoint[],
  incoming: PricePoint[],
  maxDays = 120
): PricePoint[] {
  const byDate = new Map<string, PricePoint>();
  for (const pt of existing) {
    if (!pt?.date || !Number.isFinite(pt.spotIdrPerGram) || pt.spotIdrPerGram <= 0) {
      continue;
    }
    byDate.set(pt.date, pt);
  }
  for (const pt of incoming) {
    if (!pt?.date || !Number.isFinite(pt.spotIdrPerGram) || pt.spotIdrPerGram <= 0) {
      continue;
    }
    const prev = byDate.get(pt.date);
    byDate.set(pt.date, {
      ...prev,
      ...pt,
      highIdrPerGram: pt.highIdrPerGram ?? prev?.highIdrPerGram,
      lowIdrPerGram: pt.lowIdrPerGram ?? prev?.lowIdrPerGram,
      spotUsdPerOz: pt.spotUsdPerOz ?? prev?.spotUsdPerOz,
      usdIdrRate: pt.usdIdrRate ?? prev?.usdIdrRate,
      antam1gIdr: pt.antam1gIdr ?? prev?.antam1gIdr,
      antamBuybackIdr: pt.antamBuybackIdr ?? prev?.antamBuybackIdr,
    });
  }

  return Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-maxDays);
}
