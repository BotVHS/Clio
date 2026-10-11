/**
 * Altaveu v3 — REGISTRE D'EXTENSIONS DE L'EDICIÓ. Pur.
 *
 * Una funció que necessita desar dades pròpies a l'edició sense ampliar el
 * contracte (lib/altaveu/edicio.ts) les posa a `ext[clau]` de l'edició, d'un
 * clip o d'una pista, amb una clau amb prefix del paquet (`p3.camins`,
 * `p5.plantilla`…) i un esquema zod registrat aquí. `parseEdicio` les valida;
 * les claus desconegudes es rebutgen (així no s'hi cola qualsevol cosa).
 *
 * Afegir-ne una = exportar-la a lib/altaveu/extensions/<paquet>.ts.
 * NO importis ./edicio en temps d'execució.
 */

import type { z } from "zod";
import { EXTENSIONS_P1 } from "./extensions/p1";
import { EXTENSIONS_P2 } from "./extensions/p2";
import { EXTENSIONS_P3 } from "./extensions/p3";
import { EXTENSIONS_P4 } from "./extensions/p4";
import { EXTENSIONS_P5 } from "./extensions/p5";
import { EXTENSIONS_P6 } from "./extensions/p6";
import { EXTENSIONS_P7 } from "./extensions/p7";

export interface DefExtensio {
  /** `p<N>.<nom>` */
  clau: string;
  ambit: "edicio" | "clip" | "pista";
  esquema: z.ZodType;
  /** Si canvia el que es veu o se sent: entra a la clau de render (clauRender) */
  afectaRender: boolean;
}

const REGISTRE = new Map<string, DefExtensio>();
for (const d of [...EXTENSIONS_P1, ...EXTENSIONS_P2, ...EXTENSIONS_P3, ...EXTENSIONS_P4, ...EXTENSIONS_P5, ...EXTENSIONS_P6, ...EXTENSIONS_P7]) {
  if (!/^p[1-7]\.[a-z0-9-]+$/i.test(d.clau)) throw new Error(`Clau d'extensió no vàlida: ${d.clau}`);
  REGISTRE.set(`${d.ambit}:${d.clau}`, d);
}

export function defExtensio(ambit: DefExtensio["ambit"], clau: string): DefExtensio | undefined {
  return REGISTRE.get(`${ambit}:${clau}`);
}

/** Error (text) si la dada no és vàlida o la clau no és registrada; null si és vàlida. */
export function validaExtensio(ambit: DefExtensio["ambit"], clau: string, valor: unknown): string | null {
  const d = REGISTRE.get(`${ambit}:${clau}`);
  if (!d) return "clau d'extensió no registrada";
  const r = d.esquema.safeParse(valor);
  return r.success ? null : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
}

/** Subconjunt de `ext` de l'edició que afecta el render (per a clauRender), o undefined. */
export function extensionsQueAfectenRender(ext: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!ext) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ext)) if (REGISTRE.get(`edicio:${k}`)?.afectaRender) out[k] = v;
  return Object.keys(out).length ? out : undefined;
}
