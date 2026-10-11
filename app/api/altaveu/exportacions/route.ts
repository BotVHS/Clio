import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { parseAmbit } from "@/lib/altaveu/api";
import { filtreProjectesVisibles, requireAltaveuApi } from "@/lib/altaveu/acces";
import { EXPORT_INCLUDE, espaiPerSlug } from "@/lib/altaveu/db";
import { posicionsCua } from "@/lib/altaveu/cua";
import { PROJECTE_EXPORT_SELECT, contextProjecte, resumExport } from "@/lib/altaveu/render/exportacions";

export const dynamic = "force-dynamic";

const ESTATS = ["PENDENT", "RENDERITZANT", "COMPLETAT", "ERROR", "CANCELLAT"];

/**
 * GET /api/altaveu/exportacions?estat=&ambit=&limit= — cua global de
 * l'usuari: exportacions FINAL dels projectes que pot veure (més recents
 * primer), cadascuna amb `projecte: { id, titol, ambit, posterUrl }`.
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const sp = req.nextUrl.searchParams;
  const estat = sp.get("estat");
  if (estat && !ESTATS.includes(estat)) return errorResponse("Estat no vàlid", "VALIDATION_ERROR", 400);
  const ambitRaw = sp.get("ambit");
  const ambit = parseAmbit(ambitRaw);
  if (ambitRaw && !ambit) return errorResponse("Àmbit no vàlid", "VALIDATION_ERROR", 400);
  const limit = Math.min(200, Math.max(1, parseInt(sp.get("limit") ?? "100", 10) || 100));

  const filtres: Prisma.VideoProjecteWhereInput[] = [filtreProjectesVisibles(r.ctx)];
  if (ambit === "meus") filtres.push({ propietariId: r.ctx.userId });
  else if (ambit === "compartits") filtres.push({ membres: { some: { userId: r.ctx.userId } } });
  else if (ambit === "organitzacio") filtres.push({ espaiMunicipalId: null, visibilitat: "ORGANITZACIO" });
  else if (ambit?.startsWith("mun:")) {
    const espaiId = espaiPerSlug(r.ctx, ambit.slice(4));
    if (!espaiId) return NextResponse.json({ exportacions: [] });
    filtres.push({ espaiMunicipalId: espaiId });
  }

  const rows = await prisma.videoExport.findMany({
    where: { tipus: "FINAL", ...(estat ? { estat } : {}), projecte: { AND: filtres } },
    include: EXPORT_INCLUDE,
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  const ids = Array.from(new Set(rows.map((e) => e.projecteId)));
  const [projectes, posicions] = await Promise.all([prisma.videoProjecte.findMany({ where: { id: { in: ids } }, select: PROJECTE_EXPORT_SELECT }), posicionsCua()]);
  const perId = new Map(projectes.map((p) => [p.id, { p, c: contextProjecte(p) }]));
  const exportacions = rows.flatMap((e) => {
    const x = perId.get(e.projecteId);
    return x ? [resumExport(e, x.p, posicions, x.c)] : [];
  });
  return NextResponse.json({ exportacions });
}
