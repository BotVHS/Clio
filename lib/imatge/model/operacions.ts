/**
 * Altaveu Imatge — OPERACIONS (comandes) i funcions pures d'aplicar/desfer
 * (docs/imatge/contracte.md §4). Tota modificació del document passa per aquí:
 * eines, panells, ordres, filtres, MCP i servidor.
 *
 *  - Una operació és DADA serialitzable (JSON) i conté l'estat d'abans i el de
 *    després: `inverteix(op)` és trivial i desfer = aplicar la inversa.
 *  - Els píxels canvien per diferència de tessel·les (`tesselles`: parells de
 *    hashes); les tessel·les viuen al magatzem i no s'esborren mentre
 *    l'historial les referenciï.
 *  - `aplica` és pura: retorna un document nou amb compartició estructural
 *    (només es copien les capes tocades) i, en mode estricte (defecte), comprova
 *    que l'estat actual coincideix amb `abans` (detecta operacions fora d'ordre).
 *  - Operacions noves: NO s'afegeixen tipus sense coordinació; una funció nova
 *    es compon amb aquests (p. ex. un filtre = `tesselles`; una eina de text =
 *    `capa.props`; una transformació d'artboard = `capa.props` + `tesselles`).
 */

import type { Id } from "./base";
import { teFills, type Capa, type DocumentImatge } from "./document";
import type { BitmapTessellat, CanviTessella } from "./tesselles";

/** Bitmap destinatari d'una operació de tessel·les */
export type DestiBitmap =
  | { tipus: "capa"; capaId: Id }
  | { tipus: "mascara"; capaId: Id }
  | { tipus: "mascara-filtres"; capaId: Id }
  | { tipus: "cache-objecte"; capaId: Id }
  | { tipus: "canal"; canalId: Id }
  | { tipus: "seleccio" };

/** Camps del document que es poden canviar amb `doc.props` (tot menys capes, arrel i objectes) */
export type CampsDocument = Omit<DocumentImatge, "capes" | "arrel" | "objectes" | "versio">;
/** Camps d'una capa que es poden canviar amb `capa.props` (tot menys id, tipus i fills) */
export type CampsCapa = Partial<Omit<Capa, "id" | "tipus" | "fills">> & Record<string, unknown>;

export type Operacio =
  /** Canvi de píxels per tessel·les (i opcionalment de l'origen del bitmap) */
  | { op: "tesselles"; desti: DestiBitmap; canvis: CanviTessella[]; origen?: { abans: { x: number; y: number }; despres: { x: number; y: number } } }
  /** Crea una capa (amb els descendents si és un grup) a `pare`/`index` */
  | { op: "capa.crea"; capa: Capa; descendents: Capa[]; pare: Id | null; index: number }
  /** Elimina una capa (i els descendents): la inversa de `capa.crea` */
  | { op: "capa.elimina"; capa: Capa; descendents: Capa[]; pare: Id | null; index: number }
  /** Mou una capa dins de l'arbre */
  | { op: "capa.mou"; id: Id; de: { pare: Id | null; index: number }; a: { pare: Id | null; index: number } }
  /** Canvia camps d'una capa (substitució superficial de cada camp; `undefined` = camp absent) */
  | { op: "capa.props"; id: Id; abans: CampsCapa; despres: CampsCapa }
  /** Canvia camps del document (mida, fons, guies, canals, camins, selecció, metadades…) */
  | { op: "doc.props"; abans: Partial<CampsDocument>; despres: Partial<CampsDocument> }
  /** Crea, substitueix o elimina un document incrustat d'objecte intel·ligent */
  | { op: "objecte.posa"; id: Id; abans: DocumentImatge | null; despres: DocumentImatge | null }
  /** Diverses operacions com una sola (s'apliquen en ordre i es desfan a l'inrevés) */
  | { op: "grup"; ops: Operacio[] };

export type TipusOperacio = Operacio["op"];

export class ErrorOperacio extends Error {
  constructor(
    readonly op: TipusOperacio,
    missatge: string,
  ) {
    super(`Operació ${op}: ${missatge}`);
  }
}

export interface OpcionsAplica {
  /** comprova que l'estat actual és el d'`abans` (defecte true) */
  estricte?: boolean;
}

// ─── Inversa ──────────────────────────────────────────────────────────────────

export function inverteix(op: Operacio): Operacio {
  switch (op.op) {
    case "tesselles":
      return {
        op: "tesselles",
        desti: op.desti,
        canvis: op.canvis.map((c) => ({ clau: c.clau, abans: c.despres, despres: c.abans })),
        ...(op.origen ? { origen: { abans: op.origen.despres, despres: op.origen.abans } } : {}),
      };
    case "capa.crea":
      return { ...op, op: "capa.elimina" };
    case "capa.elimina":
      return { ...op, op: "capa.crea" };
    case "capa.mou":
      return { op: "capa.mou", id: op.id, de: op.a, a: op.de };
    case "capa.props":
      return { op: "capa.props", id: op.id, abans: op.despres, despres: op.abans };
    case "doc.props":
      return { op: "doc.props", abans: op.despres, despres: op.abans };
    case "objecte.posa":
      return { op: "objecte.posa", id: op.id, abans: op.despres, despres: op.abans };
    case "grup":
      return { op: "grup", ops: op.ops.slice().reverse().map(inverteix) };
  }
}

// ─── Aplicar ──────────────────────────────────────────────────────────────────

function igual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

function bitmapDe(doc: DocumentImatge, d: DestiBitmap): BitmapTessellat | null {
  if (d.tipus === "seleccio") return doc.seleccio?.mascara ?? null;
  if (d.tipus === "canal") return doc.canals.find((k) => k.id === d.canalId)?.bitmap ?? null;
  const c = doc.capes[d.capaId];
  if (!c) return null;
  if (d.tipus === "capa") return c.tipus === "pixels" ? c.bitmap : null;
  if (d.tipus === "mascara") return c.mascara?.bitmap ?? null;
  if (c.tipus !== "objecte") return null;
  if (d.tipus === "mascara-filtres") return c.mascaraFiltres?.bitmap ?? null;
  return c.cache;
}

function ambBitmap(doc: DocumentImatge, d: DestiBitmap, b: BitmapTessellat): DocumentImatge {
  if (d.tipus === "seleccio") return { ...doc, seleccio: { ...doc.seleccio!, mascara: b } };
  if (d.tipus === "canal") return { ...doc, canals: doc.canals.map((k) => (k.id === d.canalId ? { ...k, bitmap: b } : k)) };
  const c = doc.capes[d.capaId];
  let nova: Capa;
  if (d.tipus === "capa" && c.tipus === "pixels") nova = { ...c, bitmap: b };
  else if (d.tipus === "mascara") nova = { ...c, mascara: { ...c.mascara!, bitmap: b } };
  else if (d.tipus === "mascara-filtres" && c.tipus === "objecte") nova = { ...c, mascaraFiltres: { ...c.mascaraFiltres!, bitmap: b } };
  else if (d.tipus === "cache-objecte" && c.tipus === "objecte") nova = { ...c, cache: b };
  else throw new ErrorOperacio("tesselles", "destí incompatible");
  return { ...doc, capes: { ...doc.capes, [c.id]: nova } };
}

function llistaFills(doc: DocumentImatge, pare: Id | null): Id[] {
  if (pare === null) return doc.arrel;
  const p = doc.capes[pare];
  if (!p || !teFills(p)) throw new ErrorOperacio("capa.mou", `pare ${pare} inexistent o sense fills`);
  return p.fills;
}

function ambFills(doc: DocumentImatge, pare: Id | null, fills: Id[]): DocumentImatge {
  if (pare === null) return { ...doc, arrel: fills };
  const p = doc.capes[pare];
  if (!p || !teFills(p)) throw new ErrorOperacio("capa.mou", `pare ${pare} inexistent`);
  return { ...doc, capes: { ...doc.capes, [pare]: { ...p, fills } } };
}

export function aplica(doc: DocumentImatge, op: Operacio, opcions: OpcionsAplica = {}): DocumentImatge {
  const estricte = opcions.estricte !== false;
  switch (op.op) {
    case "tesselles": {
      const b = bitmapDe(doc, op.desti);
      if (!b) throw new ErrorOperacio(op.op, `el destí ${JSON.stringify(op.desti)} no té bitmap`);
      const tesselles = { ...b.tesselles };
      for (const c of op.canvis) {
        const actual = tesselles[c.clau] ?? null;
        if (estricte && actual !== c.abans) throw new ErrorOperacio(op.op, `la tessel·la ${c.clau} no és a l'estat esperat`);
        if (c.despres === null) delete tesselles[c.clau];
        else tesselles[c.clau] = c.despres;
      }
      let nou: BitmapTessellat = { ...b, tesselles };
      if (op.origen) {
        if (estricte && (b.x !== op.origen.abans.x || b.y !== op.origen.abans.y)) throw new ErrorOperacio(op.op, "l'origen del bitmap no és l'esperat");
        nou = { ...nou, x: op.origen.despres.x, y: op.origen.despres.y };
      }
      return ambBitmap(doc, op.desti, nou);
    }
    case "capa.crea": {
      const totes = [op.capa, ...op.descendents];
      for (const c of totes) if (doc.capes[c.id]) throw new ErrorOperacio(op.op, `la capa ${c.id} ja existeix`);
      const fills = llistaFills(doc, op.pare).slice();
      if (op.index < 0 || op.index > fills.length) throw new ErrorOperacio(op.op, "índex fora de rang");
      fills.splice(op.index, 0, op.capa.id);
      const capes = { ...doc.capes };
      for (const c of totes) capes[c.id] = c;
      return ambFills({ ...doc, capes }, op.pare, fills);
    }
    case "capa.elimina": {
      const fills = llistaFills(doc, op.pare).slice();
      if (fills[op.index] !== op.capa.id) throw new ErrorOperacio(op.op, `la capa ${op.capa.id} no és a la posició indicada`);
      if (estricte && !igual(doc.capes[op.capa.id], op.capa)) throw new ErrorOperacio(op.op, "la capa ha canviat");
      fills.splice(op.index, 1);
      const capes = { ...doc.capes };
      for (const c of [op.capa, ...op.descendents]) delete capes[c.id];
      const activa = doc.capaActiva && !capes[doc.capaActiva] ? null : doc.capaActiva;
      return ambFills({ ...doc, capes, capaActiva: activa }, op.pare, fills);
    }
    case "capa.mou": {
      const de = llistaFills(doc, op.de.pare).slice();
      if (de[op.de.index] !== op.id) throw new ErrorOperacio(op.op, `la capa ${op.id} no és a l'origen indicat`);
      de.splice(op.de.index, 1);
      let d2 = ambFills(doc, op.de.pare, de);
      const a = llistaFills(d2, op.a.pare).slice();
      if (op.a.index < 0 || op.a.index > a.length) throw new ErrorOperacio(op.op, "índex de destí fora de rang");
      if (op.a.pare === op.id) throw new ErrorOperacio(op.op, "una capa no pot ser dins d'ella mateixa");
      a.splice(op.a.index, 0, op.id);
      d2 = ambFills(d2, op.a.pare, a);
      return d2;
    }
    case "capa.props": {
      const c = doc.capes[op.id];
      if (!c) throw new ErrorOperacio(op.op, `capa ${op.id} inexistent`);
      const nova: Record<string, unknown> = { ...c };
      for (const k of Object.keys(op.despres)) {
        if (k === "id" || k === "tipus" || k === "fills") throw new ErrorOperacio(op.op, `el camp ${k} no es pot canviar`);
        if (estricte && !igual((c as Record<string, unknown>)[k], op.abans[k])) throw new ErrorOperacio(op.op, `el camp ${k} no és a l'estat esperat`);
        if (op.despres[k] === undefined) delete nova[k];
        else nova[k] = op.despres[k];
      }
      return { ...doc, capes: { ...doc.capes, [op.id]: nova as Capa } };
    }
    case "doc.props": {
      const nou: Record<string, unknown> = { ...doc };
      for (const k of Object.keys(op.despres) as Array<keyof CampsDocument>) {
        if ((k as string) === "capes" || (k as string) === "arrel" || (k as string) === "objectes" || (k as string) === "versio") throw new ErrorOperacio(op.op, `el camp ${String(k)} no es pot canviar`);
        if (estricte && !igual(doc[k], op.abans[k])) throw new ErrorOperacio(op.op, `el camp ${String(k)} no és a l'estat esperat`);
        if (op.despres[k] === undefined) delete nou[k];
        else nou[k] = op.despres[k];
      }
      return nou as DocumentImatge;
    }
    case "objecte.posa": {
      const actual = doc.objectes[op.id] ?? null;
      if (estricte && !igual(actual, op.abans)) throw new ErrorOperacio(op.op, `l'objecte ${op.id} no és a l'estat esperat`);
      const objectes = { ...doc.objectes };
      if (op.despres) objectes[op.id] = op.despres;
      else delete objectes[op.id];
      return { ...doc, objectes };
    }
    case "grup": {
      let d = doc;
      for (const o of op.ops) d = aplica(d, o, opcions);
      return d;
    }
  }
}

export function desfes(doc: DocumentImatge, op: Operacio, opcions?: OpcionsAplica): DocumentImatge {
  return aplica(doc, inverteix(op), opcions);
}

// ─── Constructors d'operacions (llegeixen l'estat actual per omplir `abans`) ───

export function opPropsCapa(doc: DocumentImatge, id: Id, despres: CampsCapa): Operacio {
  const c = doc.capes[id] as Record<string, unknown> | undefined;
  if (!c) throw new ErrorOperacio("capa.props", `capa ${id} inexistent`);
  const abans: CampsCapa = {};
  for (const k of Object.keys(despres)) abans[k] = c[k];
  return { op: "capa.props", id, abans, despres };
}

export function opPropsDocument(doc: DocumentImatge, despres: Partial<CampsDocument>): Operacio {
  const abans: Partial<CampsDocument> = {};
  for (const k of Object.keys(despres) as Array<keyof CampsDocument>) (abans as Record<string, unknown>)[k] = doc[k];
  return { op: "doc.props", abans, despres };
}

export function opCreaCapa(capa: Capa, pare: Id | null, index: number, descendents: Capa[] = []): Operacio {
  return { op: "capa.crea", capa, descendents, pare, index };
}

export function opEliminaCapa(doc: DocumentImatge, id: Id): Operacio {
  const capa = doc.capes[id];
  if (!capa) throw new ErrorOperacio("capa.elimina", `capa ${id} inexistent`);
  let pos: { pare: Id | null; index: number } | null = null;
  const i = doc.arrel.indexOf(id);
  if (i >= 0) pos = { pare: null, index: i };
  else
    for (const c of Object.values(doc.capes))
      if (teFills(c) && c.fills.includes(id)) {
        pos = { pare: c.id, index: c.fills.indexOf(id) };
        break;
      }
  if (!pos) throw new ErrorOperacio("capa.elimina", `capa ${id} òrfena`);
  const descendents: Capa[] = [];
  const visita = (c: Capa) => {
    if (!teFills(c)) return;
    for (const f of c.fills) {
      const x = doc.capes[f];
      if (x) {
        descendents.push(x);
        visita(x);
      }
    }
  };
  visita(capa);
  return { op: "capa.elimina", capa, descendents, ...pos };
}

/** L'operació no fa res (es pot descartar de l'historial) */
export function esBuida(op: Operacio): boolean {
  switch (op.op) {
    case "tesselles":
      return op.canvis.every((c) => c.abans === c.despres) && (!op.origen || (op.origen.abans.x === op.origen.despres.x && op.origen.abans.y === op.origen.despres.y));
    case "capa.props":
    case "doc.props":
      return igual(op.abans, op.despres);
    case "capa.mou":
      return op.de.pare === op.a.pare && op.de.index === op.a.index;
    case "objecte.posa":
      return igual(op.abans, op.despres);
    case "grup":
      return op.ops.every(esBuida);
    default:
      return false;
  }
}

/** Propietari (capa o document) i clau d'objectiu d'una operació fusionable; null = barrera */
function objectiu(o: Operacio): { propietari: string; clau: string } | null {
  if (o.op === "tesselles") {
    const d = o.desti;
    const propietari = d.tipus === "seleccio" || d.tipus === "canal" ? "#doc" : d.capaId;
    return { propietari, clau: `t:${JSON.stringify(d)}` };
  }
  if (o.op === "capa.props") return { propietari: o.id, clau: `p:${o.id}` };
  if (o.op === "doc.props") return { propietari: "#doc", clau: "d" };
  return null;
}

function fusiona(prev: Operacio, o: Operacio): Operacio {
  if (prev.op === "tesselles" && o.op === "tesselles") {
    const m = new Map(prev.canvis.map((c) => [c.clau, { ...c }]));
    for (const c of o.canvis) {
      const e = m.get(c.clau);
      if (e) e.despres = c.despres;
      else m.set(c.clau, { ...c });
    }
    const origen = prev.origen || o.origen ? { abans: (prev.origen ?? o.origen)!.abans, despres: (o.origen ?? prev.origen)!.despres } : undefined;
    return { op: "tesselles", desti: prev.desti, canvis: Array.from(m.values()).filter((c) => c.abans !== c.despres), ...(origen ? { origen } : {}) };
  }
  if (prev.op === "capa.props" && o.op === "capa.props") {
    const abans = { ...prev.abans };
    for (const k of Object.keys(o.abans)) if (!(k in abans)) abans[k] = o.abans[k];
    return { op: "capa.props", id: o.id, abans, despres: { ...prev.despres, ...o.despres } };
  }
  if (prev.op === "doc.props" && o.op === "doc.props") {
    const abans: Record<string, unknown> = { ...prev.abans };
    for (const k of Object.keys(o.abans)) if (!(k in abans)) abans[k] = (o.abans as Record<string, unknown>)[k];
    return { op: "doc.props", abans: abans as Partial<CampsDocument>, despres: { ...prev.despres, ...o.despres } };
  }
  throw new ErrorOperacio(o.op, "no es pot fusionar");
}

/**
 * Compacta les operacions d'un GEST (p. ex. un traç de pinzell amb 300
 * esdeveniments, o un arrossegament que mou diverses capes): fusiona cada
 * `tesselles` amb l'anterior del mateix destí (primer `abans`, darrer
 * `despres`) i cada `capa.props`/`doc.props` amb l'anterior del mateix
 * objectiu, i treu les buides. Només es fusiona a través d'operacions d'un
 * altre propietari (dades disjuntes, commuten); una operació del mateix
 * propietari però d'un altre tipus, o una d'estructura (crear, eliminar,
 * moure, objecte), fa de barrera. El resultat és equivalent.
 */
export function compacta(ops: Operacio[]): Operacio[] {
  const pla: Operacio[] = [];
  const aplana = (o: Operacio) => (o.op === "grup" ? o.ops.forEach(aplana) : pla.push(o));
  ops.forEach(aplana);
  const out: Operacio[] = [];
  const obertes = new Map<string, { index: number; propietari: string }>();
  for (const o of pla) {
    const obj = objectiu(o);
    if (!obj) {
      obertes.clear();
      out.push(o);
      continue;
    }
    // mateix propietari i un altre TIPUS (props ↔ tessel·les): no commuten; tessel·les de destins diferents sí
    for (const [k, v] of Array.from(obertes.entries())) if (v.propietari === obj.propietari && k[0] !== obj.clau[0]) obertes.delete(k);
    const prev = obertes.get(obj.clau);
    if (prev) out[prev.index] = fusiona(out[prev.index], o);
    else {
      obertes.set(obj.clau, { index: out.length, propietari: obj.propietari });
      out.push(o);
    }
  }
  return out.filter((o) => !esBuida(o));
}

/** Hashes de tessel·les que referencia una operació (abans i després): l'historial els ha de mantenir vius */
export function tessellesOperacio(op: Operacio, out: Set<string> = new Set()): Set<string> {
  const doc = (d: DocumentImatge | null) => {
    if (!d) return;
    // import circular evitat: recorregut mínim dels bitmaps
    for (const c of Object.values(d.capes)) {
      const bs: Array<BitmapTessellat | null | undefined> = [c.tipus === "pixels" ? c.bitmap : null, c.mascara?.bitmap, c.tipus === "objecte" ? c.cache : null, c.tipus === "objecte" ? c.mascaraFiltres?.bitmap : null];
      for (const b of bs) if (b) for (const h of Object.values(b.tesselles)) out.add(h);
    }
    for (const k of d.canals) for (const h of Object.values(k.bitmap.tesselles)) out.add(h);
    if (d.seleccio) for (const h of Object.values(d.seleccio.mascara.tesselles)) out.add(h);
    for (const o of Object.values(d.objectes ?? {})) doc(o);
  };
  const capa = (c: Capa) => doc({ capes: { [c.id]: c }, canals: [], seleccio: null, objectes: {} } as unknown as DocumentImatge);
  switch (op.op) {
    case "tesselles":
      for (const c of op.canvis) {
        if (c.abans) out.add(c.abans);
        if (c.despres) out.add(c.despres);
      }
      break;
    case "capa.crea":
    case "capa.elimina":
      [op.capa, ...op.descendents].forEach(capa);
      break;
    case "capa.props":
      for (const v of [op.abans, op.despres]) {
        const x = v as { bitmap?: BitmapTessellat; cache?: BitmapTessellat | null; mascara?: { bitmap: BitmapTessellat } | null; mascaraFiltres?: { bitmap: BitmapTessellat } | null };
        for (const b of [x.bitmap, x.cache, x.mascara?.bitmap, x.mascaraFiltres?.bitmap]) if (b) for (const h of Object.values(b.tesselles)) out.add(h);
      }
      break;
    case "doc.props":
      for (const v of [op.abans, op.despres]) doc({ capes: {}, canals: v.canals ?? [], seleccio: v.seleccio ?? null, objectes: {} } as unknown as DocumentImatge);
      break;
    case "objecte.posa":
      doc(op.abans);
      doc(op.despres);
      break;
    case "grup":
      for (const o of op.ops) tessellesOperacio(o, out);
      break;
  }
  return out;
}
