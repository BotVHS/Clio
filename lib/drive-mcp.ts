/**
 * Accés al Drive des de les eines MCP (lib/mcp-tools.ts) i la cerca universal:
 * adaptador de la regla única de lib/drive-access.ts (cadenes d'avantpassats en
 * 1 query, paperera i comparticions USER/GRUP vigents). NOMÉS servidor.
 */

import { buildDriveRuta, toDriveAccessResult, type DriveAccessResult, type DriveChainRow } from "./drive-mcp-helpers";
import { getNodesAccess } from "./drive-access";
import { allowMCP } from "./drive-classificacio";

// Compatibilitat: abans vivien aquí
export { getAncestorChains, getSharedNodeIdsForUser } from "./drive-access";

export interface ResolvedDriveAccess {
  access: DriveAccessResult;
  chain: DriveChainRow[];
  ruta: string;
}

/**
 * Resol l'accés d'un usuari a diversos nodes (font de veritat: la BD, no
 * l'índex de cerca). 1-3 queries en total independentment del nombre de nodes.
 */
export async function resolveDriveAccess(
  user: { id: string; role: string },
  ids: readonly string[]
): Promise<Map<string, ResolvedDriveAccess>> {
  const accMap = await getNodesAccess(user, ids);
  const out = new Map<string, ResolvedDriveAccess>();
  for (const id of ids) {
    const acc = accMap.get(id)!;
    out.set(id, {
      access: toDriveAccessResult(acc),
      chain: acc.chain,
      ruta: buildDriveRuta(acc.chain, user.id),
    });
  }
  return out;
}

/**
 * Com resolveDriveAccess, per a les eines MCP: els nodes amb etiqueta efectiva
 * SECRET (lib/drive-classificacio) s'hi veuen com a inexistents.
 */
export async function resolveDriveAccessMcp(
  user: { id: string; role: string },
  ids: readonly string[]
): Promise<Map<string, ResolvedDriveAccess>> {
  const accMap = await getNodesAccess(user, ids);
  const out = await resolveDriveAccess(user, ids);
  for (const id of ids) {
    const c = accMap.get(id)?.classificacio;
    if (c && !allowMCP(c)) out.set(id, { ...out.get(id)!, access: { ok: false, reason: "NOT_FOUND" } });
  }
  return out;
}
