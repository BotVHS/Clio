/**
 * Expansor «cami» (C7, P3): els clips amb `cami: "corba"` reben fotogrames
 * clau x/y densos (lineals) que segueixen el camí de Bézier dels seus nodes
 * (lib/altaveu/muntatge/cami.ts). Així l'escena (previsualització) i el
 * planificador (render) dibuixen el mateix camí sense tocar-los. Pur.
 */

import type { Clip, Edicio, Pista } from "../edicio";
import { keyframesDeCami } from "../muntatge/cami";
import type { Expansor } from "./tipus";

export function aplicaCamins(e: Edicio): Edicio {
  let canvi = false;
  const pistes = e.pistes.map((p) => {
    let canviPista = false;
    const clips = (p.clips as Clip[]).map((c) => {
      if (!("cami" in c) || c.cami !== "corba" || !("transform" in c)) return c;
      const k = keyframesDeCami(c as Clip & { transform: { x: number; y: number } });
      if (!k) return c;
      canviPista = true;
      return { ...c, keyframes: { ...(c.keyframes ?? {}), x: k.x, y: k.y } } as Clip;
    });
    if (!canviPista) return p;
    canvi = true;
    return { ...p, clips } as Pista;
  });
  return canvi ? { ...e, pistes } : e;
}

export const expansorCami: Expansor = {
  id: "cami",
  ambits: ["render", "previsualitzacio"],
  // després del seguiment (que pot generar els fotogrames clau de posició)
  ordre: 30,
  aplica: (e) => aplicaCamins(e),
};
