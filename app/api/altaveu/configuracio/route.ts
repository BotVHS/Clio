import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { requireAltaveuApi, type ContextAltaveu } from "@/lib/altaveu/acces";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { configuracioDe, potConfigurar } from "@/lib/altaveu/colaboracio/servidor";

export const dynamic = "force-dynamic";

/** Espai demanat (`?espai=<slug>`) entre els de l'usuari; "" = organització; null = no hi té accés. */
function espaiDe(ctx: ContextAltaveu, slug: string | null): string | "" | null {
  if (!slug) return ctx.global === "NONE" ? null : "";
  for (const [id, e] of Array.from(ctx.espais.entries())) if (e.slug === slug) return id;
  return null;
}

/** GET /api/altaveu/configuracio?espai=<slug> — configuració de l'àmbit (G2: exigir aprovació). */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const espai = espaiDe(r.ctx, req.nextUrl.searchParams.get("espai"));
  if (espai === null) return errorResponse("No trobat", "NOT_FOUND", 404);
  const config = await configuracioDe(espai || null);
  return NextResponse.json({ ...config, editable: potConfigurar(r.ctx, espai || null) });
}

const putSchema = z.object({
  espai: z.string().max(80).nullable().optional(),
  exigirAprovacio: z.boolean(),
  dades: z.record(z.string().regex(/^p\d\.[\w.-]{1,40}$/), z.unknown()).optional(),
});

/** PUT /api/altaveu/configuracio — només qui pot aprovar en aquell àmbit. */
export async function PUT(req: NextRequest) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const parsed = putSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const espai = espaiDe(r.ctx, d.espai ?? null);
  if (espai === null) return errorResponse("No trobat", "NOT_FOUND", 404);
  const espaiId = espai || null;
  if (!potConfigurar(r.ctx, espaiId)) return errorResponse("Cal el permís d'aprovar a Altaveu per canviar aquesta opció", "FORBIDDEN", 403);
  const abans = await configuracioDe(espaiId);
  const dades = { ...abans.dades, ...(d.dades ?? {}) } as Prisma.InputJsonValue;
  if (espaiId) {
    await prisma.videoConfiguracio.upsert({ where: { espaiMunicipalId: espaiId }, create: { ambit: "ESPAI", espaiMunicipalId: espaiId, exigirAprovacio: d.exigirAprovacio, dades }, update: { exigirAprovacio: d.exigirAprovacio, dades } });
  } else {
    const org = await prisma.videoConfiguracio.findFirst({ where: { ambit: "ORGANITZACIO", espaiMunicipalId: null }, select: { id: true } });
    if (org) await prisma.videoConfiguracio.update({ where: { id: org.id }, data: { exigirAprovacio: d.exigirAprovacio, dades } });
    else await prisma.videoConfiguracio.create({ data: { ambit: "ORGANITZACIO", exigirAprovacio: d.exigirAprovacio, dades } });
  }
  await audit(
    auditAltaveuParams(r.session, req, {
      action: "ALTAVEU_CONFIGURACIO_UPDATE",
      resource: "VideoConfiguracio",
      resourceId: espaiId ?? "ORGANITZACIO",
      espaiId,
      details: { exigirAprovacio: `${abans.exigirAprovacio}→${d.exigirAprovacio}` },
    }),
  );
  return NextResponse.json({ ...(await configuracioDe(espaiId)), editable: true });
}
