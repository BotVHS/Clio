import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { ESTATS_PROPOSTA, esFaseAnalisi } from "@/lib/parlament-plens-ia";
import { PROPOSTA_INCLUDE, serialitzarProposta } from "@/lib/parlament-plens-ia-server";
import { potAnalitzarProposta, potVeureProposta } from "@/lib/parlament-plens-ia-access";

type Params = { params: { slug: string } };

/**
 * Propostes d'anàlisi IA (quarantena) de l'espai.
 *   GET ?estat=PENDENT&fase=SESSIO&sessioId=... → { items: PropostaResum[] } (només les de les sessions que l'usuari pot veure)
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.veure", "comissions.veure"]);
  if (!perm.ok) return perm.response;
  const sp = req.nextUrl.searchParams;
  const estat = sp.get("estat");
  const fase = sp.get("fase");
  const sessioId = sp.get("sessioId");
  const rows = await prisma.parlamentAnalisiProposta.findMany({
    where: {
      espaiId: perm.access.espai.id,
      ...(estat && (ESTATS_PROPOSTA as readonly string[]).includes(estat) ? { estat } : {}),
      ...(fase && esFaseAnalisi(fase) ? { fase } : {}),
      ...(sessioId ? { sessioId } : {}),
    },
    include: PROPOSTA_INCLUDE,
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const items = rows
    .filter((p) => potVeureProposta(perm.access, p.fase, p.sessio?.organCodi ?? null))
    .map((p) => ({ ...serialitzarProposta(p), potRevisar: potAnalitzarProposta(perm.access, p.fase, p.sessio?.organCodi ?? null) }));
  return NextResponse.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
}
