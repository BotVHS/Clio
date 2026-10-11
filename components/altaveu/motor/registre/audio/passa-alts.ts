/**
 * Efecte d'àudio «passa-alts» a la previsualització (exemple migrat al
 * registre del motor, v3): BiquadFilterNode highpass. Render:
 * lib/altaveu/render/registre/audio/passa-alts.ts (highpass=f=F).
 */

import type { ValorParam } from "@/lib/altaveu/edicio";
import type { NodeAudioReg } from "../tipus";

const num = (p: Record<string, ValorParam>, k: string, d: number) => (typeof p[k] === "number" ? (p[k] as number) : d);

export const passaAlts: NodeAudioReg = {
  id: "passa-alts",
  crea: (ctx, p) => {
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = num(p, "f", 80);
    f.Q.value = Math.SQRT1_2;
    return {
      entrada: f,
      sortida: f,
      actualitza: (q) => f.frequency.setTargetAtTime(num(q, "f", 80), ctx.currentTime, 0.02),
      desconnecta: () => f.disconnect(),
    };
  },
};
