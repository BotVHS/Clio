/**
 * Altaveu v2 — implementació ffmpeg de les transicions de la pista principal
 * (lib/altaveu/cataleg.ts: TRANSICIONS; docs/altaveu/v2-pla.md §6.2). Pur.
 *
 * Vídeo: `xfade` (ffmpeg ≥ 6.1). Àudio: el planificador ho resol amb la corba
 * de guany de cada clip (encadenat lineal = acrossfade c1=tri:c2=tri, o «tall» a
 * la meitat), igual que `avaluaAudio` a lib/altaveu/escena.ts.
 *
 * PROGRÉS: a xfade la variable P va de 1 (inici, es veu A) a 0 (final, es veu
 * B). A l'escena (i als shaders) el progrés va de 0 a 1. Les expressions
 * «custom» del catàleg estan escrites amb el progrés de l'escena, així que aquí
 * s'hi substitueix P per (1-P).
 */

import { TRANSICIONS, type TransicioId } from "../cataleg";
import type { ValorParam } from "../edicio";
import { n } from "./expressions";

export interface ImplTransicio {
  /** Nom de la transició d'xfade (o "custom") */
  xfade: string;
  /** Expressió custom d'xfade ja adaptada al progrés d'xfade */
  expr?: string;
  /** Filtre xfade complet per a una durada i un desplaçament (s) */
  filtre: (durada: number, offset: number, params?: Record<string, ValorParam>) => string;
}

/** Substitueix el progrés P (0→1) de l'escena pel d'xfade (1→0). */
export function exprXfade(exprEscena: string): string {
  return exprEscena.replace(/(?<![A-Za-z0-9_])P(?![A-Za-z0-9_(])/g, "(1-P)");
}

function impl(id: TransicioId): ImplTransicio {
  const def = TRANSICIONS[id];
  const expr = def.expr ? exprXfade(def.expr) : undefined;
  return {
    xfade: def.xfade,
    expr,
    filtre: (durada, offset) =>
      def.xfade === "custom"
        ? `xfade=transition=custom:expr='${expr}':duration=${n(durada, 3)}:offset=${n(offset, 3)}`
        : `xfade=transition=${def.xfade}:duration=${n(durada, 3)}:offset=${n(offset, 3)}`,
  };
}

export const TRANSICIONS_FFMPEG: Record<TransicioId, ImplTransicio> = Object.fromEntries(
  (Object.keys(TRANSICIONS) as TransicioId[]).map((id) => [id, impl(id)]),
) as Record<TransicioId, ImplTransicio>;
