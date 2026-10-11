/**
 * Contribució del paquet P8 (manipulació directa al visor) als registres de
 * l'EDITOR (vegeu ../tipus.ts): capa del visor amb la caixa de selecció, les
 * nanses, la imantació, les fletxes i la pinça (components/altaveu/editor/visor/transformacio)
 * i la pestanya «Disposició» de l'inspector amb els camps numèrics equivalents.
 * Només el paquet P8 edita aquest fitxer.
 */

import type { CapaVisor, PanellInspector, PaquetEditor } from "../tipus";
import { diferit } from "../diferit";

const CAPA_TRANSFORMA: CapaVisor = {
  id: "p8.transforma",
  // Per sota de les capes amb eines pròpies (camí 30, màscares 40, seguiment 40, comentaris 80)
  ordre: 10,
  visible: (c) => c.editable,
  Component: diferit(() => import("../../visor/transformacio/CapaTransformacio").then((m) => m.CapaTransformacio)),
};

const PANELL_DISPOSICIO: PanellInspector = {
  id: "p8.disposicio",
  nom: "Disposició",
  ordre: 15,
  disponible: (s) => !s.multi && !s.transicio && (!s.clip || !["audio", "color", "ajust"].includes(s.clip.tipus)),
  Component: diferit(() => import("../../visor/transformacio/PanellDisposicio").then((m) => m.PanellDisposicio), { alcada: 160 }),
};

export const PAQUET_EDITOR_P8: PaquetEditor = {
  panells: [PANELL_DISPOSICIO],
  visor: [CAPA_TRANSFORMA],
};
