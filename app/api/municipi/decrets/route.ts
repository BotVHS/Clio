import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";

export async function GET(req: NextRequest) {
  const perm = await checkPermission("municipi", "VIEW");
  if (!perm.ok) return perm.response;

  const { searchParams } = new URL(req.url);
  const cursor = searchParams.get("cursor");
  const limit = Math.min(parseInt(searchParams.get("limit") || "20", 10) || 20, 50);

  const items = await prisma.municipiDecret.findMany({
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    orderBy: { data: "desc" },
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
    },
  });

  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, -1) : items;
  const nextCursor = hasMore ? page[page.length - 1].id : null;

  return NextResponse.json({ items: page, nextCursor });
}
