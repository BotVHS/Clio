/**
 * Dia D — territori: resol un municipi (INE) a la seva comarca i vegueria.
 *
 * Fa servir el mòdul compartit de l'Atles (lib/territori-catalunya.ts, dades oficials de
 * prisma/data/territori-catalunya.json). Codis: vegueria "00".."08", comarca "01".."43".
 * Si el municipi no és de Catalunya (o no es troba), retorna els codis a null: mai
 * bloqueja una importació ni un registre.
 */

import { cercaMunicipis, comarcaPerCodi, resolMunicipi, resolMunicipiPerNom, vegueriaPerCodi, vegueriaPrincipal } from "./territori-catalunya";

export interface AmbitMunicipi {
  ine: string;
  nom: string | null;
  comarcaCodi: string | null;
  comarcaNom: string | null;
  vegueriaCodi: string | null;
  vegueriaNom: string | null;
  poblacio: number | null;
  provincia: string;
}

export function resolAmbitMunicipi(ine: string): AmbitMunicipi {
  const m = resolMunicipi(ine);
  return {
    ine,
    nom: m?.nom ?? null,
    comarcaCodi: m?.comarcaCodi ?? null,
    comarcaNom: m?.comarcaNom ?? null,
    vegueriaCodi: m?.vegueriaCodi ?? null,
    vegueriaNom: m?.vegueriaNom ?? null,
    poblacio: m?.poblacio ?? null,
    provincia: ine.slice(0, 2),
  };
}

/** INE d'un municipi escrit amb el nom (només si la resolució és segura). */
export function ineDeNomMunicipi(nom: string | null | undefined, comarca?: string | null): string | null {
  if (!nom?.trim()) return null;
  return resolMunicipiPerNom(nom, { comarca }).municipi?.ine ?? null;
}

export function nomComarca(codi: string | null | undefined): string | null {
  return codi ? comarcaPerCodi(codi)?.nom ?? null : null;
}

export function nomVegueria(codi: string | null | undefined): string | null {
  return codi ? vegueriaPerCodi(codi)?.nom ?? null : null;
}

/** Nom llegible d'una referència d'àmbit (per a llistats i cadenes d'escalada). */
export function etiquetaAmbit(a: { nivell: string; municipiIne?: string | null; comarcaCodi?: string | null; vegueriaCodi?: string | null }, colegiNom?: string | null): string {
  switch (a.nivell) {
    case "NACIONAL":
      return "Catalunya";
    case "VEGUERIA":
      return nomVegueria(a.vegueriaCodi) ?? a.vegueriaCodi ?? "—";
    case "COMARCA":
      return nomComarca(a.comarcaCodi) ?? a.comarcaCodi ?? "—";
    case "MUNICIPI":
      return (a.municipiIne && resolMunicipi(a.municipiIne)?.nom) || a.municipiIne || "—";
    default:
      return colegiNom ?? "Col·legi";
  }
}

export { cercaMunicipis };

/** Ubicació (codis territorials) d'un àmbit donat per nivell i referència (per comprovar contencions). */
export function ubicacioDeAmbit(nivell: string, ref: string | null | undefined, colegi?: { id: string; municipiIne: string; comarcaCodi: string | null; vegueriaCodi: string | null } | null) {
  if (!ref) return {};
  switch (nivell) {
    case "COLEGI":
      return colegi ? { colegiId: colegi.id, municipiIne: colegi.municipiIne, comarcaCodi: colegi.comarcaCodi, vegueriaCodi: colegi.vegueriaCodi } : { colegiId: ref };
    case "MUNICIPI": {
      const a = resolAmbitMunicipi(ref);
      return { municipiIne: ref, comarcaCodi: a.comarcaCodi, vegueriaCodi: a.vegueriaCodi };
    }
    case "COMARCA":
      return { comarcaCodi: ref, vegueriaCodi: vegueriaPrincipal(ref) };
    case "VEGUERIA":
      return { vegueriaCodi: ref };
    default:
      return {};
  }
}
