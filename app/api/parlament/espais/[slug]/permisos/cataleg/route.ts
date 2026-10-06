import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireParlamentEntrada } from "@/lib/parlament-espai-access";
import { COLORS_ROL, NIVELL_INFO, PERMISOS_CATALEG, PLANTILLES_ROL, type CatalegResponse } from "@/lib/parlament-permisos-contracte";

type Params = { params: { slug: string } };

/**
 * GET /api/parlament/espais/[slug]/permisos/cataleg — catàleg de permisos,
 * plantilles de rol i valors possibles dels àmbits (òrgans i tipologies de l'espai).
 * Qualsevol que pugui entrar a l'espai.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentEntrada(params.slug);
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const [organs, tipologies] = await Promise.all([
    prisma.parlamentOrgan.findMany({
      where: { espaiId },
      select: { codi: true, nom: true, sigla: true, tipus: true, legislatura: true },
      orderBy: [{ legislatura: "desc" }, { nom: "asc" }],
    }),
    prisma.parlamentIniciativa.groupBy({ by: ["tipologia", "tipologiaNom"], where: { espaiId }, orderBy: { tipologia: "asc" } }),
  ]);
  const vistos = new Set<string>();
  const body: CatalegResponse = {
    versio: 2,
    cataleg: PERMISOS_CATALEG,
    nivells: NIVELL_INFO,
    plantilles: PLANTILLES_ROL,
    colors: COLORS_ROL,
    organs: organs
      .filter((o) => (vistos.has(o.codi) ? false : (vistos.add(o.codi), true)))
      .map((o) => ({ codi: o.codi, nom: o.nom, sigla: o.sigla, tipus: o.tipus })),
    tipologies: Array.from(new Map(tipologies.map((t) => [t.tipologia, t.tipologiaNom ?? null])).entries()).map(([codi, nom]) => ({ codi, nom })),
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, max-age=60" } });
}
