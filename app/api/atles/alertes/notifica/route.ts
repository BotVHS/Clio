import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { auditAtles, calcul, guarda } from "@/lib/atles-api";
import { notificaAlertes } from "@/lib/atles-integracions";
import type { AtlesNotificacioResultat } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * POST /api/atles/alertes/notifica — envia ara les notificacions de les alertes de regles
 * amb `notificar` que encara no s'havien notificat (el cron ho fa cada dia a les 06:40).
 */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles.configuracio", "EDIT");
  if (!g.ok) return g.response;
  const { ctx, alertes } = await calcul();
  const regles = new Set((await prisma.atlesReglaAlerta.findMany({ where: { activa: true, notificar: true }, select: { clau: true } })).map((r) => r.clau));
  const r = await notificaAlertes(alertes, { ancestres: (id) => ctx.arbre.ancestres(id), reglesNotificables: regles, actorId: g.ctx.userId });
  await auditAtles(g.ctx, "ATLES_ALERTES_NOTIFICA", "AtlesAlertaEstat", null, r);
  return NextResponse.json(r satisfies AtlesNotificacioResultat);
}
