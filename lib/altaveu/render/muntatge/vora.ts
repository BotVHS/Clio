/**
 * Altaveu v3 (C14) — VORA d'una capa al render (pantalla dividida): cantonades
 * arrodonides del contingut (`radi`) i un marc de color (`gruix`) al voltant,
 * tots dos animables ("vora:gruix", "vora:radi"). Equival al shader de la
 * previsualització (components/altaveu/motor/muntatge/vora.ts).
 *
 * Cost: les dues màscares (contingut i marc) es calculen amb `geq` UN cop si
 * la vora és estàtica (i es repeteixen amb `loop`), o per fotograma a ¼ de
 * resolució si és animada. Secció «vora» de filtres.ts (P3): només s'hi crida
 * `fragVora`.
 */

import { escalaFormat } from "../../base";
import type { Keyframes, Vora } from "../../edicio";
import { colorFfmpeg } from "../efectes-ffmpeg";
import { esAnimat, exprKeyframes, n, t3, varTemps } from "../expressions";
import type { CapaPla, GrafRender } from "../planificador";

const parellAmunt = (x: number) => Math.max(2, Math.ceil(x / 2 - 1e-9) * 2);

export interface VoraPla {
  /** marge afegit a cada costat (px de sortida, parell) */
  G: number;
  /** mida de la capa amb la vora */
  w: number;
  h: number;
  /** fragment `[ent]…[sort]` (diverses sentències) */
  frag: (ent: string, sort: string, etiqueta: (prefix: string) => string) => string;
}

function voraDe(capa: CapaPla): { vora: Vora; kfs: Keyframes | undefined } | null {
  const c = capa.clip;
  if (!c || !("vora" in c) || !c.vora) return null;
  return { vora: c.vora, kfs: c.keyframes };
}

/** SDF d'un rectangle arrodonit centrat (semieixos hx, hy, radi r) com a expressió de geq */
function sdf(xExpr: string, yExpr: string, hx: string, hy: string, r: string): string {
  const px = `abs(${xExpr})-(${hx}-${r})`;
  const py = `abs(${yExpr})-(${hy}-${r})`;
  return `hypot(max(${px},0),max(${py},0))+min(max(${px},${py}),0)-${r}`;
}

/**
 * Vora de la capa (o null si no en té, o si l'escala és animada: en aquest cas
 * es dibuixa sense vora al render).
 */
export function fragVora(capa: CapaPla, gr: GrafRender, w0: number, h0: number, escalaAnimada: boolean): VoraPla | null {
  const v = voraDe(capa);
  if (!v || escalaAnimada) return null;
  const k = escalaFormat(gr.format) * gr.k;
  const kg = v.kfs?.["vora:gruix"];
  const kr = v.kfs?.["vora:radi"];
  const anim = esAnimat(kg) || esAnimat(kr);
  const maxG = Math.max(v.vora.gruix, ...(kg ?? []).map((x) => x.v)) * k;
  const maxR = Math.max(v.vora.radi, ...(kr ?? []).map((x) => x.v)) * k;
  if (maxG < 0.5 && maxR < 0.5) return null;
  const G = maxG >= 0.5 ? parellAmunt(maxG) : 0;
  const W = w0 + 2 * G;
  const H = h0 + 2 * G;
  const tVar = varTemps("T", capa.skip);
  const g = anim ? `(${exprKeyframes(kg, v.vora.gruix, tVar)})*${n(k)}` : n(v.vora.gruix * k);
  const rMax = Math.min(w0, h0) / 2;
  const r = anim ? `min(${rMax},(${exprKeyframes(kr, v.vora.radi, tVar)})*${n(k)})` : n(Math.min(rMax, v.vora.radi * k));
  const R = anim ? 4 : 1;
  const mw = parellAmunt(W / R);
  const mh = parellAmunt(H / R);
  // Coordenades del píxel de la màscara respecte del centre, en px de la capa
  const x = `(X+0.5)*${n(W / mw)}-${n(W / 2)}`;
  const y = `(Y+0.5)*${n(H / mh)}-${n(H / 2)}`;
  const alfaInt = `255*clip(0.5-(${sdf(x, y, n(w0 / 2), n(h0 / 2), r)}),0,1)`;
  const rOut = anim ? `if(gt(${r},0),${r}+${g},0)` : n(v.vora.radi * k > 0 ? Math.min(rMax, v.vora.radi * k) + v.vora.gruix * k : 0);
  const alfaExt = `255*clip(0.5-(${sdf(x, y, `(${n(w0 / 2)}+${g})`, `(${n(h0 / 2)}+${g})`, rOut)}),0,1)`;
  const fps = gr.fps;
  const d = t3(capa.sortidaDurada + 0.2);
  const mascara = (expr: string) =>
    anim
      ? `color=c=black:s=${mw}x${mh}:r=${fps}:d=${d},format=gray,geq=lum='${expr}',scale=${W}:${H}:flags=bilinear`
      : `color=c=black:s=${mw}x${mh}:r=${fps}:d=${t3(1 / fps)},format=gray,geq=lum='${expr}',loop=loop=-1:size=1:start=0,setpts=N/${fps}/TB,trim=duration=${d}`;
  return {
    G,
    w: W,
    h: H,
    frag: (ent, sort, et) => {
      const mi = et("vmi");
      const me = et("vme");
      const cont = et("vc");
      const marc = et("vm");
      const marcA = et("vma");
      return [
        `${mascara(alfaInt)}[${mi}]`,
        `${mascara(alfaExt)}[${me}]`,
        `[${ent}]format=yuva420p,pad=${W}:${H}:${G}:${G}:color=black@0,setsar=1[${cont}]`,
        `color=c=${colorFfmpeg(v.vora.color)}:s=${W}x${H}:r=${fps}:d=${d},format=yuva420p[${marc}]`,
        `[${marc}][${me}]alphamerge[${marcA}]`,
        `[${cont}][${mi}]alphamerge[${cont}m]`,
        `[${marcA}][${cont}m]overlay=x=0:y=0:shortest=1:format=auto,format=yuva420p[${sort}]`,
      ].join(";");
    },
  };
}
