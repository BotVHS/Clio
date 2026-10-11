/**
 * Seqüència niada (C4) al render: registre de clips en mode «prerender».
 * Abans d'executar ffmpeg, preparaPrerenders (render/prerender.ts) renderitza
 * cada seqüència niada SENCERA un cop (`ctx.renderitzaSequencia`, recursiu i
 * amb memòria cau) i aquest clip en pren el tram [entrada, sortida] amb la
 * seva velocitat, rampa o revers (./retemps.ts). El resultat entra al graf com
 * un vídeo normal (amb l'àudio de la seqüència). Propietari: P3.
 */

import { duradaSequencia, type ClipSequencia } from "../../../edicio";
import { ErrorRender } from "../../planificador";
import type { ImplClipRender } from "../tipus";
import { retemporitza } from "./retemps";

export const clipSequencia: ImplClipRender = {
  id: "sequencia",
  tipus: "sequencia",
  mode: "prerender",
  prerender: async (c, ctx) => {
    const clip = c as ClipSequencia;
    if (!ctx.renderitzaSequencia) throw new ErrorRender("Les seqüències niades encara no es poden renderitzar", "RECURS");
    const durada = duradaSequencia(ctx.edicio, clip.sequenciaId);
    const sencera = await ctx.renderitzaSequencia(clip.sequenciaId, { de: 0, a: durada });
    const entrada = Math.max(0, clip.entrada);
    const sortida = Math.min(sencera.durada, clip.sortida);
    if (sortida - entrada <= 1e-3) throw new ErrorRender(`El clip ${clip.nom ?? clip.id} cau fora de la seqüència niada`, "RECURS");
    const rampa = clip.rampa && clip.rampa.length >= 2 ? clip.rampa : null;
    return retemporitza(
      ctx,
      { cami: sencera.cami, ss: entrada, tram: sortida - entrada, teVideo: true, teAudio: sencera.teAudio && !clip.audio.silenciat, w: sencera.amplada, h: sencera.alcada },
      { velocitat: rampa ? 1 : clip.velocitat || 1, rampa, revers: !!clip.revers, to: clip.to ?? "atempo" },
      { etiqueta: clip.id },
    );
  },
  cost: () => 1,
};
