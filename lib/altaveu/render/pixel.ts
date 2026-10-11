/**
 * Altaveu v3 — CAMÍ DE RENDER PER PÍXEL (contracte; implementació pendent: P6).
 *
 * Per a transicions i efectes de la biblioteca que no tenen equivalent ffmpeg
 * (ni expressió d'xfade), i per a capes que es dibuixen millor per programa
 * (Lottie, text ric), el servidor (CPU, sense GPU) pot generar fotogrames
 * RGBA en Node i codificar-los amb ffmpeg (`-f rawvideo -pix_fmt rgba`) en un
 * fitxer intermedi (mov qtrle amb alfa o mp4) que entra al graf com un
 * pre-render (./prerender.ts).
 *
 * Opcions per decidir (P6): port a JS de cada shader, intèrpret GLSL a CPU,
 * o renderer 2D (canvas de Node). Requisits: determinista (mateix resultat a
 * cada render), sense dependències natives que requereixin GPU, i amb límit de
 * cost (fotogrames × píxels) dins del pressupost de §9.4.
 */

import type { Fotograma } from "./registre/tipus";

export interface GeneradorFotogrames {
  w: number;
  h: number;
  fps: number;
  /** nombre de fotogrames */
  n: number;
  /** omple el fotograma i (RGBA no premultiplicat) */
  fotograma: (i: number, sortida: Fotograma) => void | Promise<void>;
}

export interface ResultatCodificacio {
  cami: string;
  durada: number;
  alfa: boolean;
}

/** Arguments d'ffmpeg per codificar fotogrames RGBA llegits de stdin (sense executar res). */
export function argsCodificaFotogrames(g: Pick<GeneradorFotogrames, "w" | "h" | "fps">, sortida: string, alfa: boolean): string[] {
  return [
    "-hide_banner",
    "-nostdin",
    "-loglevel",
    "error",
    "-y",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-s",
    `${g.w}x${g.h}`,
    "-r",
    String(g.fps),
    "-i",
    "pipe:0",
    ...(alfa ? ["-c:v", "qtrle", "-pix_fmt", "argb"] : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p"]),
    sortida,
  ];
}

/** Fotograma RGBA buit */
export function nouFotograma(w: number, h: number): Fotograma {
  return { w, h, dades: new Uint8ClampedArray(w * h * 4) };
}
