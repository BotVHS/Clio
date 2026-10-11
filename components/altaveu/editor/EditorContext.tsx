"use client";

/**
 * Context de l'editor d'Altaveu v2: projecte, edició (historial i desat),
 * reproductor, selecció, eina activa i preferències de la línia de temps.
 */

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { RecursDetall, ProjecteDetall } from "@/lib/altaveu/api";
import type { FormatClip } from "@/lib/altaveu/base";
import type { LimitsDe } from "@/lib/altaveu/accions-edicio";
import type { EdicioV2 } from "@/lib/altaveu/edicio";
import type { Escena, RecursMeta } from "@/lib/altaveu/escena";
import type { EstatReproductor, Reproductor } from "../motor/Reproductor";
import type { FontDades } from "./dades";
import type { EdicioApi } from "./useEdicio";

export type Eina = "seleccio" | "tall" | "roll" | "slip";

export const EINES: Array<{ id: Eina; nom: string; tecla: string }> = [
  { id: "seleccio", nom: "Selecció", tecla: "V" },
  { id: "tall", nom: "Talla", tecla: "B" },
  { id: "roll", nom: "Roll", tecla: "N" },
  { id: "slip", nom: "Slip", tecla: "Y" },
];

export type PestanyaInspector = string;

export interface EditorCtxValue {
  projecte: ProjecteDetall;
  dades: FontDades;
  ed: EdicioApi;
  e: EdicioV2;
  recursos: Map<string, RecursDetall>;
  metes: Map<string, RecursMeta>;
  limits: LimitsDe;
  rep: Reproductor;
  format: FormatClip;
  setFormat: (f: FormatClip) => void;
  seleccio: string[];
  selecciona: (ids: string[], mode?: "substitueix" | "afegeix" | "alterna") => void;
  transicioSel: string | null;
  seleccionaTransicio: (id: string | null) => void;
  eina: Eina;
  setEina: (e: Eina) => void;
  /** Ripple a les pistes lliures (la principal sempre en fa) */
  ripple: boolean;
  setRipple: (v: boolean) => void;
  imantacio: boolean;
  setImantacio: (v: boolean) => void;
  /** Clips amb els carrils de fotogrames clau desplegats */
  carrils: Set<string>;
  alternaCarrils: (clipId: string) => void;
  pestanya: PestanyaInspector | null;
  setPestanya: (p: PestanyaInspector | null) => void;
  avisa: (text: string, tipus?: "info" | "error") => void;
  mobil: boolean;
  editable: boolean;
  /** Afegeix un recurs nou a la sessió (gravacions, mitjans afegits) amb un URL local opcional */
  afegeixRecurs: (r: RecursDetall, blobUrl?: string | null) => void;
  /** Obre la gravació de veu en off (opcionalment a una pista) */
  obreGravacio: (pistaId?: string | null) => void;
  /** Obre el diàleg d'exportació */
  obreExporta: () => void;
}

const Ctx = createContext<EditorCtxValue | null>(null);
export const EditorProvider = Ctx.Provider;

export function useEditor(): EditorCtxValue {
  const c = useContext(Ctx);
  if (!c) throw new Error("useEditor fora d'EditorProvider");
  return c;
}

/** Temps del capçal, refrescat com a molt a `fps` vegades per segon */
export function useTemps(rep: Reproductor, fps = 60): number {
  const [t, setT] = useState(() => rep.t);
  const ultim = useRef(0);
  const pendent = useRef<number | null>(null);
  useEffect(() => {
    const interval = 1000 / fps;
    const off = rep.subscriu((tt) => {
      const ara = performance.now();
      if (ara - ultim.current >= interval) {
        ultim.current = ara;
        setT(tt);
      } else if (pendent.current == null) {
        pendent.current = window.setTimeout(() => {
          pendent.current = null;
          ultim.current = performance.now();
          setT(rep.t);
        }, interval);
      }
    });
    return () => {
      off();
      if (pendent.current != null) window.clearTimeout(pendent.current);
      pendent.current = null;
    };
  }, [rep, fps]);
  return t;
}

export function useEscena(rep: Reproductor): Escena | null {
  const [e, setE] = useState<Escena | null>(() => rep.escena);
  useEffect(() => rep.subscriu((_t, escena) => setE(escena)), [rep]);
  return e;
}

export function useEstatReproductor(rep: Reproductor): EstatReproductor {
  const [s, setS] = useState(rep.estatActual);
  useEffect(() => rep.subscriuEstat(setS), [rep]);
  return s;
}
