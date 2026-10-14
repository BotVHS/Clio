/**
 * Atles — llistes municipals segons la LOREG (mòdul PUR, testejat).
 *
 * - Mida del ple: art. 179.1 (redacció LO 2/2011), verificat sobre el text consolidat del BOE:
 *     fins a 100 residents: 3 · 101-250: 5 · 251-1.000: 7 · 1.001-2.000: 9 · 2.001-5.000: 11 ·
 *     5.001-10.000: 13 · 10.001-20.000: 17 · 20.001-50.000: 21 · 50.001-100.000: 25 ·
 *     a partir de 100.001: un regidor més per cada 100.000 residents o fracció, i un més
 *     quan el resultat sigui parell.
 *   La població que compta és la de les xifres oficials del padró que fixa el decret de
 *   convocatòria (a 1 de gener de l'any anterior a les eleccions; municipals 2027 → padró
 *   a 1-1-2026), no la del territori de l'Atles (Idescat 2025). Exemple: Barcelona tenia 41
 *   regidors el 2023 (1.636.732 hab. el 2022) i en surten 43 amb 1.731.649 hab. (2025),
 *   perquè supera 1.700.000. Si la xifra oficial no coincideix, es fixa al paràmetre
 *   "llista.poblacioLegal" (lib/atles-model.ts, poblacioLOREG).
 * - Llistes obertes (art. 184): municipis de fins a 250 residents; cada llista pot tenir com
 *   a màxim tants noms com regidors (no és obligatori omplir-la).
 * - Resta de municipis: tants candidats com regidors (art. 46.3 i 187) i, opcionalment,
 *   suplents fins a 10 (art. 46.3; no hi ha mínim legal).
 * - Paritat (art. 44 bis i 187.2): CONFIGURABLE (ReglaParitat), perquè la redacció vigent
 *   (LO 2/2024) l'han de validar els serveis jurídics. Per defecte: exempts els municipis
 *   ≤ 3.000 hab.; 3.001-5.000 hab., banda 40-60 %; més de 5.000, alternança (cremallera)
 *   comptant titulars i suplents junts.
 */

import { falten, pl } from "./atles-text";

export const MAX_SUPLENTS_LEGAL = 10;

/** Regidors del ple segons la població (LOREG art. 179.1). */
export function regidorsPerPoblacio(poblacio: number | null | undefined): number {
  const p = Math.max(0, Math.floor(Number(poblacio) || 0));
  if (p <= 100) return 3;
  if (p <= 250) return 5;
  if (p <= 1000) return 7;
  if (p <= 2000) return 9;
  if (p <= 5000) return 11;
  if (p <= 10000) return 13;
  if (p <= 20000) return 17;
  if (p <= 50000) return 21;
  if (p <= 100000) return 25;
  const n = 25 + Math.ceil((p - 100000) / 100000);
  return n % 2 === 0 ? n + 1 : n;
}

/** Majoria absoluta del ple: ⌊N/2⌋ + 1. */
export function majoriaAbsoluta(ple: number): number {
  return Math.floor(ple / 2) + 1;
}

/** Règim de llistes obertes (art. 184): fins a 250 residents. */
export function llistesObertes(poblacio: number | null | undefined): boolean {
  return (Number(poblacio) || 0) <= 250;
}

/** Suplents recomanats (criteri polític, configurable). Per defecte, la taula de B-funcional §6. */
export const SUPLENTS_RECOMANATS_PER_DEFECTE: Readonly<Record<string, number>> = {
  "3": 2, "5": 2, "7": 3, "9": 3, "11": 4, "13": 5, "17": 5, "21": 6, "25": 8, "27": 10,
};

export function suplentsRecomanats(ple: number, taula: Readonly<Record<string, number>> = SUPLENTS_RECOMANATS_PER_DEFECTE): number {
  const claus = Object.keys(taula).map(Number).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  let r = 0;
  for (const k of claus) if (ple >= k) r = taula[String(k)];
  return Math.min(MAX_SUPLENTS_LEGAL, Math.max(0, r));
}

export interface MidaLlista {
  ple: number;
  majoria: number;
  llistesObertes: boolean;
  /** Titulars mínims perquè la Junta admeti la llista (1 en llistes obertes) */
  titularsMinimLegal: number;
  /** Titulars per a una llista completa (= ple) */
  titularsObjectiu: number;
  suplentsMax: number;
  suplentsRecomanats: number;
  /** Persones recomanades (titulars + suplents recomanats) */
  totalRecomanat: number;
}

export function midaLlista(poblacio: number | null | undefined, taulaSuplents?: Readonly<Record<string, number>>): MidaLlista {
  const ple = regidorsPerPoblacio(poblacio);
  const obertes = llistesObertes(poblacio);
  const sr = obertes ? 0 : suplentsRecomanats(ple, taulaSuplents);
  return {
    ple,
    majoria: majoriaAbsoluta(ple),
    llistesObertes: obertes,
    titularsMinimLegal: obertes ? 1 : ple,
    titularsObjectiu: ple,
    suplentsMax: obertes ? 0 : MAX_SUPLENTS_LEGAL,
    suplentsRecomanats: sr,
    totalRecomanat: ple + sr,
  };
}

// ─── Paritat ─────────────────────────────────────────────────────────────────

export type Sexe = "D" | "H" | "X";

/** Regla de paritat configurable (AtlesEleccio.reglaParitat o paràmetre "paritat.regla"). */
export interface ReglaParitat {
  /** Exempts fins a aquesta població (inclosa) */
  exempcioFinsA: number;
  /** Banda percentual fins a aquesta població (inclosa); per sobre, cremallera si `cremallera` */
  bandaFinsA: number;
  /** Mínim de cada sexe dins la banda (40 → entre 40 % i 60 %) */
  bandaMinPct: number;
  /** Si no és null, la banda s'aplica també a cada tram de N llocs (LO 3/2007: trams de 5) */
  bandaTram: number | null;
  /** Per sobre de bandaFinsA: alternança estricta home/dona */
  cremallera: boolean;
  /** Titulars i suplents compten junts (un sol ordre: titulars i després suplents) */
  comptarSuplents: boolean;
}

export const REGLA_PARITAT_PER_DEFECTE: ReglaParitat = {
  exempcioFinsA: 3000,
  bandaFinsA: 5000,
  bandaMinPct: 40,
  bandaTram: null,
  cremallera: true,
  comptarSuplents: true,
};

/** Normalitza una regla parcial (JSON de la BD) amb els valors per defecte. */
export function reglaParitat(parcial: unknown): ReglaParitat {
  const p = parcial && typeof parcial === "object" ? (parcial as Partial<ReglaParitat>) : {};
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return {
    exempcioFinsA: num(p.exempcioFinsA, REGLA_PARITAT_PER_DEFECTE.exempcioFinsA),
    bandaFinsA: num(p.bandaFinsA, REGLA_PARITAT_PER_DEFECTE.bandaFinsA),
    bandaMinPct: num(p.bandaMinPct, REGLA_PARITAT_PER_DEFECTE.bandaMinPct),
    bandaTram: p.bandaTram === null || p.bandaTram === undefined ? null : num(p.bandaTram, 5),
    cremallera: typeof p.cremallera === "boolean" ? p.cremallera : REGLA_PARITAT_PER_DEFECTE.cremallera,
    comptarSuplents: typeof p.comptarSuplents === "boolean" ? p.comptarSuplents : REGLA_PARITAT_PER_DEFECTE.comptarSuplents,
  };
}

export type ModeParitat = "EXEMPTA" | "BANDA" | "CREMALLERA";

export function modeParitat(poblacio: number | null | undefined, regla: ReglaParitat = REGLA_PARITAT_PER_DEFECTE): ModeParitat {
  const p = Number(poblacio) || 0;
  if (p <= regla.exempcioFinsA) return "EXEMPTA";
  if (p <= regla.bandaFinsA || !regla.cremallera) return "BANDA";
  return "CREMALLERA";
}

export interface ResultatParitat {
  ok: boolean;
  mode: ModeParitat;
  dones: number;
  homes: number;
  altres: number;
  /** Persones sense sexe informat (no es pot validar) */
  senseSexe: number;
  errors: string[];
  /** Posicions (1-based dins l'ordre conjunt) que trenquen l'alternança */
  posicionsConflicte: number[];
}

export interface CandidatLlista {
  ordre: number;
  suplent: boolean;
  sexe?: string | null;
  /** RENUNCIA no compta */
  estat?: string | null;
  personaId?: string | null;
}

function ordenaLlista(c: ReadonlyArray<CandidatLlista>): CandidatLlista[] {
  return [...c].filter((x) => x.estat !== "RENUNCIA").sort((a, b) => Number(a.suplent) - Number(b.suplent) || a.ordre - b.ordre);
}

/**
 * Valida la paritat d'una llista. Les persones amb sexe "X" (no binari) no trenquen
 * l'alternança ni compten a la banda (criteri prudent, a validar jurídicament); les que
 * no tenen sexe informat fan que la validació no sigui concloent (error).
 */
export function validaParitat(candidats: ReadonlyArray<CandidatLlista>, poblacio: number | null | undefined, regla: ReglaParitat = REGLA_PARITAT_PER_DEFECTE): ResultatParitat {
  const mode = modeParitat(poblacio, regla);
  const llista = ordenaLlista(candidats).filter((c) => regla.comptarSuplents || !c.suplent);
  const sx = (c: CandidatLlista): Sexe | null => (c.sexe === "D" || c.sexe === "H" || c.sexe === "X" ? c.sexe : null);
  const dones = llista.filter((c) => sx(c) === "D").length;
  const homes = llista.filter((c) => sx(c) === "H").length;
  const altres = llista.filter((c) => sx(c) === "X").length;
  const senseSexe = llista.filter((c) => !sx(c)).length;
  const errors: string[] = [];
  const posicionsConflicte: number[] = [];
  if (mode === "EXEMPTA") return { ok: true, mode, dones, homes, altres, senseSexe, errors, posicionsConflicte };
  if (senseSexe > 0) errors.push(`${pl(senseSexe, "candidat", "candidats")} sense sexe informat: no es pot validar la paritat`);

  const comprovaBanda = (tram: CandidatLlista[], etiqueta: string) => {
    const d = tram.filter((c) => sx(c) === "D").length;
    const h = tram.filter((c) => sx(c) === "H").length;
    const total = d + h;
    if (total === 0) return;
    const min = Math.min(d, h) / total;
    if (min * 100 + 1e-9 < regla.bandaMinPct) {
      errors.push(`${etiqueta}: ${pl(d, "dona", "dones")} i ${pl(h, "home", "homes")} (cal un mínim del ${regla.bandaMinPct} % de cada sexe)`);
    }
  };

  if (mode === "BANDA") {
    comprovaBanda(llista, "Llista");
    if (regla.bandaTram && regla.bandaTram > 0) {
      for (let i = 0; i < llista.length; i += regla.bandaTram) {
        const tram = llista.slice(i, i + regla.bandaTram);
        if (tram.length === regla.bandaTram) comprovaBanda(tram, `Tram ${i + 1}-${i + tram.length}`);
      }
    }
  } else {
    // Cremallera: dues persones consecutives (D/H) no poden ser del mateix sexe
    let anterior: Sexe | null = null;
    llista.forEach((c, i) => {
      const s = sx(c);
      if (s === "D" || s === "H") {
        if (anterior && anterior === s) posicionsConflicte.push(i + 1);
        anterior = s;
      }
    });
    if (posicionsConflicte.length) {
      errors.push(`Alternança trencada a ${posicionsConflicte.length === 1 ? "la posició" : "les posicions"} ${posicionsConflicte.join(", ")}`);
    }
  }
  return { ok: errors.length === 0, mode, dones, homes, altres, senseSexe, errors, posicionsConflicte };
}

// ─── Validació de la llista ──────────────────────────────────────────────────

export interface ValidacioLlista {
  mida: MidaLlista;
  titulars: number;
  suplents: number;
  /** Ordres de titular buits entre 1 i el ple */
  buitsTitulars: number[];
  /** Ordres repetits */
  ordresDuplicats: string[];
  /** Persones que apareixen més d'un cop */
  personesDuplicades: string[];
  massaTitulars: boolean;
  massaSuplents: boolean;
  paritat: ResultatParitat;
  /** Admissible per la Junta (mínim legal, sense excessos, paritat) */
  valida: boolean;
  /** Completa: titulars = ple i paritat vàlida */
  completa: boolean;
  /** % de titulars coberts sobre el ple (0-100) */
  pctCompletesa: number;
  /** Candidats sense acceptació signada / sense elegibilitat verificada */
  senseAcceptacio: number;
  senseElegibilitat: number;
  /** Suplents que falten per arribar als recomanats */
  suplentsPendents: number;
  errors: string[];
  avisos: string[];
}

export interface CandidatValidacio extends CandidatLlista {
  acceptacioSignada?: boolean;
  elegibilitatVerificada?: boolean;
}

export function validaLlista(
  candidats: ReadonlyArray<CandidatValidacio>,
  poblacio: number | null | undefined,
  opts: { regla?: ReglaParitat; taulaSuplents?: Readonly<Record<string, number>> } = {}
): ValidacioLlista {
  const mida = midaLlista(poblacio, opts.taulaSuplents);
  const vius = candidats.filter((c) => c.estat !== "RENUNCIA");
  const tit = vius.filter((c) => !c.suplent);
  const sup = vius.filter((c) => c.suplent);
  const errors: string[] = [];
  const avisos: string[] = [];

  const ordres = new Map<string, number>();
  for (const c of vius) {
    const k = `${c.suplent ? "S" : "T"}${c.ordre}`;
    ordres.set(k, (ordres.get(k) ?? 0) + 1);
  }
  const ordresDuplicats = [...ordres].filter(([, n]) => n > 1).map(([k]) => k);
  const perPersona = new Map<string, number>();
  for (const c of vius) if (c.personaId) perPersona.set(c.personaId, (perPersona.get(c.personaId) ?? 0) + 1);
  const personesDuplicades = [...perPersona].filter(([, n]) => n > 1).map(([k]) => k);

  const ocupats = new Set(tit.map((c) => c.ordre));
  const buitsTitulars: number[] = [];
  for (let i = 1; i <= mida.ple; i++) if (!ocupats.has(i)) buitsTitulars.push(i);

  const massaTitulars = tit.length > mida.ple || tit.some((c) => c.ordre > mida.ple || c.ordre < 1);
  const massaSuplents = sup.length > mida.suplentsMax;
  const paritat = validaParitat(vius, poblacio, opts.regla);

  if (ordresDuplicats.length) errors.push(`Ordres repetits: ${ordresDuplicats.join(", ")}`);
  if (personesDuplicades.length) errors.push("Hi ha persones repetides a la llista");
  if (massaTitulars) errors.push(`Hi ha més titulars que regidors (${mida.ple}) o ordres fora de rang`);
  if (massaSuplents) errors.push(mida.llistesObertes ? "En règim de llistes obertes no hi ha suplents" : `Màxim ${mida.suplentsMax} suplents (LOREG art. 46.3)`);
  if (tit.length < mida.titularsMinimLegal) errors.push(`${mida.titularsMinimLegal === 1 ? "Cal" : "Calen"} ${pl(mida.titularsMinimLegal, "titular", "titulars")} (n'hi ha ${tit.length})`);
  errors.push(...paritat.errors);

  const senseAcceptacio = vius.filter((c) => !c.acceptacioSignada).length;
  const senseElegibilitat = vius.filter((c) => !c.elegibilitatVerificada).length;
  if (senseAcceptacio) avisos.push(`${pl(senseAcceptacio, "candidat", "candidats")} sense acceptació signada`);
  if (senseElegibilitat) avisos.push(`${pl(senseElegibilitat, "candidat", "candidats")} sense elegibilitat verificada`);
  const suplentsPendents = Math.max(0, mida.suplentsRecomanats - sup.length);
  if (suplentsPendents) avisos.push(`${falten(suplentsPendents, "suplent", "suplents")} per arribar als recomanats`);
  if (buitsTitulars.length && tit.length >= mida.titularsMinimLegal && !mida.llistesObertes) avisos.push(`Posicions buides: ${buitsTitulars.join(", ")}`);

  const valida = errors.length === 0;
  const completa = valida && tit.length >= mida.titularsObjectiu && buitsTitulars.length === 0;
  const pctCompletesa = mida.ple ? Math.min(100, Math.round((Math.min(tit.length, mida.ple) / mida.ple) * 100)) : 0;
  return {
    mida, titulars: tit.length, suplents: sup.length, buitsTitulars, ordresDuplicats, personesDuplicades,
    massaTitulars, massaSuplents, paritat, valida, completa, pctCompletesa,
    senseAcceptacio, senseElegibilitat, suplentsPendents, errors, avisos,
  };
}

/**
 * Simulador de llista (P2): proposa una ordenació que compleixi la paritat a partir
 * d'un conjunt de persones (manté el cap de llista i l'ordre relatiu de cada sexe).
 */
export function proposaOrdreParitari<T extends { sexe?: string | null }>(persones: ReadonlyArray<T>, primer?: T): T[] {
  const resta = persones.filter((p) => p !== primer);
  const d = resta.filter((p) => p.sexe === "D");
  const h = resta.filter((p) => p.sexe === "H");
  const altres = resta.filter((p) => p.sexe !== "D" && p.sexe !== "H");
  const out: T[] = primer ? [primer] : [];
  let seguent: "D" | "H" = primer?.sexe === "D" ? "H" : primer?.sexe === "H" ? "D" : d.length >= h.length ? "D" : "H";
  while (d.length || h.length) {
    const cua = seguent === "D" ? d : h;
    const altra = seguent === "D" ? h : d;
    if (cua.length) out.push(cua.shift()!);
    else out.push(altra.shift()!);
    seguent = seguent === "D" ? "H" : "D";
  }
  return [...out, ...altres];
}

// ─── Necessitats globals ─────────────────────────────────────────────────────

export interface NecessitatMunicipi {
  ambitId: string;
  poblacio: number | null;
  /** Candidats titulars ja confirmats (no renúncia) */
  titulars: number;
  suplents: number;
}

export interface NecessitatsGlobals {
  municipis: number;
  titularsNecessaris: number;
  recomanats: number;
  titularsConfirmats: number;
  suplentsConfirmats: number;
  /** Persones que falten per arribar als titulars necessaris */
  deficitTitulars: number;
  /** Persones que falten per arribar als recomanats (titulars + suplents) */
  deficitRecomanat: number;
}

/** "Quantes persones ens falten": suma per a una selecció de municipis. */
export function necessitatsGlobals(llista: ReadonlyArray<NecessitatMunicipi>, taulaSuplents?: Readonly<Record<string, number>>): NecessitatsGlobals {
  let titularsNecessaris = 0, recomanats = 0, titularsConfirmats = 0, suplentsConfirmats = 0, deficitTitulars = 0, deficitRecomanat = 0;
  for (const m of llista) {
    const mida = midaLlista(m.poblacio, taulaSuplents);
    titularsNecessaris += mida.titularsObjectiu;
    recomanats += mida.totalRecomanat;
    const t = Math.min(m.titulars, mida.ple);
    const s = Math.min(m.suplents, mida.suplentsMax);
    titularsConfirmats += t;
    suplentsConfirmats += s;
    deficitTitulars += Math.max(0, mida.titularsObjectiu - t);
    deficitRecomanat += Math.max(0, mida.ple - t) + Math.max(0, mida.suplentsRecomanats - s);
  }
  return { municipis: llista.length, titularsNecessaris, recomanats, titularsConfirmats, suplentsConfirmats, deficitTitulars, deficitRecomanat };
}
