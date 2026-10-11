/**
 * Capa «forma» (E6) al render: exemple del registre de clips en mode «font»
 * (capa generada amb filtres, sense entrada). Es genera UN fotograma amb geq
 * en RGBA (alfa amb vora suau d'1 px) i es converteix a yuva420p i es repeteix (loop), com el degradat de
 * ClipColor. La transformació, les animacions i l'overlay els fa el
 * planificador com per a qualsevol altra capa.
 * Definició: lib/altaveu/capes/forma.ts · previsualització: components/altaveu/motor/registre/capes/forma.tsx
 */

import { escalaFormat } from "../../../base";
import type { PropsForma } from "../../../capes/forma";
import type { ClipCapa } from "../../../edicio";
import { n, t3 } from "../../expressions";
import type { ImplClipRender } from "../tipus";

function rgb(hex: string | null): [number, number, number] {
  const v = parseInt(/^#?([0-9a-f]{6})$/i.exec(hex ?? "")?.[1] ?? "000000", 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export const clipForma: ImplClipRender = {
  id: "capa:forma",
  tipus: "capa",
  capa: "forma",
  mode: "font",
  font: (c, ctx) => {
    const p = (c as ClipCapa).props as PropsForma;
    const s = escalaFormat(ctx.format) * ctx.k;
    const w = Math.max(2, Math.round((p.w * s) / 2) * 2);
    const h = Math.max(2, Math.round((p.h * s) / 2) * 2);
    const g = Math.max(0, p.gruix * s);
    const radi = Math.min(w, h) / 2;
    // d = distància amb signe a la vora (px, positiva a dins)
    const d =
      p.forma === "el·lipse"
        ? `(1-hypot((X+0.5-${n(w / 2)})/${n(w / 2)},(Y+0.5-${n(h / 2)})/${n(h / 2)}))*${n(radi)}`
        : (() => {
            const r = Math.min(p.radi * s, radi);
            // SDF de rectangle arrodonit
            return `-(hypot(max(abs(X+0.5-${n(w / 2)})-${n(w / 2 - r)},0),max(abs(Y+0.5-${n(h / 2)})-${n(h / 2 - r)},0))+min(max(abs(X+0.5-${n(w / 2)})-${n(w / 2 - r)},abs(Y+0.5-${n(h / 2)})-${n(h / 2 - r)}),0)-${n(r)})`;
          })();
    const [rf, gf, bf] = rgb(p.farciment);
    const [rc, gc, bc] = rgb(p.contorn);
    const ambContorn = !!p.contorn && g > 0;
    const af = p.farciment ? n(255 * p.opacitatFarciment, 2) : "0";
    // st(0,d); a la zona de contorn (d < g) es pinta el color del contorn
    const sel = (a: string | number, b: string | number) => (ambContorn ? `if(lt(ld(0),${n(g)}),${a},${b})` : String(b));
    const alfa = `st(0,${d});clip(ld(0)+0.5,0,1)*${ambContorn ? `if(lt(ld(0),${n(g)}),255,${af})` : af}`;
    const F = ctx.fps;
    const filtre = [
      `color=c=black@0:s=${w}x${h}:r=${F}:d=${t3(1 / F)}`,
      "format=rgba",
      `geq=r='st(0,${d});${sel(rc, rf)}':g='st(0,${d});${sel(gc, gf)}':b='st(0,${d});${sel(bc, bf)}':a='${alfa}'`,
      "format=yuva420p",
      "loop=loop=-1:size=1:start=0",
      `setpts=N/${F}/TB`,
      `trim=duration=${t3(ctx.durada + 0.1)}`,
    ].join(",");
    return { filtre, w, h };
  },
  cost: () => 1,
};
