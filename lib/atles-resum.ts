/**
 * Atles — context de càlcul i resum per unitat territorial (PUR).
 *
 * `construeixContext(dades)` calcula, per a cada unitat d'implantació (municipis,
 * districtes i barris de Barcelona, àmbits personalitzats), els indicadors i l'estat
 * efectiu. Sobre aquest context treballen les alertes, els agregats, els KPI, el
 * radar i el payload compacte del mapa.
 */

import type { AmbitNode } from "./atles-ambits";
import { construeixArbre, type ArbreAmbits } from "./atles-ambits";
import { estatEfectiu, indexa, indicadors, type EstatEfectiu, type IndexAtles, type IndicadorsAmbit } from "./atles-estats";
import type { DadesAtles, Prioritat } from "./atles-model";

export const TIPUS_UNITAT = new Set(["MUNICIPI", "DISTRICTE", "BARRI", "ALTRE"]);

export interface ContextAtles {
  ix: IndexAtles;
  arbre: ArbreAmbits;
  ambits: Map<string, AmbitNode>;
  /** Unitats d'implantació (municipis, districtes, barris, personalitzats) */
  unitats: string[];
  ind: Map<string, IndicadorsAmbit>;
  estat: Map<string, EstatEfectiu>;
}

export function construeixContext(dades: DadesAtles): ContextAtles {
  const ix = indexa(dades);
  const arbre = construeixArbre(dades.ambits);
  const ambits = new Map(dades.ambits.map((a) => [a.id, a]));
  const unitats = dades.ambits.filter((a) => TIPUS_UNITAT.has(a.tipus) && a.actiu !== false).map((a) => a.id);
  const ind = new Map<string, IndicadorsAmbit>();
  const estat = new Map<string, EstatEfectiu>();
  for (const id of unitats) {
    const i = indicadors(ix, id);
    ind.set(id, i);
    estat.set(id, estatEfectiu(ix, id, i));
  }
  return { ix, arbre, ambits, unitats, ind, estat };
}

/** Indicadors i estat d'un àmbit qualsevol (calculats a demanda si no és una unitat). */
export function indicadorsDe(ctx: ContextAtles, ambitId: string): IndicadorsAmbit {
  let i = ctx.ind.get(ambitId);
  if (!i) {
    i = indicadors(ctx.ix, ambitId);
    ctx.ind.set(ambitId, i);
  }
  return i;
}

export function estatDe(ctx: ContextAtles, ambitId: string): EstatEfectiu {
  let e = ctx.estat.get(ambitId);
  if (!e) {
    e = estatEfectiu(ctx.ix, ambitId, indicadorsDe(ctx, ambitId));
    ctx.estat.set(ambitId, e);
  }
  return e;
}

export function prioritatDe(ctx: ContextAtles, ambitId: string): Prioritat | null {
  return ctx.ix.dades.implantacions.get(ambitId)?.prioritat ?? null;
}

/** Unitats (municipis/barris…) dins el subarbre d'un àmbit. */
export function unitatsDe(ctx: ContextAtles, ambitId: string): string[] {
  const set = new Set(ctx.unitats);
  return ctx.arbre.descendents(ambitId).filter((id) => set.has(id));
}

/** Municipis (no barris) dins el subarbre d'un àmbit. */
export function municipisDe(ctx: ContextAtles, ambitId: string): string[] {
  return ctx.arbre.descendents(ambitId).filter((id) => ctx.ambits.get(id)?.tipus === "MUNICIPI");
}
