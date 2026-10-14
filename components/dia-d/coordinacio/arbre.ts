/**
 * Dia D — construcció PURA de l'arbre de coordinació (Nacional › Vegueria › Comarca ›
 * Municipi › Col·legi) a partir de les coordinacions. Insereix els nivells intermedis sense
 * coordinador perquè els forats es vegin. Testejat a __tests__/diad-ui-arbre.test.ts.
 */

import type { Coordinacio, NivellAmbit } from "@/lib/diad-contracte";

export interface NodeArbre {
  clau: string;
  nivell: NivellAmbit;
  ref: string | null;
  etiqueta: string;
  coordinadors: Coordinacio[];
  fills: NodeArbre[];
}

export interface ContextArbre {
  /** municipiIne → [comarcaCodi, vegueriaCodi] */
  municipi: (ine: string) => { comarcaCodi: string; vegueriaCodi: string } | null;
  /** comarcaCodi → vegueria principal */
  vegueriaDeComarca: (codi: string) => string | null;
  /** colegiId → municipiIne */
  municipiDeColegi: (id: string) => string | null;
  nomVegueria: (c: string) => string;
  nomComarca: (c: string) => string;
  nomMunicipi: (ine: string) => string;
  nomColegi: (id: string) => string;
}

const ORDRE: NivellAmbit[] = ["NACIONAL", "VEGUERIA", "COMARCA", "MUNICIPI", "COLEGI"];

export function refDe(c: { nivell: NivellAmbit; vegueriaCodi?: string | null; comarcaCodi?: string | null; municipiIne?: string | null; colegiId?: string | null }): string | null {
  switch (c.nivell) {
    case "NACIONAL":
      return null;
    case "VEGUERIA":
      return c.vegueriaCodi ?? null;
    case "COMARCA":
      return c.comarcaCodi ?? null;
    case "MUNICIPI":
      return c.municipiIne ?? null;
    default:
      return c.colegiId ?? null;
  }
}

export function clauAmbit(nivell: NivellAmbit, ref: string | null): string {
  return `${nivell}:${ref ?? "-"}`;
}

/** Cadena d'àmbits (de l'arrel fins a l'àmbit) com a parelles [nivell, ref]. */
function cadena(nivell: NivellAmbit, ref: string | null, ctx: ContextArbre): [NivellAmbit, string | null][] {
  const out: [NivellAmbit, string | null][] = [["NACIONAL", null]];
  if (nivell === "NACIONAL") return out;
  let ine: string | null = null;
  let comarca: string | null = null;
  let vegueria: string | null = null;
  if (nivell === "COLEGI") ine = ref ? ctx.municipiDeColegi(ref) : null;
  if (nivell === "MUNICIPI") ine = ref;
  if (ine) {
    const m = ctx.municipi(ine);
    comarca = m?.comarcaCodi ?? null;
    vegueria = m?.vegueriaCodi ?? null;
  }
  if (nivell === "COMARCA") {
    comarca = ref;
    vegueria = ref ? ctx.vegueriaDeComarca(ref) : null;
  }
  if (nivell === "VEGUERIA") vegueria = ref;
  if (vegueria) out.push(["VEGUERIA", vegueria]);
  if (nivell === "VEGUERIA") return out;
  if (comarca) out.push(["COMARCA", comarca]);
  if (nivell === "COMARCA") return out;
  if (ine) out.push(["MUNICIPI", ine]);
  if (nivell === "MUNICIPI") return out;
  out.push(["COLEGI", ref]);
  return out;
}

function etiquetaDe(nivell: NivellAmbit, ref: string | null, ctx: ContextArbre): string {
  if (!ref) return nivell === "NACIONAL" ? "Catalunya" : "—";
  switch (nivell) {
    case "VEGUERIA":
      return ctx.nomVegueria(ref);
    case "COMARCA":
      return ctx.nomComarca(ref);
    case "MUNICIPI":
      return ctx.nomMunicipi(ref);
    case "COLEGI":
      return ctx.nomColegi(ref);
    default:
      return "Catalunya";
  }
}

export function construeixArbre(coordinacions: readonly Coordinacio[], ctx: ContextArbre): NodeArbre {
  const arrel: NodeArbre = { clau: clauAmbit("NACIONAL", null), nivell: "NACIONAL", ref: null, etiqueta: "Catalunya", coordinadors: [], fills: [] };
  const nodes = new Map<string, NodeArbre>([[arrel.clau, arrel]]);
  const assegura = (nivell: NivellAmbit, ref: string | null, pare: NodeArbre): NodeArbre => {
    const k = clauAmbit(nivell, ref);
    let n = nodes.get(k);
    if (!n) {
      n = { clau: k, nivell, ref, etiqueta: etiquetaDe(nivell, ref, ctx), coordinadors: [], fills: [] };
      nodes.set(k, n);
      pare.fills.push(n);
    }
    return n;
  };
  for (const c of coordinacions) {
    const ref = refDe(c);
    let pare = arrel;
    let node = arrel;
    for (const [niv, r] of cadena(c.nivell, ref, ctx)) {
      if (niv === "NACIONAL") continue;
      node = assegura(niv, r, pare);
      pare = node;
    }
    node.coordinadors.push(c);
  }
  const ordena = (n: NodeArbre) => {
    n.coordinadors.sort((a, b) => Number(b.principal) - Number(a.principal) || Number(b.actiu) - Number(a.actiu) || a.personaNom.localeCompare(b.personaNom, "ca"));
    n.fills.sort((a, b) => ORDRE.indexOf(a.nivell) - ORDRE.indexOf(b.nivell) || a.etiqueta.localeCompare(b.etiqueta, "ca"));
    n.fills.forEach(ordena);
  };
  ordena(arrel);
  return arrel;
}

/** Nombre de nodes (àmbits) sense cap coordinador actiu, i sense titular. */
export function forats(n: NodeArbre): { senseCoordinador: number; senseTitular: number } {
  let senseCoordinador = 0;
  let senseTitular = 0;
  const visita = (x: NodeArbre) => {
    const actius = x.coordinadors.filter((c) => c.actiu);
    if (!actius.length) senseCoordinador++;
    else if (!actius.some((c) => c.principal)) senseTitular++;
    x.fills.forEach(visita);
  };
  visita(n);
  return { senseCoordinador, senseTitular };
}
