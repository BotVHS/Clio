/**
 * Regla d'accés única del Drive (part pura, sense BD). Font de veritat per a
 * les rutes /api/drive/*, les eines MCP i la cerca. La part que consulta la BD
 * és a lib/drive-access.ts. Testejat a __tests__/drive-access.test.ts.
 *
 * Regles (en aquest ordre):
 *  - Node inexistent → cap accés.
 *  - Node (o qualsevol avantpassat) a la paperera → cap accés. Excepció
 *    `allowTrashed` (gestió de la paperera): admin/propietari/Espai Comú
 *    conserven l'accés; les comparticions mai no s'apliquen a la paperera.
 *  - Admin → tot.
 *  - Propietari → tot.
 *  - Espai Comú (`esCompartit`) → veure i editar (mateixa semàntica que abans:
 *    qualsevol usuari del mòdul hi pot reanomenar, moure, pujar i enviar a la paperera).
 *  - Compartició USER (o GRUP del qual l'usuari és membre) vigent (no caducada)
 *    sobre el node o qualsevol avantpassat → veure; si alguna és ESCRIPTURA → editar.
 *  - `canManage` (compartir, esborrar definitivament, canviar propietari o espai)
 *    → només propietari o admin.
 */

import { esAdminOMaster } from "./roles";
import { canDownloadClassificacio, effectiveClassificacio, type Classificacio } from "./drive-classificacio";

/** Fila de la cadena d'avantpassats d'un node: índex 0 = el node, últim = l'arrel. */
export interface DriveChainRow {
  id: string;
  parentId: string | null;
  nom: string;
  tipus: string;
  ownerId: string | null;
  esCompartit: boolean;
  eliminat: boolean;
  /** Etiqueta explícita del node (null/absent = hereta). Vegeu lib/drive-classificacio.ts */
  classificacio?: string | null;
}

export type DrivePermis = "LECTURA" | "ESCRIPTURA";
export type DriveAccessVia = "admin" | "owner" | "comu" | "share";

export interface DriveAccessUser {
  id: string;
  role?: string | null;
}

export interface NodeAccess {
  canView: boolean;
  canEdit: boolean;
  canManage: boolean;
  /** L'usuari és el propietari del node (independentment de `via`) */
  isOwner: boolean;
  /** Per on s'obté l'accés (null = sense accés) */
  via: DriveAccessVia | null;
  /** Només si via = "share": permís efectiu (el més alt de la cadena) */
  permis?: DrivePermis;
  /** El node (null si no existeix) */
  node: DriveChainRow | null;
  /** Cadena d'avantpassats (node primer) */
  chain: DriveChainRow[];
  /** El node o algun avantpassat és a la paperera */
  trashed: boolean;
  /**
   * Ids de la cadena (node inclòs) amb una compartició ESCRIPTURA vigent per a
   * l'usuari: arrels dels subarbres compartits on pot editar.
   */
  writeShareRootIds: string[];
  /** Etiqueta de confidencialitat efectiva (la més alta de la cadena; per defecte INTERN) */
  classificacio: Classificacio;
  /**
   * Pot obtenir els bytes del fitxer (descàrrega, ZIP, ?raw=1, versions)
   * segons l'etiqueta: SECRET només propietari/admin. Les rutes exigeixen
   * a més el permís drive.exportar.
   */
  canDownload: boolean;
}

export interface DecideOptions {
  /** Vegeu la capçalera: només per a operacions sobre la paperera. */
  allowTrashed?: boolean;
}

const NO_ACCESS = {
  canView: false,
  canEdit: false,
  canManage: false,
  via: null,
} as const;

export function isDriveAdmin(user: DriveAccessUser): boolean {
  return esAdminOMaster(user.role);
}

/** El permís més alt (ESCRIPTURA > LECTURA). */
export function maxPermis(a: DrivePermis | undefined, b: DrivePermis | undefined): DrivePermis | undefined {
  if (a === "ESCRIPTURA" || b === "ESCRIPTURA") return "ESCRIPTURA";
  return a ?? b;
}

/**
 * Cal consultar comparticions per a aquesta cadena? (optimització: admin,
 * propietari o Espai Comú ja tenen accés complet; la paperera el nega)
 */
export function needsShareLookup(chain: readonly DriveChainRow[], user: DriveAccessUser): boolean {
  if (!chain.length || isDriveAdmin(user)) return false;
  if (chain.some((r) => r.eliminat)) return false;
  const node = chain[0];
  return !node.esCompartit && node.ownerId !== user.id;
}

/**
 * Decideix l'accés a partir de la cadena d'avantpassats i de les comparticions
 * vigents de l'usuari (`shares`: nodeId → permís més alt, només USER/GRUP no caducades).
 */
export function decideNodeAccess(
  chain: readonly DriveChainRow[],
  user: DriveAccessUser,
  shares: ReadonlyMap<string, DrivePermis> = new Map(),
  opts: DecideOptions = {}
): NodeAccess {
  const acc = decideBaseAccess(chain, user, shares, opts);
  // Etiqueta efectiva (la més alta de la cadena) i política de descàrrega (lib/drive-classificacio)
  const classificacio = effectiveClassificacio(chain);
  const canDownload =
    acc.canView && canDownloadClassificacio(classificacio, { isOwner: acc.isOwner, isAdmin: isDriveAdmin(user) });
  return { ...acc, classificacio, canDownload };
}

function decideBaseAccess(
  chain: readonly DriveChainRow[],
  user: DriveAccessUser,
  shares: ReadonlyMap<string, DrivePermis>,
  opts: DecideOptions
): Omit<NodeAccess, "classificacio" | "canDownload"> {
  const node = chain[0] ?? null;
  const trashed = chain.some((r) => r.eliminat);
  const base = { node, chain: chain.slice(), trashed };
  if (!node) return { ...NO_ACCESS, isOwner: false, writeShareRootIds: [], ...base };

  const isOwner = node.ownerId !== null && node.ownerId === user.id;
  if (trashed && !opts.allowTrashed) return { ...NO_ACCESS, isOwner, writeShareRootIds: [], ...base };

  if (isDriveAdmin(user)) {
    return { canView: true, canEdit: true, canManage: true, isOwner, via: "admin", writeShareRootIds: [], ...base };
  }
  if (isOwner) {
    return { canView: true, canEdit: true, canManage: true, isOwner, via: "owner", writeShareRootIds: [], ...base };
  }
  if (node.esCompartit) {
    return { canView: true, canEdit: true, canManage: false, isOwner, via: "comu", writeShareRootIds: [], ...base };
  }
  // Les comparticions no donen accés a res que sigui a la paperera
  if (trashed) return { ...NO_ACCESS, isOwner, writeShareRootIds: [], ...base };

  let permis: DrivePermis | undefined;
  const writeShareRootIds: string[] = [];
  for (const r of chain) {
    const p = shares.get(r.id);
    if (!p) continue;
    permis = maxPermis(permis, p);
    if (p === "ESCRIPTURA") writeShareRootIds.push(r.id);
  }
  if (!permis) return { ...NO_ACCESS, isOwner, writeShareRootIds: [], ...base };
  return {
    canView: true,
    canEdit: permis === "ESCRIPTURA",
    canManage: false,
    isOwner,
    via: "share",
    permis,
    writeShareRootIds,
    ...base,
  };
}

/**
 * Moviment per a un destinatari d'una compartició: només dins del mateix
 * subarbre compartit amb ESCRIPTURA. Cal una arrel R amb ESCRIPTURA que sigui
 * avantpassat estricte del node (no es pot moure l'arrel compartida mateixa) i
 * avantpassat-o-igual de la carpeta destí.
 */
export function canMoveWithinShare(node: NodeAccess, dest: NodeAccess): boolean {
  if (!node.canEdit || !dest.canEdit || !node.node || !dest.node) return false;
  const nodeRoots = node.writeShareRootIds.filter((id) => id !== node.node!.id);
  if (!nodeRoots.length) return false;
  const destRoots = new Set(dest.writeShareRootIds);
  return nodeRoots.some((id) => destRoots.has(id));
}

/**
 * Duplicar un fitxer: la còpia queda a la mateixa carpeta pare, per tant cal
 * canEdit sobre aquesta carpeta (`parent`). A l'arrel (`parent` absent) no hi ha
 * carpeta: l'arrel privada és només del propietari/admin i la de l'Espai Comú
 * és de tothom → canEdit sobre l'original, però no per compartició.
 * (canView sobre l'original es comprova a part.)
 */
export function canWriteDuplicateDest(source: NodeAccess, parent: NodeAccess | undefined): boolean {
  if (!source.canView) return false;
  if (source.node?.parentId) return parent?.canEdit === true;
  return source.canEdit && source.via !== "share";
}
