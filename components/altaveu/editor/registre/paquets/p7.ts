/**
 * Contribució del paquet P7 als registres de l'EDITOR (vegeu ../tipus.ts):
 * panells, pestanyes, ordres, eines, files, menú de clip, capes del visor i
 * diàlegs. Només el paquet P7 edita aquest fitxer.
 *
 * G1 comentaris: panell «Comentaris», fila «Comentaris» (marques al temps),
 * capa del visor, ordre «c» (comenta al capçal) i «shift+c» (tram).
 * G2 revisió: panell «Revisió» (estat, enviar, aprovar, historial).
 * G4 el bloqueig és a EditorAltaveu (editable) + colaboracio/FranjaBloqueig.
 */

import { CapaComentaris, FilaComentaris, filaComentarisVisible } from "../../colaboracio/MarquesComentaris";
import { PANELL_COMENTARIS, PANELL_REVISIO, estatColabActual, posaEstatColab } from "../../colaboracio/estat";
import type { PaquetEditor, SeleccioInspector } from "../tipus";
import { diferit } from "../diferit";

// Rendiment: carregats a demanda (no entren al tros inicial de l'editor)
const DialegComenta = diferit(() => import("../../colaboracio/DialegComenta").then((m) => m.DialegComenta));
const PanellComentaris = diferit(() => import("../../colaboracio/PanellComentaris").then((m) => m.PanellComentaris), { alcada: 80 });
const PanellRevisio = diferit(() => import("../../colaboracio/PanellRevisio").then((m) => m.PanellRevisio), { alcada: 80 });

const senseSeleccio = (s: SeleccioInspector) => !s.clip && !s.multi && !s.transicio;

export const PAQUET_EDITOR_P7: PaquetEditor = {
  panells: [
    { id: PANELL_COMENTARIS, nom: "Comentaris", ordre: 60, disponible: senseSeleccio, Component: PanellComentaris },
    { id: PANELL_REVISIO, nom: "Revisió", ordre: 70, disponible: senseSeleccio, Component: PanellRevisio },
  ],
  files: [{ id: "p7.comentaris", nom: "Comentaris", alcada: 16, posicio: "dalt", ordre: 20, visible: filaComentarisVisible, Component: FilaComentaris }],
  visor: [{ id: "p7.comentaris", ordre: 80, visible: (c) => c.dades.mode === "api", Component: CapaComentaris }],
  dialegs: [{ id: "p7.comenta", Component: DialegComenta }],
  ordres: [
    {
      id: "p7.comenta",
      nom: "Comenta al capçal",
      grup: "Col·laboració",
      drecera: "c",
      disponible: ({ c }) => c.dades.mode === "api",
      executa: ({ c }) => {
        c.rep.pausa();
        c.dialegs.obre("p7.comenta");
      },
    },
    {
      id: "p7.tram",
      nom: "Comentari amb tram: marca l'inici al capçal",
      grup: "Col·laboració",
      drecera: "shift+c",
      disponible: ({ c }) => c.dades.mode === "api",
      executa: ({ c }) => {
        const rangInici = estatColabActual().rangInici == null ? c.rep.t : null;
        posaEstatColab({ rangInici });
        c.avisa(rangInici == null ? "Tram desfet" : "Inici del tram marcat: ves al final i prem C");
      },
    },
    {
      id: "p7.comentaris",
      nom: "Mostra els comentaris",
      grup: "Col·laboració",
      executa: ({ c }) => {
        c.selecciona([]);
        c.setPestanya(PANELL_COMENTARIS);
      },
    },
    {
      id: "p7.revisio",
      nom: "Mostra la revisió i l'aprovació",
      grup: "Col·laboració",
      executa: ({ c }) => {
        c.selecciona([]);
        c.setPestanya(PANELL_REVISIO);
      },
    },
  ],
};
