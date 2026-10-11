import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { removeDir } from "@/lib/drive-storage";
import { potEliminarRecurs, requireRecurs, visibilitatsPermeses } from "@/lib/altaveu/acces";
import { abortar, posicionsCua } from "@/lib/altaveu/cua";
import { dirRecurs } from "@/lib/altaveu/fonts/comu";
import { RECURS_INCLUDE, auditAltaveuParams, recursDetall } from "@/lib/altaveu/db";
import { assignaCarpetes, normalitzaEtiquetes } from "@/lib/altaveu/mitjans/carpetes";

export const dynamic = "force-dynamic";

type Params = { params: { id: string } };

/** GET /api/altaveu/recursos/[id][?projecte=] — detall (accés directe o a través d'un projecte). */
export async function GET(req: NextRequest, { params }: Params) {
  const projecteId = req.nextUrl.searchParams.get("projecte");
  const g = await requireRecurs(params.id, "VIEW", { projecteId });
  if (!g.ok) return g.response;
  const row = await prisma.videoRecurs.findUniqueOrThrow({ where: { id: params.id }, include: RECURS_INCLUDE });
  return NextResponse.json({ recurs: recursDetall(row, await posicionsCua(), { projecteId: g.viaProjecte ? projecteId : null }) });
}

const patchSchema = z.object({
  nom: z.string().trim().min(1).max(200).optional(),
  visibilitat: z.enum(["PRIVAT", "ESPAI", "ORGANITZACIO"]).optional(),
  /** v3 (F7, P6): etiquetes lliures i carpetes/col·leccions (substitueixen les actuals) */
  etiquetes: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
  carpetes: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)).max(50).optional(),
});

/** PATCH /api/altaveu/recursos/[id] — nom i visibilitat (la visibilitat només el propietari). */
export async function PATCH(req: NextRequest, { params }: Params) {
  const g = await requireRecurs(params.id, "EDIT");
  if (!g.ok) return g.response;
  if (g.recurs.origenTipus === "BIBLIOTECA") return errorResponse("Els elements de la biblioteca no es poden modificar", "FORBIDDEN", 403);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  if (d.visibilitat) {
    if (g.recurs.propietariId !== g.ctx.userId) return errorResponse("Només el propietari pot canviar la visibilitat", "FORBIDDEN", 403);
    if (!visibilitatsPermeses(g.ctx, g.recurs.espaiMunicipalId).includes(d.visibilitat)) return errorResponse("Visibilitat no permesa", "VALIDATION_ERROR", 400);
  }
  // v3 (F7, P6): només carpetes que l'usuari pot fer servir (lib/altaveu/mitjans/carpetes.ts)
  if (d.carpetes) {
    const err = await assignaCarpetes(g.ctx, params.id, d.carpetes);
    if (err) return errorResponse(err, "VALIDATION_ERROR", 400);
  }
  const row = await prisma.videoRecurs.update({
    where: { id: params.id },
    data: { ...(d.nom ? { nom: d.nom } : {}), ...(d.visibilitat ? { visibilitat: d.visibilitat } : {}), ...(d.etiquetes ? { etiquetes: normalitzaEtiquetes(d.etiquetes) } : {}) },
    include: RECURS_INCLUDE,
  });
  await audit(auditAltaveuParams(g.session, req, { action: "ALTAVEU_RECURS_UPDATE", resource: "VideoRecurs", resourceId: row.id, espaiId: row.espaiMunicipalId, details: d }));
  return NextResponse.json({ recurs: recursDetall(row, await posicionsCua()) });
}

/** DELETE /api/altaveu/recursos/[id] — 409 si algun projecte el fa servir. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const g = await requireRecurs(params.id, "VIEW");
  if (!g.ok) return g.response;
  if (!potEliminarRecurs(g.ctx, g.recurs)) return errorResponse("No pots eliminar aquest mitjà", "FORBIDDEN", 403);
  const usos = await prisma.videoProjecteRecurs.count({ where: { recursId: params.id } });
  if (usos > 0) return NextResponse.json({ error: `Es fa servir en ${usos} ${usos === 1 ? "projecte" : "projectes"}`, code: "EN_US", usos }, { status: 409 });
  abortar(params.id);
  try {
    await prisma.videoRecurs.delete({ where: { id: params.id } });
  } catch {
    return NextResponse.json({ error: "Es fa servir en algun projecte", code: "EN_US" }, { status: 409 });
  }
  await removeDir(dirRecurs(params.id)).catch(() => null);
  await audit(auditAltaveuParams(g.session, req, { action: "ALTAVEU_RECURS_DELETE", resource: "VideoRecurs", resourceId: params.id, espaiId: g.recurs.espaiMunicipalId, details: { origen: g.recurs.origenTipus } }));
  return new Response(null, { status: 204 });
}
