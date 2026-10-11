/**
 * Rampes de velocitat (C1) al render: el registre de clips RECLAMA els clips
 * de vídeo i d'àudio amb `rampa` i els pre-renderitza (mode «prerender») amb
 * el mapatge exacte de lib/altaveu/temps.ts: vídeo amb `setpts` per expressió
 * i àudio amb `atempo` per trams (./retemps.ts). Si també tenen `revers`, el
 * mateix pre-render el fa. El fitxer resultant ja és a temps de línia: el
 * planificador el llegeix a velocitat 1 (vídeo i àudio). Propietari: P3.
 */

import type { Clip, ClipAudio, ClipVideo } from "../../../edicio";
import { ErrorRender } from "../../planificador";
import type { CtxPrerender, FitxerPrerender, ImplClipRender } from "../tipus";
import { retemporitza } from "./retemps";

/** Pre-render d'un clip de vídeo o d'àudio amb rampa i/o revers */
export async function prerenderTramClip(c: Clip, ctx: CtxPrerender): Promise<FitxerPrerender> {
  if (c.tipus !== "video" && c.tipus !== "audio") throw new ErrorRender("Tipus de clip no compatible amb la rampa", "RECURS");
  const clip = c as ClipVideo | ClipAudio;
  const rid = clip.recursId;
  const r = rid ? ctx.recursos.get(rid) : undefined;
  const cami = rid ? ctx.entorn.fitxer(rid) : null;
  if (!rid || !r || !cami) throw new ErrorRender(`El fitxer del recurs ${rid ?? "(buit)"} no és disponible`, "RECURS");
  const teVideo = clip.tipus === "video";
  if (teVideo && (!r.amplada || !r.alcada)) throw new ErrorRender("El vídeo encara no té metadades", "RECURS");
  const teAudio = !clip.audio.silenciat && (ctx.entorn.teAudio ? ctx.entorn.teAudio(rid) : true);
  const rampa = clip.rampa && clip.rampa.length >= 2 ? clip.rampa : null;
  return retemporitza(
    ctx,
    { cami, ss: clip.entrada - r.fitxerOffset, tram: clip.sortida - clip.entrada, teVideo, teAudio, w: r.amplada, h: r.alcada },
    { velocitat: rampa ? 1 : clip.velocitat || 1, rampa, revers: !!clip.revers, to: clip.to ?? "atempo" },
    { etiqueta: clip.id },
  );
}

export const clipRampa: ImplClipRender = {
  id: "rampa",
  tipus: "video",
  reclama: (c) => (c.tipus === "video" || c.tipus === "audio") && !!c.rampa && c.rampa.length >= 2 && !!c.recursId,
  mode: "prerender",
  prerender: prerenderTramClip,
  cost: () => 1,
};
