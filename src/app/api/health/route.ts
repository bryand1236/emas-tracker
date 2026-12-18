import { NextResponse } from "next/server";
import { readMarketCache } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  const cache = await readMarketCache();
  return NextResponse.json({
    ok: true,
    cronActive: Boolean(globalThis.__emasTrackerCronStarted),
    lastSyncedAt: cache.lastSyncedAt,
    activeSource: cache.activeSource,
    latestSpotIdr: cache.spotIdrPerGram,
    historyDays: cache.history.length,
    denominationsCount: cache.denominations.length,
    lastCronStatus: cache.cronLogs[0]?.status ?? null,
  });
}
