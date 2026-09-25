/**
 * Comparació de dues versions d'un organigrama: persones, òrgans i
 * secretaries afegits, eliminats o modificats (nom, càrrec, estat, superior…).
 */

import { buildTree, isTreeNode } from "./layout";
import { ESTAT_LABELS, NODE_KIND_LABELS, type OrgDocument, type OrgNode, type OrgNodeKind } from "./types";

export interface DiffItem {
  id: string;
  label: string;
  tipus: string;
}

export interface DiffResult {
  added: DiffItem[];
  removed: DiffItem[];
  changed: (DiffItem & { canvis: string[] })[];
}

const labelOf = (n: OrgNode) =>
  n.type === "persona" ? n.data.nom || (n.data.estat === "VACANT" ? `Vacant (${n.data.carrec ?? "sense càrrec"})` : n.data.carrec || "Sense nom") : n.data.nom || "Sense nom";

const item = (n: OrgNode): DiffItem => ({ id: n.id, label: labelOf(n), tipus: NODE_KIND_LABELS[n.type as OrgNodeKind] });

/** Canvis de `before` a `after`. */
export function diffDocuments(before: Pick<OrgDocument, "nodes" | "edges">, after: Pick<OrgDocument, "nodes" | "edges">): DiffResult {
  const a = before.nodes.filter(isTreeNode);
  const b = after.nodes.filter(isTreeNode);
  const aById = new Map(a.map((n) => [n.id, n]));
  const bById = new Map(b.map((n) => [n.id, n]));
  const ta = buildTree(before.nodes, before.edges);
  const tb = buildTree(after.nodes, after.edges);
  const nameIn = (map: Map<string, OrgNode>, id: string | undefined) => {
    const n = id ? map.get(id) : undefined;
    return n ? labelOf(n) : "cap";
  };

  const result: DiffResult = { added: [], removed: [], changed: [] };
  b.forEach((n) => {
    if (!aById.has(n.id)) result.added.push(item(n));
  });
  a.forEach((n) => {
    if (!bById.has(n.id)) result.removed.push(item(n));
  });
  b.forEach((n) => {
    const o = aById.get(n.id);
    if (!o) return;
    const canvis: string[] = [];
    const txt = (v: unknown) => (v === undefined || v === null || v === "" ? "—" : String(v));
    if ((o.data.nom ?? "") !== (n.data.nom ?? "")) canvis.push(`Nom: ${txt(o.data.nom)} → ${txt(n.data.nom)}`);
    if ((o.data.carrec ?? "") !== (n.data.carrec ?? "")) canvis.push(`Càrrec: ${txt(o.data.carrec)} → ${txt(n.data.carrec)}`);
    if ((o.data.estat ?? "OCUPAT") !== (n.data.estat ?? "OCUPAT")) {
      canvis.push(`Estat: ${ESTAT_LABELS[o.data.estat ?? "OCUPAT"]} → ${ESTAT_LABELS[n.data.estat ?? "OCUPAT"]}`);
    }
    if ((o.data.territori ?? "") !== (n.data.territori ?? "")) canvis.push(`Territori: ${txt(o.data.territori)} → ${txt(n.data.territori)}`);
    if (o.type !== n.type) canvis.push(`Tipus: ${NODE_KIND_LABELS[o.type as OrgNodeKind]} → ${NODE_KIND_LABELS[n.type as OrgNodeKind]}`);
    const pa = ta.parentOf.get(n.id);
    const pb = tb.parentOf.get(n.id);
    if (pa !== pb) canvis.push(`Superior: ${nameIn(aById, pa)} → ${nameIn(bById, pb)}`);
    const ma = (o.data.membres ?? []).map((m) => `${m.nom}|${m.carrec}|${m.vacant}`).join(";");
    const mb = (n.data.membres ?? []).map((m) => `${m.nom}|${m.carrec}|${m.vacant}`).join(";");
    if (ma !== mb) canvis.push(`Membres: ${o.data.membres?.length ?? 0} → ${n.data.membres?.length ?? 0} (llista modificada)`);
    if (canvis.length) result.changed.push({ ...item(n), canvis });
  });
  return result;
}
