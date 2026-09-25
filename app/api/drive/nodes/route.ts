// GET /api/drive/nodes — llista fills d'una carpeta
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { syncFolderContents } from "@/lib/drive-sync";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { withUserStars } from "@/lib/drive-stars";

export async function GET(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { searchParams } = new URL(req.url);
  const parentId = searchParams.get("parentId") ?? null;
  const shared = searchParams.get("shared") === "true";
  const estelatOnly = searchParams.get("estelat") === "true";

  // Validar accés a la carpeta pare (evita sincronitzar/llistar carpetes alienes)
  if (parentId && !estelatOnly) {
    const parent = await prisma.driveNode.findUnique({
      where: { id: parentId },
      select: { ownerId: true, esCompartit: true, tipus: true, eliminat: true },
    });
    if (
      !parent || parent.tipus !== "CARPETA" || parent.eliminat ||
      (!parent.esCompartit && parent.ownerId !== session.user.id && session.user.role !== "ADMIN")
    ) {
      return errorResponse("Carpeta no trobada", "NOT_FOUND", 404);
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let where: any;
  if (estelatOnly) {
    // Estrelles de l'usuari (DriveStar) sobre nodes als quals encara té accés
    where = {
      eliminat: false,
      stars: { some: { userId: session.user.id } },
      ...(session.user.role === "ADMIN"
        ? {}
        : { OR: [{ ownerId: session.user.id }, { esCompartit: true }] }),
    };
  } else if (shared) {
    where = { parentId, esCompartit: true, eliminat: false };
  } else {
    where = {
      parentId,
      esCompartit: false,
      ownerId: session.user.id,
      eliminat: false,
    };
  }

  // Sync filesystem → DB before querying: ensures deleted/added files are reflected immediately.
  // Skipped for virtual views (starred) that aggregate across all folders.
  // Throttled per carpeta (TTL ~60 s) dins de syncFolderContents.
  if (!estelatOnly) {
    await syncFolderContents(parentId, session.user.id, shared).catch(() => null);
  }

  const nodes = await prisma.driveNode.findMany({
    where,
    orderBy: [{ tipus: "asc" }, { nom: "asc" }],
    select: {
      id: true,
      nom: true,
      tipus: true,
      mimetype: true,
      mida: true,
      esCompartit: true,
      thumbPath: true,
      processatIA: true,
      resumIA: true,
      tags: true,
      paraulesClauIA: true,
      color: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { fills: { where: { eliminat: false } } } },
    },
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_LIST",
    resource: "DriveNode",
    resourceId: parentId,
    details: { parentId, shared },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  // `estelat` es calcula per a l'usuari de la sessió (vegeu lib/drive-stars)
  const withStars = estelatOnly
    ? nodes.map((n) => ({ ...n, estelat: true }))
    : await withUserStars(session.user.id, nodes);

  return Response.json(withStars.map((n) => ({ ...n, mida: n.mida?.toString() ?? null })));
}
