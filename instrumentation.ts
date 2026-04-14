/**
 * Next.js instrumentation hook — runs once when the server starts.
 * Schedules the parlament sync job every 12 hours (00:01 and 12:01).
 */
export async function register() {
  // Only run in Node.js runtime (not Edge)
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Validate required environment variables at startup — fail fast on misconfiguration
  try {
    const { validateEnv } = await import("@/lib/env-validation");
    validateEnv();
    console.log("[startup] Environment variables validated OK");
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }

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

  // Auto-eliminar paperera >30 dies (cada dia a les 03:00)
  cron.schedule("0 3 * * *", async () => {
    try {
      const { prisma } = await import(/* webpackIgnore: true */ "@/lib/prisma");
      const { deleteFile } = await import(/* webpackIgnore: true */ "@/lib/drive-storage");
      const { decrementUsed } = await import(/* webpackIgnore: true */ "@/lib/drive-quota");
      const { unindexDriveNode } = await import(/* webpackIgnore: true */ "@/lib/drive-search");

      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 30);

      const oldNodes = await prisma.driveNode.findMany({
        where: { eliminat: true, eliminatAt: { lt: cutoff } },
        select: { id: true, rutaFisica: true, mida: true, ownerId: true },
      });

      if (!oldNodes.length) return;

      // PERF-007: Esborrats físics i desindexa en paral·lel (en lloc de seqüencial)
      await Promise.all(oldNodes.map((node) => deleteFile(node.rutaFisica ?? "").catch(() => null)));
      await Promise.all(oldNodes.map((node) => unindexDriveNode(node.id).catch(() => null)));

      // Quota agrupada per owner per minimitzar queries
      const quotaByOwner = new Map<string, bigint>();
      for (const node of oldNodes) {
        if (node.mida && node.ownerId) {
          quotaByOwner.set(node.ownerId, (quotaByOwner.get(node.ownerId) ?? BigInt(0)) + node.mida);
        }
      }
      await Promise.all(
        Array.from(quotaByOwner.entries()).map(([ownerId, bytes]) =>
          decrementUsed(ownerId, bytes).catch(() => null)
        )
      );

      // Esborrat massiu a BD en una sola query
      await prisma.driveNode.deleteMany({ where: { id: { in: oldNodes.map((n) => n.id) } } });
      console.log(`[cron] Auto-eliminats ${oldNodes.length} nodes de la paperera (>30 dies)`);
    } catch (err) {
      console.error("[cron] Error auto-eliminant paperera:", err);
    }
  });

  console.log("[scheduler] Drive trash auto-delete scheduled at 03:00 daily");

  // ─── Premsa: scraping cada 5 minuts ──────────────────────────────────────
  cron.schedule("*/5 * * * *", async () => {
    try {
      const { runPremsaScraping } = await import(/* webpackIgnore: true */ "@/lib/premsa-scraper");
      const { processPendingNoticies } = await import(/* webpackIgnore: true */ "@/lib/premsa-analisi");

      const results = await runPremsaScraping();
      const totalInserted = results.reduce((a, r) => a + r.inserted, 0);
      if (totalInserted > 0) {
        console.log(`[premsa-cron] ${totalInserted} noves notícies importades`);
      }

      const analyzed = await processPendingNoticies(20);
      if (analyzed > 0) {
        console.log(`[premsa-cron] ${analyzed} notícies analitzades per IA`);
      }
    } catch (err) {
      console.error("[premsa-cron] Error en el cicle:", err);
    }
  });

  console.log("[scheduler] Premsa scraping scheduled every 5 minutes");
}
