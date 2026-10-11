import { rm } from "node:fs/promises";
import { dirname } from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import type { TipusActiu } from "@/lib/altaveu/api";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import { auditAltaveuParams, esVisibleMarcaPlantilla, potEditarPlantillaOMarca } from "@/lib/altaveu/db";
import { AMB_FITXER, actiuResum, validaDadesActiu } from "@/lib/altaveu/color/actius-db";

export const dynamic = "force-dynamic";

type Params = { params: { id: string } };
const INCLUDE = { espaiMunicipal: { select: { id: true, slug: true } } } satisfies Prisma.VideoActiuInclude;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

async function carrega(id: string) {
  if (!ID.test(id)) return null;
  return prisma.videoActiu.findUnique({ where: { id }, include: INCLUDE });
}

/** GET /api/altaveu/actius/[id] */
export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const a = await carrega(params.id);
  if (!a || !esVisibleMarcaPlantilla(r.ctx, a)) return errorResponse("Actiu no trobat", "NOT_FOUND", 404);
  return NextResponse.json({ actiu: actiuResum(a, r.ctx) });
}

const patchSchema = z.object({
  nom: z.string().trim().min(1).max(120).optional(),
  dades: z.record(z.string(), z.unknown()).optional(),
  llicencia: z.string().max(200).nullable().optional(),
  autor: z.string().max(200).nullable().optional(),
});

/** PATCH /api/altaveu/actius/[id] — nom, llicència, autor; dades només als actius sense fitxer (predefinits, atributs). */
export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const a = await carrega(params.id);
  if (!a || !esVisibleMarcaPlantilla(r.ctx, a)) return errorResponse("Actiu no trobat", "NOT_FOUND", 404);
  if (!potEditarPlantillaOMarca(r.ctx, a)) return errorResponse("No pots modificar aquest actiu", "FORBIDDEN", 403);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const tipus = a.tipus as TipusActiu;
  if (d.dades && AMB_FITXER.includes(tipus)) return errorResponse("Les dades d'aquest actiu les calcula el servidor", "VALIDATION_ERROR", 400);
  if (d.dades) {
    const v = validaDadesActiu(tipus, d.dades);
    if (!v.ok) return errorResponse(v.error, "VALIDATION_ERROR", 422);
  }
  const row = await prisma.videoActiu.update({
    where: { id: a.id },
    data: { ...(d.nom ? { nom: d.nom } : {}), ...(d.dades ? { dades: d.dades as Prisma.InputJsonValue } : {}), ...(d.llicencia !== undefined ? { llicencia: d.llicencia } : {}), ...(d.autor !== undefined ? { autor: d.autor } : {}) },
    include: INCLUDE,
  });
  await audit(auditAltaveuParams(r.session, req, { action: "ALTAVEU_ACTIU_UPDATE", resource: "VideoActiu", resourceId: a.id, espaiId: a.espaiMunicipalId, details: { camps: Object.keys(d) } }));
  return NextResponse.json({ actiu: actiuResum(row, r.ctx) });
}

/** DELETE /api/altaveu/actius/[id] — esborra també el fitxer. Les edicions que la feien servir deixen d'aplicar-la (el render l'omet). */
export async function DELETE(req: NextRequest, { params }: Params) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const a = await carrega(params.id);
  if (!a || !esVisibleMarcaPlantilla(r.ctx, a)) return errorResponse("Actiu no trobat", "NOT_FOUND", 404);
  if (!potEditarPlantillaOMarca(r.ctx, a)) return errorResponse("No pots eliminar aquest actiu", "FORBIDDEN", 403);
  await prisma.videoActiu.delete({ where: { id: a.id } });
  if (a.fitxerPath) await rm(dirname(resolvePhysicalPath(a.fitxerPath)), { recursive: true, force: true }).catch(() => null);
  await audit(auditAltaveuParams(r.session, req, { action: "ALTAVEU_ACTIU_DELETE", resource: "VideoActiu", resourceId: a.id, espaiId: a.espaiMunicipalId, details: { tipus: a.tipus, nom: a.nom } }));
  return NextResponse.json({ ok: true });
}
