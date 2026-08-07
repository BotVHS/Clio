import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;

  const { slug } = await params;
  const diputacio = await prisma.diputacio.findUnique({ where: { slug } });
  if (!diputacio) return errorResponse("Diputació no trobada", "NOT_FOUND", 404);

  const { searchParams } = new URL(req.url);
  const cursor = searchParams.get("cursor");
  const q = searchParams.get("q");
  const limit = Math.min(parseInt(searchParams.get("limit") || "25", 10) || 25, 100);

  const items = await prisma.diputacioLicitacio.findMany({
    where: {
      diputacioId: diputacio.id,
      ...(q
        ? {
            OR: [
              { objecte: { contains: q, mode: "insensitive" } },
              { adjudicatari: { contains: q, mode: "insensitive" } },
              { expedient: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    orderBy: [{ dataAdjudicacio: "desc" }, { dataPublicacio: "desc" }],
  });

  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, -1) : items;
  const nextCursor = hasMore ? page[page.length - 1].id : null;

  return NextResponse.json({ items: page, nextCursor });
}
