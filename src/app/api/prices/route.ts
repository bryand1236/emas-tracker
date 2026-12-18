import { NextResponse } from "next/server";
import { getMarketPayload, type MarketPayloadQuoteInput } from "@/lib/gold-cron";

export const dynamic = "force-dynamic";

function parseOptionalNumber(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const num = Number.parseFloat(raw);
  return Number.isFinite(num) && num >= 0 ? num : undefined;
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const force = url.searchParams.get("refresh") === "1";

    const rawHorizon = url.searchParams.get("horizon");
    const horizon =
      rawHorizon === "swing" || rawHorizon === "long" || rawHorizon === "dca"
        ? rawHorizon
        : undefined;

    const quoteInput: MarketPayloadQuoteInput = {
      customBuy: parseOptionalNumber(url.searchParams.get("buy")),
      customSell: parseOptionalNumber(url.searchParams.get("sell")),
      spreadPct: parseOptionalNumber(url.searchParams.get("spreadPct")),
      buyTaxPct: parseOptionalNumber(url.searchParams.get("buyTaxPct")),
      sellTaxPct: parseOptionalNumber(url.searchParams.get("sellTaxPct")),
      adminFeeIdr: parseOptionalNumber(url.searchParams.get("adminFeeIdr")),
      horizon,
    };

    const hasQuoteParams = Object.values(quoteInput).some(
      (value) => value !== undefined
    );

    const payload = await getMarketPayload(
      force,
      hasQuoteParams ? quoteInput : undefined
    );
    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to load Indonesian gold price data.",
      },
      { status: 500 }
    );
  }
}
