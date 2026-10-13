/**
 * Atles (client) — tipus i índexs de la geometria estàtica (public/maps/atles-*.v1.json).
 * Mòdul PUR (sense React): el fan servir el mapa, el MiniMapa, el cercador i els tests.
 */

import type { Bbox, Projeccio } from "@/lib/atles-geo";

export type Punt = [number, number];

export interface GeoVegueria {
  codi: string;
  nom: string;
  capital: string;
  nMunicipis: number;
  pob: number;
  c: Punt;
  bb: Bbox;
  d: string;
}

export interface GeoComarca {
  codi: string;
  nom: string;
  capital: string;
  nMunicipis: number;
  pob: number;
  vegueries: string[];
  c: Punt;
  bb: Bbox;
  d: string;
}

export interface GeoDemarcacio {
  codi: string;
  nom: string;
  comarcaOficial: string;
  nMunicipis: number;
  pob: number;
  igualQueComarca?: boolean;
  c?: Punt;
  bb?: Bbox;
  d?: string;
}

export interface GeoMunicipi {
  ine: string;
  idescat: string;
  nom: string;
  comarca: string;
  vegueria: string;
  pob: number | null;
  km2: number | null;
  /** Punt d'etiqueta */
  c: Punt;
  /** Seu de l'ajuntament */
  s?: Punt;
  bb: Bbox;
  d: string;
}

export interface GeoCatalunya {
  v: 1;
  generat: string;
  viewBox: [number, number, number, number];
  projeccio: Projeccio;
  vegueries: GeoVegueria[];
  comarques: GeoComarca[];
  demarcacions: GeoDemarcacio[];
  municipis: GeoMunicipi[];
  malles: { municipis: string; comarques: string; demarcacions: string; vegueries: string; contorn: string };
}

export interface GeoDistricte {
  codi: string;
  nom: string;
  nBarris: number;
  c: Punt;
  bb: Bbox;
  d: string;
}

export interface GeoBarri {
  codi: string;
  nom: string;
  districte: string;
  c: Punt;
  bb: Bbox;
  d: string;
}

export interface GeoBarcelona {
  v: 1;
  municipi: string;
  /** Escala respecte de la geometria de Catalunya (20) */
  factor: number;
  projeccio: Projeccio;
  districtes: GeoDistricte[];
  barris: GeoBarri[];
  malles: { barris: string; districtes: string; contorn: string };
}

export const INE_BARCELONA = "08019";

/** Índexs de consulta ràpida sobre la geometria (es construeixen una sola vegada). */
export interface IndexGeo {
  geo: GeoCatalunya;
  municipi: Map<string, GeoMunicipi>;
  comarca: Map<string, GeoComarca>;
  vegueria: Map<string, GeoVegueria>;
  /** Municipis per comarca i per vegueria (INE) */
  perComarca: Map<string, string[]>;
  perVegueria: Map<string, string[]>;
  /** Comarques ordenades alfabèticament (per als selectors) */
  comarquesOrdenades: GeoComarca[];
  vegueriesOrdenades: GeoVegueria[];
}

const CACHE = new WeakMap<GeoCatalunya, IndexGeo>();

export function indexaGeo(geo: GeoCatalunya): IndexGeo {
  const ja = CACHE.get(geo);
  if (ja) return ja;
  const municipi = new Map(geo.municipis.map((m) => [m.ine, m]));
  const comarca = new Map(geo.comarques.map((c) => [c.codi, c]));
  const vegueria = new Map(geo.vegueries.map((v) => [v.codi, v]));
  const perComarca = new Map<string, string[]>();
  const perVegueria = new Map<string, string[]>();
  for (const m of geo.municipis) {
    (perComarca.get(m.comarca) ?? perComarca.set(m.comarca, []).get(m.comarca)!).push(m.ine);
    (perVegueria.get(m.vegueria) ?? perVegueria.set(m.vegueria, []).get(m.vegueria)!).push(m.ine);
  }
  const ix: IndexGeo = {
    geo,
    municipi,
    comarca,
    vegueria,
    perComarca,
    perVegueria,
    comarquesOrdenades: [...geo.comarques].sort((a, b) => a.nom.localeCompare(b.nom, "ca")),
    vegueriesOrdenades: [...geo.vegueries].sort((a, b) => nomVegueria(a.nom).localeCompare(nomVegueria(b.nom), "ca")),
  };
  CACHE.set(geo, ix);
  return ix;
}

/** Nom curt de vegueria ("Val d'Aran (entitat territorial singular)" → "Val d'Aran"). */
export function nomVegueria(nom: string): string {
  return nom.replace(/\s*\(.*\)\s*$/, "");
}

/** Demarcació orgànica d'un municipi: Barcelona ciutat és "BCN"; la resta, la comarca. */
export function demarcacioDe(m: Pick<GeoMunicipi, "ine" | "comarca">): string {
  return m.ine === INE_BARCELONA ? "BCN" : m.comarca;
}

/** Id d'àmbit (lib/atles-ambits.ts) a partir de la clau geo. */
export function ambitIdDeClau(clau: string): string {
  return /^\d{5}/.test(clau) ? `M${clau}` : clau;
}
/** Clau geo a partir d'un id d'àmbit de municipi, districte o barri (o null). */
export function clauDeAmbitId(id: string): string | null {
  return /^M\d{5}/.test(id) ? id.slice(1) : null;
}

export type TipusSeleccio = "municipi" | "districte" | "barri" | "comarca" | "vegueria";

export interface Seleccio {
  tipus: TipusSeleccio;
  /** Id d'àmbit ("M08298", "M08019-B07", "D24", "V07") */
  ambitId: string;
  /** Clau geo (INE o "08019-B07") o codi de comarca/vegueria */
  codi: string;
}

/** Interpreta el paràmetre `sel` de la URL. */
export function parseSeleccio(sel: string | null | undefined): Seleccio | null {
  if (!sel) return null;
  let m = sel.match(/^M(\d{5})$/);
  if (m) return { tipus: "municipi", ambitId: sel, codi: m[1] };
  m = sel.match(/^M(\d{5}-D\d{2})$/);
  if (m) return { tipus: "districte", ambitId: sel, codi: m[1] };
  m = sel.match(/^M(\d{5}-B\d{2})$/);
  if (m) return { tipus: "barri", ambitId: sel, codi: m[1] };
  m = sel.match(/^D(\d{2})$/);
  if (m) return { tipus: "comarca", ambitId: sel, codi: m[1] };
  m = sel.match(/^V(\d{2})$/);
  if (m) return { tipus: "vegueria", ambitId: sel, codi: m[1] };
  return null;
}

/** Bbox d'una selecció (en unitats del mapa de Catalunya). */
export function bboxSeleccio(ix: IndexGeo, s: Seleccio, bcn?: GeoBarcelona | null): Bbox | null {
  switch (s.tipus) {
    case "municipi":
      return ix.municipi.get(s.codi)?.bb ?? null;
    case "comarca":
      return ix.comarca.get(s.codi)?.bb ?? null;
    case "vegueria":
      return ix.vegueria.get(s.codi)?.bb ?? null;
    case "districte":
    case "barri": {
      if (!bcn) return ix.municipi.get(INE_BARCELONA)?.bb ?? null;
      const codi = s.codi.slice(-2);
      const el = s.tipus === "districte" ? bcn.districtes.find((d) => d.codi === codi) : bcn.barris.find((b) => b.codi === codi);
      if (!el) return null;
      const f = bcn.factor;
      return [el.bb[0] / f, el.bb[1] / f, el.bb[2] / f, el.bb[3] / f];
    }
  }
}

/** Amplia un bbox perquè no quedi enganxat a les vores (mínim `minim` unitats). */
export function ampliaBbox(bb: Bbox, factor = 0.15, minim = 30): Bbox {
  const w = Math.max(minim, bb[2] - bb[0]);
  const h = Math.max(minim, bb[3] - bb[1]);
  const cx = (bb[0] + bb[2]) / 2;
  const cy = (bb[1] + bb[3]) / 2;
  const hw = (w / 2) * (1 + factor);
  const hh = (h / 2) * (1 + factor);
  return [cx - hw, cy - hh, cx + hw, cy + hh];
}

export function intersecta(a: Bbox, b: Bbox): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

/** Trams de població (filtre) */
export const TRAMS_POBLACIO = [
  { id: "0-1000", nom: "Fins a 1.000 hab.", min: 0, max: 1000 },
  { id: "1000-5000", nom: "1.001 – 5.000 hab.", min: 1001, max: 5000 },
  { id: "5000-20000", nom: "5.001 – 20.000 hab.", min: 5001, max: 20000 },
  { id: "20000-50000", nom: "20.001 – 50.000 hab.", min: 20001, max: 50000 },
  { id: "50000-", nom: "Més de 50.000 hab.", min: 50001, max: Infinity },
] as const;
