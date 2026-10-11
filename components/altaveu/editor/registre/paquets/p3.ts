/**
 * Contribució del paquet P3 als registres de l'EDITOR (vegeu ../tipus.ts):
 * panells, pestanyes, ordres, eines, files, menú de clip, capes del visor i
 * diàlegs. Només el paquet P3 edita aquest fitxer.
 */

import { alternaRevers } from "@/lib/altaveu/accions/muntatge";
import type { PaquetEditor } from "../tipus";
import { desenllacaSeleccionats, desniaSeleccionat, niaSeleccionats, obreSequencia, separaAudioSeleccionat } from "../../muntatge/accions";
import { CAPA_CAMI } from "../../muntatge/CamiMoviment";
import { PANELL_CORBES } from "../../muntatge/EditorEasing";
import { EINES_P3 } from "../../muntatge/eines";
import { ORDRES_P3 } from "../../muntatge/ordres";
import { PANELL_VELOCITAT } from "../../muntatge/PanellVelocitat";
import { DIALEG_CONGELA_ZOOM, DIALEG_PANTALLA_DIVIDIDA, PESTANYA_MUNTATGE } from "../../muntatge/PestanyaMuntatge";
import { CAPA_SELECCIO_GRUP } from "../../muntatge/SeleccioGrup";
import { CAPA_SEGUIMENT, PANELL_SEGUIMENT } from "../../muntatge/Seguiment";
import { DIALEG_EXPORTA_SEQUENCIA, FILA_PESTANYES_SEQUENCIA, PESTANYA_SEQUENCIES } from "../../muntatge/Sequencies";

export const PAQUET_EDITOR_P3: PaquetEditor = {
  panells: [PANELL_VELOCITAT, PANELL_CORBES, PANELL_SEGUIMENT],
  pestanyes: [PESTANYA_SEQUENCIES, PESTANYA_MUNTATGE],
  ordres: ORDRES_P3,
  eines: EINES_P3,
  files: [FILA_PESTANYES_SEQUENCIA],
  visor: [CAPA_CAMI, CAPA_SEGUIMENT, CAPA_SELECCIO_GRUP],
  dialegs: [DIALEG_EXPORTA_SEQUENCIA, DIALEG_CONGELA_ZOOM, DIALEG_PANTALLA_DIVIDIDA],
  menuClip: [
    { id: "p3.velocitat", nom: "Velocitat i revers…", ordre: 300, disponible: (cl) => cl.tipus === "video" || cl.tipus === "audio" || cl.tipus === "sequencia", executa: (_cl, c) => c.setPestanya("p3.velocitat") },
    { id: "p3.revers", nom: "Reprodueix al revés", ordre: 301, disponible: (cl) => cl.tipus === "video" || cl.tipus === "audio" || cl.tipus === "sequencia", executa: (cl, c) => c.ed.canvia("Revers", (x) => alternaRevers(x, cl.id)) },
    { id: "p3.obre-niada", nom: "Obre la seqüència niada", ordre: 310, disponible: (cl) => cl.tipus === "sequencia", executa: (cl, c) => cl.tipus === "sequencia" && obreSequencia(c, cl.sequenciaId) },
    { id: "p3.nia", nom: "Nia en una seqüència", ordre: 311, disponible: () => true, executa: (_cl, c) => niaSeleccionats(c) },
    { id: "p3.desnia", nom: "Desnia", ordre: 312, disponible: (cl) => cl.tipus === "sequencia", executa: (_cl, c) => desniaSeleccionat(c) },
    { id: "p3.separa-audio", nom: "Separa l'àudio", ordre: 320, disponible: (cl) => cl.tipus === "video" && !cl.audio.silenciat, executa: (_cl, c) => separaAudioSeleccionat(c) },
    { id: "p3.desenllaca", nom: "Desenllaça", ordre: 321, disponible: (cl) => !!cl.grupId, executa: (_cl, c) => desenllacaSeleccionats(c) },
    { id: "p3.congela-zoom", nom: "Congela amb zoom…", ordre: 330, disponible: (cl) => cl.tipus === "video", executa: (_cl, c) => c.dialegs.obre("p3.congela-zoom") },
  ],
};
