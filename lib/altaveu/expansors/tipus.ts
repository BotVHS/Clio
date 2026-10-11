/**
 * Altaveu v3 — EXPANSORS de l'edició (contracte v3 §3.2).
 *
 * Un expansor és una funció PURA `Edicio → Edicio` que s'executa ABANS
 * d'avaluar l'escena (previsualització) o de planificar el render. Serveix
 * perquè una funció nova es tradueixi a conceptes que l'escena i el
 * planificador ja saben fer, sense tocar-los:
 *   - marca (intro/outro) → clips de vídeo a la principal (exemple migrat);
 *   - multicam (C11) → ClipVideo de l'angle actiu;
 *   - seguiment (C5) → fotogrames clau x/y;
 *   - fosos creuats automàtics (D7) → foses d'àudio; camps de plantilla (E4)…
 *
 * Regles: no canviïs els `id` dels clips existents (la selecció i les nanses
 * del visor hi depenen); retorna la MATEIXA referència si no hi ha res a fer;
 * no muteu l'entrada. Afegir-ne un = fitxer a lib/altaveu/expansors/<id>.ts i
 * llistar-lo a ./paquets/p<N>.ts.
 */

import type { Edicio, MarcaV2 } from "../edicio";
import type { RecursMeta } from "../escena";

export interface CtxExpansor {
  ambit: "render" | "previsualitzacio";
  recursos: Map<string, RecursMeta>;
  marca?: MarcaV2 | null;
}

export interface Expansor {
  id: string;
  /** On s'aplica */
  ambits: Array<CtxExpansor["ambit"]>;
  /** Ordre d'execució (menor primer). marca = 100 (l'últim: desplaça tota la resta). */
  ordre: number;
  aplica: (e: Edicio, ctx: CtxExpansor) => Edicio;
}
