/**
 * Funcions pures de l'editor d'Altaveu (sense React): operacions sobre els
 * trams, imantació, detecció de talls a mitja frase, paraules del context,
 * subtítols (dividir/fusionar) i formats de temps. Tot en SEGONS DEL PLE.
 */

import {
  TRAM_MIN,
  arrodoneix,
  nouId,
  paraulesDelRang,
  paraulesProporcionals,
  tallDe,
  type ClipDetall,
  type EdicioClip,
  type LiniaSubtitol,
  type ParaulaTemps,
  type SegmentContext,
  type Tram,
} from "@/lib/altaveu";

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

// ─── Temps ────────────────────────────────────────────────────────────────────

/** «1:23,4» (m:ss,d) per a temps dins del clip; amb signe si és negatiu. */
export function formatTC(s: number, decimals = 1): string {
  const neg = s < 0;
  const t = Math.abs(s);
  const m = Math.floor(t / 60);
  const sec = t - m * 60;
  const ss = sec.toFixed(decimals).padStart(decimals ? 3 + decimals : 2, "0").replace(".", ",");
  return `${neg ? "−" : ""}${m}:${ss}`;
}

/** «1:23:41» per a referències al ple. */
export function formatPle(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/** «1 minut 23 segons» (aria-valuetext) */
export function tempsLlegible(s: number): string {
  const t = Math.max(0, Math.round(s * 10) / 10);
  const m = Math.floor(t / 60);
  const sec = Math.round((t - m * 60) * 10) / 10;
  const ps = `${String(sec).replace(".", ",")} ${sec === 1 ? "segon" : "segons"}`;
  return m ? `${m} ${m === 1 ? "minut" : "minuts"} ${ps}` : ps;
}

/** «+4,2 s» / «−1,0 s» */
export function formatDelta(d: number): string {
  return `${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(1).replace(".", ",")} s`;
}

// ─── Trams ────────────────────────────────────────────────────────────────────

/** Límits on es pot moure el tall: material descarregat (o el context, si encara no n'hi ha). */
export function limitsMaterial(clip: Pick<ClipDetall, "font" | "context" | "duradaPle" | "tallInici" | "tallFi">): { inici: number; fi: number } {
  if (clip.font) return { inici: clip.font.inici, fi: clip.font.fi };
  const inici = Math.min(clip.context.inici, clip.tallInici);
  const fi = Math.max(clip.context.fi, clip.tallFi);
  return { inici: Math.max(0, inici), fi: clip.duradaPle ? Math.min(clip.duradaPle, fi) : fi };
}

/** Mou l'entrada del tall (primer tram); descarta els trams que queden abans. */
export function mouEntrada(trams: Tram[], t: number): Tram[] {
  const ultim = trams[trams.length - 1];
  const tt = Math.min(t, ultim.fi - TRAM_MIN);
  const resta = trams.filter((x) => x.fi > tt + TRAM_MIN);
  if (!resta.length) return trams;
  const [primer, ...altres] = resta;
  return [{ ...primer, inici: arrodoneix(tt) }, ...altres];
}

/** Mou la sortida del tall (últim tram); descarta els trams que queden després. */
export function mouSortida(trams: Tram[], t: number): Tram[] {
  const primer = trams[0];
  const tt = Math.max(t, primer.inici + TRAM_MIN);
  const resta = trams.filter((x) => x.inici < tt - TRAM_MIN);
  if (!resta.length) return trams;
  const ultim = resta[resta.length - 1];
  return [...resta.slice(0, -1), { ...ultim, fi: arrodoneix(tt) }];
}

/** Divideix el tram que conté `t` (jump cut). */
export function divideix(trams: Tram[], t: number): Tram[] | null {
  const i = trams.findIndex((x) => t > x.inici + TRAM_MIN && t < x.fi - TRAM_MIN);
  if (i < 0) return null;
  const x = trams[i];
  return [...trams.slice(0, i), { ...x, fi: arrodoneix(t) }, { id: nouId("t"), inici: arrodoneix(t), fi: x.fi }, ...trams.slice(i + 1)];
}

/** Treu un interval [a, b] dels trams (tall intern). Null si no en quedaria cap. */
export function treuInterval(trams: Tram[], a: number, b: number): Tram[] | null {
  const out: Tram[] = [];
  for (const x of trams) {
    if (b <= x.inici || a >= x.fi) {
      out.push(x);
      continue;
    }
    if (a - x.inici >= TRAM_MIN) out.push({ ...x, fi: arrodoneix(a) });
    if (x.fi - b >= TRAM_MIN) out.push({ id: out.some((o) => o.id === x.id) ? nouId("t") : x.id, inici: arrodoneix(b), fi: x.fi });
  }
  return out.length ? out : null;
}

/** Recupera el buit entre el tram i i el següent (fusiona). */
export function recuperaBuit(trams: Tram[], i: number): Tram[] {
  if (i < 0 || i >= trams.length - 1) return trams;
  return [...trams.slice(0, i), { ...trams[i], fi: trams[i + 1].fi }, ...trams.slice(i + 2)];
}

/** Buits (fragments eliminats) entre trams. */
export function buits(trams: Tram[]): Array<{ i: number; inici: number; fi: number }> {
  const out: Array<{ i: number; inici: number; fi: number }> = [];
  for (let i = 0; i < trams.length - 1; i++) if (trams[i + 1].inici > trams[i].fi + 0.01) out.push({ i, inici: trams[i].fi, fi: trams[i + 1].inici });
  return out;
}

export function dinsTrams(trams: Pick<Tram, "inici" | "fi">[], t: number): boolean {
  return trams.some((x) => t >= x.inici && t < x.fi);
}

// ─── Context: paraules i torns ────────────────────────────────────────────────

export interface ParaulaCtx extends ParaulaTemps {
  /** índex global */
  i: number;
  /** índex del segment */
  seg: number;
}

export interface SegmentCtx {
  seg: SegmentContext;
  paraules: ParaulaCtx[];
}

/** Paraules (reals o proporcionals) de tots els segments del context, agrupades per segment. */
export function paraulesContext(segments: SegmentContext[]): { segments: SegmentCtx[]; totes: ParaulaCtx[] } {
  const totes: ParaulaCtx[] = [];
  const out: SegmentCtx[] = [];
  segments.forEach((s, k) => {
    const parlant = s.regidorId ?? s.speaker ?? null;
    const ws =
      s.paraules && s.paraules.length ? s.paraules.map(([inici, fi, t]) => ({ t, inici, fi })) : paraulesProporcionals(s.start, s.end, s.text);
    const ps = ws.map((w) => {
      const p: ParaulaCtx = { ...w, parlant, i: totes.length, seg: k };
      totes.push(p);
      return p;
    });
    out.push({ seg: s, paraules: ps });
  });
  return { segments: out, totes };
}

/** Index de la paraula activa en un temps (cerca binària); -1 si cap. */
export function paraulaEnTemps(totes: ParaulaCtx[], t: number): number {
  let lo = 0;
  let hi = totes.length - 1;
  let res = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (totes[mid].inici <= t) {
      res = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (res >= 0 && t > totes[res].fi + 0.6) return -1;
  return res;
}

/** Torns: canvis de parlant consecutius (blocs de la pista de parlants). */
export function tornsContext(segments: SegmentContext[]): Array<{ inici: number; fi: number; parlant: string | null; regidorId: string | null; speaker: string | null }> {
  const out: Array<{ inici: number; fi: number; parlant: string | null; regidorId: string | null; speaker: string | null }> = [];
  for (const s of segments) {
    const parlant = s.regidorId ?? s.speaker ?? null;
    const last = out[out.length - 1];
    if (last && last.parlant === parlant && s.start - last.fi < 2) last.fi = Math.max(last.fi, s.end);
    else out.push({ inici: s.start, fi: s.end, parlant, regidorId: s.regidorId, speaker: s.speaker });
  }
  return out;
}

// ─── Imantació ────────────────────────────────────────────────────────────────

export type TipusObjectiu = "paraula" | "frase" | "torn" | "pla" | "capcal" | "original" | "element";

export interface Objectiu {
  t: number;
  tipus: TipusObjectiu;
}

const PRIORITAT: Record<TipusObjectiu, number> = { paraula: 0, frase: 1, torn: 2, capcal: 3, original: 4, pla: 5, element: 6 };

export function objectiusImantacio(op: {
  paraules: ParaulaCtx[];
  segments: SegmentContext[];
  plans: number[];
  capcal?: number;
  original?: { inici: number; fi: number };
  extra?: number[];
}): Objectiu[] {
  const out: Objectiu[] = [];
  for (const w of op.paraules) {
    out.push({ t: w.inici, tipus: "paraula" }, { t: w.fi, tipus: "paraula" });
  }
  for (const s of op.segments) out.push({ t: s.start, tipus: "frase" }, { t: s.end, tipus: "frase" });
  for (const tr of tornsContext(op.segments)) out.push({ t: tr.inici, tipus: "torn" }, { t: tr.fi, tipus: "torn" });
  for (const p of op.plans) out.push({ t: p, tipus: "pla" });
  if (op.capcal != null) out.push({ t: op.capcal, tipus: "capcal" });
  if (op.original) out.push({ t: op.original.inici, tipus: "original" }, { t: op.original.fi, tipus: "original" });
  for (const x of op.extra ?? []) out.push({ t: x, tipus: "element" });
  return out;
}

/** Imanta `t` a l'objectiu més proper dins del llindar (en píxels), amb prioritat per tipus. */
export function imanta(t: number, objectius: Objectiu[], pxPerSec: number, llindarPx: number): { t: number; objectiu: Objectiu | null } {
  const llindar = llindarPx / pxPerSec;
  let millor: Objectiu | null = null;
  let cost = Infinity;
  for (const o of objectius) {
    const d = Math.abs(o.t - t);
    if (d > llindar) continue;
    // Prioritat: penalitza els tipus menys importants (equivalent a uns quants píxels)
    const c = d * pxPerSec + PRIORITAT[o.tipus] * 1.5;
    if (c < cost) {
      cost = c;
      millor = o;
    }
  }
  return millor ? { t: millor.t, objectiu: millor } : { t, objectiu: null };
}

export function vibra(ms: number) {
  try {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    navigator.vibrate?.(Math.min(20, ms));
  } catch {
    /* sense vibració */
  }
}

// ─── Talls a mitja frase ──────────────────────────────────────────────────────

export interface AvisTall {
  extrem: "entrada" | "sortida";
  motiu: "paraula" | "frase";
  /** Proposta d'ajust */
  proposta: number;
}

const COIXI_ENTRADA = 0.12;
const COIXI_SORTIDA = 0.2;

/** Límits de frase (inicis i finals) a partir dels segments i la puntuació. */
function limitsFrase(segments: SegmentContext[], paraules: ParaulaCtx[]): { inicis: number[]; finals: number[] } {
  const inicis = segments.map((s) => s.start);
  const finals = segments.map((s) => s.end);
  for (let k = 0; k < paraules.length - 1; k++) {
    if (/[.?!…]["»”]?$/.test(paraules[k].t)) {
      finals.push(paraules[k].fi);
      inicis.push(paraules[k + 1].inici);
    }
  }
  return { inicis, finals };
}

/** Detecta si l'entrada/sortida tallen una paraula o una frase i proposa l'ajust. */
export function avisosTall(trams: Tram[], segments: SegmentContext[], paraules: ParaulaCtx[], material: { inici: number; fi: number }): AvisTall[] {
  if (!trams.length || !segments.length) return [];
  const { inici, fi } = tallDe(trams);
  const { inicis, finals } = limitsFrase(segments, paraules);
  const out: AvisTall[] = [];
  const proper = (arr: number[], t: number) => arr.reduce((m, x) => (Math.abs(x - t) < Math.abs(m - t) ? x : m), arr[0]);
  const dinsParaula = (t: number) => paraules.some((w) => t > w.inici + 0.05 && t < w.fi - 0.05);
  const dinsFrase = (t: number) => {
    const segIn = segments.find((s) => t > s.start + 0.3 && t < s.end - 0.3);
    if (!segIn) return false;
    return !inicis.concat(finals).some((x) => Math.abs(x - t) < 0.35);
  };
  for (const [extrem, t] of [["entrada", inici], ["sortida", fi]] as const) {
    const motiu = dinsParaula(t) ? "paraula" : dinsFrase(t) ? "frase" : null;
    if (!motiu) continue;
    const base = proper(extrem === "entrada" ? inicis : finals, t);
    const proposta = clamp(extrem === "entrada" ? base - COIXI_ENTRADA : base + COIXI_SORTIDA, material.inici, material.fi);
    if (Math.abs(proposta - t) > 0.05) out.push({ extrem, motiu, proposta: arrodoneix(proposta) });
  }
  return out;
}

/** Límit de frase anterior/següent a `t` (per als botons «Frase anterior/següent»). */
export function limitFrase(segments: SegmentContext[], paraules: ParaulaCtx[], t: number, dir: -1 | 1, tipus: "inici" | "fi"): number | null {
  const { inicis, finals } = limitsFrase(segments, paraules);
  const arr = (tipus === "inici" ? inicis : finals).sort((a, b) => a - b);
  if (dir > 0) return arr.find((x) => x > t + 0.05) ?? null;
  for (let i = arr.length - 1; i >= 0; i--) if (arr[i] < t - 0.05) return arr[i];
  return null;
}

/** Ajusta un temps al límit de frase més proper (si n'hi ha a menys de `maxDist` s). */
export function ajustaAFrase(segments: SegmentContext[], paraules: ParaulaCtx[], t: number, tipus: "inici" | "fi", maxDist = 3): number {
  const { inicis, finals } = limitsFrase(segments, paraules);
  const arr = tipus === "inici" ? inicis : finals;
  let millor = t;
  let d = maxDist;
  for (const x of arr) {
    if (Math.abs(x - t) < d) {
      d = Math.abs(x - t);
      millor = tipus === "inici" ? x - COIXI_ENTRADA : x + COIXI_SORTIDA;
    }
  }
  return millor;
}

// ─── Subtítols ────────────────────────────────────────────────────────────────

/** Paraules d'una línia (amb temps reals o proporcionals). */
export function paraulesLinia(l: LiniaSubtitol): Array<{ t: string; inici: number; fi: number }> {
  const textW = l.text.replace(/\n/g, " ").split(/\s+/).filter(Boolean);
  if (l.paraules?.length === textW.length) return l.paraules;
  return paraulesProporcionals(l.inici, l.fi, l.text.replace(/\n/g, " "));
}

/** Divideix una línia en la paraula `k` (la segona part comença a la paraula k). */
export function divideixLinia(l: LiniaSubtitol, k: number): [LiniaSubtitol, LiniaSubtitol] | null {
  const ws = paraulesLinia(l);
  if (k <= 0 || k >= ws.length) return null;
  const a = ws.slice(0, k);
  const b = ws.slice(k);
  const tall = b[0].inici;
  return [
    { ...l, fi: arrodoneix(Math.max(l.inici + 0.2, tall - 0.02)), text: a.map((w) => w.t).join(" "), paraules: l.paraules ? a : undefined, manual: true },
    { ...l, id: nouId("l"), inici: arrodoneix(tall), text: b.map((w) => w.t).join(" "), paraules: l.paraules ? b : undefined, manual: true },
  ];
}

/** Fusiona dues línies consecutives. */
export function fusionaLinies(a: LiniaSubtitol, b: LiniaSubtitol): LiniaSubtitol {
  const pa = a.paraules && b.paraules ? [...a.paraules, ...b.paraules] : undefined;
  return { ...a, fi: Math.max(a.fi, b.fi), text: `${a.text.replace(/\n/g, " ")} ${b.text.replace(/\n/g, " ")}`.trim(), paraules: pa, manual: true };
}

/** Línia activa en un temps (null si cap). */
export function liniaActiva(linies: LiniaSubtitol[], t: number): LiniaSubtitol | null {
  for (const l of linies) if (t >= l.inici && t < l.fi) return l;
  return null;
}

// ─── Colors ───────────────────────────────────────────────────────────────────

export function lluminancia(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

export function hexAmbAlfa(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// ─── Text de publicació ───────────────────────────────────────────────────────

export function textPublicacioSuggerit(op: {
  edicio: EdicioClip;
  regidor?: { nom: string; grup?: string | null } | null;
  dataPle?: string | null;
  enllac?: string | null;
}): string {
  const ganxo = op.edicio.textos.find((t) => t.tipus === "ganxo")?.text?.trim();
  const primeres = op.edicio.subtitols.linies
    .slice(0, 3)
    .map((l) => l.text.replace(/\n/g, " "))
    .join(" ")
    .trim();
  const cita = primeres ? `«${primeres.length > 180 ? `${primeres.slice(0, 177).trimEnd()}…` : primeres}»` : "";
  const autor = op.regidor ? `— ${op.regidor.nom}${op.regidor.grup ? ` (${op.regidor.grup})` : ""}` : "";
  const data = op.dataPle ? new Date(op.dataPle).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" }) : null;
  const parts = [ganxo, [cita, autor].filter(Boolean).join(" "), data ? `Ple del ${data}.` : null, op.enllac ? `Vídeo complet: ${op.enllac}` : null];
  return parts.filter(Boolean).join("\n\n");
}

/** Paraules del rang del tall (per a avisos) a partir dels segments. */
export function paraulesDelTall(segments: SegmentContext[], trams: Tram[]) {
  const { inici, fi } = tallDe(trams);
  return paraulesDelRang(segments, inici, fi);
}

/** Afegeix una versió a una URL de media de la font (canvia en ampliar-la: evita la memòria cau). */
export function ambVersio(url: string, font: { inici: number; fi: number }): string {
  return `${url}${url.includes("?") ? "&" : "?"}v=${Math.round(font.inici * 10)}-${Math.round(font.fi * 10)}`;
}
