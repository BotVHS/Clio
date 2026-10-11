/**
 * Contribució del paquet P4 als registres de l'EDITOR (vegeu ../tipus.ts):
 * panells, pestanyes, ordres, eines, files, menú de clip, capes del visor i
 * diàlegs. Només el paquet P4 edita aquest fitxer.
 *
 *  - panells «audio» i «mescla»: SUBSTITUEIXEN els base (mateix id i ordre):
 *    EQ gràfic i efectes d'àudio, panoràmica, ritme, preses; mescla amb
 *    sonoritat, normalització per plataforma i fosos creuats;
 *  - diàleg «p4.mesclador» (faders, busos, vúmetres, LUFS);
 *  - fila «p4.volum» (corba de volum dibuixada del clip seleccionat);
 *  - ordres: mesclador (Ctrl+Alt+M), veu en off (Ctrl+Alt+R), treure
 *    marcadors de ritme.
 */

import type { ClipAudio, ClipVideo } from "@/lib/altaveu/edicio";
import { treuMarcadorsRitme } from "@/lib/altaveu/accions";
import { FILA_VOLUM } from "../../audio/FilaVolum";
import { pestanyesBase } from "../base/panells";
import type { PaquetEditor } from "../tipus";
import { diferit } from "../diferit";

// Rendiment: carregats a demanda (no entren al tros inicial de l'editor)
const PanellAudioV3 = diferit(() => import("../../audio/PanellAudio").then((m) => m.PanellAudioV3), { alcada: 160 });
const PanellMesclaV3 = diferit(() => import("../../audio/PanellMescla").then((m) => m.PanellMesclaV3), { alcada: 160 });
const Mesclador = diferit(() => import("../../audio/Mesclador").then((m) => m.Mesclador));

export const PAQUET_EDITOR_P4: PaquetEditor = {
  panells: [
    {
      id: "audio",
      nom: "Àudio",
      ordre: 0,
      disponible: (s) => pestanyesBase(s.clip, s.principal, s.multi, !!s.transicio).includes("audio"),
      Component: ({ sel }) => (sel.clip && (sel.clip.tipus === "video" || sel.clip.tipus === "audio") ? <PanellAudioV3 clip={sel.clip as ClipVideo | ClipAudio} /> : null),
    },
    {
      id: "mescla",
      nom: "Mescla",
      ordre: 0,
      disponible: (s) => pestanyesBase(s.clip, s.principal, s.multi, !!s.transicio).includes("mescla"),
      Component: () => <PanellMesclaV3 />,
    },
  ],
  dialegs: [{ id: "p4.mesclador", Component: ({ onTanca }) => <Mesclador onTanca={onTanca} /> }],
  files: [FILA_VOLUM],
  ordres: [
    { id: "p4.mesclador", nom: "Mesclador", grup: "Àudio", drecera: "mod+alt+m", executa: ({ c }) => c.dialegs.obre("p4.mesclador") },
    { id: "p4.veu-en-off", nom: "Grava veu en off", grup: "Àudio", drecera: "mod+alt+r", edita: true, executa: ({ c }) => c.obreGravacio() },
    {
      id: "p4.treu-ritme",
      nom: "Treu els marcadors de ritme",
      grup: "Àudio",
      edita: true,
      disponible: ({ c }) => c.e.marcadors.some((m) => m.tipus === "ritme"),
      executa: ({ c }) => c.ed.canvia("Treu els marcadors de ritme", (x) => treuMarcadorsRitme(x)),
    },
  ],
};
