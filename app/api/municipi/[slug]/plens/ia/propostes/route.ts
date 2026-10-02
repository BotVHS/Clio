import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { potRevisarAnalisis } from "@/lib/municipi-plens-ia-access";
import { PROPOSTA_INCLUDE, serialitzarProposta } from "@/lib/municipi-plens-ia-server";
import { ESTATS_PROPOSTA, FASES_ANALISI } from "@/lib/municipi-plens-ia";

/** Propostes d'anàlisi IA (quarantena i historial). */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  const sp = req.nextUrl.searchParams;
  const estat = sp.get("estat");
  const fase = sp.get("fase");
  const pleId = sp.get("pleId");
  const items = await prisma.municipiAnalisiProposta.findMany({
    where: {
      espaiId: perm.access.espai.id,
      ...(estat && (ESTATS_PROPOSTA as readonly string[]).includes(estat) ? { estat } : {}),
      ...(fase && (FASES_ANALISI as readonly string[]).includes(fase) ? { fase } : {}),
      ...(pleId ? { pleId } : {}),
    },
    include: PROPOSTA_INCLUDE,
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  return NextResponse.json({ items: items.map(serialitzarProposta), potRevisar: potRevisarAnalisis(perm.access) });
}
