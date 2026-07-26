// GET/PUT/DELETE /api/drive/nodes/[id]
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { indexDriveNode, unindexDriveNode } from "@/lib/drive-search";
import { decrementUsed } from "@/lib/drive-quota";
import { deleteFile } from "@/lib/drive-storage";
import { checkPermission } from "@/lib/api-permissions";

async function canAccess(userId: string, role: string, nodeId: string) {
  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { ownerId: true, esCompartit: true, eliminat: true, tipus: true },
  });
  if (!node) return null;
  if (role === "ADMIN") return node;
  if (node.esCompartit) return node;
  if (node.ownerId === userId) return node;
  return null;
}

/**
 * PERF-001: Comprova si targetParentId és descendent de nodeId (per evitar cicles).
 * Utilitza CTE recursiu en lloc de N queries seqüencials → 1 sola query per arbre sencer.
 */
async function isCycleMove(nodeId: string, targetParentId: string): Promise<boolean> {
  if (nodeId === targetParentId) return true;
  // Recorre l'arbre d'avantpassats de targetParentId amb un CTE recursiu
  const ancestors = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH RECURSIVE ancestors AS (
      SELECT id, "parentId" FROM "DriveNode" WHERE id = ${targetParentId}
      UNION ALL
      SELECT d.id, d."parentId" FROM "DriveNode" d
      INNER JOIN ancestors a ON a."parentId" = d.id
    )
    SELECT id FROM ancestors
  `;
  return ancestors.some((a) => a.id === nodeId);
}

// ─── GET ─────────────────────────────────────────────────────────────────────

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const node = await canAccess(session.user.id, session.user.role, id);
  if (!node) return errorResponse("No trobat", "NOT_FOUND", 404);

  const full = await prisma.driveNode.findUnique({
    where: { id },
    include: { _count: { select: { fills: true, versions: true, comentaris: true } } },
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_VIEW",
    resource: "DriveNode",
    resourceId: id,
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ ...full, mida: full?.mida?.toString() ?? null });
}

// ─── PUT ─────────────────────────────────────────────────────────────────────

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const access = await canAccess(session.user.id, session.user.role, id);
  if (!access) return errorResponse("No trobat", "NOT_FOUND", 404);

  // No es pot modificar un element a la paperera (excepte el DELETE per restaurar)
  if (access.eliminat) {
    return errorResponse("No es pot modificar un element eliminat", "CONFLICT", 409);
  }

  // Operacions de propietari/admin únicament
  if (!access.esCompartit && access.ownerId !== session.user.id && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const {
    nom,
    parentId,
    estelat,
    color,
    tags,
    esCompartit: targetShared,
  } = body as {
    nom?: string;
    parentId?: string | null;
    estelat?: boolean;
    color?: string | null;
    tags?: string[];
    esCompartit?: boolean;
  };

  const data: Record<string, unknown> = {};
  if (nom !== undefined) {
    const trimmedNom = nom.trim();
    if (!trimmedNom) return errorResponse("El nom no pot estar buit", "VALIDATION_ERROR", 400);
    if (trimmedNom.length > 255) return errorResponse("El nom no pot superar els 255 caràcters", "VALIDATION_ERROR", 400);
    // Rebutja caràcters de path traversal en noms
    if (/[/\\]/.test(trimmedNom)) return errorResponse("El nom conté caràcters no permesos", "VALIDATION_ERROR", 400);
    data.nom = trimmedNom;
  }
  if (estelat !== undefined) data.estelat = estelat;
  if (color !== undefined) data.color = color;
  if (tags !== undefined) {
    if (!Array.isArray(tags) || tags.length > 50 || tags.some(t => typeof t !== "string" || t.length > 100)) {
      return errorResponse("Tags invàlids", "VALIDATION_ERROR", 400);
    }
    const cleanTags = tags.map((t: string) => t.trim().slice(0, 100)).filter(Boolean);
    // SEC-022: Límit total de longitud per evitar DoS i bloat de BD
    const totalLen = cleanTags.reduce((acc, t) => acc + t.length, 0);
    if (totalLen > 1000) {
      return errorResponse("El total de tags és massa llarg (màxim 1000 caràcters)", "VALIDATION_ERROR", 400);
    }
    data.tags = cleanTags;
  }

  // ── Lògica de moviment ─────────────────────────────────────────────────────
  if (parentId !== undefined) {
    if (parentId === null) {
      // Moure a l'arrel — si s'envia esCompartit explícitament, actualitzem l'espai
      data.parentId = null;
      if (typeof targetShared === "boolean") {
        data.esCompartit = targetShared;
        data.ownerId = targetShared ? null : session.user.id;
      }
    } else {
      // Moure a una carpeta concreta — validar i heretar esCompartit
      const dest = await prisma.driveNode.findUnique({
        where: { id: parentId },
        select: { ownerId: true, esCompartit: true, tipus: true, eliminat: true },
      });

      if (!dest || dest.tipus !== "CARPETA" || dest.eliminat) {
        return errorResponse("Carpeta destí no vàlida", "BAD_REQUEST", 400);
      }

      // L'usuari ha de tenir accés a la carpeta destí
      if (
        !dest.esCompartit &&
        dest.ownerId !== session.user.id &&
        session.user.role !== "ADMIN"
      ) {
        return errorResponse("Sense permisos a la carpeta destí", "FORBIDDEN", 403);
      }

      // Evitar cicles quan es mou una carpeta
      if (access.tipus === "CARPETA") {
        if (await isCycleMove(id, parentId)) {
          return errorResponse(
            "No es pot moure una carpeta dins d'ella mateixa",
            "CONFLICT",
            409
          );
        }
      }

      data.parentId = parentId;
      // Heretar l'espai (compartit o privat) de la carpeta destí
      data.esCompartit = dest.esCompartit;
      data.ownerId = dest.esCompartit ? null : session.user.id;
    }
  }

  const updated = await prisma.driveNode.update({ where: { id }, data });

  let action: "DRIVE_NODE_RENAME" | "DRIVE_NODE_MOVE" | "DRIVE_NODE_STAR" | "DRIVE_NODE_UPDATE" = "DRIVE_NODE_RENAME";
  if (parentId !== undefined) action = "DRIVE_NODE_MOVE";
  if (estelat !== undefined) action = "DRIVE_NODE_STAR";
  if (color !== undefined) action = "DRIVE_NODE_UPDATE";

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action,
    resource: "DriveNode",
    resourceId: id,
    details: data,
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  indexDriveNode(id).catch(() => null);

  return Response.json({ ...updated, mida: updated.mida?.toString() ?? null });
}

// ─── DELETE ──────────────────────────────────────────────────────────────────

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.eliminar", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const access = await canAccess(session.user.id, session.user.role, id);
  if (!access) return errorResponse("No trobat", "NOT_FOUND", 404);

  if (!access.esCompartit && access.ownerId !== session.user.id && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  const { searchParams } = new URL(req.url);
  const permanent = searchParams.get("permanent") === "1";

  if (permanent && session.user.role !== "ADMIN") {
    return errorResponse("Eliminació permanent: cal ser admin", "FORBIDDEN", 403);
  }

  /**
   * Recull TOTS els IDs + dades de quota dels descendents d'un node (BFS).
   * Evita N+1: una sola query per nivell en lloc d'una query per node.
   */
  async function collectDescendants(rootId: string): Promise<{ id: string; mida: bigint | null; ownerId: string | null }[]> {
    const result: { id: string; mida: bigint | null; ownerId: string | null }[] = [];
    const queue: string[] = [rootId];
    while (queue.length > 0) {
      const batch = queue.splice(0, queue.length);
      const children = await prisma.driveNode.findMany({
        where: { parentId: { in: batch }, eliminat: false },
        select: { id: true, mida: true, ownerId: true, tipus: true },
      });
      for (const c of children) {
        result.push({ id: c.id, mida: c.mida, ownerId: c.ownerId });
        if (c.tipus === "CARPETA") queue.push(c.id);
      }
    }
    return result;
  }

  if (permanent) {
    const node = await prisma.driveNode.findUnique({ where: { id }, select: { mida: true, ownerId: true, rutaFisica: true, tipus: true } });
    // Esborrar fitxer físic ABANS de la BD (evitar dades òrfenes si falla la BD)
    if (node?.rutaFisica && node.tipus === "FITXER") {
      await deleteFile(node.rutaFisica).catch(() => null);
    }
    await prisma.driveNode.delete({ where: { id } });
    if (node?.mida && node.ownerId) {
      await decrementUsed(node.ownerId, node.mida).catch(() => null);
    }
    unindexDriveNode(id).catch(() => null);
  } else {
    // Soft delete — only if not already deleted
    if (!access.eliminat) {
      const node = await prisma.driveNode.findUnique({ where: { id }, select: { mida: true, ownerId: true, tipus: true } });

      // A3 — Atomic soft-delete: collect all descendant IDs first, then mark all in one transaction
      const descendants = node?.tipus === "CARPETA" ? await collectDescendants(id) : [];
      const allIds = [id, ...descendants.map((d) => d.id)];
      const now = new Date();

      await prisma.$transaction(
        async (tx) => {
          await tx.driveNode.updateMany({
            where: { id: { in: allIds }, eliminat: false },
            data: { eliminat: true, eliminatAt: now },
          });
        },
        { isolationLevel: "ReadCommitted" }
      );

      // Decrement quota per al node principal + descendants (agrupat per owner per minimitzar queries)
      const allNodes = [
        { id, mida: node?.mida ?? null, ownerId: node?.ownerId ?? null },
        ...descendants,
      ];
      const quotaByOwner = new Map<string, bigint>();
      for (const n of allNodes) {
        if (n.mida && n.ownerId) {
          quotaByOwner.set(n.ownerId, (quotaByOwner.get(n.ownerId) ?? BigInt(0)) + n.mida);
        }
      }
      for (const [ownerId, bytes] of Array.from(quotaByOwner.entries())) {
        await decrementUsed(ownerId, bytes).catch(() => null);
      }
    }
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_DELETE",
    resource: "DriveNode",
    resourceId: id,
    details: { permanent },
    outcome: "SUCCESS",
    severity: permanent ? "WARN" : "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true });
}
