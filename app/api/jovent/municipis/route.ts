import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const { searchParams } = new URL(req.url);
    const comarcaId = searchParams.get("comarcaId");
    const q         = searchParams.get("q");

    // Validate comarcaId is a non-empty string if provided
    if (comarcaId !== null && comarcaId.trim().length === 0) {
      return errorResponse("comarcaId no vàlid", "VALIDATION_ERROR", 400);
    }
    // Limit query string length to prevent abuse
    if (q !== null && q.length > 100) {
      return errorResponse("Paràmetre de cerca massa llarg", "VALIDATION_ERROR", 400);
    }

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
  } catch (error) {
    console.error("[municipis] GET error", error);
    return errorResponse("Error obtenint municipis", "FETCH_ERROR", 500);
  }
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  try {
    const body = await req.json();
    const { nom, comarcaId } = body as { nom?: unknown; comarcaId?: unknown };

    if (!nom || typeof nom !== "string" || nom.trim().length === 0) {
      return errorResponse("nom obligatori", "VALIDATION_ERROR", 400);
    }
    if (!comarcaId || typeof comarcaId !== "string" || comarcaId.trim().length === 0) {
      return errorResponse("comarcaId obligatori", "VALIDATION_ERROR", 400);
    }
    if (nom.trim().length > 100) {
      return errorResponse("nom massa llarg (màxim 100 caràcters)", "VALIDATION_ERROR", 400);
    }

    // Verify comarca exists
    const comarcaExists = await prisma.comarca.findUnique({ where: { id: comarcaId.trim() } });
    if (!comarcaExists) {
      return errorResponse("Comarca no trobada", "NOT_FOUND", 404);
    }

    const municipi = await prisma.municipi.create({
      data: { nom: nom.trim(), comarcaId: comarcaId.trim() },
    });
    return NextResponse.json(municipi, { status: 201 });
  } catch (error) {
    console.error("[municipis] POST error", error);
    return errorResponse("Error creant municipi", "CREATE_ERROR", 500);
  }
}
