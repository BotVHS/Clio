/**
 * Contribució del paquet P5 als registres de l'EDITOR (vegeu ../tipus.ts):
 * panells, pestanyes, ordres, eines, files, menú de clip, capes del visor i
 * diàlegs. Només el paquet P5 edita aquest fitxer.
 *
 * - Pestanya «Gràfics» (substitueix la base i la conté): text i text ric,
 *   formes, dades, adhesius animats, premsa, documents i plantilles.
 * - Pestanya «Arxiu» (E5): Pexels / Pixabay (s'amaga si no hi ha clau).
 * - Inspector: «Estil ric» (textos), panell de la capa (formes, gràfics,
 *   adhesius, documents, targetes) i «Camps» (sense selecció, E4/E12).
 */

import { createElement } from "react";
import type { ClipCapa, ClipText } from "@/lib/altaveu/edicio";
import { CapaRecursos } from "../../grafics/CapaRecursos";
import { PanellCapa, teEditorCapa } from "../../grafics/PanellCapa";
import { PestanyaArxiu, arxiuDisponible } from "../../grafics/PestanyaArxiu";
import type { PaquetEditor } from "../tipus";
import { diferit } from "../diferit";

// Rendiment: carregats a demanda (no entren al tros inicial de l'editor)
const DialegDesaPlantilla = diferit(() => import("../../grafics/DialegDesaPlantilla").then((m) => m.DialegDesaPlantilla));
const PanellCamps = diferit(() => import("../../grafics/PanellCamps").then((m) => m.PanellCamps), { alcada: 60 });
const PanellTextRic = diferit(() => import("../../grafics/PanellTextRic").then((m) => m.PanellTextRic), { alcada: 80 });
const PestanyaGrafics = diferit(() => import("../../grafics/PestanyaGrafics").then((m) => m.PestanyaGrafics), { alcada: 200 });

export const PAQUET_EDITOR_P5: PaquetEditor = {
  pestanyes: [
    { id: "grafics", nom: "Gràfics", ordre: 30, Component: PestanyaGrafics },
    { id: "p5.arxiu", nom: "Arxiu", ordre: 15, Component: PestanyaArxiu, disponible: () => arxiuDisponible() },
  ],
  panells: [
    {
      id: "p5.text-ric",
      nom: "Estil ric",
      ordre: 15,
      disponible: (s) => !s.multi && !s.transicio && s.clip?.tipus === "text",
      Component: ({ sel }) => (sel.clip?.tipus === "text" ? createElement(PanellTextRic, { clip: sel.clip as ClipText }) : null),
    },
    {
      id: "p5.capa",
      nom: "Capa",
      ordre: 5,
      disponible: (s) => !s.multi && !s.transicio && s.clip?.tipus === "capa" && teEditorCapa(s.clip as ClipCapa),
      Component: ({ sel }) => (sel.clip?.tipus === "capa" ? createElement(PanellCapa, { key: (sel.clip as ClipCapa).capa, clip: sel.clip as ClipCapa }) : null),
    },
    {
      id: "p5.camps",
      nom: "Camps",
      ordre: 15,
      disponible: (s) => !s.clip && !s.multi && !s.transicio,
      Component: () => createElement(PanellCamps),
    },
  ],
  ordres: [
    {
      id: "p5.desa-plantilla",
      nom: "Desa com a plantilla…",
      grup: "Gràfics",
      executa: ({ c }) => c.dialegs.obre("p5.desa-plantilla"),
      disponible: ({ c }) => c.e.pistes.some((p) => p.clips.length > 0),
    },
    {
      id: "p5.camps",
      nom: "Camps de la plantilla",
      grup: "Gràfics",
      executa: ({ c }) => {
        c.selecciona([]);
        c.setPestanya("p5.camps");
      },
    },
  ],
  visor: [{ id: "p5.recursos", ordre: 0, visible: () => true, Component: CapaRecursos }],
  dialegs: [{ id: "p5.desa-plantilla", Component: DialegDesaPlantilla }],
};
