/**
 * Vista de mapa mental: disposició radial equilibrada (branques a esquerra i
 * dreta de l'arrel, com XMind/MindNode), colors per branca i profunditat.
 */

import { buildTree, hiddenByCollapse, isTreeNode, type Tree } from "./layout";
import type { OrgEdge, OrgNode } from "./types";

type XY = { x: number; y: number };

/** Colors per a les branques de primer nivell (s'hereten cap avall). */
export const BRANCH_CYCLE = ["cel", "verd", "ambre", "rosa", "violeta", "turquesa", "vermell", "oliva", "blau", "pissarra"];

/** Mida aproximada d'un node al mapa mental segons la profunditat (abans de mesurar-lo). */
export function mindmapDefaultSize(depth: number): { width: number; height: number } {
  if (depth === 0) return { width: 240, height: 64 };
  if (depth === 1) return { width: 200, height: 48 };
  return { width: 180, height: 38 };
}

export interface MindmapInfo {
  depth: Map<string, number>;
  /** Color (id de paleta o hex) de la branca de cada node */
  color: Map<string, string>;
  /** Costat respecte de l'arrel: 1 dreta, -1 esquerra, 0 arrel */
  side: Map<string, number>;
}

/** Profunditat, color i costat de cada node de l'arbre. */
export function mindmapInfo(nodes: OrgNode[], edges: OrgEdge[], tree: Tree = buildTree(nodes, edges)): MindmapInfo {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const depth = new Map<string, number>();
  const color = new Map<string, string>();
  const side = new Map<string, number>();
  const roots = nodes.filter((n) => isTreeNode(n) && !tree.parentOf.has(n.id));
  roots.forEach((root) => {
    const rootColor = root.data.color ?? "blau";
    depth.set(root.id, 0);
    color.set(root.id, rootColor);
    side.set(root.id, 0);
    const stack: { id: string; d: number; c: string; s: number }[] = [];
    (tree.childrenOf.get(root.id) ?? []).forEach((kid, i) => {
      const k = byId.get(kid);
      const s = k && k.position.x + (k.measured?.width ?? 0) / 2 < root.position.x + (root.measured?.width ?? 0) / 2 ? -1 : 1;
      stack.push({ id: kid, d: 1, c: k?.data.color ?? BRANCH_CYCLE[i % BRANCH_CYCLE.length], s });
    });
    while (stack.length) {
      const cur = stack.pop()!;
      if (depth.has(cur.id)) continue;
      depth.set(cur.id, cur.d);
      color.set(cur.id, cur.c);
      side.set(cur.id, cur.s);
      (tree.childrenOf.get(cur.id) ?? []).forEach((kid) => {
        const k = byId.get(kid);
        stack.push({ id: kid, d: cur.d + 1, c: k?.data.color ?? cur.c, s: cur.s });
      });
    }
  });
  return { depth, color, side };
}

export interface MindmapLayoutOptions {
  levelGap: number;
  siblingGap: number;
  /** Si s'indica, només es reorganitza la branca d'aquest node */
  rootId?: string;
}

/**
 * Disposa l'arbre com a mapa mental. Els fills de l'arrel es reparteixen
 * entre la dreta i l'esquerra equilibrant l'alçada de les branques; cada
 * branca creix cap enfora. Les arrels addicionals es col·loquen a sota.
 */
export function mindmapLayout(nodes: OrgNode[], edges: OrgEdge[], opts: MindmapLayoutOptions): OrgNode[] {
  const tree = buildTree(nodes, edges);
  const hidden = hiddenByCollapse(nodes, tree);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const info = mindmapInfo(nodes, edges, tree);
  const usable = (id: string) => {
    const n = byId.get(id);
    return !!n && isTreeNode(n) && !n.parentId && !hidden.has(id) && !n.data.locked;
  };
  const size = (id: string) => {
    const n = byId.get(id)!;
    const def = mindmapDefaultSize(info.depth.get(id) ?? 2);
    return { width: n.measured?.width ?? def.width, height: n.measured?.height ?? def.height };
  };
  const kids = (id: string) => (byId.get(id)?.data.collapsed ? [] : (tree.childrenOf.get(id) ?? []).filter(usable));

  const heightMemo = new Map<string, number>();
  const subtreeHeight = (id: string): number => {
    const memo = heightMemo.get(id);
    if (memo !== undefined) return memo;
    const ks = kids(id);
    const own = size(id).height;
    const h = ks.length ? Math.max(own, ks.reduce((s, k) => s + subtreeHeight(k), 0) + opts.siblingGap * (ks.length - 1)) : own;
    heightMemo.set(id, h);
    return h;
  };

  const centers = new Map<string, XY>();
  const placeSide = (ids: string[], parentCenter: XY, parentWidth: number, dir: 1 | -1) => {
    if (!ids.length) return;
    const total = ids.reduce((s, k) => s + subtreeHeight(k), 0) + opts.siblingGap * (ids.length - 1);
    let y = parentCenter.y - total / 2;
    ids.forEach((id) => {
      const h = subtreeHeight(id);
      const w = size(id).width;
      const c = { x: parentCenter.x + dir * (parentWidth / 2 + opts.levelGap + w / 2), y: y + h / 2 };
      centers.set(id, c);
      placeSide(kids(id), c, w, dir);
      y += h + opts.siblingGap;
    });
  };

  const centerOf = (id: string): XY => {
    const n = byId.get(id)!;
    const s = size(id);
    return { x: n.position.x + s.width / 2, y: n.position.y + s.height / 2 };
  };

  if (opts.rootId && usable(opts.rootId)) {
    // Només una branca: creix cap al costat on ja es troba respecte del seu superior
    const id = opts.rootId;
    const parent = tree.parentOf.get(id);
    const c = centerOf(id);
    const dir: 1 | -1 = parent && centerOf(parent).x > c.x ? -1 : 1;
    placeSide(kids(id), c, size(id).width, dir);
  } else {
    const roots = nodes.filter((n) => usable(n.id) && !(tree.parentOf.has(n.id) && usable(tree.parentOf.get(n.id)!)));
    let nextTop: number | null = null;
    roots.forEach((root) => {
      const ks = kids(root.id);
      // Repartiment equilibrat: cada fill va al costat amb menys alçada acumulada
      const right: string[] = [];
      const left: string[] = [];
      let hr = 0;
      let hl = 0;
      ks.forEach((k) => {
        const h = subtreeHeight(k);
        if (hr <= hl) {
          right.push(k);
          hr += h + opts.siblingGap;
        } else {
          left.push(k);
          hl += h + opts.siblingGap;
        }
      });
      const rs = size(root.id);
      let c = centerOf(root.id);
      const half = Math.max(hr, hl, rs.height) / 2;
      if (nextTop !== null) c = { x: c.x, y: nextTop + half };
      centers.set(root.id, c);
      placeSide(right, c, rs.width, 1);
      placeSide(left, c, rs.width, -1);
      nextTop = c.y + half + 160;
    });
  }

  return nodes.map((n) => {
    const c = centers.get(n.id);
    if (!c) return n;
    const s = size(n.id);
    return { ...n, position: { x: Math.round(c.x - s.width / 2), y: Math.round(c.y - s.height / 2) } };
  });
}

/** Posició d'un node nou al mapa mental (fill o germà), sense reorganitzar la resta. */
export function mindmapPlaceNear(
  nodes: OrgNode[],
  tree: Tree,
  ref: OrgNode,
  relation: "child" | "sibling",
  levelGap = 90,
  siblingGap = 18,
): XY {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const w = (n: OrgNode) => n.measured?.width ?? 180;
  const h = (n: OrgNode) => n.measured?.height ?? 38;
  const cx = (n: OrgNode) => n.position.x + w(n) / 2;
  if (relation === "sibling") return { x: ref.position.x, y: ref.position.y + h(ref) + siblingGap };
  const parent = tree.parentOf.get(ref.id);
  const kids = (tree.childrenOf.get(ref.id) ?? []).map((id) => byId.get(id)).filter((n): n is OrgNode => !!n);
  let dir: 1 | -1 = 1;
  if (parent && byId.get(parent)) dir = cx(ref) >= cx(byId.get(parent)!) ? 1 : -1;
  else {
    const r = kids.filter((k) => cx(k) >= cx(ref)).length;
    dir = r <= kids.length - r ? 1 : -1;
  }
  const sameSide = kids.filter((k) => (cx(k) >= cx(ref) ? 1 : -1) === dir);
  const x = dir === 1 ? ref.position.x + w(ref) + levelGap : ref.position.x - levelGap - 180;
  if (sameSide.length) {
    const last = sameSide.reduce((a, b) => (b.position.y > a.position.y ? b : a));
    return { x: last.position.x, y: last.position.y + h(last) + siblingGap };
  }
  return { x, y: ref.position.y + (h(ref) - 38) / 2 };
}
