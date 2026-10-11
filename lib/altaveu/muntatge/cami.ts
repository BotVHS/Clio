/**
 * Altaveu v3 (C7) — CAMINS DE MOVIMENT (purs): interpolació espacial de la
 * posició (x, y) d'un clip amb `cami: "corba"` a través dels seus fotogrames
 * clau, amb nanses de Bézier editables al visor.
 *
 *   - Els NODES del camí són els instants amb fotograma clau de "x" o de "y"
 *     (la posició de cada node és la que avaluen els fotogrames clau).
 *   - El progrés temporal entre dos nodes segueix l'easing del node (el de "x"
 *     o, si no en té, el de "y"): el camí no canvia el ritme, només la forma.
 *   - Les nanses es desen a l'extensió `p3.nanses` del clip (desplaçaments
 *     normalitzats a la sortida respecte del node); sense nanses, Catmull-Rom.
 *
 * L'expansor «cami» (lib/altaveu/expansors/cami.ts) converteix el camí en
 * fotogrames clau lineals densos de "x" i "y", que l'escena (previsualització)
 * i el planificador (render) ja saben fer: les dues bandes coincideixen.
 */

import type { Clip, Interpolacio, Keyframe, Keyframes } from "../edicio";
import { avaluaKeyframes, easing } from "../temps";

export const CLAU_NANSES = "p3.nanses";

export interface NansaCami {
  /** temps relatiu del node (s) */
  t: number;
  ent?: [number, number] | null;
  sor?: [number, number] | null;
}

export interface NodeCami {
  t: number;
  x: number;
  y: number;
  interp: Interpolacio;
  bezier?: [number, number, number, number];
  ent: [number, number];
  sor: [number, number];
  /** les nanses són de l'usuari (no automàtiques) */
  manual: boolean;
}

const r4 = (x: number) => Math.round(x * 10000) / 10000;

export function nansesDe(c: Pick<Clip, "ext">): NansaCami[] {
  const v = c.ext?.[CLAU_NANSES];
  return Array.isArray(v) ? (v as NansaCami[]) : [];
}

/** Nodes del camí d'un clip (≥ 2 per tenir camí) amb les nanses resoltes. */
export function nodesCami(c: Pick<Clip, "keyframes" | "ext"> & { transform?: { x: number; y: number } }, kfs: Keyframes | undefined = c.keyframes): NodeCami[] {
  const kx = kfs?.x ?? [];
  const ky = kfs?.y ?? [];
  const ts = Array.from(new Set([...kx.map((k) => k.t), ...ky.map((k) => k.t)])).sort((a, b) => a - b);
  const bx = c.transform?.x ?? 0.5;
  const by = c.transform?.y ?? 0.5;
  const nanses = nansesDe(c);
  const nodes: NodeCami[] = ts.map((t) => {
    const kf = kx.find((k) => Math.abs(k.t - t) < 1e-4) ?? ky.find((k) => Math.abs(k.t - t) < 1e-4);
    return { t, x: avaluaKeyframes(kx, t, bx), y: avaluaKeyframes(ky, t, by), interp: kf?.interp ?? "lineal", ...(kf?.bezier ? { bezier: kf.bezier } : {}), ent: [0, 0], sor: [0, 0], manual: false };
  });
  // Tangents automàtiques (Catmull-Rom / 6) i nanses de l'usuari
  nodes.forEach((n, i) => {
    const a = nodes[Math.max(0, i - 1)];
    const b = nodes[Math.min(nodes.length - 1, i + 1)];
    const tx = (b.x - a.x) / 6;
    const ty = (b.y - a.y) / 6;
    n.ent = [r4(-tx), r4(-ty)];
    n.sor = [r4(tx), r4(ty)];
    const u = nanses.find((h) => Math.abs(h.t - n.t) < 1e-3);
    if (u) {
      if (u.ent) n.ent = u.ent;
      if (u.sor) n.sor = u.sor;
      n.manual = !!(u.ent || u.sor);
    }
  });
  return nodes;
}

function bez(p0: number, p1: number, p2: number, p3: number, s: number): number {
  const u = 1 - s;
  return u * u * u * p0 + 3 * u * u * s * p1 + 3 * u * s * s * p2 + s * s * s * p3;
}

/** Posició sobre el camí a l'instant relatiu tRel. */
export function puntCami(nodes: NodeCami[], tRel: number): { x: number; y: number } {
  if (!nodes.length) return { x: 0.5, y: 0.5 };
  if (tRel <= nodes[0].t) return { x: nodes[0].x, y: nodes[0].y };
  const ult = nodes[nodes.length - 1];
  if (tRel >= ult.t) return { x: ult.x, y: ult.y };
  let i = 0;
  while (i < nodes.length - 2 && tRel >= nodes[i + 1].t) i++;
  const a = nodes[i];
  const b = nodes[i + 1];
  const d = b.t - a.t;
  const s = d > 0 ? easing(a.interp, (tRel - a.t) / d, a.bezier) : 1;
  return { x: bez(a.x, a.x + a.sor[0], b.x + b.ent[0], b.x, s), y: bez(a.y, a.y + a.sor[1], b.y + b.ent[1], b.y, s) };
}

/** Punts de la corba per dibuixar-la al visor (normalitzats) */
export function polilineaCami(nodes: NodeCami[], perTram = 24): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    for (let j = 0; j <= perTram; j++) {
      const s = j / perTram;
      if (i > 0 && j === 0) continue;
      out.push({ x: bez(a.x, a.x + a.sor[0], b.x + b.ent[0], b.x, s), y: bez(a.y, a.y + a.sor[1], b.y + b.ent[1], b.y, s) });
    }
  }
  return out;
}

/**
 * Fotogrames clau densos (lineals) de x i y que segueixen el camí. `mostres`
 * per segon (com a mínim 4 i com a molt 24 per tram). Retorna null si no cal
 * (menys de 3 nodes i cap nansa manual: la recta ja és el camí).
 */
export function keyframesDeCami(c: Pick<Clip, "keyframes" | "ext"> & { transform?: { x: number; y: number } }, mostres = 12): { x: Keyframe[]; y: Keyframe[] } | null {
  const nodes = nodesCami(c);
  if (nodes.length < 2) return null;
  if (nodes.length < 3 && !nodes.some((n) => n.manual)) return null;
  const x: Keyframe[] = [];
  const y: Keyframe[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const n = Math.max(4, Math.min(24, Math.ceil((b.t - a.t) * mostres)));
    for (let j = 0; j < n; j++) {
      const t = a.t + ((b.t - a.t) * j) / n;
      const p = puntCami(nodes, t);
      x.push({ t: Math.round(t * 1000) / 1000, v: r4(p.x), interp: "lineal" });
      y.push({ t: Math.round(t * 1000) / 1000, v: r4(p.y), interp: "lineal" });
    }
  }
  const ult = nodes[nodes.length - 1];
  x.push({ t: ult.t, v: ult.x, interp: "lineal" });
  y.push({ t: ult.t, v: ult.y, interp: "lineal" });
  // sense duplicats de t (arrodoniment)
  const neta = (l: Keyframe[]) => l.filter((k, i) => i === 0 || k.t > l[i - 1].t);
  return { x: neta(x), y: neta(y) };
}
