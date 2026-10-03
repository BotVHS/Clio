import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { parseFiltresDecrets, whereFiltresDecrets } from "@/lib/municipi-decrets-filtres";

/**
 * GET ?cursor&limit&q&categoria=A,B&iaEstat=&alerta=1&rellevanciaMin=&desde=&fins=
 * La cerca `q` (títol, número, resum, etiquetes) també la fa servir el selector
 * de decrets de les targetes del tauler.
 */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "VIEW");
  if (!perm.ok) return perm.response;

  const { searchParams } = new URL(req.url);
  const cursor = searchParams.get("cursor");
  const limit = Math.min(parseInt(searchParams.get("limit") || "20", 10) || 20, 50);
  const filtres = parseFiltresDecrets(searchParams);
  const and = whereFiltresDecrets(filtres);
  const where = { espaiId: perm.access.espai.id, ...(and.length && { AND: and }) };

  const [items, total] = await Promise.all([
    prisma.municipiDecret.findMany({
      where,
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: [{ data: "desc" }, { id: "desc" }],
      select: {
        id: true,
        titol: true,
        numero: true,
        data: true,
        ajuntament: true,
        alcalde: true,
        resum: true,
        tags: true,
        temesPrincipals: true,
        fitxerNom: true,
        processedAt: true,
        embeddingAt: true,
        analisiAt: true,
        createdAt: true,
        iaEstat: true,
        iaAt: true,
        categoria: true,
        importTotal: true,
        rellevancia: true,
        numAlertes: true,
      },
    }),
    // Només a la primera pàgina (el recompte no canvia en paginar)
    cursor ? Promise.resolve(null) : prisma.municipiDecret.count({ where }),
  ]);

  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, -1) : items;
  const nextCursor = hasMore ? page[page.length - 1].id : null;

  return NextResponse.json({ items: page, nextCursor, total });
}
