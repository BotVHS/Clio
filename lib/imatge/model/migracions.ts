/**
 * Altaveu Imatge — migracions de versió del document (docs/imatge/contracte.md §2.9).
 *
 * Regla: `parseDocument` accepta qualsevol versió coneguda i SEMPRE retorna la
 * vigent (`DOCUMENT_VERSIO`). Cada migració és pura i sense pèrdua; un document
 * d'una versió FUTURA es rebutja (un client antic no ha de desar el que no entén).
 * Per pujar de versió: afegir `MIGRACIONS[n] = (doc vN) => doc vN+1`, pujar
 * `DOCUMENT_VERSIO` a base.ts i un test de la migració (coordinació).
 *
 * v0 («pla»): el format d'intercanvi simple (MCP, clients externs i importadors
 * senzills): capes en una llista plana amb `pare` en lloc de `fills`, sense
 * diccionari. Es converteix a l'estructura normalitzada v1.
 */

import { DOCUMENT_VERSIO } from "./base";

export class ErrorVersio extends Error {
  constructor(
    readonly codi: "VERSIO_FUTURA" | "VERSIO_DESCONEGUDA",
    readonly versio: unknown,
  ) {
    super(codi === "VERSIO_FUTURA" ? `Document de la versió ${String(versio)}: actualitza l'editor` : `Versió de document desconeguda: ${String(versio)}`);
  }
}

type Crua = Record<string, unknown>;

/** v0 → v1: llista plana `capes: [{ id, pare?, ... }]` (ordre de baix a dalt) → diccionari + fills */
function v0aV1(d: Crua): Crua {
  const llista = Array.isArray(d.capes) ? (d.capes as Crua[]) : [];
  const capes: Record<string, Crua> = {};
  const arrel: string[] = [];
  for (const c of llista) {
    const { pare: _pare, ...resta } = c;
    capes[String(c.id)] = resta.tipus === "grup" || resta.tipus === "artboard" ? { ...resta, fills: [] } : resta;
  }
  for (const c of llista) {
    const pare = c.pare == null ? null : String(c.pare);
    const p = pare ? capes[pare] : null;
    if (p && Array.isArray(p.fills)) (p.fills as string[]).push(String(c.id));
    else arrel.push(String(c.id));
  }
  return { ...d, versio: 1, arrel, capes, objectes: d.objectes ?? {} };
}

export const MIGRACIONS: Record<number, (d: Crua) => Crua> = {
  0: v0aV1,
};

/** Versió d'un document cru (absent = 0) */
export function versioDe(raw: unknown): number {
  if (!raw || typeof raw !== "object") throw new ErrorVersio("VERSIO_DESCONEGUDA", undefined);
  const v = (raw as Crua).versio;
  if (v === undefined) return 0;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) throw new ErrorVersio("VERSIO_DESCONEGUDA", v);
  return v;
}

/** Porta un document cru a la versió vigent (sense validar-lo; ho fa `parseDocument`) */
export function migraDocument(raw: unknown): Crua {
  let v = versioDe(raw);
  if (v > DOCUMENT_VERSIO) throw new ErrorVersio("VERSIO_FUTURA", v);
  let d = raw as Crua;
  while (v < DOCUMENT_VERSIO) {
    const m = MIGRACIONS[v];
    if (!m) throw new ErrorVersio("VERSIO_DESCONEGUDA", v);
    d = m(d);
    v = versioDe(d);
  }
  // també els documents incrustats dels objectes intel·ligents
  if (d.objectes && typeof d.objectes === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(d.objectes as Crua)) o[k] = migraDocument(x);
    d = { ...d, objectes: o };
  }
  return d;
}
