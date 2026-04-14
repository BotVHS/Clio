import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "No autenticat" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const periodicId = searchParams.get("periodicId");
  const categoria = searchParams.get("categoria");
  const cursor = searchParams.get("cursor");
  const limit = Math.min(parseInt(searchParams.get("limit") || "30", 10), 100);
  const q = searchParams.get("q")?.trim();

  const where: Record<string, unknown> = {};

  if (periodicId) where.periodicId = periodicId;

  if (categoria) {
    where.periodic = { categoria };
  }

  if (q) {
    where.OR = [
      { titol: { contains: q, mode: "insensitive" } },
      { resum: { contains: q, mode: "insensitive" } },
      { resumIA: { contains: q, mode: "insensitive" } },
      { temes: { hasSome: [q] } },
    ];
  }

  const noticies = await prisma.noticia.findMany({
    where,
    orderBy: { publicatAt: "desc" },
    take: limit + 1,
    cursor: cursor ? { id: cursor } : undefined,
    skip: cursor ? 1 : 0,
    select: {
      id: true,
      titol: true,
      resum: true,
      resumIA: true,
      url: true,
      autor: true,
      publicatAt: true,
      imatgeUrl: true,
      temes: true,
      processatIA: true,
      periodic: {
        select: { id: true, nom: true, url: true, categoria: true, zona: true },
      },
    },
  });

  const hasMore = noticies.length > limit;
  const items = hasMore ? noticies.slice(0, limit) : noticies;
  const nextCursor = hasMore ? items[items.length - 1]?.id : null;

  return NextResponse.json({ items, nextCursor, hasMore });
}
