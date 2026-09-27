/**
 * Traspàs de propietat del Drive (part pura, testejada a
 * __tests__/drive-handover.test.ts). La part amb BD és a lib/drive-handover.ts.
 */

export type HandoverSharesMode = "reassign" | "delete" | "keep";
export type SharePermis = "LECTURA" | "ESCRIPTURA" | "NOMES_PUJADA";

export interface HandoverNodeRow {
  id: string;
  parentId: string | null;
  ownerId: string | null;
  tipus: string;
  mida: bigint | number | null;
  esCompartit: boolean;
}

export interface HandoverPlan {
  /** Nodes que canvien de propietari */
  nodeIds: string[];
  /** Bytes (fitxers, paperera inclosa) que passen de la quota d'origen a la de destí */
  bytes: bigint;
  /**
   * Arrels del traspàs que cal recol·locar: el seu pare continua sent de
   * l'usuari d'origen (o no en tenen) i quedarien fora de l'arbre del destinatari.
   */
  rootIds: string[];
}

/**
 * Planifica el traspàs dels nodes `nodes` (ja filtrats: tots són de `fromUserId`).
 * `parentOwner`: propietari dels pares que NO formen part del traspàs.
 */
export function planHandover(
  nodes: readonly HandoverNodeRow[],
  fromUserId: string,
  parentOwner: ReadonlyMap<string, string | null>
): HandoverPlan {
  const owned = nodes.filter((n) => n.ownerId === fromUserId);
  const ids = new Set(owned.map((n) => n.id));
  let bytes = BigInt(0);
  const rootIds: string[] = [];
  for (const n of owned) {
    if (n.tipus === "FITXER" && n.mida != null) {
      const b = BigInt(n.mida);
      if (b > BigInt(0)) bytes += b;
    }
    if (n.esCompartit) continue; // l'Espai Comú no es recol·loca
    if (n.parentId === null) rootIds.push(n.id);
    else if (!ids.has(n.parentId) && parentOwner.get(n.parentId) === fromUserId) rootIds.push(n.id);
  }
  return { nodeIds: Array.from(ids), bytes, rootIds };
}

export interface ShareRow {
  id: string;
  nodeId: string;
  permis: SharePermis;
}

export interface SharePlan {
  /** Comparticions de l'usuari d'origen que passen al destinatari */
  reassignIds: string[];
  /** Comparticions a eliminar (redundants o per mode "delete") */
  deleteIds: string[];
  /** Comparticions existents del destinatari que pugen a ESCRIPTURA */
  upgradeIds: string[];
}

/**
 * Què fer amb les comparticions USER rebudes per l'usuari d'origen.
 *  - `toShares`: comparticions USER que el destinatari ja té (nodeId → fila).
 *  - `toOwnedNodeIds`: nodes que (després del traspàs) són del destinatari:
 *    una compartició amb un mateix és redundant i s'elimina.
 * També elimina les comparticions del destinatari sobre nodes que ara són seus.
 */
export function planShares(
  fromShares: readonly ShareRow[],
  toShares: ReadonlyMap<string, ShareRow>,
  toOwnedNodeIds: ReadonlySet<string>,
  mode: HandoverSharesMode
): SharePlan {
  const plan: SharePlan = { reassignIds: [], deleteIds: [], upgradeIds: [] };
  toShares.forEach((s) => {
    if (toOwnedNodeIds.has(s.nodeId)) plan.deleteIds.push(s.id);
  });
  if (mode === "keep") return plan;
  for (const s of fromShares) {
    if (mode === "delete" || toOwnedNodeIds.has(s.nodeId)) {
      plan.deleteIds.push(s.id);
      continue;
    }
    const existing = toShares.get(s.nodeId);
    if (existing) {
      // @@unique([nodeId, userId]): no se'n pot tenir dues; es conserva la més alta
      plan.deleteIds.push(s.id);
      if (s.permis === "ESCRIPTURA" && existing.permis !== "ESCRIPTURA" && !plan.upgradeIds.includes(existing.id)) {
        plan.upgradeIds.push(existing.id);
      }
      continue;
    }
    plan.reassignIds.push(s.id);
  }
  return plan;
}

/** Nom de la carpeta on es recullen les arrels traspassades. */
export function handoverFolderName(fromName: string | null | undefined, now = new Date()): string {
  const nom = (fromName ?? "").replace(/[\\/]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "usuari";
  const d = now.toISOString().slice(0, 10);
  return `Traspàs de ${nom} (${d})`;
}

export function parseSharesMode(v: unknown, fallback: HandoverSharesMode): HandoverSharesMode {
  return v === "reassign" || v === "delete" || v === "keep" ? v : fallback;
}
