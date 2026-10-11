import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { esFormat, type FormatClip } from "@/lib/altaveu/base";
import { PLANTILLES_SISTEMA } from "@/lib/altaveu/cataleg";
import { edicioDePlantillaSistema, recursosDe } from "@/lib/altaveu/edicio";
import { ID_RE, type PlantillaDetall } from "@/lib/altaveu/api";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import {
  PLANTILLA_INCLUDE,
  auditAltaveuParams,
  edicioDe,
  esVisibleMarcaPlantilla,
  plantillaResum,
  plantillaSistemaDe,
  plantillesSistema,
  potEditarPlantillaOMarca,
  validaEdicioPlantilla,
} from "@/lib/altaveu/db";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

async function carrega(id: string) {
  return ID_RE.test(id) ? prisma.videoPlantilla.findUnique({ where: { id }, include: PLANTILLA_INCLUDE }) : null;
}

/** GET /api/altaveu/plantilles/[id][?format=] — amb l'edició (les de sistema, en el format demanat). */
export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const { ctx } = r;
  const sis = plantillaSistemaDe(params.id);
  if (sis) {
    const f = req.nextUrl.searchParams.get("format");
    const formats = PLANTILLES_SISTEMA[sis].formats;
    const format: FormatClip = esFormat(f) && formats.includes(f) ? f : formats[0];
    const resum = plantillesSistema().find((p) => p.id === params.id)!;
    return NextResponse.json({ plantilla: { ...resum, formatPrincipal: format, edicio: edicioDePlantillaSistema(sis, format) } satisfies PlantillaDetall });
  }
  const p = await carrega(params.id);
  if (!p || !esVisibleMarcaPlantilla(ctx, p)) return errorResponse("Plantilla no trobada", "NOT_FOUND", 404);
  return NextResponse.json({ plantilla: { ...plantillaResum(p, ctx), edicio: edicioDe(p.edicio) } satisfies PlantillaDetall });
}

const patchSchema = z.object({
  nom: z.string().trim().min(1).max(120).optional(),
  descripcio: z.string().trim().max(500).nullable().optional(),
  edicio: z.unknown().optional(),
});

/** PATCH /api/altaveu/plantilles/[id] */
export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const { ctx, session } = r;
  if (plantillaSistemaDe(params.id)) return errorResponse("Les plantilles de sistema no es poden modificar", "FORBIDDEN", 403);
  const p = await carrega(params.id);
  if (!p || !esVisibleMarcaPlantilla(ctx, p)) return errorResponse("Plantilla no trobada", "NOT_FOUND", 404);
  if (!potEditarPlantillaOMarca(ctx, p)) return errorResponse("No pots modificar aquesta plantilla", "FORBIDDEN", 403);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const data: Prisma.VideoPlantillaUpdateInput = {};
  if (d.nom) data.nom = d.nom;
  if (d.descripcio !== undefined) data.descripcio = d.descripcio || null;
  if (d.edicio !== undefined) {
    const v = await validaEdicioPlantilla(ctx, d.edicio, p.espaiMunicipalId, p.global, recursosDe(edicioDe(p.edicio)));
    if (!v.ok) return v.response;
    data.edicio = v.edicio as unknown as Prisma.InputJsonValue;
    data.formatPrincipal = v.edicio.formatPrincipal;
  }
  const u = await prisma.videoPlantilla.update({ where: { id: p.id }, data, include: PLANTILLA_INCLUDE });
  await audit(auditAltaveuParams(session, req, { action: "ALTAVEU_PLANTILLA_UPDATE", resource: "VideoPlantilla", resourceId: p.id, espaiId: p.espaiMunicipalId, details: { camps: Object.keys(d).join(",") } }));
  return NextResponse.json({ plantilla: plantillaResum(u, ctx) });
}

/** DELETE /api/altaveu/plantilles/[id] */
export async function DELETE(req: NextRequest, { params }: Params) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const { ctx, session } = r;
  if (plantillaSistemaDe(params.id)) return errorResponse("Les plantilles de sistema no es poden eliminar", "FORBIDDEN", 403);
  const p = await carrega(params.id);
  if (!p || !esVisibleMarcaPlantilla(ctx, p)) return errorResponse("Plantilla no trobada", "NOT_FOUND", 404);
  if (!potEditarPlantillaOMarca(ctx, p)) return errorResponse("No pots eliminar aquesta plantilla", "FORBIDDEN", 403);
  await prisma.videoPlantilla.delete({ where: { id: p.id } });
  await audit(auditAltaveuParams(session, req, { action: "ALTAVEU_PLANTILLA_DELETE", resource: "VideoPlantilla", resourceId: p.id, espaiId: p.espaiMunicipalId, details: { global: p.global } }));
  return new NextResponse(null, { status: 204 });
}
