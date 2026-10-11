/**
 * Contribució del paquet P2 als registres de l'EDITOR (vegeu ../tipus.ts):
 * panells, pestanyes, ordres, eines, files, menú de clip, capes del visor i
 * diàlegs. Només el paquet P2 edita aquest fitxer.
 */

import { EditorMascara } from "../../color/EditorMascara";
import { MENU_P2, ORDRES_P2 } from "../../color/ordres";
import { PanellColor, teColor } from "../../color/PanellColor";
import { Scopes } from "../../color/Scopes";
import { SincronitzaColor } from "../../color/Sincronitza";
import type { PaquetEditor } from "../tipus";

export const PAQUET_EDITOR_P2: PaquetEditor = {
  // B1-B12: pestanya «Color» (després de «Efectes»: 25)
  panells: [{ id: "p2.color", nom: "Color", ordre: 25, disponible: (s) => !s.multi && !s.transicio && teColor(s.clip), Component: PanellColor }],
  ordres: ORDRES_P2,
  menuClip: MENU_P2,
  visor: [
    { id: "p2.sincronitza", ordre: 0, visible: () => true, Component: SincronitzaColor },
    { id: "p2.mascara", ordre: 40, visible: () => true, Component: EditorMascara },
    { id: "p2.scopes", ordre: 90, visible: () => true, Component: Scopes },
  ],
};
