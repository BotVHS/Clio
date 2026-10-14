/**
 * POST /api/dia-d/eleccions/[id]/actes/[aid]/validar — revisió humana d'una acta (diad.actes EDIT).
 *  - decisio=VALIDA: es valida si no hi ha discrepàncies; si n'hi ha, cal una segona validació
 *    independent (principi dels 4 ulls). En quedar VALIDADA es desa el recompte ACTA_VALIDADA.
 *  - decisio=DISCREPANCIA: es marca la discrepància (motiu obligatori) i s'obre incidència.
 *  - decisio=REBUTJA: acta il·legible o d'una altra mesa (motiu obligatori).
 * N-14: tota correcció de xifres ja validades exigeix motiu i queda auditada (abans/després).
 */
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { validarActaSchema } from "@/lib/diad-schemas";
import { candidaturesDeMesa, carregaEleccio, cosInvalid, desaRecompte, json, llegeixJson, metaReq, noTrobat, resumRecompte } from "@/lib/diad";
import { actaResum, includeActa, validacionsDe } from "@/lib/diad-actes";
import { analitzaActa } from "@/lib/diad-acta-ia";
import { creaIncidencia } from "@/lib/diad-triatge";
import { afegeixValidacio, codiMesa, empremtaValorsActa } from "@/lib/diad-core";
import type { ValidarActaResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string; aid: string } };

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.actes", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const acta = await prisma.diaDActa.findFirst({ where: { id: params.aid, mesa: { eleccioId: e.id } }, include: includeActa });
  if (!acta) return noTrobat("Acta");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = validarActaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const { valors, decisio, motiu } = parsed.data;
  const cands = candidaturesDeMesa(await prisma.diaDCandidatura.findMany({ where: { eleccioId: e.id } }), acta.mesa.municipiIne);
  const idsValids = new Set(cands.map((c) => c.id));
  if (valors.linies.some((l) => !idsValids.has(l.candidaturaId))) return errorResponse("Hi ha candidatures que no corresponen a aquesta mesa", "VALIDATION_ERROR", 400);
  if ((decisio === "REBUTJA" || decisio === "DISCREPANCIA") && !motiu?.trim()) return errorResponse("Cal indicar el motiu", "MOTIU_REQUERIT", 400);
  const validada = await prisma.diaDRecompte.findUnique({ where: { mesaId_font: { mesaId: acta.mesaId, font: "ACTA_VALIDADA" } }, include: { linies: true } });
  const abans = resumRecompte(validada);
  const despres = resumRecompte({ ...valors, linies: valors.linies });
  const corregeixValidada = !!validada && JSON.stringify(abans) !== JSON.stringify(despres);
  if (corregeixValidada && !motiu?.trim()) return errorResponse("Corregir xifres ja validades exigeix indicar el motiu", "MOTIU_REQUERIT", 400);

  const meta = metaReq(req);
  const ara = new Date();
  let validacions = validacionsDe(acta);
  let pendentSegona = false;
  let estatFinal = acta.estat;
  let validacio;
  if (decisio === "REBUTJA") {
    const r = await analitzaActa(acta.id, valors, { rebutjada: true });
    validacio = r.discrepancies.validacio;
    estatFinal = "REBUTJADA";
  } else if (decisio === "DISCREPANCIA") {
    const r = await analitzaActa(acta.id, valors, { noCanviarEstat: true });
    validacio = r.discrepancies.validacio;
    estatFinal = "AMB_DISCREPANCIES";
    await prisma.diaDActa.update({ where: { id: acta.id }, data: { estat: "AMB_DISCREPANCIES" } });
    await creaIncidencia(e, {
      clientId: `revisio-acta-${acta.id}-${ara.getTime()}`,
      codi: "INC-AUTO-01",
      ubicacio: { mesaId: acta.mesaId, colegiId: acta.mesa.colegiId, municipiIne: acta.mesa.municipiIne, comarcaCodi: acta.mesa.comarcaCodi, vegueriaCodi: acta.mesa.vegueriaCodi },
      descripcio: `Discrepància marcada en revisar l'acta de la mesa ${codiMesa(acta.mesa)}: ${motiu}`,
      fase: "ACTES",
      creadaPerUserId: user.id,
      prioritaria: acta.mesa.prioritaria,
    });
  } else {
    // La doble validació ha de ser de les mateixes xifres: si el segon revisor les canvia, la
    // primera validació (d'unes altres xifres) ja no compta
    const nova = afegeixValidacio(validacions, { perUserId: user.id, at: ara.toISOString(), empremta: empremtaValorsActa(valors) });
    // Si qui valida ja ho havia fet i cal una segona persona, no compta dues vegades
    validacions = nova.validacions;
    const r = await analitzaActa(acta.id, valors, { validacionsHumanes: validacions.length });
    validacio = r.discrepancies.validacio;
    estatFinal = r.estat;
    pendentSegona = r.estat !== "VALIDADA";
    if (nova.repetida && pendentSegona) {
      return errorResponse("Aquesta acta té discrepàncies: cal que la validi una segona persona diferent", "SEGONA_VALIDACIO", 409);
    }
    await prisma.diaDActa.update({
      where: { id: acta.id },
      data: {
        validacions: validacions as unknown as Prisma.InputJsonValue,
        ...(r.estat === "VALIDADA" ? { validadaAt: ara, validadaPerUserId: user.id } : {}),
      },
    });
    if (r.estat === "VALIDADA") {
      await desaRecompte(acta.mesaId, "ACTA_VALIDADA", valors, { userId: user.id }, acta.id);
    }
  }
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DIAD_ACTA_VALIDADA",
    resource: "DiaDActa",
    resourceId: acta.id,
    details: { eleccioId: e.id, mesaId: acta.mesaId, decisio, estat: estatFinal, validacions: validacions.length, corregeixValidada, motiu: motiu ?? null, abans, despres },
    severity: corregeixValidada || decisio !== "VALIDA" ? "WARN" : "INFO",
    ...meta,
  });
  const final = await prisma.diaDActa.findUniqueOrThrow({ where: { id: acta.id }, include: includeActa });
  return json<ValidarActaResposta>({ acta: actaResum(final), validacio, pendentSegonaValidacio: pendentSegona });
}
