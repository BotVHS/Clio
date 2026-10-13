/**
 * Atles — àmbits oficials derivats del territori (servidor).
 *
 * `ambitsOficials()` és la llista que el seed (scripts/seed-territori.js) desa a la
 * taula AtlesAmbit: 1 Catalunya + 9 vegueries + 44 demarcacions + 947 municipis +
 * 10 districtes + 73 barris = 1.084 àmbits. El seed en té una còpia en JS; el test
 * __tests__/atles-territori.test.ts comprova que coincideixen.
 */

import {
  AMBIT_CATALUNYA,
  construeixArbre,
  idBarri,
  idDemarcacio,
  idDistricte,
  idMunicipi,
  idVegueria,
  type AmbitNode,
  type ArbreAmbits,
} from "./atles-ambits";
import {
  BCN_BARRIS,
  BCN_DISTRICTES,
  COMARQUES,
  DEMARCACIONS,
  INE_BARCELONA,
  MUNICIPIS,
  VEGUERIES,
  vegueriaPrincipal,
} from "./territori-catalunya";

export interface AmbitOficial extends AmbitNode {
  ordre: number;
}

let CACHE: AmbitOficial[] | null = null;

export function ambitsOficials(): AmbitOficial[] {
  if (CACHE) return CACHE;
  const out: AmbitOficial[] = [];
  const pobTotal = MUNICIPIS.reduce((s, m) => s + (m.pob ?? 0), 0);
  out.push({ id: AMBIT_CATALUNYA, tipus: "CATALUNYA", codi: "CAT", nom: "Catalunya", parentId: null, poblacio: pobTotal, ordre: 0 });
  for (const v of VEGUERIES) {
    out.push({
      id: idVegueria(v.codi),
      tipus: "VEGUERIA",
      codi: v.codi,
      nom: v.nom,
      parentId: AMBIT_CATALUNYA,
      vegueriaCodi: v.codi,
      poblacio: MUNICIPIS.filter((m) => m.vegueria === v.codi).reduce((s, m) => s + (m.pob ?? 0), 0),
      ordre: Number(v.codi),
    });
  }
  for (const d of DEMARCACIONS) {
    const vp = d.codi === "BCN" ? "01" : vegueriaPrincipal(d.comarcaOficial) ?? "01";
    out.push({
      id: idDemarcacio(d.codi),
      tipus: "DEMARCACIO",
      codi: d.codi,
      nom: d.nom,
      parentId: idVegueria(vp),
      comarcaCodi: d.comarcaOficial,
      vegueriaCodi: vp,
      poblacio: MUNICIPIS.filter((m) => m.demarcacio === d.codi).reduce((s, m) => s + (m.pob ?? 0), 0),
      ordre: d.codi === "BCN" ? 0 : Number(d.codi),
    });
  }
  for (const m of MUNICIPIS) {
    out.push({
      id: idMunicipi(m.ine),
      tipus: "MUNICIPI",
      codi: m.ine,
      nom: m.nom,
      parentId: idDemarcacio(m.demarcacio),
      municipiIne: m.ine,
      comarcaCodi: m.comarca,
      vegueriaCodi: m.vegueria,
      poblacio: m.pob,
      ordre: 0,
    });
  }
  for (const d of BCN_DISTRICTES) {
    out.push({
      id: idDistricte(INE_BARCELONA, d.codi),
      tipus: "DISTRICTE",
      codi: d.codi,
      nom: d.nom,
      parentId: idMunicipi(INE_BARCELONA),
      municipiIne: INE_BARCELONA,
      comarcaCodi: "13",
      vegueriaCodi: "01",
      poblacio: null,
      ordre: Number(d.codi),
    });
  }
  for (const b of BCN_BARRIS) {
    out.push({
      id: idBarri(INE_BARCELONA, b.codi),
      tipus: "BARRI",
      codi: b.codi,
      nom: b.nom,
      parentId: idDistricte(INE_BARCELONA, b.districte),
      municipiIne: INE_BARCELONA,
      comarcaCodi: "13",
      vegueriaCodi: "01",
      poblacio: null,
      ordre: Number(b.codi),
    });
  }
  CACHE = out;
  return out;
}

let ARBRE: ArbreAmbits | null = null;
/** Arbre dels àmbits oficials (sense els personalitzats de la BD). */
export function arbreOficial(): ArbreAmbits {
  if (!ARBRE) ARBRE = construeixArbre(ambitsOficials());
  return ARBRE;
}

/** Nom de comarca oficial per codi (per a les vistes "oficials"). */
export function nomComarca(codi: string | null | undefined): string | null {
  return COMARQUES.find((c) => c.codi === codi)?.nom ?? null;
}
