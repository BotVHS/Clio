import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { searchParams } = new URL(req.url);
  const territori = searchParams.get("territori");

  const comarques = await prisma.comarca.findMany({
    where: territori ? { territori: territori as never } : undefined,
    include: {
      sinonims: { select: { id: true, nom: true } },
      _count: { select: { municipis: true } },
    },
    orderBy: { nom: "asc" },
  });

  return NextResponse.json(comarques);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  const body = await req.json();
  const { nom, territori } = body;
  if (!nom || !territori) return errorResponse("nom i territori obligatoris", "VALIDATION_ERROR", 400);

  const comarca = await prisma.comarca.create({ data: { nom, territori } });
  return NextResponse.json(comarca, { status: 201 });
}
