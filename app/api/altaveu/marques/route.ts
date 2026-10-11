import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { marcaV2Schema } from "@/lib/altaveu/edicio";
import { parseAmbit, type MarquesResponse } from "@/lib/altaveu/api";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import { auditAltaveuParams, espaiPerSlug, filtreVisiblesMarcaPlantilla, marcaResum, potEditarPlantillaOMarca, validaLogoMarca } from "@/lib/altaveu/db";

export const dynamic = "force-dynamic";

const MARCA_INCLUDE = { espaiMunicipal: { select: { id: true, slug: true, nom: true } } } satisfies Prisma.VideoMarcaInclude;

/** GET /api/altaveu/marques[?ambit=mun:<slug>] — marques visibles (globals, dels espais de l'usuari i pròpies). */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const { ctx } = r;
  const ambit = parseAmbit(req.nextUrl.searchParams.get("ambit"));
  const and: Prisma.VideoMarcaWhereInput[] = [filtreVisiblesMarcaPlantilla(ctx)];
  if (ambit?.startsWith("mun:")) {
    const espaiId = espaiPerSlug(ctx, ambit.slice(4));
    // Dins d'un espai: les de l'espai i les globals (mai les d'un altre espai)
    and.push({ OR: [{ espaiMunicipalId: espaiId ?? "__cap__" }, { espaiMunicipalId: null, global: true }] });
  }
  const rows = await prisma.videoMarca.findMany({ where: { AND: and }, include: MARCA_INCLUDE, orderBy: [{ global: "desc" }, { nom: "asc" }], take: 200 });
  return NextResponse.json({ marques: rows.map((m) => marcaResum(m, ctx)) } satisfies MarquesResponse);
}

const marcaInputSchema = z.object({
  nom: z.string().trim().min(1).max(80),
  espaiSlug: z.string().regex(/^[a-z0-9-]{1,80}$/).nullable().optional(),
  global: z.boolean().optional(),
  dades: marcaV2Schema,
});

/** POST /api/altaveu/marques — global: `altaveu.marca` global; d'un espai: municipal `altaveu.marca`; pròpia: `altaveu = EDIT`. */
export async function POST(req: NextRequest) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const { ctx, session } = r;
  const parsed = marcaInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const espaiId = d.espaiSlug ? espaiPerSlug(ctx, d.espaiSlug) : null;
  if (d.espaiSlug && !espaiId) return errorResponse("Espai no trobat", "NOT_FOUND", 404);
  const global = !espaiId && !!d.global;
  if (!potEditarPlantillaOMarca(ctx, { propietariId: ctx.userId, espaiMunicipalId: espaiId, global })) return errorResponse("No pots gestionar aquesta marca", "FORBIDDEN", 403);
  const errLogo = await validaLogoMarca(ctx, d.dades, espaiId);
  if (errLogo) return errorResponse(errLogo, "VALIDATION_ERROR", 422);
  const m = await prisma.videoMarca.create({
    data: { nom: d.nom, propietariId: session.user.id, espaiMunicipalId: espaiId, global, dades: d.dades as Prisma.InputJsonValue },
    include: MARCA_INCLUDE,
  });
  await audit(auditAltaveuParams(session, req, { action: "ALTAVEU_MARCA_CREATE", resource: "VideoMarca", resourceId: m.id, espaiId, details: { global } }));
  return NextResponse.json({ marca: marcaResum(m, ctx) }, { status: 201 });
}
