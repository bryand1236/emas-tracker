import { EmasTrackerClient } from "@/components/EmasTrackerClient";
import { getMarketPayload } from "@/lib/gold-cron";
import type { GoldMarketPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let initialData: GoldMarketPayload | null = null;
  let initialError: string | null = null;

  try {
    initialData = await getMarketPayload(false);
  } catch (err) {
    initialError =
      err instanceof Error
        ? err.message
        : "Unable to load initial Indonesian gold market data.";
  }

  return (
    <EmasTrackerClient initialData={initialData} initialError={initialError} />
  );
}
