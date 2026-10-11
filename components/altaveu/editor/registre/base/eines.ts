/**
 * Eines BASE de la línia de temps (v2), migrades al registre (contracte v3).
 * «tall» és l'exemple d'eina amb `clipPointerDown` propi; selecció, roll i
 * slip són gestos que la línia de temps ja implementa.
 */

import { Columns2, MousePointer2, MoveHorizontal, Scissors } from "lucide-react";
import { divideixClip } from "@/lib/altaveu/accions-edicio";
import type { EinaTimeline } from "../tipus";

export const EINES_BASE: EinaTimeline[] = [
  { id: "seleccio", nom: "Selecció", icona: MousePointer2, tecla: "V", ordre: 10 },
  {
    id: "tall",
    nom: "Talla",
    icona: Scissors,
    tecla: "B",
    ordre: 20,
    cursor: "cursor-crosshair",
    clipPointerDown: ({ c, ev, clip, t }) => {
      ev.stopPropagation();
      c.ed.canvia("Talla", (x) => divideixClip(x, clip.id, t).e);
      c.ed.tancaGrup();
      return true;
    },
  },
  { id: "roll", nom: "Roll", icona: Columns2, tecla: "N", ordre: 30 },
  { id: "slip", nom: "Slip", icona: MoveHorizontal, tecla: "Y", ordre: 40, cursor: "cursor-ew-resize" },
];
