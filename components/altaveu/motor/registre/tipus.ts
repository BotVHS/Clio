/**
 * Altaveu v3 — tipus dels REGISTRES DEL MOTOR DE PREVISUALITZACIÓ (navegador,
 * WebGL2 + WebAudio). Contracte: docs/altaveu/v3-contracte.md §3.3.
 *
 * Ha de funcionar amb gràfiques integrades: shaders `mediump` quan es pugui,
 * passades mínimes, sense textures flotants obligatòries, i un `neutre` per
 * estalviar passades quan l'efecte no fa res.
 *
 * Afegir-ne una implementació = fitxer a components/altaveu/motor/registre/
 * <efectes|audio|transicions|capes>/<id>.ts(x) i afegir-lo a ./paquets/p<N>.ts.
 * El Compositor, el MotorAudio i la CapaGrafics NO s'han de tocar.
 */

import type { ClipCapa, ValorParam } from "@/lib/altaveu/edicio";
import type { ConstructorEfecteAudio } from "../audio-base";
import type { EfecteGlsl } from "../shaders/efectes";

/** Efecte visual: cos GLSL `vec4 efecte(vec2 uv)` (vegeu shaders/comuns.ts: GLSL_AUX) */
export interface EfecteGlslReg extends EfecteGlsl {
  /** EfecteId del catàleg o `bib:<id>` */
  id: string;
}

export interface TransicioGlslReg {
  id: string;
  /** cos GLSL: «altaveu» = `vec4 transicio(vec2 uv)` amb A, B, P (1→0); «gl-transitions» = `vec4 transition(vec2 uv)` */
  glsl: string;
  convencio: "altaveu" | "gl-transitions";
  /** uniforms a partir dels paràmetres de la transició (Transicio.params) */
  uniforms?: (p: Record<string, ValorParam>) => Record<string, number | number[]>;
}

export interface NodeAudioReg {
  id: string;
  crea: ConstructorEfecteAudio;
}

/**
 * Previsualització d'un tipus de capa (ClipCapa): pinta en un Canvas 2D de la
 * mida natural de la capa (× escala). El Compositor el puja com a textura i hi
 * aplica la transformació, els efectes i les màscares com a qualsevol capa.
 */
export interface CapaPreviewReg {
  /** = ClipCapa.capa */
  capa: string;
  pinta: (ctx: CanvasRenderingContext2D, clip: ClipCapa, o: { tRel: number; w: number; h: number; escala: number }) => void;
  /** Canvia amb el temps (es repinta a cada fotograma); si no, només quan canvien les props */
  dinamica?: (clip: ClipCapa) => boolean;
}

export interface PaquetMotor {
  efectes?: EfecteGlslReg[];
  transicions?: TransicioGlslReg[];
  resolTransicio?: Array<(ref: string) => TransicioGlslReg | null>;
  resolEfecte?: Array<(ref: string) => EfecteGlslReg | null>;
  audio?: NodeAudioReg[];
  capes?: CapaPreviewReg[];
}
