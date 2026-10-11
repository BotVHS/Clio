/**
 * Efectes de la BIBLIOTECA (`bib:<id>`, P6) a la previsualització: cos
 * «altaveu-efecte» amb el preprocés comú; el render fa servir el mateix GLSL
 * amb altaveu-gl (o el filtre ffmpeg equivalent, p. ex. sèpia).
 */

import { entradaBiblioteca } from "@/lib/altaveu/cataleg/biblioteca";
import { preparaCos, valorsUniforms } from "@/lib/altaveu/biblioteca/glsl";
import type { EfecteGlslReg } from "../tipus";

export function resolEfecteBiblioteca(ref: string): EfecteGlslReg | null {
  const b = entradaBiblioteca(ref);
  if (!b || b.tipus !== "efecte" || b.convencio !== "altaveu-efecte") return null;
  return { id: ref, glsl: preparaCos(b), uniforms: (p) => valorsUniforms(b, p) };
}
