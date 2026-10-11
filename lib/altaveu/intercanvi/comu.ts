/**
 * Altaveu v3 (F12, P6) — utilitats comunes de l'intercanvi amb altres editors
 * (EDL CMX3600, FCPXML). Pur.
 */

import { pistaPrincipal, type Clip, type ClipAudio, type ClipImatge, type ClipVideo, type Edicio, type Pista } from "../edicio";
import { duradaClip } from "../temps";

export interface RecursIntercanvi {
  id: string;
  nom: string;
  tipus: "VIDEO" | "AUDIO" | "IMATGE";
  durada: number | null;
  amplada?: number | null;
  alcada?: number | null;
  teAudio?: boolean;
  /** nom de fitxer suggerit (sense camí) */
  fitxer?: string;
}

export interface EntradaIntercanvi {
  edicio: Edicio;
  recursos: Map<string, RecursIntercanvi>;
  titol: string;
  amplada: number;
  alcada: number;
}

export type ClipMediaIntercanvi = ClipVideo | ClipAudio | ClipImatge;

export function esMedia(c: Clip): c is ClipMediaIntercanvi {
  return (c.tipus === "video" || c.tipus === "audio" || c.tipus === "imatge") && !!c.recursId;
}

/** Fotogrames enters a fps */
export function fotogrames(t: number, fps: number): number {
  return Math.max(0, Math.round(t * fps));
}

/** HH:MM:SS:FF (non-drop frame) */
export function timecode(t: number, fps: number): string {
  const f = fotogrames(t, fps);
  const ff = f % fps;
  const s = Math.floor(f / fps);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}:${p(ff)}`;
}

/** Tram del recurs [entrada, sortida] d'un clip (imatges: 0 → durada) */
export function tramRecurs(c: ClipMediaIntercanvi): { de: number; a: number; velocitat: number } {
  if (c.tipus === "imatge") return { de: 0, a: c.durada, velocitat: 1 };
  return { de: c.entrada, a: c.sortida, velocitat: c.velocitat || 1 };
}

export { duradaClip, pistaPrincipal };
export type { Pista };

/** Nom de bobina (CMX3600: ≤ 8 caràcters alfanumèrics) */
export function bobina(nom: string, i: number): string {
  const base = nom
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase()
    .slice(0, 5);
  return `${base || "R"}${String(i).padStart(3, "0")}`.slice(0, 8);
}

/** Escapa per a XML */
export function xml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
