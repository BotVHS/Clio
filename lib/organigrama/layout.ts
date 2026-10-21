/**
 * Estructura jeràrquica i auto-layout (dagre) de l'organigrama.
 *
 * Només les connexions de tipus `jerarquia` defineixen l'arbre (superior →
 * subordinat): són les que fan servir l'auto-layout, el plegat de branques i
 * les estadístiques. Les de dependència i coordinació són només visuals.
 */

import dagre from "@dagrejs/dagre";
import type { LayoutDirection, OrgEdge, OrgNode } from "./types";
import { defaultNodeSize } from "./types";

export function isHierarchy(e: OrgEdge): boolean {
  return (e.data?.kind ?? "jerarquia") === "jerarquia";
}

/** Nodes que poden formar part de l'arbre (els grups, textos i formes no). */
export function isTreeNode(n: OrgNode): boolean {
  return n.type === "persona" || n.type === "organ" || n.type === "secretaria" || n.type === "empresa";
}

export interface Tree {
  parentOf: Map<string, string>;
  childrenOf: Map<string, string[]>;
}

export function buildTree(nodes: OrgNode[], edges: OrgEdge[]): Tree {
  const ids = new Set(nodes.map((n) => n.id));
  const parentOf = new Map<string, string>();
  const childrenOf = new Map<string, string[]>();
  for (const e of edges) {
    if (!isHierarchy(e) || !ids.has(e.source) || !ids.has(e.target)) continue;
    if (parentOf.has(e.target)) continue; // només un superior jeràrquic
    parentOf.set(e.target, e.source);
    const list = childrenOf.get(e.source) ?? [];
    list.push(e.target);
    childrenOf.set(e.source, list);
  }
  return { parentOf, childrenOf };
}

/** Tots els descendents (per connexions jeràrquiques), sense incloure el node. */
export function descendants(tree: Tree, id: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>([id]);
  const stack = [...(tree.childrenOf.get(id) ?? [])];
  while (stack.length) {
    const cur = stack.pop()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    out.push(cur);
    stack.push(...(tree.childrenOf.get(cur) ?? []));
  }
  return out;
}

/** Cadena d'avantpassats (del superior immediat cap a l'arrel). */
export function ancestors(tree: Tree, id: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>([id]);
  let cur = tree.parentOf.get(id);
  while (cur && !seen.has(cur)) {
    out.push(cur);
    seen.add(cur);
    cur = tree.parentOf.get(cur);
  }
  return out;
}

/** Cert si connectar source → target (jerarquia) crearia un cicle. */
export function wouldCreateCycle(tree: Tree, source: string, target: string): boolean {
  if (source === target) return true;
  return ancestors(tree, source).includes(target);
}

/** Ids amagats perquè algun avantpassat té la branca plegada. */
export function hiddenByCollapse(nodes: OrgNode[], tree: Tree): Set<string> {
  const hidden = new Set<string>();
  for (const n of nodes) {
    if (n.data.collapsed) descendants(tree, n.id).forEach((d) => hidden.add(d));
  }
  // Els fills d'un grup amagat també s'amaguen
  for (const n of nodes) {
    if (n.parentId && hidden.has(n.parentId)) hidden.add(n.id);
  }
  return hidden;
}

function sizeOf(n: OrgNode): { width: number; height: number } {
  const def = defaultNodeSize(n);
  return {
    width: n.measured?.width ?? n.width ?? def.width,
    height: n.measured?.height ?? n.height ?? def.height,
  };
}

export interface LayoutOptions {
  direction: LayoutDirection;
  rankSep: number;
  nodeSep: number;
  /** Si s'indica, només es reorganitza aquesta branca (l'arrel manté la posició) */
  rootId?: string;
}

/**
 * Reorganitza amb dagre els nodes de l'arbre (i els que hi estan connectats
 * jeràrquicament). Les branques plegades no ocupen espai. Els nodes dins d'un
 * grup, els textos i les formes no es mouen.
 */
export function autoLayout(nodes: OrgNode[], edges: OrgEdge[], opts: LayoutOptions): OrgNode[] {
  const tree = buildTree(nodes, edges);
  const hidden = hiddenByCollapse(nodes, tree);
  let scope: Set<string> | null = null;
  if (opts.rootId) scope = new Set([opts.rootId, ...descendants(tree, opts.rootId)]);

  const candidates = nodes.filter(
    (n) =>
      isTreeNode(n) && !n.parentId && !hidden.has(n.id) && !n.data.locked && (!scope || scope.has(n.id)),
  );
  if (candidates.length === 0) return nodes;
  const inLayout = new Set(candidates.map((n) => n.id));

  const g = new dagre.graphlib.Graph();
  g.setGraph({
    rankdir: opts.direction,
    ranksep: opts.rankSep,
    nodesep: opts.nodeSep,
    marginx: 0,
    marginy: 0,
  });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of candidates) g.setNode(n.id, sizeOf(n));
  for (const e of edges) {
    if (isHierarchy(e) && inLayout.has(e.source) && inLayout.has(e.target) && tree.parentOf.get(e.target) === e.source) {
      g.setEdge(e.source, e.target);
    }
  }
  dagre.layout(g);

  // Conserva la posició de referència: l'arrel de la branca o el primer node del diagrama
  const anchor = opts.rootId ? nodes.find((n) => n.id === opts.rootId) : candidates[0];
  const anchorLaid = anchor ? g.node(anchor.id) : null;
  let dx = 0;
  let dy = 0;
  if (anchor && anchorLaid) {
    const s = sizeOf(anchor);
    dx = anchor.position.x - (anchorLaid.x - s.width / 2);
    dy = anchor.position.y - (anchorLaid.y - s.height / 2);
  }

  return nodes.map((n) => {
    if (!inLayout.has(n.id)) return n;
    const p = g.node(n.id);
    const s = sizeOf(n);
    return { ...n, position: { x: Math.round(p.x - s.width / 2 + dx), y: Math.round(p.y - s.height / 2 + dy) } };
  });
}

/**
 * Posició per a un node nou sense auto-layout: sota el superior (a la dreta del
 * darrer germà) o al costat del node de referència.
 */
export function placeNear(
  nodes: OrgNode[],
  tree: Tree,
  ref: OrgNode,
  relation: "child" | "sibling",
  direction: LayoutDirection,
  gap = { rank: 80, node: 40 },
): { x: number; y: number } {
  const refSize = sizeOf(ref);
  const vertical = direction === "TB" || direction === "BT";
  const sign = direction === "BT" || direction === "RL" ? -1 : 1;
  if (relation === "sibling") {
    return vertical
      ? { x: ref.position.x + refSize.width + gap.node, y: ref.position.y }
      : { x: ref.position.x, y: ref.position.y + refSize.height + gap.node };
  }
  const kids = (tree.childrenOf.get(ref.id) ?? [])
    .map((id) => nodes.find((n) => n.id === id))
    .filter((n): n is OrgNode => !!n);
  if (kids.length) {
    const last = kids.reduce((a, b) =>
      vertical ? (b.position.x > a.position.x ? b : a) : b.position.y > a.position.y ? b : a,
    );
    const s = sizeOf(last);
    return vertical
      ? { x: last.position.x + s.width + gap.node, y: last.position.y }
      : { x: last.position.x, y: last.position.y + s.height + gap.node };
  }
  return vertical
    ? { x: ref.position.x, y: ref.position.y + sign * (refSize.height + gap.rank) }
    : { x: ref.position.x + sign * (refSize.width + gap.rank), y: ref.position.y };
}

export interface OrgStats {
  persones: number;
  ocupats: number;
  vacants: number;
  interins: number;
  organs: number;
  secretaries: number;
  mandatsPerCaducar: number;
  perOrgan: { id: string; nom: string; persones: number; vacants: number; previstos?: number }[];
}

/** Estadístiques del diagrama: persones (incloent membres d'òrgans) i vacants. */
export function computeStats(nodes: OrgNode[], edges: OrgEdge[], now = new Date()): OrgStats {
  const tree = buildTree(nodes, edges);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const limit = now.getTime() + 90 * 24 * 3600 * 1000;
  const s: OrgStats = { persones: 0, ocupats: 0, vacants: 0, interins: 0, organs: 0, secretaries: 0, mandatsPerCaducar: 0, perOrgan: [] };

  const countPersona = (n: OrgNode) => {
    const estat = n.data.estat ?? "OCUPAT";
    return { vacant: estat === "VACANT", interi: estat === "INTERI" || estat === "EN_FUNCIONS" };
  };

  for (const n of nodes) {
    if (n.type === "persona") {
      s.persones++;
      const c = countPersona(n);
      if (c.vacant) s.vacants++;
      else s.ocupats++;
      if (c.interi) s.interins++;
      if (n.data.fiMandat) {
        const t = Date.parse(n.data.fiMandat);
        if (!Number.isNaN(t) && t >= now.getTime() && t <= limit) s.mandatsPerCaducar++;
      }
    } else if (n.type === "organ") {
      s.organs++;
      for (const m of n.data.membres ?? []) {
        s.persones++;
        if (m.vacant) s.vacants++;
        else s.ocupats++;
      }
    } else if (n.type === "secretaria") {
      s.secretaries++;
    }
  }

  for (const n of nodes) {
    if (n.type !== "organ" && n.type !== "secretaria") continue;
    let persones = 0;
    let vacants = 0;
    for (const m of n.data.membres ?? []) {
      persones++;
      if (m.vacant) vacants++;
    }
    for (const id of descendants(tree, n.id)) {
      const d = byId.get(id);
      if (d?.type === "persona") {
        persones++;
        if (countPersona(d).vacant) vacants++;
      }
    }
    s.perOrgan.push({ id: n.id, nom: n.data.nom ?? "(sense nom)", persones, vacants, previstos: n.data.membresPrevistos });
  }
  s.perOrgan.sort((a, b) => b.vacants - a.vacants || b.persones - a.persones);
  return s;
}
