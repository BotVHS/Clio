/**
 * Suggeriments IA d'un node del Drive després del processament (NOMÉS servidor):
 *  - `tagsSuggerits`: paraules clau mapejades a les etiquetes ja usades als
 *    nodes que el propietari pot veure (lògica pura a lib/drive-tags).
 *  - `carpetaSuggeridaId`: per a fitxers a l'arrel privada o a una carpeta
 *    "Safata"/"Inbox", la carpeta destí suggerida (lib/drive-folder-suggest),
 *    només si el propietari hi pot editar. Es calcula en segon pla.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { getNodeAccess, getSharedSubtreeIds, type DriveAccessUser } from "./drive-access";
import { isDriveAdmin } from "./drive-access-core";
import { suggerirTags, esCarpetaSafata, type WorkspaceTag } from "./drive-tags";
import { getCandidateFolders, suggestFolder } from "./drive-folder-suggest";
import { suggerirEnllacosParlament } from "./drive-parlament";

/** Màxim d'etiquetes diferents de l'espai de treball que es consideren */
const MAX_WORKSPACE_TAGS = 500;

/**
 * Etiquetes diferents (amb el nombre d'usos) dels nodes vius que l'usuari pot
 * veure: propis, Espai Comú i subarbres compartits amb ell. Sense usuari
 * (node de l'Espai Comú sense propietari), només les de l'Espai Comú.
 */
export async function getWorkspaceTags(user: DriveAccessUser | null): Promise<WorkspaceTag[]> {
  let visible: Prisma.Sql;
  if (user && isDriveAdmin(user)) {
    visible = Prisma.sql`TRUE`;
  } else if (user) {
    const shared = await getSharedSubtreeIds(user).catch(() => [] as string[]);
    visible = shared.length
      ? Prisma.sql`("ownerId" = ${user.id} OR "esCompartit" = true OR id IN (${Prisma.join(shared)}))`
      : Prisma.sql`("ownerId" = ${user.id} OR "esCompartit" = true)`;
  } else {
    visible = Prisma.sql`"esCompartit" = true`;
  }
  const rows = await prisma.$queryRaw<Array<{ tag: string; count: bigint | number }>>`
    SELECT t.tag, COUNT(*) AS count
    FROM "DriveNode", unnest(tags) AS t(tag)
    WHERE eliminat = false AND ${visible}
    GROUP BY t.tag
    ORDER BY count DESC
    LIMIT ${MAX_WORKSPACE_TAGS}
  `;
  return rows.map((r) => ({ tag: r.tag, count: Number(r.count) }));
}

async function loadOwner(ownerId: string | null): Promise<DriveAccessUser | null> {
  if (!ownerId) return null;
  return prisma.user.findUnique({ where: { id: ownerId }, select: { id: true, role: true } });
}

/** Recalcula i desa `tagsSuggerits` d'un node. */
export async function actualitzarTagsSuggerits(nodeId: string): Promise<string[]> {
  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { ownerId: true, tags: true, paraulesClauIA: true },
  });
  if (!node) return [];
  const paraules = node.paraulesClauIA ?? [];
  const suggerits = paraules.length
    ? suggerirTags(paraules, await getWorkspaceTags(await loadOwner(node.ownerId)), node.tags ?? [])
    : [];
  await prisma.driveNode.update({
    where: { id: nodeId },
    data: { tagsSuggerits: suggerits },
  });
  return suggerits;
}

/**
 * Calcula i desa `carpetaSuggeridaId` (o el buida) per a un fitxer a l'arrel
 * privada del seu propietari o a una carpeta "Safata"/"Inbox".
 */
export async function actualitzarCarpetaSuggerida(nodeId: string): Promise<string | null> {
  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: {
      tipus: true, nom: true, ownerId: true, esCompartit: true, eliminat: true, parentId: true,
      resumIA: true, paraulesClauIA: true, parent: { select: { nom: true } },
    },
  });
  if (!node) return null;
  const owner = await loadOwner(node.ownerId);
  const elegible =
    !!owner && node.tipus === "FITXER" && !node.eliminat &&
    ((node.parentId === null && !node.esCompartit) || esCarpetaSafata(node.parent?.nom));

  let carpetaId: string | null = null;
  if (elegible && owner) {
    const folders = await getCandidateFolders(owner, [node.parentId]);
    const { suggestion } = await suggestFolder(
      { nom: node.nom, resumIA: node.resumIA, paraulesClau: node.paraulesClauIA ?? [] },
      folders
    );
    if (suggestion) {
      // Doble comprovació: el propietari ha de poder editar la carpeta destí
      const acc = await getNodeAccess(owner, suggestion.id);
      if (acc.canEdit && !acc.trashed && acc.node?.tipus === "CARPETA") carpetaId = suggestion.id;
    }
  }
  // Només s'actualitza si el node encara és on era (no s'ha mogut mentrestant)
  await prisma.driveNode.updateMany({
    where: { id: nodeId, parentId: node.parentId },
    data: { carpetaSuggeridaId: carpetaId },
  });
  return carpetaId;
}

/**
 * Punt d'entrada al final del processament IA: etiquetes suggerides (ara) i
 * carpeta suggerida (en segon pla, no bloqueja la cua de processament).
 */
export async function generarSuggerimentsIA(nodeId: string): Promise<void> {
  try {
    await actualitzarTagsSuggerits(nodeId);
  } catch (err) {
    logger.warn({ err, nodeId }, "[drive-suggeriments] Error calculant etiquetes suggerides");
  }
  // Vincles suggerits per referències parlamentàries (tram, registre), vegeu lib/drive-parlament
  await suggerirEnllacosParlament(nodeId);
  void actualitzarCarpetaSuggerida(nodeId).catch((err) => {
    logger.warn({ err, nodeId }, "[drive-suggeriments] Error calculant la carpeta suggerida");
  });
}
