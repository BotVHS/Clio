/**
 * Atles — model del mapa (PUR): estil de cada unitat (municipi, districte, barri) i
 * agregats per comarca o vegueria per a la capa activa. El calcula una sola vegada
 * l'orquestrador i el fan servir el mapa (aplicant atributs al DOM) i la llegenda
 * (recomptes per classe).
 */

import type { AtlesMapaFila } from "@/lib/atles-contracte";
import { agrega, classesAgregat, classificaAgregat, COLOR_BASE, COLOR_FORA, COLORS_VEGUERIA, idPatro, NEUTRE, textAgregat, type ClasseCapa, type ContextCapa, type DefCapa } from "../comu/capes";
import { passaFiltres, unitatDeMapa, type FiltresAtles, type NivellMapa } from "../comu/filtres";
import { INE_BARCELONA, type GeoBarcelona, type IndexGeo } from "../comu/geometria";

export const PREFIX_PATRO = "am";

export interface EstilUnitat {
  /** Índex de classe (-1 sense dades; -2 fora d'abast) */
  classe: number;
  /** Color o patró ("url(#…)") */
  fill: string;
  /** Visible segons els filtres i l'aïllament de la llegenda */
  visible: boolean;
  /** Contorn de "forat estratègic" */
  contorn: boolean;
  fora: boolean;
}

export interface ModelMapa {
  classes: ClasseCapa[];
  estils: Map<string, EstilUnitat>;
  /** Unitats per classe (només municipis visibles segons els filtres) */
  recompte: number[];
  senseDades: number;
  /** Municipis que passen els filtres */
  visibles: number;
  total: number;
  /** Claus (INE) dels municipis visibles */
  clausVisibles: Set<string>;
}

const fillDe = (c: ClasseCapa | undefined, perDefecte: string) => (c ? (c.patro ? `url(#${idPatro(PREFIX_PATRO, c)})` : c.color) : perDefecte);

export function calculaModel(a: {
  index: IndexGeo;
  bcn: GeoBarcelona | null;
  files: ReadonlyMap<string, AtlesMapaFila>;
  ctx: ContextCapa;
  capa: DefCapa;
  filtres: FiltresAtles;
  iso: string | null;
  vegueries: boolean;
}): ModelMapa {
  const { index, bcn, files, ctx, capa, filtres, iso, vegueries } = a;
  const classes = capa.classes(ctx);
  const estatsClaus = ctx.estats.map((e) => e.clau);
  const estils = new Map<string, EstilUnitat>();
  const recompte = classes.map(() => 0);
  let senseDades = 0;
  let visibles = 0;
  const clausVisibles = new Set<string>();
  const isoIdx = iso ? classes.findIndex((c) => c.id === iso) : -1;

  const estil = (clau: string, geo: { vegueria: string; comarca: string; pob: number | null } | null, compta: boolean): EstilUnitat => {
    const f = files.get(clau);
    const fora = f?.[20] === 1;
    const passa = passaFiltres(unitatDeMapa(geo, f, estatsClaus), filtres);
    let classe: number;
    let fill: string;
    if (fora) {
      classe = -2;
      fill = COLOR_FORA;
    } else if (capa.id === "base") {
      classe = 0;
      fill = vegueries && geo ? fillDe(COLORS_VEGUERIA[geo.vegueria], COLOR_BASE) : COLOR_BASE;
    } else {
      classe = f ? capa.classifica(f, ctx) : -1;
      fill = classe >= 0 ? fillDe(classes[classe], NEUTRE) : NEUTRE;
    }
    const visible = passa && !fora && (isoIdx < 0 || classe === isoIdx);
    if (compta && passa && !fora) {
      visibles++;
      clausVisibles.add(clau);
      if (classe >= 0) recompte[classe]++;
      else senseDades++;
    }
    return { classe, fill, visible, contorn: !!(f && !fora && capa.contorn?.(f)), fora };
  };

  for (const m of index.geo.municipis) estils.set(m.ine, estil(m.ine, m, true));
  if (bcn) {
    const m = index.municipi.get(INE_BARCELONA) ?? null;
    for (const d of bcn.districtes) estils.set(`${INE_BARCELONA}-D${d.codi}`, estil(`${INE_BARCELONA}-D${d.codi}`, m, false));
    for (const b of bcn.barris) estils.set(`${INE_BARCELONA}-B${b.codi}`, estil(`${INE_BARCELONA}-B${b.codi}`, m, false));
  }
  return { classes, estils, recompte, senseDades, visibles, total: index.geo.municipis.length, clausVisibles };
}

export interface AgregatGrup {
  codi: string;
  nom: string;
  valor: number | null;
  text: string;
  classe: number;
  fill: string;
  unitats: number;
  /** Municipis del grup que passen els filtres */
  visibles: number;
}

/** Agregats per comarca o vegueria (només amb els municipis que passen els filtres). */
export function calculaAgregats(a: { nivell: NivellMapa; index: IndexGeo; files: ReadonlyMap<string, AtlesMapaFila>; ctx: ContextCapa; capa: DefCapa; model: ModelMapa; vegueries: boolean }): {
  grups: AgregatGrup[];
  classes: ClasseCapa[];
} {
  const { nivell, index, files, ctx, capa, model, vegueries } = a;
  const classes = classesAgregat(capa);
  if (nivell === "municipi") return { grups: [], classes };
  const llista = nivell === "comarca" ? index.geo.comarques : index.geo.vegueries;
  const membres = nivell === "comarca" ? index.perComarca : index.perVegueria;
  const grups = llista.map((g) => {
    const ines = membres.get(g.codi) ?? [];
    const dins = ines.filter((i) => model.clausVisibles.has(i));
    const r = agrega(
      capa,
      dins.map((i) => ({ fila: files.get(i)!, pob: index.municipi.get(i)?.pob ?? null })).filter((x) => x.fila),
      ctx
    );
    const classe = classificaAgregat(capa, r.valor);
    let fill = classe >= 0 ? fillDe(classes[classe], NEUTRE) : capa.id === "base" ? COLOR_BASE : NEUTRE;
    if (capa.id === "base" && vegueries) {
      const veg = nivell === "vegueria" ? g.codi : (g as { vegueries?: string[] }).vegueries?.[0];
      fill = veg ? fillDe(COLORS_VEGUERIA[veg], COLOR_BASE) : COLOR_BASE;
    }
    return { codi: g.codi, nom: g.nom, valor: r.valor, text: textAgregat(capa, r.valor), classe, fill, unitats: ines.length, visibles: dins.length };
  });
  return { grups, classes };
}
