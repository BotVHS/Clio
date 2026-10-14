/**
 * Atles → Organigrama — part PURA (testejable, sense BD).
 *
 * L'Atles és la font de veritat dels òrgans, càrrecs i persones. Un organigrama del
 * mòdul Organigrama es pot VINCULAR a:
 *   - ORGAN: un òrgan concret (node de l'òrgan + un node per càrrec);
 *   - AMBIT: tots els òrgans d'un àmbit (p. ex. comitè executiu local i junta);
 *   - ARBRE: un àmbit i tots els seus descendents fins a un nivell orgànic (p. ex. tot
 *     el partit: nacional → vegueries → comarques → locals), un node per òrgan.
 *
 * Els nodes generats porten `data.atles` ({ tipus, ref, ambitId }) i ids estables
 * (`atles-organ-<id>`, `atles-carrec-<id>`), de manera que en sincronitzar:
 *   - els nodes de l'Atles s'actualitzen (es conserven la posició i l'estil que hi hagi
 *     posat l'usuari), se n'afegeixen de nous i desapareixen els que ja no hi són;
 *   - els nodes i connexions propis (afegits a mà) es conserven sempre.
 * Els camps gestionats per l'Atles (nom, càrrec, membres…) no es poden editar des de
 * l'organigrama (`protegeixNodesAtles`) i els noms s'amaguen a qui no té `atles.organs`
 * VIEW sobre l'àmbit (`redactaNodesAtles`).
 */

export type AbastOrganigramaAtles = "ORGAN" | "AMBIT" | "ARBRE";
export const ABASTOS_ORGANIGRAMA: readonly AbastOrganigramaAtles[] = ["ORGAN", "AMBIT", "ARBRE"];

/** Ordre dels nivells orgànics (de dalt a baix). Sectorial i exterior pengen del nacional. */
export const ORDRE_NIVELL: Readonly<Record<string, number>> = {
  NACIONAL: 0,
  SECTORIAL: 1,
  EXTERIOR: 1,
  VEGUERIA: 1,
  COMARCA: 2,
  DISTRICTE: 3,
  LOCAL: 4,
  BARRI: 5,
};
export const NIVELLS_ARBRE = ["NACIONAL", "VEGUERIA", "COMARCA", "DISTRICTE", "LOCAL", "BARRI"] as const;

export interface PersonaFont {
  nom: string;
  cognoms: string | null;
  anonimitzada: boolean;
}

export interface CarrecFont {
  id: string;
  carrec: string;
  persona: PersonaFont | null;
  /** Presidència / coordinació */
  lider: boolean;
  /** Càrrec públic: el nom no s'amaga mai */
  public?: boolean;
  estat?: string;
}

export interface OrganFont {
  id: string;
  nom: string;
  ambitId: string;
  ambitNom: string;
  tipusNom: string;
  nivell: string;
  estat: string;
  /** Òrgan principal de l'àmbit (els altres en pengen) */
  principal?: boolean;
  carrecs: CarrecFont[];
}

export interface AmbitFont {
  id: string;
  nom: string;
  parentId: string | null;
}

export interface MarcaAtles {
  tipus: "organ" | "carrec";
  ref: string;
  ambitId: string;
  /** Càrrec públic (nom visible sempre) */
  public?: boolean;
}

export interface NodeDoc {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
  parentId?: string;
  [k: string]: unknown;
}

export interface EdgeDoc {
  id: string;
  source: string;
  target: string;
  data?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface DocOrganigrama {
  versio: number;
  nodes: NodeDoc[];
  edges: EdgeDoc[];
  [k: string]: unknown;
}

const PREFIX = "atles-";
export const idNodeOrgan = (id: string) => `${PREFIX}organ-${id}`;
export const idNodeCarrec = (id: string) => `${PREFIX}carrec-${id}`;

export function marcaAtles(n: Pick<NodeDoc, "data">): MarcaAtles | null {
  const m = n.data?.atles as MarcaAtles | undefined;
  return m && typeof m === "object" && (m.tipus === "organ" || m.tipus === "carrec") && typeof m.ref === "string" ? m : null;
}
const esEdgeAtles = (e: EdgeDoc) => !!e.data && (e.data as { atles?: unknown }).atles === true;

export function nomPersona(p: PersonaFont | null): string {
  if (!p) return "Vacant";
  if (p.anonimitzada) return "Persona eliminada";
  return [p.nom, p.cognoms].filter(Boolean).join(" ").trim() || "Sense nom";
}

const ESTAT_CARREC: Record<string, string> = { OCUPAT: "OCUPAT", VACANT: "VACANT", INTERI: "INTERI", EN_FUNCIONS: "EN_FUNCIONS", PROPOSAT: "PROPOSAT" };
const estatNode = (c: CarrecFont) => (!c.persona ? "VACANT" : ESTAT_CARREC[c.estat ?? ""] ?? "OCUPAT");

// ─── Generació ────────────────────────────────────────────────────────────────

const AMPLE_ORGAN = 300;
const AMPLE_PERSONA = 220;
const ALT_ORGAN = 280;
const ALT_PERSONA = 200;

function nodeOrgan(o: OrganFont): NodeDoc {
  return {
    id: idNodeOrgan(o.id),
    type: "organ",
    position: { x: 0, y: 0 },
    data: {
      nom: o.nom,
      territori: o.ambitNom,
      tipusOrgan: "EXECUTIU",
      descripcio: o.tipusNom,
      membres: o.carrecs.map((c) => ({ id: c.id, nom: nomPersona(c.persona), carrec: c.carrec, vacant: !c.persona, lider: c.lider })),
      membresPrevistos: o.carrecs.length,
      atles: { tipus: "organ", ref: o.id, ambitId: o.ambitId } satisfies MarcaAtles,
    },
  };
}

function nodeCarrec(o: OrganFont, c: CarrecFont): NodeDoc {
  return {
    id: idNodeCarrec(c.id),
    type: "persona",
    position: { x: 0, y: 0 },
    data: {
      nom: nomPersona(c.persona),
      carrec: c.carrec,
      estat: estatNode(c),
      territori: o.ambitNom,
      atles: { tipus: "carrec", ref: c.id, ambitId: o.ambitId, ...(c.public ? { public: true } : {}) } satisfies MarcaAtles,
    },
  };
}

const aresta = (source: string, target: string, kind: "jerarquia" | "coordinacio" = "jerarquia"): EdgeDoc => ({
  id: `${PREFIX}e-${source.slice(PREFIX.length)}--${target.slice(PREFIX.length)}`,
  source,
  target,
  type: "org",
  data: { kind, atles: true },
});

/** Disposició en arbre (de dalt a baix) sense dependències: amplada per subarbre. */
export function disposaArbre(nodes: NodeDoc[], edges: EdgeDoc[]): void {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const fills = new Map<string, string[]>();
  const teParent = new Set<string>();
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target) || teParent.has(e.target)) continue;
    teParent.add(e.target);
    (fills.get(e.source) ?? fills.set(e.source, []).get(e.source)!).push(e.target);
  }
  const ample = (id: string) => (byId.get(id)?.type === "organ" ? AMPLE_ORGAN : AMPLE_PERSONA);
  const alt = (id: string) => (byId.get(id)?.type === "organ" ? ALT_ORGAN : ALT_PERSONA);
  const mida = new Map<string, number>();
  const vist = new Set<string>();
  const calc = (id: string): number => {
    if (vist.has(id)) return mida.get(id) ?? ample(id);
    vist.add(id);
    const f = fills.get(id) ?? [];
    const w = Math.max(ample(id), f.reduce((s, x) => s + calc(x), 0));
    mida.set(id, w);
    return w;
  };
  const posat = new Set<string>();
  const posa = (id: string, x0: number, y: number) => {
    if (posat.has(id)) return;
    posat.add(id);
    const w = mida.get(id) ?? ample(id);
    const n = byId.get(id)!;
    n.position = { x: Math.round(x0 + w / 2 - ample(id) / 2), y };
    let x = x0;
    for (const f of fills.get(id) ?? []) {
      posa(f, x, y + alt(id));
      x += mida.get(f) ?? ample(f);
    }
  };
  let x = 0;
  for (const n of nodes) {
    if (teParent.has(n.id)) continue;
    calc(n.id);
    posa(n.id, x, 0);
    x += (mida.get(n.id) ?? ample(n.id)) + 40;
  }
}

/**
 * Genera el document (nodes i connexions de l'Atles) per a un vincle.
 *  - ORGAN / AMBIT: òrgans amb un node per càrrec.
 *  - ARBRE: un node per òrgan (amb la llista de membres), enllaçat amb l'òrgan principal
 *    de l'àmbit ancestre més proper que en tingui; els àmbits sense òrgan se salten.
 */
export function generaDocument(entrada: { abast: AbastOrganigramaAtles; organs: OrganFont[]; ambits?: ReadonlyArray<AmbitFont> }): DocOrganigrama {
  const nodes: NodeDoc[] = [];
  const edges: EdgeDoc[] = [];
  const organs = entrada.organs;
  if (entrada.abast !== "ARBRE") {
    const perAmbit = agrupaPerAmbit(organs);
    for (const grup of perAmbit.values()) {
      const principal = grup[0];
      for (const o of grup) {
        const on = nodeOrgan(o);
        nodes.push(on);
        if (o !== principal) edges.push(aresta(idNodeOrgan(principal.id), on.id, "coordinacio"));
        for (const c of o.carrecs) {
          const cn = nodeCarrec(o, c);
          nodes.push(cn);
          edges.push(aresta(on.id, cn.id));
        }
      }
    }
  } else {
    const ambits = new Map((entrada.ambits ?? []).map((a) => [a.id, a]));
    const perAmbit = agrupaPerAmbit(organs);
    const ordre = [...perAmbit.values()].sort((a, b) => (ORDRE_NIVELL[a[0].nivell] ?? 9) - (ORDRE_NIVELL[b[0].nivell] ?? 9));
    for (const grup of ordre) {
      const principal = grup[0];
      // Ancestre més proper amb òrgan
      let pare: string | null = null;
      const vist = new Set<string>();
      for (let cur = ambits.get(principal.ambitId)?.parentId ?? null; cur && !vist.has(cur); cur = ambits.get(cur)?.parentId ?? null) {
        vist.add(cur);
        const g = perAmbit.get(cur);
        if (g?.length) {
          pare = idNodeOrgan(g[0].id);
          break;
        }
      }
      for (const o of grup) {
        const on = nodeOrgan(o);
        nodes.push(on);
        if (o === principal) {
          if (pare) edges.push(aresta(pare, on.id));
        } else edges.push(aresta(idNodeOrgan(principal.id), on.id, "coordinacio"));
      }
    }
  }
  disposaArbre(nodes, edges);
  return { versio: 1, nodes, edges };
}

function agrupaPerAmbit(organs: ReadonlyArray<OrganFont>): Map<string, OrganFont[]> {
  const m = new Map<string, OrganFont[]>();
  for (const o of organs) (m.get(o.ambitId) ?? m.set(o.ambitId, []).get(o.ambitId)!).push(o);
  for (const g of m.values()) g.sort((a, b) => Number(!!b.principal) - Number(!!a.principal));
  return m;
}

// ─── Fusió (sincronització) ───────────────────────────────────────────────────

/** Camps que gestiona l'Atles (no editables des de l'organigrama). */
export const CAMPS_ATLES = ["nom", "carrec", "estat", "membres", "membresPrevistos", "territori", "descripcio", "tipusOrgan", "atles"] as const;

export interface ResumFusio {
  afegits: number;
  actualitzats: number;
  eliminats: number;
  propis: number;
}

/**
 * Fusiona el document desat amb el generat ara: nodes de l'Atles actualitzats (conserven
 * posició, grup i estil), nous afegits, desapareguts eliminats; nodes i connexions
 * propis conservats (les connexions que apuntaven a un node eliminat cauen).
 */
export function fusionaDocument(
  desat: DocOrganigrama | null,
  generat: DocOrganigrama,
  opts: { conserva?: (m: MarcaAtles) => boolean } = {}
): { doc: DocOrganigrama; resum: ResumFusio } {
  const base: DocOrganigrama = desat && Array.isArray(desat.nodes) ? desat : { versio: 1, nodes: [], edges: [] };
  const generats = new Set(generat.nodes.map((n) => n.id));
  // Nodes de l'Atles que qui sincronitza no pot regenerar (fora del seu abast): es
  // conserven tal com eren, en lloc d'eliminar-los.
  const conservats = opts.conserva ? base.nodes.filter((n) => !generats.has(n.id) && marcaAtles(n) && opts.conserva!(marcaAtles(n)!)) : [];
  const idsConservats = new Set(conservats.map((n) => n.id));
  const anteriors = new Map(base.nodes.filter((n) => marcaAtles(n) && !idsConservats.has(n.id)).map((n) => [n.id, n]));
  const propis = base.nodes.filter((n) => !marcaAtles(n));
  let afegits = 0;
  let actualitzats = 0;
  const nodesAtles = generat.nodes.map((g) => {
    const a = anteriors.get(g.id);
    if (!a) {
      afegits++;
      return g;
    }
    const data = { ...a.data };
    for (const k of CAMPS_ATLES) delete data[k];
    const nou: NodeDoc = { ...a, ...g, position: a.position, data: { ...data, ...g.data } };
    if (a.parentId) nou.parentId = a.parentId;
    if (JSON.stringify(pick(a.data, CAMPS_ATLES)) !== JSON.stringify(pick(g.data, CAMPS_ATLES))) actualitzats++;
    return nou;
  });
  const eliminats = [...anteriors.keys()].filter((id) => !generats.has(id)).length;
  // Grups (parentId) que ja no existeixen: el node passa a l'arrel
  const ids = new Set([...propis.map((n) => n.id), ...conservats.map((n) => n.id), ...nodesAtles.map((n) => n.id)]);
  const nodes = [...propis, ...conservats, ...nodesAtles].map((n) => {
    if (n.parentId && !ids.has(n.parentId)) {
      const c = { ...n };
      delete c.parentId;
      return c;
    }
    return n;
  });
  const edgesPropies = (base.edges ?? []).filter((e) => !esEdgeAtles(e) && ids.has(e.source) && ids.has(e.target));
  const idsGenerades = new Set(generat.edges.map((e) => e.id));
  const edgesConservades = (base.edges ?? []).filter(
    (e) => esEdgeAtles(e) && !idsGenerades.has(e.id) && (idsConservats.has(e.source) || idsConservats.has(e.target)) && ids.has(e.source) && ids.has(e.target)
  );
  return {
    doc: { ...base, versio: base.versio || 1, nodes, edges: [...edgesPropies, ...edgesConservades, ...generat.edges] },
    resum: { afegits, actualitzats, eliminats, propis: propis.length },
  };
}

function pick(o: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (o[k] !== undefined) out[k] = o[k];
  return out;
}

/**
 * Desat des de l'editor: els camps gestionats per l'Atles dels nodes vinculats es
 * restauren des de la versió desada (l'Atles mana, i un document emmascarat no pot
 * sobreescriure els noms reals). Un node nou que porti una marca de l'Atles (p. ex. una
 * còpia) perd la marca i passa a ser propi.
 */
export function protegeixNodesAtles<T extends DocOrganigrama>(entrant: T, desat: DocOrganigrama | null): T {
  const anteriors = new Map((desat?.nodes ?? []).filter((n) => marcaAtles(n)).map((n) => [n.id, n]));
  const nodes = entrant.nodes.map((n) => {
    const a = anteriors.get(n.id);
    if (a) {
      const data = { ...n.data };
      for (const k of CAMPS_ATLES) delete data[k];
      return { ...n, data: { ...data, ...pick(a.data, CAMPS_ATLES) } };
    }
    if (n.data && "atles" in n.data) {
      const data = { ...n.data };
      delete data.atles;
      return { ...n, data };
    }
    return n;
  });
  const idsAtles = new Set(anteriors.keys());
  const edges = entrant.edges.map((e) => {
    if (!esEdgeAtles(e) || (idsAtles.has(e.source) && idsAtles.has(e.target))) return e;
    const data = { ...(e.data ?? {}) };
    delete data.atles;
    return { ...e, data };
  });
  return { ...entrant, nodes, edges };
}

// ─── Minimització ─────────────────────────────────────────────────────────────

export const NOM_EMMASCARAT = "Persona amb càrrec";

/**
 * Amaga els noms dels nodes de l'Atles dels àmbits que l'usuari no pot veure amb
 * `atles.organs` (els càrrecs públics, com els regidors, es mostren sempre).
 */
export function redactaNodesAtles<T extends DocOrganigrama>(doc: T, potVeureNoms: (ambitId: string) => boolean): T {
  let canvi = false;
  const nodes = doc.nodes.map((n) => {
    const m = marcaAtles(n);
    if (!m || potVeureNoms(m.ambitId)) return n;
    canvi = true;
    const data = { ...n.data };
    delete data.email;
    delete data.telefon;
    delete data.notes;
    delete data.fotoUrl;
    delete data.userId;
    delete data.personId;
    if (m.tipus === "carrec" && !m.public) data.nom = data.estat === "VACANT" ? "Vacant" : NOM_EMMASCARAT;
    if (m.tipus === "organ" && Array.isArray(data.membres)) {
      data.membres = (data.membres as Array<Record<string, unknown>>).map((x) => ({ ...x, nom: x.vacant ? "Vacant" : NOM_EMMASCARAT }));
    }
    return { ...n, data };
  });
  return canvi ? { ...doc, nodes } : doc;
}

// ─── Empremta (detecció de canvis a l'Atles) ──────────────────────────────────

/** Empremta estable del contingut de l'Atles d'un document (sense posicions ni estil). */
export function empremta(doc: DocOrganigrama): string {
  const parts = doc.nodes
    .filter((n) => marcaAtles(n))
    .map((n) => `${n.id}|${JSON.stringify(pick(n.data, CAMPS_ATLES))}`)
    .sort();
  const arestes = doc.edges.filter(esEdgeAtles).map((e) => `${e.source}>${e.target}`).sort();
  const text = parts.join("\n") + "\n#\n" + arestes.join("\n");
  // FNV-1a 64 bits (dues meitats de 32) en hexadecimal
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x01000193 + 2) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0") + text.length.toString(16);
}

/** Nom per defecte d'un organigrama vinculat. */
export function nomOrganigramaAtles(abast: AbastOrganigramaAtles, nom: string, nivell?: string | null): string {
  if (abast === "ORGAN") return nom;
  if (abast === "AMBIT") return `Organització · ${nom}`;
  const fins = nivell ? ` (fins a ${ETIQUETA_NIVELL[nivell] ?? nivell.toLowerCase()})` : "";
  return `Estructura del partit · ${nom}${fins}`;
}

export const ETIQUETA_NIVELL: Readonly<Record<string, string>> = {
  NACIONAL: "nacional",
  VEGUERIA: "vegueries",
  COMARCA: "comarques",
  DISTRICTE: "districtes",
  LOCAL: "locals",
  BARRI: "barris",
};

/** Àmbit de l'organigrama (enum OrganigramaAmbit) segons el nivell orgànic. */
export function ambitOrganigramaDeNivell(nivell: string | null | undefined): "NACIONAL" | "VEGUERIA" | "COMARCAL" | "LOCAL" | "SECTORIAL" | "ALTRE" {
  switch (nivell) {
    case "NACIONAL":
      return "NACIONAL";
    case "VEGUERIA":
      return "VEGUERIA";
    case "COMARCA":
    case "DISTRICTE":
      return "COMARCAL";
    case "LOCAL":
    case "BARRI":
      return "LOCAL";
    case "SECTORIAL":
      return "SECTORIAL";
    default:
      return "ALTRE";
  }
}

/** Nivell orgànic natural d'un tipus d'àmbit. */
export function nivellDeTipusAmbit(tipus: string): string {
  return ({ CATALUNYA: "NACIONAL", VEGUERIA: "VEGUERIA", DEMARCACIO: "COMARCA", MUNICIPI: "LOCAL", DISTRICTE: "DISTRICTE", BARRI: "BARRI" } as Record<string, string>)[tipus] ?? "LOCAL";
}

/** Inclou un òrgan d'aquest nivell en un ARBRE fins a `nivellMax`? */
export function nivellInclos(nivell: string, nivellMax: string | null | undefined): boolean {
  if (!nivellMax) return true;
  return (ORDRE_NIVELL[nivell] ?? 9) <= (ORDRE_NIVELL[nivellMax] ?? 9);
}

// ─── Contracte de l'API (/api/organigrama/atles, /api/organigrama/[id]/atles) ─

export interface OrganigramaAtlesVincle {
  abast: AbastOrganigramaAtles;
  ambitId: string | null;
  ambitNom: string | null;
  organId: string | null;
  organNom: string | null;
  nivell: string | null;
  sincronitzatAt: string | null;
}

export interface OrganigramaAtlesEstat extends OrganigramaAtlesVincle {
  /** El contingut de l'Atles ha canviat des de l'última sincronització */
  desactualitzat: boolean;
  /** Pot sincronitzar (organigrama EDIT + atles.organs VIEW) */
  potSincronitzar: boolean;
  /** Pot obrir la fitxa a l'Atles */
  potVeureAtles: boolean;
}

export interface OrganigramaAtlesCrea {
  abast: AbastOrganigramaAtles;
  ambitId?: string;
  organId?: string;
  nivell?: string;
  nom?: string;
}

export interface OrganigramaAtlesSincronitzacio {
  id: string;
  revisio: number;
  resum: ResumFusio;
}

/** Organigrames vinculats a un àmbit o òrgan (per al botó «Veure a l'Organigrama»). */
export interface OrganigramaAtlesLlista {
  organigrames: Array<{ id: string; nom: string; abast: AbastOrganigramaAtles; ambitId: string | null; organId: string | null; updatedAt: string }>;
  potCrear: boolean;
}
