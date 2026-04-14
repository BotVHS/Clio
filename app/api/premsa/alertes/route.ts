import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "No autenticat" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const noLlegides = searchParams.get("noLlegides") === "1";
  const cursor = searchParams.get("cursor");
  const limit = Math.min(parseInt(searchParams.get("limit") || "20", 10), 100);

  const where: Record<string, unknown> = { userId: session.user.id };
  if (noLlegides) where.llegida = false;

  const alertes = await prisma.alertaNoticia.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: limit + 1,
    cursor: cursor ? { id: cursor } : undefined,
    skip: cursor ? 1 : 0,
    select: {
      id: true,
      llegida: true,
      createdAt: true,
      terme: { select: { id: true, terme: true } },
      noticia: {
        select: {
          id: true,
          titol: true,
          resum: true,
          resumIA: true,
          url: true,
          publicatAt: true,
          imatgeUrl: true,
          temes: true,
          periodic: { select: { id: true, nom: true, url: true } },
        },
      },
    },
  });

  const hasMore = alertes.length > limit;
  const items = hasMore ? alertes.slice(0, limit) : alertes;
  const nextCursor = hasMore ? items[items.length - 1]?.id : null;

  // Compte d'alertes no llegides
  const noLlegideCount = await prisma.alertaNoticia.count({
    where: { userId: session.user.id, llegida: false },
  });

  return NextResponse.json({ items, nextCursor, hasMore, noLlegideCount });
}
