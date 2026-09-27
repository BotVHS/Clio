// GET /api/drive/nodes — llista fills d'una carpeta
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { syncFolderContents } from "@/lib/drive-sync";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { withUserStars } from "@/lib/drive-stars";
import { getNodeAccess, filterViewableIds, type NodeAccess } from "@/lib/drive-access";

export async function GET(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { searchParams } = new URL(req.url);
  const parentId = searchParams.get("parentId") ?? null;
  const shared = searchParams.get("shared") === "true";
  const estelatOnly = searchParams.get("estelat") === "true";

  // Validar accés a la carpeta pare (evita sincronitzar/llistar carpetes alienes).
  // Regla única (lib/drive-access): propietari, admin, Espai Comú o compartició
  // USER/GRUP vigent sobre la carpeta o un avantpassat; res sota la paperera.
  let parentAccess: NodeAccess | null = null;
  if (parentId && !estelatOnly) {
    parentAccess = await getNodeAccess(session.user, parentId);
    if (!parentAccess.canView || parentAccess.node?.tipus !== "CARPETA") {
      return errorResponse("Carpeta no trobada", "NOT_FOUND", 404);
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let where: any;
  if (estelatOnly) {
    // Estrelles de l'usuari (DriveStar) sobre nodes als quals encara té accés.
    // Els no-admin: propis, Espai Comú o compartits amb ell (es filtren després
    // amb la regla única, que també exclou els que pengen de la paperera).
    where = {
      eliminat: false,
      stars: { some: { userId: session.user.id } },
    };
  } else if (parentAccess?.node && !parentAccess.node.esCompartit && !parentAccess.isOwner) {
    // Carpeta d'un altre usuari: compartida amb mi (USER/GRUP) o admin. Tots els
    // fills vius hi són accessibles per herència (mateix criteri que les eines MCP)
    where = { parentId, eliminat: false };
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

  let nodes = await prisma.driveNode.findMany({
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
      tagsSuggerits: true,
      carpetaSuggeridaId: true,
      estat: true,
      color: true,
      classificacio: true,
      createdAt: true,
      updatedAt: true,
      bloquejatFins: true,
      bloquejatPer: { select: { id: true, name: true } },
      esPlantilla: true,
      tramit: { select: { tipus: true, estat: true } },
      marcaAigua: true,
      _count: { select: { fills: { where: { eliminat: false } } } },
    },
  });

  if (estelatOnly && session.user.role !== "ADMIN" && nodes.length) {
    const visible = new Set(await filterViewableIds(session.user, nodes.map((n) => n.id)));
    nodes = nodes.filter((n) => visible.has(n.id));
  }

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

  // Bloqueig d'edició: només si és viu ("En edició per X" a la graella i la llista)
  const now = Date.now();
  return Response.json(withStars.map(({ bloquejatFins, bloquejatPer, ...n }) => ({
    ...n,
    mida: n.mida?.toString() ?? null,
    bloquejatPer: bloquejatPer && bloquejatFins && bloquejatFins.getTime() > now
      ? { id: bloquejatPer.id, nom: bloquejatPer.name }
      : null,
  })));
}
