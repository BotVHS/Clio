import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { CLIP_ESTATS_ACTIUS, EXPORT_ESTATS_ACTIUS, type AltaveuEstatResponse } from "@/lib/altaveu";
import { altaveuConfig, usAltaveuGb } from "@/lib/altaveu-pipeline";

type Params = { params: { slug: string } };

export const dynamic = "force-dynamic";

/**
 * GET /api/municipi/[slug]/altaveu/estat — resum lleuger per a la insígnia de
 * la pestanya: feines actives, clips per estat i ocupació de disc (GB).
 */
export async function GET(_req: Request, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "VIEW");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const [grups, exportsActius, usat] = await Promise.all([
    prisma.municipiClip.groupBy({ by: ["estat"], where: { espaiId }, _count: { _all: true } }),
    prisma.municipiClipExport.count({ where: { clip: { espaiId }, estat: { in: EXPORT_ESTATS_ACTIUS } } }),
    usAltaveuGb(espaiId),
  ]);
  const perEstat: Record<string, number> = {};
  for (const g of grups) perEstat[g.estat] = g._count._all;
  const clipsActius = CLIP_ESTATS_ACTIUS.reduce((s, e) => s + (perEstat[e] ?? 0), 0);

  const body: AltaveuEstatResponse & { discGb: { usat: number; quota: number } } = {
    actius: clipsActius + exportsActius,
    perEstat,
    discGb: { usat: Math.round(usat * 100) / 100, quota: altaveuConfig().maxGbEspai },
  };
  return NextResponse.json(body);
}
