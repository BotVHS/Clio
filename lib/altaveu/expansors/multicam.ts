/**
 * Expansor «multicam» (C11): cada ClipMulticam passa a ser un ClipVideo de
 * l'angle actiu (recurs de l'angle, entrada/sortida desplaçades per l'offset
 * de l'angle). Conserva l'id del clip. Propietari: P1.
 *
 * Àudio mestre: si la multicàmera té un angle amb `audioMestre` i el tram
 * mostra un altre angle, el vídeo queda mut i el so ve de l'angle mestre (un
 * ClipAudio `<id>~am` a una pista d'àudio generada), perquè els talls de
 * càmera no facin salts de so.
 */

import { trobaSequencia, type Clip, type ClipAudio, type ClipMulticam, type ClipVideo, type Edicio, type Pista, type PistaAudio } from "../edicio";
import type { Expansor } from "./tipus";

const r3 = (x: number) => Math.round(x * 1000) / 1000;

export function resolClipMulticam(e: Edicio, c: ClipMulticam): ClipVideo | null {
  const q = trobaSequencia(e, c.sequenciaId);
  const angle = q?.angles?.find((a) => a.id === c.angle) ?? q?.angles?.[0];
  if (!angle) return null;
  const { tipus: _t, sequenciaId: _s, angle: _a, ...resta } = c;
  void _t;
  void _s;
  void _a;
  return { ...resta, tipus: "video", recursId: angle.recursId, entrada: r3(c.entrada + angle.offset), sortida: r3(c.sortida + angle.offset) };
}

/** Clip d'àudio de l'angle mestre per a un tram que mostra un altre angle (o null) */
export function audioMestreDe(e: Edicio, c: ClipMulticam): ClipAudio | null {
  const q = trobaSequencia(e, c.sequenciaId);
  const mestre = q?.angles?.find((a) => a.audioMestre);
  const actiu = q?.angles?.find((a) => a.id === c.angle) ?? q?.angles?.[0];
  if (!mestre || !actiu || mestre.id === actiu.id || c.audio.silenciat) return null;
  return {
    id: `${c.id}~am`,
    tipus: "audio",
    inici: c.inici,
    recursId: mestre.recursId,
    entrada: r3(c.entrada + mestre.offset),
    sortida: r3(c.sortida + mestre.offset),
    velocitat: c.velocitat,
    ...(c.rampa ? { rampa: c.rampa } : {}),
    ...(c.revers ? { revers: c.revers } : {}),
    ...(c.keyframes?.volum ? { keyframes: { volum: c.keyframes.volum } } : {}),
    audio: { ...c.audio, rol: "veu" },
  };
}

function expandeixPistes(e: Edicio, pistes: Pista[]): Pista[] | null {
  let canvi = false;
  const audios: ClipAudio[] = [];
  const out = pistes.map((p) => {
    if (p.tipus !== "video" || !p.clips.some((c) => c.tipus === "multicam")) return p;
    canvi = true;
    return {
      ...p,
      clips: p.clips.map((c) => {
        if (c.tipus !== "multicam") return c;
        const v = resolClipMulticam(e, c);
        if (!v) return c;
        const a = p.silenciada ? null : audioMestreDe(e, c);
        if (!a) return v;
        audios.push(a);
        return { ...v, audio: { ...v.audio, silenciat: true } };
      }),
    } as Pista;
  });
  if (!canvi) return null;
  if (audios.length) {
    const pista: PistaAudio = { id: "p1-multicam-audio", nom: "Multicàmera", tipus: "audio", rol: "veu", volum: 0, clips: audios.sort((x, y) => x.inici - y.inici) };
    out.push(pista);
  }
  return out;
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
