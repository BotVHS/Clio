import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { COLUMNA_COLORS } from "@/lib/parlament-espai-tauler";
import { ensureColumnes } from "@/lib/parlament-espai-tauler-db";

const schema = z.object({
  columnes: z
    .array(
      z.object({
        id: z.string().max(64).optional(),
        nom: z.string().trim().min(1).max(40),
        color: z.enum(COLUMNA_COLORS),
        limitWip: z.number().int().min(1).max(99).nullable().optional(),
        finalitza: z.boolean(),
      })
    )
    .min(1)
    .max(12),
});

/**
 * PUT /api/parlament/espais/[slug]/tauler/columnes — desa la configuració completa de
 * columnes (ordre = ordre de l'array). Les que falten s'eliminen si són buides.
 */
export async function PUT(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireParlamentApi(params.slug, "tauler.configurar_columnes");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const cols = parsed.data.columnes;
  if (!cols.some((c) => !c.finalitza)) return errorResponse("Cal almenys una columna que no sigui final", "VALIDATION_ERROR", 400);

  await ensureColumnes(espaiId);
  // Visibles = al backlog o en un sprint obert, i no arxivades. Les altres (sprints
  // tancats, arxiu) no es veuen al tauler i no han d'impedir eliminar la columna
  const visibles = { arxivadaAt: null, OR: [{ sprintId: null }, { sprint: { estat: { not: "TANCAT" as const } } }] };
  const existents = await prisma.parlamentColumna.findMany({
    where: { espaiId },
    select: { id: true, nom: true, finalitza: true, _count: { select: { tasques: { where: visibles } } } },
  });
  const byId = new Map(existents.map((c) => [c.id, c]));
  for (const c of cols) if (c.id && !byId.has(c.id)) return errorResponse("Columna no trobada", "NOT_FOUND", 404);

  const keep = new Set(cols.map((c) => c.id).filter(Boolean) as string[]);
  const esborrar = existents.filter((c) => !keep.has(c.id));
  const ambTargetes = esborrar.find((c) => c._count.tasques > 0);
  if (ambTargetes) {
    return errorResponse(`La columna «${ambTargetes.nom}» encara té targetes: mou-les abans d'eliminar-la`, "CONFLICT", 409);
  }

  // Targetes amagades de les columnes que s'eliminen: van a la primera columna que
  // es manté amb el mateix caràcter (final o no), per no alterar l'històric
  const amagades = esborrar.length
    ? await prisma.parlamentTasca.groupBy({ by: ["columnaId"], where: { columnaId: { in: esborrar.map((c) => c.id) } }, _count: true })
    : [];
  const recol: Array<{ de: string; finalitza: boolean }> = [];
  for (const g of amagades) {
    const col = esborrar.find((c) => c.id === g.columnaId)!;
    if (!cols.some((c) => c.id && c.finalitza === col.finalitza)) {
      return errorResponse(
        `La columna «${col.nom}» té targetes de sprints tancats o arxivades: cal conservar almenys una columna ${col.finalitza ? "final" : "no final"} ja existent on moure-les`,
        "CONFLICT",
        409
      );
    }
    recol.push({ de: col.id, finalitza: col.finalitza });
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      const data = { nom: c.nom, color: c.color, limitWip: c.limitWip ?? null, finalitza: c.finalitza, ordre: (i + 1) * 1000 };
      if (c.id) {
        const prev = byId.get(c.id)!;
        await tx.parlamentColumna.update({ where: { id: c.id }, data });
        // Canvi de "columna final": les targetes que hi són es completen o es reobren
        if (!prev.finalitza && c.finalitza) {
          await tx.parlamentTasca.updateMany({ where: { columnaId: c.id, completadaAt: null }, data: { completadaAt: now } });
        } else if (prev.finalitza && !c.finalitza) {
          await tx.parlamentTasca.updateMany({ where: { columnaId: c.id }, data: { completadaAt: null } });
        }
      } else {
        await tx.parlamentColumna.create({ data: { espaiId, ...data } });
      }
    }
    for (const r of recol) {
      const desti = cols.find((c) => c.id && c.finalitza === r.finalitza)!;
      await tx.parlamentTasca.updateMany({ where: { columnaId: r.de, espaiId }, data: { columnaId: desti.id } });
    }
    if (esborrar.length) await tx.parlamentColumna.deleteMany({ where: { id: { in: esborrar.map((c) => c.id) }, espaiId } });
  });

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "PARLAMENT_COLUMNES_UPDATE", resource: "ParlamentColumna",
    details: { espaiId, columnes: cols.map((c) => c.nom), eliminades: esborrar.map((c) => c.nom) },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  const columnes = await prisma.parlamentColumna.findMany({ where: { espaiId }, orderBy: { ordre: "asc" } });
  return NextResponse.json(columnes);
}
