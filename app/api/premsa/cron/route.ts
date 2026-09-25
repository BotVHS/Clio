import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { runPremsaScraping, scrapePeriodicRSS } from "@/lib/premsa-scraper";
import { processPendingNoticies } from "@/lib/premsa-analisi";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

/**
 * POST /api/premsa/cron
 *
 * Modes:
 *  - normal (default): scraping RSS + anàlisi IA de les notícies pendents
 *  - recover: recupera notícies de les últimes 48h tornant a fer el scraping
 *    de tots els periòdics actius (ignora dedup temporal, max 100 items per feed)
 *
 * Pot ser cridat:
 *  - Pel scheduler intern (instrumentation-node.ts, cada 5 min)
 *  - Manualment per un ADMIN des del panell
 *  - Per un cron extern via header X-Cron-Secret
 */
export async function POST(req: NextRequest) {
  const cronSecret = req.headers.get("x-cron-secret");
  const validSecret =
    process.env.CRON_SECRET && cronSecret === process.env.CRON_SECRET;

  if (!validSecret) {
    const session = await auth();
    if (!session || session.user.role !== "ADMIN") {
      return NextResponse.json({ error: "No autoritzat" }, { status: 403 });
    }
  }

  const body = await req.json().catch(() => ({}));
  const mode: "normal" | "recover" = body.mode === "recover" ? "recover" : "normal";

  const t0 = Date.now();
  logger.info({ mode }, "[premsa-cron] Iniciant cicle de scraping");

  try {
    let totalInserted = 0;
    let totalErrors = 0;

    if (mode === "recover") {
      // ── Mode recuperació: tots els periòdics, sense límit de temps ──────────
      const periodics = await prisma.periodic.findMany({
        where: { actiu: true, rssUrl: { not: null } },
        orderBy: { nom: "asc" },
      });

      logger.info(
        { total: periodics.length },
        "[premsa-cron] Recuperació: iniciant scraping de tots els periòdics"
      );

      const chunkSize = 5;
      for (let i = 0; i < periodics.length; i += chunkSize) {
        const chunk = periodics.slice(i, i + chunkSize);
        const results = await Promise.all(chunk.map((p) => scrapePeriodicRSS(p)));
        totalInserted += results.reduce((a, r) => a + r.inserted, 0);
        totalErrors += results.filter((r) => r.error).length;
      }
    } else {
      // ── Mode normal ──────────────────────────────────────────────────────────
      const scrapingResults = await runPremsaScraping();
      totalInserted = scrapingResults.reduce((a, r) => a + r.inserted, 0);
      totalErrors = scrapingResults.filter((r) => r.error).length;
    }

    // ── Anàlisi IA (100 en mode recover, 100 en normal — processament paral·lel x5) ──
    const analyzed = await processPendingNoticies(mode === "recover" ? 200 : 100);

    const elapsed = Date.now() - t0;
    logger.info(
      { mode, totalInserted, totalErrors, analyzed, elapsed },
      "[premsa-cron] Cicle completat"
    );

    await audit({
      action: "PREMSA_CRON_RUN", resource: "Noticia",
      details: { mode, inserted: totalInserted, errors: totalErrors, analyzed, elapsed },
      outcome: totalErrors > 0 ? "FAILURE" : "SUCCESS", severity: "INFO",
    });

    return NextResponse.json({
      ok: true,
      mode,
      scraping: { inserted: totalInserted, errors: totalErrors },
      analyzed,
      elapsed,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err }, "[premsa-cron] Error en el cicle");
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
