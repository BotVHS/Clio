/**
 * Pintor de la capa «forma» (E6). Mateix codi al navegador i al servidor.
 *
 * Totes les formes es converteixen en una POLILÍNIA (els arcs es mostregen),
 * de manera que el traç animable («dibuixa») només ha de recórrer una fracció
 * de la longitud. El contorn de les formes tancades va cap a dins (com el
 * render geq de clips/forma.ts): es traça centrat sobre la forma reduïda
 * gruix/2.
 */

import type { PropsForma } from "../forma";
import { facilita, progres, rgba } from "./comu";
import type { Ctx2D, OpcionsPintura } from "./tipus";

type Punt = [number, number];

export interface GeometriaForma {
  punts: Punt[];
  tancat: boolean;
}

function arc(out: Punt[], cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number): void {
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
}

/** Polígon regular (o estrella) inscrit a l'el·lipse de la caixa, amb la primera punta a dalt */
function poligon(cx: number, cy: number, rx: number, ry: number, n: number, interior: number | null): Punt[] {
  const out: Punt[] = [];
  const passos = interior != null ? n * 2 : n;
  for (let i = 0; i < passos; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / passos;
    const k = interior != null && i % 2 ? interior : 1;
    out.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return out;
}

/** Cantonades arrodonides d'un polígon tancat (radi en px) */
function arrodoneix(punts: Punt[], r: number): Punt[] {
  if (r <= 0.5 || punts.length < 3) return punts;
  const out: Punt[] = [];
  const n = punts.length;
  for (let i = 0; i < n; i++) {
    const p = punts[i];
    const a = punts[(i - 1 + n) % n];
    const b = punts[(i + 1) % n];
    const da = Math.hypot(a[0] - p[0], a[1] - p[1]);
    const db = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const rr = Math.min(r, da / 2, db / 2);
    const p1: Punt = [p[0] + ((a[0] - p[0]) / da) * rr, p[1] + ((a[1] - p[1]) / da) * rr];
    const p2: Punt = [p[0] + ((b[0] - p[0]) / db) * rr, p[1] + ((b[1] - p[1]) / db) * rr];
    // Bézier quadràtica mostrejada (p1 → p → p2)
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const u = 1 - t;
      out.push([u * u * p1[0] + 2 * u * t * p[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * p[1] + t * t * p2[1]]);
    }
  }
  return out;
}

/**
 * Geometria (px del llenç) d'una forma dins d'una caixa w×h, reduïda `inset`
 * px (per traçar el contorn cap a dins).
 */
export function geometriaForma(p: PropsForma, w: number, h: number, escala: number, inset: number): GeometriaForma {
  const x0 = inset;
  const y0 = inset;
  const ww = Math.max(1, w - inset * 2);
  const hh = Math.max(1, h - inset * 2);
  const cx = w / 2;
  const cy = h / 2;
  switch (p.forma) {
    case "el·lipse": {
      const pts: Punt[] = [];
      arc(pts, cx, cy, ww / 2, hh / 2, -Math.PI / 2, (Math.PI * 3) / 2, 96);
      pts.pop();
      return { punts: pts, tancat: true };
    }
    case "linia":
    case "fletxa":
      return { punts: [[x0, cy], [x0 + ww, cy]], tancat: false };
    case "poligon":
      return { punts: arrodoneix(poligon(cx, cy, ww / 2, hh / 2, p.costats ?? 6, null), p.radi * escala), tancat: true };
    case "estrella":
      return { punts: arrodoneix(poligon(cx, cy, ww / 2, hh / 2, p.costats ?? 5, p.interior ?? 0.45), p.radi * escala), tancat: true };
    case "cami": {
      const pts = (p.punts ?? [[0, 0.5], [1, 0.5]]).map(([x, y]) => [x0 + x * ww, y0 + y * hh] as Punt);
      return { punts: pts, tancat: !!p.tancat };
    }
    default: {
      const r = Math.max(0, Math.min(p.radi * escala - inset, ww / 2, hh / 2));
      if (r <= 0.5) return { punts: [[x0, y0], [x0 + ww, y0], [x0 + ww, y0 + hh], [x0, y0 + hh]], tancat: true };
      const pts: Punt[] = [];
      arc(pts, x0 + ww - r, y0 + r, r, r, -Math.PI / 2, 0, 10);
      arc(pts, x0 + ww - r, y0 + hh - r, r, r, 0, Math.PI / 2, 10);
      arc(pts, x0 + r, y0 + hh - r, r, r, Math.PI / 2, Math.PI, 10);
      arc(pts, x0 + r, y0 + r, r, r, Math.PI, (Math.PI * 3) / 2, 10);
      return { punts: pts, tancat: true };
    }
  }
}

export function longitud(g: GeometriaForma): number {
  let L = 0;
  const n = g.punts.length;
  for (let i = 1; i < n; i++) L += Math.hypot(g.punts[i][0] - g.punts[i - 1][0], g.punts[i][1] - g.punts[i - 1][1]);
  if (g.tancat && n > 2) L += Math.hypot(g.punts[0][0] - g.punts[n - 1][0], g.punts[0][1] - g.punts[n - 1][1]);
  return L;
}

/** Traça la fracció `f` (0..1) de la polilínia. Retorna el punt final i la direcció. */
function traca(ctx: Ctx2D, g: GeometriaForma, f: number): { fi: Punt; angle: number } | null {
  const pts = g.tancat ? [...g.punts, g.punts[0]] : g.punts;
  if (pts.length < 2) return null;
  const L = longitud(g);
  let resta = L * Math.max(0, Math.min(1, f));
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  let fi: Punt = pts[0];
  let angle = Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (d >= resta) {
      const t = d > 0 ? resta / d : 0;
      fi = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      ctx.lineTo(fi[0], fi[1]);
      return { fi, angle };
    }
    resta -= d;
    ctx.lineTo(b[0], b[1]);
    fi = b;
  }
  if (g.tancat && f >= 1) ctx.closePath();
  return { fi, angle };
}

function camiComplet(ctx: Ctx2D, g: GeometriaForma): void {
  ctx.beginPath();
  g.punts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (g.tancat) ctx.closePath();
}

function punta(ctx: Ctx2D, x: number, y: number, angle: number, mida: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(mida * 0.35, 0);
  ctx.lineTo(-mida * 0.9, -mida * 0.75);
  ctx.lineTo(-mida * 0.9, mida * 0.75);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/** Fracció de traç visible i opacitat del farciment a l'instant tRel */
export function estatDibuixa(p: PropsForma, tRel: number): { traç: number; farciment: number } {
  if (!p.dibuixa) return { traç: 1, farciment: 1 };
  const d = p.dibuixa;
  const f = facilita.suau(progres(tRel, d.retard, d.durada));
  if (!d.farcimentDespres) return { traç: f, farciment: 1 };
  return { traç: f, farciment: facilita.suau(progres(tRel, d.retard + d.durada * 0.85, Math.max(0.15, d.durada * 0.3))) };
}

export function pintaForma(ctx: Ctx2D, p: PropsForma, o: OpcionsPintura): void {
  const { w, h, escala } = o;
  ctx.clearRect(0, 0, w, h);
  const obert = p.forma === "linia" || p.forma === "fletxa" || (p.forma === "cami" && !p.tancat);
  const est = estatDibuixa(p, o.tRel);
  ctx.lineJoin = "round";
  ctx.lineCap = obert ? "round" : "butt";

  if (obert) {
    const g = Math.max(1, (p.gruix > 0 ? p.gruix : 8) * escala);
    const color = p.contorn ?? p.farciment ?? "#FFFFFF";
    const mida = g * 2.2;
    const ambFinal = p.forma === "fletxa" && (p.puntes ?? "final") !== "inici";
    const ambInici = p.forma === "fletxa" && (p.puntes === "inici" || p.puntes === "dues");
    // Les puntes no surten de la caixa
    const marge = p.forma === "fletxa" ? mida * 0.4 + g / 2 : g / 2;
    const geo = geometriaForma(p, w, h, escala, 0);
    if (p.forma !== "cami") {
      geo.punts[0][0] = ambInici ? mida * 0.9 + marge : marge;
      geo.punts[1][0] = w - (ambFinal ? mida * 0.9 + marge : marge);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = g;
    if (p.discontinu) ctx.setLineDash([g * 2.5, g * 1.8]);
    const r = traca(ctx, geo, est.traç);
    ctx.stroke();
    ctx.setLineDash([]);
    if (ambInici && est.traç > 0) {
      const a = geo.punts[0];
      const b = geo.punts[1];
      punta(ctx, a[0], a[1], Math.atan2(a[1] - b[1], a[0] - b[0]), mida, color);
    }
    if (ambFinal && r && est.traç > 0.001) punta(ctx, r.fi[0], r.fi[1], r.angle, mida, color);
    return;
  }

  const g = p.contorn && p.gruix > 0 ? p.gruix * escala : 0;
  // Farciment (sobre la forma sencera)
  if (p.farciment && est.farciment > 0) {
    const geo = geometriaForma(p, w, h, escala, 0);
    camiComplet(ctx, geo);
    ctx.fillStyle = rgba(p.farciment, p.opacitatFarciment * est.farciment);
    ctx.fill();
  }
  const colorTraç = p.contorn ?? (p.dibuixa ? (p.farciment ?? "#FFFFFF") : null);
  const gt = g || (p.dibuixa && est.traç < 1 ? Math.max(2, 6 * escala) : 0);
  if (colorTraç && gt > 0 && (g > 0 || est.traç < 1)) {
    const geo = geometriaForma(p, w, h, escala, gt / 2);
    ctx.strokeStyle = colorTraç;
    ctx.lineWidth = gt;
    if (p.discontinu) ctx.setLineDash([gt * 2.5, gt * 1.8]);
    traca(ctx, geo, est.traç);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** La forma canvia amb el temps */
export function formaDinamica(p: PropsForma): boolean {
  return !!p.dibuixa;
}
