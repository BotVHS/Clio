// GET /api/drive/links?entitatTipus=&entitatId= — fitxers del Drive vinculats a un registre
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { getNodeAccess } from "@/lib/drive-access";
import { canAccessEnllacTipus } from "@/lib/drive-enllacos";
import { parseEnllacInput } from "@/lib/drive-enllacos-core";

const MAX_ITEMS = 200;

export async function GET(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const sp = req.nextUrl.searchParams;
  const input = parseEnllacInput({ entitatTipus: sp.get("entitatTipus"), entitatId: sp.get("entitatId") });
  if (!input.ok) return errorResponse(input.error, "VALIDATION_ERROR", 400);
  const { entitatTipus, entitatId } = input;

  if (!(await canAccessEnllacTipus(session.user, entitatTipus))) {
    return errorResponse("No tens accés a aquest tipus de registre", "FORBIDDEN", 403);
  }

  const links = await prisma.driveEnllac.findMany({
    where: { entitatTipus, entitatId, suggerit: false, node: { eliminat: false } },
    orderBy: { createdAt: "desc" },
    take: MAX_ITEMS,
    select: {
      id: true,
      createdAt: true,
      node: { select: { id: true, nom: true, tipus: true, mimetype: true, mida: true, updatedAt: true } },
    },
  });

  // Filtre d'accés del Drive (propis, Espai Comú, compartits; res a la paperera)
  const access = await getNodeAccess(session.user, links.map((l) => l.node.id));
  const files = links
    .filter((l) => access.get(l.node.id)?.canView)
    .map((l) => ({
      linkId: l.id,
      linkedAt: l.createdAt,
      id: l.node.id,
      nom: l.node.nom,
      tipus: l.node.tipus,
      mimetype: l.node.mimetype,
      mida: l.node.mida?.toString() ?? null,
      updatedAt: l.node.updatedAt,
    }));

  return Response.json({ files });
}
