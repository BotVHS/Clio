/**
 * Altaveu Imatge — SESSIÓ D'EDICIÓ: l'API única per modificar un document des
 * de les eines, els panells, les ordres i l'MCP (docs/imatge/contracte.md §4.4).
 * Sense React ni DOM: funciona al navegador, en un worker i als tests.
 *
 *   const s = new SessioEdicio(doc, magatzem);
 *   s.executa(opPropsCapa(s.document, id, { opacitat: 0.5 }), "Opacitat");   // un pas
 *
 *   s.iniciaGest("Pinzell", "pinzell");          // un gest = un pas d'historial
 *   s.aplicaGest(op1); s.aplicaGest(op2);        // s'apliquen al moment (previsualització)
 *   s.confirmaGest();                            // o s.cancelaGest() (ho desfà)
 *
 *   s.desfes(); s.refes(); s.subscriu(() => …);
 *
 * El motor (Fase 0.2) se subscriu als canvis i rep `CanviSessio.ops` per
 * invalidar només les tessel·les/capes tocades.
 */

import type { Id } from "./model/base";
import type { DocumentImatge } from "./model/document";
import { afegeixInstantania, desfesPas, historialBuit, potDesfer, potRefer, refesPas, registra, saltaA, tessellesHistorial, type Historial } from "./model/historial";
import { aplica, compacta, inverteix, type DestiBitmap, type Operacio } from "./model/operacions";
import { tessellesDocument } from "./model/consultes";
import { BitmapEditable, type MagatzemTesselles } from "./model/tesselles";

export interface CanviSessio {
  /** què ha passat */
  motiu: "executa" | "gest" | "gest-cancelat" | "desfes" | "refes" | "salta" | "substitueix" | "ui";
  /** operacions aplicades (en l'ordre aplicat; en desfer, les inverses) */
  ops: Operacio[];
  /** comptador monòton de versions del document */
  versio: number;
}

interface GestObert {
  nom: string;
  origen?: string;
  ops: Operacio[];
}

export class SessioEdicio {
  private doc: DocumentImatge;
  private hist: Historial;
  private gest: GestObert | null = null;
  private v = 0;
  private readonly oients = new Set<(c: CanviSessio) => void>();
  /** capes seleccionades al panell (estat d'UI, fora de l'historial); la primera és l'activa */
  private seleccionades: Id[] = [];

  constructor(
    document: DocumentImatge,
    readonly magatzem: MagatzemTesselles,
    opcions: { limitHistorial?: number } = {},
  ) {
    this.doc = document;
    this.hist = historialBuit(opcions.limitHistorial);
    if (document.capaActiva) this.seleccionades = [document.capaActiva];
  }

  get document(): DocumentImatge {
    return this.doc;
  }
  get historial(): Historial {
    return this.hist;
  }
  get versio(): number {
    return this.v;
  }
  get gestObert(): boolean {
    return !!this.gest;
  }
  get potDesfer(): boolean {
    return !this.gest && potDesfer(this.hist);
  }
  get potRefer(): boolean {
    return !this.gest && potRefer(this.hist);
  }

  subscriu(fn: (c: CanviSessio) => void): () => void {
    this.oients.add(fn);
    return () => this.oients.delete(fn);
  }

  private emet(motiu: CanviSessio["motiu"], ops: Operacio[]) {
    this.v++;
    const c: CanviSessio = { motiu, ops, versio: this.v };
    for (const f of Array.from(this.oients)) f(c);
  }

  // ─── Capes seleccionades (UI) ──────────────────────────────────────────────

  get capaActiva(): Id | null {
    const id = this.seleccionades[0] ?? null;
    return id && this.doc.capes[id] ? id : null;
  }
  get capesSeleccionades(): Id[] {
    return this.seleccionades.filter((id) => !!this.doc.capes[id]);
  }
  selecciona(ids: Id[]): void {
    this.seleccionades = ids.filter((id) => !!this.doc.capes[id]);
    this.doc = { ...this.doc, capaActiva: this.seleccionades[0] ?? null };
    this.emet("ui", []);
  }

  // ─── Modificacions ─────────────────────────────────────────────────────────

  /** Aplica operacions com UN pas d'historial (si hi ha un gest obert, s'hi afegeixen) */
  executa(ops: Operacio | Operacio[], nom: string, origen?: string): void {
    const llista = Array.isArray(ops) ? ops : [ops];
    if (this.gest) {
      for (const o of llista) this.aplicaGest(o);
      return;
    }
    let d = this.doc;
    for (const o of llista) d = aplica(d, o);
    this.doc = d;
    this.hist = registra(this.hist, { nom, origen, ops: llista });
    this.emet("executa", llista);
  }

  iniciaGest(nom: string, origen?: string): void {
    if (this.gest) this.confirmaGest();
    this.gest = { nom, origen, ops: [] };
  }

  aplicaGest(op: Operacio): void {
    if (!this.gest) throw new Error("No hi ha cap gest obert (crida iniciaGest)");
    this.doc = aplica(this.doc, op);
    this.gest.ops.push(op);
    this.emet("gest", [op]);
  }

  confirmaGest(): void {
    const g = this.gest;
    if (!g) return;
    this.gest = null;
    if (g.ops.length) this.hist = registra(this.hist, { nom: g.nom, origen: g.origen, ops: compacta(g.ops) });
  }

  cancelaGest(): void {
    const g = this.gest;
    if (!g) return;
    this.gest = null;
    const inverses = g.ops.slice().reverse().map(inverteix);
    let d = this.doc;
    for (const o of inverses) d = aplica(d, o);
    this.doc = d;
    this.emet("gest-cancelat", inverses);
  }

  desfes(): boolean {
    if (this.gest) this.cancelaGest();
    const pas = this.hist.passos[this.hist.cursor - 1];
    const r = desfesPas(this.hist, this.doc);
    if (!r || !pas) return false;
    this.hist = r.historial;
    this.doc = r.document;
    this.emet("desfes", pas.ops.slice().reverse().map(inverteix));
    return true;
  }

  refes(): boolean {
    if (this.gest) return false;
    const pas = this.hist.passos[this.hist.cursor];
    const r = refesPas(this.hist, this.doc);
    if (!r || !pas) return false;
    this.hist = r.historial;
    this.doc = r.document;
    this.emet("refes", pas.ops);
    return true;
  }

  saltaA(cursor: number): void {
    if (this.gest) this.cancelaGest();
    const r = saltaA(this.hist, this.doc, cursor);
    this.hist = r.historial;
    this.doc = r.document;
    this.emet("salta", []);
  }

  instantania(nom: string): void {
    this.hist = afegeixInstantania(this.hist, this.doc, nom);
    this.emet("ui", []);
  }

  /** Substitueix el document sencer (obrir, restaurar una versió, resoldre un conflicte): buida l'historial */
  substitueix(doc: DocumentImatge): void {
    this.gest = null;
    this.doc = doc;
    this.hist = historialBuit(this.hist.limit);
    this.emet("substitueix", []);
  }

  // ─── Píxels ────────────────────────────────────────────────────────────────

  /** Edició amb còpia en escriptura d'un bitmap del document; en acabar: `executa({ op: "tesselles", desti, canvis: ed.canvis() })` */
  bitmap(desti: DestiBitmap): BitmapEditable {
    const d = this.doc;
    let b;
    if (desti.tipus === "seleccio") b = d.seleccio?.mascara;
    else if (desti.tipus === "canal") b = d.canals.find((k) => k.id === desti.canalId)?.bitmap;
    else {
      const c = d.capes[desti.capaId];
      if (desti.tipus === "capa") b = c?.tipus === "pixels" ? c.bitmap : undefined;
      else if (desti.tipus === "mascara") b = c?.mascara?.bitmap;
      else if (c?.tipus === "objecte") b = desti.tipus === "cache-objecte" ? c.cache ?? undefined : c.mascaraFiltres?.bitmap;
    }
    if (!b) throw new Error(`El destí ${JSON.stringify(desti)} no té bitmap`);
    return new BitmapEditable(b, this.magatzem);
  }

  /** Tessel·les vives (document + historial): la resta es poden alliberar del magatzem */
  tessellesVives(): Set<string> {
    const s = tessellesDocument(this.doc);
    for (const h of Array.from(tessellesHistorial(this.hist))) s.add(h);
    return s;
  }
}
