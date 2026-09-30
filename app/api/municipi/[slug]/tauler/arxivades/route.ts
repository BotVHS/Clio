import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { TASCA_SELECT, tascaDTO } from "@/lib/municipi-tauler-db";

/** GET /api/municipi/[slug]/tauler/arxivades?q= — targetes arxivades (les 100 més recents). */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "tauler", "VIEW");
  if (!perm.ok) return perm.response;

  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  const numero = /^\d{1,7}$/.test(q.replace(/^[a-z]{2,6}-?/i, "")) ? Number(q.replace(/^[a-z]{2,6}-?/i, "")) : null;
  const tasques = await prisma.municipiTasca.findMany({
    where: {
      espaiId: perm.access.espai.id,
      arxivadaAt: { not: null },
      ...(q && { OR: [{ titol: { contains: q, mode: "insensitive" as const } }, ...(numero !== null ? [{ numero }] : [])] }),
    },
    select: TASCA_SELECT,
    orderBy: { arxivadaAt: "desc" },
    take: 100,
  });
  return NextResponse.json(tasques.map(tascaDTO));
}
