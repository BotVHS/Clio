/**
 * Seqüència niada (C4) al render: exemple del registre de clips en mode
 * «prerender». Abans d'executar ffmpeg, feina.ts crida `prerender` per a cada
 * clip d'aquest tipus; el resultat (MP4 del tram de la seqüència) entra al graf
 * com un vídeo normal. La recursió la proporciona feina.ts
 * (`ctx.renderitzaSequencia`). Propietari: P3 (cal completar: velocitat, revers
 * i memòria cau dels pre-renders per clau de render).
 */

import type { ClipSequencia } from "../../../edicio";
import { ErrorRender } from "../../planificador";
import type { ImplClipRender } from "../tipus";

export const clipSequencia: ImplClipRender = {
  id: "sequencia",
  tipus: "sequencia",
  mode: "prerender",
  prerender: async (c, ctx) => {
    const clip = c as ClipSequencia;
    if (!ctx.renderitzaSequencia) throw new ErrorRender("Les seqüències niades encara no es poden renderitzar", "RECURS");
    return ctx.renderitzaSequencia(clip.sequenciaId, { de: clip.entrada, a: clip.sortida });
  },
  cost: () => 1,
};
