/** D2 · «guany»: volume en dB. */

import type { ImplEfecteAudioRender } from "../tipus";

export const guany: ImplEfecteAudioRender = {
  id: "guany",
  ffmpeg: (p, ctx) => {
    const db = typeof p.db === "number" && Number.isFinite(p.db) ? Math.min(24, Math.max(-24, p.db)) : 0;
    return `[${ctx.ent}]volume=${Math.round(db * 100) / 100}dB[${ctx.sort}]`;
  },
};
