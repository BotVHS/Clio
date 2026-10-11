import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { FORMAT_LIST, type FormatClip } from "@/lib/altaveu/base";
import { parseAmbit, type PlantillesResponse } from "@/lib/altaveu/api";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import { PLANTILLA_INCLUDE, auditAltaveuParams, espaiPerSlug, filtreVisiblesMarcaPlantilla, plantillaResum, plantillesSistema, potEditarPlantillaOMarca, validaEdicioPlantilla } from "@/lib/altaveu/db";

export const dynamic = "force-dynamic";

/** GET /api/altaveu/plantilles[?ambit=mun:<slug>&format=] — de sistema + globals, de l'espai i pròpies. */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const { ctx } = r;
  const sp = req.nextUrl.searchParams;
  const ambit = parseAmbit(sp.get("ambit"));
  const format = sp.get("format");
  const and: Prisma.VideoPlantillaWhereInput[] = [filtreVisiblesMarcaPlantilla(ctx)];
  if (ambit?.startsWith("mun:")) {
    const espaiId = espaiPerSlug(ctx, ambit.slice(4));
    and.push({ OR: [{ espaiMunicipalId: espaiId ?? "__cap__" }, { espaiMunicipalId: null, global: true }] });
  }
  if (format && (FORMAT_LIST as string[]).includes(format)) and.push({ formatPrincipal: format });
  const rows = await prisma.videoPlantilla.findMany({ where: { AND: and }, include: PLANTILLA_INCLUDE, orderBy: [{ global: "desc" }, { nom: "asc" }], take: 200 });
  // Les de sistema funcionen en diversos formats: sempre es llisten
  const sistema = plantillesSistema();
  return NextResponse.json({ plantilles: [...sistema, ...rows.map((p) => plantillaResum(p, ctx))] } satisfies PlantillesResponse);
}

const inputSchema = z.object({
  nom: z.string().trim().min(1).max(120),
  descripcio: z.string().trim().max(500).nullable().optional(),
  espaiSlug: z.string().regex(/^[a-z0-9-]{1,80}$/).nullable().optional(),
  global: z.boolean().optional(),
  formatPrincipal: z.enum(FORMAT_LIST as [FormatClip, ...FormatClip[]]),
  edicio: z.unknown(),
});

/** POST /api/altaveu/plantilles */
export async function POST(req: NextRequest) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const { ctx, session } = r;
  const parsed = inputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const espaiId = d.espaiSlug ? espaiPerSlug(ctx, d.espaiSlug) : null;
  if (d.espaiSlug && !espaiId) return errorResponse("Espai no trobat", "NOT_FOUND", 404);
  const global = !espaiId && !!d.global;
  if (!potEditarPlantillaOMarca(ctx, { propietariId: ctx.userId, espaiMunicipalId: espaiId, global })) return errorResponse("No pots crear aquesta plantilla", "FORBIDDEN", 403);
  const v = await validaEdicioPlantilla(ctx, d.edicio, espaiId, global);
  if (!v.ok) return v.response;
  const p = await prisma.videoPlantilla.create({
    data: {
      nom: d.nom,
      descripcio: d.descripcio || null,
      propietariId: session.user.id,
      espaiMunicipalId: espaiId,
      global,
      formatPrincipal: d.formatPrincipal,
      edicio: v.edicio as unknown as Prisma.InputJsonValue,
    },
    include: PLANTILLA_INCLUDE,
  });
  await audit(auditAltaveuParams(session, req, { action: "ALTAVEU_PLANTILLA_CREATE", resource: "VideoPlantilla", resourceId: p.id, espaiId, details: { global } }));
  return NextResponse.json({ plantilla: plantillaResum(p, ctx) }, { status: 201 });
}
