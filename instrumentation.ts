/**
 * Next.js instrumentation hook — runs once when the server starts.
 * Schedules the parlament sync job every 12 hours (00:01 and 12:01).
 */
export async function register() {
  // Observabilitat (GlitchTip) — s'inicialitza per a cada runtime on Next.js
  // executa codi de servidor (nodejs i edge/middleware).
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  } else if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }

  // La resta d'aquest hook (crons, cua de feines, validació d'entorn) només
  // s'executa al runtime Node.js.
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

  // Cua de feines en segon pla (BullMQ + Redis) — OCR, embeddings, reindexació.
  // webpackIgnore: lib/workers.ts arriba (via drive-ia/drive-storage) a mòduls
  // natius de Node (fs, path, crypto) que trenquen el bundle del runtime edge
  // si webpack els intenta resoldre estàticament — vegeu la resta d'imports
  // d'aquest fitxer, que ja segueixen el mateix patró.
  try {
    const { startWorkers } = await import(/* webpackIgnore: true */ "./lib/workers");
    startWorkers();
  } catch (e) {
    console.warn("[startup] Cua de feines no disponible:", (e as Error).message);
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
      const { prisma } = await import(/* webpackIgnore: true */ "./lib/prisma");
      const { deleteFile } = await import(/* webpackIgnore: true */ "./lib/drive-storage");
      const { decrementUsed } = await import(/* webpackIgnore: true */ "./lib/drive-quota");
      const { unindexDriveNode } = await import(/* webpackIgnore: true */ "./lib/drive-search");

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

  // Sincronització de dades públiques de les diputacions (pressupostos,
  // licitacions, retribucions, actes, agenda) — cada dia a les 03:30.
  cron.schedule("30 3 * * *", async () => {
    console.log("[scheduler] Starting scheduled diputacions sync…");
    try {
      const { syncAllDiputacions } = await import(/* webpackIgnore: true */ "./lib/diputacions/sync-job");
      const results = await syncAllDiputacions();
      const flat = Object.values(results).flat();
      const totalCreats = flat.reduce((a, r) => a + r.itemsCreats, 0);
      const totalErrors = flat.filter((r) => r.status === "ERROR").length;
      console.log(`[scheduler] Diputacions sync done — creats: ${totalCreats}, errors: ${totalErrors}`);
    } catch (err) {
      console.error("[scheduler] Diputacions sync failed:", err);
    }
  });

  console.log("[scheduler] Diputacions sync scheduled at 03:30 daily");

  // ─── Premsa: scraping cada 2 minuts ──────────────────────────────────────
  // Evita solapaments: si un cicle encara corre, salta aquest tick.
  let premsaCronRunning = false;
  cron.schedule("*/2 * * * *", async () => {
    if (premsaCronRunning) {
      console.warn("[premsa-cron] Cicle anterior encara en curs, saltant aquest tick");
      return;
    }
    premsaCronRunning = true;
    try {
      // Cridem l'API route en comptes d'importar directament (evita ERR_MODULE_NOT_FOUND en dev)
      // Nota: sempre via localhost/port intern, mai NEXTAUTH_URL — dins del contenidor
      // no es pot fer hairpin cap a l'IP/port públic mapejat pel host (Synology no ho suporta).
      const base = process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : `http://localhost:${process.env.PORT ?? 3000}`;
      const secret = process.env.CRON_SECRET ?? "";
      const res = await fetch(`${base}/api/premsa/cron`, {
        method: "POST",
        headers: { "x-cron-secret": secret },
        signal: AbortSignal.timeout(10 * 60 * 1000), // 10 min màxim
      });
      if (!res.ok) {
        console.error(`[premsa-cron] API retorna ${res.status}`);
      }
    } catch (err) {
      console.error("[premsa-cron] Error en el cicle:", err);
    } finally {
      premsaCronRunning = false;
    }
  });

  console.log("[scheduler] Premsa scraping scheduled every 2 minutes");

  // ─── Retenció de logs d'auditoria (ISO/IEC 27001:2022 A.8.15) ────────────
  // Elimina els registres més antics que el període de retenció configurat
  // (AUDIT_LOG_RETENTION_DAYS, per defecte 90 dies). Cada dia a les 04:00.
  cron.schedule("0 4 * * *", async () => {
    try {
      const { cleanupOldLogs } = await import(/* webpackIgnore: true */ "./lib/log-retention");
      const { audit } = await import(/* webpackIgnore: true */ "./lib/audit-logger");
      const retentionDays = parseInt(process.env.AUDIT_LOG_RETENTION_DAYS || "90", 10) || 90;
      const stats = await cleanupOldLogs(retentionDays);
      if (stats.deletedCount > 0) {
        console.log(`[cron] Retenció d'auditoria: ${stats.deletedCount} registres eliminats (>${retentionDays} dies)`);
      }
      await audit({
        action: "AUDIT_RETENTION_CLEANUP",
        resource: "AuditLog",
        details: {
          retentionDays,
          deletedCount: stats.deletedCount,
          cutoffDate: stats.cutoffDate.toISOString(),
        },
        outcome: "SUCCESS",
        severity: "INFO",
      });
    } catch (err) {
      console.error("[cron] Error en la retenció de logs d'auditoria:", err);
    }
  });

  console.log("[scheduler] Audit log retention scheduled at 04:00 daily");

  // ─── Còpies de seguretat (ISO/IEC 27001:2022 A.8.13) ─────────────────────
  // Dump xifrat cada dia a les 02:30 + verificació (pg_restore --list) + purga
  // de backups antics. Desactivable amb BACKUP_ENABLED=false.
  if (process.env.BACKUP_ENABLED !== "false") {
    cron.schedule("30 2 * * *", async () => {
      const { runBackup, verifyBackup, pruneOldBackups } = await import(/* webpackIgnore: true */ "./lib/backup");
      const { audit } = await import(/* webpackIgnore: true */ "./lib/audit-logger");
      const result = await runBackup();
      if (!result.ok) {
        console.error("[cron] Backup fallit:", result.error);
        await audit({
          action: "BACKUP_CREATED", resource: "Backup",
          details: { error: result.error }, outcome: "ERROR", severity: "CRITICAL",
        }).catch(() => null);
        return;
      }

      const verification = await verifyBackup(result.filePath!);
      const prunedCount = await pruneOldBackups().catch(() => 0);

      console.log(
        `[cron] Backup ${verification.ok ? "creat i verificat" : "creat però NO verificat"}: ` +
        `${result.filePath} (${result.sizeBytes} bytes, ${result.durationMs} ms)`
      );

      await audit({
        action: "BACKUP_CREATED", resource: "Backup",
        details: {
          filePath: result.filePath, sizeBytes: result.sizeBytes, durationMs: result.durationMs,
          verified: verification.ok, tableCount: verification.tableCount, verifyError: verification.error,
          prunedCount,
        },
        outcome: verification.ok ? "SUCCESS" : "FAILURE",
        severity: verification.ok ? "INFO" : "CRITICAL",
      }).catch(() => null);
    });

    console.log("[scheduler] Backup scheduled at 02:30 daily");

    // ─── Simulacre de restauració real (mensual, dia 1 a les 05:00) ─────────
    cron.schedule("0 5 1 * *", async () => {
      const { runRestoreDrill } = await import(/* webpackIgnore: true */ "./lib/backup");
      const { audit } = await import(/* webpackIgnore: true */ "./lib/audit-logger");
      const result = await runRestoreDrill();
      console.log(
        result.ok
          ? `[cron] Simulacre de restauració OK (${result.userCount} usuaris)`
          : `[cron] Simulacre de restauració FALLIT: ${result.error}`
      );
      await audit({
        action: "BACKUP_RESTORE_DRILL", resource: "Backup",
        details: { userCount: result.userCount, error: result.error },
        outcome: result.ok ? "SUCCESS" : "FAILURE",
        severity: result.ok ? "INFO" : "CRITICAL",
      }).catch(() => null);
    });

    console.log("[scheduler] Backup restore drill scheduled monthly (1st, 05:00)");
  } else {
    console.log("[scheduler] Backups disabled (BACKUP_ENABLED=false)");
  }
}

// Captura errors no gestionats de Server Components / Route Handlers cap a
// GlitchTip (no fa res si GLITCHTIP_DSN no està configurat — captureRequestError
// simplement no troba cap client Sentry inicialitzat).
export async function onRequestError(...args: Parameters<typeof import("@sentry/nextjs").captureRequestError>) {
  if (!process.env.GLITCHTIP_DSN) return;
  const Sentry = await import("@sentry/nextjs");
  await Sentry.captureRequestError(...args);
}
