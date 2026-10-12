import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditJovent, requireJoventTaulerApi } from "@/lib/jovent-tauler-access";
import { isDiaValid } from "@/lib/parlament-espai-tauler";
import { ordreFinal } from "@/lib/jovent-tauler-db";

type Params = { params: { id: string } };

const dia = z.string().refine(isDiaValid);

const schema = z.object({
  nom: z.string().trim().min(1).max(120).optional(),
  objectiu: z.string().trim().max(1000).optional().nullable(),
  dataInici: dia.optional().nullable(),
  dataFi: dia.optional().nullable(),
  /**
   * iniciar: passa a ACTIU (només n'hi pot haver un).
   * tancar: passa a TANCAT; les targetes no fetes van a `destinacio`
   * ("backlog" o l'id d'un sprint planificat).
   */
  accio: z.enum(["iniciar", "tancar"]).optional(),
  destinacio: z.string().max(64).optional(),
});

const DIES_SPRINT = 14;

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireJoventTaulerApi("gestionar_sprints");
  if (!perm.ok) return perm.response;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const b = parsed.data;

  const sprint = await prisma.joventSprint.findFirst({ where: { id: params.id } });
  if (!sprint) return errorResponse("Sprint no trobat", "NOT_FOUND", 404);

  if (b.accio === "iniciar") {
    if (sprint.estat !== "PLANIFICAT") return errorResponse("Només es pot iniciar un sprint planificat", "VALIDATION_ERROR", 400);
    const actiu = await prisma.joventSprint.findFirst({ where: { estat: "ACTIU" }, select: { nom: true } });
    if (actiu) return errorResponse(`Ja hi ha un sprint actiu (${actiu.nom}): tanca'l primer`, "CONFLICT", 409);

    const inici = b.dataInici ? new Date(b.dataInici) : sprint.dataInici ?? new Date(new Date().toISOString().slice(0, 10));
    const fi = b.dataFi ? new Date(b.dataFi) : sprint.dataFi ?? new Date(inici.getTime() + DIES_SPRINT * 86_400_000);
    if (fi < inici) return errorResponse("La data de fi ha de ser posterior a la d'inici", "VALIDATION_ERROR", 400);

    // Transacció serialitzable: dues persones iniciant sprints alhora no poden
    // deixar-ne dos d'actius (una de les dues rep el conflicte)
    const updated = await prisma
      .$transaction(
        async (tx) => {
          const altre = await tx.joventSprint.findFirst({ where: { estat: "ACTIU" }, select: { nom: true } });
          if (altre) return { conflicte: altre.nom } as const;
          const n = await tx.joventSprint.updateMany({
            where: { id: sprint.id, estat: "PLANIFICAT" },
            data: {
              estat: "ACTIU", iniciatAt: new Date(), dataInici: inici, dataFi: fi,
              ...(b.nom && { nom: b.nom }), ...(b.objectiu !== undefined && { objectiu: b.objectiu || null }),
            },
          });
          if (n.count === 0) return { conflicte: null } as const;
          return tx.joventSprint.findUniqueOrThrow({ where: { id: sprint.id } });
        },
        { isolationLevel: "Serializable" }
      )
      .catch((e: { code?: string }) => {
        if (e.code === "P2034") return { conflicte: null } as const;
        throw e;
      });
    if ("conflicte" in updated) {
      return errorResponse(
        updated.conflicte ? `Ja hi ha un sprint actiu (${updated.conflicte}): tanca'l primer` : "El sprint ha canviat mentrestant: torna-ho a provar",
        "CONFLICT",
        409
      );
    }
    await auditJovent(perm, req, {
      action: "JOVENT_SPRINT_INICIAR", resource: "JoventSprint", resourceId: sprint.id,
      details: { nom: updated.nom },
    });
    return NextResponse.json(updated);
  }

  if (b.accio === "tancar") {
    if (sprint.estat !== "ACTIU") return errorResponse("Només es pot tancar el sprint actiu", "VALIDATION_ERROR", 400);
    let destinacioId: string | null = null;
    let destinacioNom: string | null = null;
    if (b.destinacio && b.destinacio !== "backlog") {
      const dest = await prisma.joventSprint.findFirst({ where: { id: b.destinacio, estat: "PLANIFICAT" }, select: { id: true, nom: true } });
      if (!dest) return errorResponse("Sprint de destinació no vàlid", "VALIDATION_ERROR", 400);
      destinacioId = dest.id;
      destinacioNom = dest.nom;
    }

    const totes = await prisma.joventTasca.findMany({
      where: { sprintId: sprint.id },
      select: { id: true, punts: true, arxivadaAt: true, columna: { select: { finalitza: true } } },
      orderBy: { ordre: "asc" },
    });
    // Les arxivades no es mouen: ja no són al tauler (però compten per a l'abast)
    const pendents = totes.filter((t) => !t.columna.finalitza && !t.arxivadaAt);
    let ordre = await ordreFinal({ sprintId: destinacioId });
    const tancat = await prisma.$transaction(async (tx) => {
      // Tancament condicional: si dues persones el tanquen alhora, només una mou les pendents
      const n = await tx.joventSprint.updateMany({
        where: { id: sprint.id, estat: "ACTIU" },
        data: {
          estat: "TANCAT",
          tancatAt: new Date(),
          targetesCompromeses: totes.length,
          puntsCompromesos: totes.reduce((a, t) => a + (t.punts ?? 0), 0),
        },
      });
      if (n.count === 0) return false;
      for (const t of pendents) {
        ordre += 1000;
        await tx.joventTasca.update({ where: { id: t.id }, data: { sprintId: destinacioId, ordre } });
      }
      if (pendents.length) {
        await tx.joventTascaActivitat.createMany({
          data: pendents.map((t) => ({
            tascaId: t.id, actorId: perm.session.user.id, tipus: "SPRINT",
            dades: { de: sprint.nom, a: destinacioNom },
          })),
        });
      }
      return true;
    });
    if (!tancat) return errorResponse("El sprint ja s'ha tancat", "CONFLICT", 409);

    await auditJovent(perm, req, {
      action: "JOVENT_SPRINT_TANCAR", resource: "JoventSprint", resourceId: sprint.id,
      details: { nom: sprint.nom, pendentsMogudes: pendents.length, destinacio: destinacioId ?? "backlog" },
    });
    return NextResponse.json({ ok: true, mogudes: pendents.length });
  }

  if (sprint.estat === "TANCAT") return errorResponse("Un sprint tancat no es pot editar", "VALIDATION_ERROR", 400);
  const inici = b.dataInici !== undefined ? (b.dataInici ? new Date(b.dataInici) : null) : sprint.dataInici;
  const fi = b.dataFi !== undefined ? (b.dataFi ? new Date(b.dataFi) : null) : sprint.dataFi;
  if (inici && fi && fi < inici) return errorResponse("La data de fi ha de ser posterior a la d'inici", "VALIDATION_ERROR", 400);

  const updated = await prisma.joventSprint.update({
    where: { id: sprint.id },
    data: {
      ...(b.nom !== undefined && { nom: b.nom }),
      ...(b.objectiu !== undefined && { objectiu: b.objectiu || null }),
      ...(b.dataInici !== undefined && { dataInici: inici }),
      ...(b.dataFi !== undefined && { dataFi: fi }),
    },
  });
  await auditJovent(perm, req, {
    action: "JOVENT_SPRINT_UPDATE", resource: "JoventSprint", resourceId: sprint.id,
    details: { canvis: b },
  });
  return NextResponse.json(updated);
}

/** DELETE — només sprints planificats; les seves targetes tornen al backlog. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireJoventTaulerApi("gestionar_sprints");
  if (!perm.ok) return perm.response;

  const sprint = await prisma.joventSprint.findFirst({ where: { id: params.id }, select: { id: true, nom: true, estat: true } });
  if (!sprint) return errorResponse("Sprint no trobat", "NOT_FOUND", 404);
  if (sprint.estat !== "PLANIFICAT") return errorResponse("Només es poden eliminar sprints planificats", "VALIDATION_ERROR", 400);

  const tasques = await prisma.joventTasca.findMany({ where: { sprintId: sprint.id }, select: { id: true }, orderBy: { ordre: "asc" } });
  let ordre = await ordreFinal({ sprintId: null });
  await prisma.$transaction([
    ...tasques.map((t) => {
      ordre += 1000;
      return prisma.joventTasca.update({ where: { id: t.id }, data: { sprintId: null, ordre } });
    }),
    prisma.joventSprint.delete({ where: { id: sprint.id } }),
  ]);

  await auditJovent(perm, req, {
    action: "JOVENT_SPRINT_DELETE", resource: "JoventSprint", resourceId: sprint.id,
    details: { nom: sprint.nom, tasquesAlBacklog: tasques.length },
  });
  return NextResponse.json({ ok: true });
}
