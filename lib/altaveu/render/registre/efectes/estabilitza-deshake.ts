/**
 * B5 · «estabilitza-deshake»: estabilització ràpida d'una sola passada
 * (`deshake`, CPU) dins de la cadena del clip. Només render (la UI avisa).
 * L'estabilització bona (vidstab, dues passades) és «estabilitza»: vegeu
 * ../clips/estabilitza.ts.
 */

import { clamp, num } from "../../../color/comuns";
import type { ImplEfecteVideoRender } from "../tipus";

export const estabilitzaDeshake: ImplEfecteVideoRender = {
  id: "estabilitza-deshake",
  ffmpeg: (p, ctx) => {
    // rx/ry: múltiples de 16 (requisit de deshake), en px de la sortida reduïda
    const m16 = (v: number) => Math.max(16, Math.min(64, Math.round((v * Math.max(ctx.k, 0.25)) / 16) * 16));
    return `[${ctx.ent}]deshake=rx=${m16(clamp(num(p, "rx", 16), 0, 64))}:ry=${m16(clamp(num(p, "ry", 16), 0, 64))}:edge=mirror[${ctx.sort}]`;
  },
};
