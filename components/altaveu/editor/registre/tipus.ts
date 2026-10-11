/**
 * Altaveu v3 — tipus dels REGISTRES DE L'EDITOR. Contracte:
 * docs/altaveu/v3-contracte.md §3.4.
 *
 * Cada funció nova afegeix la seva UI amb fitxers propis i la declara a la
 * llista del seu paquet (./paquets/p<N>.ts). Registres:
 *   - panells de l'inspector (pestanyes de la dreta segons la selecció);
 *   - pestanyes del panell esquerre (mitjans, transcripció, galeries…);
 *   - ordres (dreceres de teclat i paleta Ctrl+K, F4/F9);
 *   - eines de la línia de temps (V/B/N/Y… i les noves, C3);
 *   - files especials de la línia de temps (sota/sobre les pistes);
 *   - accions del menú contextual d'un clip;
 *   - capes del visor (scopes B2, camins C7, seguiment C5, comparació F3…);
 *   - diàlegs (els obre una ordre o un botó amb `c.dialegs.obre(id, props)`).
 * EditorAltaveu, Inspector, Timeline, Visor i useDreceres NO s'han de tocar
 * per afegir-ne.
 */

import type { ComponentType, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import type { Clip, Edicio, Pista } from "@/lib/altaveu/edicio";
import type { EditorCtxValue } from "../EditorContext";
import type { Operacions } from "../operacions";

// ─── Inspector ────────────────────────────────────────────────────────────────

/** Què hi ha seleccionat (entrada dels panells de l'inspector) */
export interface SeleccioInspector {
  e: Edicio;
  clip: Clip | null;
  pista: Pista | null;
  /** el clip és de la pista principal */
  principal: boolean;
  /** hi ha més d'un clip seleccionat */
  multi: boolean;
  /** id de la transició seleccionada */
  transicio: string | null;
}

export interface PanellInspector {
  id: string;
  nom: string;
  /** ordre de la pestanya (menor a l'esquerra). Base: 10, 20, 30… */
  ordre: number;
  disponible: (s: SeleccioInspector) => boolean;
  Component: ComponentType<{ sel: SeleccioInspector }>;
}

// ─── Panell esquerre ──────────────────────────────────────────────────────────

export interface PestanyaEsquerra {
  id: string;
  nom: string;
  ordre: number;
  Component: ComponentType;
  /** Pestanya inicial preferida si hi ha, p. ex., transcripcions */
  inicial?: (c: EditorCtxValue) => boolean;
  disponible?: (c: EditorCtxValue) => boolean;
}

// ─── Ordres (dreceres i paleta) ───────────────────────────────────────────────

export interface CtxOrdre {
  c: EditorCtxValue;
  ops: Operacions;
  /** esdeveniment de teclat (si ve d'una drecera) */
  ev?: KeyboardEvent;
}

export interface OrdreReg {
  /** `<grup>.<nom>`, p. ex. "edicio.divideix", "p6.paleta" */
  id: string;
  nom: string;
  grup: "Reproducció" | "Edició" | "Selecció" | "Eines" | "Visualització" | "Fitxer" | "Àudio" | "Color" | "Gràfics" | "Text" | "Col·laboració" | "Altres";
  /**
   * Drecera per defecte (l'usuari la pot canviar, F4): «mod» = Ctrl/Cmd, «alt»,
   * «shift» i la tecla (`ev.key` en minúscula: "k", "arrowleft", "delete", " ",
   * "?"). Una o diverses. Sense drecera = només paleta.
   */
  drecera?: string | string[];
  /** Text de la drecera per a l'ajuda (si no, es genera) */
  etiquetaDrecera?: string;
  executa: (ctx: CtxOrdre) => void | boolean;
  /** No disponible ara (p. ex. sense selecció): ni drecera ni paleta */
  disponible?: (ctx: CtxOrdre) => boolean;
  /** Requereix permís d'edició */
  edita?: boolean;
  /** Es mostra a la paleta (defecte: sí) */
  paleta?: boolean;
  /** Funciona també amb el focus en un camp de text */
  enCamps?: boolean;
}

// ─── Línia de temps ───────────────────────────────────────────────────────────

export interface CtxEinaClip {
  c: EditorCtxValue;
  ev: React.PointerEvent;
  clip: Clip;
  pista: Pista;
  /** temps de la línia de temps sota el punter (ja imantat al fotograma) */
  t: number;
}

export interface EinaTimeline {
  id: string;
  nom: string;
  icona: LucideIcon;
  /** tecla de selecció (només informativa: l'ordre `eina.<id>` fa el canvi) */
  tecla?: string;
  ordre: number;
  cursor?: string;
  /**
   * Gestiona un pointerdown sobre un clip quan l'eina és activa. Retorna true
   * si l'ha gestionat (la línia de temps no fa res més). Les eines base
   * «seleccio», «roll» i «slip» les gestiona la línia de temps (sense handler).
   */
  clipPointerDown?: (ctx: CtxEinaClip) => boolean;
}

export interface CtxFilaTimeline {
  c: EditorCtxValue;
  /** px per segon */
  pps: number;
  /** amplada visible (px) */
  ample: number;
}

/** Fila especial de la línia de temps (minimapa, marcadors de rang, angles de multicàmera, ritme…) */
export interface FilaTimeline {
  id: string;
  nom: string;
  alcada: number;
  /** on va: a dalt de tot, just sota la principal (amb els subtítols) o a baix (després de l'àudio) */
  posicio: "dalt" | "sota-principal" | "baix";
  ordre: number;
  visible: (c: EditorCtxValue) => boolean;
  Component: ComponentType<CtxFilaTimeline>;
}

/** Acció del menú contextual d'un clip */
export interface AccioMenuClip {
  id: string;
  nom: string;
  ordre: number;
  disponible: (clip: Clip, c: EditorCtxValue) => boolean;
  executa: (clip: Clip, c: EditorCtxValue, ops: Operacions) => void;
  drecera?: string;
  perill?: boolean;
}

// ─── Visor i diàlegs ──────────────────────────────────────────────────────────

/** Capa superposada al visor (coordenades: el quadre de sortida, `k` px de pantalla per px de sortida) */
export interface CapaVisor {
  id: string;
  ordre: number;
  visible: (c: EditorCtxValue) => boolean;
  Component: ComponentType<{ k: number; w: number; h: number }>;
}

export interface DialegReg {
  id: string;
  Component: ComponentType<{ onTanca: () => void; props?: Record<string, unknown> }>;
}

/** Contribució d'un paquet als registres de l'editor */
export interface PaquetEditor {
  panells?: PanellInspector[];
  pestanyes?: PestanyaEsquerra[];
  ordres?: OrdreReg[];
  eines?: EinaTimeline[];
  files?: FilaTimeline[];
  menuClip?: AccioMenuClip[];
  visor?: CapaVisor[];
  dialegs?: DialegReg[];
}

export type { ReactNode };
