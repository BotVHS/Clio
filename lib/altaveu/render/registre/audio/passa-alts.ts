/**
 * Efecte d'àudio «passa-alts» (exemple migrat al registre del render, v3).
 * highpass=f=F. Previsualització: components/altaveu/motor/registre/audio/passa-alts.ts.
 */

import { n } from "../../expressions";
import type { ImplEfecteAudioRender } from "../tipus";

export const passaAlts: ImplEfecteAudioRender = {
  id: "passa-alts",
  ffmpeg: (p, ctx) => {
    const f = typeof p.f === "number" && Number.isFinite(p.f) ? Math.min(1000, Math.max(20, p.f)) : 80;
    return `[${ctx.ent}]highpass=f=${n(f, 0)}[${ctx.sort}]`;
  },
};
