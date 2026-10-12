import { ERR } from "../types";
import { num, numbers } from "./helpers";
import { def, type FnSpec } from "./spec";

const F = "financial" as const;

function pmt(rate: number, nper: number, pv: number, fv: number, type: number): number {
  if (nper === 0) throw ERR.NUM;
  if (rate === 0) return -(pv + fv) / nper;
  const p = Math.pow(1 + rate, nper);
  return -(rate * (fv + pv * p)) / ((1 + rate * type) * (p - 1));
}

function fvf(rate: number, nper: number, pmtv: number, pv: number, type: number): number {
  if (rate === 0) return -(pv + pmtv * nper);
  const p = Math.pow(1 + rate, nper);
  return -(pv * p + pmtv * (1 + rate * type) * (p - 1) / rate);
}

function pvf(rate: number, nper: number, pmtv: number, fv: number, type: number): number {
  if (rate === 0) return -(fv + pmtv * nper);
  const p = Math.pow(1 + rate, nper);
  return -(fv + pmtv * (1 + rate * type) * (p - 1) / rate) / p;
}

function ipmt(rate: number, per: number, nper: number, pv: number, fv: number, type: number): number {
  if (per < 1 || per > nper) throw ERR.NUM;
  const p = pmt(rate, nper, pv, fv, type);
  if (per === 1 && type === 1) return 0;
  let interest = fvf(rate, per - 1, p, pv, type) * rate;
  if (type === 1) interest /= 1 + rate;
  return interest;
}

function newton(f: (x: number) => number, guess: number): number {
  let x = guess;
  for (let i = 0; i < 100; i++) {
    const y = f(x);
    if (Math.abs(y) < 1e-10) return x;
    const h = 1e-7 * Math.max(1, Math.abs(x));
    const d = (f(x + h) - y) / h;
    if (!isFinite(d) || d === 0) break;
    const nx = x - y / d;
    if (!isFinite(nx)) break;
    if (Math.abs(nx - x) < 1e-12) return nx;
    x = nx;
  }
  throw ERR.NUM;
}

export const FINANCIAL_FUNCTIONS: FnSpec[] = [
  def("PMT", F, "Pagament periòdic d'un préstec amb pagaments i interès constants.", ["taxa", "nper", "va", "[vf]", "[tipus]"], (a, ctx) =>
    pmt(num(ctx, a[0]), num(ctx, a[1]), num(ctx, a[2]), num(ctx, a[3], 0), num(ctx, a[4], 0) ? 1 : 0)),
  def("IPMT", F, "Interès pagat en un període concret.", ["taxa", "període", "nper", "va", "[vf]", "[tipus]"], (a, ctx) =>
    ipmt(num(ctx, a[0]), num(ctx, a[1]), num(ctx, a[2]), num(ctx, a[3]), num(ctx, a[4], 0), num(ctx, a[5], 0) ? 1 : 0)),
  def("PPMT", F, "Amortització de capital en un període concret.", ["taxa", "període", "nper", "va", "[vf]", "[tipus]"], (a, ctx) => {
    const rate = num(ctx, a[0]), per = num(ctx, a[1]), nper = num(ctx, a[2]), pv = num(ctx, a[3]), fv = num(ctx, a[4], 0), type = num(ctx, a[5], 0) ? 1 : 0;
    return pmt(rate, nper, pv, fv, type) - ipmt(rate, per, nper, pv, fv, type);
  }),
  def("FV", F, "Valor futur d'una inversió.", ["taxa", "nper", "pagament", "[va]", "[tipus]"], (a, ctx) =>
    fvf(num(ctx, a[0]), num(ctx, a[1]), num(ctx, a[2]), num(ctx, a[3], 0), num(ctx, a[4], 0) ? 1 : 0)),
  def("PV", F, "Valor actual d'una inversió.", ["taxa", "nper", "pagament", "[vf]", "[tipus]"], (a, ctx) =>
    pvf(num(ctx, a[0]), num(ctx, a[1]), num(ctx, a[2]), num(ctx, a[3], 0), num(ctx, a[4], 0) ? 1 : 0)),
  def("NPER", F, "Nombre de períodes d'una inversió.", ["taxa", "pagament", "va", "[vf]", "[tipus]"], (a, ctx) => {
    const rate = num(ctx, a[0]), p = num(ctx, a[1]), pv = num(ctx, a[2]), fv = num(ctx, a[3], 0), type = num(ctx, a[4], 0) ? 1 : 0;
    if (rate === 0) { if (p === 0) throw ERR.NUM; return -(pv + fv) / p; }
    const z = p * (1 + rate * type) / rate;
    const v = (z - fv) / (z + pv);
    if (v <= 0) throw ERR.NUM;
    return Math.log(v) / Math.log(1 + rate);
  }),
  def("NPV", F, "Valor actual net d'una sèrie de fluxos amb una taxa de descompte.", ["taxa", "valor1", "[valor2]", "…"], (a, ctx) => {
    const rate = num(ctx, a[0]);
    const vals = numbers(ctx, a.slice(1));
    return vals.reduce((s, v, i) => s + v / Math.pow(1 + rate, i + 1), 0);
  }, { min: 2 }),
  def("IRR", F, "Taxa interna de rendibilitat d'una sèrie de fluxos.", ["valors", "[estimació]"], (a, ctx) => {
    const vals = numbers(ctx, [a[0]]);
    if (!vals.some((v) => v > 0) || !vals.some((v) => v < 0)) throw ERR.NUM;
    const npv = (r: number) => vals.reduce((s, v, i) => s + v / Math.pow(1 + r, i), 0);
    return newton(npv, num(ctx, a[1], 0.1));
  }),
  def("RATE", F, "Taxa d'interès per període d'una anualitat.", ["nper", "pagament", "va", "[vf]", "[tipus]", "[estimació]"], (a, ctx) => {
    const nper = num(ctx, a[0]), p = num(ctx, a[1]), pv = num(ctx, a[2]), fv = num(ctx, a[3], 0), type = num(ctx, a[4], 0) ? 1 : 0;
    const f = (r: number) => {
      if (Math.abs(r) < 1e-12) return pv + p * nper + fv;
      const q = Math.pow(1 + r, nper);
      return pv * q + p * (1 + r * type) * (q - 1) / r + fv;
    };
    // Interès zero exacte (RATE(10;-100;1000) = 0)
    if (Math.abs(pv + p * nper + fv) <= 1e-10 * Math.max(1, Math.abs(pv), Math.abs(p * nper), Math.abs(fv))) return 0;
    return newton(f, num(ctx, a[5], 0.1));
  }),
  def("SLN", F, "Amortització lineal d'un actiu per període.", ["cost", "valor_residual", "vida"], (a, ctx) => {
    const life = num(ctx, a[2]);
    if (life === 0) throw ERR.DIV0;
    return (num(ctx, a[0]) - num(ctx, a[1])) / life;
  }),
  def("SYD", F, "Amortització per suma de dígits dels anys.", ["cost", "valor_residual", "vida", "període"], (a, ctx) => {
    const cost = num(ctx, a[0]), salv = num(ctx, a[1]), life = num(ctx, a[2]), per = num(ctx, a[3]);
    if (life <= 0 || per <= 0 || per > life) throw ERR.NUM;
    return ((cost - salv) * (life - per + 1) * 2) / (life * (life + 1));
  }),
  def("EFFECT", F, "Taxa d'interès anual efectiva.", ["taxa_nominal", "nper_any"], (a, ctx) => {
    const r = num(ctx, a[0]), n = Math.trunc(num(ctx, a[1]));
    if (r <= 0 || n < 1) throw ERR.NUM;
    return Math.pow(1 + r / n, n) - 1;
  }),
  def("NOMINAL", F, "Taxa d'interès anual nominal.", ["taxa_efectiva", "nper_any"], (a, ctx) => {
    const r = num(ctx, a[0]), n = Math.trunc(num(ctx, a[1]));
    if (r <= 0 || n < 1) throw ERR.NUM;
    return n * (Math.pow(1 + r, 1 / n) - 1);
  }),
];
