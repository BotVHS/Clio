/**
 * Altaveu Imatge — parse i validació del document (docs/imatge/contracte.md §2.8).
 *
 *  parseDocument(raw)        migra + zod + estructura; llança ErrorDocument
 *  provaDocument(raw)        el mateix sense llançar: { ok, document } | { ok: false, errors }
 *  validaEstructura(doc)     només les invariants (llista d'errors; buida = vàlid)
 *
 * La validació dels PARÀMETRES de filtres/ajustos/estils i de les extensions
 * `ext` és al registre (`lib/imatge/registre/valida.ts`), perquè el model no
 * depengui de les implementacions.
 */

import { LIMITS_DOCUMENT, canalsFormat, formatMascara, formatPixels } from "./base";
import { DocumentSchema, teFills, type DocumentImatge } from "./document";
import { ErrorVersio, migraDocument } from "./migracions";

export class ErrorDocument extends Error {
  constructor(readonly errors: string[]) {
    super(`Document d'imatge invàlid: ${errors.slice(0, 5).join("; ")}${errors.length > 5 ? "…" : ""}`);
  }
}

/** Invariants de l'estructura (no les pot expressar el zod) */
export function validaEstructura(doc: DocumentImatge, profunditatObjecte = 0): string[] {
  const errs: string[] = [];
  const ids = Object.keys(doc.capes);
  if (ids.length > LIMITS_DOCUMENT.capesMax) errs.push(`massa capes (${ids.length})`);
  if (doc.amplada * doc.alcada > LIMITS_DOCUMENT.pixelsMax) errs.push("el llenç supera el límit de píxels");

  // Cada capa: clau = id i referenciada exactament una vegada des de l'arrel
  const vistes = new Map<string, number>();
  for (const [k, c] of Object.entries(doc.capes)) if (c.id !== k) errs.push(`capa ${k}: l'id no coincideix amb la clau`);
  let artboardsN = 0;
  const visita = (llista: string[], prof: number) => {
    if (prof > LIMITS_DOCUMENT.profunditatGrups) {
      errs.push("massa nivells de grups");
      return;
    }
    for (const id of llista) {
      const c = doc.capes[id];
      if (!c) {
        errs.push(`referència a una capa inexistent: ${id}`);
        continue;
      }
      const n = (vistes.get(id) ?? 0) + 1;
      vistes.set(id, n);
      if (n > 1) {
        errs.push(`capa ${id} referenciada més d'una vegada (o cicle)`);
        continue;
      }
      if (c.tipus === "artboard") {
        artboardsN++;
        if (prof > 0) errs.push(`artboard ${id}: només pot ser a l'arrel`);
      }
      if (c.fusio === "pas-a-traves" && !teFills(c)) errs.push(`capa ${id}: «pas a través» només és per a grups`);
      if (teFills(c)) visita(c.fills, prof + 1);
    }
  };
  visita(doc.arrel, 0);
  if (artboardsN > LIMITS_DOCUMENT.artboardsMax) errs.push("massa artboards");
  for (const id of ids) if (!vistes.has(id)) errs.push(`capa ${id} òrfena (no és a l'arrel ni a cap grup)`);
  if (doc.capaActiva && !doc.capes[doc.capaActiva]) errs.push("capaActiva inexistent");

  // Formats dels bitmaps coherents amb la profunditat
  const fp = formatPixels(doc.profunditat), fm = formatMascara(doc.profunditat);
  for (const c of Object.values(doc.capes)) {
    if (c.tipus === "pixels" && c.bitmap.format !== fp) errs.push(`capa ${c.id}: format ${c.bitmap.format} en un document de ${doc.profunditat} bits`);
    if (c.tipus === "objecte" && c.cache && c.cache.format !== fp) errs.push(`objecte ${c.id}: memòria cau amb format incorrecte`);
    for (const m of [c.mascara?.bitmap, c.tipus === "objecte" ? c.mascaraFiltres?.bitmap : undefined]) {
      if (m && m.format !== fm) errs.push(`capa ${c.id}: màscara ${m.format} en un document de ${doc.profunditat} bits`);
    }
    if (c.tipus === "pixels" && c.bitmap.buit !== 0) errs.push(`capa ${c.id}: els píxels no poden tenir buit = 1`);
    if (c.tipus === "objecte" && c.font.tipus === "incrustat" && !doc.objectes?.[c.font.objecteId]) errs.push(`objecte ${c.id}: falta el document incrustat ${c.font.objecteId}`);
  }
  for (const k of doc.canals) if (k.bitmap.format !== fm) errs.push(`canal ${k.id}: format incorrecte`);
  if (doc.seleccio && doc.seleccio.mascara.format !== fm) errs.push("selecció: format incorrecte");
  if (doc.seleccio && canalsFormat(doc.seleccio.mascara.format) !== 1) errs.push("selecció: ha de ser d'un canal");

  // Ids únics a canals, camins i guies
  for (const [nom, llista] of [["canal", doc.canals], ["camí", doc.camins], ["guia", doc.guies]] as const) {
    const s = new Set<string>();
    for (const x of llista) {
      if (s.has(x.id)) errs.push(`${nom} ${x.id} repetit`);
      s.add(x.id);
    }
  }
  if (doc.camins.filter((c) => c.tipus === "treball").length > 1) errs.push("només hi pot haver un camí de treball");
  let punts = 0;
  for (const c of doc.camins) for (const s of c.cami.subcamins) punts += s.punts.length;
  if (punts > LIMITS_DOCUMENT.puntsCamiMax) errs.push("massa punts de camí");

  // Objectes intel·ligents incrustats (recursius)
  const objs = Object.entries(doc.objectes ?? {});
  if (objs.length > LIMITS_DOCUMENT.objectesMax) errs.push("massa objectes incrustats");
  if (objs.length && profunditatObjecte >= LIMITS_DOCUMENT.profunditatObjectes) errs.push("massa nivells d'objectes intel·ligents");
  else for (const [k, o] of objs) for (const e of validaEstructura(o, profunditatObjecte + 1)) errs.push(`objecte ${k}: ${e}`);
  return errs;
}

export function provaDocument(raw: unknown): { ok: true; document: DocumentImatge } | { ok: false; errors: string[]; codi?: string } {
  let migrat: unknown;
  try {
    migrat = migraDocument(raw);
  } catch (e) {
    if (e instanceof ErrorVersio) return { ok: false, errors: [e.message], codi: e.codi };
    return { ok: false, errors: [String(e)] };
  }
  const r = DocumentSchema.safeParse(migrat);
  if (!r.success) return { ok: false, errors: r.error.issues.slice(0, 20).map((i) => `${i.path.join(".")}: ${i.message}`) };
  const errs = validaEstructura(r.data);
  if (errs.length) return { ok: false, errors: errs };
  return { ok: true, document: r.data };
}

/** Accepta qualsevol versió coneguda i retorna el document vigent, normalitzat (valors per defecte) i vàlid */
export function parseDocument(raw: unknown): DocumentImatge {
  const r = provaDocument(raw);
  if (!r.ok) throw new ErrorDocument(r.errors);
  return r.document;
}
