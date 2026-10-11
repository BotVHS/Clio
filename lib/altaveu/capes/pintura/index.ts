/**
 * Pintors de les capes P5 per id de capa (vegeu ./tipus.ts). Els fan servir
 * la previsualització (components/altaveu/motor/registre/capes/*) i el render
 * (lib/altaveu/render/registre/clips/capa-canvas.ts): una sola implementació.
 */

import type { ClipCapa } from "../../edicio";
import type { PropsDocument } from "../document";
import type { PropsForma } from "../forma";
import type { PropsGraficDades } from "../grafic-dades";
import type { PropsLottie } from "../lottie";
import type { PropsTargeta } from "../targeta";
import { pintaDocument } from "./document";
import { formaDinamica, pintaForma } from "./forma";
import { fiAnimacioGrafic, pintaGraficDades } from "./grafic-dades";
import { pintaCapaLottie } from "./lottie";
import { pintaTargeta } from "./targeta";
import type { Ctx2D, EntornPintura, OpcionsPintura } from "./tipus";

export interface PintorCapa {
  capa: string;
  /** Pinta la capa (ha de començar netejant el llenç). Retorna false si li falta algun recurs (imatge, Lottie) */
  pinta: (ctx: Ctx2D, clip: Pick<ClipCapa, "props" | "durada">, o: OpcionsPintura, e: EntornPintura) => boolean | void;
  /**
   * Instant (s, temps del clip) a partir del qual la capa ja no canvia; 0 =
   * estàtica; null = canvia durant tot el clip.
   */
  estableA: (clip: Pick<ClipCapa, "props" | "durada">) => number | null;
}

const PINTORS: PintorCapa[] = [
  {
    capa: "forma",
    pinta: (ctx, c, o) => pintaForma(ctx, c.props as PropsForma, o),
    estableA: (c) => {
      const p = c.props as PropsForma;
      return formaDinamica(p) && p.dibuixa ? p.dibuixa.retard + p.dibuixa.durada * (p.dibuixa.farcimentDespres ? 1.3 : 1) + 0.05 : 0;
    },
  },
  {
    capa: "grafic-dades",
    pinta: (ctx, c, o, e) => pintaGraficDades(ctx, c.props as PropsGraficDades, { ...o, durada: o.durada ?? c.durada }, e),
    estableA: (c) => fiAnimacioGrafic(c.props as PropsGraficDades),
  },
  {
    capa: "lottie",
    pinta: (ctx, c, o, e) => pintaCapaLottie(ctx, c.props as PropsLottie, o, e),
    estableA: () => null,
  },
  {
    capa: "document",
    pinta: (ctx, c, o, e) => pintaDocument(ctx, c.props as PropsDocument, o, e),
    estableA: (c) => {
      const p = c.props as PropsDocument;
      const z = p.zoom.inici + p.zoom.durada;
      const r = p.ressaltat ? p.ressaltat.aparicio + p.ressaltat.durada : 0;
      const hiHaZoom = p.zoom.durada > 0 && (p.zoom.de.x !== p.zoom.a.x || p.zoom.de.y !== p.zoom.a.y || p.zoom.de.escala !== p.zoom.a.escala);
      return Math.max(hiHaZoom ? z : 0, r) + (hiHaZoom || r ? 0.05 : 0);
    },
  },
  {
    capa: "targeta",
    pinta: (ctx, c, o, e) => pintaTargeta(ctx, c.props as PropsTargeta, o, e),
    estableA: (c) => {
      const p = c.props as PropsTargeta;
      return p.entrada > 0 ? p.entrada * 2.1 + 0.05 : 0;
    },
  },
];

const PER_ID = new Map(PINTORS.map((p) => [p.capa, p]));

export function pintorCapa(capa: string): PintorCapa | undefined {
  return PER_ID.get(capa);
}

export function pintorsCapes(): PintorCapa[] {
  return PINTORS;
}
