import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { analitzaActa } from "@/lib/diputacions/ia-analisi";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;

  const { id } = await params;
  const acta = await prisma.diputacioActa.findUnique({ where: { id } });
  if (!acta) return errorResponse("Acta no trobada", "NOT_FOUND", 404);
  const { embedding: _e, ...resta } = acta;
  const alertes = await prisma.institucioAlerta.findMany({ where: { regla: "ACTA_IA", refs: { array_contains: [{ tipus: "acta", id }] } }, select: { id: true, titol: true, severitat: true, estat: true } });
  return NextResponse.json({ ...resta, alertes });
}

/** POST — analitza (o re-analitza) l'acta amb IA. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const perm = await checkPermission("institucions.diputacions.analisi", "EDIT");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  try {
    const r = await analitzaActa(id);
    if (!r) return errorResponse("No s'ha pogut analitzar (acta sense text o resposta de la IA invàlida)", "UNPROCESSABLE", 422);
    await audit({
      userId: perm.session.user.id, userEmail: perm.session.user.email, action: "DIPUTACIO_ANALISI_GENERATE", resource: "DiputacioActa", resourceId: id,
      details: { alertes: r.alertes.length }, ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return NextResponse.json(r);
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : String(err), "INTERNAL_ERROR", 500);
  }
}
