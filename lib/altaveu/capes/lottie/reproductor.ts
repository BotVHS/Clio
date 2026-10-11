/**
 * Reproductor LLEUGER de Lottie per a Canvas 2D (E3). El mateix codi pinta la
 * previsualització (navegador) i el render (servidor, @napi-rs/canvas per CPU):
 * cap dependència de DOM ni de GPU, determinista.
 *
 * Subconjunt suportat (./tipus.ts): capes de forma, nul·les i sòlides amb
 * pares; transformacions (àncora, posició, escala, rotació, opacitat) amb
 * fotogrames clau Bézier o mantinguts; rectangles, el·lipses, camins Bézier
 * (també animats), estrelles i polígons; farciment, traç i retall de traç.
 * Tota la geometria s'aplana a polilínies (corbes mostrejades), així el retall
 * de traç és exacte i no cal Path2D. El que no se suporta s'ignora i
 * `analitzaLottie` ho llista (la UI n'avisa en pujar un fitxer).
 */

import { cubicBezier } from "../../temps";
import type { Ctx2D } from "../pintura/tipus";
import type { AnimacioLottie, CapaLottie, FormaLottie, KeyframeLottie, PropLottie, TransformLottie, Vec, VertexsLottie } from "./tipus";

type M = [number, number, number, number, number, number];
const I: M = [1, 0, 0, 1, 0, 0];

function mul(a: M, b: M): M {
  return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
}
function aplica(m: M, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}
function escalaM(m: M): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
}

function primer(v: number | number[] | undefined, def: number): number {
  return Array.isArray(v) ? (v[0] ?? def) : (v ?? def);
}

function esKeyframes(k: unknown): k is KeyframeLottie[] {
  return Array.isArray(k) && k.length > 0 && typeof k[0] === "object" && k[0] !== null && "t" in (k[0] as object);
}

function interpola<T>(a: T, b: T, t: number): T {
  if (typeof a === "number" && typeof b === "number") return (a + (b - a) * t) as T;
  if (Array.isArray(a) && Array.isArray(b)) return a.map((x, i) => interpola(x, b[i] ?? x, t)) as T;
  if (a && b && typeof a === "object") {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(a as object)) o[k] = interpola((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], t);
    return o as T;
  }
  return t < 1 ? a : b;
}

/** Valor d'una propietat a un fotograma (temps local de la capa) */
export function valorProp<T = Vec | number>(p: PropLottie<T> | undefined, f: number, def: T): T {
  if (!p) return def;
  const k = p.k as unknown;
  if (!esKeyframes(k)) return (k as T) ?? def;
  const kfs = k;
  if (f <= kfs[0].t) return ((kfs[0].s as T) ?? def) as T;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (f < b.t) {
      const ini = (a.s as T) ?? def;
      const fi = ((a.e as T) ?? (b.s as T) ?? ini) as T;
      if (a.h === 1) return ini;
      const x = (f - a.t) / Math.max(1e-6, b.t - a.t);
      const ox = primer(a.o?.x, 0.333);
      const oy = primer(a.o?.y, 0.333);
      const ix = primer(a.i?.x, 0.667);
      const iy = primer(a.i?.y, 0.667);
      return interpola(ini, fi, cubicBezier([ox, oy, ix, iy], x));
    }
  }
  const ult = kfs[kfs.length - 1];
  return ((ult.s as T) ?? (kfs[kfs.length - 2]?.e as T) ?? def) as T;
}

function num(p: PropLottie | undefined, f: number, def: number): number {
  const v = valorProp<Vec | number>(p, f, def);
  return Array.isArray(v) ? (v[0] ?? def) : v;
}
function vec(p: PropLottie | undefined, f: number, def: Vec): Vec {
  const v = valorProp<Vec | number>(p, f, def);
  return Array.isArray(v) ? v : [v, v];
}

function matriuTransform(t: TransformLottie | undefined, f: number): { m: M; o: number } {
  if (!t) return { m: I, o: 1 };
  const a = vec(t.a, f, [0, 0]);
  const p = vec(t.p, f, [0, 0]);
  const s = vec(t.s, f, [100, 100]);
  const r = (num(t.r, f, 0) * Math.PI) / 180;
  const o = num(t.o, f, 100) / 100;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const sx = (s[0] ?? 100) / 100;
  const sy = (s[1] ?? s[0] ?? 100) / 100;
  // T(p) · R(r) · S(s) · T(−a)
  let m: M = [1, 0, 0, 1, p[0] ?? 0, p[1] ?? 0];
  m = mul(m, [cos, sin, -sin, cos, 0, 0]);
  m = mul(m, [sx, 0, 0, sy, 0, 0]);
  m = mul(m, [1, 0, 0, 1, -(a[0] ?? 0), -(a[1] ?? 0)]);
  return { m, o };
}

interface Polilinia {
  punts: Array<[number, number]>;
  tancat: boolean;
}

function aplanaVertexs(vs: VertexsLottie, m: M): Polilinia {
  const n = vs.v?.length ?? 0;
  const punts: Array<[number, number]> = [];
  if (!n) return { punts, tancat: false };
  const segs = vs.c ? n : n - 1;
  punts.push(aplica(m, vs.v[0][0], vs.v[0][1]));
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % n;
    const p0 = vs.v[i];
    const p1 = vs.v[j];
    const c1 = [p0[0] + (vs.o[i]?.[0] ?? 0), p0[1] + (vs.o[i]?.[1] ?? 0)];
    const c2 = [p1[0] + (vs.i[j]?.[0] ?? 0), p1[1] + (vs.i[j]?.[1] ?? 0)];
    const recte = !vs.o[i]?.[0] && !vs.o[i]?.[1] && !vs.i[j]?.[0] && !vs.i[j]?.[1];
    const passos = recte ? 1 : 14;
    for (let k = 1; k <= passos; k++) {
      const t = k / passos;
      const u = 1 - t;
      const x = u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p1[0];
      const y = u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p1[1];
      punts.push(aplica(m, x, y));
    }
  }
  if (vs.c) punts.pop();
  return { punts, tancat: !!vs.c };
}

function elipse(cx: number, cy: number, rx: number, ry: number, m: M): Polilinia {
  const punts: Array<[number, number]> = [];
  for (let i = 0; i < 64; i++) {
    const a = -Math.PI / 2 + (i / 64) * Math.PI * 2;
    punts.push(aplica(m, cx + Math.cos(a) * rx, cy + Math.sin(a) * ry));
  }
  return { punts, tancat: true };
}

function rectangle(cx: number, cy: number, w: number, h: number, r: number, m: M): Polilinia {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  const punts: Array<[number, number]> = [];
  const arc = (ax: number, ay: number, a0: number) => {
    for (let i = 0; i <= 8; i++) {
      const a = a0 + (i / 8) * (Math.PI / 2);
      punts.push(aplica(m, ax + Math.cos(a) * rr, ay + Math.sin(a) * rr));
    }
  };
  if (rr < 0.01) {
    for (const [x, y] of [[x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h], [x0, y0]]) punts.push(aplica(m, x, y));
  } else {
    arc(x0 + w - rr, y0 + rr, -Math.PI / 2);
    arc(x0 + w - rr, y0 + h - rr, 0);
    arc(x0 + rr, y0 + h - rr, Math.PI / 2);
    arc(x0 + rr, y0 + rr, Math.PI);
  }
  return { punts, tancat: true };
}

function estrella(f: FormaLottie, fr: number, m: M): Polilinia {
  const c = vec(f.p, fr, [0, 0]);
  const n = Math.max(3, Math.round(num(f.pt, fr, 5)));
  const or = num(f.or, fr, 50);
  const ir = num(f.ir, fr, 25);
  const rot = (num(f.r, fr, 0) * Math.PI) / 180;
  const punts: Array<[number, number]> = [];
  const passos = f.sy === 2 ? n : n * 2;
  for (let i = 0; i < passos; i++) {
    const a = -Math.PI / 2 + rot + (i / passos) * Math.PI * 2;
    const r = f.sy === 2 || i % 2 === 0 ? or : ir;
    punts.push(aplica(m, c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r));
  }
  return { punts, tancat: true };
}

function longitud(p: Polilinia): number {
  let L = 0;
  const q = p.tancat ? [...p.punts, p.punts[0]] : p.punts;
  for (let i = 1; i < q.length; i++) L += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
  return L;
}

/** Retall de traç: tram [a, b] (fraccions 0..1, poden donar la volta) */
function retall(p: Polilinia, a: number, b: number): Polilinia[] {
  if (a <= 0.0001 && b >= 0.9999) return [p];
  if (b - a <= 0.0001) return [];
  const q = p.tancat ? [...p.punts, p.punts[0]] : p.punts;
  const L = longitud(p);
  const tram = (x: number, y: number): Polilinia => {
    const out: Array<[number, number]> = [];
    let acc = 0;
    for (let i = 1; i < q.length; i++) {
      const d = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
      const s0 = acc;
      const s1 = acc + d;
      if (s1 >= x * L && s0 <= y * L && d > 0) {
        const t0 = Math.max(0, (x * L - s0) / d);
        const t1 = Math.min(1, (y * L - s0) / d);
        const pa: [number, number] = [q[i - 1][0] + (q[i][0] - q[i - 1][0]) * t0, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * t0];
        const pb: [number, number] = [q[i - 1][0] + (q[i][0] - q[i - 1][0]) * t1, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * t1];
        if (!out.length) out.push(pa);
        out.push(pb);
      }
      acc = s1;
    }
    return { punts: out, tancat: false };
  };
  if (b <= 1) return [tram(a, b)];
  return [tram(a, 1), tram(0, b - 1)];
}

interface Estils {
  fills: Array<{ color: string; o: number }>;
  traços: Array<{ color: string; o: number; w: number; lc: number; lj: number }>;
  retall: { s: number; e: number; o: number } | null;
}

function colorLottie(c: Vec, recolor: string | null): string {
  if (recolor) return recolor;
  const [r, g, b] = c;
  const v = (x: number | undefined) => Math.round(Math.max(0, Math.min(1, x ?? 0)) * 255);
  return `rgb(${v(r)},${v(g)},${v(b)})`;
}

function dibuixa(ctx: Ctx2D, paths: Polilinia[], est: Estils, opacitat: number, escala: number): void {
  if (!paths.length) return;
  const pinta = (ps: Polilinia[]) => {
    ctx.beginPath();
    for (const p of ps) {
      if (!p.punts.length) continue;
      ctx.moveTo(p.punts[0][0], p.punts[0][1]);
      for (let i = 1; i < p.punts.length; i++) ctx.lineTo(p.punts[i][0], p.punts[i][1]);
      if (p.tancat) ctx.closePath();
    }
  };
  let geo = paths;
  if (est.retall) {
    const { s, e, o } = est.retall;
    const a = Math.min(s, e) / 100 + o / 360;
    const b = Math.max(s, e) / 100 + o / 360;
    const sh = Math.floor(a);
    geo = paths.flatMap((p) => retall(p, a - sh, b - sh));
  }
  for (const f of est.fills) {
    if (est.retall) break;
    pinta(paths);
    ctx.globalAlpha = Math.max(0, Math.min(1, opacitat * f.o));
    ctx.fillStyle = f.color;
    ctx.fill("nonzero");
  }
  for (const t of est.traços) {
    pinta(geo);
    ctx.globalAlpha = Math.max(0, Math.min(1, opacitat * t.o));
    ctx.strokeStyle = t.color;
    ctx.lineWidth = Math.max(0.01, t.w * escala);
    ctx.lineCap = t.lc === 2 ? "round" : t.lc === 3 ? "square" : "butt";
    ctx.lineJoin = t.lj === 2 ? "round" : t.lj === 3 ? "bevel" : "miter";
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function grup(ctx: Ctx2D, items: FormaLottie[], f: number, M0: M, op: number, heretat: Estils, recolor: string | null): void {
  const tr = items.find((x) => x.ty === "tr");
  const t = tr ? matriuTransform(tr as unknown as TransformLottie, f) : { m: I, o: 1 };
  const M1 = mul(M0, t.m);
  const opacitat = op * t.o;
  const propis: Estils = { fills: [], traços: [], retall: null };
  for (const x of items) {
    if (x.hd) continue;
    if (x.ty === "fl") {
      const c = vec(x.c, f, [1, 1, 1, 1]);
      propis.fills.push({ color: colorLottie(c, recolor), o: (num(x.o, f, 100) / 100) * (c[3] ?? 1) });
    } else if (x.ty === "st") {
      const c = vec(x.c, f, [1, 1, 1, 1]);
      propis.traços.push({ color: colorLottie(c, recolor), o: (num(x.o, f, 100) / 100) * (c[3] ?? 1), w: num(x.w, f, 1), lc: x.lc ?? 2, lj: x.lj ?? 2 });
    } else if (x.ty === "tm") {
      propis.retall = { s: num(x.s, f, 0), e: num(x.e, f, 100), o: num(x.o, f, 0) };
    }
  }
  const est: Estils = {
    fills: propis.fills.length || propis.traços.length ? propis.fills : heretat.fills,
    traços: propis.fills.length || propis.traços.length ? propis.traços : heretat.traços,
    retall: propis.retall ?? heretat.retall,
  };
  const paths: Polilinia[] = [];
  for (const x of items) {
    if (x.hd) continue;
    if (x.ty === "rc") {
      const p = vec(x.p, f, [0, 0]);
      const s = vec(x.s, f, [100, 100]);
      paths.push(rectangle(p[0], p[1], s[0], s[1] ?? s[0], num(x.r, f, 0), M1));
    } else if (x.ty === "el") {
      const p = vec(x.p, f, [0, 0]);
      const s = vec(x.s, f, [100, 100]);
      paths.push(elipse(p[0], p[1], s[0] / 2, (s[1] ?? s[0]) / 2, M1));
    } else if (x.ty === "sh") {
      const v = valorProp(x.ks as PropLottie<VertexsLottie | VertexsLottie[]>, f, { i: [], o: [], v: [], c: false } as VertexsLottie);
      const vs = Array.isArray(v) ? v[0] : v;
      if (vs) paths.push(aplanaVertexs(vs, M1));
    } else if (x.ty === "sr") {
      paths.push(estrella(x, f, M1));
    }
  }
  // Els grups fills: el primer de la llista va a sobre
  const fills = items.filter((x) => x.ty === "gr" && !x.hd);
  dibuixa(ctx, paths, est, opacitat, escalaM(M1));
  for (let i = fills.length - 1; i >= 0; i--) grup(ctx, fills[i].it ?? [], f, M1, opacitat, est, recolor);
}

function matriuCapa(capes: Map<number, CapaLottie>, c: CapaLottie, f: number, prof = 0): M {
  const local = matriuTransform(c.ks, f - (c.st ?? 0)).m;
  if (c.parent == null || prof > 16) return local;
  const pare = capes.get(c.parent);
  return pare ? mul(matriuCapa(capes, pare, f, prof + 1), local) : local;
}

export interface OpcionsLottie {
  /** fotograma de la composició (pot tenir decimals) */
  fotograma: number;
  w: number;
  h: number;
  /** recoloreja tots els farciments i traços */
  color?: string | null;
}

/** Pinta un fotograma d'una animació encaixada (contenir) a w×h */
export function pintaLottie(ctx: Ctx2D, anim: AnimacioLottie, o: OpcionsLottie): void {
  const k = Math.min(o.w / Math.max(1, anim.w), o.h / Math.max(1, anim.h));
  const base: M = [k, 0, 0, k, (o.w - anim.w * k) / 2, (o.h - anim.h * k) / 2];
  const perInd = new Map<number, CapaLottie>();
  for (const c of anim.layers) if (c.ind != null) perInd.set(c.ind, c);
  const f = o.fotograma;
  for (let i = anim.layers.length - 1; i >= 0; i--) {
    const c = anim.layers[i];
    if (c.hd || f < c.ip || f >= c.op) continue;
    if (c.ty !== 4 && c.ty !== 1) continue;
    const m = mul(base, matriuCapa(perInd, c, f));
    const op = num(c.ks?.o, f - (c.st ?? 0), 100) / 100;
    if (op <= 0) continue;
    if (c.ty === 1) {
      ctx.save();
      ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
      ctx.globalAlpha = op;
      ctx.fillStyle = o.color ?? c.sc ?? "#000000";
      ctx.fillRect(0, 0, c.sw ?? 0, c.sh ?? 0);
      ctx.restore();
      continue;
    }
    grup(ctx, c.shapes ?? [], f - (c.st ?? 0), m, op, { fills: [], traços: [], retall: null }, o.color ?? null);
  }
  ctx.globalAlpha = 1;
}

/** Durada (s) de l'animació */
export function duradaLottie(a: AnimacioLottie): number {
  return Math.max(0, (a.op - a.ip) / Math.max(1, a.fr));
}

/** Fotograma de la composició per a un temps relatiu (amb bucle opcional) */
export function fotogramaLottie(a: AnimacioLottie, tRel: number, velocitat: number, bucle: boolean): number {
  const n = Math.max(1e-6, a.op - a.ip);
  let f = Math.max(0, tRel) * velocitat * a.fr;
  if (bucle) f = f % n;
  else f = Math.min(f, n - 0.001);
  return a.ip + f;
}

const TIPUS_FORMA_OK = new Set(["gr", "tr", "rc", "el", "sh", "sr", "fl", "st", "tm"]);

/**
 * Valida (estructura mínima) i llista el que el reproductor no sap fer. Llança
 * un Error amb un missatge per a l'usuari si no és un Lottie.
 */
export function analitzaLottie(raw: unknown): { anim: AnimacioLottie; noSuportat: string[] } {
  const a = raw as AnimacioLottie;
  if (!a || typeof a !== "object" || !Array.isArray(a.layers) || typeof a.fr !== "number" || typeof a.w !== "number" || typeof a.h !== "number") throw new Error("No és un fitxer Lottie (JSON de Bodymovin)");
  if (!(a.fr > 0 && a.fr <= 120) || !(a.w > 0 && a.w <= 8000) || !(a.h > 0 && a.h <= 8000) || !(a.op > a.ip)) throw new Error("El Lottie té mides o durada no vàlides");
  if (a.layers.length > 200) throw new Error("El Lottie té massa capes (màxim 200)");
  const no = new Set<string>();
  const visita = (items: FormaLottie[] | undefined) => {
    for (const x of items ?? []) {
      if (!TIPUS_FORMA_OK.has(x.ty)) no.add(`forma «${x.ty}»`);
      if (x.ty === "gr") visita(x.it);
    }
  };
  for (const c of a.layers) {
    if (c.ty === 0) no.add("precomposicions");
    else if (c.ty === 2) no.add("imatges");
    else if (c.ty === 5) no.add("text");
    else if (c.ty !== 1 && c.ty !== 3 && c.ty !== 4) no.add(`capa de tipus ${c.ty}`);
    visita(c.shapes);
    if ((c as unknown as { masksProperties?: unknown[] }).masksProperties?.length) no.add("màscares");
    if ((c as unknown as { ef?: unknown[] }).ef?.length) no.add("efectes");
  }
  return { anim: a, noSuportat: Array.from(no) };
}
