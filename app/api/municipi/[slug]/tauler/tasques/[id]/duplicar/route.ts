import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { titolCopia } from "@/lib/municipi-activitat";
import { columnaInicial, creaTascaNumerada, ordreFinal, registraActivitat, tascaDTO } from "@/lib/municipi-tauler-db";

/**
 * POST — duplica una targeta: mateixos camps, persones, decret i subtasques
 * (totes pendents). La còpia comença a la primera columna, al mateix sprint si
 * encara és obert (si no, al backlog), i sense comentaris ni historial.
 */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "tauler", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const orig = await prisma.municipiTasca.findFirst({
    where: { id: params.id, espaiId },
    select: {
      id: true, numero: true, titol: true, descripcio: true, tipus: true, prioritat: true, punts: true,
      etiquetes: true, dataLimit: true, decretId: true,
      sprint: { select: { id: true, estat: true } },
      assignats: { select: { userId: true } },
      subtasques: { select: { titol: true, ordre: true, assignatId: true }, orderBy: { ordre: "asc" } },
    },
  });
  if (!orig) return errorResponse("Targeta no trobada", "NOT_FOUND", 404);

  const columna = await columnaInicial(espaiId);
  if (!columna) return errorResponse("Columna no trobada", "NOT_FOUND", 404);
  const sprintId = orig.sprint && orig.sprint.estat !== "TANCAT" ? orig.sprint.id : null;
  // Només persones que encara són membres de l'espai
  const membres = new Set(
    (await prisma.municipiMembre.findMany({ where: { espaiId }, select: { userId: true } })).map((m) => m.userId)
  );

  const tasca = await creaTascaNumerada(espaiId, {
    titol: titolCopia(orig.titol),
    descripcio: orig.descripcio,
    tipus: orig.tipus,
    prioritat: orig.prioritat,
    punts: orig.punts,
    etiquetes: orig.etiquetes,
    dataLimit: orig.dataLimit,
    decretId: orig.decretId,
    columnaId: columna.id,
    sprintId,
    ordre: await ordreFinal({ espaiId, sprintId, columnaId: columna.id }),
    completadaAt: columna.finalitza ? new Date() : null,
    creadorId: perm.session.user.id,
    assignats: { create: orig.assignats.filter((a) => membres.has(a.userId)).map((a) => ({ userId: a.userId })) },
    subtasques: {
      create: orig.subtasques.map((s) => ({
        titol: s.titol,
        ordre: s.ordre,
        assignatId: s.assignatId && membres.has(s.assignatId) ? s.assignatId : null,
      })),
    },
  });
  if (!tasca) return errorResponse("No s'ha pogut duplicar la targeta, torna-ho a provar", "CONFLICT", 409);

  await registraActivitat(prisma, { espaiId, tascaId: tasca.id, actorId: perm.session.user.id }, [
    { tipus: "DUPLICADA", dades: { numero: orig.numero } },
    ...tasca.assignats.map((a) => ({ tipus: "ASSIGNAT" as const, usuariId: a.user.id, dades: { nom: a.user.name } })),
  ]);
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_TASCA_DUPLICATE", resource: "MunicipiTasca", resourceId: tasca.id,
    details: { origenId: orig.id, origenNumero: orig.numero, numero: tasca.numero, subtasques: orig.subtasques.length },
  });
  return NextResponse.json(tascaDTO(tasca), { status: 201 });
}
