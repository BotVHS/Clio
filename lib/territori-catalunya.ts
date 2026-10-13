/**
 * Territori oficial de Catalunya (947 municipis, 43 comarques, 8 vegueries + Aran,
 * 44 demarcacions orgàniques, 10 districtes i 73 barris de Barcelona).
 *
 * ÚS AL SERVIDOR: importa prisma/data/territori-catalunya.json (~200 KB), generat per
 * scripts/atles/build-atles.mjs a partir de les dades obertes de la Generalitat
 * (ICGC 5ryy-c5zw, població ehvx-5ty7) i d'Open Data BCN. No l'importeu des de
 * components de client: el client ja té la mateixa informació (amb geometria) a
 * public/maps/atles-catalunya.v1.json.
 *
 * Funció principal (la fa servir també el mòdul Dia D):
 *   resolMunicipi("08019") → { ine, nom, comarcaCodi, comarcaNom, vegueriaCodi, vegueriaNom,
 *                             poblacio, demarcacioCodi, … }
 *   resolMunicipiPerNom("L'Hospitalet") → mateix objecte + com s'ha resolt
 */

import dades from "@/prisma/data/territori-catalunya.json";
import { construeixIndex, resolNom, cercaNoms, type IndexNoms, type ResolucioNom } from "./atles-noms";

export interface VegueriaRef {
  codi: string;
  nom: string;
  capital: string;
}
export interface ComarcaRef {
  codi: string;
  nom: string;
  capital: string;
  /** Vegueries que toca (l'Anoia en toca dues: 07 i 08) */
  vegueries: string[];
}
export interface DemarcacioRef {
  /** "01".."43" (igual que la comarca) o "BCN" (Barcelona ciutat, estatuts arts. 22.1 i 26.3) */
  codi: string;
  nom: string;
  comarcaOficial: string;
}
export interface MunicipiRef {
  ine: string;
  idescat: string;
  nom: string;
  comarca: string;
  vegueria: string;
  demarcacio: string;
  pob: number | null;
  km2: number | null;
  /** Centroide (punt d'etiqueta) en unitats del mapa; km = unitats × KM_PER_UNITAT */
  c: [number, number] | null;
}
export interface BcnDistricteRef {
  codi: string;
  nom: string;
}
export interface BcnBarriRef {
  codi: string;
  nom: string;
  districte: string;
}

interface DadesTerritori {
  v: number;
  generat: string;
  fonts: Record<string, string>;
  kmPerUnitat: number;
  vegueries: VegueriaRef[];
  comarques: ComarcaRef[];
  demarcacions: DemarcacioRef[];
  municipis: Array<Omit<MunicipiRef, "c" | "pob" | "km2"> & { pob?: number | null; km2?: number | null; c?: number[] | null }>;
  barcelona?: { municipi: string; districtes: BcnDistricteRef[]; barris: BcnBarriRef[] };
}

const D = dades as unknown as DadesTerritori;

export const TERRITORI_VERSIO = D.generat;
export const TERRITORI_FONTS = D.fonts;
export const KM_PER_UNITAT = D.kmPerUnitat;
export const INE_BARCELONA = "08019";

export const VEGUERIES: readonly VegueriaRef[] = D.vegueries;
export const COMARQUES: readonly ComarcaRef[] = D.comarques;
export const DEMARCACIONS: readonly DemarcacioRef[] = D.demarcacions;
export const MUNICIPIS: readonly MunicipiRef[] = D.municipis.map((m) => ({
  ...m,
  pob: m.pob ?? null,
  km2: m.km2 ?? null,
  c: m.c && m.c.length === 2 ? [m.c[0], m.c[1]] : null,
}));
export const BCN_DISTRICTES: readonly BcnDistricteRef[] = D.barcelona?.districtes ?? [];
export const BCN_BARRIS: readonly BcnBarriRef[] = D.barcelona?.barris ?? [];

const PER_INE = new Map(MUNICIPIS.map((m) => [m.ine, m]));
const COMARCA_PER_CODI = new Map(COMARQUES.map((c) => [c.codi, c]));
const VEGUERIA_PER_CODI = new Map(VEGUERIES.map((v) => [v.codi, v]));
const DEMARCACIO_PER_CODI = new Map(DEMARCACIONS.map((d) => [d.codi, d]));

/** Municipi resolt amb noms de comarca i vegueria (contracte compartit amb Dia D). */
export interface MunicipiResolt {
  ine: string;
  idescat: string;
  nom: string;
  comarcaCodi: string;
  comarcaNom: string;
  vegueriaCodi: string;
  vegueriaNom: string;
  poblacio: number | null;
  superficieKm2: number | null;
  /** Demarcació orgànica: codi de comarca o "BCN" per a Barcelona ciutat */
  demarcacioCodi: string;
  demarcacioNom: string;
}

export function comarcaPerCodi(codi: string): ComarcaRef | null {
  return COMARCA_PER_CODI.get(codi) ?? null;
}
export function vegueriaPerCodi(codi: string): VegueriaRef | null {
  return VEGUERIA_PER_CODI.get(codi) ?? null;
}
export function demarcacioPerCodi(codi: string): DemarcacioRef | null {
  return DEMARCACIO_PER_CODI.get(codi) ?? null;
}
export function municipiRef(ine: string): MunicipiRef | null {
  return PER_INE.get(ine) ?? null;
}

/** Resol un codi INE (5 xifres; també accepta Idescat de 6) a les dades territorials. */
export function resolMunicipi(ine: string | null | undefined): MunicipiResolt | null {
  if (!ine) return null;
  let codi = String(ine).trim();
  if (/^\d{6}$/.test(codi)) codi = index().perIdescat.get(codi) ?? "";
  const m = PER_INE.get(codi);
  if (!m) return null;
  const c = COMARCA_PER_CODI.get(m.comarca);
  const v = VEGUERIA_PER_CODI.get(m.vegueria);
  const d = DEMARCACIO_PER_CODI.get(m.demarcacio);
  return {
    ine: m.ine,
    idescat: m.idescat,
    nom: m.nom,
    comarcaCodi: m.comarca,
    comarcaNom: c?.nom ?? m.comarca,
    vegueriaCodi: m.vegueria,
    vegueriaNom: v?.nom ?? m.vegueria,
    poblacio: m.pob,
    superficieKm2: m.km2,
    demarcacioCodi: m.demarcacio,
    demarcacioNom: d?.nom ?? m.demarcacio,
  };
}

let INDEX: IndexNoms | null = null;
/** Índex de noms (oficials + sinònims estàtics). Es construeix un sol cop. */
export function index(): IndexNoms {
  if (!INDEX) {
    INDEX = construeixIndex(MUNICIPIS.map((m) => ({ ine: m.ine, nom: m.nom, comarca: m.comarca, pob: m.pob ?? undefined, idescat: m.idescat })));
  }
  return INDEX;
}

/**
 * Resol un nom de municipi (text lliure) a dades territorials.
 * `comarca` pot ser el codi oficial o el nom de la comarca (desambigua).
 * `sinonimsExtra` (p. ex. MunicipiSinonim de la BD) s'afegeixen a l'índex.
 */
export function resolMunicipiPerNom(
  text: string | null | undefined,
  opts: { comarca?: string | null; sinonimsExtra?: ReadonlyArray<{ nom: string; ine: string }> } = {}
): { municipi: MunicipiResolt | null; resolucio: ResolucioNom } {
  const idx = opts.sinonimsExtra?.length
    ? construeixIndex(index().entrades, opts.sinonimsExtra)
    : index();
  const comarca = opts.comarca ? resolComarcaCodi(opts.comarca) : null;
  const resolucio = resolNom(idx, text, { comarca });
  return { municipi: resolucio.segur && resolucio.ine ? resolMunicipi(resolucio.ine) : null, resolucio };
}

/** Cerca per autocompletar (nom, prefix, paraula o codi INE). */
export function cercaMunicipis(text: string, limit = 10): MunicipiResolt[] {
  return cercaNoms(index(), text, limit)
    .map((e) => resolMunicipi(e.ine))
    .filter((m): m is MunicipiResolt => m !== null);
}

/** Codi de comarca oficial a partir del codi o del nom (accepta "La Selva", "Val d'Aran"…). */
export function resolComarcaCodi(text: string): string | null {
  const t = String(text ?? "").trim();
  if (!t) return null;
  if (COMARCA_PER_CODI.has(t)) return t;
  if (/^\d{1}$/.test(t) && COMARCA_PER_CODI.has("0" + t)) return "0" + t;
  const norm = (s: string) =>
    s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^(el|la|els|les)\s+/, "").replace(/^l'/, "").replace(/[-\s]+/g, " ").trim();
  const k = norm(t);
  const alies: Record<string, string> = { aran: "39", "vall d'aran": "39", "val d'aran": "39" };
  if (alies[k]) return alies[k];
  return COMARQUES.find((c) => norm(c.nom) === k)?.codi ?? null;
}

/** Municipis d'una comarca oficial, d'una demarcació o d'una vegueria. */
export function municipisDe(filtre: { comarca?: string; demarcacio?: string; vegueria?: string }): MunicipiRef[] {
  return MUNICIPIS.filter(
    (m) =>
      (!filtre.comarca || m.comarca === filtre.comarca) &&
      (!filtre.demarcacio || m.demarcacio === filtre.demarcacio) &&
      (!filtre.vegueria || m.vegueria === filtre.vegueria)
  );
}

/** Vegueria principal d'una comarca: la que concentra més població dels seus municipis. */
export function vegueriaPrincipal(comarcaCodi: string): string | null {
  const c = COMARCA_PER_CODI.get(comarcaCodi);
  if (!c) return null;
  if (c.vegueries.length === 1) return c.vegueries[0];
  const pes = new Map<string, number>();
  for (const m of MUNICIPIS) if (m.comarca === comarcaCodi) pes.set(m.vegueria, (pes.get(m.vegueria) ?? 0) + (m.pob ?? 0));
  return [...pes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? c.vegueries[0];
}

/** Distància aproximada en km entre dos municipis (centroides del mapa). */
export function distanciaKm(ineA: string, ineB: string): number | null {
  const a = PER_INE.get(ineA)?.c;
  const b = PER_INE.get(ineB)?.c;
  if (!a || !b) return null;
  return Math.hypot(a[0] - b[0], a[1] - b[1]) * KM_PER_UNITAT;
}
