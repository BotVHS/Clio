/**
 * Revers (C2) al render: el registre de clips RECLAMA els clips de vídeo i
 * d'àudio amb `revers` (sense rampa: aquests els fa ./rampa.ts) i els
 * pre-renderitza per trossos amb `reverse`/`areverse` (./retemps.ts), amb la
 * velocitat constant del clip i memòria cau. Limitat a REVERS_MAX_TRAM s de
 * material. Propietari: P3.
 */

import type { ImplClipRender } from "../tipus";
import { prerenderTramClip } from "./rampa";

export const clipRevers: ImplClipRender = {
  id: "revers",
  tipus: "video",
  reclama: (c) => (c.tipus === "video" || c.tipus === "audio") && !!c.revers && !(c.rampa && c.rampa.length >= 2) && !!c.recursId,
  mode: "prerender",
  prerender: prerenderTramClip,
  cost: () => 1,
};
