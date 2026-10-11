import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { publicacioInputSchema } from "@/lib/altaveu/api-v3";
import { filtreProjectesVisibles, requireAltaveuApi, requireProjecte } from "@/lib/altaveu/acces";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { SELECT_PUBLICACIO, publicacionsResum } from "@/lib/altaveu/colaboracio/calendari";

export const dynamic = "force-dynamic";

/**
 * GET /api/altaveu/calendari?de=<iso>&a=<iso>[&ambit=mun:<slug>|org|meus][&estat=] —
 * entrades del calendari de publicació dels projectes que l'usuari pot veure
 * (mai d'un altre municipi: filtre de projectes visibles + àmbit).
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const sp = req.nextUrl.searchParams;
  const ara = Date.now();
  const de = new Date(sp.get("de") ?? new Date(ara - 31 * 86_400_000).toISOString());
  const a = new Date(sp.get("a") ?? new Date(ara + 62 * 86_400_000).toISOString());
  if (!Number.isFinite(de.getTime()) || !Number.isFinite(a.getTime()) || a <= de || a.getTime() - de.getTime() > 400 * 86_400_000) return errorResponse("Interval no vàlid", "VALIDATION_ERROR", 400);
  const ambit = sp.get("ambit") ?? "";
  const filtreAmbit: Prisma.VideoPublicacioWhereInput = {};
  if (ambit.startsWith("mun:")) {
    const slug = ambit.slice(4);
    const espai = Array.from(r.ctx.espais.entries()).find(([, e]) => e.slug === slug)?.[0];
    if (!espai) return NextResponse.json({ publicacions: [] });
    filtreAmbit.espaiMunicipalId = espai;
  } else if (ambit === "org") filtreAmbit.espaiMunicipalId = null;
  else if (ambit === "meus") filtreAmbit.projecte = { propietariId: r.ctx.userId };
  const estat = sp.get("estat");
  const rows = await prisma.videoPublicacio.findMany({
    where: {
      AND: [{ dataHora: { gte: de, lt: a } }, { projecte: filtreProjectesVisibles(r.ctx) }, filtreAmbit, ...(estat && ["PLANIFICAT", "PUBLICAT", "CANCELLAT"].includes(estat) ? [{ estat }] : [])],
    },
    select: SELECT_PUBLICACIO,
    orderBy: { dataHora: "asc" },
    take: 500,
  });
  return NextResponse.json({ publicacions: await publicacionsResum(rows) });
}

/** POST /api/altaveu/calendari — planifica una publicació (manual: no es publica res automàticament). */
export async function POST(req: NextRequest) {
  const parsed = publicacioInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const r0 = await requireAltaveuApi("EDIT");
    if (!r0.ok) return r0.response;
    return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  }
  const d = parsed.data;
  const r = await requireProjecte(d.projecteId, "EDIT");
  if (!r.ok) return r.response;
  if (d.exportId) {
    const ex = await prisma.videoExport.findFirst({ where: { id: d.exportId, projecteId: r.projecte.id, tipus: "FINAL" }, select: { id: true } });
    if (!ex) return errorResponse("Exportació no trobada", "NOT_FOUND", 404);
  }
  const row = await prisma.videoPublicacio.create({
    data: {
      projecteId: r.projecte.id,
      exportId: d.exportId ?? null,
      espaiMunicipalId: r.projecte.espaiMunicipalId,
      xarxa: d.xarxa.trim().toLowerCase(),
      dataHora: new Date(d.dataHora),
      estat: d.estat,
      notes: d.notes ?? null,
      url: d.url ?? null,
      autorId: r.ctx.userId,
    },
    select: SELECT_PUBLICACIO,
  });
  await audit(
    auditAltaveuParams(r.session, req, {
      action: "ALTAVEU_PUBLICACIO_CREATE",
      resource: "VideoPublicacio",
      resourceId: row.id,
      espaiId: r.projecte.espaiMunicipalId,
      details: { projecteId: r.projecte.id, xarxa: row.xarxa, dataHora: d.dataHora },
    }),
  );
  const [resum] = await publicacionsResum([row]);
  return NextResponse.json({ publicacio: resum }, { status: 201 });
}
