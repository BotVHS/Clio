/**
 * Cercador semàntic dels decrets (barra superior de la pestanya) — part pura.
 * Combina la similitud dels embeddings amb les coincidències literals (títol,
 * número, resum, etiquetes o text), perquè una cerca per número o per un nom
 * propi també surti encara que el vector no l'acosti.
 */

import type { MunicipiDecretListItem } from "./types";

/** Similitud mínima perquè un decret només semàntic es mostri. */
export const SIM_MINIMA = 0.25;
/** Bonificació per coincidència literal. */
export const BONUS_LITERAL = 0.15;

export interface PuntuacioDecret {
  id: string;
  score: number;
  /** Similitud del cosinus (null si el decret no té embedding comparable) */
  sim: number | null;
  literal: boolean;
}

/** Ordena i talla els resultats: semàntics per sobre del llindar i literals (amb bonificació). */
export function combinaResultats(
  semantics: { id: string; sim: number }[],
  literals: readonly string[],
  limit: number,
  simMinima = SIM_MINIMA
): PuntuacioDecret[] {
  const lit = new Set(literals);
  const out = new Map<string, PuntuacioDecret>();
  for (const { id, sim } of semantics) {
    const esLit = lit.has(id);
    if (sim < simMinima && !esLit) continue;
    out.set(id, { id, sim, literal: esLit, score: Math.max(0, sim) + (esLit ? BONUS_LITERAL : 0) });
  }
  // Literals sense similitud (sense embedding o fora del top semàntic): darrere dels semàntics forts
  literals.forEach((id, i) => {
    if (!out.has(id)) out.set(id, { id, sim: null, literal: true, score: BONUS_LITERAL + simMinima - i * 1e-6 });
  });
  return Array.from(out.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export type ResultatSemantic = MunicipiDecretListItem & { score: number; sim: number | null; literal: boolean };

export interface RespostaCercaSemantica {
  items: ResultatSemantic[];
  /** "semantica" si s'ha pogut generar l'embedding de la consulta; si no, només text */
  mode: "semantica" | "text";
  /** Decrets de l'espai sense embedding comparable (no surten per significat) */
  senseEmbedding: number;
  total: number;
}
