/**
 * Part Node.js del hook d'instrumentació de Next.js.
 *
 * Aquest mòdul només s'importa des de `register()` a instrumentation.ts quan
 * `process.env.NEXT_RUNTIME === "nodejs"`. Webpack elimina aquella branca en
 * compilar per al runtime edge, de manera que aquí podem usar imports normals
 * (sense `webpackIgnore`) de mòduls que depenen de Node (fs, path, crypto,
 * BullMQ, Prisma, node-cron…): webpack els compila al bundle del servidor Node
 * i, per tant, existeixen a `.next/server` en producció.
 *
 * Abans s'usaven imports dinàmics de "./lib/…" amb el comentari màgic
 * webpackIgnore, que al build standalone es resolien relatius a
 * `.next/server/instrumentation.js`, on aquests fitxers .ts no existeixen:
 * els workers, l'índex del Drive i els crons fallaven amb
 * "Cannot find module".
 *
 * Entre d'altres, programa la sincronització del Parlament cada 12 hores
 * (00:01 i 12:01).
 */
export async function registerNode() {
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

  // Índex del Drive: atributs filtrables (eliminat, ownerId, esCompartit…).
  // Sense aquesta configuració, la cerca full-text del Drive torna sempre buida.
  try {
    const { configureDriveIndex } = await import("@/lib/drive-search");
    await configureDriveIndex();
    console.log("[startup] Meilisearch drive index configured");
  } catch (e) {
    console.warn("[startup] Meilisearch drive index not configured:", (e as Error).message);
  }

  // Cua de feines en segon pla (BullMQ + Redis) — OCR, embeddings, reindexació.
  try {
    const { startWorkers } = await import("@/lib/workers");
    startWorkers();
  } catch (e) {
    console.warn("[startup] Cua de feines no disponible:", (e as Error).message);
  }

  // Transcripció de plens municipals (RunPod): worker de la cua (o cua en
  // memòria sense Redis) i represa dels plens que van quedar a mitges.
  try {
    const { startPlensWorker } = await import("@/lib/municipi-plens-pipeline");
    startPlensWorker();
  } catch (e) {
    console.warn("[startup] Cua de plens no disponible:", (e as Error).message);
  }

  // Transcripció de l'àudio de les reunions (RunPod): worker de la cua
  // «municipi-reunions» (o cua en memòria) i represa de les gravacions a mitges.
  try {
    const { startReunionsWorker } = await import("@/lib/municipi-reunions-pipeline");
    startReunionsWorker();
  } catch (e) {
    console.warn("[startup] Cua de reunions no disponible:", (e as Error).message);
  }

  // Altaveu v2: cua de preparació de recursos i render amb ffmpeg (lib/altaveu/cua.ts):
  // worker BullMQ «altaveu» (o cues en memòria sense Redis) i represa de les feines a mitges.
  try {
    const { startAltaveuWorker } = await import("@/lib/altaveu/cua");
    startAltaveuWorker();
  } catch (e) {
    console.warn("[startup] Cua d'Altaveu no disponible:", (e as Error).message);
  }

  // Transcripció amb IA dels vídeos del Parlament sense torns del Canal (RunPod):
  // represa dels vídeos que van quedar a mitges (lib/parlament-transcripcio-ia.ts).
  try {
    const { startTranscripcioIaWorker } = await import("@/lib/parlament-transcripcio-ia");
    startTranscripcioIaWorker();
  } catch (e) {
    console.warn("[startup] Transcripció IA del Parlament no disponible:", (e as Error).message);
  }

  // Investigació: reprèn els rastrejos de datoscif que van quedar a mitges (lib/investigacio/rastreig.ts)
  try {
    const { repenRastreigs } = await import("@/lib/investigacio/rastreig");
    await repenRastreigs();
  } catch (e) {
    console.warn("[startup] Rastrejos d'Investigació no represos:", (e as Error).message);
  }

  // WhatsApp: importa a la BD l'estat antic en fitxers (whatsapp-storage, milers de
  // pre-key-*/lid-mapping-*…; els mou a una carpeta de còpia) i reconnecta el bot si
  // estava activat. En segon pla: no ha de retardar l'arrencada del servidor.
  void import("@/lib/whatsapp")
    .then(({ autoStartWhatsApp }) => autoStartWhatsApp())
    .catch((e) => console.warn("[startup] WhatsApp no disponible:", (e as Error).message));

  // Còpia local dels vídeos del Canal Parlament al Drive: represa de les
  // descàrregues a mitges (lib/parlament-videos-descarrega.ts).
  try {
    const { startVideosDescarregaWorker } = await import("@/lib/parlament-videos-descarrega");
    startVideosDescarregaWorker();
  } catch (e) {
    console.warn("[startup] Descàrrega de vídeos del Parlament no disponible:", (e as Error).message);
  }

  // Anàlisi IA dels decrets d'alcaldia (model propi a RunPod): worker de la
  // cua (o cua en memòria) i represa dels decrets pendents o a mitges.
  try {
    const { startDecretsIaWorker } = await import("@/lib/municipi-decrets-ia-server");
    const { proveidorDecrets, motiuSenseRunpod } = await import("@/lib/runpod-llm");
    const prov = proveidorDecrets();
    console.log(
      `[startup] IA dels decrets i fitxes: ${prov ? `${prov.proveidor === "runpod" ? "RunPod" : "proveïdor general"} (${prov.model})` : "cap model configurat"}` +
        (prov?.proveidor !== "runpod" ? ` — RunPod no s'usa: ${motiuSenseRunpod()}` : "")
    );
    startDecretsIaWorker();
  } catch (e) {
    console.warn("[startup] Cua d'anàlisi IA dels decrets no disponible:", (e as Error).message);
  }

  // Junta de Govern Local: represa de les actes pendents d'analitzar amb IA.
  try {
    const { startJuntesIaWorker } = await import("@/lib/municipi-juntes-server");
    startJuntesIaWorker();
    const { netejarInformesOrfes } = await import("@/lib/municipi-preparacio-server");
    await netejarInformesOrfes();
    const { netejarInformesOrfesReunions } = await import("@/lib/municipi-reunions-generacio");
    await netejarInformesOrfesReunions();
  } catch (e) {
    console.warn("[startup] Cua d'anàlisi IA de les juntes no disponible:", (e as Error).message);
  }

  // Preparador de mocions: les operacions d'IA a mitges queden en error
  try {
    const { netejarIAMocionsOrfes } = await import("@/lib/municipi-mocions-server");
    await netejarIAMocionsOrfes();
  } catch (e) {
    console.warn("[startup] Neteja de les operacions IA de mocions no disponible:", (e as Error).message);
  }

  const cron = await import("node-cron");

  // Esborra l'àudio dels plens processats fa més de PLENS_AUDIO_RETENCIO_DIES (cada dia a les 03:45)
  cron.schedule("45 3 * * *", async () => {
    try {
      const { netejarAudiosAntics } = await import("@/lib/municipi-plens-pipeline");
      const n = await netejarAudiosAntics();
      if (n) console.log(`[cron] Plens: ${n} àudios antics esborrats`);
    } catch (err) {
      console.error("[cron] Error netejant l'àudio dels plens:", err);
    }
  });
  // Reunions: retenció de l'àudio (REUNIONS_AUDIO_RETENCIO_DIES, la transcripció es
  // conserva) i pujades per parts caducades (cada dia a les 03:55).
  cron.schedule("55 3 * * *", async () => {
    try {
      const { netejarAudiosReunions } = await import("@/lib/municipi-reunions-pipeline");
      const { netejarPujadesCaducades } = await import("@/lib/municipi-reunions-pujades");
      const n = await netejarAudiosReunions();
      const p = await netejarPujadesCaducades();
      if (n || p) console.log(`[cron] Reunions: ${n} àudios antics esborrats, ${p} pujades caducades`);
    } catch (err) {
      console.error("[cron] Error netejant l'àudio de les reunions:", err);
    }
  });
  // Altaveu: retenció de recursos (usatAt) i exportacions, previsualitzacions,
  // temporals i directoris orfes (cada dia a les 03:50; lib/altaveu/cua.ts).
  cron.schedule("50 3 * * *", async () => {
    try {
      const { netejarAltaveu } = await import("@/lib/altaveu/cua");
      const r = await netejarAltaveu();
      if (r.arxivats || r.exportacions || r.esborrades || r.orfes) {
        console.log(`[cron] Altaveu: ${r.arxivats} recursos arxivats, ${r.exportacions} fitxers d'exportació esborrats, ${r.esborrades} exportacions eliminades, ${r.orfes} temporals/orfes`);
      }
    } catch (err) {
      console.error("[cron] Error netejant Altaveu:", err);
    }
  });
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
      const { prisma } = await import("@/lib/prisma");
      const { purgeNodes } = await import("@/lib/drive-tree");

      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 30);

      const oldNodes = await prisma.driveNode.findMany({
        where: { eliminat: true, eliminatAt: { lt: cutoff } },
        select: { id: true },
      });

      if (!oldNodes.length) return;

      // Purga definitiva: descendents, fitxers físics, versions, miniatures,
      // quota (únic decrement: la paperera no la decrementa) i índex de cerca.
      await purgeNodes(oldNodes.map((n) => n.id), { rescueLive: true });
      console.log(`[cron] Auto-eliminats ${oldNodes.length} nodes de la paperera (>30 dies)`);
    } catch (err) {
      console.error("[cron] Error auto-eliminant paperera:", err);
    }
  });

  console.log("[scheduler] Drive trash auto-delete scheduled at 03:00 daily");

  // Recordatoris de tasques de documents (24h abans i en vèncer)
  (await import("@/lib/drive-tasques-cron")).registerTasquesCron(cron);

  // Recordatoris de terminis parlamentaris (72 h, 24 h i el mateix dia)
  (await import("@/lib/terminis")).registerTerminisCron(cron);

  // Mòdul Parlament: fonts de sincronització amb parlament.cat (lib/parlament-sync-fonts.ts)
  try {
    (await import("@/lib/parlament-sync")).registerParlamentSyncCron(cron);
  } catch (e) {
    console.warn("[startup] Sincronització del mòdul Parlament no disponible:", (e as Error).message);
  }

  // Alertes d'accés anòmal (cada 5 min) i retenció de carpetes (diària)
  (await import("@/lib/anomaly-detector")).registerAnomalyCron(cron);
  (await import("@/lib/drive-retencio")).registerRetencioCron(cron);
  (await import("@/lib/drive-lectures")).registerLecturesCron(cron);
  // Publicació automàtica de comunicats embargats (cada minut)
  (await import("@/lib/drive-embargo")).registerEmbargoCron(cron);
  // Dia D: escalat automàtic d'incidències i sol·licituds (cada minut) i purga RGPD (diària)
  (await import("@/lib/diad-escalat")).registerDiaDCron(cron);
  // Atles: conciliació d'INE, historial d'estats calculats i alertes crítiques (06:40)
  (await import("@/lib/atles-cron")).registerAtlesCron(cron);

  // Institucions (diputacions, AMB, consells comarcals actius): sincronització
  // incremental de totes les fonts + alertes + índex de cerca (i IA automàtica de
  // les actes noves si està activada a /institucions/configuracio) — cada dia a les 03:30.
  cron.schedule("30 3 * * *", async () => {
    console.log("[scheduler] Starting scheduled institucions sync…");
    try {
      const { cronInstitucions } = await import("@/lib/diputacions/tasques");
      await cronInstitucions();
      console.log("[scheduler] Institucions sync done");
    } catch (err) {
      console.error("[scheduler] Institucions sync failed:", err);
    }
  });

  console.log("[scheduler] Institucions sync scheduled at 03:30 daily");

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
      const { cleanupOldLogs } = await import("@/lib/log-retention");
      const { audit } = await import("@/lib/audit-logger");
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
      const { runBackup, verifyBackup, promoteMonthlyIfDue, pruneOldBackups } = await import("@/lib/backup");
      const { audit } = await import("@/lib/audit-logger");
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
      // Una còpia mensual (només de backups verificats) + purga: 7 dies de diaris i 1 mes de mensual
      const monthly = verification.ok ? await promoteMonthlyIfDue(result.filePath!).catch(() => null) : null;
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
          mirrored: result.mirrored, mirrorErrors: result.mirrorErrors, monthly,
          prunedCount,
        },
        outcome: verification.ok ? "SUCCESS" : "FAILURE",
        severity: verification.ok ? "INFO" : "CRITICAL",
      }).catch(() => null);
    });

    console.log("[scheduler] Backup scheduled at 02:30 daily");

    // ─── Simulacre de restauració real (mensual, dia 1 a les 05:00) ─────────
    cron.schedule("0 5 1 * *", async () => {
      const { runRestoreDrill } = await import("@/lib/backup");
      const { audit } = await import("@/lib/audit-logger");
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
