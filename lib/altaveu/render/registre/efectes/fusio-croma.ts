/**
 * B6 · «fusio-croma» (croma avançat) al render: `chromakey` (similitud,
 * suavitat) + `despill` (treu el reflex verd o blau) — fórmules a
 * lib/altaveu/color/croma.ts, que la previsualització porta al GLSL.
 */

import { paramsCroma } from "../../../color/croma";
import { rgbAHex } from "../../../color/comuns";
import { n } from "../../expressions";
import type { ImplEfecteVideoRender } from "../tipus";

export const fusioCroma: ImplEfecteVideoRender = {
  id: "fusio-croma",
  alfa: true,
  ffmpeg: (p, ctx) => {
    const c = paramsCroma(p);
    const clau = `0x${rgbAHex(c.clau).slice(1)}`;
    const parts = [`format=yuva420p`, `chromakey=color=${clau}:similarity=${n(c.similitud, 4)}:blend=${n(c.suavitat, 4)}`];
    if (c.tipusDespill && c.despill > 0.001) {
      const esc = c.tipusDespill === "verd" ? `red=0:green=${n(-c.despill, 4)}:blue=0` : `red=0:green=0:blue=${n(-c.despill, 4)}`;
      parts.push("format=rgba", `despill=type=${c.tipusDespill === "verd" ? "green" : "blue"}:mix=0.5:expand=0:${esc}:brightness=0:alpha=0`, "format=yuva420p");
    }
    return `[${ctx.ent}]${parts.join(",")}[${ctx.sort}]`;
  },
};
