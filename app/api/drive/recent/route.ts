// GET /api/drive/recent — últims 20 fitxers modificats
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";

export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const userId = session.user.id;

  // Tant per admins com per usuaris normals: fitxers propis + espai comú.
  // Els admins NO haurien de veure fitxers privats d'altres usuaris a "Recent".
  const where = {
    eliminat: false,
    tipus: "FITXER" as const,
    OR: [{ ownerId: userId }, { esCompartit: true }],
  };

  const nodes = await prisma.driveNode.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    take: 20,
    select: {
      id: true, nom: true, tipus: true, mimetype: true, mida: true,
      thumbPath: true, updatedAt: true, esCompartit: true,
      estelat: true, processatIA: true, resumIA: true,
      tags: true, paraulesClauIA: true, color: true,
    },
  });

  return Response.json(nodes.map((n) => ({ ...n, mida: n.mida?.toString() ?? null })));
}
