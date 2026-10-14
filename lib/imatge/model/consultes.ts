/**
 * Altaveu Imatge — consultes pures sobre el document i constructors amb valors
 * per defecte (docs/imatge/contracte.md §2). Les fan servir operacions, eines,
 * render, API i MCP. Contracte: noms i semàntica estables.
 */

import { BLANC, DOCUMENT_VERSIO, IDENTITAT, formatMascara, formatPixels, nouId, type ColorDoc, type EspaiColor, type Id, type Matriu, type Profunditat } from "./base";
import { BLOQUEJOS_CAP, teFills, type Capa, type CapaArtboard, type CapaGrup, type CapaPixels, type DocumentImatge, type EstilCaracter, type EstilParagraf, type TextCapa } from "./document";
import { bitmapBuit, hashesBitmap, type BitmapTessellat, type Hash } from "./tesselles";

// ─── Constructors ─────────────────────────────────────────────────────────────

export interface OpcionsDocumentNou {
  amplada: number;
  alcada: number;
  resolucio?: number;
  espaiColor?: EspaiColor;
  profunditat?: Profunditat;
  /** color de fons: crea una capa «Fons» de píxels buida + `document.fons`; null = transparent */
  fons?: ColorDoc | null;
}

export function documentNou(o: OpcionsDocumentNou): DocumentImatge {
  return {
    versio: DOCUMENT_VERSIO,
    amplada: Math.round(o.amplada),
    alcada: Math.round(o.alcada),
    resolucio: o.resolucio ?? 72,
    espaiColor: o.espaiColor ?? "srgb",
    profunditat: o.profunditat ?? 8,
    fons: o.fons === undefined ? BLANC : o.fons,
    arrel: [],
    capes: {},
    canals: [],
    camins: [],
    guies: [],
    quadricula: null,
    seleccio: null,
    capaActiva: null,
    estilsText: { caracter: [], paragraf: [] },
    metadades: { procedencia: { origen: "nou", recursos: [], registre: [] } },
    objectes: {},
  };
}

type Comu = Omit<CapaPixels, "tipus" | "bitmap">;
export function propsComunes(nom: string, id: Id = nouId()): Comu {
  return {
    id,
    nom,
    visible: true,
    opacitat: 1,
    farciment: 1,
    fusio: "normal",
    bloquejos: { ...BLOQUEJOS_CAP },
    etiqueta: null,
    retall: false,
    enllac: null,
    mascara: null,
    mascaraVectorial: null,
    estils: null,
  };
}

export function capaPixelsNova(doc: Pick<DocumentImatge, "profunditat">, nom = "Capa", id?: Id): CapaPixels {
  return { ...propsComunes(nom, id), tipus: "pixels", bitmap: bitmapBuit(formatPixels(doc.profunditat)) };
}
export function grupNou(nom = "Grup", fills: Id[] = [], id?: Id): CapaGrup {
  return { ...propsComunes(nom, id), tipus: "grup", fills, obert: true, fusio: "pas-a-traves" };
}
export function mascaraNova(doc: Pick<DocumentImatge, "profunditat">, visible: boolean = true): BitmapTessellat {
  return bitmapBuit(formatMascara(doc.profunditat), visible ? 1 : 0);
}

export function estilCaracterDefecte(color: ColorDoc = { r: 0, g: 0, b: 0, a: 1 }, mida = 48, familia = "Inter"): EstilCaracter {
  return {
    font: { familia, pes: 400, cursiva: false },
    mida,
    interlineat: null,
    espaiat: 0,
    kerning: "metric",
    escalaH: 1,
    escalaV: 1,
    liniaBase: 0,
    color,
    majuscules: "cap",
    posicio: "normal",
    subratllat: false,
    ratllat: false,
    idioma: "ca",
  };
}
export function estilParagrafDefecte(alineacio: EstilParagraf["alineacio"] = "esquerra"): EstilParagraf {
  return { alineacio, sagnatEsquerra: 0, sagnatDreta: 0, sagnatPrimera: 0, espaiAbans: 0, espaiDespres: 0, guionatge: false, composicio: "paragraf" };
}
/** Text senzill: un paràgraf per línia, un sol estil */
export function textSenzill(text: string, estil: EstilCaracter, paragraf: EstilParagraf = estilParagrafDefecte(), caixa?: { x: number; y: number; w: number; h: number }): TextCapa {
  return {
    mode: caixa ? "paragraf" : "punt",
    paragrafs: text.split("\n").map((l) => ({ trams: [{ text: l, estil }], estil: paragraf })),
    caixa,
    orientacio: "horitzontal",
    antialias: "suau",
  };
}
export function transformacioA(x: number, y: number): Matriu {
  return [IDENTITAT[0], IDENTITAT[1], IDENTITAT[2], IDENTITAT[3], x, y];
}

// ─── Arbre ────────────────────────────────────────────────────────────────────

/** Llista de fills d'un pare (null = arrel) */
export function fillsDe(doc: DocumentImatge, pare: Id | null): Id[] {
  if (pare === null) return doc.arrel;
  const p = doc.capes[pare];
  return p && teFills(p) ? p.fills : [];
}

/** Pare i índex d'una capa (null si no hi és) */
export function posicioDe(doc: DocumentImatge, id: Id): { pare: Id | null; index: number } | null {
  const i = doc.arrel.indexOf(id);
  if (i >= 0) return { pare: null, index: i };
  for (const c of Object.values(doc.capes)) {
    if (!teFills(c)) continue;
    const j = c.fills.indexOf(id);
    if (j >= 0) return { pare: c.id, index: j };
  }
  return null;
}

/** Totes les capes en ordre de pintat (de baix a dalt, primer en profunditat; el grup abans dels seus fills) */
export function capesEnOrdre(doc: DocumentImatge): Capa[] {
  const out: Capa[] = [];
  const visita = (ids: Id[]) => {
    for (const id of ids) {
      const c = doc.capes[id];
      if (!c) continue;
      out.push(c);
      if (teFills(c)) visita(c.fills);
    }
  };
  visita(doc.arrel);
  return out;
}

/** Descendents d'un grup/artboard (sense incloure'l) */
export function descendents(doc: DocumentImatge, id: Id): Id[] {
  const out: Id[] = [];
  const c = doc.capes[id];
  if (!c || !teFills(c)) return out;
  const visita = (ids: Id[]) => {
    for (const f of ids) {
      out.push(f);
      const x = doc.capes[f];
      if (x && teFills(x)) visita(x.fills);
    }
  };
  visita(c.fills);
  return out;
}

/** Artboards del document (a l'arrel) */
export function artboards(doc: DocumentImatge): CapaArtboard[] {
  return doc.arrel.map((id) => doc.capes[id]).filter((c): c is CapaArtboard => !!c && c.tipus === "artboard");
}

// ─── Referències externes ─────────────────────────────────────────────────────

/** Ids de VideoRecurs que fa servir el document (capes `recurs`, objectes enllaçats a recurs i els seus objectes incrustats) */
export function recursosDocument(doc: DocumentImatge): string[] {
  const s = new Set<string>();
  const visita = (d: DocumentImatge) => {
    for (const c of Object.values(d.capes)) {
      if (c.tipus === "recurs") s.add(c.recursId);
      else if (c.tipus === "objecte" && c.font.tipus === "recurs") s.add(c.font.recursId);
    }
    for (const o of Object.values(d.objectes ?? {})) visita(o);
  };
  visita(doc);
  return Array.from(s).sort();
}

/** Ids d'ImatgeProjecte enllaçats (objectes intel·ligents enllaçats a un altre projecte) */
export function projectesEnllacats(doc: DocumentImatge): string[] {
  const s = new Set<string>();
  const visita = (d: DocumentImatge) => {
    for (const c of Object.values(d.capes)) if (c.tipus === "objecte" && c.font.tipus === "projecte") s.add(c.font.projecteId);
    for (const o of Object.values(d.objectes ?? {})) visita(o);
  };
  visita(doc);
  return Array.from(s).sort();
}

/** Ids de VideoActiu referenciats (patrons, fonts pujades) */
export function actiusDocument(doc: DocumentImatge): string[] {
  const s = new Set<string>();
  const pintura = (p: unknown) => {
    if (p && typeof p === "object" && (p as { tipus?: string }).tipus === "patro") s.add((p as { patroId: string }).patroId);
  };
  const visita = (d: DocumentImatge) => {
    for (const c of Object.values(d.capes)) {
      if (c.tipus === "farciment") pintura(c.pintura);
      if (c.tipus === "forma") {
        pintura(c.farcimentForma);
        pintura(c.trac?.pintura);
      }
      if (c.tipus === "text") for (const p of c.text.paragrafs) for (const t of p.trams) if (t.estil.font.actiuId) s.add(t.estil.font.actiuId);
    }
    for (const o of Object.values(d.objectes ?? {})) visita(o);
  };
  visita(doc);
  return Array.from(s).sort();
}

/** Tots els bitmaps del document (capes, màscares, canals, selecció, memòria cau d'objectes i documents incrustats) */
export function bitmapsDocument(doc: DocumentImatge): BitmapTessellat[] {
  const out: BitmapTessellat[] = [];
  const visita = (d: DocumentImatge) => {
    for (const c of Object.values(d.capes)) {
      if (c.tipus === "pixels") out.push(c.bitmap);
      if (c.mascara) out.push(c.mascara.bitmap);
      if (c.tipus === "objecte") {
        if (c.cache) out.push(c.cache);
        if (c.mascaraFiltres) out.push(c.mascaraFiltres.bitmap);
      }
    }
    for (const k of d.canals) out.push(k.bitmap);
    if (d.seleccio) out.push(d.seleccio.mascara);
    for (const o of Object.values(d.objectes ?? {})) visita(o);
  };
  visita(doc);
  return out;
}

/** Hashes de totes les tessel·les que referencia el document */
export function tessellesDocument(doc: DocumentImatge): Set<Hash> {
  const s = new Set<Hash>();
  for (const b of bitmapsDocument(doc)) for (const h of hashesBitmap(b)) s.add(h);
  return s;
}
