import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireMunicipiApi } from "@/lib/municipi-access";

export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "VIEW");
  if (!perm.ok) return perm.response;

  const { searchParams } = new URL(req.url);
  const cursor = searchParams.get("cursor");
  const limit = Math.min(parseInt(searchParams.get("limit") || "20", 10) || 20, 50);

  const items = await prisma.municipiDecret.findMany({
    where: { espaiId: perm.access.espai.id },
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
