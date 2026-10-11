"use client";

/**
 * Context de l'editor: clip, edició (historial + desat), reproductor, paraules
 * del context, objectius d'imantació i estat de la interfície (eina activa,
 * selecció, imantació, guies, vista font, variants a exportar...).
 */

import { createContext, useContext } from "react";
import type { ClipDetall, EdicioClip, FormatClip, RegidorRetol } from "@/lib/altaveu";
import type { EdicioApi } from "./useEdicio";
import type { Player } from "./usePlayer";
import type { Objectiu, ParaulaCtx, SegmentCtx } from "./util";

export type Eina = "transcripcio" | "retall" | "amplia" | "format" | "subtitols" | "retols" | "textos" | "marca" | "audio" | "exporta" | "publicacio";

export type Seleccio =
  | { tipus: "tram"; id: string }
  | { tipus: "linia"; id: string }
  | { tipus: "retol"; id: string }
  | { tipus: "text"; id: string }
  | { tipus: "subtitols"; id?: undefined }
  | null;

export interface InfoParlant {
  nom: string;
  color: string;
  grup: string | null;
}

export interface EditorCtxValue {
  clip: ClipDetall;
  ed: EdicioApi;
  e: EdicioClip;
  format: FormatClip;
  player: Player;
  /** URL del proxy amb versió (canvia en ampliar la font) */
  proxyUrl: string | null;
  /** Material descarregat (on es pot moure el tall sense esperar) */
  material: { inici: number; fi: number };
  /** Domini de la línia de temps (material + zona no descarregada) */
  vista: { inici: number; fi: number };
  paraules: { segments: SegmentCtx[]; totes: ParaulaCtx[] };
  /** Objectius d'imantació fixos (sense el capçal) */
  objectius: Objectiu[];
  regidorsRetol: RegidorRetol[];
  parlant: (p: string | null) => InfoParlant;
  eina: Eina | null;
  setEina: (e: Eina | null) => void;
  seleccio: Seleccio;
  setSeleccio: (s: Seleccio) => void;
  imantacio: boolean;
  setImantacio: (v: boolean) => void;
  guies: boolean;
  setGuies: (v: boolean) => void;
  vistaFont: boolean;
  setVistaFont: (v: boolean) => void;
  formatsExport: FormatClip[];
  setFormatsExport: (f: FormatClip[]) => void;
  mobil: boolean;
  potEditar: boolean;
  /** Micro-avís a la barra superior (aria-live) */
  avisa: (msg: string) => void;
  /** Recupera material: «abans»/«despres» N segons (acció ampliar del servidor) */
  amplia: (costat: "abans" | "despres", segons: number) => void;
  ampliant: boolean;
  /** Ajusta la línia de temps al tall (Maj+Z) */
  ajustaTimeline: () => void;
  ajustaToken: number;
  zoomTimeline: (factor: number) => void;
  zoomToken: { f: number; n: number };
  /** Obre l'eina Exporta (Ctrl+E) */
  exporta: () => void;
  /** Desa i encua l'exportació dels formats indicats */
  llancaExport: (formats: FormatClip[]) => Promise<boolean>;
  exportant: boolean;
  obreDreceres: () => void;
}

const Ctx = createContext<EditorCtxValue | null>(null);

export const EditorProvider = Ctx.Provider;

export function useEditor(): EditorCtxValue {
  const c = useContext(Ctx);
  if (!c) throw new Error("useEditor fora de l'editor");
  return c;
}
