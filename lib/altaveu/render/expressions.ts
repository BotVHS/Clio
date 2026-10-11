/**
 * Altaveu v2 — expressions d'ffmpeg equivalents a les corbes i fotogrames clau
 * de lib/altaveu/temps.ts (docs/altaveu/v2-pla.md §9.2). Pur i testejable: el
 * test __tests__/altaveu-render-expressions.test.ts avalua numèricament cada
 * expressió i la compara amb `avaluaKeyframes`, `estatAnimacio` i `avaluaAudio`.
 *
 * Forma de les expressions: SUMA PLANA de trams (sense niuar `if`):
 *
 *   v0 + Σ Δvᵢ · E(clip((T − aᵢ) / (bᵢ − aᵢ), 0, 1))
 *
 * que és exactament `avaluaKeyframes` (constant abans del primer i després de
 * l'últim fotograma clau) i té una longitud lineal en el nombre de trams (cap
 * límit de profunditat de l'analitzador d'ffmpeg). Les corbes `E` són les de
 * `easing()`: lineal p · suau p²(3−2p) · entrada p² · sortida 1−(1−p)² · constant
 * (0 fins a p = 1). Si canvia una corba a temps.ts, ha de canviar aquí.
 */

import { ANIMACIONS, ANIMACIONS_CONTINUES, type AnimacioContinuaId, type PropAnimacio } from "../cataleg";
import type { Animacio, Interpolacio, Keyframe } from "../edicio";
import { easing } from "../temps";

/** Número per a una expressió o una opció d'ffmpeg: ≤ 6 decimals, sense zeros sobrers ni «-0». */
export function n(v: number, decimals = 6): string {
  if (!Number.isFinite(v)) return "0";
  const f = 10 ** decimals;
  let r = Math.round(v * f) / f;
  if (Object.is(r, -0) || Math.abs(r) < 1 / f) r = 0;
  let s = r.toFixed(decimals);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s;
}

/** Temps en segons amb 3 decimals fixos (opcions de temps). */
export function t3(v: number): string {
  return (Math.round(v * 1000) / 1000).toFixed(3);
}

/** Variable de temps desplaçada: `t` (o `T` a geq) + offset. */
export function varTemps(base: "t" | "T", offset: number): string {
  if (Math.abs(offset) < 1e-9) return base;
  return offset > 0 ? `(${base}+${n(offset)})` : `(${base}-${n(-offset)})`;
}

/** Corba E(p) (p ja limitada a [0, 1]) com a expressió. */
export function exprEasing(interp: Interpolacio, p: string): string {
  switch (interp) {
    case "suau":
      return `(${p})*(${p})*(3-2*(${p}))`;
    case "entrada":
      return `(${p})*(${p})`;
    case "sortida":
      return `(1-(1-(${p}))*(1-(${p})))`;
    case "constant":
      return `gte(${p},1)`;
    case "bezier":
      // No s'hi arriba: tramsKeyframes la parteix en trams lineals. Reserva: «suau».
      return `(${p})*(${p})*(3-2*(${p}))`;
    default:
      return `(${p})`;
  }
}

/**
 * Tram d'una corba: entre `a` i `b` (temps de la variable `tVar`) el valor
 * canvia `dv` seguint la corba `interp`. Amb `invers`, la corba es recorre al
 * revés (animacions de sortida: p = (b − T)/(b − a) i el tram aporta
 * dv·(1 − E(p))). Fora del tram aporta 0 (abans) o dv (després).
 */
export interface TramExpr {
  a: number;
  b: number;
  dv: number;
  interp: Interpolacio;
  invers?: boolean;
}

function terme(tr: TramExpr, tVar: string): string {
  const d = tr.b - tr.a;
  if (d <= 1e-9) return `gte(${tVar},${n(tr.a)})`;
  if (tr.invers) {
    const p = `clip((${n(tr.b)}-${tVar})/${n(d)},0,1)`;
    return `(1-${exprEasing(tr.interp, p)})`;
  }
  const p = `clip((${tVar}-${n(tr.a)})/${n(d)},0,1)`;
  return exprEasing(tr.interp, p);
}

/** v0 + Σ termes (suma plana). */
export function exprTrams(v0: number, trams: TramExpr[], tVar: string): string {
  const parts: string[] = [n(v0)];
  for (const tr of trams) {
    if (Math.abs(tr.dv) < 1e-9) continue;
    const t = terme(tr, tVar);
    parts.push(tr.dv < 0 ? `-${n(-tr.dv)}*${t}` : `+${n(tr.dv)}*${t}`);
  }
  if (parts.length === 1) return parts[0];
  return `(${parts.join("")})`;
}

/** Valor numèric equivalent a exprTrams (per mostrejar sense avaluar text). */
export function valorTrams(v0: number, trams: TramExpr[], t: number): number {
  let v = v0;
  for (const tr of trams) {
    const d = tr.b - tr.a;
    let e: number;
    if (d <= 1e-9) e = t >= tr.a ? 1 : 0;
    else if (tr.invers) e = 1 - easingNum(tr.interp, Math.min(1, Math.max(0, (tr.b - t) / d)));
    else e = easingNum(tr.interp, Math.min(1, Math.max(0, (t - tr.a) / d)));
    v += tr.dv * e;
  }
  return v;
}

function easingNum(interp: Interpolacio, x: number): number {
  switch (interp) {
    case "suau":
      return x * x * (3 - 2 * x);
    case "entrada":
      return x * x;
    case "sortida":
      return 1 - (1 - x) * (1 - x);
    case "constant":
      return x >= 1 ? 1 : 0;
    case "bezier":
      return x * x * (3 - 2 * x);
    default:
      return x;
  }
}

/** Trams d'una llista de fotogrames clau (temps relatius al clip) desplaçats `offset`. */
export function tramsKeyframes(kfs: Keyframe[], offset = 0): { v0: number; trams: TramExpr[] } {
  const trams: TramExpr[] = [];
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (a.interp === "bezier") {
      // v3 (C6): la Bézier no té forma tancada en expressió: trams lineals mostrejats amb la corba exacta
      let anterior = 0;
      for (let k = 1; k <= TRAMS_BEZIER; k++) {
        const e = easing("bezier", k / TRAMS_BEZIER, a.bezier);
        trams.push({ a: a.t + offset + ((b.t - a.t) * (k - 1)) / TRAMS_BEZIER, b: a.t + offset + ((b.t - a.t) * k) / TRAMS_BEZIER, dv: (b.v - a.v) * (e - anterior), interp: "lineal" });
        anterior = e;
      }
      continue;
    }
    trams.push({ a: a.t + offset, b: b.t + offset, dv: b.v - a.v, interp: a.interp });
  }
  return { v0: kfs[0].v, trams };
}

/** Trams lineals per aproximar un tram de Bézier a les expressions d'ffmpeg */
export const TRAMS_BEZIER = 12;

/**
 * Expressió d'una propietat amb fotogrames clau. `tVar` és el temps RELATIU A
 * L'INICI DEL CLIP (p. ex. `t` en una cadena que comença amb el clip, o
 * `(t-3)` a l'overlay d'un clip que comença al segon 3). Sense fotogrames clau
 * retorna `base`.
 */
export function exprKeyframes(kfs: Keyframe[] | undefined | null, base: number, tVar = "t"): string {
  if (!kfs || !kfs.length) return n(base);
  if (kfs.length === 1 || kfs.every((k) => Math.abs(k.v - kfs[0].v) < 1e-9)) return n(kfs[0].v);
  const { v0, trams } = tramsKeyframes(kfs);
  return exprTrams(v0, trams, tVar);
}

/** La propietat té fotogrames clau que la fan variar. */
export function esAnimat(kfs: Keyframe[] | undefined | null): boolean {
  return !!kfs && kfs.length > 1 && kfs.some((k) => Math.abs(k.v - kfs[0].v) > 1e-9);
}

// ─── Animacions d'entrada, sortida i contínues (escena.ts: estatAnimacio) ─────

/**
 * Trams d'una propietat de les animacions d'entrada i sortida d'un clip de
 * durada `dur`, en temps relatiu al clip. L'entrada usa p = tRel/durada; la
 * sortida, p = (dur − tRel)/durada (trams invertits). Retorna null si cap de
 * les dues animacions toca la propietat.
 */
export function tramsAnimacio(anim: Animacio | undefined, prop: PropAnimacio, dur: number, sortida: boolean): { v0: number; trams: TramExpr[]; despres: number } | null {
  if (!anim || !(anim.durada > 0)) return null;
  const def = ANIMACIONS[anim.id];
  const kfs = def?.pistes[prop];
  if (!kfs || kfs.length < 1) return null;
  const D = anim.durada;
  if (!sortida) {
    const trams: TramExpr[] = [];
    for (let i = 0; i < kfs.length - 1; i++) trams.push({ a: kfs[i].p * D, b: kfs[i + 1].p * D, dv: kfs[i + 1].v - kfs[i].v, interp: kfs[i].interp });
    // Abans del primer fotograma clau (p = 0 sempre) i després de l'últim (valor neutre)
    return { v0: kfs[0].v, trams, despres: kfs[kfs.length - 1].v };
  }
  // Sortida: a tRel ≤ dur − D el valor és el de p ≥ últim (neutre); al final, el de p = 0
  const trams: TramExpr[] = [];
  for (let i = kfs.length - 2; i >= 0; i--) {
    const a = kfs[i];
    const b = kfs[i + 1];
    // Tram [p_a, p_b] → temps [dur − p_b·D, dur − p_a·D]; el valor va de v_b a v_a
    trams.push({ a: dur - b.p * D, b: dur - a.p * D, dv: a.v - b.v, interp: a.interp, invers: true });
  }
  return { v0: kfs[kfs.length - 1].v, trams, despres: kfs[0].v };
}

/**
 * Factor (o suma, segons la propietat) de l'animació d'entrada/sortida com a
 * expressió del temps relatiu al clip. Propietats multiplicatives (opacitat,
 * escala) → 1 si no n'hi ha; additives (dx, dy, rotacio, difuminat) → 0.
 */
export function exprAnimacio(anim: Animacio | undefined, prop: PropAnimacio, dur: number, sortida: boolean, tVar: string): string | null {
  const tr = tramsAnimacio(anim, prop, dur, sortida);
  if (!tr) return null;
  // Fora de l'interval de l'animació la propietat és neutra (estatAnimacio no
  // l'aplica): per contracte, l'últim fotograma clau de cada pista és el valor
  // neutre (test del catàleg), així que els extrems de la suma ja ho són.
  return exprTrams(tr.v0, tr.trams, tVar);
}

/** Valor numèric equivalent a exprAnimacio. */
export function valorAnimacio(anim: Animacio | undefined, prop: PropAnimacio, dur: number, sortida: boolean, tRel: number): number | null {
  const tr = tramsAnimacio(anim, prop, dur, sortida);
  if (!tr) return null;
  return valorTrams(tr.v0, tr.trams, tRel);
}

/** Animació contínua com a expressió: escala → 1 + A·sin(2πt/P); dy → A·sin(2πt/P). */
export function exprContinua(id: AnimacioContinuaId | null | undefined, prop: "escala" | "dy", tVar: string): string | null {
  if (!id) return null;
  const c = ANIMACIONS_CONTINUES[id];
  if (!c || c.prop !== prop) return null;
  const s = `${n(c.amplitud)}*sin(${n((2 * Math.PI) / c.periode, 9)}*${tVar})`;
  return prop === "escala" ? `(1+${s})` : `(${s})`;
}

// ─── Composició ───────────────────────────────────────────────────────────────

/** Producte de factors (els «1» s'ometen). */
export function producte(...fs: Array<string | null | undefined>): string {
  const xs = fs.filter((f): f is string => !!f && f !== "1");
  if (!xs.length) return "1";
  return xs.length === 1 ? xs[0] : xs.map((x) => (/^[\w.]+$|^\(.*\)$/.test(x) ? x : `(${x})`)).join("*");
}

/** Suma de termes (els «0» s'ometen). */
export function suma(...fs: Array<string | null | undefined>): string {
  const xs = fs.filter((f): f is string => !!f && f !== "0");
  if (!xs.length) return "0";
  return xs.length === 1 ? xs[0] : `(${xs.join("+")})`;
}

/** L'expressió és un número literal. */
export function esConstant(expr: string): boolean {
  return /^-?\d+(\.\d+)?$/.test(expr);
}

/** Expressió amb comes protegida per anar dins d'una opció de filtre ('…'). */
export function q(expr: string): string {
  if (expr.includes("'")) throw new Error("Expressió no vàlida");
  return esConstant(expr) ? expr : `'${expr}'`;
}
