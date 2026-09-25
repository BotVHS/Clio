// GET /api/drive/nodes/[id]/access-log — historial d'accés d'un node
// Requereix canManage (propietari del node o admin). Les IP només les veu un admin.
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { getNodeAccess } from "@/lib/drive-access";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;

  // Regla única (lib/drive-access): canManage (propietari o admin) o propietari.
  // `allowTrashed`: el propietari conserva l'historial dels nodes a la paperera.
  // L'admin no depèn que el node existeixi (historial de nodes ja purgats).
  if (session.user.role !== "ADMIN") {
    const acc = await getNodeAccess(session.user, id, { allowTrashed: true });
    if (!acc.node) return errorResponse("Node no trobat", "NOT_FOUND", 404);
    if (!acc.canManage && !acc.isOwner) {
      return errorResponse("Sense permisos", "FORBIDDEN", 403);
    }
  }

  const entries = await prisma.auditLog.findMany({
    where: {
      resource: "DriveNode",
      resourceId: id,
      // Noms d'acció reals registrats per download/preview/share (els antics
      // "DRIVE_DOWNLOAD"/"DRIVE_PREVIEW"/"DRIVE_VIEW" no existeixen → llista sempre buida)
      action: { in: ["DRIVE_FILE_DOWNLOAD", "DRIVE_NODE_VIEW", "DRIVE_SHARE_ACCESS"] },
    },
    orderBy: { timestamp: "desc" },
    take: 50,
    select: {
      id: true,
      timestamp: true,
      userEmail: true,
      action: true,
      ipAddress: true,
    },
  });

  // Minimització de dades: el propietari veu qui i quan; la IP, només l'admin
  if (session.user.role !== "ADMIN") {
    return Response.json(entries.map((e) => ({ ...e, ipAddress: null })));
  }
  return Response.json(entries);
}
