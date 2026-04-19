import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";

// POST /api/jovent/sinonims — crea un sinònim de comarca o municipi
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const responsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
  if (!responsable && session.user.role !== "ADMIN") {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  const body = await req.json();
  const { tipus, nom, targetId } = body as { tipus: "comarca" | "municipi"; nom: string; targetId: string };

  if (!tipus || !nom || !targetId) {
    return errorResponse("tipus, nom i targetId obligatoris", "VALIDATION_ERROR", 400);
  }

  if (tipus === "comarca") {
    const result = await prisma.comarcaSinonim.upsert({
      where: { nom },
      update: { comarcaId: targetId },
      create: { nom, comarcaId: targetId },
    });
    return NextResponse.json(result);
  } else {
    const result = await prisma.municipiSinonim.upsert({
      where: { nom },
      update: { municipiId: targetId },
      create: { nom, municipiId: targetId },
    });
    return NextResponse.json(result);
  }
}

// DELETE /api/jovent/sinonims — elimina un sinònim
export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  const body = await req.json();
  const { tipus, id } = body as { tipus: "comarca" | "municipi"; id: string };

  if (tipus === "comarca") {
    await prisma.comarcaSinonim.delete({ where: { id } });
  } else {
    await prisma.municipiSinonim.delete({ where: { id } });
  }

  return NextResponse.json({ ok: true });
}

// GET /api/jovent/sinonims — llista tots els sinònims
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const [comarcaSinonims, municipiSinonims] = await Promise.all([
    prisma.comarcaSinonim.findMany({ include: { comarca: { select: { id: true, nom: true } } }, orderBy: { nom: "asc" } }),
    prisma.municipiSinonim.findMany({ include: { municipi: { select: { id: true, nom: true, comarca: { select: { nom: true } } } } }, orderBy: { nom: "asc" } }),
  ]);

  return NextResponse.json({ comarcaSinonims, municipiSinonims });
}
