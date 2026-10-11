/**
 * Contribució del paquet P1 als registres de l'EDITOR (vegeu ../tipus.ts):
 * panells, pestanyes, ordres, eines, files, menú de clip, capes del visor i
 * diàlegs. Només el paquet P1 edita aquest fitxer.
 *
 * A1-A8 (edició per text), C11 (multicàmera), C12 (canvis de pla), D4 (sincronització).
 */

import { pistaPrincipal, type Clip } from "@/lib/altaveu/edicio";
import { CercaParaula } from "../../text/CercaParaula";
import { DialegMulticam } from "../../text/DialegMulticam";
import { DialegPlans } from "../../text/DialegPlans";
import { DialegSilencis } from "../../text/DialegSilencis";
import { EdicioPerText } from "../../text/EdicioPerText";
import { FilaAvisos } from "../../text/FilaAvisos";
import { CapaAngles, FilaAngles, ORDRES_ANGLES, PanellMulticam } from "../../text/Multicam";
import { MuntatgeCites } from "../../text/MuntatgeCites";
import { PanellCorreccions } from "../../text/PanellCorreccions";
import { exportaSubtitolsClip, importaFitxerSubtitols } from "../../text/subtitols-fitxer";
import { aLaPrincipal } from "../../text/ui-text";
import type { PaquetEditor } from "../tipus";

const esMedia = (c: Clip) => (c.tipus === "video" || c.tipus === "audio") && !!c.recursId;

export const PAQUET_EDITOR_P1: PaquetEditor = {
  pestanyes: [
    { id: "p1.text", nom: "Text", ordre: 15, Component: EdicioPerText, disponible: (c) => !!c.projecte.transcripcions && Object.keys(c.projecte.transcripcions).length > 0 },
    { id: "p1.cerca", nom: "Cerca", ordre: 25, Component: CercaParaula },
  ],
  panells: [
    {
      id: "p1.correccions",
      nom: "Correccions",
      ordre: 45,
      disponible: (s) => !s.multi && !s.transicio && (!s.clip ? s.e.subtitols.linies.some((l) => !!l.clipId) : esMedia(s.clip) && s.e.subtitols.linies.some((l) => l.clipId === s.clip!.id)),
      Component: PanellCorreccions,
    },
    { id: "p1.multicam", nom: "Multicàmera", ordre: 5, disponible: (s) => !s.multi && s.clip?.tipus === "multicam", Component: PanellMulticam },
  ],
  ordres: [
    ...ORDRES_ANGLES,
    { id: "p1.treu-silencis", nom: "Treu silencis…", grup: "Text", edita: true, executa: ({ c }) => c.dialegs.obre("p1.silencis") },
    { id: "p1.cites", nom: "Muntatge de cites…", grup: "Text", edita: true, disponible: ({ c }) => aLaPrincipal(c), executa: ({ c }) => c.dialegs.obre("p1.cites") },
    { id: "p1.multicam", nom: "Crea una multicàmera…", grup: "Edició", edita: true, disponible: ({ c }) => aLaPrincipal(c), executa: ({ c }) => c.dialegs.obre("p1.multicam") },
    { id: "p1.plans", nom: "Canvis de pla…", grup: "Edició", executa: ({ c }) => c.dialegs.obre("p1.plans", c.seleccio.length === 1 ? { clipId: c.seleccio[0] } : undefined) },
    { id: "p1.importa-subtitols", nom: "Importa subtítols (.srt, .vtt)…", grup: "Text", edita: true, executa: ({ c }) => void importaFitxerSubtitols(c, null, { desDelCapcal: true }) },
  ],
  files: [
    { id: "p1.angles", nom: "Angles", alcada: 18, posicio: "sota-principal", ordre: 20, visible: (c) => !!pistaPrincipal(c.e)?.clips.some((x) => x.tipus === "multicam"), Component: FilaAngles },
    { id: "p1.avisos", nom: "Avisos", alcada: 12, posicio: "sota-principal", ordre: 30, visible: (c) => !!c.e.transparencia?.avisos, Component: FilaAvisos },
  ],
  menuClip: [
    { id: "p1.importa-subtitols", nom: "Importa subtítols…", ordre: 610, disponible: (clip, c) => c.editable && esMedia(clip), executa: (clip, c) => void importaFitxerSubtitols(c, clip) },
    { id: "p1.exporta-srt", nom: "Exporta subtítols (.srt)", ordre: 611, disponible: (clip, c) => esMedia(clip) && c.e.subtitols.linies.some((l) => l.clipId === clip.id), executa: (clip, c) => exportaSubtitolsClip(c, clip, "srt") },
    { id: "p1.exporta-vtt", nom: "Exporta subtítols (.vtt)", ordre: 612, disponible: (clip, c) => esMedia(clip) && c.e.subtitols.linies.some((l) => l.clipId === clip.id), executa: (clip, c) => exportaSubtitolsClip(c, clip, "vtt") },
    { id: "p1.plans", nom: "Canvis de pla…", ordre: 620, disponible: (clip) => clip.tipus === "video" && !!clip.recursId, executa: (clip, c) => c.dialegs.obre("p1.plans", { clipId: clip.id }) },
    { id: "p1.multicam", nom: "Crea una multicàmera…", ordre: 630, disponible: (clip, c) => c.editable && clip.tipus === "video" && aLaPrincipal(c), executa: (_clip, c) => c.dialegs.obre("p1.multicam") },
  ],
  visor: [{ id: "p1.angles", ordre: 40, visible: (c) => !c.mobil && !!pistaPrincipal(c.e)?.clips.some((x) => x.tipus === "multicam"), Component: CapaAngles }],
  dialegs: [
    { id: "p1.silencis", Component: DialegSilencis },
    { id: "p1.cites", Component: MuntatgeCites },
    { id: "p1.multicam", Component: DialegMulticam },
    { id: "p1.plans", Component: DialegPlans },
  ],
};
