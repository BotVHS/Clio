import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";

/**
 * GET ?q=&font=PSCP|RPC&procediment=&tipusContracte=&adjudicatari=&any=&importMin=&importMax=
 *     &nomesAdjudicats=1&unaOferta=1&ordre=data|import&id=&cursor=&limit=
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;

  const { slug } = await params;
  const diputacio = await prisma.diputacio.findUnique({ where: { slug } });
  if (!diputacio) return errorResponse("Institució no trobada", "NOT_FOUND", 404);

  const sp = new URL(req.url).searchParams;
  const cursor = sp.get("cursor");
  const q = sp.get("q")?.trim();
  const limit = Math.min(parseInt(sp.get("limit") || "25", 10) || 25, 100);
  const any = Number(sp.get("any")) || null;
  const num = (k: string) => (sp.get(k) && Number.isFinite(Number(sp.get(k))) ? Number(sp.get(k)) : null);
  const importMin = num("importMin");
  const importMax = num("importMax");
  const id = sp.get("id");

  const where: Prisma.DiputacioLicitacioWhereInput = {
    diputacioId: diputacio.id,
    ...(id ? { id } : {}),
    ...(q
      ? { OR: [{ objecte: { contains: q, mode: "insensitive" } }, { adjudicatari: { contains: q, mode: "insensitive" } }, { expedient: { contains: q, mode: "insensitive" } }, { nifAdjudicatari: { contains: q, mode: "insensitive" } }] }
      : {}),
    ...(sp.get("font") ? { font: sp.get("font")! } : {}),
    ...(sp.get("procediment") ? { procediment: sp.get("procediment")! } : {}),
    ...(sp.get("tipusContracte") ? { tipusContracte: sp.get("tipusContracte")! } : {}),
    ...(sp.get("adjudicatari") ? { adjudicatari: sp.get("adjudicatari")! } : {}),
    ...(sp.get("estat") ? { estat: sp.get("estat")! } : {}),
    ...(any ? { dataAdjudicacio: { gte: new Date(Date.UTC(any, 0, 1)), lt: new Date(Date.UTC(any + 1, 0, 1)) } } : {}),
    ...(importMin !== null || importMax !== null ? { importAdjudicacio: { ...(importMin !== null ? { gte: importMin } : {}), ...(importMax !== null ? { lte: importMax } : {}) } } : {}),
    ...(sp.get("unaOferta") === "1" ? { ofertesRebudes: 1 } : {}),
  };
  const orderBy: Prisma.DiputacioLicitacioOrderByWithRelationInput[] =
    sp.get("ordre") === "import"
      ? [{ importAdjudicacio: { sort: "desc", nulls: "last" } }, { id: "asc" }]
      : [{ dataAdjudicacio: { sort: "desc", nulls: "last" } }, { dataPublicacio: { sort: "desc", nulls: "last" } }, { id: "asc" }];

  const [items, total, suma, procediments, tipus] = await Promise.all([
    prisma.diputacioLicitacio.findMany({
      where, take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), orderBy,
      select: {
        id: true, expedient: true, objecte: true, adjudicatari: true, nifAdjudicatari: true, importAdjudicacio: true, importSenseIva: true, pressupostLicitacio: true,
        dataPublicacio: true, dataAdjudicacio: true, estat: true, url: true, font: true, organ: true, procediment: true, tipusContracte: true, ofertesRebudes: true, codiCpv: true, lot: true, durada: true,
      },
    }),
    prisma.diputacioLicitacio.count({ where }),
    prisma.diputacioLicitacio.aggregate({ where, _sum: { importAdjudicacio: true } }),
    prisma.diputacioLicitacio.groupBy({ by: ["procediment"], where: { diputacioId: diputacio.id }, _count: true, orderBy: { _count: { procediment: "desc" } }, take: 20 }),
    prisma.diputacioLicitacio.groupBy({ by: ["tipusContracte"], where: { diputacioId: diputacio.id }, _count: true, orderBy: { _count: { tipusContracte: "desc" } }, take: 20 }),
  ]);

  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, -1) : items;
  return NextResponse.json({
    items: page,
    nextCursor: hasMore ? page[page.length - 1].id : null,
    total,
    importTotal: Number(suma._sum.importAdjudicacio ?? 0),
    opcions: { procediments: procediments.map((p) => p.procediment).filter(Boolean), tipus: tipus.map((t) => t.tipusContracte).filter(Boolean) },
  });
}
