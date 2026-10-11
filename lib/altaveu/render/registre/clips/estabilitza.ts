/**
 * B5 · Estabilització vidstab al render: el registre de clips RECLAMA els
 * ClipVideo amb l'efecte «estabilitza» actiu (velocitat 1, sense rampa ni
 * revers, que són de P3) i els pre-renderitza en dues passades
 * (lib/altaveu/preparacio/estabilitza.ts). El resultat (derivat del tram del
 * recurs) es desa a la memòria cau dels pre-renders per clau (fitxer + mtime
 * + tram + paràmetres) i entra al graf com un vídeo normal; l'efecte
 * «estabilitza» de la cadena no fa res (efectes-ffmpeg.ts).
 * Previsualització: el visor avisa «es veurà estabilitzat a l'exportació».
 */

import fs from "node:fs/promises";
import type { Clip, ClipVideo } from "../../../edicio";
import { num } from "../../../color/comuns";
import { estabilitzaTram } from "../../../preparacio/estabilitza";
import { ErrorRender } from "../../planificador";
import type { ImplClipRender } from "../tipus";
import { ambCache, executaFfmpeg, midaSortida } from "./retemps";

export function efecteEstabilitza(c: ClipVideo) {
  return c.efectes.find((x) => x.actiu && x.efecte === "estabilitza");
}

export function reclamaEstabilitza(c: Clip): boolean {
  if (c.tipus !== "video" || !c.recursId || !c.efectes) return false;
  if ((c.rampa && c.rampa.length >= 2) || c.revers) return false;
  if (Math.abs((c.velocitat ?? 1) - 1) > 1e-6) return false;
  return !!efecteEstabilitza(c);
}

export const clipEstabilitza: ImplClipRender = {
  id: "estabilitza",
  tipus: "video",
  reclama: (c) => reclamaEstabilitza(c),
  mode: "prerender",
  prerender: async (c, ctx) => {
    const clip = c as ClipVideo;
    const r = clip.recursId ? ctx.recursos.get(clip.recursId) : undefined;
    const cami = clip.recursId ? ctx.entorn.fitxer(clip.recursId) : null;
    if (!r || !cami || !r.amplada || !r.alcada) throw new ErrorRender(`El fitxer del clip ${clip.nom ?? clip.id} no és disponible per estabilitzar-lo`, "RECURS");
    const ef = efecteEstabilitza(clip)!;
    const p = { suavitat: num(ef.params, "suavitat", 15), zoom: num(ef.params, "zoom", 5) };
    const mida = midaSortida(r.amplada, r.alcada, ctx.escala);
    const tram = Math.max(0.05, clip.sortida - clip.entrada);
    const teAudio = ctx.entorn.teAudio ? ctx.entorn.teAudio(clip.recursId!) : true;
    const st = await fs.stat(cami).catch(() => null);
    const t = { cami, ss: clip.entrada - r.fitxerOffset, tram, w: mida.w, h: mida.h, fps: ctx.fps, teAudio };
    const clau = { tipus: "estabilitza", v: 1, cami, mida: st?.size ?? 0, mtime: st ? Math.round(st.mtimeMs) : 0, ss: t.ss, tram, w: mida.w, h: mida.h, fps: ctx.fps, p, teAudio };
    const sortida = await ambCache(ctx, clau, ".mp4", (out) => estabilitzaTram(t, p, out, (args) => executaFfmpeg(args, { signal: ctx.signal })));
    return { cami: sortida, amplada: mida.w, alcada: mida.h, durada: tram, teAudio };
  },
  cost: () => 5,
};
