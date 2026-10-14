/**
 * Altaveu Imatge — validació del document contra els REGISTRES
 * (docs/imatge/contracte.md §5.9): paràmetres de filtres intel·ligents, capes
 * d'ajust i estils, i extensions `ext`. Separada de `parseDocument` perquè el
 * model no depengui de les implementacions.
 *
 *  - errors: ids de filtre/ajust/estil o claus `ext` desconegudes, o paràmetres
 *    invàlids → l'API respon 422 (`codi: "REGISTRE"`).
 *  - avisos: modes de fusió encara sense implementació (es pinten com a normal).
 */

import type { DocumentImatge } from "../model/document";
import { ajust, estilCapa, extensio, filtre, teModeFusio } from "./index";
import { esquemaParams } from "./params";

export function validaDocumentRegistres(doc: DocumentImatge): { errors: string[]; avisos: string[] } {
  const errors: string[] = [];
  const avisos: string[] = [];
  const ext = (on: string, e: Record<string, unknown> | undefined, ambit: "document" | "capa") => {
    for (const [k, v] of Object.entries(e ?? {})) {
      const def = extensio(k);
      if (!def || def.ambit !== ambit) errors.push(`${on}: extensió no registrada ${k}`);
      else if (!def.esquema.safeParse(v).success) errors.push(`${on}: extensió ${k} invàlida`);
    }
  };
  const visita = (d: DocumentImatge, pref: string) => {
    ext(`${pref}document`, d.ext, "document");
    for (const c of Object.values(d.capes)) {
      const on = `${pref}capa ${c.id}`;
      ext(on, c.ext, "capa");
      if (c.fusio !== "pas-a-traves" && !teModeFusio(c.fusio)) avisos.push(`${on}: mode «${c.fusio}» encara sense implementació`);
      if (c.tipus === "ajust") {
        const a = ajust(c.ajust);
        if (!a) errors.push(`${on}: ajust desconegut ${c.ajust}`);
        else if (!esquemaParams(a.params).safeParse(c.params).success) errors.push(`${on}: paràmetres de ${c.ajust} invàlids`);
      }
      if (c.tipus === "objecte")
        for (const f of c.filtres) {
          const def = f.tipus === "ajust" ? ajust(f.filtre) : filtre(f.filtre);
          if (!def) errors.push(`${on}: ${f.tipus} desconegut ${f.filtre}`);
          else if (!esquemaParams(def.params).safeParse(f.params).success) errors.push(`${on}: paràmetres de ${f.filtre} invàlids`);
        }
      for (const e of c.estils?.efectes ?? []) {
        const def = estilCapa(e.tipus);
        if (!def) errors.push(`${on}: estil desconegut ${e.tipus}`);
        else if (!esquemaParams(def.params).safeParse(e.params).success) errors.push(`${on}: paràmetres de l'estil ${e.tipus} invàlids`);
      }
    }
    for (const [k, o] of Object.entries(d.objectes ?? {})) visita(o, `${pref}objecte ${k} › `);
  };
  visita(doc, "");
  return { errors, avisos };
}
