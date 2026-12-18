export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureCronStarted, readAndPrimeOnBoot } = await import("./lib/boot-cron");
    ensureCronStarted();
    void readAndPrimeOnBoot();
  }
}
