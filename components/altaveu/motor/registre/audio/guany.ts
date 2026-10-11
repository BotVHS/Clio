/** D2 · «guany» a la previsualització: GainNode. */

import { dbALin } from "@/lib/altaveu/audio/dinamica";
import type { ValorParam } from "@/lib/altaveu/edicio";
import type { NodeAudioReg } from "../tipus";

const db = (p: Record<string, ValorParam>) => (typeof p.db === "number" && Number.isFinite(p.db) ? Math.min(24, Math.max(-24, p.db)) : 0);

export const guany: NodeAudioReg = {
  id: "guany",
  crea: (ctx, p) => {
    const g = ctx.createGain();
    g.gain.value = dbALin(db(p));
    return { entrada: g, sortida: g, actualitza: (q) => g.gain.setTargetAtTime(dbALin(db(q)), ctx.currentTime, 0.015), desconnecta: () => g.disconnect() };
  },
};
