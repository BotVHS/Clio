import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { checkPermission } from "@/lib/api-permissions";

/**
 * GET /api/institucions/alertes?institucio=&regla=&severitat=&estat=&q=&cursor=&limit=&ordre=data|import|severitat
 * Feed d'alertes de totes les institucions (per defecte, sense les descartades).
 */
export async function GET(req: NextRequest) {
  const perm = await checkPermission("institucions", "VIEW");
  if (!perm.ok) return perm.response;
  const sp = new URL(req.url).searchParams;
  const llista = (k: string) => sp.getAll(k).flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean);
  const institucions = llista("institucio");
  const regles = llista("regla");
  const severitats = llista("severitat");
  const estats = llista("estat");
  const q = sp.get("q")?.trim();
  const limit = Math.min(Number(sp.get("limit")) || 30, 100);
  const cursor = sp.get("cursor");
  const ordre = sp.get("ordre") ?? "data";

  const where: Prisma.InstitucioAlertaWhereInput = {
    ...(institucions.length ? { diputacio: { slug: { in: institucions } } } : {}),
    ...(regles.length ? { regla: { in: regles } } : {}),
    ...(severitats.length ? { severitat: { in: severitats } } : {}),
    estat: estats.length ? { in: estats } : { not: "DESCARTADA" },
    ...(q ? { OR: [{ titol: { contains: q, mode: "insensitive" } }, { descripcio: { contains: q, mode: "insensitive" } }, { entitat: { contains: q, mode: "insensitive" } }] } : {}),
  };
  const orderBy: Prisma.InstitucioAlertaOrderByWithRelationInput[] =
    ordre === "import" ? [{ import: { sort: "desc", nulls: "last" } }, { id: "asc" }] : ordre === "creacio" ? [{ createdAt: "desc" }, { id: "asc" }] : [{ data: { sort: "desc", nulls: "last" } }, { id: "asc" }];
  const [items, total, perRegla, perSeveritat] = await Promise.all([
    prisma.institucioAlerta.findMany({
      where,
      orderBy,
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { diputacio: { select: { slug: true, nom: true, colorPrimari: true, tipus: true } } },
    }),
    prisma.institucioAlerta.count({ where }),
    prisma.institucioAlerta.groupBy({ by: ["regla"], where, _count: true }),
    prisma.institucioAlerta.groupBy({ by: ["severitat"], where, _count: true }),
  ]);
  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, -1) : items;
  return NextResponse.json({
    items: page,
    nextCursor: hasMore ? page[page.length - 1].id : null,
    total,
    facetes: {
      regla: Object.fromEntries(perRegla.map((r) => [r.regla, r._count])),
      severitat: Object.fromEntries(perSeveritat.map((r) => [r.severitat, r._count])),
    },
  });
}
