import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { potParlament, requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { PARLAMENT_AUDIT_CATEGORIES, auditActionLabel, auditCategoryOf, auditResourceLabel, auditRowsToCsv } from "@/lib/audit-labels";
import {
  calcularEstadistiques,
  filtreAuditoriaWhere,
  llegirFiltresAuditoria,
  resumFiltres,
  type AuditoriaResponse,
  type AuditoriaStatsResponse,
  type EventAuditoria,
} from "@/lib/parlament-espai-auditoria";

export const runtime = "nodejs";

/** Màxim d'events per exportació CSV */
const MAX_CSV = 10_000;
/** Màxim d'events que es llegeixen per calcular les estadístiques */
const MAX_STATS = 20_000;

const SELECT = {
  id: true, timestamp: true, userId: true, userEmail: true, action: true, resource: true, resourceId: true,
  details: true, ipAddress: true, userAgent: true, outcome: true, severity: true, espaiId: true,
} as const;

/**
 * GET /api/parlament/espais/[slug]/auditoria — registre d'auditoria de l'espai.
 *
 *   ?desde=&fins=&usuari=&categoria=&recurs=&resultat=&severitat=&q=   filtres
 *   &cursor=&limit=                                                   paginació (més recent primer)
 *   &vista=stats                                                      estadístiques del període
 *   &format=csv                                                       exportació (queda auditada)
 *
 * Abast estricte: només events amb AuditLog.espaiId = aquest espai. Accés:
 * permís «auditoria» (VIEW) o gestió de rols i permisos (EDIT).
 */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireParlamentApi(params.slug, ["auditoria.veure", "rols.editar"]);
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const sp = req.nextUrl.searchParams;
  const filtres = llegirFiltresAuditoria(sp);
  const where = filtreAuditoriaWhere(espaiId, filtres);

  // ─── Estadístiques ───────────────────────────────────────────────────────
  if (sp.get("vista") === "stats") {
    const fins = filtres.fins ?? new Date();
    const desde = filtres.desde ?? new Date(fins.getTime() - 29 * 86_400_000);
    if (fins.getTime() - desde.getTime() > 366 * 86_400_000) return errorResponse("El període màxim és d'un any", "VALIDATION_ERROR", 400);
    const whereStats = filtreAuditoriaWhere(espaiId, { ...filtres, desde, fins });
    const events = await prisma.auditLog.findMany({
      where: whereStats,
      select: { timestamp: true, userId: true, userEmail: true, outcome: true, action: true },
      orderBy: { timestamp: "desc" },
      take: MAX_STATS + 1,
    });
    const parcial = events.length > MAX_STATS;
    const body: AuditoriaStatsResponse = {
      stats: calcularEstadistiques(events.slice(0, MAX_STATS), desde, fins, parcial),
      desde: desde.toISOString(),
      fins: fins.toISOString(),
    };
    return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
  }

  // ─── Exportació CSV ──────────────────────────────────────────────────────
  if (sp.get("format") === "csv") {
    if (!potParlament(perm.access, "auditoria.exportar") && !potParlament(perm.access, "rols.editar")) {
      return errorResponse("No tens permís per exportar l'auditoria", "FORBIDDEN", 403);
    }
    const rows = await prisma.auditLog.findMany({ where, select: SELECT, orderBy: [{ timestamp: "desc" }, { id: "desc" }], take: MAX_CSV });
    await auditParlament(perm, req, {
      action: "PARLAMENT_AUDITORIA_EXPORT", resource: "AuditLog",
      details: { files: rows.length, limit: MAX_CSV, filtres: resumFiltres(filtres) },
      severity: "WARN",
    });
    const nom = `auditoria-${perm.access.espai.slug}-${new Date().toISOString().slice(0, 10)}.csv`;
    return new NextResponse(auditRowsToCsv(rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${nom}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  // ─── Llistat paginat ─────────────────────────────────────────────────────
  const limit = Math.min(100, Math.max(1, parseInt(sp.get("limit") ?? "50", 10) || 50));
  const cursor = sp.get("cursor")?.slice(0, 64) || null;
  if (cursor) {
    // El cursor ha de ser un event d'aquest espai (no es pot fer servir per sondejar-ne d'altres)
    const ok = await prisma.auditLog.count({ where: { id: cursor, espaiId } });
    if (!ok) return errorResponse("Cursor no vàlid", "VALIDATION_ERROR", 400);
  }
  const rows = await prisma.auditLog.findMany({
    where,
    select: SELECT,
    orderBy: [{ timestamp: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
  });
  const pagina = rows.slice(0, limit);

  const [usuarisRaw, recursosRaw] = cursor
    ? [[], []]
    : await Promise.all([
        prisma.auditLog.groupBy({ by: ["userId", "userEmail"], where: { espaiId, userId: { not: null } }, _count: { _all: true }, orderBy: { _count: { userId: "desc" } }, take: 200 }),
        prisma.auditLog.groupBy({ by: ["resource"], where: { espaiId }, orderBy: { resource: "asc" }, take: 100 }),
      ]);

  if (!cursor) {
    await auditParlament(perm, req, {
      action: "PARLAMENT_AUDITORIA_VIEW", resource: "AuditLog",
      details: { filtres: resumFiltres(filtres), resultats: pagina.length },
    });
  }

  const events: EventAuditoria[] = pagina.map((r) => ({
    id: r.id,
    timestamp: r.timestamp.toISOString(),
    userId: r.userId,
    userEmail: r.userEmail,
    action: r.action,
    actionLabel: auditActionLabel(r.action),
    categoria: auditCategoryOf(r.action, PARLAMENT_AUDIT_CATEGORIES)?.id ?? null,
    resource: r.resource,
    resourceLabel: auditResourceLabel(r.resource),
    resourceId: r.resourceId,
    outcome: r.outcome,
    severity: r.severity,
    ipAddress: r.ipAddress,
    userAgent: r.userAgent,
    details: r.details,
  }));
  const usuarisMap = new Map<string, string | null>();
  for (const u of usuarisRaw) if (u.userId && !usuarisMap.has(u.userId)) usuarisMap.set(u.userId, u.userEmail);
  const body: AuditoriaResponse = {
    events,
    nextCursor: rows.length > limit ? pagina[pagina.length - 1]?.id ?? null : null,
    usuaris: Array.from(usuarisMap.entries()).map(([userId, email]) => ({ userId, email })),
    recursos: recursosRaw.map((r) => r.resource),
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
