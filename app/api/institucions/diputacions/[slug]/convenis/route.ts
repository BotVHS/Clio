import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";

/** GET ?q=&vigent=1&id=&cursor=&limit= */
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
  const where: Prisma.DiputacioConveniWhereInput = {
    diputacioId: dip.id,
    ...(sp.get("id") ? { id: sp.get("id")! } : {}),
    ...(q ? { OR: [{ titol: { contains: q, mode: "insensitive" } }, { objecte: { contains: q, mode: "insensitive" } }, { signants: { contains: q, mode: "insensitive" } }] } : {}),
    ...(sp.get("vigent") === "1" ? { vigent: true } : {}),
  };
  const [items, total, suma] = await Promise.all([
    prisma.diputacioConveni.findMany({ where, orderBy: [{ dataSignatura: { sort: "desc", nulls: "last" } }, { id: "asc" }], take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {})}),
    prisma.diputacioConveni.count({ where }),
    prisma.diputacioConveni.aggregate({ where, _sum: { aportacio: true } }),
  ]);
  const hasMore = items.length > limit;
  const page = (hasMore ? items.slice(0, -1) : items).map(({ raw: _raw, ...r }) => r);
  return NextResponse.json({ items: page, nextCursor: hasMore ? page[page.length - 1].id : null, total, aportacioTotal: Number(suma._sum.aportacio ?? 0) });
}
