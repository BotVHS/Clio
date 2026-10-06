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
  const anyParam = searchParams.get("any");

  const anysDisponibles = await prisma.diputacioRetribucio.findMany({
    where: { diputacioId: diputacio.id },
    distinct: ["any"],
    select: { any: true },
    orderBy: { any: "desc" },
  });
  const anys = anysDisponibles.map((a) => a.any);
  const any = anyParam ? Number(anyParam) : anys[0];

  const items = any
    ? await prisma.diputacioRetribucio.findMany({
        where: { diputacioId: diputacio.id, any },
        orderBy: { importAnualBrut: "desc" },
      })
    : [];

  // Comparació amb l'any anterior (mateix nom)
  const anterior = any
    ? await prisma.diputacioRetribucio.findMany({ where: { diputacioId: diputacio.id, any: any - 1 }, select: { nom: true, importAnualBrut: true } })
    : [];
  const perNom = new Map(anterior.map((a) => [a.nom.toLowerCase(), a.importAnualBrut === null ? null : Number(a.importAnualBrut)]));
  const ambVariacio = items.map((i) => ({ ...i, importAnyAnterior: perNom.get(i.nom.toLowerCase()) ?? null }));

  return NextResponse.json({ items: ambVariacio, anys, anySeleccionat: any ?? null });
}
