/**
 * Geometries predefinides (noms OOXML prstGeom) → camins SVG en coordenades de
 * la forma (0..w, 0..h). Isomòrfic. Les geometries desconegudes es dibuixen com
 * a rectangle (però es conserva el nom en desar).
 */

import type { CustomPath } from "./model";

export interface GeoPath { d: string; fill?: "norm" | "none" | "darken" | "lighten"; stroke?: boolean }

type Adj = Record<string, number> | undefined;

const f = (n: number) => (Math.round(n * 100) / 100).toString();

function a(adj: Adj, key: string, def: number): number {
  const v = adj?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : def;
}

function poly(pts: [number, number][], close = true): string {
  return pts.map((p, i) => `${i ? "L" : "M"}${f(p[0])} ${f(p[1])}`).join(" ") + (close ? " Z" : "");
}

function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  return `M${f(cx - rx)} ${f(cy)} A${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)} A${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)} Z`;
}

function roundRectPath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (rr <= 0) return poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  return `M${f(x + rr)} ${f(y)} H${f(x + w - rr)} A${f(rr)} ${f(rr)} 0 0 1 ${f(x + w)} ${f(y + rr)} V${f(y + h - rr)} A${f(rr)} ${f(rr)} 0 0 1 ${f(x + w - rr)} ${f(y + h)} H${f(x + rr)} A${f(rr)} ${f(rr)} 0 0 1 ${f(x)} ${f(y + h - rr)} V${f(y + rr)} A${f(rr)} ${f(rr)} 0 0 1 ${f(x + rr)} ${f(y)} Z`;
}

function regular(n: number, w: number, h: number, rot = -90, scaleY = 1): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const t = ((rot + (360 / n) * i) * Math.PI) / 180;
    pts.push([w / 2 + (w / 2) * Math.cos(t), h / 2 + (h / 2) * scaleY * Math.sin(t)]);
  }
  return poly(pts);
}

function star(n: number, w: number, h: number, inner: number): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < n * 2; i++) {
    const t = ((-90 + (180 / n) * i) * Math.PI) / 180;
    const r = i % 2 === 0 ? 1 : inner;
    pts.push([w / 2 + (w / 2) * r * Math.cos(t), h / 2 + (h / 2) * r * Math.sin(t)]);
  }
  return poly(pts);
}

/** Retorna els camins SVG d'una geometria predefinida */
export function presetPaths(geometry: string, w: number, h: number, adj?: Adj): GeoPath[] {
  const ss = Math.min(w, h);
  const W = w, H = h;
  switch (geometry) {
    case "rect":
    case "flowChartProcess":
    case "textBox":
      return [{ d: poly([[0, 0], [W, 0], [W, H], [0, H]]) }];
    case "roundRect":
      return [{ d: roundRectPath(0, 0, W, H, ss * a(adj, "adj", 16667) / 100000) }];
    case "flowChartAlternateProcess":
      return [{ d: roundRectPath(0, 0, W, H, ss * 0.1667) }];
    case "round1Rect": {
      const r = ss * a(adj, "adj", 16667) / 100000;
      return [{ d: `M0 0 H${f(W - r)} A${f(r)} ${f(r)} 0 0 1 ${f(W)} ${f(r)} V${f(H)} H0 Z` }];
    }
    case "round2SameRect": {
      const r = ss * a(adj, "adj1", 16667) / 100000;
      return [{ d: `M${f(r)} 0 H${f(W - r)} A${f(r)} ${f(r)} 0 0 1 ${f(W)} ${f(r)} V${f(H)} H0 V${f(r)} A${f(r)} ${f(r)} 0 0 1 ${f(r)} 0 Z` }];
    }
    case "snip1Rect": {
      const s = ss * a(adj, "adj", 16667) / 100000;
      return [{ d: poly([[0, 0], [W - s, 0], [W, s], [W, H], [0, H]]) }];
    }
    case "snip2SameRect": {
      const s = ss * a(adj, "adj1", 16667) / 100000;
      return [{ d: poly([[s, 0], [W - s, 0], [W, s], [W, H], [0, H], [0, s]]) }];
    }
    case "snipRoundRect": {
      const r = ss * a(adj, "adj1", 16667) / 100000, s = ss * a(adj, "adj2", 16667) / 100000;
      return [{ d: `M${f(r)} 0 H${f(W - s)} L${f(W)} ${f(s)} V${f(H)} H0 V${f(r)} A${f(r)} ${f(r)} 0 0 1 ${f(r)} 0 Z` }];
    }
    case "plaque": {
      const r = ss * a(adj, "adj", 16667) / 100000;
      return [{ d: `M${f(r)} 0 H${f(W - r)} A${f(r)} ${f(r)} 0 0 0 ${f(W)} ${f(r)} V${f(H - r)} A${f(r)} ${f(r)} 0 0 0 ${f(W - r)} ${f(H)} H${f(r)} A${f(r)} ${f(r)} 0 0 0 0 ${f(H - r)} V${f(r)} A${f(r)} ${f(r)} 0 0 0 ${f(r)} 0 Z` }];
    }
    case "ellipse":
    case "flowChartConnector":
      return [{ d: ellipsePath(W / 2, H / 2, W / 2, H / 2) }];
    case "triangle":
    case "flowChartExtract": {
      const ax = W * a(adj, "adj", 50000) / 100000;
      return [{ d: poly([[ax, 0], [W, H], [0, H]]) }];
    }
    case "flowChartMerge":
      return [{ d: poly([[0, 0], [W, 0], [W / 2, H]]) }];
    case "rtTriangle":
      return [{ d: poly([[0, 0], [W, H], [0, H]]) }];
    case "diamond":
    case "flowChartDecision":
      return [{ d: poly([[W / 2, 0], [W, H / 2], [W / 2, H], [0, H / 2]]) }];
    case "parallelogram":
    case "flowChartInputOutput": {
      const o = geometry === "parallelogram" ? ss * a(adj, "adj", 25000) / 100000 : W * 0.2;
      return [{ d: poly([[o, 0], [W, 0], [W - o, H], [0, H]]) }];
    }
    case "trapezoid": {
      const o = ss * a(adj, "adj", 25000) / 100000;
      return [{ d: poly([[o, 0], [W - o, 0], [W, H], [0, H]]) }];
    }
    case "flowChartManualOperation":
      return [{ d: poly([[0, 0], [W, 0], [W * 0.8, H], [W * 0.2, H]]) }];
    case "pentagon":
      return [{ d: regular(5, W, H) }];
    case "hexagon": {
      const o = ss * a(adj, "adj", 25000) / 100000;
      return [{ d: poly([[o, 0], [W - o, 0], [W, H / 2], [W - o, H], [o, H], [0, H / 2]]) }];
    }
    case "flowChartPreparation":
      return [{ d: poly([[W * 0.2, 0], [W * 0.8, 0], [W, H / 2], [W * 0.8, H], [W * 0.2, H], [0, H / 2]]) }];
    case "heptagon": return [{ d: regular(7, W, H) }];
    case "octagon": {
      const o = ss * a(adj, "adj", 29289) / 100000;
      return [{ d: poly([[o, 0], [W - o, 0], [W, o], [W, H - o], [W - o, H], [o, H], [0, H - o], [0, o]]) }];
    }
    case "decagon": return [{ d: regular(10, W, H, 0) }];
    case "dodecagon": return [{ d: regular(12, W, H, 0) }];
    case "star4": return [{ d: star(4, W, H, a(adj, "adj", 12500) / 50000) }];
    case "star5": return [{ d: star(5, W, H, 0.382) }];
    case "star6": return [{ d: star(6, W, H, 0.577) }];
    case "star7": return [{ d: star(7, W, H, 0.6) }];
    case "star8": return [{ d: star(8, W, H, 0.75) }];
    case "star10": return [{ d: star(10, W, H, 0.8) }];
    case "star12": return [{ d: star(12, W, H, 0.8) }];
    case "star16": return [{ d: star(16, W, H, 0.85) }];
    case "star24": return [{ d: star(24, W, H, 0.85) }];
    case "star32": return [{ d: star(32, W, H, 0.9) }];
    case "irregularSeal1":
    case "irregularSeal2":
      return [{ d: poly([[0.4, 0.15], [0.52, 0], [0.6, 0.2], [0.85, 0.08], [0.78, 0.32], [1, 0.42], [0.8, 0.55], [0.95, 0.8], [0.68, 0.72], [0.6, 1], [0.45, 0.78], [0.2, 0.95], [0.25, 0.68], [0, 0.6], [0.2, 0.45], [0.05, 0.22], [0.3, 0.28]].map(([x, y]) => [x * W, y * H] as [number, number])) }];
    case "plus":
    case "mathPlus": {
      const t = geometry === "plus" ? ss * a(adj, "adj", 25000) / 100000 : ss * 0.2;
      const cx = W / 2, cy = H / 2;
      if (geometry === "plus") return [{ d: poly([[t, 0], [W - t, 0], [W - t, t], [W, t], [W, H - t], [W - t, H - t], [W - t, H], [t, H], [t, H - t], [0, H - t], [0, t], [t, t]]) }];
      const hw = t / 2, m = ss * 0.1;
      return [{ d: poly([[cx - hw, m], [cx + hw, m], [cx + hw, cy - hw], [W - m, cy - hw], [W - m, cy + hw], [cx + hw, cy + hw], [cx + hw, H - m], [cx - hw, H - m], [cx - hw, cy + hw], [m, cy + hw], [m, cy - hw], [cx - hw, cy - hw]]) }];
    }
    case "mathMinus": {
      const t = H * 0.2;
      return [{ d: poly([[W * 0.1, H / 2 - t / 2], [W * 0.9, H / 2 - t / 2], [W * 0.9, H / 2 + t / 2], [W * 0.1, H / 2 + t / 2]]) }];
    }
    case "mathMultiply": {
      const t = ss * 0.12;
      const c = [W / 2, H / 2];
      const pts: [number, number][] = [];
      const arm = ss * 0.42;
      for (const ang of [45, 135, 225, 315]) {
        const r = (ang * Math.PI) / 180;
        const dx = Math.cos(r), dy = Math.sin(r), px = -dy, py = dx;
        pts.push([c[0] + px * t + dx * t, c[1] + py * t + dy * t]);
        pts.push([c[0] + dx * arm + px * t, c[1] + dy * arm + py * t]);
        pts.push([c[0] + dx * arm - px * t, c[1] + dy * arm - py * t]);
      }
      return [{ d: poly(pts) }];
    }
    case "mathDivide": {
      const t = H * 0.12, r = ss * 0.1;
      return [{ d: poly([[W * 0.1, H / 2 - t / 2], [W * 0.9, H / 2 - t / 2], [W * 0.9, H / 2 + t / 2], [W * 0.1, H / 2 + t / 2]]) + " " + ellipsePath(W / 2, H * 0.22, r, r) + " " + ellipsePath(W / 2, H * 0.78, r, r) }];
    }
    case "mathEqual": {
      const t = H * 0.14;
      return [{ d: poly([[W * 0.1, H * 0.32], [W * 0.9, H * 0.32], [W * 0.9, H * 0.32 + t], [W * 0.1, H * 0.32 + t]]) + " " + poly([[W * 0.1, H * 0.68 - t], [W * 0.9, H * 0.68 - t], [W * 0.9, H * 0.68], [W * 0.1, H * 0.68]]) }];
    }
    case "mathNotEqual": {
      const t = H * 0.12;
      return [{ d: poly([[W * 0.1, H * 0.3], [W * 0.9, H * 0.3], [W * 0.9, H * 0.3 + t], [W * 0.1, H * 0.3 + t]]) + " " + poly([[W * 0.1, H * 0.7 - t], [W * 0.9, H * 0.7 - t], [W * 0.9, H * 0.7], [W * 0.1, H * 0.7]]) + " " + poly([[W * 0.62, H * 0.05], [W * 0.72, H * 0.1], [W * 0.38, H * 0.95], [W * 0.28, H * 0.9]]) }];
    }
    case "rightArrow":
    case "leftArrow":
    case "upArrow":
    case "downArrow": {
      const horiz = geometry === "rightArrow" || geometry === "leftArrow";
      const L = horiz ? W : H, T = horiz ? H : W;
      const shaft = T * a(adj, "adj1", 50000) / 100000;
      const head = Math.min(L, ss * a(adj, "adj2", 50000) / 100000);
      const y1 = (T - shaft) / 2, y2 = (T + shaft) / 2;
      let pts: [number, number][] = [[0, y1], [L - head, y1], [L - head, 0], [L, T / 2], [L - head, T], [L - head, y2], [0, y2]];
      if (geometry === "leftArrow" || geometry === "upArrow") pts = pts.map(([x, y]) => [L - x, y]);
      if (!horiz) pts = pts.map(([x, y]) => [y, x]);
      return [{ d: poly(pts) }];
    }
    case "leftRightArrow":
    case "upDownArrow": {
      const horiz = geometry === "leftRightArrow";
      const L = horiz ? W : H, T = horiz ? H : W;
      const shaft = T * a(adj, "adj1", 50000) / 100000;
      const head = Math.min(L / 2, ss * a(adj, "adj2", 50000) / 100000);
      const y1 = (T - shaft) / 2, y2 = (T + shaft) / 2;
      let pts: [number, number][] = [[0, T / 2], [head, 0], [head, y1], [L - head, y1], [L - head, 0], [L, T / 2], [L - head, T], [L - head, y2], [head, y2], [head, T]];
      if (!horiz) pts = pts.map(([x, y]) => [y, x]);
      return [{ d: poly(pts) }];
    }
    case "quadArrow": {
      const cx = W / 2, cy = H / 2, s = ss * 0.11, hd = ss * 0.22, hw = ss * 0.22;
      return [{ d: poly([[cx, 0], [cx + hw, hd], [cx + s, hd], [cx + s, cy - s], [W - hd, cy - s], [W - hd, cy - hw], [W, cy], [W - hd, cy + hw], [W - hd, cy + s], [cx + s, cy + s], [cx + s, H - hd], [cx + hw, H - hd], [cx, H], [cx - hw, H - hd], [cx - s, H - hd], [cx - s, cy + s], [hd, cy + s], [hd, cy + hw], [0, cy], [hd, cy - hw], [hd, cy - s], [cx - s, cy - s], [cx - s, hd], [cx - hw, hd]]) }];
    }
    case "notchedRightArrow": {
      const shaft = H * a(adj, "adj1", 50000) / 100000, head = Math.min(W, ss * a(adj, "adj2", 50000) / 100000);
      const y1 = (H - shaft) / 2, y2 = (H + shaft) / 2, notch = (shaft / 2) * (head / (H / 2));
      return [{ d: poly([[0, y1], [W - head, y1], [W - head, 0], [W, H / 2], [W - head, H], [W - head, y2], [0, y2], [notch, H / 2]]) }];
    }
    case "stripedRightArrow": {
      const shaft = H * 0.5, head = Math.min(W, ss * 0.5), y1 = (H - shaft) / 2, y2 = (H + shaft) / 2, u = ss * 0.06;
      return [{ d: poly([[0, y1], [u, y1], [u, y2], [0, y2]]) + " " + poly([[u * 2, y1], [u * 3, y1], [u * 3, y2], [u * 2, y2]]) + " " + poly([[u * 4, y1], [W - head, y1], [W - head, 0], [W, H / 2], [W - head, H], [W - head, y2], [u * 4, y2]]) }];
    }
    case "homePlate": {
      const t = Math.min(W, ss * a(adj, "adj", 50000) / 100000);
      return [{ d: poly([[0, 0], [W - t, 0], [W, H / 2], [W - t, H], [0, H]]) }];
    }
    case "chevron": {
      const t = Math.min(W, ss * a(adj, "adj", 50000) / 100000);
      return [{ d: poly([[0, 0], [W - t, 0], [W, H / 2], [W - t, H], [0, H], [t, H / 2]]) }];
    }
    case "bentArrow": {
      const t = ss * 0.25, hd = ss * 0.25;
      return [{ d: `M0 ${f(H)} V${f(H * 0.45)} Q0 ${f(t * 0.4)} ${f(t * 1.4)} ${f(t * 0.4)} H${f(W - hd)} V0 L${f(W)} ${f(t * 0.9)} L${f(W - hd)} ${f(t * 1.8)} V${f(t * 1.4)} H${f(t * 1.6)} Q${f(t)} ${f(t * 1.4)} ${f(t)} ${f(H * 0.5)} V${f(H)} Z` }];
    }
    case "uturnArrow": {
      const t = ss * 0.25, hd = ss * 0.25;
      return [{ d: `M0 ${f(H)} V${f(H * 0.4)} A${f(W * 0.38)} ${f(H * 0.4)} 0 0 1 ${f(W * 0.76)} ${f(H * 0.4)} V${f(H * 0.55)} H${f(W)} L${f(W * 0.76 - t / 2 + hd / 2)} ${f(H * 0.85)} L${f(W * 0.52 - hd / 2)} ${f(H * 0.55)} H${f(W * 0.76 - t)} V${f(H * 0.4)} A${f(W * 0.38 - t)} ${f(H * 0.4 - t)} 0 0 0 ${f(t)} ${f(H * 0.4)} V${f(H)} Z` }];
    }
    case "curvedRightArrow":
      return [{ d: `M0 ${f(H)} Q0 ${f(H * 0.2)} ${f(W * 0.7)} ${f(H * 0.2)} V0 L${f(W)} ${f(H * 0.35)} L${f(W * 0.7)} ${f(H * 0.7)} V${f(H * 0.5)} Q${f(W * 0.25)} ${f(H * 0.5)} ${f(W * 0.25)} ${f(H)} Z` }];
    case "heart":
      return [{ d: `M${f(W / 2)} ${f(H * 0.25)} C${f(W / 2)} ${f(H * 0.05)} ${f(W * 0.05)} ${f(-H * 0.05)} ${f(W * 0.02)} ${f(H * 0.3)} C${f(0)} ${f(H * 0.55)} ${f(W * 0.3)} ${f(H * 0.75)} ${f(W / 2)} ${f(H)} C${f(W * 0.7)} ${f(H * 0.75)} ${f(W)} ${f(H * 0.55)} ${f(W * 0.98)} ${f(H * 0.3)} C${f(W * 0.95)} ${f(-H * 0.05)} ${f(W / 2)} ${f(H * 0.05)} ${f(W / 2)} ${f(H * 0.25)} Z` }];
    case "lightningBolt":
      return [{ d: poly([[0.39, 0], [0.62, 0.3], [0.53, 0.35], [0.78, 0.6], [0.7, 0.64], [1, 1], [0.48, 0.71], [0.58, 0.66], [0.22, 0.45], [0.33, 0.39], [0, 0.18]].map(([x, y]) => [x * W, y * H] as [number, number])) }];
    case "sun": {
      const parts: string[] = [ellipsePath(W / 2, H / 2, W * 0.25, H * 0.25)];
      for (let i = 0; i < 8; i++) {
        const t = (i * 45 * Math.PI) / 180, t1 = t - 0.12, t2 = t + 0.12;
        parts.push(poly([[W / 2 + W * 0.5 * Math.cos(t), H / 2 + H * 0.5 * Math.sin(t)], [W / 2 + W * 0.33 * Math.cos(t1), H / 2 + H * 0.33 * Math.sin(t1)], [W / 2 + W * 0.33 * Math.cos(t2), H / 2 + H * 0.33 * Math.sin(t2)]]));
      }
      return [{ d: parts.join(" ") }];
    }
    case "moon":
      return [{ d: `M${f(W)} 0 A${f(W)} ${f(H / 2)} 0 0 0 ${f(W)} ${f(H)} A${f(W * 0.5)} ${f(H / 2)} 0 0 1 ${f(W)} 0 Z` }];
    case "cloud":
    case "cloudCallout": {
      const d = `M${f(W * 0.2)} ${f(H * 0.85)} C${f(-W * 0.05)} ${f(H * 0.85)} ${f(-W * 0.02)} ${f(H * 0.5)} ${f(W * 0.12)} ${f(H * 0.48)} C${f(W * 0.05)} ${f(H * 0.2)} ${f(W * 0.3)} ${f(H * 0.08)} ${f(W * 0.42)} ${f(H * 0.2)} C${f(W * 0.5)} ${f(H * -0.02)} ${f(W * 0.75)} ${f(H * 0.02)} ${f(W * 0.75)} ${f(H * 0.2)} C${f(W * 0.95)} ${f(H * 0.15)} ${f(W * 1.02)} ${f(H * 0.4)} ${f(W * 0.92)} ${f(H * 0.52)} C${f(W * 1.04)} ${f(H * 0.7)} ${f(W * 0.9)} ${f(H * 0.92)} ${f(W * 0.72)} ${f(H * 0.85)} C${f(W * 0.62)} ${f(H * 1.02)} ${f(W * 0.35)} ${f(H * 1.02)} ${f(W * 0.2)} ${f(H * 0.85)} Z`;
      if (geometry === "cloud") return [{ d }];
      const tx = W / 2 + W * a(adj, "adj1", -20833) / 100000, ty = H / 2 + H * a(adj, "adj2", 62500) / 100000;
      return [{ d: d + " " + ellipsePath(tx, ty, ss * 0.04, ss * 0.04) + " " + ellipsePath((tx + W * 0.35) / 2 + W * 0.05, (ty + H * 0.8) / 2, ss * 0.07, ss * 0.07) }];
    }
    case "donut": {
      const t = ss * a(adj, "adj", 25000) / 100000;
      return [{ d: ellipsePath(W / 2, H / 2, W / 2, H / 2) + " " + `M${f(t)} ${f(H / 2)} A${f(W / 2 - t)} ${f(H / 2 - t)} 0 1 1 ${f(W - t)} ${f(H / 2)} A${f(W / 2 - t)} ${f(H / 2 - t)} 0 1 1 ${f(t)} ${f(H / 2)} Z` }];
    }
    case "noSmoking": {
      const t = ss * 0.18;
      return [{ d: ellipsePath(W / 2, H / 2, W / 2, H / 2) + " " + ellipsePath(W / 2, H / 2, W / 2 - t, H / 2 - t) + " " + poly([[W * 0.25, H * 0.18], [W * 0.82, H * 0.75], [W * 0.75, H * 0.82], [W * 0.18, H * 0.25]]) }];
    }
    case "blockArc": {
      const t = ss * 0.25;
      return [{ d: `M0 ${f(H / 2)} A${f(W / 2)} ${f(H / 2)} 0 0 1 ${f(W)} ${f(H / 2)} H${f(W - t)} A${f(W / 2 - t)} ${f(H / 2 - t)} 0 0 0 ${f(t)} ${f(H / 2)} Z` }];
    }
    case "arc":
      return [{ d: `M${f(W / 2)} 0 A${f(W / 2)} ${f(H / 2)} 0 0 1 ${f(W)} ${f(H / 2)}`, fill: "none" }];
    case "pie": {
      return [{ d: `M${f(W / 2)} ${f(H / 2)} L${f(W)} ${f(H / 2)} A${f(W / 2)} ${f(H / 2)} 0 1 1 ${f(W / 2)} 0 Z` }];
    }
    case "chord":
      return [{ d: `M${f(W * 0.85)} ${f(H * 0.85)} A${f(W / 2)} ${f(H / 2)} 0 1 1 ${f(W * 0.85)} ${f(H * 0.15)} Z` }];
    case "teardrop":
      return [{ d: `M${f(W / 2)} 0 H${f(W)} V${f(H / 2)} A${f(W / 2)} ${f(H / 2)} 0 1 1 ${f(W / 2)} 0 Z` }];
    case "frame": {
      const t = ss * a(adj, "adj1", 12500) / 100000;
      return [{ d: poly([[0, 0], [W, 0], [W, H], [0, H]]) + " " + poly([[t, t], [t, H - t], [W - t, H - t], [W - t, t]]) }];
    }
    case "halfFrame": {
      const t = ss * 0.25;
      return [{ d: poly([[0, 0], [W, 0], [W - t, t], [t, t], [t, H - t], [0, H]]) }];
    }
    case "corner": {
      const t = ss * 0.5;
      return [{ d: poly([[0, 0], [t, 0], [t, H - t], [W, H - t], [W, H], [0, H]]) }];
    }
    case "diagStripe":
      return [{ d: poly([[0, H * 0.5], [W * 0.5, 0], [W, 0], [0, H]]) }];
    case "can":
    case "flowChartMagneticDisk": {
      const ry = Math.min(H * 0.25, ss * a(adj, "adj", 25000) / 200000);
      return [
        { d: `M0 ${f(ry)} A${f(W / 2)} ${f(ry)} 0 0 0 ${f(W)} ${f(ry)} V${f(H - ry)} A${f(W / 2)} ${f(ry)} 0 0 1 0 ${f(H - ry)} Z` },
        { d: ellipsePath(W / 2, ry, W / 2, ry), fill: "lighten" },
      ];
    }
    case "cube": {
      const d = ss * a(adj, "adj", 25000) / 100000;
      return [
        { d: poly([[0, d], [W - d, d], [W - d, H], [0, H]]) },
        { d: poly([[0, d], [d, 0], [W, 0], [W - d, d]]), fill: "lighten" },
        { d: poly([[W - d, d], [W, 0], [W, H - d], [W - d, H]]), fill: "darken" },
      ];
    }
    case "bevel": {
      const d = ss * 0.125;
      return [
        { d: poly([[0, 0], [W, 0], [W, H], [0, H]]) },
        { d: poly([[0, 0], [W, 0], [W - d, d], [d, d]]), fill: "lighten" },
        { d: poly([[W, 0], [W, H], [W - d, H - d], [W - d, d]]), fill: "darken" },
      ];
    }
    case "foldedCorner": {
      const d = ss * 0.1667;
      return [
        { d: poly([[0, 0], [W, 0], [W, H - d], [W - d, H], [0, H]]) },
        { d: poly([[W - d, H], [W - d * 0.8, H - d * 0.8], [W, H - d]]), fill: "darken" },
      ];
    }
    case "smileyFace":
      return [
        { d: ellipsePath(W / 2, H / 2, W / 2, H / 2) },
        { d: ellipsePath(W * 0.35, H * 0.38, ss * 0.05, ss * 0.05) + " " + ellipsePath(W * 0.65, H * 0.38, ss * 0.05, ss * 0.05), fill: "darken" },
        { d: `M${f(W * 0.28)} ${f(H * 0.65)} Q${f(W / 2)} ${f(H * 0.85)} ${f(W * 0.72)} ${f(H * 0.65)}`, fill: "none" },
      ];
    case "flowChartDocument":
      return [{ d: `M0 0 H${f(W)} V${f(H * 0.83)} C${f(W * 0.7)} ${f(H * 0.7)} ${f(W * 0.35)} ${f(H * 1.05)} 0 ${f(H * 0.9)} Z` }];
    case "flowChartMultidocument":
      return [{ d: `M0 ${f(H * 0.12)} H${f(W * 0.88)} V${f(H * 0.85)} C${f(W * 0.6)} ${f(H * 0.75)} ${f(W * 0.3)} ${f(H * 1.05)} 0 ${f(H * 0.92)} Z M${f(W * 0.06)} ${f(H * 0.12)} V${f(H * 0.06)} H${f(W * 0.94)} V${f(H * 0.75)} H${f(W * 0.88)} M${f(W * 0.12)} ${f(H * 0.06)} V0 H${f(W)} V${f(H * 0.68)} H${f(W * 0.94)}` }];
    case "flowChartTerminator":
      return [{ d: roundRectPath(0, 0, W, H, Math.min(H / 2, W / 2)) }];
    case "flowChartPredefinedProcess":
      return [{ d: poly([[0, 0], [W, 0], [W, H], [0, H]]) + ` M${f(W * 0.12)} 0 V${f(H)} M${f(W * 0.88)} 0 V${f(H)}` }];
    case "flowChartInternalStorage":
      return [{ d: poly([[0, 0], [W, 0], [W, H], [0, H]]) + ` M${f(W * 0.15)} 0 V${f(H)} M0 ${f(H * 0.15)} H${f(W)}` }];
    case "flowChartManualInput":
      return [{ d: poly([[0, H * 0.2], [W, 0], [W, H], [0, H]]) }];
    case "flowChartOffpageConnector":
      return [{ d: poly([[0, 0], [W, 0], [W, H * 0.8], [W / 2, H], [0, H * 0.8]]) }];
    case "flowChartPunchedCard":
      return [{ d: poly([[W * 0.2, 0], [W, 0], [W, H], [0, H], [0, H * 0.2]]) }];
    case "flowChartDelay":
      return [{ d: `M0 0 H${f(W / 2)} A${f(W / 2)} ${f(H / 2)} 0 0 1 ${f(W / 2)} ${f(H)} H0 Z` }];
    case "flowChartSort":
      return [{ d: poly([[W / 2, 0], [W, H / 2], [W / 2, H], [0, H / 2]]) + ` M0 ${f(H / 2)} H${f(W)}` }];
    case "flowChartCollate":
      return [{ d: poly([[0, 0], [W, 0], [0, H], [W, H]]) }];
    case "flowChartOr":
      return [{ d: ellipsePath(W / 2, H / 2, W / 2, H / 2) + ` M${f(W / 2)} 0 V${f(H)} M0 ${f(H / 2)} H${f(W)}` }];
    case "flowChartSummingJunction":
      return [{ d: ellipsePath(W / 2, H / 2, W / 2, H / 2) + ` M${f(W * 0.15)} ${f(H * 0.15)} L${f(W * 0.85)} ${f(H * 0.85)} M${f(W * 0.85)} ${f(H * 0.15)} L${f(W * 0.15)} ${f(H * 0.85)}` }];
    case "flowChartOnlineStorage":
      return [{ d: `M${f(W * 0.17)} 0 H${f(W)} A${f(W * 0.17)} ${f(H / 2)} 0 0 0 ${f(W)} ${f(H)} H${f(W * 0.17)} A${f(W * 0.17)} ${f(H / 2)} 0 0 1 ${f(W * 0.17)} 0 Z` }];
    case "wave":
    case "doubleWave": {
      const amp = H * (geometry === "wave" ? 0.125 : 0.0625);
      return [{ d: `M0 ${f(amp)} C${f(W / 3)} ${f(-amp * 2)} ${f((W * 2) / 3)} ${f(amp * 4)} ${f(W)} ${f(amp)} V${f(H - amp)} C${f((W * 2) / 3)} ${f(H + amp * 2)} ${f(W / 3)} ${f(H - amp * 4)} 0 ${f(H - amp)} Z` }];
    }
    case "ribbon2":
    case "ribbon": {
      const e = W * 0.12, d = H * 0.2;
      return [{ d: poly([[0, d], [e * 1.6, d], [e * 1.6, 0], [W - e * 1.6, 0], [W - e * 1.6, d], [W, d], [W - e, (H + d) / 2], [W, H], [W - e * 1.6, H], [W - e * 1.6, H - d], [e * 1.6, H - d], [e * 1.6, H], [0, H], [e, (H + d) / 2]]) }];
    }
    case "wedgeRectCallout":
    case "wedgeRoundRectCallout":
    case "wedgeEllipseCallout": {
      const tx = W / 2 + W * a(adj, "adj1", -20833) / 100000;
      const ty = H / 2 + H * a(adj, "adj2", 62500) / 100000;
      // Base de la punta: al costat més proper
      let body: string;
      if (geometry === "wedgeEllipseCallout") {
        const ang = Math.atan2((ty - H / 2) / H, (tx - W / 2) / W);
        const p1 = [W / 2 + (W / 2) * Math.cos(ang - 0.25), H / 2 + (H / 2) * Math.sin(ang - 0.25)];
        const p2 = [W / 2 + (W / 2) * Math.cos(ang + 0.25), H / 2 + (H / 2) * Math.sin(ang + 0.25)];
        body = `M${f(p2[0])} ${f(p2[1])} A${f(W / 2)} ${f(H / 2)} 0 1 1 ${f(p1[0])} ${f(p1[1])} L${f(tx)} ${f(ty)} Z`;
        return [{ d: body }];
      }
      const r = geometry === "wedgeRoundRectCallout" ? ss * 0.1667 : 0;
      const pts: string[] = [];
      const below = ty > H, above = ty < 0, right = tx > W, left = tx < 0;
      // Contorn amb la punta inserida al costat corresponent
      pts.push(`M${f(r)} 0`);
      if (above) pts.push(`H${f(W * 0.35)} L${f(tx)} ${f(ty)} L${f(W * 0.55)} 0`);
      pts.push(`H${f(W - r)}`);
      if (r) pts.push(`A${f(r)} ${f(r)} 0 0 1 ${f(W)} ${f(r)}`);
      if (right && !above && !below) pts.push(`V${f(H * 0.35)} L${f(tx)} ${f(ty)} L${f(W)} ${f(H * 0.6)}`);
      pts.push(`V${f(H - r)}`);
      if (r) pts.push(`A${f(r)} ${f(r)} 0 0 1 ${f(W - r)} ${f(H)}`);
      if (below || (!above && !right && !left)) pts.push(`H${f(tx < W / 2 ? W * 0.4 : W * 0.7)} L${f(tx)} ${f(ty)} L${f(tx < W / 2 ? W * 0.2 : W * 0.5)} ${f(H)}`);
      pts.push(`H${f(r)}`);
      if (r) pts.push(`A${f(r)} ${f(r)} 0 0 1 0 ${f(H - r)}`);
      if (left && !above && !below) pts.push(`V${f(H * 0.6)} L${f(tx)} ${f(ty)} L0 ${f(H * 0.35)}`);
      pts.push(`V${f(r)}`);
      if (r) pts.push(`A${f(r)} ${f(r)} 0 0 1 ${f(r)} 0`);
      pts.push("Z");
      return [{ d: pts.join(" ") }];
    }
    case "leftBracket":
      return [{ d: `M${f(W)} 0 Q0 0 0 ${f(H * 0.1)} V${f(H * 0.9)} Q0 ${f(H)} ${f(W)} ${f(H)}`, fill: "none" }];
    case "rightBracket":
      return [{ d: `M0 0 Q${f(W)} 0 ${f(W)} ${f(H * 0.1)} V${f(H * 0.9)} Q${f(W)} ${f(H)} 0 ${f(H)}`, fill: "none" }];
    case "leftBrace":
      return [{ d: `M${f(W)} 0 Q${f(W / 2)} 0 ${f(W / 2)} ${f(H * 0.1)} V${f(H * 0.4)} Q${f(W / 2)} ${f(H / 2)} 0 ${f(H / 2)} Q${f(W / 2)} ${f(H / 2)} ${f(W / 2)} ${f(H * 0.6)} V${f(H * 0.9)} Q${f(W / 2)} ${f(H)} ${f(W)} ${f(H)}`, fill: "none" }];
    case "rightBrace":
      return [{ d: `M0 0 Q${f(W / 2)} 0 ${f(W / 2)} ${f(H * 0.1)} V${f(H * 0.4)} Q${f(W / 2)} ${f(H / 2)} ${f(W)} ${f(H / 2)} Q${f(W / 2)} ${f(H / 2)} ${f(W / 2)} ${f(H * 0.6)} V${f(H * 0.9)} Q${f(W / 2)} ${f(H)} 0 ${f(H)}`, fill: "none" }];
    case "bracketPair": {
      const r = ss * 0.1667;
      return [{ d: `M${f(r)} ${f(H)} A${f(r)} ${f(r)} 0 0 1 0 ${f(H - r)} V${f(r)} A${f(r)} ${f(r)} 0 0 1 ${f(r)} 0 M${f(W - r)} 0 A${f(r)} ${f(r)} 0 0 1 ${f(W)} ${f(r)} V${f(H - r)} A${f(r)} ${f(r)} 0 0 1 ${f(W - r)} ${f(H)}`, fill: "none" }];
    }
    case "bracePair": {
      const q = W * 0.08;
      return [{ d: `M${f(q * 2)} 0 Q${f(q)} 0 ${f(q)} ${f(H * 0.1)} V${f(H * 0.4)} Q${f(q)} ${f(H / 2)} 0 ${f(H / 2)} Q${f(q)} ${f(H / 2)} ${f(q)} ${f(H * 0.6)} V${f(H * 0.9)} Q${f(q)} ${f(H)} ${f(q * 2)} ${f(H)} M${f(W - q * 2)} 0 Q${f(W - q)} 0 ${f(W - q)} ${f(H * 0.1)} V${f(H * 0.4)} Q${f(W - q)} ${f(H / 2)} ${f(W)} ${f(H / 2)} Q${f(W - q)} ${f(H / 2)} ${f(W - q)} ${f(H * 0.6)} V${f(H * 0.9)} Q${f(W - q)} ${f(H)} ${f(W - q * 2)} ${f(H)}`, fill: "none" }];
    }
    case "line":
    case "straightConnector1":
    case "bentConnector2":
    case "bentConnector3":
    case "curvedConnector3":
      if (geometry === "bentConnector3") return [{ d: `M0 0 H${f(W / 2)} V${f(H)} H${f(W)}`, fill: "none" }];
      if (geometry === "bentConnector2") return [{ d: `M0 0 H${f(W)} V${f(H)}`, fill: "none" }];
      if (geometry === "curvedConnector3") return [{ d: `M0 0 C${f(W / 2)} 0 ${f(W / 2)} ${f(H)} ${f(W)} ${f(H)}`, fill: "none" }];
      return [{ d: `M0 0 L${f(W)} ${f(H)}`, fill: "none" }];
    default:
      return [{ d: poly([[0, 0], [W, 0], [W, H], [0, H]]) }];
  }
}

/** Geometries que són línies (sense emplenament, els extrems són els vèrtexs) */
export function isLineGeometry(g: string): boolean {
  return g === "line" || g === "straightConnector1" || g.startsWith("bentConnector") || g.startsWith("curvedConnector") || g === "arc";
}

/** Converteix camins personalitzats (custGeom) a SVG escalats a w×h */
export function customPathsToSvg(paths: CustomPath[], w: number, h: number): GeoPath[] {
  return paths.map((p) => {
    const sx = p.w ? w / p.w : 1, sy = p.h ? h / p.h : 1;
    const d = p.cmds.map((c) => {
      switch (c[0]) {
        case "M": return `M${f(c[1] * sx)} ${f(c[2] * sy)}`;
        case "L": return `L${f(c[1] * sx)} ${f(c[2] * sy)}`;
        case "C": return `C${f(c[1] * sx)} ${f(c[2] * sy)} ${f(c[3] * sx)} ${f(c[4] * sy)} ${f(c[5] * sx)} ${f(c[6] * sy)}`;
        case "Q": return `Q${f(c[1] * sx)} ${f(c[2] * sy)} ${f(c[3] * sx)} ${f(c[4] * sy)}`;
        default: return "Z";
      }
    }).join(" ");
    return { d, fill: p.fill === false ? "none" : "norm", stroke: p.stroke !== false };
  });
}

/** Rectangle interior per al text (algunes formes el redueixen) */
export function textRect(geometry: string, w: number, h: number): { x: number; y: number; w: number; h: number } {
  switch (geometry) {
    case "ellipse":
    case "flowChartConnector":
    case "wedgeEllipseCallout":
      return { x: w * 0.146, y: h * 0.146, w: w * 0.708, h: h * 0.708 };
    case "triangle":
      return { x: w * 0.25, y: h * 0.5, w: w * 0.5, h: h * 0.5 };
    case "diamond":
    case "flowChartDecision":
      return { x: w * 0.25, y: h * 0.25, w: w * 0.5, h: h * 0.5 };
    case "star5": case "star6": case "star7": case "star8":
      return { x: w * 0.25, y: h * 0.3, w: w * 0.5, h: h * 0.45 };
    case "rightArrow": case "leftArrow":
      return { x: 0, y: h * 0.25, w: w * 0.8, h: h * 0.5 };
    case "chevron": case "homePlate":
      return { x: w * 0.1, y: 0, w: w * 0.7, h };
    default:
      return { x: 0, y: 0, w, h };
  }
}

/** Galeria de formes per categories (etiquetes en català) */
export const SHAPE_GALLERY: { category: string; shapes: { id: string; label: string }[] }[] = [
  {
    category: "Línies",
    shapes: [
      { id: "line", label: "Línia" },
      { id: "straightConnector1", label: "Fletxa" },
      { id: "bentConnector3", label: "Connector en angle" },
      { id: "curvedConnector3", label: "Connector corbat" },
      { id: "arc", label: "Arc" },
    ],
  },
  {
    category: "Rectangles",
    shapes: [
      { id: "rect", label: "Rectangle" },
      { id: "roundRect", label: "Rectangle arrodonit" },
      { id: "snip1Rect", label: "Rectangle amb cantonada retallada" },
      { id: "snip2SameRect", label: "Rectangle amb cantonades retallades" },
      { id: "round1Rect", label: "Rectangle amb cantonada arrodonida" },
      { id: "round2SameRect", label: "Rectangle amb cantonades superiors arrodonides" },
      { id: "snipRoundRect", label: "Rectangle retallat i arrodonit" },
    ],
  },
  {
    category: "Formes bàsiques",
    shapes: [
      { id: "ellipse", label: "El·lipse" }, { id: "triangle", label: "Triangle" }, { id: "rtTriangle", label: "Triangle rectangle" },
      { id: "parallelogram", label: "Paral·lelogram" }, { id: "trapezoid", label: "Trapezi" }, { id: "diamond", label: "Rombe" },
      { id: "pentagon", label: "Pentàgon" }, { id: "hexagon", label: "Hexàgon" }, { id: "heptagon", label: "Heptàgon" },
      { id: "octagon", label: "Octàgon" }, { id: "decagon", label: "Decàgon" }, { id: "dodecagon", label: "Dodecàgon" },
      { id: "pie", label: "Sector" }, { id: "chord", label: "Corda" }, { id: "teardrop", label: "Llàgrima" },
      { id: "frame", label: "Marc" }, { id: "halfFrame", label: "Mig marc" }, { id: "corner", label: "Forma en L" },
      { id: "diagStripe", label: "Franja diagonal" }, { id: "plus", label: "Creu" }, { id: "plaque", label: "Placa" },
      { id: "can", label: "Cilindre" }, { id: "cube", label: "Cub" }, { id: "bevel", label: "Bisell" },
      { id: "donut", label: "Anella" }, { id: "noSmoking", label: "Símbol de prohibit" }, { id: "blockArc", label: "Arc de bloc" },
      { id: "foldedCorner", label: "Cantonada doblegada" }, { id: "smileyFace", label: "Cara somrient" }, { id: "heart", label: "Cor" },
      { id: "lightningBolt", label: "Llamp" }, { id: "sun", label: "Sol" }, { id: "moon", label: "Lluna" }, { id: "cloud", label: "Núvol" },
      { id: "bracketPair", label: "Parèntesis" }, { id: "bracePair", label: "Claus" },
      { id: "leftBracket", label: "Claudàtor esquerre" }, { id: "rightBracket", label: "Claudàtor dret" },
      { id: "leftBrace", label: "Clau esquerra" }, { id: "rightBrace", label: "Clau dreta" },
    ],
  },
  {
    category: "Fletxes de bloc",
    shapes: [
      { id: "rightArrow", label: "Fletxa dreta" }, { id: "leftArrow", label: "Fletxa esquerra" }, { id: "upArrow", label: "Fletxa amunt" },
      { id: "downArrow", label: "Fletxa avall" }, { id: "leftRightArrow", label: "Fletxa doble horitzontal" }, { id: "upDownArrow", label: "Fletxa doble vertical" },
      { id: "quadArrow", label: "Fletxa en quatre direccions" }, { id: "notchedRightArrow", label: "Fletxa dentada" }, { id: "stripedRightArrow", label: "Fletxa ratllada" },
      { id: "bentArrow", label: "Fletxa doblegada" }, { id: "uturnArrow", label: "Fletxa en U" }, { id: "curvedRightArrow", label: "Fletxa corbada" },
      { id: "homePlate", label: "Pentàgon (fletxa)" }, { id: "chevron", label: "Xebró" },
    ],
  },
  {
    category: "Formes d'equació",
    shapes: [
      { id: "mathPlus", label: "Més" }, { id: "mathMinus", label: "Menys" }, { id: "mathMultiply", label: "Multiplicació" },
      { id: "mathDivide", label: "Divisió" }, { id: "mathEqual", label: "Igual" }, { id: "mathNotEqual", label: "Diferent" },
    ],
  },
  {
    category: "Diagrama de flux",
    shapes: [
      { id: "flowChartProcess", label: "Procés" }, { id: "flowChartAlternateProcess", label: "Procés alternatiu" }, { id: "flowChartDecision", label: "Decisió" },
      { id: "flowChartInputOutput", label: "Dades" }, { id: "flowChartPredefinedProcess", label: "Procés predefinit" }, { id: "flowChartInternalStorage", label: "Emmagatzematge intern" },
      { id: "flowChartDocument", label: "Document" }, { id: "flowChartMultidocument", label: "Diversos documents" }, { id: "flowChartTerminator", label: "Terminador" },
      { id: "flowChartPreparation", label: "Preparació" }, { id: "flowChartManualInput", label: "Entrada manual" }, { id: "flowChartManualOperation", label: "Operació manual" },
      { id: "flowChartConnector", label: "Connector" }, { id: "flowChartOffpageConnector", label: "Connector fora de pàgina" }, { id: "flowChartPunchedCard", label: "Targeta" },
      { id: "flowChartSummingJunction", label: "Unió de suma" }, { id: "flowChartOr", label: "O" }, { id: "flowChartCollate", label: "Intercalar" },
      { id: "flowChartSort", label: "Ordenar" }, { id: "flowChartExtract", label: "Extreure" }, { id: "flowChartMerge", label: "Combinar" },
      { id: "flowChartOnlineStorage", label: "Dades emmagatzemades" }, { id: "flowChartDelay", label: "Retard" }, { id: "flowChartMagneticDisk", label: "Disc magnètic" },
    ],
  },
  {
    category: "Estrelles i bàndoles",
    shapes: [
      { id: "irregularSeal1", label: "Explosió" }, { id: "star4", label: "Estrella de 4 puntes" }, { id: "star5", label: "Estrella de 5 puntes" },
      { id: "star6", label: "Estrella de 6 puntes" }, { id: "star7", label: "Estrella de 7 puntes" }, { id: "star8", label: "Estrella de 8 puntes" },
      { id: "star10", label: "Estrella de 10 puntes" }, { id: "star12", label: "Estrella de 12 puntes" }, { id: "star16", label: "Estrella de 16 puntes" },
      { id: "star24", label: "Estrella de 24 puntes" }, { id: "star32", label: "Estrella de 32 puntes" }, { id: "ribbon2", label: "Bàndola" },
      { id: "wave", label: "Ona" }, { id: "doubleWave", label: "Ona doble" },
    ],
  },
  {
    category: "Llegendes",
    shapes: [
      { id: "wedgeRectCallout", label: "Llegenda rectangular" }, { id: "wedgeRoundRectCallout", label: "Llegenda arrodonida" },
      { id: "wedgeEllipseCallout", label: "Llegenda ovalada" }, { id: "cloudCallout", label: "Llegenda en núvol" },
    ],
  },
];

const SHAPE_LABELS = new Map(SHAPE_GALLERY.flatMap((c) => c.shapes.map((s) => [s.id, s.label] as const)));
export function shapeLabel(id: string): string {
  return SHAPE_LABELS.get(id) ?? (id === "custom" ? "Forma lliure" : "Forma");
}
