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

  const anysDisponibles = await prisma.diputacioPressupost.findMany({
    where: { diputacioId: diputacio.id },
    distinct: ["anyExercici"],
    select: { anyExercici: true },
    orderBy: { anyExercici: "desc" },
  });
  const anys = anysDisponibles.map((a) => a.anyExercici);
  const anyExercici = anyParam ? Number(anyParam) : anys[0];

  const items = anyExercici
    ? await prisma.diputacioPressupost.findMany({
        where: { diputacioId: diputacio.id, anyExercici },
        orderBy: { import: "desc" },
      })
    : [];

  return NextResponse.json({ items, anys, anySeleccionat: anyExercici ?? null });
}
