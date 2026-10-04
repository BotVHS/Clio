import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import {
  carregaTasca,
  columnaInicial,
  creaTascaNumerada,
  filtraMembres,
  ordreFinal,
  registraActivitat,
  tascaDTO,
} from "@/lib/municipi-tauler-db";

/**
 * POST — converteix una subtasca en una targeta pròpia: hereta el títol, la
 * persona assignada, el tipus, la prioritat i el decret de la targeta mare, i va
 * al mateix sprint si encara és obert (si no, al backlog). La subtasca s'elimina.
 * Retorna { tasca, detall } (la nova targeta i el detall actualitzat de la mare).
 */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string; subId: string } }) {
  const perm = await requireMunicipiApi(params.slug, "tauler", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const sub = await prisma.municipiSubtasca.findFirst({
    where: { id: params.subId, tascaId: params.id, tasca: { espaiId } },
    select: {
      id: true, titol: true, feta: true, ordre: true, assignatId: true,
      tasca: { select: { id: true, numero: true, tipus: true, prioritat: true, decretId: true, sprint: { select: { id: true, estat: true } } } },
    },
  });
  if (!sub) return errorResponse("Subtasca no trobada", "NOT_FOUND", 404);

  const mare = sub.tasca;
  const columna = await columnaInicial(espaiId);
  if (!columna) return errorResponse("Columna no trobada", "NOT_FOUND", 404);
  const sprintId = mare.sprint && mare.sprint.estat !== "TANCAT" ? mare.sprint.id : null;
  const assignats = sub.assignatId ? await filtraMembres(espaiId, [sub.assignatId]) : [];

  // Primer es "reclama" la subtasca: si dues persones la converteixen alhora, només una crea la targeta
  const esborrada = await prisma.municipiSubtasca.deleteMany({ where: { id: sub.id } });
  if (esborrada.count === 0) return errorResponse("La subtasca ja no existeix", "CONFLICT", 409);

  const tasca = await creaTascaNumerada(espaiId, {
    titol: sub.titol.slice(0, 200),
    tipus: mare.tipus,
    prioritat: mare.prioritat,
    decretId: mare.decretId,
    columnaId: columna.id,
    sprintId,
    ordre: await ordreFinal({ espaiId, sprintId, columnaId: columna.id }),
    completadaAt: columna.finalitza ? new Date() : null,
    creadorId: perm.session.user.id,
    assignats: { create: assignats.map((userId) => ({ userId })) },
  });
  if (!tasca) {
    // No s'ha pogut crear: es restaura la subtasca
    await prisma.municipiSubtasca.create({
      data: { id: sub.id, tascaId: mare.id, titol: sub.titol, feta: sub.feta, ordre: sub.ordre, assignatId: sub.assignatId },
    });
    return errorResponse("No s'ha pogut crear la targeta, torna-ho a provar", "CONFLICT", 409);
  }
  await registraActivitat(prisma, { espaiId, tascaId: tasca.id, actorId: perm.session.user.id }, [
    { tipus: "DE_SUBTASCA", dades: { numero: mare.numero } },
    ...tasca.assignats.map((a) => ({ tipus: "ASSIGNAT" as const, usuariId: a.user.id, dades: { nom: a.user.name } })),
  ]);
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_SUBTASCA_CONVERTIR", resource: "MunicipiTasca", resourceId: tasca.id,
    details: { subtascaId: sub.id, mareId: mare.id, numero: tasca.numero },
  });

  const detall = await carregaTasca(espaiId, mare.id, canMunicipi(perm.access, "decrets", "VIEW"));
  return NextResponse.json({ tasca: tascaDTO(tasca), detall }, { status: 201 });
}
