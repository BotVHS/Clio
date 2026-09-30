import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { PRIORITATS, TIPUS, normalitzaEtiquetes } from "@/lib/municipi-tauler";
import { TASCA_SELECT, carregaTasca, filtraMembres, tascaDTO } from "@/lib/municipi-tauler-db";

type Params = { params: { slug: string; id: string } };

/** GET — detall complet (descripció, subtasques, comentaris). */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "tauler", "VIEW");
  if (!perm.ok) return perm.response;
  const tasca = await carregaTasca(perm.access.espai.id, params.id);
  if (!tasca) return errorResponse("Targeta no trobada", "NOT_FOUND", 404);
  return NextResponse.json(tasca);
}

const patchSchema = z.object({
  titol: z.string().trim().min(1).max(200).optional(),
  descripcio: z.string().max(20000).optional().nullable(),
  tipus: z.enum(TIPUS as [string, ...string[]]).optional(),
  prioritat: z.enum(PRIORITATS as [string, ...string[]]).optional(),
  punts: z.number().int().min(0).max(100).optional().nullable(),
  etiquetes: z.array(z.string()).optional(),
  dataLimit: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional().nullable(),
  assignats: z.array(z.string().max(64)).max(20).optional(),
  // Moviment: columna (estat), sprint (null = backlog) i posició
  columnaId: z.string().max(64).optional(),
  sprintId: z.string().max(64).optional().nullable(),
  ordre: z.number().finite().optional(),
});

/** PATCH — edita camps i/o mou la targeta (columna, sprint, ordre). */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "tauler", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const b = parsed.data;

  const actual = await prisma.municipiTasca.findFirst({
    where: { id: params.id, espaiId },
    select: { id: true, columnaId: true, completadaAt: true, columna: { select: { finalitza: true } } },
  });
  if (!actual) return errorResponse("Targeta no trobada", "NOT_FOUND", 404);

  const data: Record<string, unknown> = {};
  if (b.titol !== undefined) data.titol = b.titol;
  if (b.descripcio !== undefined) data.descripcio = b.descripcio?.trim() || null;
  if (b.tipus !== undefined) data.tipus = b.tipus;
  if (b.prioritat !== undefined) data.prioritat = b.prioritat;
  if (b.punts !== undefined) data.punts = b.punts;
  if (b.etiquetes !== undefined) data.etiquetes = normalitzaEtiquetes(b.etiquetes);
  if (b.dataLimit !== undefined) data.dataLimit = b.dataLimit ? new Date(b.dataLimit) : null;
  if (b.ordre !== undefined) data.ordre = b.ordre;

  if (b.columnaId !== undefined && b.columnaId !== actual.columnaId) {
    const columna = await prisma.municipiColumna.findFirst({ where: { id: b.columnaId, espaiId }, select: { id: true, finalitza: true } });
    if (!columna) return errorResponse("Columna no trobada", "NOT_FOUND", 404);
    data.columnaId = columna.id;
    // Entrar a una columna final la completa; sortir-ne la reobre
    if (columna.finalitza && !actual.columna.finalitza) data.completadaAt = new Date();
    if (!columna.finalitza) data.completadaAt = null;
  }

  if (b.sprintId !== undefined) {
    if (b.sprintId === null) {
      data.sprintId = null;
    } else {
      const sprint = await prisma.municipiSprint.findFirst({ where: { id: b.sprintId, espaiId }, select: { id: true, estat: true } });
      if (!sprint) return errorResponse("Sprint no trobat", "NOT_FOUND", 404);
      if (sprint.estat === "TANCAT") return errorResponse("El sprint ja està tancat", "VALIDATION_ERROR", 400);
      data.sprintId = sprint.id;
    }
  }

  const tasca = await prisma.$transaction(async (tx) => {
    if (b.assignats !== undefined) {
      const ids = await filtraMembres(espaiId, b.assignats);
      await tx.municipiTascaAssignat.deleteMany({ where: { tascaId: actual.id } });
      if (ids.length) await tx.municipiTascaAssignat.createMany({ data: ids.map((userId) => ({ tascaId: actual.id, userId })) });
    }
    return tx.municipiTasca.update({ where: { id: actual.id }, data, select: TASCA_SELECT });
  });

  return NextResponse.json(tascaDTO(tasca));
}

/** DELETE — elimina la targeta amb les seves subtasques i comentaris. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "tauler", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const tasca = await prisma.municipiTasca.findFirst({ where: { id: params.id, espaiId }, select: { id: true, numero: true, titol: true } });
  if (!tasca) return errorResponse("Targeta no trobada", "NOT_FOUND", 404);

  await prisma.municipiTasca.delete({ where: { id: tasca.id } });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_TASCA_DELETE", resource: "MunicipiTasca", resourceId: tasca.id,
    details: { espaiId, numero: tasca.numero, titol: tasca.titol },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
