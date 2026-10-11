/**
 * Efecte «vinyeta» (exemple migrat al registre del render, contracte v3).
 * vignette=angle=A:x0=w*X:y0=h*Y (eval=frame si l'angle és animat).
 * Previsualització: components/altaveu/motor/registre/efectes/vinyeta.ts.
 */

import { n, q } from "../../expressions";
import type { ImplEfecteVideoRender } from "../tipus";

const num = (p: Record<string, unknown>, k: string, d: number): number => (typeof p[k] === "number" && Number.isFinite(p[k] as number) ? (p[k] as number) : d);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const vinyeta: ImplEfecteVideoRender = {
  id: "vinyeta",
  ffmpeg: (p, ctx) => {
    const animat = !!ctx.anim.angle;
    const a = animat ? q(`clip(${ctx.anim.angle},0,${n(Math.PI / 2)})`) : n(clamp(num(p, "angle", Math.PI / 5), 0, Math.PI / 2));
    return `[${ctx.ent}]vignette=angle=${a}:x0=${q(`w*${n(num(p, "x0", 0.5))}`)}:y0=${q(`h*${n(num(p, "y0", 0.5))}`)}${animat ? ":eval=frame" : ""}[${ctx.sort}]`;
  },
};
