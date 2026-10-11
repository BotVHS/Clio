"use client";

/**
 * Context de l'editor d'Altaveu v2: projecte, edició (historial i desat),
 * reproductor, selecció, eina activa i preferències de la línia de temps.
 */

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { RecursDetall, ProjecteDetall } from "@/lib/altaveu/api";
import type { FormatClip } from "@/lib/altaveu/base";
import type { LimitsDe } from "@/lib/altaveu/accions-edicio";
import type { Edicio } from "@/lib/altaveu/edicio";
import type { Escena, RecursMeta } from "@/lib/altaveu/escena";
import type { EstatReproductor, Reproductor } from "../motor/Reproductor";
import type { FontDades } from "./dades";
import type { EdicioApi } from "./useEdicio";

/** Eina activa de la línia de temps: «seleccio» | «tall» | «roll» | «slip» o una del registre (v3) */
export type Eina = string;
// v3: la llista d'eines és al registre (components/altaveu/editor/registre: EINES_TIMELINE)

export type PestanyaInspector = string;

export interface EditorCtxValue {
  projecte: ProjecteDetall;
  dades: FontDades;
  ed: EdicioApi;
  e: Edicio;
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
  /**
   * v3: diàlegs (base: "exporta" | "comprovacio" | "exacta" | "dreceres"; la
   * resta, del registre de l'editor: DIALEGS)
   */
  dialegs: { obre: (id: string, props?: Record<string, unknown>) => void; tanca: () => void };
  /**
   * v3 (C10/C4): seqüència que s'edita. `e` i `ed` ja hi apunten (vista de la
   * seqüència); `edicioCompleta` és l'edició sencera (totes les seqüències).
   */
  sequenciaActiva: string;
  setSequenciaActiva: (id: string) => void;
  edicioCompleta: Edicio;
}

const Ctx = createContext<EditorCtxValue | null>(null);
export const EditorProvider = Ctx.Provider;

export function useEditor(): EditorCtxValue {
  const c = useContext(Ctx);
  if (!c) throw new Error("useEditor fora d'EditorProvider");
  return c;
}

/**
 * Temps del capçal, refrescat com a molt a `fps` vegades per segon. Amb
 * `actiu = false` no se subscriu (retorna el temps del moment del render):
 * rendiment, per als controls que només el necessiten si hi ha animació.
 */
export function useTemps(rep: Reproductor, fps = 60, actiu = true): number {
  const [t, setT] = useState(() => rep.t);
  const ultim = useRef(0);
  const pendent = useRef<number | null>(null);
  useEffect(() => {
    if (!actiu) return;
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
  }, [rep, fps, actiu]);
  return actiu ? t : rep.t;
}

/**
 * Escena de l'últim fotograma pintat. Sense `firma`, re-renderitza a cada
 * fotograma. Amb `firma` (rendiment), només quan la firma canvia: p. ex. la capa
 * de gràfics només quan canvia algun gràfic visible, no a cada fotograma de
 * reproducció. Sempre retorna l'escena més recent.
 */
export function useEscena(rep: Reproductor, firma?: (e: Escena | null) => unknown): Escena | null {
  const [, setN] = useState(0);
  const firmaRef = useRef(firma);
  firmaRef.current = firma;
  const darrera = useRef<unknown>(undefined);
  useEffect(
    () =>
      rep.subscriu((_t, escena) => {
        const f = firmaRef.current;
        if (f) {
          const k = f(escena);
          if (k === darrera.current) return;
          darrera.current = k;
        }
        setN((n) => (n + 1) % 1e9);
      }),
    [rep],
  );
  if (firma) darrera.current = firma(rep.escena);
  return rep.escena;
}

/**
 * Temps del capçal «quiet»: només canvia quan el capçal s'ha aturat `ms`
 * mil·lisegons (galeries de miniatures: no es refan a cada fotograma).
 */
export function useTempsQuiet(rep: Reproductor, ms = 250): number {
  const [t, setT] = useState(() => rep.t);
  useEffect(() => {
    let timer: number | null = null;
    const off = rep.subscriu(() => {
      if (timer != null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        setT(rep.t);
      }, ms);
    });
    return () => {
      off();
      if (timer != null) window.clearTimeout(timer);
    };
  }, [rep, ms]);
  return t;
}

export function useEstatReproductor(rep: Reproductor): EstatReproductor {
  const [s, setS] = useState(rep.estatActual);
  useEffect(() => rep.subscriuEstat(setS), [rep]);
  return s;
}
