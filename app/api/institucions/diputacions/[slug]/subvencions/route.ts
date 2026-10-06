import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";

/** GET ?q=&beneficiari=&any=&importMin=&ordre=data|import&id=&cursor=&limit= */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;
  const { slug } = await params;
  const dip = await prisma.diputacio.findUnique({ where: { slug } });
  if (!dip) return errorResponse("Institució no trobada", "NOT_FOUND", 404);

  const sp = new URL(req.url).searchParams;
  const q = sp.get("q")?.trim();
  const limit = Math.min(parseInt(sp.get("limit") || "25", 10) || 25, 100);
  const cursor = sp.get("cursor");
  const any = Number(sp.get("any")) || null;
  const importMin = Number(sp.get("importMin")) || null;
  const where: Prisma.DiputacioSubvencioWhereInput = {
    diputacioId: dip.id,
    ...(sp.get("id") ? { id: sp.get("id")! } : {}),
    ...(q ? { OR: [{ convocatoria: { contains: q, mode: "insensitive" } }, { objecte: { contains: q, mode: "insensitive" } }, { beneficiari: { contains: q, mode: "insensitive" } }, { nifBeneficiari: { contains: q, mode: "insensitive" } }, { finalitat: { contains: q, mode: "insensitive" } }] } : {}),
    ...(sp.get("beneficiari") ? { beneficiari: sp.get("beneficiari")! } : {}),
    ...(any ? { any } : {}),
    ...(importMin ? { import: { gte: importMin } } : {}),
  };
  const orderBy: Prisma.DiputacioSubvencioOrderByWithRelationInput[] =
    sp.get("ordre") === "import" ? [{ import: { sort: "desc", nulls: "last" } }, { id: "asc" }] : [{ dataConcessio: { sort: "desc", nulls: "last" } }, { id: "asc" }];
  const [items, total, suma, anys] = await Promise.all([
    prisma.diputacioSubvencio.findMany({ where, orderBy, take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {})}),
    prisma.diputacioSubvencio.count({ where }),
    prisma.diputacioSubvencio.aggregate({ where, _sum: { import: true } }),
    prisma.diputacioSubvencio.groupBy({ by: ["any"], where: { diputacioId: dip.id, any: { not: null } }, _sum: { import: true }, _count: true, orderBy: { any: "desc" } }),
  ]);
  const hasMore = items.length > limit;
  const page = (hasMore ? items.slice(0, -1) : items).map(({ raw: _raw, ...r }) => r);
  return NextResponse.json({
    items: page,
    nextCursor: hasMore ? page[page.length - 1].id : null,
    total,
    importTotal: Number(suma._sum.import ?? 0),
    anys: anys.map((a) => ({ any: a.any, import: Number(a._sum.import ?? 0), n: a._count })),
  });
}
