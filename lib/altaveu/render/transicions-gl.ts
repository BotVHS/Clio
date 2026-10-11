/**
 * Altaveu v3 (P6) — transicions que NO són `xfade` dins del filtergraph. PUR.
 *
 * Les transicions de la biblioteca amb `render: ["gl"]` (i `glitch`) tenen
 * `cami: "prerender"` al registre: la FINESTRA de la transició (D segons) es
 * renderitza abans amb altaveu-gl (./finestres-gl.ts) i aquí s'enganxa:
 *
 *   [A]trim=end=O ─┐
 *   movie=finestra ├─ concat  (mateixa durada total que xfade: O + D + (B − D))
 *   [B]trim=start=D┘
 *
 * Sense finestra (altaveu-gl no hi és o ha fallat) es fa la RESERVA dins del
 * graf: l'xfade base si n'hi ha (glitch: l'expressió custom) o un fos.
 * En mode CAPTURA (./finestres-gl.ts) es fa la reserva i, a més, es treuen
 * les etiquetes `trA_<clip>` i `trB_<clip>` (cua d'A i cap de B) perquè ffmpeg
 * les escrigui en fitxers.
 * filtres.ts només hi delega (una línia a la secció de transicions).
 */

import { esTransicioId } from "../cataleg";
import { escapaCamiFiltre } from "./efectes-ffmpeg";
import { n, t3 } from "./expressions";
import type { EntornRender, GrafRender, SegmentPrincipal } from "./planificador";
import type { GrafApi, ImplTransicioRender } from "./registre/tipus";
import { TRANSICIONS_FFMPEG } from "./transicions-ffmpeg";

const CAPTURA = new WeakSet<EntornRender>();

/** Marca un entorn com a «captura» (només ./finestres-gl.ts) */
export function marcaCaptura(e: EntornRender): EntornRender {
  CAPTURA.add(e);
  return e;
}

/** Clau d'EntornRender.prerender per a la finestra de la transició cap al clip B */
export function clauFinestra(clipB: string): string {
  return `tr:${clipB}`;
}

export function etiquetesCaptura(clipB: string): { a: string; b: string } {
  const s = clipB.replace(/[^A-Za-z0-9_]/g, "_");
  return { a: `trA_${s}`, b: `trB_${s}` };
}

/** Filtre xfade de reserva d'una transició sense camí xfade */
export function filtreReserva(tipus: string, durada: number, offset: number): string {
  if (esTransicioId(tipus)) return TRANSICIONS_FFMPEG[tipus].filtre(durada, offset);
  return `xfade=transition=fade:duration=${n(durada, 3)}:offset=${n(offset, 3)}`;
}

/**
 * Fragment del graf d'una transició amb `cami` ≠ "xfade" entre `cur` (A) i
 * `etiqueta` (B, segment `s`). Retorna l'etiqueta de sortida.
 */
export function fragmentTransicio(g: GrafApi, entorn: EntornRender, gr: GrafRender, _impl: ImplTransicioRender, s: SegmentPrincipal, cur: string, etiqueta: string): string {
  const tr = s.transicio!;
  const D = tr.durada;
  const O = tr.offset;
  const sort = g.etiqueta("xg");
  const clipB = s.capa?.id ?? null;
  const captura = CAPTURA.has(entorn);
  const pre = clipB && !captura ? entorn.prerender?.(clauFinestra(clipB)) : null;
  if (pre) {
    const a0 = g.etiqueta("ga");
    const w = g.etiqueta("gw");
    const b1 = g.etiqueta("gb");
    g.afegeix(`[${cur}]trim=end=${t3(O)},setpts=PTS-STARTPTS[${a0}]`);
    g.afegeix(`movie=filename=${escapaCamiFiltre(pre.cami)},fps=${gr.fps},scale=${gr.W}:${gr.H},format=yuv420p,setsar=1,tpad=stop_mode=clone:stop_duration=1,trim=duration=${t3(D)},setpts=PTS-STARTPTS,settb=AVTB[${w}]`);
    g.afegeix(`[${etiqueta}]trim=start=${t3(D)},setpts=PTS-STARTPTS[${b1}]`);
    g.afegeix(`[${a0}][${w}][${b1}]concat=n=3:v=1:a=0[${sort}]`);
    return sort;
  }
  // En captura la sortida del graf no es fa servir: un fos barat (glitch amb xfade=custom costaria ~1,75 s/fotograma)
  const reserva = captura ? filtreReserva("fos", D, O) : filtreReserva(tr.tipus, D, O);
  if (captura && clipB) {
    const { a, b } = etiquetesCaptura(clipB);
    const c1 = g.etiqueta("gc");
    const c2 = g.etiqueta("gc");
    const e1 = g.etiqueta("ge");
    const e2 = g.etiqueta("ge");
    g.afegeix(`[${cur}]split=2[${c1}][${c2}]`);
    g.afegeix(`[${c2}]trim=start=${t3(O)}:duration=${t3(D)},setpts=PTS-STARTPTS[${a}]`);
    g.afegeix(`[${etiqueta}]split=2[${e1}][${e2}]`);
    g.afegeix(`[${e2}]trim=duration=${t3(D)},setpts=PTS-STARTPTS[${b}]`);
    g.afegeix(`[${c1}][${e1}]${reserva}[${sort}]`);
    return sort;
  }
  g.afegeix(`[${cur}][${etiqueta}]${reserva}[${sort}]`);
  return sort;
}
