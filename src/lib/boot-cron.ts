import { ensureCronStarted, getMarketPayload } from "./gold-cron";

export { ensureCronStarted };

export async function readAndPrimeOnBoot() {
  try {
    await getMarketPayload(false);
  } catch (err) {
    console.error("[emas-tracker] Initial boot sync failed:", err);
  }
}
