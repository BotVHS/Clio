/**
 * Altaveu Imatge — tipus dels REGISTRES DE L'EDITOR (navegador). Contracte:
 * docs/imatge/contracte.md §5.2.
 *
 * Cada tasca afegeix la seva UI amb fitxers propis i la declara al seu paquet
 * (./paquets/f<N>/t<MM>.tsx). `index.ts`, els índexs de fase i l'editor NO
 * s'editen per afegir-hi res.
 */

import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";
import type { z } from "zod";
import type { ApiEditorImatge } from "../editor/api";

// ─── Eines ────────────────────────────────────────────────────────────────────

/** Esdeveniment de punter normalitzat (ratolí, llapis o dit) */
export interface PunterImatge {
  /** posició al document (px, float) */
  x: number;
  y: number;
  /** posició a la pantalla (px CSS dins del visor) */
  pantalla: { x: number; y: number };
  /** 0..1 (ratolí: 0,5 amb el botó premut) */
  pressio: number;
  /** inclinació del llapis en graus (−90..90) i rotació (0..359) */
  inclinacioX: number;
  inclinacioY: number;
  gir: number;
  tipus: "mouse" | "pen" | "touch";
  /** botons premuts (bitmask de PointerEvent.buttons) */
  botons: number;
  mod: { mod: boolean; alt: boolean; shift: boolean };
  /** temps (ms, performance.now) */
  t: number;
  /** esdeveniments agrupats pel navegador (getCoalescedEvents) per a traços a 120 Hz */
  agrupats?: PunterImatge[];
}

export interface EinaImatge {
  /** id únic (també `eina.<id>` a les ordres) */
  id: string;
  nom: string;
  icona: LucideIcon;
  /** tecla de Photoshop (V, M, L, W, C, I, J, B, S, Y, E, G, O, P, T, A, U, H, R, Z…) */
  tecla?: string;
  /** grup de la barra d'eines (eines alternatives al mateix botó; Maj+tecla les alterna) */
  grup: string;
  /** ordre del grup a la barra i dins del grup */
  ordre: number;
  /** cursor CSS (o una funció segons les opcions, p. ex. un cercle de la mida del pinzell) */
  cursor?: string | ((api: ApiEditorImatge) => string);
  /** opcions persistides de l'eina */
  opcions?: { esquema: z.ZodType; defecte: Record<string, unknown> };
  /** barra d'opcions (a dalt a l'escriptori, full inferior al mòbil) */
  BarraOpcions?: ComponentType<{ api: ApiEditorImatge }>;
  /** capa pròpia sobre el visor mentre l'eina és activa (nanses, marc, previsualització) */
  CapaVisor?: ComponentType<{ api: ApiEditorImatge }>;
  /** requereix permís d'edició (defecte true; la mà i el zoom no) */
  edita?: boolean;
  activa?: (api: ApiEditorImatge) => void;
  desactiva?: (api: ApiEditorImatge) => void;
  avall?: (api: ApiEditorImatge, p: PunterImatge) => void;
  mou?: (api: ApiEditorImatge, p: PunterImatge) => void;
  amunt?: (api: ApiEditorImatge, p: PunterImatge) => void;
  /** el gest s'ha interromput (pointercancel, Esc, pèrdua del focus): desfer el que sigui provisional */
  cancela?: (api: ApiEditorImatge) => void;
  /** tecles mentre l'eina és activa (Retorn, Esc, fletxes); true = gestionada */
  teclat?: (api: ApiEditorImatge, ev: KeyboardEvent) => boolean;
}

// ─── Panells ──────────────────────────────────────────────────────────────────

export interface PanellImatge {
  id: string;
  nom: string;
  icona: LucideIcon;
  /** zona per defecte a l'escriptori (F1.1 permet acoblar-los on es vulgui) */
  zona: "dreta" | "esquerra" | "baix";
  ordre: number;
  Component: ComponentType<{ api: ApiEditorImatge }>;
  /** obert a l'espai de treball per defecte */
  inicial?: boolean;
  /** es mostra al mòbil (full inferior) */
  mobil?: boolean;
  disponible?: (api: ApiEditorImatge) => boolean;
}

// ─── Ordres, dreceres i menús ─────────────────────────────────────────────────

export type MenuImatge = "fitxer" | "edicio" | "imatge" | "capa" | "text" | "seleccio" | "filtre" | "visualitzacio" | "finestra" | "ajuda";

export interface OrdreImatge {
  /** `<grup>.<nom>`: "edicio.desfes", "f3.t01.nivells"… */
  id: string;
  nom: string;
  /** dreceres per defecte, compatibles amb Photoshop: "mod+z", "mod+shift+z", "v"… (F1.19 les fa personalitzables) */
  drecera?: string | string[];
  /** entrada de menú (barra de menús a l'escriptori; menú ⋯ al mòbil) */
  menu?: { menu: MenuImatge; seccio?: string; ordre: number };
  executa: (api: ApiEditorImatge, ev?: KeyboardEvent) => void | boolean;
  disponible?: (api: ApiEditorImatge) => boolean;
  /** requereix permís d'edició */
  edita?: boolean;
  /** a la paleta (Ctrl+K / Ctrl+Maj+P); defecte sí */
  paleta?: boolean;
  /** funciona amb el focus en un camp de text */
  enCamps?: boolean;
}

// ─── Visor, diàlegs, espais de treball ────────────────────────────────────────

export interface CapaVisorImatge {
  id: string;
  ordre: number;
  visible: (api: ApiEditorImatge) => boolean;
  Component: ComponentType<{ api: ApiEditorImatge }>;
}

export interface DialegImatge {
  id: string;
  Component: ComponentType<{ api: ApiEditorImatge; onTanca: () => void; props?: Record<string, unknown> }>;
}

export interface EspaiTreballImatge {
  id: string;
  nom: string;
  panells: Partial<Record<PanellImatge["zona"], string[]>>;
}

/** Contribució d'una tasca als registres de l'editor. Un id repetit substitueix l'anterior. */
export interface PaquetEditorImatge {
  eines?: EinaImatge[];
  panells?: PanellImatge[];
  ordres?: OrdreImatge[];
  visor?: CapaVisorImatge[];
  dialegs?: DialegImatge[];
  espais?: EspaiTreballImatge[];
}
