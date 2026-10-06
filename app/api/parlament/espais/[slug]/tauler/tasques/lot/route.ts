import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { PRIORITATS, type TascaPrioritat } from "@/lib/parlament-espai-tauler";
import type { ActivitatNova } from "@/lib/parlament-espai-activitat";
import { filtraMembres, ordreFinal } from "@/lib/parlament-espai-tauler-db";

const schema = z.discriminatedUnion("accio", [
  z.object({ accio: z.literal("sprint"), ids: z.array(z.string().max(64)).min(1).max(200), sprintId: z.string().max(64).nullable() }),
  z.object({ accio: z.literal("estat"), ids: z.array(z.string().max(64)).min(1).max(200), columnaId: z.string().max(64) }),
  z.object({ accio: z.literal("assignar"), ids: z.array(z.string().max(64)).min(1).max(200), userId: z.string().max(64) }),
  z.object({ accio: z.literal("prioritat"), ids: z.array(z.string().max(64)).min(1).max(200), prioritat: z.enum(PRIORITATS as [string, ...string[]]) }),
  z.object({ accio: z.literal("arxivar"), ids: z.array(z.string().max(64)).min(1).max(200) }),
  z.object({ accio: z.literal("desarxivar"), ids: z.array(z.string().max(64)).min(1).max(200) }),
  z.object({ accio: z.literal("eliminar"), ids: z.array(z.string().max(64)).min(1).max(200) }),
]);

/**
 * POST /api/parlament/espais/[slug]/tauler/tasques/lot — acció sobre diverses targetes
 * alhora (selecció múltiple del backlog i "arxivar les fetes"). Els ids que no
 * són de l'espai s'ignoren; les targetes de sprints tancats no es mouen ni
 * s'arxiven (formen part de l'històric). Retorna quantes n'ha canviat.
 */
export async function POST(req: NextRequest, { params }: { params: { slug: string } }) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  const accio = parsed.success ? parsed.data.accio : null;
  const perm = await requireParlamentApi(
    params.slug,
    accio === "sprint" || accio === "estat" ? "tauler.moure" : accio === "assignar" ? "tauler.assignar" : accio === "eliminar" ? "tauler.esborrar" : "tauler.editar"
  );
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const actorId = perm.session.user.id;

  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const b = parsed.data;

  const tasques = await prisma.parlamentTasca.findMany({
    where: { id: { in: Array.from(new Set(b.ids)) }, espaiId },
    select: {
      id: true, numero: true, titol: true, columnaId: true, prioritat: true, arxivadaAt: true, ordre: true,
      columna: { select: { nom: true, finalitza: true } },
      sprint: { select: { id: true, nom: true, estat: true } },
      assignats: { select: { userId: true } },
    },
    orderBy: { ordre: "asc" },
  });
  if (!tasques.length) return errorResponse("Cap targeta trobada", "NOT_FOUND", 404);

  // Les targetes de sprints tancats són història: només es poden eliminar
  const vives = b.accio === "eliminar" ? tasques : tasques.filter((t) => t.sprint?.estat !== "TANCAT");
  const ops: Prisma.PrismaPromise<unknown>[] = [];
  const activitat: Prisma.ParlamentTascaActivitatCreateManyInput[] = [];
  const ara = new Date();
  const registra = (tascaId: string, a: ActivitatNova) =>
    activitat.push({
      espaiId, tascaId, actorId, tipus: a.tipus, usuariId: a.usuariId ?? null,
      dades: (a.dades ?? undefined) as Prisma.InputJsonValue | undefined,
    });

  switch (b.accio) {
    case "sprint": {
      let desti: { id: string; nom: string } | null = null;
      if (b.sprintId) {
        const s = await prisma.parlamentSprint.findFirst({ where: { id: b.sprintId, espaiId }, select: { id: true, nom: true, estat: true } });
        if (!s) return errorResponse("Sprint no trobat", "NOT_FOUND", 404);
        if (s.estat === "TANCAT") return errorResponse("El sprint ja està tancat", "VALIDATION_ERROR", 400);
        desti = { id: s.id, nom: s.nom };
      }
      let ordre = await ordreFinal({ espaiId, sprintId: desti?.id ?? null });
      for (const t of vives) {
        if (t.arxivadaAt || (t.sprint?.id ?? null) === (desti?.id ?? null)) continue;
        ordre += 1000;
        ops.push(prisma.parlamentTasca.update({ where: { id: t.id }, data: { sprintId: desti?.id ?? null, ordre } }));
        registra(t.id, { tipus: "SPRINT", dades: { de: t.sprint?.nom ?? null, a: desti?.nom ?? null } });
      }
      break;
    }
    case "estat": {
      const col = await prisma.parlamentColumna.findFirst({ where: { id: b.columnaId, espaiId }, select: { id: true, nom: true, finalitza: true } });
      if (!col) return errorResponse("Columna no trobada", "NOT_FOUND", 404);
      for (const t of vives) {
        if (t.arxivadaAt || t.columnaId === col.id) continue;
        const completadaAt = col.finalitza ? (t.columna.finalitza ? undefined : ara) : null;
        ops.push(prisma.parlamentTasca.update({ where: { id: t.id }, data: { columnaId: col.id, ...(completadaAt !== undefined && { completadaAt }) } }));
        registra(t.id, { tipus: "ESTAT", dades: { de: t.columna.nom, a: col.nom } });
      }
      break;
    }
    case "assignar": {
      const [userId] = await filtraMembres(espaiId, [b.userId]);
      if (!userId) return errorResponse("La persona no és membre de l'espai", "VALIDATION_ERROR", 400);
      const u = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
      const noves = vives.filter((t) => !t.arxivadaAt && !t.assignats.some((a) => a.userId === userId) && t.assignats.length < 20);
      if (noves.length) ops.push(prisma.parlamentTascaAssignat.createMany({ data: noves.map((t) => ({ tascaId: t.id, userId })), skipDuplicates: true }));
      for (const t of noves) registra(t.id, { tipus: "ASSIGNAT", usuariId: userId, dades: { nom: u?.name ?? "" } });
      break;
    }
    case "prioritat": {
      for (const t of vives) {
        if (t.arxivadaAt || t.prioritat === b.prioritat) continue;
        ops.push(prisma.parlamentTasca.update({ where: { id: t.id }, data: { prioritat: b.prioritat as TascaPrioritat } }));
        registra(t.id, { tipus: "PRIORITAT", dades: { de: t.prioritat, a: b.prioritat } });
      }
      break;
    }
    case "arxivar": {
      // Arxivar una targeta d'un sprint obert la treu del sprint (torna al backlog, arxivada)
      for (const t of vives) {
        if (t.arxivadaAt) continue;
        ops.push(prisma.parlamentTasca.update({ where: { id: t.id }, data: { arxivadaAt: ara, sprintId: null } }));
        if (t.sprint) registra(t.id, { tipus: "SPRINT", dades: { de: t.sprint.nom, a: null } });
        registra(t.id, { tipus: "ARXIVADA" });
      }
      break;
    }
    case "desarxivar": {
      let ordre = await ordreFinal({ espaiId, sprintId: null, arxivadaAt: null });
      for (const t of vives) {
        if (!t.arxivadaAt) continue;
        ordre += 1000;
        ops.push(prisma.parlamentTasca.update({ where: { id: t.id }, data: { arxivadaAt: null, ordre } }));
        registra(t.id, { tipus: "DESARXIVADA" });
      }
      break;
    }
    case "eliminar": {
      ops.push(prisma.parlamentTasca.deleteMany({ where: { id: { in: vives.map((t) => t.id) }, espaiId } }));
      break;
    }
  }

  const afectades = b.accio === "eliminar" ? vives.length : activitat.length ? new Set(activitat.map((a) => a.tascaId)).size : 0;
  if (ops.length) {
    await prisma.$transaction([
      ...ops,
      ...(activitat.length ? [prisma.parlamentTascaActivitat.createMany({ data: activitat })] : []),
    ]);
  }

  if (b.accio === "eliminar" || b.accio === "arxivar" || b.accio === "desarxivar") {
    await audit({
      userId: actorId, userEmail: perm.session.user.email,
      action: "PARLAMENT_TASCA_LOT", resource: "ParlamentTasca",
      details: { espaiId, accio: b.accio, afectades, numeros: vives.map((t) => t.numero).slice(0, 200) },
      outcome: "SUCCESS", severity: b.accio === "eliminar" ? "WARN" : "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
  }

  return NextResponse.json({ ok: true, afectades, ignorades: b.ids.length - afectades });
}
