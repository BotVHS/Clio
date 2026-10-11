/**
 * Contribució del paquet P3 als registres de l'EDITOR (vegeu ../tipus.ts):
 * panells, pestanyes, ordres, eines, files, menú de clip, capes del visor i
 * diàlegs. Només el paquet P3 edita aquest fitxer.
 */

import { alternaRevers } from "@/lib/altaveu/accions/muntatge";
import type { PaquetEditor } from "../tipus";
import { desenllacaSeleccionats, desniaSeleccionat, niaSeleccionats, obreSequencia, separaAudioSeleccionat } from "../../muntatge/accions";
import { CAPA_CAMI } from "../../muntatge/CamiMoviment";
import { EINES_P3 } from "../../muntatge/eines";
import { estatMuntatge } from "../../muntatge/estat";
import { ORDRES_P3 } from "../../muntatge/ordres";
import { CAPA_SELECCIO_GRUP } from "../../muntatge/SeleccioGrup";
import type { CapaVisor, DialegReg, FilaTimeline, PanellInspector, PestanyaEsquerra } from "../tipus";
import { diferit } from "../diferit";

// ─── Entrades del registre amb components carregats a demanda ────────────────
// Rendiment (docs/altaveu/rendiment.md): les metadades (id, ordre, disponibilitat)
// són aquí i els components de muntatge només es baixen quan es fan servir.

const PANELL_VELOCITAT: PanellInspector = {
  id: "p3.velocitat",
  nom: "Velocitat",
  ordre: 25,
  disponible: (s) => !s.multi && !!s.clip && (s.clip.tipus === "video" || s.clip.tipus === "audio" || s.clip.tipus === "sequencia"),
  Component: diferit(() => import("../../muntatge/PanellVelocitat").then((m) => m.PanellVelocitat), { alcada: 160 }),
};

const PANELL_CORBES: PanellInspector = {
  id: "p3.corbes",
  nom: "Corbes",
  ordre: 65,
  disponible: (s) => !s.multi && !!s.clip && !!s.clip.keyframes && Object.values(s.clip.keyframes).some((l) => l.length >= 2),
  Component: diferit(() => import("../../muntatge/EditorEasing").then((m) => m.PanellCorbes), { alcada: 160 }),
};

const PESTANYA_MUNTATGE: PestanyaEsquerra = { id: "p3.muntatge", nom: "Muntatge", ordre: 75, Component: diferit(() => import("../../muntatge/PestanyaMuntatge").then((m) => m.PestanyaMuntatge), { alcada: 200 }) };
const DIALEG_CONGELA_ZOOM: DialegReg = { id: "p3.congela-zoom", Component: diferit(() => import("../../muntatge/PestanyaMuntatge").then((m) => m.DialegCongelaZoom)) };
const DIALEG_PANTALLA_DIVIDIDA: DialegReg = { id: "p3.pantalla-dividida", Component: diferit(() => import("../../muntatge/PestanyaMuntatge").then((m) => m.DialegPantallaDividida)) };

const CAPA_SEGUIMENT: CapaVisor = {
  id: "p3.seguiment",
  ordre: 40,
  visible: () => !!estatMuntatge().seguimentActiu,
  Component: diferit(() => import("../../muntatge/Seguiment").then((m) => m.CapaSeguiment)),
};

const PANELL_SEGUIMENT: PanellInspector = {
  id: "p3.seguiment",
  nom: "Seguiment",
  ordre: 75,
  disponible: (s) => !s.multi && !!s.clip && s.clip.tipus !== "audio",
  Component: diferit(() => import("../../muntatge/Seguiment").then((m) => m.PanellSeguiment), { alcada: 120 }),
};

const PESTANYA_SEQUENCIES: PestanyaEsquerra = {
  id: "p3.sequencies",
  nom: "Seqüències",
  ordre: 70,
  Component: diferit(() => import("../../muntatge/Sequencies").then((m) => m.PestanyaSequencies), { alcada: 200 }),
};

const FILA_PESTANYES_SEQUENCIA: FilaTimeline = {
  id: "p3.pestanyes-sequencia",
  nom: "Seqüències",
  alcada: 24,
  posicio: "dalt",
  ordre: 5,
  visible: (c) => (c.edicioCompleta.sequencies?.length ?? 0) > 0,
  Component: diferit(() => import("../../muntatge/Sequencies").then((m) => m.FilaPestanyes)),
};

const DIALEG_EXPORTA_SEQUENCIA: DialegReg = { id: "p3.exporta-sequencia", Component: diferit(() => import("../../muntatge/Sequencies").then((m) => m.DialegExportaSequencia)) };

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
