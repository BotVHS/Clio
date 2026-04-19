import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { TerritoriJovent } from "@prisma/client";

const VALID_TERRITORIS = Object.values(TerritoriJovent);

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const { searchParams } = new URL(req.url);
    const territori = searchParams.get("territori");

    if (territori && !VALID_TERRITORIS.includes(territori as TerritoriJovent)) {
      return errorResponse("Territori no vàlid", "VALIDATION_ERROR", 400);
    }

    const comarques = await prisma.comarca.findMany({
      where: territori ? { territori: territori as TerritoriJovent } : undefined,
      include: {
        sinonims: { select: { id: true, nom: true } },
        _count: { select: { municipis: true } },
      },
      orderBy: { nom: "asc" },
    });

    return NextResponse.json(comarques);
  } catch (error) {
    console.error("[comarques] GET error", error);
    return errorResponse("Error obtenint comarques", "FETCH_ERROR", 500);
  }
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  try {
    const body = await req.json();
    const { nom, territori } = body as { nom?: unknown; territori?: unknown };

    if (!nom || typeof nom !== "string" || nom.trim().length === 0) {
      return errorResponse("nom obligatori", "VALIDATION_ERROR", 400);
    }
    if (!territori || !VALID_TERRITORIS.includes(territori as TerritoriJovent)) {
      return errorResponse(`territori ha de ser un de: ${VALID_TERRITORIS.join(", ")}`, "VALIDATION_ERROR", 400);
    }
    if (nom.trim().length > 100) {
      return errorResponse("nom massa llarg (màxim 100 caràcters)", "VALIDATION_ERROR", 400);
    }

    const comarca = await prisma.comarca.create({
      data: { nom: nom.trim(), territori: territori as TerritoriJovent },
    });
    return NextResponse.json(comarca, { status: 201 });
  } catch (error) {
    console.error("[comarques] POST error", error);
    return errorResponse("Error creant comarca", "CREATE_ERROR", 500);
  }
}
