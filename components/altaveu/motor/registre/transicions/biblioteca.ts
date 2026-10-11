/**
 * Transicions de la BIBLIOTECA (`bib:<id>`, v3) a la previsualització: el GLSL
 * de l'entrada es compila tal qual amb la seva convenció (gl-transitions o
 * Altaveu). Els paràmetres numèrics es passen com a uniforms del mateix nom.
 */

import { defTransicio } from "@/lib/altaveu/cataleg";
import type { TransicioGlslReg } from "../tipus";

export function resolTransicioBiblioteca(ref: string): TransicioGlslReg | null {
  const b = defTransicio(ref)?.biblioteca;
  if (!b || b.tipus !== "transicio") return null;
  return {
    id: ref,
    glsl: b.glsl,
    convencio: b.convencio === "gl-transitions" ? "gl-transitions" : "altaveu",
    uniforms: (p) => {
      const out: Record<string, number> = {};
      for (const u of b.uniforms) {
        const v = p[u.id] ?? u.defecte;
        if (typeof v === "number") out[u.id] = v;
        else if (typeof v === "boolean") out[u.id] = v ? 1 : 0;
      }
      return out;
    },
  };
}
