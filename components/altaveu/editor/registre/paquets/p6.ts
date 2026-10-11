/**
 * Contribució del paquet P6 als registres de l'EDITOR (vegeu ../tipus.ts):
 * panells, pestanyes, ordres, eines, files, menú de clip, capes del visor i
 * diàlegs. Només el paquet P6 edita aquest fitxer.
 *
 * P6: flux de treball (F1-F14) i biblioteca d'efectes i transicions.
 */

import { marcadorVei } from "@/lib/altaveu/accions/marcadors";
import { Minimapa } from "../../flux/Minimapa";
import { PanellBiblioteca, panellBibliotecaDisponible } from "../../flux/PanellBiblioteca";
import { desaPreferencies, preferencies } from "../../flux/preferencies";
import { CapaTram, SincronitzaRendiment, renderitzaTramOrdre } from "../../flux/TramRenderitzat";
import { DialegVersions, VersionsAuto } from "../../flux/Versions";
import type { PaquetEditor } from "../tipus";
import { diferit } from "../diferit";

// Rendiment: carregats a demanda (no entren al tros inicial de l'editor)
const DialegCredits = diferit(() => import("../../flux/Credits").then((m) => m.DialegCredits));
const DialegDreceresEditables = diferit(() => import("../../flux/Dreceres").then((m) => m.DialegDreceresEditables));
const DialegExportacioEspecial = diferit(() => import("../../flux/Exportacions").then((m) => m.DialegExportacioEspecial));
const DialegLots = diferit(() => import("../../flux/Exportacions").then((m) => m.DialegLots));
const GaleriaBiblioteca = diferit(() => import("../../flux/GaleriaBiblioteca").then((m) => m.GaleriaBiblioteca), { alcada: 200 });
const PestanyaMarcadors = diferit(() => import("../../flux/Marcadors").then((m) => m.PestanyaMarcadors), { alcada: 120 });
const DialegPaleta = diferit(() => import("../../flux/Paleta").then((m) => m.DialegPaleta));

export const PAQUET_EDITOR_P6: PaquetEditor = {
  pestanyes: [
    { id: "p6.biblioteca", nom: "Biblioteca", ordre: 55, Component: GaleriaBiblioteca },
    { id: "p6.marcadors", nom: "Marcadors", ordre: 70, Component: PestanyaMarcadors },
  ],
  panells: [{ id: "p6.biblioteca", nom: "Biblioteca", ordre: 90, disponible: panellBibliotecaDisponible, Component: PanellBiblioteca }],
  ordres: [
    // F9: paleta d'ordres (Ctrl+K; «Divideix» passa a Ctrl+Maj+K)
    { id: "p6.paleta", nom: "Paleta d'ordres", grup: "Altres", drecera: "mod+k", paleta: false, enCamps: true, executa: ({ c }) => c.dialegs.obre("p6.paleta") },
    // F4
    { id: "p6.dreceres", nom: "Personalitza les dreceres…", grup: "Altres", executa: ({ c }) => c.dialegs.obre("p6.dreceres") },
    { id: "p6.espais", nom: "Espais de treball…", grup: "Visualització", executa: ({ c }) => c.dialegs.obre("p6.dreceres", { pestanya: "espais" }) },
    // F3
    { id: "p6.versions", nom: "Versions del projecte…", grup: "Fitxer", drecera: "mod+alt+h", executa: ({ c }) => c.dialegs.obre("p6.versions") },
    // F6
    {
      id: "p6.marcador-seguent",
      nom: "Ves al marcador següent",
      grup: "Reproducció",
      drecera: "shift+m",
      executa: ({ c }) => {
        const m = marcadorVei(c.e, c.rep.t, 1);
        if (m) c.rep.seek(m.t);
      },
    },
    {
      id: "p6.marcador-anterior",
      nom: "Ves al marcador anterior",
      grup: "Reproducció",
      drecera: "alt+m",
      executa: ({ c }) => {
        const m = marcadorVei(c.e, c.rep.t, -1);
        if (m) c.rep.seek(m.t);
      },
    },
    // F2: reproducció enrere (fotogrames exactes amb WebCodecs quan n'hi ha)
    {
      id: "p6.enrere",
      nom: "Reprodueix enrere",
      grup: "Reproducció",
      drecera: "shift+j",
      executa: ({ c }) => {
        const r = c.rep.estatActual;
        c.rep.setRate(r.reproduint && r.rate < 0 ? Math.max(-4, r.rate * 2) : -1);
        if (!r.reproduint) c.rep.reprodueix();
      },
    },
    // F10-F12
    { id: "p6.lots", nom: "Exporta per lots…", grup: "Fitxer", executa: ({ c }) => c.dialegs.obre("p6.lots") },
    { id: "p6.especials", nom: "Exporta fotograma, GIF o clip mut…", grup: "Fitxer", drecera: "mod+shift+e", executa: ({ c }) => c.dialegs.obre("p6.especials") },
    { id: "p6.png", nom: "Exporta el fotograma actual (PNG)", grup: "Fitxer", executa: ({ c }) => c.dialegs.obre("p6.especials", { tipus: "png" }) },
    { id: "p6.gif", nom: "Exporta un GIF…", grup: "Fitxer", executa: ({ c }) => c.dialegs.obre("p6.especials", { tipus: "gif" }) },
    { id: "p6.edl", nom: "Exporta EDL (CMX3600)…", grup: "Fitxer", executa: ({ c }) => c.dialegs.obre("p6.especials", { tipus: "edl" }) },
    { id: "p6.fcpxml", nom: "Exporta FCPXML…", grup: "Fitxer", executa: ({ c }) => c.dialegs.obre("p6.especials", { tipus: "fcpxml" }) },
    // F13-F14
    {
      id: "p6.mode-rendiment",
      nom: "Mode rendiment (proxys lleugers i efectes simplificats)",
      grup: "Visualització",
      drecera: "mod+alt+p",
      executa: ({ c }) => {
        const v = !preferencies().modeRendiment;
        desaPreferencies({ modeRendiment: v });
        c.avisa(v ? "Mode rendiment activat (els vídeos nous es carreguen en 360p)" : "Mode rendiment desactivat");
      },
    },
    { id: "p6.renderitza-tram", nom: "Renderitza el tram al servidor (selecció o 5 s)", grup: "Visualització", drecera: "alt+r", executa: (ctx) => void renderitzaTramOrdre(ctx) },
    { id: "p6.credits", nom: "Crèdits de la biblioteca", grup: "Altres", executa: ({ c }) => c.dialegs.obre("p6.credits") },
  ],
  files: [{ id: "minimapa", nom: "Mapa", alcada: 18, posicio: "dalt", ordre: 0, visible: (c) => !c.mobil, Component: Minimapa }],
  menuClip: [
    {
      id: "p6.tram",
      nom: "Renderitza aquest tram al servidor",
      ordre: 80,
      disponible: (clip) => clip.tipus !== "audio",
      executa: (clip, c, ops) => {
        c.selecciona([clip.id]);
        void renderitzaTramOrdre({ c: { ...c, seleccio: [clip.id] }, ops });
      },
    },
  ],
  visor: [
    { id: "p6.tram", ordre: 80, visible: () => true, Component: CapaTram },
    { id: "p6.versions-auto", ordre: 99, visible: (c) => c.editable, Component: VersionsAuto },
    { id: "p6.rendiment", ordre: 99, visible: () => true, Component: SincronitzaRendiment },
  ],
  dialegs: [
    { id: "p6.paleta", Component: DialegPaleta },
    { id: "p6.dreceres", Component: DialegDreceresEditables },
    { id: "p6.versions", Component: DialegVersions },
    { id: "p6.lots", Component: DialegLots },
    { id: "p6.especials", Component: DialegExportacioEspecial },
    { id: "p6.credits", Component: DialegCredits },
  ],
};
