/**
 * Altaveu v3 (P5, E1/E7/E11) — TEXT RIC al render. L'expansor de render
 * «text-ric» (lib/altaveu/expansors/text-ric.ts) converteix els ClipText amb
 * camps rics en capes `text-ric` (surten de l'ASS); aquí es pre-renderitzen
 * per CPU amb el MATEIX pintor que la previsualització
 * (lib/altaveu/capes/pintura/text-ric.ts).
 *
 * El pre-render és un llenç de la mida del quadre (× l'escala màxima de la
 * transformació, perquè no es vegi borrós en ampliar-lo) amb el bloc de text
 * centrat: la capa fa la mida del quadre i va centrada a la posició del text,
 * de manera que la posició, la rotació, l'escala i les animacions de bloc
 * s'apliquen igual que als altres gràfics.
 * Amb `farcimentRecurs` (E7), els fotogrames del vídeo es llegeixen amb ffmpeg
 * i el pintor els dibuixa dins de les lletres.
 */

import fs from "fs/promises";
import path from "path";
import { FORMATS } from "../../../base";
import { disposaTextRic, fiAnimacioLletra, pintaTextRic, textRicDinamic } from "../../../capes/pintura/text-ric";
import type { ImatgePintable } from "../../../capes/pintura/tipus";
import type { PropsCapaTextRic } from "../../../capes/text-ric";
import type { Clip, ClipCapa, ClipText } from "../../../edicio";
import type { CtxPrerender, FitxerPrerender, ImplClipRender } from "../tipus";
import { LectorFotogrames, codificaSequencia, llenc, preparaCanvas } from "./canvas-node";

function escalaMaxima(c: ClipCapa | ClipText): number {
  const kfs = c.keyframes?.escala ?? [];
  const m = Math.max(c.transform.escala ?? 1, ...kfs.map((k) => k.v));
  return Math.min(2.5, Math.max(1, m));
}

export async function prerenderTextRic(c: Clip, ctx: CtxPrerender): Promise<FitxerPrerender> {
  const capa = c as ClipCapa;
  const clip = { ...(capa.props as unknown as PropsCapaTextRic).clip, inici: capa.inici, durada: capa.durada } as ClipText;
  const F = FORMATS[ctx.format];
  const sMax = escalaMaxima(capa);
  const W = Math.max(2, Math.round((F.w * ctx.escala * sMax) / 2) * 2);
  const H = Math.max(2, Math.round((F.h * ctx.escala * sMax) / 2) * 2);
  const kOut = W / F.w;
  const recursFarciment = clip.farcimentRecurs?.recursId ?? null;
  const meta = recursFarciment ? ctx.recursos.get(recursFarciment) : undefined;
  const ambImatge = !!meta && meta.tipus === "IMATGE";
  const { m, entorn } = await preparaCanvas(ctx.entorn, ambImatge && recursFarciment ? [recursFarciment] : []);
  const L = llenc(m, W, H);
  await fs.mkdir(ctx.dirTmp, { recursive: true });
  const base = path.join(ctx.dirTmp, `text-${clip.id.replace(/[^A-Za-z0-9_-]/g, "")}`);
  const fmt = ctx.format;
  const d = disposaTextRic(L.ctx, clip, entorn, fmt, kOut);

  // Farciment: imatge fixa o vídeo (fotogrames a la mida de la caixa del text)
  let farciment: ImatgePintable | null = ambImatge && recursFarciment ? entorn.imatge(recursFarciment) : null;
  let lector: LectorFotogrames | null = null;
  let llencVideo: ReturnType<typeof llenc> | null = null;
  const vw = Math.max(2, Math.ceil(d.w));
  const vh = Math.max(2, Math.ceil(d.h));
  if (recursFarciment && !ambImatge) {
    const cami = ctx.entorn.fitxer(recursFarciment);
    if (cami) {
      const inici = (clip.farcimentRecurs?.entrada ?? 0) - (meta?.fitxerOffset ?? 0);
      lector = new LectorFotogrames(cami, { w: vw, h: vh, fps: ctx.fps, inici, durada: clip.durada, signal: ctx.signal });
      llencVideo = llenc(m, vw, vh);
    }
  }

  const pinta = (tRel: number) => {
    L.ctx.clearRect(0, 0, W, H);
    pintaTextRic(L.ctx, clip, entorn, { format: fmt, tRel, kOut, farciment, centre: { x: W / 2, y: H / 2 } });
  };

  try {
    if (!textRicDinamic(clip) && !lector) {
      pinta(0);
      const cami = `${base}.png`;
      await fs.writeFile(cami, L.png());
      return { cami, amplada: W, alcada: H, durada: 0, teAudio: false, alfa: true };
    }
    const fps = ctx.fps;
    const n = Math.max(1, Math.ceil(clip.durada * fps) + 1);
    const animEscriu = [clip.animEntrada, clip.animSortida].some((a) => a?.id === "escriu" || a?.id === "esborra");
    const estable = lector || animEscriu ? null : fiAnimacioLletra(clip, d);
    let ultim: Uint8ClampedArray | null = null;
    const cami = `${base}.mov`;
    await codificaSequencia({
      cami,
      w: W,
      h: H,
      fps,
      n,
      signal: ctx.signal,
      fotograma: async (i) => {
        const t = i / fps;
        if (ultim && estable != null && t > estable + 0.05) return ultim;
        if (lector && llencVideo) {
          const px = await lector.seguent();
          if (px) {
            const id = llencVideo.ctx.createImageData(vw, vh);
            id.data.set(px);
            llencVideo.ctx.putImageData(id, 0, 0);
            farciment = llencVideo.canvas;
          }
        }
        pinta(t);
        ultim = L.rgba();
        return ultim;
      },
    });
    return { cami, amplada: W, alcada: H, durada: n / fps, teAudio: false, alfa: true };
  } finally {
    lector?.tanca();
  }
}

export const clipTextRic: ImplClipRender = {
  id: "capa:text-ric",
  tipus: "capa",
  capa: "text-ric",
  mode: "prerender",
  prerender: prerenderTextRic,
  cost: (c) => (((c as ClipCapa).props as unknown as PropsCapaTextRic).clip?.farcimentRecurs ? 3 : 1),
};
