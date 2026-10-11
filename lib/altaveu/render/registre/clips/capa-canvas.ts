/**
 * Altaveu v3 (P5) — capes gràfiques del registre pre-renderitzades per CPU
 * (E2, E3, E6, E8, E9, E10): el MATEIX pintor que la previsualització
 * (lib/altaveu/capes/pintura/**) dibuixa amb @napi-rs/canvas cada fotograma
 * (o un sol PNG si la capa és estàtica) i el fitxer entra al graf com un
 * pre-render (render/prerender.ts → EntornRender.prerender). El planificador
 * hi aplica la transformació, les animacions d'entrada/sortida, els efectes i
 * les màscares com a qualsevol altra capa.
 */

import path from "path";
import fs from "fs/promises";
import { escalaFormat } from "../../../base";
import { midaCapa, recursosDeCapa } from "../../../capes";
import { formaNecessitaPintor, type PropsForma } from "../../../capes/forma";
import { pintorCapa } from "../../../capes/pintura";
import type { Clip, ClipCapa } from "../../../edicio";
import { ErrorRender } from "../../planificador";
import type { CtxPrerender, FitxerPrerender, ImplClipRender } from "../tipus";
import { codificaSequencia, llenc, preparaCanvas } from "./canvas-node";

/** Escala màxima de la capa (per no ampliar el PNG i perdre nitidesa) */
function escalaMaxima(c: ClipCapa): number {
  const kfs = c.keyframes?.escala ?? [];
  const m = Math.max(c.transform.escala ?? 1, ...kfs.map((k) => k.v));
  return Math.min(2.5, Math.max(1, m));
}

/** Mida del llenç (px de sortida) i px de llenç per px de referència */
export function midaLlencCapa(c: ClipCapa, format: CtxPrerender["format"], escalaRender: number): { w: number; h: number; escala: number } {
  const m = midaCapa(c.capa, c.props, format);
  const k = escalaFormat(format) * escalaRender * escalaMaxima(c);
  const w = Math.max(2, Math.round((m.w * k) / 2) * 2);
  const h = Math.max(2, Math.round((m.h * k) / 2) * 2);
  return { w, h, escala: w / Math.max(1, m.w) };
}

/** Pre-render d'una capa del registre amb el seu pintor */
export async function prerenderCapa(c: Clip, ctx: CtxPrerender): Promise<FitxerPrerender> {
  const clip = c as ClipCapa;
  const pintor = pintorCapa(clip.capa);
  if (!pintor) throw new ErrorRender(`La capa «${clip.capa}» no té pintor al servidor`, "RECURS");
  const { w, h, escala } = midaLlencCapa(clip, ctx.format, ctx.escala);
  const { m, entorn } = await preparaCanvas(ctx.entorn, recursosDeCapa(clip.capa, clip.props));
  const L = llenc(m, w, h);
  await fs.mkdir(ctx.dirTmp, { recursive: true });
  const base = path.join(ctx.dirTmp, `capa-${clip.id.replace(/[^A-Za-z0-9_-]/g, "")}`);
  const estable = pintor.estableA(clip);
  if (estable === 0) {
    pintor.pinta(L.ctx, clip, { tRel: 0, w, h, escala, durada: clip.durada }, entorn);
    const cami = `${base}.png`;
    await fs.writeFile(cami, L.png());
    return { cami, amplada: w, alcada: h, durada: 0, teAudio: false, alfa: true };
  }
  const fps = ctx.fps;
  const n = Math.max(1, Math.ceil(clip.durada * fps) + 1);
  let ultim: Uint8ClampedArray | null = null;
  const cami = `${base}.mov`;
  await codificaSequencia({
    cami,
    w,
    h,
    fps,
    n,
    signal: ctx.signal,
    fotograma: (i) => {
      const t = i / fps;
      // Quan l'animació s'ha acabat, el fotograma ja no canvia: es reutilitza
      if (ultim && estable != null && t > estable) return ultim;
      pintor.pinta(L.ctx, clip, { tRel: t, w, h, escala, durada: clip.durada }, entorn);
      ultim = L.rgba();
      return ultim;
    },
  });
  return { cami, amplada: w, alcada: h, durada: n / fps, teAudio: false, alfa: true };
}

function implCapa(capa: string): ImplClipRender {
  return { id: `capa:${capa}`, tipus: "capa", capa, mode: "prerender", prerender: prerenderCapa, cost: () => 1 };
}

export const clipGraficDades = implCapa("grafic-dades");
export const clipLottie = implCapa("lottie");
export const clipDocument = implCapa("document");
export const clipTargeta = implCapa("targeta");

/** Formes noves (línia, fletxa, polígon, estrella, camí) o amb traç animat/discontinu: el pintor en reclama el render */
export const clipFormaPintor: ImplClipRender = {
  id: "capa:forma-pintor",
  tipus: "capa",
  capa: "forma",
  reclama: (c) => c.tipus === "capa" && c.capa === "forma" && formaNecessitaPintor(c.props as PropsForma),
  mode: "prerender",
  prerender: prerenderCapa,
  cost: () => 1,
};
