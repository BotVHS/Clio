import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { potParlament, requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament, campsCanviats } from "@/lib/parlament-espai-audit";
import type { Prisma } from "@prisma/client";
import { PRIORITATS, TIPUS, isDataLimitValida, normalitzaEtiquetes, type TascaPrioritat, type TascaTipus } from "@/lib/parlament-espai-tauler";
import { diffActivitat } from "@/lib/parlament-espai-activitat";
import { TASCA_SELECT, carregaTasca, filtraMembres, registraActivitat, snapshotTasca, tascaDTO } from "@/lib/parlament-espai-tauler-db";

type Params = { params: { slug: string; id: string } };

/** GET — detall complet (descripció, subtasques, comentaris). */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "tauler.veure");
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
  dataLimit: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).refine(isDataLimitValida).optional().nullable(),
  assignats: z.array(z.string().max(64)).max(20).optional(),
  // Moviment: columna (estat), sprint (null = backlog) i posició
  columnaId: z.string().max(64).optional(),
  sprintId: z.string().max(64).optional().nullable(),
  ordre: z.number().finite().optional(),
});

/** PATCH — edita camps i/o mou la targeta (columna, sprint, ordre). Deixa rastre a l'historial. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  // Accions necessàries segons els camps: editar, assignar i/o moure
  const camps = parsed.success ? parsed.data : {};
  const cal: string[] = [];
  if (["titol", "descripcio", "tipus", "prioritat", "punts", "etiquetes", "dataLimit"].some((k) => (camps as Record<string, unknown>)[k] !== undefined)) cal.push("tauler.editar");
  if ((camps as Record<string, unknown>).assignats !== undefined) cal.push("tauler.assignar");
  if (["columnaId", "sprintId", "ordre"].some((k) => (camps as Record<string, unknown>)[k] !== undefined)) cal.push("tauler.moure");
  const perm = await requireParlamentApi(params.slug, cal[0] ?? "tauler.editar");
  if (!perm.ok) return perm.response;
  if (!cal.every((a) => potParlament(perm.access, a))) return errorResponse("No tens permís per fer aquest canvi a la targeta", "FORBIDDEN", 403);
  const espaiId = perm.access.espai.id;

  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const b = parsed.data;

  const actual = await prisma.parlamentTasca.findFirst({
    where: { id: params.id, espaiId },
    select: {
      id: true, columnaId: true, sprintId: true, completadaAt: true, arxivadaAt: true,
      columna: { select: { finalitza: true } },
      sprint: { select: { estat: true } },
    },
  });
  if (!actual) return errorResponse("Targeta no trobada", "NOT_FOUND", 404);

  // Una targeta d'un sprint tancat forma part de l'històric (velocitat, informes):
  // no se'n pot canviar l'estat ni el sprint
  const movent = (b.columnaId !== undefined && b.columnaId !== actual.columnaId) || (b.sprintId !== undefined && b.sprintId !== actual.sprintId);
  if (movent && actual.sprint?.estat === "TANCAT") {
    return errorResponse("La targeta és d'un sprint tancat: no se'n pot canviar l'estat ni el sprint", "VALIDATION_ERROR", 400);
  }
  if (movent && actual.arxivadaAt) {
    return errorResponse("La targeta està arxivada: recupera-la abans de moure-la", "VALIDATION_ERROR", 400);
  }

  const data: Prisma.ParlamentTascaUncheckedUpdateInput = {};
  if (b.titol !== undefined) data.titol = b.titol;
  if (b.descripcio !== undefined) data.descripcio = b.descripcio?.trim() || null;
  if (b.tipus !== undefined) data.tipus = b.tipus as TascaTipus;
  if (b.prioritat !== undefined) data.prioritat = b.prioritat as TascaPrioritat;
  if (b.punts !== undefined) data.punts = b.punts;
  if (b.etiquetes !== undefined) data.etiquetes = normalitzaEtiquetes(b.etiquetes);
  if (b.dataLimit !== undefined) data.dataLimit = b.dataLimit ? new Date(b.dataLimit) : null;
  if (b.ordre !== undefined) data.ordre = b.ordre;

  if (b.columnaId !== undefined && b.columnaId !== actual.columnaId) {
    const columna = await prisma.parlamentColumna.findFirst({ where: { id: b.columnaId, espaiId }, select: { id: true, finalitza: true } });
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
      const sprint = await prisma.parlamentSprint.findFirst({ where: { id: b.sprintId, espaiId }, select: { id: true, estat: true } });
      if (!sprint) return errorResponse("Sprint no trobat", "NOT_FOUND", 404);
      if (sprint.estat === "TANCAT") return errorResponse("El sprint ja està tancat", "VALIDATION_ERROR", 400);
      data.sprintId = sprint.id;
    }
  }

  const assignats = b.assignats !== undefined ? await filtraMembres(espaiId, b.assignats) : undefined;
  const tasca = await prisma.$transaction(async (tx) => {
    const abans = await snapshotTasca(tx, espaiId, actual.id);
    if (assignats !== undefined) {
      await tx.parlamentTascaAssignat.deleteMany({ where: { tascaId: actual.id } });
      if (assignats.length) await tx.parlamentTascaAssignat.createMany({ data: assignats.map((userId) => ({ tascaId: actual.id, userId })) });
    }
    const updated = await tx.parlamentTasca.update({ where: { id: actual.id }, data, select: TASCA_SELECT });
    const despres = await snapshotTasca(tx, espaiId, actual.id);
    if (abans && despres) {
      await registraActivitat(tx, { espaiId, tascaId: actual.id, actorId: perm.session.user.id }, diffActivitat(abans, despres));
    }
    return updated;
  });

  await auditParlament(perm, req, {
    action: "PARLAMENT_TASCA_UPDATE", resource: "ParlamentTasca", resourceId: actual.id,
    details: { camps: campsCanviats(b), ...(assignats !== undefined && { assignats: assignats.length }) },
  });
  return NextResponse.json(tascaDTO(tasca));
}

/** DELETE — elimina la targeta amb les seves subtasques i comentaris. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "tauler.esborrar");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const tasca = await prisma.parlamentTasca.findFirst({ where: { id: params.id, espaiId }, select: { id: true, numero: true, titol: true } });
  if (!tasca) return errorResponse("Targeta no trobada", "NOT_FOUND", 404);

  await prisma.parlamentTasca.delete({ where: { id: tasca.id } });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "PARLAMENT_TASCA_DELETE", resource: "ParlamentTasca", resourceId: tasca.id,
    details: { espaiId, numero: tasca.numero, titol: tasca.titol },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
