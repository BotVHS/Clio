/**
 * Estrelles (destacats) del Drive per usuari.
 *
 * Abans eren una columna global `DriveNode.estelat`: marcar un fitxer de
 * l'Espai Comú el marcava per a tothom. Ara cada usuari té les seves estrelles
 * a `DriveStar`. Les respostes de l'API mantenen el camp `estelat: boolean`,
 * calculat per a l'usuari de la sessió (contracte amb el client sense canvis).
 * La columna `DriveNode.estelat` queda deprecada: no s'ha de llegir ni escriure.
 */
import { prisma } from "./prisma";

/** Ids (d'entre `nodeIds`) que l'usuari té marcats amb estrella. */
export async function getStarredIds(userId: string, nodeIds: string[]): Promise<Set<string>> {
  if (!nodeIds.length) return new Set();
  const rows = await prisma.driveStar.findMany({
    where: { userId, nodeId: { in: nodeIds } },
    select: { nodeId: true },
  });
  return new Set(rows.map((r) => r.nodeId));
}

/** L'usuari té el node marcat amb estrella? */
export async function isStarred(userId: string, nodeId: string): Promise<boolean> {
  const row = await prisma.driveStar.findUnique({
    where: { userId_nodeId: { userId, nodeId } },
    select: { nodeId: true },
  });
  return row !== null;
}

/**
 * Afegeix `estelat` (per a l'usuari) a cada node. Si el node ja porta un
 * `estelat` (columna global deprecada), se sobreescriu.
 */
export async function withUserStars<T extends { id: string }>(
  userId: string,
  nodes: T[]
): Promise<(T & { estelat: boolean })[]> {
  const starred = await getStarredIds(userId, nodes.map((n) => n.id));
  return nodes.map((n) => ({ ...n, estelat: starred.has(n.id) }));
}

/** Marca o desmarca el node per a l'usuari (idempotent). */
export async function setStar(userId: string, nodeId: string, starred: boolean): Promise<void> {
  if (starred) {
    await prisma.driveStar.upsert({
      where: { userId_nodeId: { userId, nodeId } },
      create: { userId, nodeId },
      update: {},
    });
  } else {
    await prisma.driveStar.deleteMany({ where: { userId, nodeId } });
  }
}
