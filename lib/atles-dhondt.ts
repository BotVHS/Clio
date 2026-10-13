/**
 * Atles — escenaris de regidors amb la regla D'Hondt (mòdul PUR, P2).
 *
 * LOREG art. 180: no entren al repartiment les candidatures que no arriben al 5 % dels
 * vots vàlids (candidatures + en blanc). Repartiment D'Hondt; en cas d'empat de quocients,
 * l'escó és per a la candidatura amb més vots totals (i, si persisteix, per sorteig: aquí
 * l'ordre d'entrada, de manera determinista).
 * Als municipis de fins a 250 residents (llistes obertes, art. 184) no s'aplica D'Hondt:
 * l'escenari retorna `llistesObertes = true` i cap repartiment.
 *
 * ORIENTATIU: és una eina de planificació territorial agregada, no una predicció.
 */

import { llistesObertes, regidorsPerPoblacio } from "./atles-candidatura";

export interface VotsCandidatura {
  id: string;
  vots: number;
}

export interface RepartimentDhondt {
  /** id → escons */
  escons: Record<string, number>;
  /** Candidatures excloses pel llindar */
  excloses: string[];
  /** Quocient del darrer escó assignat */
  darrerQuocient: number;
}

export function dhondt(cands: ReadonlyArray<VotsCandidatura>, escons: number, opts: { llindarPct?: number; votsBlanc?: number } = {}): RepartimentDhondt {
  const llindar = opts.llindarPct ?? 5;
  const valids = cands.reduce((s, c) => s + Math.max(0, c.vots), 0) + Math.max(0, opts.votsBlanc ?? 0);
  const minim = (valids * llindar) / 100;
  const entren = cands.filter((c) => c.vots > 0 && c.vots >= minim);
  const excloses = cands.filter((c) => !entren.includes(c)).map((c) => c.id);
  const res: Record<string, number> = Object.fromEntries(cands.map((c) => [c.id, 0]));
  let darrerQuocient = 0;
  for (let i = 0; i < escons && entren.length; i++) {
    let millor: VotsCandidatura | null = null;
    let q = -1;
    for (const c of entren) {
      const qc = c.vots / (res[c.id] + 1);
      if (qc > q + 1e-12 || (Math.abs(qc - q) <= 1e-12 && millor && c.vots > millor.vots)) {
        q = qc;
        millor = c;
      }
    }
    if (!millor) break;
    res[millor.id]++;
    darrerQuocient = q;
  }
  return { escons: res, excloses, darrerQuocient };
}

export interface EscenariMunicipi {
  ple: number;
  llistesObertes: boolean;
  /** Regidors previstos per a la nostra candidatura (null si llistes obertes) */
  regidors: number | null;
  /** Repartiment complet (inclou "AC" i els rivals) */
  repartiment: Record<string, number> | null;
  majoria: boolean;
}

/**
 * Escenari d'un municipi amb un % de vot propi. Els rivals es poden donar explícitament
 * (`rivals` en %); si no, la resta del vot es reparteix en `nPartits` candidatures iguals.
 */
export function escenariMunicipi(
  poblacio: number | null | undefined,
  pctPropi: number,
  opts: { rivals?: ReadonlyArray<{ id: string; pct: number }>; nPartits?: number; llindarPct?: number; pctBlanc?: number } = {}
): EscenariMunicipi {
  const ple = regidorsPerPoblacio(poblacio);
  if (llistesObertes(poblacio)) return { ple, llistesObertes: true, regidors: null, repartiment: null, majoria: false };
  const base = 100000;
  const propi = Math.max(0, Math.min(100, pctPropi));
  const blanc = Math.max(0, opts.pctBlanc ?? 0);
  let rivals: Array<{ id: string; pct: number }>;
  if (opts.rivals?.length) rivals = opts.rivals.map((r) => ({ id: r.id, pct: Math.max(0, r.pct) }));
  else {
    const n = Math.max(1, Math.round(opts.nPartits ?? 4));
    const resta = Math.max(0, 100 - propi - blanc);
    rivals = Array.from({ length: n }, (_, i) => ({ id: `R${i + 1}`, pct: resta / n }));
  }
  const cands: VotsCandidatura[] = [{ id: "AC", vots: Math.round(propi * base) }, ...rivals.map((r) => ({ id: r.id, vots: Math.round(r.pct * base) }))];
  const r = dhondt(cands, ple, { llindarPct: opts.llindarPct, votsBlanc: Math.round(blanc * base) });
  const nostres = r.escons.AC ?? 0;
  return { ple, llistesObertes: false, regidors: nostres, repartiment: r.escons, majoria: nostres >= Math.floor(ple / 2) + 1 };
}

/**
 * % mínim (aprox., pas de 0,1) per obtenir `objectiu` regidors amb els mateixos supòsits.
 * null si no s'hi arriba ni amb el 100 % o si és un municipi de llistes obertes.
 */
export function pctMinimPerRegidors(
  poblacio: number | null | undefined,
  objectiu: number,
  opts: { nPartits?: number; llindarPct?: number } = {}
): number | null {
  if (llistesObertes(poblacio)) return null;
  let lo = 0, hi = 100;
  const ok = (p: number) => (escenariMunicipi(poblacio, p, opts).regidors ?? 0) >= objectiu;
  if (!ok(hi)) return null;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi * 10) / 10;
}

export interface EscenariAgregat {
  pct: number;
  municipis: number;
  ambCandidatura: number;
  regidors: number;
  majories: number;
  /** Municipis on s'obtindria almenys un regidor */
  ambRepresentacio: number;
  detall: Array<{ ambitId: string; regidors: number | null; ple: number }>;
}

/**
 * Escenari agregat "què passa si arribem al X % a tot arreu" (o amb un % per municipi):
 * suma els regidors previstos als municipis seleccionats.
 */
export function escenariAgregat(
  municipis: ReadonlyArray<{ ambitId: string; poblacio: number | null; pct?: number | null; ambCandidatura?: boolean }>,
  pctGlobal: number,
  opts: { nPartits?: number; llindarPct?: number; nomesAmbCandidatura?: boolean } = {}
): EscenariAgregat {
  let regidors = 0, majories = 0, ambRepresentacio = 0, ambCandidatura = 0;
  const detall: EscenariAgregat["detall"] = [];
  for (const m of municipis) {
    if (opts.nomesAmbCandidatura && !m.ambCandidatura) continue;
    if (m.ambCandidatura) ambCandidatura++;
    const e = escenariMunicipi(m.poblacio, m.pct ?? pctGlobal, opts);
    detall.push({ ambitId: m.ambitId, regidors: e.regidors, ple: e.ple });
    regidors += e.regidors ?? 0;
    if (e.majoria) majories++;
    if ((e.regidors ?? 0) > 0) ambRepresentacio++;
  }
  return { pct: pctGlobal, municipis: detall.length, ambCandidatura, regidors, majories, ambRepresentacio, detall };
}
