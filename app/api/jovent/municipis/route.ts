import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { searchParams } = new URL(req.url);
  const comarcaId = searchParams.get("comarcaId");
  const q         = searchParams.get("q");

  const municipis = await prisma.municipi.findMany({
    where: {
      ...(comarcaId ? { comarcaId } : {}),
      ...(q ? { nom: { contains: q, mode: "insensitive" } } : {}),
    },
    include: {
      comarca: { select: { id: true, nom: true, territori: true } },
      sinonims: { select: { id: true, nom: true } },
    },
    orderBy: { nom: "asc" },
    take: 100,
  });

  return NextResponse.json(municipis);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  const body = await req.json();
  const { nom, comarcaId } = body;
  if (!nom || !comarcaId) return errorResponse("nom i comarcaId obligatoris", "VALIDATION_ERROR", 400);

  const municipi = await prisma.municipi.create({ data: { nom, comarcaId } });
  return NextResponse.json(municipi, { status: 201 });
}
