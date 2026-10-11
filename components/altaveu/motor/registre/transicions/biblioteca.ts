/**
 * Transicions de la BIBLIOTECA (`bib:<id>`, v3) a la previsualització: el GLSL
 * de l'entrada es compila amb el preprocés comú (lib/altaveu/biblioteca/glsl.ts:
 * uniforms int/bool/vectors), el MATEIX cos que executa altaveu-gl al render.
 * Els paràmetres es passen com a uniforms (sempre tots, amb el per defecte).
 */

import { defTransicio } from "@/lib/altaveu/cataleg";
import { adaptaGlTransitions, preparaCos, valorsUniforms } from "@/lib/altaveu/biblioteca/glsl";
import type { TransicioGlslReg } from "../tipus";

export function resolTransicioBiblioteca(ref: string): TransicioGlslReg | null {
  const b = defTransicio(ref)?.biblioteca;
  if (!b || b.tipus !== "transicio") return null;
  return {
    id: ref,
    // gl-transitions s'adapta a la convenció d'Altaveu sense macros (vegeu adaptaGlTransitions)
    glsl: b.convencio === "gl-transitions" ? adaptaGlTransitions(preparaCos(b)) : preparaCos(b),
    convencio: "altaveu",
    uniforms: (p) => valorsUniforms(b, p),
  };
}
