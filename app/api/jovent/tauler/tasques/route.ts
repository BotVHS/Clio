import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditJovent, requireJoventTaulerApi } from "@/lib/jovent-tauler-access";
import { PRIORITATS, TIPUS, isDataLimitValida, normalitzaEtiquetes } from "@/lib/parlament-espai-tauler";
import {
  creaTascaNumerada,
  ensureColumnes,
  filtraMembres,
  ordreFinal,
  registraActivitat,
  tascaDTO,
} from "@/lib/jovent-tauler-db";

const createSchema = z.object({
  titol: z.string().trim().min(1).max(200),
  descripcio: z.string().max(20000).optional().nullable(),
  columnaId: z.string().max(64).optional().nullable(),
  sprintId: z.string().max(64).optional().nullable(),
  tipus: z.enum(TIPUS as [string, ...string[]]).optional(),
  prioritat: z.enum(PRIORITATS as [string, ...string[]]).optional(),
  punts: z.number().int().min(0).max(100).optional().nullable(),
  etiquetes: z.array(z.string()).optional(),
  dataLimit: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).refine(isDataLimitValida).optional().nullable(),
  assignats: z.array(z.string().max(64)).max(20).optional(),
});

/** POST /api/jovent/tauler/tasques — nova targeta (al backlog si no s'indica sprint). */
export async function POST(req: NextRequest) {
  const perm = await requireJoventTaulerApi("crear");
  if (!perm.ok) return perm.response;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const b = parsed.data;

  await ensureColumnes();
  const columna = b.columnaId
    ? await prisma.joventColumna.findFirst({ where: { id: b.columnaId } })
    : await prisma.joventColumna.findFirst({ orderBy: { ordre: "asc" } });
  if (!columna) return errorResponse("Columna no trobada", "NOT_FOUND", 404);

  let sprintId: string | null = null;
  if (b.sprintId) {
    const sprint = await prisma.joventSprint.findFirst({ where: { id: b.sprintId }, select: { id: true, estat: true } });
    if (!sprint) return errorResponse("Sprint no trobat", "NOT_FOUND", 404);
    if (sprint.estat === "TANCAT") return errorResponse("El sprint ja està tancat", "VALIDATION_ERROR", 400);
    sprintId = sprint.id;
  }

  const assignats = await filtraMembres(b.assignats ?? []);
  const ordre = await ordreFinal({ sprintId, columnaId: columna.id });

  const tasca = await creaTascaNumerada({
    titol: b.titol,
    descripcio: b.descripcio?.trim() || null,
    tipus: (b.tipus as "TASCA") ?? "TASCA",
    prioritat: (b.prioritat as "MITJANA") ?? "MITJANA",
    punts: b.punts ?? null,
    etiquetes: normalitzaEtiquetes(b.etiquetes),
    dataLimit: b.dataLimit ? new Date(b.dataLimit) : null,
    columnaId: columna.id,
    sprintId,
    ordre,
    completadaAt: columna.finalitza ? new Date() : null,
    creadorId: perm.session.user.id,
    assignats: { create: assignats.map((userId) => ({ userId })) },
  });
  if (!tasca) return errorResponse("No s'ha pogut crear la targeta, torna-ho a provar", "CONFLICT", 409);

  await registraActivitat(prisma, { tascaId: tasca.id, actorId: perm.session.user.id }, [
    { tipus: "CREADA" },
    ...tasca.assignats.map((a) => ({ tipus: "ASSIGNAT" as const, usuariId: a.user.id, dades: { nom: a.user.name } })),
  ]);
  await auditJovent(perm, req, {
    action: "JOVENT_TASCA_CREATE", resource: "JoventTasca", resourceId: tasca.id,
    details: { numero: tasca.numero, sprintId, assignats: tasca.assignats.length },
  });
  return NextResponse.json(tascaDTO(tasca), { status: 201 });
}
