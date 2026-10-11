import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { marcaV2Schema } from "@/lib/altaveu/edicio";
import { ID_RE } from "@/lib/altaveu/api";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import { auditAltaveuParams, esVisibleMarcaPlantilla, marcaDe, marcaResum, potEditarPlantillaOMarca, validaLogoMarca } from "@/lib/altaveu/db";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

const MARCA_INCLUDE = { espaiMunicipal: { select: { id: true, slug: true, nom: true } } } satisfies Prisma.VideoMarcaInclude;

async function carrega(id: string) {
  return ID_RE.test(id) ? prisma.videoMarca.findUnique({ where: { id }, include: MARCA_INCLUDE }) : null;
}

const patchSchema = z.object({ nom: z.string().trim().min(1).max(80).optional(), dades: marcaV2Schema.optional() });

/** PATCH /api/altaveu/marques/[id] */
export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const { ctx, session } = r;
  const m = await carrega(params.id);
  if (!m || !esVisibleMarcaPlantilla(ctx, m)) return errorResponse("Marca no trobada", "NOT_FOUND", 404);
  if (!potEditarPlantillaOMarca(ctx, m)) return errorResponse("No pots modificar aquesta marca", "FORBIDDEN", 403);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  if (parsed.data.dades) {
    const errLogo = await validaLogoMarca(ctx, parsed.data.dades, m.espaiMunicipalId, marcaDe(m.dades).logoRecursId ?? null);
    if (errLogo) return errorResponse(errLogo, "VALIDATION_ERROR", 422);
  }
  const u = await prisma.videoMarca.update({
    where: { id: m.id },
    data: { ...(parsed.data.nom ? { nom: parsed.data.nom } : {}), ...(parsed.data.dades ? { dades: parsed.data.dades as Prisma.InputJsonValue } : {}) },
    include: MARCA_INCLUDE,
  });
  await audit(auditAltaveuParams(session, req, { action: "ALTAVEU_MARCA_UPDATE", resource: "VideoMarca", resourceId: m.id, espaiId: m.espaiMunicipalId, details: { camps: Object.keys(parsed.data).join(",") } }));
  return NextResponse.json({ marca: marcaResum(u, ctx) });
}

/** DELETE /api/altaveu/marques/[id] — els projectes que la feien servir queden sense marca. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const { ctx, session } = r;
  const m = await carrega(params.id);
  if (!m || !esVisibleMarcaPlantilla(ctx, m)) return errorResponse("Marca no trobada", "NOT_FOUND", 404);
  if (!potEditarPlantillaOMarca(ctx, m)) return errorResponse("No pots eliminar aquesta marca", "FORBIDDEN", 403);
  await prisma.videoMarca.delete({ where: { id: m.id } });
  await audit(auditAltaveuParams(session, req, { action: "ALTAVEU_MARCA_DELETE", resource: "VideoMarca", resourceId: m.id, espaiId: m.espaiMunicipalId, details: { global: m.global } }));
  return new NextResponse(null, { status: 204 });
}
