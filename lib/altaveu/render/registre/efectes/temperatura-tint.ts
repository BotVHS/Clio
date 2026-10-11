/**
 * B1 · «temperatura-tint» al render: dues etapes de `colorchannelmixer`
 * (guanys de temperatura i de tint, cadascuna retallada: = aplicaTemperaturaTint).
 * Els dos paràmetres són animables amb `sendcmd` (una ordre per etapa).
 */

import { guanysTemperatura } from "../../../color/canals";
import { clamp, num } from "../../../color/comuns";
import { n } from "../../expressions";
import type { ImplEfecteVideoRender } from "../tipus";

export const temperaturaTint: ImplEfecteVideoRender = {
  id: "temperatura-tint",
  ffmpeg: (p, ctx) => {
    const T = clamp(num(p, "temperatura", 0), -100, 100);
    const I = clamp(num(p, "tint", 0), -100, 100);
    const g = guanysTemperatura(T, I);
    const etapes: string[] = [];
    if (ctx.anim.temperatura || Math.abs(T) > 1e-6) {
      let nom = "colorchannelmixer";
      if (ctx.anim.temperatura) {
        ctx.ordre("colorchannelmixer", "rr", "temperatura", (x) => n(guanysTemperatura(x, 0).t[0], 5));
        nom = ctx.ordre("colorchannelmixer", "bb", "temperatura", (x) => n(guanysTemperatura(x, 0).t[2], 5));
      }
      etapes.push(`${nom}=rr=${n(g.t[0], 5)}:bb=${n(g.t[2], 5)}`);
    }
    if (ctx.anim.tint || Math.abs(I) > 1e-6) {
      // Segona instància amb un nom diferent per al sendcmd: «colorchannelmixer@t@<id>»
      let nom = "colorchannelmixer";
      if (ctx.anim.tint) {
        const ordreTint = (opcio: string, k: 0 | 1 | 2) => ctx.ordre("colorchannelmixer@t", opcio, "tint", (x) => n(guanysTemperatura(0, x).i[k], 5));
        ordreTint("rr", 0);
        ordreTint("gg", 1);
        nom = ordreTint("bb", 2);
      }
      etapes.push(`${nom}=rr=${n(g.i[0], 5)}:gg=${n(g.i[1], 5)}:bb=${n(g.i[2], 5)}`);
    }
    return `[${ctx.ent}]${etapes.length ? etapes.join(",") : "null"}[${ctx.sort}]`;
  },
};
