// GET /api/drive/recent — últims fitxers modificats (per defecte 20)
// Paràmetres opcionals: ?before=<ISO> (updatedAt < before, per paginar) i ?limit=1..100
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { parseRecentParams } from "@/lib/drive-share-management";
import { withUserStars } from "@/lib/drive-stars";

export async function GET(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;

  const userId = perm.session.user.id;

  const parsed = parseRecentParams(req.nextUrl.searchParams);
  if (!parsed.ok) return errorResponse(parsed.error, "VALIDATION_ERROR", 400);
  const { before, limit } = parsed.value;

  // Tant per admins com per usuaris normals: fitxers propis + espai comú.
  // Els admins NO haurien de veure fitxers privats d'altres usuaris a "Recent".
  const where = {
    eliminat: false,
    tipus: "FITXER" as const,
    OR: [{ ownerId: userId }, { esCompartit: true }],
    ...(before ? { updatedAt: { lt: before } } : {}),
  };

  const nodes = await prisma.driveNode.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: limit,
    select: {
      id: true, nom: true, tipus: true, mimetype: true, mida: true,
      thumbPath: true, updatedAt: true, esCompartit: true,
      processatIA: true, resumIA: true,
      tags: true, paraulesClauIA: true, color: true,
      parent: { select: { id: true, nom: true } },
    },
  });

  const withStars = await withUserStars(userId, nodes);
  return Response.json(
    withStars.map((n) => ({ ...n, mida: n.mida?.toString() ?? null, parent: n.parent ?? null }))
  );
}
