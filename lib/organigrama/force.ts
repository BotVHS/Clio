/**
 * Disposició "orgànica" per a l'estil de node en xarxa (cercles): simulació
 * senzilla de forces (repulsió entre nodes + molla a cada connexió), sense
 * dependències externes. Pensada per a grafs generals (no només arbres):
 * fa servir totes les connexions, no només les jeràrquiques.
 */

import type { OrgEdge, OrgNode } from "./types";

export interface ForceLayoutOptions {
  /** Longitud de repòs de les molles (connexions) */
  linkDistance: number;
  iterations: number;
}

export function forceLayout(nodes: OrgNode[], edges: OrgEdge[], opts: ForceLayoutOptions): OrgNode[] {
  const movable = nodes.filter((n) => !n.parentId && !n.data.locked && n.type !== "text" && n.type !== "grup");
  if (movable.length < 2) return nodes;

  const pos = new Map(movable.map((n) => [n.id, { x: n.position.x, y: n.position.y }]));
  const ids = movable.map((n) => n.id);
  const links = edges.filter((e) => pos.has(e.source) && pos.has(e.target));
  const repulsion = opts.linkDistance * opts.linkDistance * 6;

  for (let iter = 0; iter < opts.iterations; iter++) {
    const cool = 1 - iter / opts.iterations;
    const disp = new Map(ids.map((id) => [id, { x: 0, y: 0 }]));

    // Repulsió entre tots els parells (O(n²): adequat fins a uns centenars de nodes)
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = pos.get(ids[i])!;
        const b = pos.get(ids[j])!;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1) {
          dx = Math.random() - 0.5;
          dy = Math.random() - 0.5;
          d2 = 1;
        }
        const f = repulsion / d2;
        const d = Math.sqrt(d2);
        const fx = (dx / d) * f;
        const fy = (dy / d) * f;
        disp.get(ids[i])!.x += fx;
        disp.get(ids[i])!.y += fy;
        disp.get(ids[j])!.x -= fx;
        disp.get(ids[j])!.y -= fy;
      }
    }

    // Molla a cada connexió, cap a la longitud de repòs
    for (const e of links) {
      const a = pos.get(e.source)!;
      const b = pos.get(e.target)!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const f = (d - opts.linkDistance) * 0.06;
      const fx = (dx / d) * f;
      const fy = (dy / d) * f;
      disp.get(e.source)!.x += fx;
      disp.get(e.source)!.y += fy;
      disp.get(e.target)!.x -= fx;
      disp.get(e.target)!.y -= fy;
    }

    for (const id of ids) {
      const p = pos.get(id)!;
      const d = disp.get(id)!;
      p.x += d.x * cool * 0.5;
      p.y += d.y * cool * 0.5;
    }
  }

  return nodes.map((n) => (pos.has(n.id) ? { ...n, position: { x: Math.round(pos.get(n.id)!.x), y: Math.round(pos.get(n.id)!.y) } } : n));
}
