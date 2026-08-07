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
  const limit = Math.min(parseInt(searchParams.get("limit") || "25", 10) || 25, 100);

  const items = await prisma.diputacioActa.findMany({
    where: { diputacioId: diputacio.id },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    orderBy: { data: "desc" },
    select: { id: true, organ: true, titol: true, data: true, pdfUrl: true, resum: true },
  });

  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, -1) : items;
  const nextCursor = hasMore ? page[page.length - 1].id : null;

  return NextResponse.json({ items: page, nextCursor });
}
