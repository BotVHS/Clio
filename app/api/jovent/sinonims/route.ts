import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";

const TIPUS_VALID = ["comarca", "municipi"] as const;
type TipusSinonim = typeof TIPUS_VALID[number];

// POST /api/jovent/sinonims — crea un sinònim de comarca o municipi
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const responsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
    if (!responsable && session.user.role !== "ADMIN") {
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    const body = await req.json();
    const { tipus, nom, targetId } = body as { tipus?: unknown; nom?: unknown; targetId?: unknown };

    if (!tipus || !TIPUS_VALID.includes(tipus as TipusSinonim)) {
      return errorResponse("tipus ha de ser 'comarca' o 'municipi'", "VALIDATION_ERROR", 400);
    }
    if (!nom || typeof nom !== "string" || nom.trim().length === 0) {
      return errorResponse("nom obligatori", "VALIDATION_ERROR", 400);
    }
    if (!targetId || typeof targetId !== "string" || targetId.trim().length === 0) {
      return errorResponse("targetId obligatori", "VALIDATION_ERROR", 400);
    }
    if (nom.trim().length > 150) {
      return errorResponse("nom massa llarg (màxim 150 caràcters)", "VALIDATION_ERROR", 400);
    }

    const nomTrim = nom.trim();
    const targetIdTrim = targetId.trim();

    if (tipus === "comarca") {
      const comarcaExists = await prisma.comarca.findUnique({ where: { id: targetIdTrim } });
      if (!comarcaExists) return errorResponse("Comarca no trobada", "NOT_FOUND", 404);

      const result = await prisma.comarcaSinonim.upsert({
        where: { nom: nomTrim },
        update: { comarcaId: targetIdTrim },
        create: { nom: nomTrim, comarcaId: targetIdTrim },
      });
      return NextResponse.json(result);
    } else {
      const municipiExists = await prisma.municipi.findUnique({ where: { id: targetIdTrim } });
      if (!municipiExists) return errorResponse("Municipi no trobat", "NOT_FOUND", 404);

      const result = await prisma.municipiSinonim.upsert({
        where: { nom: nomTrim },
        update: { municipiId: targetIdTrim },
        create: { nom: nomTrim, municipiId: targetIdTrim },
      });
      return NextResponse.json(result);
    }
  } catch (error) {
    console.error("[sinonims] POST error", error);
    return errorResponse("Error creant sinònim", "CREATE_ERROR", 500);
  }
}

// DELETE /api/jovent/sinonims — elimina un sinònim
export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  try {
    const body = await req.json();
    const { tipus, id } = body as { tipus?: unknown; id?: unknown };

    if (!tipus || !TIPUS_VALID.includes(tipus as TipusSinonim)) {
      return errorResponse("tipus ha de ser 'comarca' o 'municipi'", "VALIDATION_ERROR", 400);
    }
    if (!id || typeof id !== "string" || id.trim().length === 0) {
      return errorResponse("id obligatori", "VALIDATION_ERROR", 400);
    }

    if (tipus === "comarca") {
      await prisma.comarcaSinonim.delete({ where: { id: id.trim() } });
    } else {
      await prisma.municipiSinonim.delete({ where: { id: id.trim() } });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[sinonims] DELETE error", error);
    return errorResponse("Error eliminant sinònim", "DELETE_ERROR", 500);
  }
}

// GET /api/jovent/sinonims — llista tots els sinònims
export async function GET(_req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const [comarcaSinonims, municipiSinonims] = await Promise.all([
      prisma.comarcaSinonim.findMany({
        include: { comarca: { select: { id: true, nom: true } } },
        orderBy: { nom: "asc" },
      }),
      prisma.municipiSinonim.findMany({
        include: { municipi: { select: { id: true, nom: true, comarca: { select: { nom: true } } } } },
        orderBy: { nom: "asc" },
      }),
    ]);

    return NextResponse.json({ comarcaSinonims, municipiSinonims });
  } catch (error) {
    console.error("[sinonims] GET error", error);
    return errorResponse("Error obtenint sinònims", "FETCH_ERROR", 500);
  }
}
