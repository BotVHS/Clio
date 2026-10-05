import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { TASCA_SELECT, tascaDTO } from "@/lib/parlament-espai-tauler-db";

/** GET /api/parlament/espais/[slug]/tauler/arxivades?q= — targetes arxivades (les 100 més recents). */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireParlamentApi(params.slug, "tauler", "VIEW");
  if (!perm.ok) return perm.response;

  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  // Clau com al tauler (coincideixCerca): "RIP-12", "rip 12", "#12" o "12"
  const clau = q.match(/^(?:[a-z]{2,6}\s*-?\s*|#)?(\d{1,7})$/i);
  const numero = clau ? Number(clau[1]) : null;
  const tasques = await prisma.parlamentTasca.findMany({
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
