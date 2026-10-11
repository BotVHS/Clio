/**
 * Efectes de la BIBLIOTECA (`bib:*`, P6) al render:
 *   - `render[0] === "ffmpeg"`: filtre d'ffmpeg equivalent (mateixos coeficients que el GLSL);
 *   - «gl»: el clip ja arriba amb l'efecte aplicat (../efectes-gl.ts, abans de
 *     planificar) i aquí passa sense canvis (`null`). Sense altaveu-gl l'efecte
 *     s'omet i feina.ts ho registra.
 */

import { entradaBiblioteca } from "../../cataleg/biblioteca";
import type { ValorParam } from "../../edicio";
import { n } from "../expressions";
import type { ImplEfecteVideoRender } from "./tipus";

const num = (p: Record<string, ValorParam>, k: string, d: number, a = -Infinity, b = Infinity): number => Math.min(b, Math.max(a, typeof p[k] === "number" && Number.isFinite(p[k]) ? (p[k] as number) : d));

/** Cadenes d'ffmpeg per id d'entrada (sense etiquetes) */
export const FFMPEG_BIBLIOTECA: Record<string, (p: Record<string, ValorParam>) => string> = {
  // glfx.js sepia: la mateixa matriu (colorchannelmixer ja retalla a [0,1])
  sepia: (p) => {
    const a = num(p, "quantitat", 1, 0, 1);
    return `colorchannelmixer=rr=${n(1 - 0.607 * a)}:rg=${n(0.769 * a)}:rb=${n(0.189 * a)}:gr=${n(0.349 * a)}:gg=${n(1 - 0.314 * a)}:gb=${n(0.168 * a)}:br=${n(0.272 * a)}:bg=${n(0.534 * a)}:bb=${n(1 - 0.869 * a)}`;
  },
};

export function resolEfecteBiblioteca(ref: string): ImplEfecteVideoRender | null {
  const e = entradaBiblioteca(ref);
  if (!e || e.tipus !== "efecte") return null;
  const f = e.render[0] === "ffmpeg" ? FFMPEG_BIBLIOTECA[e.id] : undefined;
  if (f) return { id: ref, ffmpeg: (p, ctx) => `[${ctx.ent}]${f(p)}[${ctx.sort}]` };
  return { id: ref, ffmpeg: (_p, ctx) => `[${ctx.ent}]null[${ctx.sort}]` };
}
