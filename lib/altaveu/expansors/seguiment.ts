/**
 * Expansor «seguiment» (C5, P3): els clips vinculats a un seguiment manual
 * (`ClipVisual.seguiment` o l'extensió `p3.seguiment` per a textos, adhesius i
 * capes) i les màscares vinculades (`p3.seguiment-mascares`) reben fotogrames
 * clau x/y (i d'escala, si cal) que segueixen el punt. S'aplica a la
 * previsualització i al render (els dos veuen el mateix). Pur.
 */

import type { Clip, Edicio, Keyframe, Pista } from "../edicio";
import { duradaClip } from "../temps";
import { keyframesSeguiment, vincleDe, vinclesMascares } from "../muntatge/seguiment";
import type { Expansor } from "./tipus";

function teTransformXY(c: Clip): c is Clip & { transform: { x: number; y: number; escala: number } } {
  return "transform" in c && !!c.transform && typeof (c.transform as { x?: unknown }).x === "number";
}

export function aplicaSeguiments(e: Edicio): Edicio {
  const segs = e.seguiments ?? [];
  if (!segs.length) return e;
  const perId = new Map(segs.map((s) => [s.id, s]));
  let canvi = false;
  const pistes = e.pistes.map((p) => {
    let canviPista = false;
    const clips = (p.clips as Clip[]).map((c) => {
      const v = vincleDe(c);
      const vm = vinclesMascares(c);
      if (!v && !vm.length) return c;
      const desti = { inici: c.inici, durada: duradaClip(c) };
      let kfs = c.keyframes ? { ...c.keyframes } : {};
      let toc = false;
      if (v && teTransformXY(c)) {
        const s = perId.get(v.seguimentId);
        const k = s ? keyframesSeguiment(e, s, desti, v.dx, v.dy) : null;
        if (k) {
          kfs.x = k.x;
          kfs.y = k.y;
          if (v.escala) {
            const e0 = k.escala[0]?.v || 1;
            kfs.escala = k.escala.map((x): Keyframe => ({ ...x, v: Math.round(((c.transform.escala * x.v) / e0) * 10000) / 10000 }));
          }
          toc = true;
        }
      }
      for (const m of vm) {
        if (!("mascares" in c) || !c.mascares?.some((x) => x.id === m.mascaraId)) continue;
        const s = perId.get(m.seguimentId);
        const k = s ? keyframesSeguiment(e, s, desti, m.dx, m.dy) : null;
        if (!k) continue;
        kfs = { ...kfs, [`mask:${m.mascaraId}:cx`]: k.x, [`mask:${m.mascaraId}:cy`]: k.y };
        toc = true;
      }
      if (!toc) return c;
      canviPista = true;
      return { ...c, keyframes: kfs } as Clip;
    });
    if (!canviPista) return p;
    canvi = true;
    return { ...p, clips } as Pista;
  });
  return canvi ? { ...e, pistes } : e;
}

export const expansorSeguiment: Expansor = {
  id: "seguiment",
  ambits: ["render", "previsualitzacio"],
  ordre: 20,
  aplica: (e) => aplicaSeguiments(e),
};
