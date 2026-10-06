import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { ESTAT_COMPROMIS } from "@/lib/parlament-plens-ia";
import { COMPROMIS_INCLUDE, serialitzarCompromis } from "@/lib/parlament-plens-ia-server";
import { potAnalitzarSessio, potVeureSessio } from "@/lib/parlament-plens-ia-access";

type Params = { params: { slug: string } };

/** Compromisos del Govern detectats a les sessions. GET ?estat=&sessioId= → { items: Compromis[] } */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.veure", "comissions.veure"]);
  if (!perm.ok) return perm.response;
  const estat = req.nextUrl.searchParams.get("estat");
  const sessioId = req.nextUrl.searchParams.get("sessioId");
  const rows = await prisma.parlamentCompromis.findMany({
    where: {
      espaiId: perm.access.espai.id,
      ...(estat && (ESTAT_COMPROMIS as readonly string[]).includes(estat) ? { estat } : {}),
      ...(sessioId ? { sessioId } : {}),
    },
    include: COMPROMIS_INCLUDE,
    orderBy: { numero: "desc" },
    take: 1000,
  });
  const items = rows
    .filter((c) => potVeureSessio(perm.access, c.sessio.organCodi))
    .map((c) => ({ ...serialitzarCompromis(c), potEditar: potAnalitzarSessio(perm.access, c.sessio.organCodi) }));
  return NextResponse.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
}
