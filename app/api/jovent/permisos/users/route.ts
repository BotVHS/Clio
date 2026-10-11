import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";

// GET /api/jovent/permisos/users — llista d'usuaris disponibles per assignar rol Jovent
export async function GET(_req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const myResponsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
  const isAdmin = session.user.role === "ADMIN";
  const isAssessorGeneral = myResponsable?.rol === "ASSESSOR_GENERAL";
  if (!isAdmin && !isAssessorGeneral) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const users = await prisma.user.findMany({
    where: { active: true, municipiOnly: false },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      joventResponsable: { select: { id: true, rol: true, territori: true } },
    },
    orderBy: { name: "asc" },
    take: 500,
  });

  return NextResponse.json(users);
}
