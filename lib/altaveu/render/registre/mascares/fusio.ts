/**
 * B6 · Modes de fusió de capes al render (secció «fusió» de filtres.ts,
 * coordinada amb P3). La capa (ja posada a la seva posició en un llenç
 * transparent de tot el quadre) es fusiona amb la base en RGB pla amb `blend`
 * i el resultat es compon amb l'alfa de la capa:
 *   sortida = base·(1 − α) + fusió(capa, base)·α   (= composaFusio, lib/altaveu/color/fusio.ts)
 */

import type { ModeFusio } from "../../../edicio";
import { FUSIO_FFMPEG } from "../../../color/fusio";
import { q, t3 } from "../../expressions";
import type { GrafApi } from "../tipus";

export interface PosCapa {
  x: string;
  y: string;
  estatica: boolean;
}

/** Fusiona `capa` (etiqueta amb alfa i temps de sortida) sobre `base`; retorna l'etiqueta nova. */
export function fusioCapa(g: GrafApi, base: string, capa: string, pos: PosCapa, mode: ModeFusio, o: { W: number; H: number; fps: number; durada: number }): string | null {
  if (mode === "normal") return null;
  const f = FUSIO_FFMPEG[mode];
  if (!f) return null;
  const [llenc, t1, t2, b1, b2, tg, bg, bl, al, bla, sort] = ["fl", "ft", "fa", "fb", "fc", "fg", "fh", "fx", "fy", "fz", "fv"].map((p) => g.etiqueta(p));
  g.afegeix(`color=c=black@0:s=${o.W}x${o.H}:r=${o.fps}:d=${t3(o.durada + 0.1)},format=yuva420p[${llenc}]`);
  g.afegeix(`[${llenc}][${capa}]overlay=x=${q(pos.x)}:y=${q(pos.y)}:eval=${pos.estatica ? "init" : "frame"}:eof_action=pass:format=auto,format=gbrap,split=2[${t1}][${t2}]`);
  g.afegeix(`[${base}]split=2[${b1}][${b2}]`);
  g.afegeix(`[${t1}]format=gbrp[${tg}]`);
  g.afegeix(`[${b1}]format=gbrp[${bg}]`);
  g.afegeix(`${f.inverteix ? `[${bg}][${tg}]` : `[${tg}][${bg}]`}blend=all_mode=${f.mode}:shortest=1[${bl}]`);
  g.afegeix(`[${t2}]alphaextract[${al}]`);
  g.afegeix(`[${bl}][${al}]alphamerge[${bla}]`);
  g.afegeix(`[${b2}][${bla}]overlay=x=0:y=0:eof_action=pass:format=auto,format=yuv420p[${sort}]`);
  return sort;
}
