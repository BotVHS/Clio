/**
 * Expansor «rendiment» (F13, P6): amb el MODE RENDIMENT de l'editor actiu, la
 * PREVISUALITZACIÓ desactiva els efectes cars (cost ≥ 3: desenfocaments grans,
 * estilitzats GL de la biblioteca…). Mai no s'aplica al render.
 * L'interruptor és de mòdul perquè el posa la UI (preferència de l'usuari) i
 * l'expansor ha de ser una funció pura de l'edició: per defecte, desactivat.
 */

import { defEfecte } from "../cataleg";
import type { Clip, Edicio } from "../edicio";
import type { Expansor } from "./tipus";

let actiu = false;
let auto = false;

/** Activa o desactiva la simplificació (components/altaveu/editor/flux/preferencies.ts) */
export function configuraRendiment(v: boolean): void {
  actiu = v;
}

/**
 * Simplificació AUTOMÀTICA (escalat adaptatiu de la previsualització:
 * components/altaveu/motor/Qualitat.ts) quan es perden fotogrames. Independent
 * de la preferència de l'usuari.
 */
export function configuraRendimentAuto(v: boolean): void {
  auto = v;
}

export function rendimentActiu(): boolean {
  return actiu;
}

export const COST_SIMPLIFICAT = 3;

export function simplificaEfectes(e: Edicio): Edicio {
  let canvi = false;
  const clip = (c: Clip): Clip => {
    if (!("efectes" in c) || !Array.isArray(c.efectes) || !c.efectes.some((x) => x.actiu && (defEfecte(x.efecte)?.cost ?? 1) >= COST_SIMPLIFICAT)) return c;
    canvi = true;
    return { ...c, efectes: c.efectes.map((x) => (x.actiu && (defEfecte(x.efecte)?.cost ?? 1) >= COST_SIMPLIFICAT ? { ...x, actiu: false } : x)) } as Clip;
  };
  const pistes = e.pistes.map((p) => ({ ...p, clips: (p.clips as Clip[]).map(clip) })) as Edicio["pistes"];
  return canvi ? { ...e, pistes } : e;
}

export const expansorRendiment: Expansor = {
  id: "rendiment",
  ambits: ["previsualitzacio"],
  ordre: 90,
  aplica: (e) => (actiu || auto ? simplificaEfectes(e) : e),
};
