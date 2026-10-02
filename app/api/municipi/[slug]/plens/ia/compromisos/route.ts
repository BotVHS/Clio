import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { COMPROMIS_INCLUDE, serialitzarCompromis } from "@/lib/municipi-plens-ia-server";
import { ESTAT_COMPROMIS } from "@/lib/municipi-plens-ia";

export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  const sp = req.nextUrl.searchParams;
  const estat = sp.get("estat");
  const pleId = sp.get("pleId");
  const items = await prisma.municipiCompromis.findMany({
    where: {
      espaiId: perm.access.espai.id,
      ...(estat && (ESTAT_COMPROMIS as readonly string[]).includes(estat) ? { estat } : {}),
      ...(pleId ? { pleId } : {}),
    },
    include: COMPROMIS_INCLUDE,
    orderBy: { numero: "desc" },
    take: 1000,
  });
  return NextResponse.json({ items: items.map(serialitzarCompromis) });
}
