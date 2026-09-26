// GET/PUT/DELETE /api/drive/nodes/[id]
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { indexDriveNodes, unindexDriveNodes } from "@/lib/drive-search";
import { decrementUsed, incrementUsed } from "@/lib/drive-quota";
import { checkPermission } from "@/lib/api-permissions";
import { getSubtree, isDescendantOf, purgeNodes } from "@/lib/drive-tree";
import { subtreeHasHold, LEGAL_HOLD_ERROR } from "@/lib/drive-retencio";
import { validateNodeName } from "@/lib/drive-upload";
import { isStarred, setStar } from "@/lib/drive-stars";
import { getNodeAccess, canMoveWithinShare, type NodeAccess } from "@/lib/drive-access";

/**
 * Camps interns que no s'han d'exposar al client. `estelat` és l'estrella de
 * l'usuari de la sessió (DriveStar), no la columna global deprecada.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toPublicNode(node: any, estelat: boolean) {
  if (!node) return node;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { rutaFisica, embedding, encryptedFileKey, encryptionIV, encryptionAuthTag, sha256, ...rest } = node;
  return { ...rest, estelat, mida: node.mida?.toString() ?? null };
}

/**
 * Accés al node segons la regla única (lib/drive-access). Amb `allowTrashed`
 * (GET/DELETE: gestió de la paperera), admin/propietari/Espai Comú conserven
 * l'accés a nodes a la paperera; les comparticions no s'hi apliquen mai.
 * null = no existeix o sense accés (es respon 404, sense revelar-ne l'existència).
 */
async function canAccess(user: { id: string; role?: string | null }, nodeId: string, opts: { allowTrashed?: boolean } = {}) {
  const acc = await getNodeAccess(user, nodeId, opts);
  if (!acc.node || !acc.canView) return null;
  return {
    acc,
    ownerId: acc.node.ownerId,
    esCompartit: acc.node.esCompartit,
    eliminat: acc.node.eliminat,
    tipus: acc.node.tipus as "FITXER" | "CARPETA",
    parentId: acc.node.parentId,
  };
}

/** Permisos efectius que es retornen al client (additiu: la UI pot amagar accions). */
function publicAccess(acc: NodeAccess) {
  return {
    via: acc.via,
    permis: acc.permis ?? null,
    canEdit: acc.canEdit,
    canManage: acc.canManage,
    isOwner: acc.isOwner,
  };
}

/**
 * Comprova si el subarbre conté nodes que no són de `userId` (p. ex. fitxers
 * pujats per altres usuaris a una carpeta compartida, que queden sense
 * propietari). Fer privat un subarbre així seria apropiar-se'n.
 */
async function hasForeignNodes(nodeId: string, userId: string): Promise<boolean> {
  const subtree = await getSubtree([nodeId]);
  return subtree.some((r) => r.ownerId !== userId);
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
  const node = await canAccess(session.user, id, { allowTrashed: true });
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

  return Response.json({ ...toPublicNode(full, await isStarred(session.user.id, id)), access: publicAccess(node.acc) });
}

// ─── PUT ─────────────────────────────────────────────────────────────────────

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Marcar/desmarcar amb estrella és personal (DriveStar): n'hi ha prou amb
  // VIEW. Qualsevol altre canvi del node requereix EDIT (es comprova més avall).
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const access = await canAccess(session.user, id, { allowTrashed: true });
  if (!access) return errorResponse("No trobat", "NOT_FOUND", 404);

  // No es pot modificar un element a la paperera (ni dins d'una carpeta a la
  // paperera) — excepte el DELETE per restaurar
  if (access.acc.trashed) {
    return errorResponse("No es pot modificar un element eliminat", "CONFLICT", 409);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  // L'estrella és personal: n'hi ha prou amb canView (ja comprovat). La resta
  // de canvis (nom, color, tags, moure) requereixen canEdit: propietari, admin,
  // Espai Comú o compartició d'ESCRIPTURA.
  const onlyStar = Object.keys(body).every((k) => k === "estelat");
  if (!onlyStar) {
    const permEdit = await checkPermission("drive", "EDIT");
    if (!permEdit.ok) return permEdit.response;
    if (!access.acc.canEdit) return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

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
    if (typeof nom !== "string") return errorResponse("Nom invàlid", "VALIDATION_ERROR", 400);
    const trimmedNom = nom.trim();
    if (!trimmedNom) return errorResponse("El nom no pot estar buit", "VALIDATION_ERROR", 400);
    if (trimmedNom.length > 255) return errorResponse("El nom no pot superar els 255 caràcters", "VALIDATION_ERROR", 400);
    // Rebutja separadors de ruta, caràcters de control, "."/"..", punts/espais
    // finals i (per a fitxers) extensions bloquejades — mateixa regla que la pujada
    const nameErr = validateNodeName(trimmedNom, access.tipus);
    if (nameErr) return errorResponse(nameErr, "VALIDATION_ERROR", 400);
    data.nom = trimmedNom;
  }
  if (estelat !== undefined) {
    if (typeof estelat !== "boolean") return errorResponse("estelat ha de ser booleà", "VALIDATION_ERROR", 400);
    // No va a `data`: es desa a DriveStar (per usuari) després de l'actualització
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
  // Regles (H1):
  //  - Canviar un node de l'Espai Comú a l'espai privat (canvi d'espai o de
  //    propietari) només ho pot fer un ADMIN o el propietari actual (no nul) si
  //    tot el subarbre és seu. Un node compartit sense propietari només es pot
  //    moure dins l'Espai Comú (si no, qualsevol usuari se'l podria apropiar i
  //    després purgar-lo).
  //  - Col·locar un node a l'arrel de l'Espai Comú: ADMIN o el seu propietari
  //    (mateixa regla que crear carpeta / compartir).
  const isAdmin = session.user.role === "ADMIN";
  const isOwner = access.ownerId !== null && access.ownerId === session.user.id;
  const canLeaveSharedSpace = async () =>
    isAdmin || (isOwner && !(await hasForeignNodes(id, session.user.id)));
  // Si el propietari nou s'imposa a tot el subarbre (destí privat, o carpeta
  // compartida amb propietari). Si no (Espai Comú sense propietari), cada
  // descendent conserva el seu propietari i només canvia esCompartit.
  let propagateOwner = false;

  // Destinatari d'una compartició (via "share"): només pot moure dins el mateix
  // subarbre compartit amb ESCRIPTURA (mai a l'arrel ni a un altre espai, i per
  // tant mai no canvia l'espai ni el propietari — això és canManage).
  const viaShare = access.acc.via === "share";

  if (parentId !== undefined) {
    if (parentId === null && viaShare) {
      return errorResponse("Només es pot moure dins la carpeta compartida", "FORBIDDEN", 403);
    }
    if (parentId === null) {
      const effectiveShared = typeof targetShared === "boolean" ? targetShared : access.esCompartit;
      if (effectiveShared) {
        const alreadyAtSharedRoot = access.esCompartit && access.parentId === null;
        if (!alreadyAtSharedRoot && !isAdmin && !isOwner) {
          return errorResponse("Sense permisos per moure a l'Espai Comú arrel", "FORBIDDEN", 403);
        }
      } else if (access.esCompartit && !(await canLeaveSharedSpace())) {
        return errorResponse("Només un administrador pot treure elements de l'Espai Comú", "FORBIDDEN", 403);
      }
      // Moure a l'arrel — si s'envia esCompartit explícitament, actualitzem l'espai
      data.parentId = null;
      if (typeof targetShared === "boolean") {
        data.esCompartit = targetShared;
        // Mantenir el propietari original si en té (p. ex. admin movent fitxers d'un altre usuari).
        // Moure a l'Espai Comú tampoc no li treu la propietat (vegeu UploadTarget).
        data.ownerId = targetShared ? (access.ownerId ?? null) : (access.ownerId ?? session.user.id);
        propagateOwner = !targetShared;
      }
    } else {
      // Moure a una carpeta concreta — validar i heretar esCompartit
      const destAcc = await getNodeAccess(session.user, parentId);
      const dest = destAcc.node;

      if (!dest || dest.tipus !== "CARPETA" || destAcc.trashed) {
        return errorResponse("Carpeta destí no vàlida", "BAD_REQUEST", 400);
      }

      // L'usuari ha de poder editar la carpeta destí (regla única)
      if (!destAcc.canEdit) {
        return errorResponse("Sense permisos a la carpeta destí", "FORBIDDEN", 403);
      }

      // Si l'origen o el destí s'obtenen per compartició: només dins el mateix
      // subarbre compartit amb ESCRIPTURA (evita treure fitxers d'una carpeta
      // compartida o regalar-hi fitxers propis, que canviarien de propietari i quota)
      if ((viaShare || destAcc.via === "share") && !canMoveWithinShare(access.acc, destAcc)) {
        return errorResponse("Només es pot moure dins la mateixa carpeta compartida", "FORBIDDEN", 403);
      }

      // De l'Espai Comú a una carpeta privada: vegeu regles H1 més amunt
      if (access.esCompartit && !dest.esCompartit && !(await canLeaveSharedSpace())) {
        return errorResponse("Només un administrador pot treure elements de l'Espai Comú", "FORBIDDEN", 403);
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
      // El propietari és el de la carpeta destí (no qui mou: un admin no s'ha d'apropiar dels fitxers).
      // Carpeta compartida sense propietari (Espai Comú pròpiament dit): es conserva l'actual.
      data.ownerId = dest.esCompartit
        ? (dest.ownerId ?? access.ownerId ?? null)
        : (dest.ownerId ?? session.user.id);
      propagateOwner = !dest.esCompartit || dest.ownerId !== null;
    }
  }

  // Un cop mogut, el suggeriment IA de carpeta ja no té sentit
  if ("parentId" in data) data.carpetaSuggeridaId = null;

  // Si canvia l'espai o el propietari, s'ha de propagar a TOT el subarbre
  // (si no, els fills d'una carpeta moguda a l'Espai Comú quedarien invisibles)
  // i traspassar la quota dels fitxers entre propietaris.
  const spaceChanged =
    ("esCompartit" in data && data.esCompartit !== access.esCompartit) ||
    ("ownerId" in data && data.ownerId !== access.ownerId);
  // Estat previ del subarbre (propietaris inclosos) per traspassar la quota
  const subtreeBefore = spaceChanged ? await getSubtree([id]) : [];
  const subtreeIds: string[] = spaceChanged ? subtreeBefore.map((r) => r.id) : [id];
  const descendantIds = subtreeIds.filter((d) => d !== id);

  const updated = await prisma.$transaction(async (tx) => {
    // Només estrella: no es toca el node (ni el seu updatedAt)
    if (!Object.keys(data).length) return tx.driveNode.findUniqueOrThrow({ where: { id } });
    const u = await tx.driveNode.update({ where: { id }, data });
    if (descendantIds.length) {
      await tx.driveNode.updateMany({
        where: { id: { in: descendantIds } },
        data: propagateOwner
          ? { esCompartit: u.esCompartit, ownerId: u.ownerId }
          : { esCompartit: u.esCompartit },
      });
    }
    return u;
  });

  if (spaceChanged) {
    // Quota (regla única, vegeu UploadTarget a lib/drive-upload-server):
    //  - Cap a un propietari nou → es traspassa (per propietari anterior).
    //  - Cap a l'Espai Comú (sense propietari) → NO es descompta: els bytes
    //    continuen comptant a qui els hi ha aportat. Si no, pujar a privat i
    //    moure a l'Espai Comú permetria omplir el disc sense límit de quota.
    //  - Nodes sense propietari que passen a en tenir (Espai Comú → privat):
    //    els bytes ja es van carregar a qui els va pujar; NO es carreguen
    //    també a l'adoptant (doble càrrec).
    const newOwner = updated.ownerId;
    // Sense propagació, només l'arrel pot canviar de propietari
    const changed = propagateOwner ? subtreeBefore : subtreeBefore.filter((r) => r.id === id);
    if (newOwner) {
      const byPrevOwner = new Map<string, bigint>();
      for (const r of changed) {
        if (r.tipus !== "FITXER" || !r.mida || r.ownerId === newOwner || !r.ownerId) continue;
        byPrevOwner.set(r.ownerId, (byPrevOwner.get(r.ownerId) ?? BigInt(0)) + BigInt(r.mida));
      }
      for (const [prevOwner, bytes] of Array.from(byPrevOwner.entries())) {
        if (bytes <= BigInt(0)) continue;
        await decrementUsed(prevOwner, bytes).catch(() => null);
        await incrementUsed(newOwner, bytes).catch(() => null);
      }
    }
  }

  if (estelat !== undefined) await setStar(session.user.id, id, estelat);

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
    details: estelat !== undefined ? { ...data, estelat } : data,
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  if (Object.keys(data).length) indexDriveNodes(subtreeIds).catch(() => null);

  const starredNow = estelat !== undefined ? estelat : await isStarred(session.user.id, id);
  return Response.json(toPublicNode(updated, starredNow));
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
  const access = await canAccess(session.user, id, { allowTrashed: true });
  if (!access) return errorResponse("No trobat", "NOT_FOUND", 404);

  // Regla conservadora: els destinataris d'una compartició (fins i tot
  // d'ESCRIPTURA) NO poden enviar a la paperera. Es mantenen les regles
  // d'abans: propietari, admin o qualsevol usuari a l'Espai Comú.
  if (access.acc.via === "share" || !access.acc.canEdit) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  const { searchParams } = new URL(req.url);
  const permanent = searchParams.get("permanent") === "1";

  if (permanent && session.user.role !== "ADMIN") {
    return errorResponse("Eliminació permanent: cal ser admin", "FORBIDDEN", 403);
  }

  if (permanent && (await subtreeHasHold([id]))) return errorResponse(LEGAL_HOLD_ERROR.message, LEGAL_HOLD_ERROR.code, LEGAL_HOLD_ERROR.status);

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
