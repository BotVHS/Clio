/**
 * Eina «Mou» (V) — lògica pura (exemple del registre d'eines; F1.8 i F1.11 l'amplien
 * amb transformació i imantació). Desplaça les capes seleccionades `dx, dy` px:
 *  - píxels: l'origen del bitmap (enter; les tessel·les no canvien);
 *  - text, forma, objecte, recurs: la translació de la matriu;
 *  - artboard: el rectangle i, recursivament, el contingut;
 *  - grup: el contingut;
 *  - màscares enllaçades: es mouen amb la capa.
 * Les capes amb `bloquejos.posicio`/`tot`/`marca` no es mouen.
 */

import type { Id } from "../model/base";
import { teFills, type Capa, type DocumentImatge } from "../model/document";
import type { Operacio } from "../model/operacions";

function bloquejada(c: Capa): boolean {
  return c.bloquejos.posicio || c.bloquejos.tot || c.bloquejos.marca;
}

export function opsMou(doc: DocumentImatge, ids: Id[], dx: number, dy: number): Operacio[] {
  const ops: Operacio[] = [];
  const fet = new Set<Id>();
  const ix = Math.round(dx), iy = Math.round(dy);
  const mou = (id: Id) => {
    if (fet.has(id)) return;
    fet.add(id);
    const c = doc.capes[id];
    if (!c || bloquejada(c)) return;
    if (c.mascara?.enllacada && (ix || iy)) {
      const b = c.mascara.bitmap;
      ops.push({ op: "tesselles", desti: { tipus: "mascara", capaId: id }, canvis: [], origen: { abans: { x: b.x, y: b.y }, despres: { x: b.x + ix, y: b.y + iy } } });
    }
    switch (c.tipus) {
      case "pixels":
        if (ix || iy) ops.push({ op: "tesselles", desti: { tipus: "capa", capaId: id }, canvis: [], origen: { abans: { x: c.bitmap.x, y: c.bitmap.y }, despres: { x: c.bitmap.x + ix, y: c.bitmap.y + iy } } });
        break;
      case "text":
      case "forma":
      case "objecte":
      case "recurs": {
        const m = c.transformacio;
        ops.push({ op: "capa.props", id, abans: { transformacio: m }, despres: { transformacio: [m[0], m[1], m[2], m[3], m[4] + dx, m[5] + dy] } });
        break;
      }
      case "artboard":
        ops.push({ op: "capa.props", id, abans: { rect: c.rect }, despres: { rect: { ...c.rect, x: c.rect.x + ix, y: c.rect.y + iy } } });
        break;
      default:
        break;
    }
    if (teFills(c)) for (const f of c.fills) mou(f);
  };
  for (const id of ids) mou(id);
  return ops;
}
