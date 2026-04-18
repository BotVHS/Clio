import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";

// POST /api/jovent/militants/[id]/notes
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;

  try {
    const responsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
    if (!responsable && session.user.role !== "ADMIN") {
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    const militant = await prisma.militantJove.findUnique({ where: { id } });
    if (!militant) return errorResponse("Militant no trobat", "NOT_FOUND", 404);

    // Territorial scope check
    if (responsable?.rol === "CAP_TERRITORIAL" && responsable.territori !== militant.territori) {
      return errorResponse("No autoritzat per a aquest territori", "FORBIDDEN", 403);
    }

    const { text, sensitiva = false } = await req.json();
    if (!text?.trim()) return errorResponse("El text de la nota és obligatori", "VALIDATION_ERROR", 400);
    if (text.trim().length > 5000) return errorResponse("La nota no pot superar els 5 000 caràcters", "VALIDATION_ERROR", 400);

    const nota = await prisma.joventNota.create({
      data: {
        militantId: id,
        autorId:    session.user.id,
        autorNom:   session.user.name ?? "Sistema",
        autorRol:   responsable?.rol === "CAP_TERRITORIAL" ? "Cap territorial" : "Assessor general",
        text:       text.trim(),
        sensitiva:  Boolean(sensitiva),
      },
    });

    return NextResponse.json(nota, { status: 201 });
  } catch (error) {
    logger.error({ error }, "Error creating nota jovent");
    return errorResponse("Error creant nota", "CREATE_ERROR", 500);
  }
}
