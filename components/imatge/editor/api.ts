/**
 * Altaveu Imatge — API DE L'EDITOR que reben eines, panells, ordres, capes del
 * visor i diàlegs (docs/imatge/contracte.md §5.2). La implementa l'editor
 * (`EditorImatge.tsx`; la Fase 0.2 hi connecta el motor WebGL2). Contracte.
 */

import type { ColorDoc, Punt, Rect } from "@/lib/imatge/model/base";
import type { SessioEdicio } from "@/lib/imatge/sessio";

export interface VistaEditor {
  /** px de pantalla per px de document */
  escala: number;
  /** posició (px de pantalla) de l'origen del document dins del visor */
  desplacament: Punt;
  /** mida del visor (px CSS) */
  mida: { w: number; h: number };
  aDocument(p: Punt): Punt;
  aPantalla(p: Punt): Punt;
  setEscala(escala: number, centre?: Punt): void;
  setDesplacament(p: Punt): void;
  /** encaixa el document (o un rectangle) al visor */
  encaixa(r?: Rect): void;
  /** demana repintar (tot o una zona del document) */
  repinta(r?: Rect): void;
}

export interface ApiEditorImatge {
  sessio: SessioEdicio;
  /** l'usuari pot editar (permís, bloqueig G4, aprovació) */
  editable: boolean;
  projecte: { id: string; titol: string; revisio: number; espaiMunicipalId: string | null } | null;
  eina: string;
  setEina(id: string): void;
  /** opcions de l'eina (persistides per usuari) */
  opcionsEina<T = Record<string, unknown>>(id: string): T;
  setOpcionsEina(id: string, o: Record<string, unknown>): void;
  colors: { primer: ColorDoc; segon: ColorDoc };
  setColors(c: Partial<{ primer: ColorDoc; segon: ColorDoc }>): void;
  vista: VistaEditor;
  dialegs: { obre(id: string, props?: Record<string, unknown>): void; tanca(): void };
  /** missatge efímer (toast) */
  avis(text: string, tipus?: "info" | "error"): void;
  /** plataforma (per a les dreceres i els gestos) */
  mobil: boolean;
}
