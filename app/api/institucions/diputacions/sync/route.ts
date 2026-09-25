import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { syncDiputacio, syncAllDiputacions, type SyncDataset } from "@/lib/diputacions/sync-job";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

/**
 * POST /api/institucions/diputacions/sync
 * Body opcional: { slug?: string, datasets?: SyncDataset[] }
 *
 * Pot ser cridat pel scheduler intern (instrumentation-node.ts, directament via
 * lib), per un ADMIN/usuari amb EDIT a institucions.diputacions.sync des del
 * botó "Sincronitzar ara", o per un cron extern via capçalera X-Cron-Secret.
 */
export async function POST(req: NextRequest) {
  const cronSecret = req.headers.get("x-cron-secret");
  const validSecret = process.env.CRON_SECRET && cronSecret === process.env.CRON_SECRET;

  let userId: string | undefined;
  let userEmail: string | undefined;

  if (!validSecret) {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "No autoritzat" }, { status: 401 });
    const allowed = await hasPermission(session.user.id, session.user.role, "institucions.diputacions.sync", "EDIT");
    if (!allowed) return NextResponse.json({ error: "No autoritzat" }, { status: 403 });
    userId = session.user.id;
    userEmail = session.user.email ?? undefined;
  }

  const body = await req.json().catch(() => ({}));
  const slug: string | undefined = typeof body.slug === "string" ? body.slug : undefined;
  const datasets: SyncDataset[] | undefined = Array.isArray(body.datasets) ? body.datasets : undefined;

  try {
    let results;
    if (slug) {
      const diputacio = await prisma.diputacio.findUnique({ where: { slug } });
      if (!diputacio) return NextResponse.json({ error: "Diputació no trobada" }, { status: 404 });
      results = { [slug]: await syncDiputacio(diputacio, datasets) };
    } else {
      results = await syncAllDiputacions(datasets);
    }

    const totalCreats = Object.values(results).flat().reduce((a, r) => a + r.itemsCreats, 0);
    const totalErrors = Object.values(results).flat().filter((r) => r.status === "ERROR").length;

    await audit({
      userId,
      userEmail,
      action: "INSTITUCIONS_SYNC_RUN",
      resource: "Diputacio",
      resourceId: slug ?? "ALL",
      details: { slug, datasets, totalCreats, totalErrors },
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
      outcome: totalErrors > 0 ? "FAILURE" : "SUCCESS",
      severity: "INFO",
    });

    return NextResponse.json({ ok: true, results });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
