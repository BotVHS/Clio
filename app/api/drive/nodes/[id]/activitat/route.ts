// GET /api/drive/nodes/[id]/activitat — activitat d'un node (a partir de l'AuditLog)
//
// Qui pot veure el node veu els canvis (pujades, renoms, moviments, notes,
// versions...). Els accessos (obertures, descàrregues, enllaços públics) i les
// comparticions només els veu el propietari o un admin (com l'antic
// /access-log); el correu, també només ells. Les IP, només l'admin.
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { getNodeAccess } from "@/lib/drive-access";

export const dynamic = "force-dynamic";

/** Canvis visibles per a qualsevol que pugui veure el node. */
const ACCIONS_CANVI = [
  "DRIVE_FILE_UPLOAD",
  "DRIVE_FOLDER_CREATE",
  "DRIVE_NODE_RENAME",
  "DRIVE_NODE_MOVE",
  "DRIVE_NODE_UPDATE",
  "DRIVE_NODE_DELETE",
  "DRIVE_NODE_RESTORE",
  "DRIVE_NODE_DUPLICATE",
  "DRIVE_VERSION_RESTORE",
  "DRIVE_COMMENT_CREATE",
  "DRIVE_IA_PROCESS",
];
/** Accessos i comparticions: només propietari/admin. */
const ACCIONS_PRIVADES = [
  "DRIVE_NODE_VIEW",
  "DRIVE_FILE_DOWNLOAD",
  "DRIVE_SHARE_ACCESS",
  "DRIVE_SHARE_CREATE",
  "DRIVE_SHARE_DELETE",
];
/** Camps de `details` que es poden mostrar (la resta pot dur dades internes). */
const DETALLS_PUBLICS = ["count", "tipus", "permis", "esCompartit", "chunked", "versio"];

const LIMIT = 50;

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const acc = await getNodeAccess(session.user, id);
  if (!acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  const isAdmin = session.user.role === "ADMIN";
  const privileged = isAdmin || acc.isOwner;
  const actions = privileged ? [...ACCIONS_CANVI, ...ACCIONS_PRIVADES] : ACCIONS_CANVI;

  const rows = await prisma.auditLog.findMany({
    where: {
      action: { in: actions },
      outcome: "SUCCESS",
      OR: [
        { resource: "DriveNode", resourceId: id },
        // Notes: el recurs és el comentari; el node va a details.nodeId
        { resource: "DriveComentari", details: { path: ["nodeId"], equals: id } },
        // Pujades simples (sense resourceId): la carpeta de destinació
        { resource: "DriveNode", resourceId: null, action: "DRIVE_FILE_UPLOAD", details: { path: ["parentId"], equals: id } },
      ],
    },
    orderBy: { timestamp: "desc" },
    take: LIMIT,
    select: {
      id: true,
      timestamp: true,
      userId: true,
      userEmail: true,
      action: true,
      details: true,
      ipAddress: true,
    },
  });

  const userIds = Array.from(new Set(rows.map((r) => r.userId).filter((u): u is string => !!u)));
  const users = userIds.length
    ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })
    : [];
  const names = new Map(users.map((u) => [u.id, u.name]));

  const items = rows.map((r) => {
    const raw = (r.details && typeof r.details === "object" && !Array.isArray(r.details) ? r.details : {}) as Prisma.JsonObject;
    const details: Record<string, unknown> = {};
    for (const k of DETALLS_PUBLICS) if (raw[k] !== undefined) details[k] = raw[k];
    return {
      id: r.id,
      action: r.action,
      createdAt: r.timestamp,
      usuari: r.userId ? { id: r.userId, name: names.get(r.userId) ?? null } : null,
      // Minimització de dades: el correu, només propietari/admin; la IP, només l'admin
      userEmail: privileged ? r.userEmail : null,
      ipAddress: isAdmin ? r.ipAddress : null,
      details,
    };
  });

  return Response.json({ items, privileged });
}
