/**
 * Expansor «multicam» (C11): cada ClipMulticam passa a ser un ClipVideo de
 * l'angle actiu (recurs de l'angle, entrada/sortida desplaçades per l'offset
 * de l'angle). Conserva l'id del clip. Propietari: P1.
 */

import { trobaSequencia, type Clip, type ClipMulticam, type ClipVideo, type Edicio, type Pista } from "../edicio";
import type { Expansor } from "./tipus";

export function resolClipMulticam(e: Edicio, c: ClipMulticam): ClipVideo | null {
  const q = trobaSequencia(e, c.sequenciaId);
  const angle = q?.angles?.find((a) => a.id === c.angle) ?? q?.angles?.[0];
  if (!angle) return null;
  const { tipus: _t, sequenciaId: _s, angle: _a, ...resta } = c;
  void _t;
  void _s;
  void _a;
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  return { ...resta, tipus: "video", recursId: angle.recursId, entrada: r3(c.entrada + angle.offset), sortida: r3(c.sortida + angle.offset) };
}

function expandeixPistes(e: Edicio, pistes: Pista[]): Pista[] | null {
  let canvi = false;
  const out = pistes.map((p) => {
    if (p.tipus !== "video" || !p.clips.some((c) => c.tipus === "multicam")) return p;
    canvi = true;
    return { ...p, clips: p.clips.map((c) => (c.tipus === "multicam" ? resolClipMulticam(e, c) ?? c : c)) } as Pista;
  });
  return canvi ? out : null;
}

export const expansorMulticam: Expansor = {
  id: "multicam",
  ambits: ["render", "previsualitzacio"],
  ordre: 10,
  aplica: (e) => {
    const pistes = expandeixPistes(e, e.pistes);
    return pistes ? { ...e, pistes: pistes as Edicio["pistes"] } : e;
  },
};

export type { Clip };
