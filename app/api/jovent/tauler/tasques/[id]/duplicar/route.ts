import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditJovent, requireJoventTaulerApi } from "@/lib/jovent-tauler-access";
import { titolCopia } from "@/lib/parlament-espai-activitat";
import { columnaInicial, creaTascaNumerada, filtraMembres, ordreFinal, registraActivitat, tascaDTO } from "@/lib/jovent-tauler-db";

/**
 * POST — duplica una targeta: mateixos camps, persones i subtasques
 * (totes pendents). La còpia comença a la primera columna, al mateix sprint si
 * encara és obert (si no, al backlog), i sense comentaris ni historial.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await requireJoventTaulerApi("crear");
  if (!perm.ok) return perm.response;

  const orig = await prisma.joventTasca.findFirst({
    where: { id: params.id },
    select: {
      id: true, numero: true, titol: true, descripcio: true, tipus: true, prioritat: true, punts: true,
      etiquetes: true, dataLimit: true,
      sprint: { select: { id: true, estat: true } },
      assignats: { select: { userId: true } },
      subtasques: { select: { titol: true, ordre: true, assignatId: true }, orderBy: { ordre: "asc" } },
    },
  });
  if (!orig) return errorResponse("Targeta no trobada", "NOT_FOUND", 404);

  const columna = await columnaInicial();
  if (!columna) return errorResponse("Columna no trobada", "NOT_FOUND", 404);
  const sprintId = orig.sprint && orig.sprint.estat !== "TANCAT" ? orig.sprint.id : null;
  // Només persones que encara són membres del tauler
  const membres = new Set(
    await filtraMembres([...orig.assignats.map((a) => a.userId), ...orig.subtasques.flatMap((s) => (s.assignatId ? [s.assignatId] : []))])
  );

  const tasca = await creaTascaNumerada({
    titol: titolCopia(orig.titol),
    descripcio: orig.descripcio,
    tipus: orig.tipus,
    prioritat: orig.prioritat,
    punts: orig.punts,
    etiquetes: orig.etiquetes,
    dataLimit: orig.dataLimit,
    columnaId: columna.id,
    sprintId,
    ordre: await ordreFinal({ sprintId, columnaId: columna.id }),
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

  await registraActivitat(prisma, { tascaId: tasca.id, actorId: perm.session.user.id }, [
    { tipus: "DUPLICADA", dades: { numero: orig.numero } },
    ...tasca.assignats.map((a) => ({ tipus: "ASSIGNAT" as const, usuariId: a.user.id, dades: { nom: a.user.name } })),
  ]);
  await auditJovent(perm, req, {
    action: "JOVENT_TASCA_DUPLICATE", resource: "JoventTasca", resourceId: tasca.id,
    details: { origenId: orig.id, origenNumero: orig.numero, numero: tasca.numero, subtasques: orig.subtasques.length },
  });
  return NextResponse.json(tascaDTO(tasca), { status: 201 });
}
