// GET/PUT/DELETE /api/drive/nodes/[id]
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { indexDriveNodes, unindexDriveNodes } from "@/lib/drive-search";
import { decrementUsed, incrementUsed } from "@/lib/drive-quota";
import { checkPermission } from "@/lib/api-permissions";
import { getSubtree, isDescendantOf, purgeNodes } from "@/lib/drive-tree";

/** Camps interns que no s'han d'exposar al client. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toPublicNode(node: any) {
  if (!node) return node;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { rutaFisica, embedding, encryptedFileKey, encryptionIV, encryptionAuthTag, ...rest } = node;
  return { ...rest, mida: node.mida?.toString() ?? null };
}

async function canAccess(userId: string, role: string, nodeId: string) {
  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { ownerId: true, esCompartit: true, eliminat: true, tipus: true, parentId: true },
  });
  if (!node) return null;
  if (role === "ADMIN") return node;
  if (node.esCompartit) return node;
  if (node.ownerId === userId) return node;
  return null;
}

/**
 * PERF-001: Comprova si targetParentId és el mateix node o un descendent seu (per evitar cicles).
 * Utilitza CTE recursiu (lib/drive-tree) → 1 sola query per arbre sencer.
 */
async function isCycleMove(nodeId: string, targetParentId: string): Promise<boolean> {
  return isDescendantOf(nodeId, targetParentId);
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
    include: { _count: { select: { fills: { where: { eliminat: false } }, versions: true, comentaris: true } } },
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

  return Response.json(toPublicNode(full));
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
    if (/[/\\\0]/.test(trimmedNom) || trimmedNom === "." || trimmedNom === "..") {
      return errorResponse("El nom conté caràcters no permesos", "VALIDATION_ERROR", 400);
    }
    data.nom = trimmedNom;
  }
  if (estelat !== undefined) {
    if (typeof estelat !== "boolean") return errorResponse("estelat ha de ser booleà", "VALIDATION_ERROR", 400);
    data.estelat = estelat;
  }
  if (color !== undefined) {
    if (color !== null && (typeof color !== "string" || !/^#[0-9a-fA-F]{3,8}$/.test(color))) {
      return errorResponse("Color invàlid", "VALIDATION_ERROR", 400);
    }
    data.color = color;
  }
  if (parentId !== undefined && parentId !== null && typeof parentId !== "string") {
    return errorResponse("parentId invàlid", "VALIDATION_ERROR", 400);
  }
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
        // Mantenir el propietari original si en té (p. ex. admin movent fitxers d'un altre usuari)
        data.ownerId = targetShared ? null : (access.ownerId ?? session.user.id);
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
      // El propietari és el de la carpeta destí (no qui mou: un admin no s'ha d'apropiar dels fitxers)
      data.ownerId = dest.esCompartit ? null : (dest.ownerId ?? session.user.id);
    }
  }

  // Si canvia l'espai o el propietari, s'ha de propagar a TOT el subarbre
  // (si no, els fills d'una carpeta moguda a l'Espai Comú quedarien invisibles)
  // i traspassar la quota dels fitxers entre propietaris.
  const spaceChanged =
    ("esCompartit" in data && data.esCompartit !== access.esCompartit) ||
    ("ownerId" in data && data.ownerId !== access.ownerId);
  const subtreeIds: string[] =
    spaceChanged && access.tipus === "CARPETA"
      ? (await getSubtree([id])).map((r) => r.id)
      : [id];
  const descendantIds = subtreeIds.filter((d) => d !== id);

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.driveNode.update({ where: { id }, data });
    if (descendantIds.length) {
      await tx.driveNode.updateMany({
        where: { id: { in: descendantIds } },
        data: { esCompartit: u.esCompartit, ownerId: u.ownerId },
      });
    }
    return u;
  });

  if (spaceChanged) {
    const newOwner = updated.ownerId;
    const files = await prisma.driveNode.findMany({
      where: { id: { in: subtreeIds }, tipus: "FITXER" },
      select: { id: true, mida: true },
    });
    const total = files.reduce((acc, f) => acc + (f.mida ?? BigInt(0)), BigInt(0));
    // Tots els nodes del subarbre tenien (en principi) el mateix propietari que l'arrel
    if (total > BigInt(0) && access.ownerId !== newOwner) {
      if (access.ownerId) await decrementUsed(access.ownerId, total).catch(() => null);
      if (newOwner) await incrementUsed(newOwner, total).catch(() => null);
    }
  }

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

  indexDriveNodes(subtreeIds).catch(() => null);

  return Response.json(toPublicNode(updated));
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

  if (permanent) {
    // Purga definitiva: node + descendents, fitxers físics, versions, miniatures,
    // quota (un sol decrement, aquí) i índex de cerca.
    await purgeNodes([id]);
  } else if (!access.eliminat) {
    // Soft delete atòmic de tot el subarbre amb el mateix eliminatAt (permet
    // restaurar exactament el lot). La quota NO es decrementa fins a la purga.
    const subtree = await getSubtree([id]);
    const allIds = subtree.filter((r) => !r.eliminat).map((r) => r.id);
    const now = new Date();
    await prisma.driveNode.updateMany({
      where: { id: { in: allIds }, eliminat: false },
      data: { eliminat: true, eliminatAt: now },
    });
    unindexDriveNodes(allIds).catch(() => null);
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
