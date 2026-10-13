/**
 * PUT /api/public/dia-d/recompte — recompte paral·lel de l'interventor (botonera de
 * l'escrutini). Substitueix el recompte INTERVENTOR de la mesa (l'auditoria en conserva el
 * valor anterior), retorna la validació aritmètica i recalcula la comparació amb l'acta.
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { recompteSchema } from "@/lib/diad-schemas";
import { candidaturesDeMesa, cosInvalid, desaRecompte, json, llegeixJson, metaReq, recompteDTO, resumRecompte } from "@/lib/diad";
import { autorAudit, mesaDeActor, requireActorDiaD } from "@/lib/diad-acces";
import { validaAritmetica } from "@/lib/diad-core";
import { analitzaActa } from "@/lib/diad-acta-ia";
import { logger } from "@/lib/logger";
import type { RecompteResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = recompteSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const mesa = await mesaDeActor(a, d.mesaId);
  if (!mesa) return errorResponse("No tens accés a aquesta mesa", "FORBIDDEN", 403);
  const cands = candidaturesDeMesa(await prisma.diaDCandidatura.findMany({ where: { eleccioId: a.eleccioId } }), mesa.municipiIne);
  if (d.linies.some((l) => !cands.some((c) => c.id === l.candidaturaId))) return errorResponse("Hi ha candidatures que no corresponen a la mesa", "VALIDATION_ERROR", 400);
  const { recompte, anterior } = await desaRecompte(mesa.id, "INTERVENTOR", d, { personaId: a.personaId, userId: a.personaId ? null : a.userId });
  const validacio = validaAritmetica({ ...d, linies: d.linies }, { tipus: a.eleccio.tipus, candidatures: cands, electorsOficial: mesa.electors });
  // Torna a comparar la darrera acta llegida (no validada) amb el nou recompte paral·lel
  const acta = await prisma.diaDActa.findFirst({ where: { mesaId: mesa.id, estat: { in: ["PENDENT_REVISIO", "AMB_DISCREPANCIES"] } }, orderBy: { createdAt: "desc" } });
  if (acta) {
    const ia = await prisma.diaDRecompte.findUnique({ where: { mesaId_font: { mesaId: mesa.id, font: "ACTA_IA" } }, include: { linies: true } });
    if (ia) await analitzaActa(acta.id, { electors: ia.electors, certificacions: ia.certificacions, votants: ia.votants, nuls: ia.nuls, blanc: ia.blanc, valids: ia.valids, linies: ia.linies }).catch((err) => logger.warn({ err: String(err) }, "[diad] Error recalculant l'acta"));
  }
  await audit({
    ...autorAudit(a),
    action: "DIAD_RECOMPTE_UPDATE",
    resource: "DiaDMesa",
    resourceId: mesa.id,
    details: { eleccioId: a.eleccioId, personaId: a.personaId, parcial: !!d.parcial, abans: resumRecompte(anterior), despres: resumRecompte(d), errors: validacio.errors.length },
    ...metaReq(req),
  });
  return json<RecompteResposta>({ recompte: recompteDTO(recompte), validacio });
}
