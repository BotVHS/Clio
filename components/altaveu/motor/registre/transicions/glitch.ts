/**
 * Glitch a la previsualització (P6): el MATEIX shader que el render GL
 * (lib/altaveu/render/registre/transicions/gl.ts: GLSL_GLITCH, convenció
 * gl-transitions) i que l'expressió custom del catàleg. Substitueix el port
 * base v2, que tenia el progrés invertit (començava per B).
 */

import { GLSL_GLITCH_PREVIEW } from "@/lib/altaveu/biblioteca/glitch";
import { adaptaGlTransitions } from "@/lib/altaveu/biblioteca/glsl";
import type { TransicioGlslReg } from "../tipus";

export const transicioGlitch: TransicioGlslReg = { id: "glitch", glsl: adaptaGlTransitions(GLSL_GLITCH_PREVIEW), convencio: "altaveu" };
