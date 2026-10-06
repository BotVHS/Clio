import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";

/** GET ?q=&organ=&tipusDocument=ACTA|ORDRE_DIA&cursor=&limit= */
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
  const where: Prisma.DiputacioActaWhereInput = {
    diputacioId: diputacio.id,
    ...(sp.get("organ") ? { organ: sp.get("organ")! } : {}),
    ...(sp.get("tipusDocument") ? { tipusDocument: sp.get("tipusDocument")! } : {}),
    ...(q ? { OR: [{ titol: { contains: q, mode: "insensitive" } }, { textExtret: { contains: q, mode: "insensitive" } }, { resum: { contains: q, mode: "insensitive" } }] } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.diputacioActa.findMany({
      where,
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: [{ data: "desc" }, { id: "asc" }],
      select: { id: true, organ: true, titol: true, data: true, pdfUrl: true, paginaUrl: true, resum: true, tipusDocument: true, iaAt: true, textError: true, textExtret: false },
    }),
    prisma.diputacioActa.count({ where }),
  ]);

  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, -1) : items;
  return NextResponse.json({ items: page, nextCursor: hasMore ? page[page.length - 1].id : null, total });
}
