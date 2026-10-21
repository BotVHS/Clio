/**
 * Anàlisi de les respostes de datoscif.es (funcions pures, sense xarxa).
 *
 * datoscif no té API pública: són les crides AJAX internes del seu web
 * (/sugerencias.ajax i /filtros.ajax) i l'HTML de les fitxes. Els formats
 * no estan documentats, així que tot és tolerant: camps absents → null, i
 * una forma inesperada llança ErrorFormatDatoscif (compta com a error del node,
 * no atura el rastreig). Vegeu docs/investigacio/README.md.
 */

import * as cheerio from "cheerio";

export class ErrorFormatDatoscif extends Error {}

/** datoscif ha bloquejat l'accés (pàgina «Acceso restringido», 403/429, captcha...) */
export class DatoscifBloquejat extends Error {
  constructor(message = "datoscif ha bloquejat l'accés (Acceso restringido)") {
    super(message);
  }
}

export type TipusDatoscif = "EMPRESA" | "PERSONA";

export interface Suggeriment {
  slug: string;
  nom: string;
  tipus: TipusDatoscif;
  uri: string | null;
  nomNou: string | null;
}

export interface NodeVinculacio {
  slug: string;
  nom: string;
  tipus: TipusDatoscif;
  uri: string | null;
  nivell: number;
  fins: string | null;
  robinson: boolean;
}

export interface LinkVinculacio {
  origen: string;
  desti: string;
  carrec: string;
  organAdmin: string | null;
  fins: string | null;
  nivell: number;
}

export interface Carrec {
  carrec: string;
  carrecAbrev: string | null;
  empresaSlug: string;
  empresaNom: string;
  empresaUri: string | null;
  titularSlug: string;
  titularNom: string;
  titularUri: string | null;
  titularTipus: TipusDatoscif;
  desde: string | null;
  fins: string | null;
}

export interface PaginaCarrecs {
  total: number;
  pagina: number;
  pagines: number;
  carrecs: Carrec[];
}

export interface Fitxa {
  nom: string | null;
  cif: string | null;
  adreca: string | null;
  codiPostal: string | null;
  municipi: string | null;
  provincia: string | null;
  capitalSocial: string | null;
  telefon: string | null;
  objecteSocial: string | null;
  formaJuridica: string | null;
  dataConstitucio: string | null;
  estatEmpresa: string | null;
  /** Totes les parelles etiqueta → valor trobades */
  camps: Record<string, string>;
  /** Testimoni de paginació dels actes del BORME (#actos_tabla[data-token]) */
  tokenActes: string | null;
}

const str = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s && s !== "null" && s !== "undefined" ? s : null;
};
const tipusDe = (v: unknown): TipusDatoscif => (String(v) === "2" ? "PERSONA" : "EMPRESA");
/** Treu el prefix de ruta d'un slug («/empresa/x» → «x») */
export const slugDe = (v: unknown): string | null => {
  const s = str(v);
  if (!s) return null;
  return s.replace(/^https?:\/\/[^/]+/, "").replace(/^\/(empresa|directivo)\//, "").replace(/^\/+|\/+$/g, "") || null;
};

/** Detecta pàgines de bloqueig o HTML quan s'esperava JSON */
export function esBloqueig(status: number, cos: string, esperaJson: boolean): boolean {
  if (status === 403 || status === 429 || status === 503) return true;
  const inici = cos.slice(0, 4000).toLowerCase();
  if (inici.includes("acceso restringido") || inici.includes("captcha") || inici.includes("access denied") || inici.includes("too many requests")) return true;
  if (esperaJson && /^\s*</.test(cos)) return true;
  return false;
}

function json(cos: string): unknown {
  if (!cos.trim()) return null;
  try {
    return JSON.parse(cos);
  } catch {
    throw new ErrorFormatDatoscif("Resposta de datoscif que no és JSON");
  }
}

function comprovaError(d: unknown) {
  if (d && typeof d === "object" && "error_no" in d) {
    const n = Number((d as { error_no: unknown }).error_no);
    if (n && n !== 0) throw new ErrorFormatDatoscif(`datoscif error ${n}: ${String((d as { error?: unknown }).error ?? "")}`.trim());
  }
}

/** Busca la primera llista d'objectes dins d'una resposta (la forma exacta pot variar) */
function llista(d: unknown, claus: string[]): Record<string, unknown>[] {
  if (Array.isArray(d)) return d.filter((x) => x && typeof x === "object") as Record<string, unknown>[];
  if (d && typeof d === "object") {
    for (const k of claus) {
      const v = (d as Record<string, unknown>)[k];
      if (Array.isArray(v)) return v.filter((x) => x && typeof x === "object") as Record<string, unknown>[];
      if (v && typeof v === "object") {
        const dins = llista(v, claus);
        if (dins.length) return dins;
      }
    }
  }
  return [];
}

export function parseSuggeriments(cos: string): Suggeriment[] {
  const d = json(cos);
  if (d === null) return [];
  comprovaError(d);
  return llista(d, ["datos", "data", "resultados", "sugerencias"])
    .map((r) => {
      const slug = slugDe(r.url) ?? slugDe(r.uri);
      const nom = str(r.nombre);
      if (!slug || !nom) return null;
      return { slug, nom, tipus: tipusDe(r.tipo_entidad), uri: str(r.uri), nomNou: str(r.nombre_new) };
    })
    .filter((x): x is Suggeriment => !!x);
}

export function parseVinculacions(cos: string): { nodes: NodeVinculacio[]; links: LinkVinculacio[] } {
  const d = json(cos);
  if (d === null) return { nodes: [], links: [] };
  comprovaError(d);
  const nodes = llista(d, ["nodes", "datos", "data"])
    .map((n) => {
      const slug = slugDe(n.id) ?? slugDe(n.url) ?? slugDe(n.uri);
      if (!slug) return null;
      return {
        slug,
        nom: str(n.nombre) ?? slug,
        tipus: tipusDe(n.tipo_entidad),
        uri: str(n.uri),
        nivell: Number(n.nivel) > 0 ? Number(n.nivel) : 1,
        fins: str(n.hasta),
        robinson: n.robinson === true || n.robinson === 1 || n.robinson === "1" || n.robinson === "true",
      };
    })
    .filter((x): x is NodeVinculacio => !!x);
  const links = llista(d, ["links", "edges"])
    .map((l) => {
      // D3 pot haver substituït source/target per l'objecte node
      const ref = (v: unknown) => (v && typeof v === "object" ? slugDe((v as Record<string, unknown>).id) : slugDe(v));
      const origen = ref(l.source);
      const desti = ref(l.target);
      if (!origen || !desti) return null;
      return {
        origen,
        desti,
        carrec: str(l.relacion) ?? "Vinculat",
        organAdmin: str(l.cargo_organo_admin),
        fins: str(l.hasta),
        nivell: Number(l.nivel) > 0 ? Number(l.nivel) : 1,
      };
    })
    .filter((x): x is LinkVinculacio => !!x);
  return { nodes, links };
}

export function parseCarrecs(cos: string): PaginaCarrecs {
  const d = json(cos);
  if (d === null) return { total: 0, pagina: 1, pagines: 0, carrecs: [] };
  comprovaError(d);
  const o = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  const carrecs = llista(d, ["datos", "data"])
    .map((r) => {
      const empresaSlug = slugDe(r.empresa_url) ?? slugDe(r.empresa_uri);
      const titularSlug = slugDe(r.persona_url) ?? slugDe(r.persona_uri);
      if (!empresaSlug || !titularSlug) return null;
      return {
        carrec: str(r.cargo) ?? str(r.cargo_singular) ?? str(r.cargo_abreviatura) ?? "Càrrec",
        carrecAbrev: str(r.cargo_abreviatura),
        empresaSlug,
        empresaNom: str(r.empresa_nombre) ?? empresaSlug,
        empresaUri: str(r.empresa_uri),
        titularSlug,
        titularNom: str(r.persona_nombre) ?? titularSlug,
        titularUri: str(r.persona_uri),
        titularTipus: tipusDe(r.persona_tipo_entidad ?? 2),
        desde: str(r.desde),
        fins: str(r.hasta),
      };
    })
    .filter((x): x is Carrec => !!x);
  return {
    total: Number(o.num_registros) || carrecs.length,
    pagina: Number(o.pagina) || 1,
    pagines: Number(o.num_paginas) || (carrecs.length ? 1 : 0),
    carrecs,
  };
}

// ─── Fitxa HTML ────────────────────────────────────────────────────────────────

const ETIQUETES: [keyof Omit<Fitxa, "camps" | "tokenActes" | "nom">, RegExp][] = [
  ["cif", /^(c\.?i\.?f\.?|n\.?i\.?f\.?)(\s|$|:)/i],
  ["adreca", /^(domicilio|direcci[oó]n|domicili|adre[cç]a)/i],
  ["codiPostal", /^(c[oó]digo postal|c\.?p\.?)(\s|$|:)/i],
  ["municipi", /^(municipio|localidad|poblaci[oó]n|municipi)/i],
  ["provincia", /^(provincia|prov[ií]ncia)/i],
  ["capitalSocial", /^capital/i],
  ["telefon", /^(tel[eé]fono|tel\.|tel[eè]fon)/i],
  ["objecteSocial", /^(objeto social|objecte social|actividad|objeto)/i],
  ["formaJuridica", /^(forma jur[ií]dica|tipo de sociedad|forma social)/i],
  ["dataConstitucio", /^(fecha (de )?constituci[oó]n|constituci[oó]n|fecha de inicio|inicio de actividad|data de constituci[oó])/i],
  ["estatEmpresa", /^(estado|situaci[oó]n|estat)(\s|$|:)/i],
];

const net = (s: string) => s.replace(/\s+/g, " ").replace(/^[:\s]+|[:\s]+$/g, "").trim();

/**
 * Extreu les dades bàsiques de la fitxa d'una empresa. L'HTML de datoscif no
 * està documentat, així que es busquen parelles etiqueta → valor en totes les
 * formes habituals (dt/dd, th/td, «<strong>Etiqueta:</strong> valor», itemprop
 * i JSON-LD de schema.org).
 */
export function parseFitxa(html: string): Fitxa {
  const $ = cheerio.load(html);
  const camps: Record<string, string> = {};
  const posa = (etiqueta: string, valor: string) => {
    const e = net(etiqueta).replace(/:$/, "");
    const v = net(valor);
    if (!e || !v || e.length > 60 || v.length > 4000 || camps[e]) return;
    camps[e] = v;
  };

  $("dt").each((_, el) => posa($(el).text(), $(el).next("dd").text()));
  $("tr").each((_, el) => {
    const cel = $(el).children("th,td");
    if (cel.length === 2) posa($(cel[0]).text(), $(cel[1]).text());
  });
  $("strong,b,label,span.label,.etiqueta,.label").each((_, el) => {
    const t = net($(el).text());
    if (!t.endsWith(":") && !/^[A-ZÁÉÍÓÚa-záéíóú .]{2,40}$/.test(t)) return;
    const pare = $(el).parent();
    const resta = net(pare.text().replace($(el).text(), ""));
    if (resta) posa(t, resta);
    else {
      const seg = $(el).next();
      if (seg.length) posa(t, seg.text());
    }
  });
  $("[itemprop]").each((_, el) => {
    const p = $(el).attr("itemprop")!;
    const v = $(el).attr("content") ?? $(el).text();
    posa(`itemprop:${p}`, v);
  });

  // JSON-LD
  const ld: Record<string, unknown>[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const d = JSON.parse($(el).contents().text());
      for (const x of Array.isArray(d) ? d : [d]) if (x && typeof x === "object") ld.push(x);
    } catch { /* ignora */ }
  });

  const fitxa: Fitxa = {
    nom: null, cif: null, adreca: null, codiPostal: null, municipi: null, provincia: null, capitalSocial: null,
    telefon: null, objecteSocial: null, formaJuridica: null, dataConstitucio: null, estatEmpresa: null,
    camps, tokenActes: $("#actos_tabla").attr("data-token") ?? null,
  };
  for (const [etiqueta, valor] of Object.entries(camps)) {
    const e = etiqueta.replace(/^itemprop:/, "");
    for (const [camp, re] of ETIQUETES) if (!fitxa[camp] && re.test(e)) fitxa[camp] = valor;
  }
  for (const o of ld) {
    const adr = (o.address && typeof o.address === "object" ? o.address : {}) as Record<string, unknown>;
    fitxa.nom ??= str(o.legalName) ?? str(o.name);
    fitxa.cif ??= str(o.taxID) ?? str(o.vatID);
    fitxa.adreca ??= str(adr.streetAddress);
    fitxa.codiPostal ??= str(adr.postalCode);
    fitxa.municipi ??= str(adr.addressLocality);
    fitxa.provincia ??= str(adr.addressRegion);
    fitxa.telefon ??= str(o.telephone);
    fitxa.dataConstitucio ??= str(o.foundingDate);
  }
  fitxa.nom ??= net($("h1").first().text()) || null;
  // CIF dins el text si no s'ha trobat amb etiqueta
  if (!fitxa.cif) {
    const m = $("body").text().match(/\b(?:CIF|NIF)[:\s]*([A-HJ-NP-SUVW]-?\d{7}-?[0-9A-J])\b/i);
    if (m) fitxa.cif = m[1].replace(/-/g, "").toUpperCase();
  }
  if (fitxa.cif) fitxa.cif = fitxa.cif.replace(/[\s-]/g, "").toUpperCase();
  if (!fitxa.codiPostal && fitxa.adreca) fitxa.codiPostal = fitxa.adreca.match(/\b(0[1-9]|[1-4]\d|5[0-2])\d{3}\b/)?.[0] ?? null;
  return fitxa;
}
