/**
 * Atles — àmbits territorials (mòdul PUR, usable al client i al servidor).
 *
 * Tot objecte orgànic de l'Atles (implantació, òrgans, càrrecs, candidatures,
 * objectius, activitat…) penja d'un ÀMBIT. Els identificadors són deterministes i
 * llegibles, de manera que el client els pot deduir de la geometria sense consultar
 * la BD:
 *
 *   CAT                     Catalunya
 *   V01 … V08, V00          vegueria (00 = Val d'Aran)
 *   D01 … D43               demarcació orgànica = comarca oficial (estatuts art. 26)
 *   DBCN                    Barcelona ciutat, equiparada a comarca (arts. 22.1 i 26.3)
 *   M08019                  municipi (codi INE)
 *   M08019-D01              districte de Barcelona
 *   M08019-B07              barri de Barcelona (agrupació local de barri, art. 22.1)
 *   X<cuid>                 àmbit personalitzat (comarca no oficial art. 26.5, agrupació
 *                           exterior art. 13…), creat des de la configuració
 *
 * Arbre: CAT › V › D › M › districte › barri. Una comarca que toca dues vegueries
 * (Anoia) penja de la principal, però cada municipi conserva la seva vegueria
 * oficial (`vegueriaCodi`) i l'abast d'un usuari de vegueria la té en compte.
 */

export type AtlesAmbitTipus = "CATALUNYA" | "VEGUERIA" | "DEMARCACIO" | "MUNICIPI" | "DISTRICTE" | "BARRI" | "ALTRE";

export const AMBIT_CATALUNYA = "CAT";

export const idVegueria = (codi: string) => `V${codi}`;
export const idDemarcacio = (codi: string) => `D${codi}`;
export const idMunicipi = (ine: string) => `M${ine}`;
export const idDistricte = (ine: string, codi: string) => `M${ine}-D${codi}`;
export const idBarri = (ine: string, codi: string) => `M${ine}-B${codi}`;

export interface AmbitIdParsejat {
  tipus: AtlesAmbitTipus;
  codi: string;
  /** INE del municipi per a MUNICIPI/DISTRICTE/BARRI */
  ine?: string;
}

/** Interpreta un id d'àmbit; null si el format no és vàlid. */
export function parseAmbitId(id: string): AmbitIdParsejat | null {
  if (id === AMBIT_CATALUNYA) return { tipus: "CATALUNYA", codi: "CAT" };
  let m = id.match(/^V(\d{2})$/);
  if (m) return { tipus: "VEGUERIA", codi: m[1] };
  m = id.match(/^D(\d{2}|BCN)$/);
  if (m) return { tipus: "DEMARCACIO", codi: m[1] };
  m = id.match(/^M(\d{5})$/);
  if (m) return { tipus: "MUNICIPI", codi: m[1], ine: m[1] };
  m = id.match(/^M(\d{5})-D(\d{2})$/);
  if (m) return { tipus: "DISTRICTE", codi: m[2], ine: m[1] };
  m = id.match(/^M(\d{5})-B(\d{2})$/);
  if (m) return { tipus: "BARRI", codi: m[2], ine: m[1] };
  if (/^X[a-z0-9]{6,40}$/.test(id)) return { tipus: "ALTRE", codi: id.slice(1) };
  return null;
}

export function esAmbitIdValid(id: unknown): id is string {
  return typeof id === "string" && id.length <= 48 && parseAmbitId(id) !== null;
}

/**
 * Clau de la geometria (fitxers public/maps) per a un àmbit: INE per als municipis,
 * "08019-D01"/"08019-B07" per a districtes i barris. És el primer camp de cada fila
 * de /api/atles/mapa.
 */
export function clauGeo(ambitId: string): string {
  return ambitId.startsWith("M") ? ambitId.slice(1) : ambitId;
}
export function ambitDeClauGeo(clau: string): string {
  return /^\d{5}/.test(clau) ? `M${clau}` : clau;
}

/** Fila mínima d'àmbit per construir l'arbre (subconjunt del model AtlesAmbit). */
export interface AmbitNode {
  id: string;
  tipus: AtlesAmbitTipus;
  codi: string;
  nom: string;
  parentId: string | null;
  municipiIne?: string | null;
  comarcaCodi?: string | null;
  vegueriaCodi?: string | null;
  poblacio?: number | null;
  actiu?: boolean;
}

export interface ArbreAmbits {
  nodes: Map<string, AmbitNode>;
  fills: Map<string, string[]>;
  /** Ancestres (inclòs el propi node), del més proper al més llunyà. Inclou la
   *  vegueria oficial del municipi quan és diferent de la de la demarcació. */
  ancestres(id: string): string[];
  /** Subarbre (inclòs el node) */
  descendents(id: string): string[];
}

export function construeixArbre(ambits: ReadonlyArray<AmbitNode>): ArbreAmbits {
  const nodes = new Map(ambits.map((a) => [a.id, a]));
  const fills = new Map<string, string[]>();
  for (const a of ambits) {
    if (!a.parentId) continue;
    const arr = fills.get(a.parentId);
    if (arr) arr.push(a.id);
    else fills.set(a.parentId, [a.id]);
  }
  const cacheAnc = new Map<string, string[]>();
  function ancestres(id: string): string[] {
    const hit = cacheAnc.get(id);
    if (hit) return hit;
    const out: string[] = [];
    const vist = new Set<string>();
    let cur: string | null | undefined = id;
    while (cur && !vist.has(cur)) {
      vist.add(cur);
      out.push(cur);
      cur = nodes.get(cur)?.parentId ?? null;
    }
    const n = nodes.get(id);
    if (n?.vegueriaCodi) {
      const v = idVegueria(n.vegueriaCodi);
      if (!out.includes(v) && nodes.has(v)) out.push(v);
    }
    if (!out.includes(AMBIT_CATALUNYA) && nodes.has(AMBIT_CATALUNYA)) out.push(AMBIT_CATALUNYA);
    cacheAnc.set(id, out);
    return out;
  }
  function descendents(id: string): string[] {
    const out: string[] = [];
    const pila = [id];
    const vist = new Set<string>();
    while (pila.length) {
      const x = pila.pop()!;
      if (vist.has(x)) continue;
      vist.add(x);
      out.push(x);
      for (const f of fills.get(x) ?? []) pila.push(f);
    }
    // Municipis d'una altra demarcació però de la mateixa vegueria (Anoia → Penedès)
    const n = nodes.get(id);
    if (n?.tipus === "VEGUERIA") {
      for (const a of nodes.values()) {
        if (a.vegueriaCodi === n.codi && !vist.has(a.id) && (a.tipus === "MUNICIPI")) {
          for (const d of descendents(a.id)) if (!vist.has(d)) { vist.add(d); out.push(d); }
        }
      }
    }
    return out;
  }
  return { nodes, fills, ancestres, descendents };
}

/** Abast territorial d'un usuari dins l'Atles. */
export type AbastAtles =
  | { total: true; edicioTotal: boolean }
  | { total: false; visibles: ReadonlySet<string>; editables: ReadonlySet<string>; arrels: string[] };

/**
 * Calcula l'abast a partir de les assignacions (AtlesAmbitUsuari). Sense cap
 * assignació → tot Catalunya (coherent amb el nivell per defecte del catàleg de
 * permisos). Un usuari veu el subarbre de cada arrel i també els ANCESTRES
 * (per poder pintar el context: la seva vegueria i Catalunya), però només pot
 * editar dins el subarbre de les arrels amb `edicio`.
 */
export function calculaAbast(
  arbre: ArbreAmbits,
  assignacions: ReadonlyArray<{ ambitId: string; edicio: boolean }>,
  opts: { admin?: boolean } = {}
): AbastAtles {
  if (opts.admin || assignacions.length === 0) return { total: true, edicioTotal: true };
  if (assignacions.some((a) => a.ambitId === AMBIT_CATALUNYA)) {
    return { total: true, edicioTotal: assignacions.some((a) => a.ambitId === AMBIT_CATALUNYA && a.edicio) };
  }
  const visibles = new Set<string>();
  const editables = new Set<string>();
  for (const a of assignacions) {
    for (const d of arbre.descendents(a.ambitId)) {
      visibles.add(d);
      if (a.edicio) editables.add(d);
    }
  }
  return { total: false, visibles, editables, arrels: assignacions.map((a) => a.ambitId) };
}

export function potVeure(abast: AbastAtles, ambitId: string): boolean {
  return abast.total || abast.visibles.has(ambitId);
}

/** Edició: a més del permís EDIT corresponent, l'àmbit ha de ser editable. */
export function potEditar(abast: AbastAtles, ambitId: string): boolean {
  return abast.total ? abast.edicioTotal : abast.editables.has(ambitId);
}

/**
 * Territori del Jovent per defecte de cada vegueria (decisió de coordinació:
 * Penedès → BCN, Val d'Aran → PIRINEU; configurable). Només s'aplica a les
 * comarques NOVES que crea el seed: les comarques existents conserven el seu
 * territori perquè els militants joves no canviïn d'abast.
 */
export const TERRITORI_JOVENT_PER_VEGUERIA: Readonly<Record<string, string>> = {
  "00": "PIRINEU",
  "01": "BCN",
  "02": "GIRONA",
  "03": "PONENT",
  "04": "TARRAGONA",
  "05": "EBRE",
  "06": "PIRINEU",
  "07": "CENTRAL",
  "08": "BCN",
};

/**
 * Excepcions per comarca que reprodueixen l'assignació històrica del seed de
 * Jovent (scripts/seed-comarques.ts), perquè una instal·lació nova quedi igual
 * que les existents.
 */
export const TERRITORI_JOVENT_EXCEPCIONS: Readonly<Record<string, string>> = {
  "04": "PONENT", // Alt Urgell
  "06": "CENTRAL", // Anoia (la vegueria principal per població és el Penedès)
  "12": "TARRAGONA", // Baix Penedès
  "15": "GIRONA", // Cerdanya
};

export function territoriJoventDeComarca(comarcaCodi: string, vegueriaCodi: string): string {
  return TERRITORI_JOVENT_EXCEPCIONS[comarcaCodi] ?? TERRITORI_JOVENT_PER_VEGUERIA[vegueriaCodi] ?? "BCN";
}
