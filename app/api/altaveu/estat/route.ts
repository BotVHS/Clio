import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CLIP_ESTATS_ACTIUS, EXPORT_ESTATS_ACTIUS } from "@/lib/altaveu/base";
import { parseAmbit, type AltaveuEstatResponse } from "@/lib/altaveu/api";
import { filtreProjectesVisibles, filtreRecursosVisibles, requireAltaveuApi } from "@/lib/altaveu/acces";
import { espaiPerSlug, quotaMaxGb, quotaUsadaGb } from "@/lib/altaveu/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/altaveu/estat[?ambit=mun:<slug>] — resum lleuger per a la insígnia:
 * feines actives (preparació de recursos i exportacions finals) i quota.
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const { ctx } = r;
  const ambit = parseAmbit(req.nextUrl.searchParams.get("ambit"));
  const espaiId = ambit?.startsWith("mun:") ? espaiPerSlug(ctx, ambit.slice(4)) : null;
  if (ambit?.startsWith("mun:") && !espaiId) {
    return NextResponse.json({ actius: 0, perEstat: {}, quota: { usatGb: 0, maxGb: quotaMaxGb(true) } } satisfies AltaveuEstatResponse);
  }
  const ambitRecurs = espaiId ? { espaiMunicipalId: espaiId } : {};
  const ambitProjecte = espaiId ? { espaiMunicipalId: espaiId } : {};
  // Només les feines pròpies o compartides amb l'usuari: les de recursos visibles i projectes visibles
  const [recursos, exportacions, usatGb] = await Promise.all([
    prisma.videoRecurs.groupBy({ by: ["estat"], where: { AND: [filtreRecursosVisibles(ctx), ambitRecurs, { estat: { in: CLIP_ESTATS_ACTIUS } }] }, _count: { _all: true } }),
    prisma.videoExport.groupBy({ by: ["estat"], where: { tipus: "FINAL", estat: { in: EXPORT_ESTATS_ACTIUS }, projecte: { AND: [filtreProjectesVisibles(ctx), ambitProjecte] } }, _count: { _all: true } }),
    quotaUsadaGb(espaiId ? { espaiMunicipalId: espaiId } : { propietariId: ctx.userId, espaiMunicipalId: null }),
  ]);
  const perEstat: Record<string, number> = {};
  for (const g of recursos) perEstat[g.estat] = (perEstat[g.estat] ?? 0) + g._count._all;
  for (const g of exportacions) {
    const clau = g.estat === "PENDENT" ? "EXPORT_PENDENT" : g.estat;
    perEstat[clau] = (perEstat[clau] ?? 0) + g._count._all;
  }
  const body: AltaveuEstatResponse = {
    actius: Object.values(perEstat).reduce((s, n) => s + n, 0),
    perEstat,
    quota: { usatGb, maxGb: quotaMaxGb(!!espaiId) },
  };
  return NextResponse.json(body);
}
