/**
 * Next.js instrumentation hook — runs once when the server starts.
 * Schedules the parlament sync job every 12 hours (00:01 and 12:01).
 */
export async function register() {
  // Only run in Node.js runtime (not Edge)
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Ensure Meilisearch index exists and is configured
  try {
    const { configureIndex } = await import("@/lib/meilisearch");
    await configureIndex();
    console.log("[startup] Meilisearch index configured");
  } catch (e) {
    console.warn("[startup] Meilisearch not available:", (e as Error).message);
  }

  const cron = await import(/* webpackIgnore: true */ "node-cron");
  const { runSyncJob } = await import("@/lib/sync-job");

  // "1 0,12 * * *" → minute 1 of hours 0 and 12 every day
  cron.schedule("1 0,12 * * *", async () => {
    console.log("[scheduler] Starting scheduled parlament sync…");
    try {
      const results = await runSyncJob();
      const total = results.reduce(
        (acc, r) => ({
          created: acc.created + r.created,
          updated: acc.updated + r.updated,
          errors: acc.errors + r.errors,
        }),
        { created: 0, updated: 0, errors: 0 }
      );
      console.log(
        `[scheduler] Sync done — created: ${total.created}, updated: ${total.updated}, errors: ${total.errors}`
      );
    } catch (err) {
      console.error("[scheduler] Sync failed:", err);
    }
  });

  console.log("[scheduler] Parlament sync scheduled at 00:01 and 12:01 daily");
}
