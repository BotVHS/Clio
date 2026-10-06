import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { esTipusTasca, llancaTasca, tascaEnCurs, type ParamsTasca } from "@/lib/diputacions/tasques";

/** GET — tasca en curs i darreres tasques (per a la barra de progrés). */
export async function GET() {
  const perm = await checkPermission("institucions.configuracio", "EDIT");
  if (!perm.ok) return perm.response;
  const [enCurs, recents] = await Promise.all([tascaEnCurs(), prisma.institucionsTasca.findMany({ orderBy: { startedAt: "desc" }, take: 15 })]);
  return NextResponse.json({ enCurs, recents });
}

/**
 * POST — llança una tasca de fons. Body: { tipus, params?: { slugs?, datasets?, maxActes?, refer? } }
 * Tipus: SYNC | SYNC_COMPLET | ALERTES | ANALISI_IA | EMBEDDINGS | REINDEX | TOT
 */
export async function POST(req: NextRequest) {
  const perm = await checkPermission("institucions.configuracio", "EDIT");
  if (!perm.ok) return perm.response;
  const body = await req.json().catch(() => ({}));
  const tipus = (body as { tipus?: unknown }).tipus;
  if (!esTipusTasca(tipus)) return errorResponse("Tipus de tasca desconegut", "VALIDATION_ERROR", 400);
  const params = ((body as { params?: unknown }).params ?? {}) as ParamsTasca;
  try {
    const id = await llancaTasca(tipus, params, perm.session.user.id);
    await audit({
      userId: perm.session.user.id,
      userEmail: perm.session.user.email,
      action: "INSTITUCIONS_TASCA_LLANCADA",
      resource: "InstitucionsTasca",
      resourceId: id,
      details: { tipus, params },
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    return NextResponse.json({ id }, { status: 202 });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : String(err), "CONFLICT", 409);
  }
}
