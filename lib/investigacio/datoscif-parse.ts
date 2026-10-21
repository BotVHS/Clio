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
  /** Data de cessament; null = càrrec vigent */
  fins: string | null;
  actiu: boolean;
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
        actiu: !str(l.hasta),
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

// ─── Actes del BORME (HTML) ────────────────────────────────────────────────────

export interface Acte {
  /** dd/mm/aaaa (data de publicació al BORME) */
  data: string | null;
  tipus: string;
  /** Càrrecs afectats: «Consejero» → [{slug, nom, tipus}] */
  carrecs: { carrec: string; titulars: { slug: string; nom: string; tipus: TipusDatoscif }[] }[];
  /** Línies de text lliure (nou domicili, capital, objecte social...) */
  linies: string[];
  dadesRegistrals: string | null;
  cve: string | null;
  pdfUrl: string | null;
  registre: string | null;
}

const net = (s: string) => s.replace(/\s+/g, " ").trim();

function tipusDeHref(href: string | undefined): TipusDatoscif {
  return href?.startsWith("/directivo/") ? "PERSONA" : "EMPRESA";
}

/** Analitza un fragment HTML d'actes (`#actos_tabla` o el camp `html` de tipo=actos) */
export function parseActesHtml(html: string): Acte[] {
  const $ = cheerio.load(html);
  const out: Acte[] = [];
  $(".tipo-cargo").each((_, el) => {
    const b = $(el);
    const carrecs: Acte["carrecs"] = [];
    b.find(".bloque-tip-cargo").each((_, bl) => {
      const carrec = net($(bl).find(".bloque-tip-cargo-enc").text());
      const titulars: Acte["carrecs"][number]["titulars"] = [];
      $(bl).find(".bloque-tip-cargo-lis a[href]").each((_, a) => {
        const href = $(a).attr("href");
        const slug = slugDe(href);
        if (slug) titulars.push({ slug, nom: net($(a).text()), tipus: tipusDeHref(href) });
      });
      if (carrec) carrecs.push({ carrec, titulars });
    });
    const linies: string[] = [];
    b.find(".tip-cargo-cuer > ul > li, .tip-cargo-cuer > p").each((_, li) => {
      const t = net($(li).text());
      if (t) linies.push(t);
    });
    const dades = b.find(".tip-cargo-datos p").map((_, p) => net($(p).text())).get();
    const cveA = b.find(".tip-cargo-datos a.pdf-borme, .tip-cargo-datos a[href*='boe.es']").first();
    out.push({
      data: b.find("time").attr("datetime") ?? null,
      tipus: net(b.find(".tip-cargo-nom").text()) || "Acte",
      carrecs,
      linies,
      dadesRegistrals: dades.find((d) => /^datos registrales/i.test(d))?.replace(/^datos registrales:\s*/i, "") ?? null,
      cve: cveA.length ? net(cveA.text()) : null,
      pdfUrl: cveA.attr("href") ?? null,
      registre: net(b.find(".pie-registro").text()).replace(/^datos del registro mercantil de\s*/i, "") || null,
    });
  });
  return out;
}

export function parseActes(cos: string): { total: number; pagina: number; pagines: number; token: string | null; actes: Acte[] } {
  const d = json(cos);
  if (d === null) return { total: 0, pagina: 1, pagines: 0, token: null, actes: [] };
  comprovaError(d);
  const o = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  return {
    total: Number(o.num_registros) || 0,
    pagina: Number(o.pagina) || 1,
    pagines: Number(o.num_paginas) || 0,
    token: str(o.token),
    actes: typeof o.html === "string" ? parseActesHtml(o.html) : [],
  };
}

// ─── Fitxa HTML ────────────────────────────────────────────────────────────────

export interface Fitxa {
  nom: string | null;
  tipus: TipusDatoscif;
  cif: string | null;
  razoSocial: string | null;
  adreca: string | null;
  codiPostal: string | null;
  municipi: string | null;
  provincia: string | null;
  capitalSocial: string | null;
  /** Capital en euros, si s'ha pogut interpretar */
  capitalEur: number | null;
  telefon: string | null;
  objecteSocial: string | null;
  organAdministracio: string | null;
  /** activa / extinguida / ... (classe de la fitxa) */
  estatEmpresa: string | null;
  coordenades: { lat: number; lng: number } | null;
  /** Organigrama vigent: càrrec → titulars */
  organigrama: { carrec: string; titulars: { slug: string; nom: string; tipus: TipusDatoscif }[] }[];
  /** Primera pàgina de la taula de càrrecs (amb dates d'inici) */
  carrecs: { slug: string; nom: string; tipus: TipusDatoscif; carrec: string; desde: string | null; fins: string | null; desdeActe: string | null; finsActe: string | null }[];
  /** Comptadors: càrrecs actuals/antics/tots, per tipus de càrrec, actes per tipus; persona: càrrecs i empreses actius/inactius */
  comptadors: Record<string, number>;
  /** Codis de càrrec (per al filtre `cargo`): nom → codi */
  codisCarrec: Record<string, string>;
  /** Primera pàgina d'actes del BORME i testimoni per demanar la següent */
  actes: Acte[];
  tokenActes: string | null;
  /** Totes les parelles etiqueta → valor trobades */
  camps: Record<string, string>;
}

/** «1,156,263.90 Euros» / «3.006,00 €» → 1156263.9 */
export function capitalEnEuros(s: string | null): number | null {
  if (!s) return null;
  const m = s.replace(/\s/g, "").match(/[\d.,]+/);
  if (!m) return null;
  let n = m[0];
  const coma = n.lastIndexOf(",");
  const punt = n.lastIndexOf(".");
  if (coma > punt) n = n.replace(/\./g, "").replace(",", ".");
  else n = n.replace(/,/g, "");
  const v = Number(n);
  return Number.isFinite(v) ? v : null;
}

const comptador = (t: string) => {
  const m = t.match(/^(.*?)\s*\((\d+)\)\s*$/);
  return m ? { nom: net(m[1]), n: Number(m[2]) } : null;
};

/** Extreu les dades de la fitxa HTML d'una empresa (/empresa/slug) o persona (/directivo/slug) */
export function parseFitxa(html: string): Fitxa {
  const $ = cheerio.load(html);
  const camps: Record<string, string> = {};
  const posa = (etiqueta: string, valor: string) => {
    const e = net(etiqueta).replace(/:$/, "");
    const v = net(valor);
    if (!e || !v || e.length > 60 || v.length > 4000 || camps[e] !== undefined) return;
    camps[e] = v;
  };
  // Parelles <p><span>Etiqueta</span> <span>valor</span></p>
  $(".ficha-cargos-datos p, .ficha-cargos p").each((_, el) => {
    const sp = $(el).children("span");
    if (sp.length >= 2) posa($(sp[0]).text(), $(sp[1]).text());
  });
  // Formes genèriques (per si canvia l'HTML): dt/dd i th/td
  $("dt").each((_, el) => posa($(el).text(), $(el).next("dd").text()));
  // Persona: «Cargos activos: <span>2</span>»
  const comptadors: Record<string, number> = {};
  $(".ficha-inf-cargos p").each((_, el) => {
    const n = Number(net($(el).find("span").text()));
    const e = net($(el).clone().children().remove().end().text()).replace(/:$/, "");
    if (e && Number.isFinite(n)) comptadors[e] = n;
  });

  const v = (...claus: RegExp[]) => {
    for (const re of claus) for (const [k, val] of Object.entries(camps)) if (re.test(k)) return val;
    return null;
  };
  const prop = (p: string) => {
    const el = $(`[itemprop="${p}"], [itemprop="${p.toLowerCase()}"]`).first();
    return el.length ? net(el.attr("content") ?? el.text()) || null : null;
  };

  const esPersona = $(".ficha-cargos-persona").length > 0 || $('#tipo_entidad').attr("value") === "2";
  const organigrama: Fitxa["organigrama"] = [];
  $(".content-int-organigrama").each((_, el) => {
    const carrec = net($(el).find(".org-cargo").first().text());
    const vistos = new Set<string>();
    const titulars: Fitxa["organigrama"][number]["titulars"] = [];
    $(el).find(".bloque-organigrama a[href]").each((_, a) => {
      const href = $(a).attr("href");
      const slug = slugDe(href);
      if (!slug || vistos.has(slug)) return;
      vistos.add(slug);
      titulars.push({ slug, nom: net($(a).text()), tipus: $(a).attr("data-t") === "2" || href?.startsWith("/directivo/") ? "PERSONA" : "EMPRESA" });
    });
    if (carrec) organigrama.push({ carrec, titulars });
  });

  const carrecs: Fitxa["carrecs"] = [];
  $("#cargos_tabla tbody tr").each((_, tr) => {
    const a = $(tr).find("td.nom a[href]").first();
    const href = a.attr("href");
    const slug = slugDe(href);
    if (!slug) return;
    const desde = $(tr).find("td.desde");
    const fins = $(tr).find("td.hasta");
    carrecs.push({
      slug,
      nom: net(a.text()),
      tipus: a.attr("data-t") === "2" || href?.startsWith("/directivo/") ? "PERSONA" : "EMPRESA",
      carrec: net($(tr).find("td.carg").text()),
      desde: net(desde.text()) || null,
      fins: net(fins.text()) || null,
      desdeActe: desde.find("a").attr("href") ?? null,
      finsActe: fins.find("a").attr("href") ?? null,
    });
  });

  const codisCarrec: Record<string, string> = {};
  $("#cargos_cargo option").each((_, o) => {
    const c = comptador($(o).text());
    const val = $(o).attr("value");
    if (c && val && val !== "0") {
      codisCarrec[c.nom] = val;
      comptadors[`càrrec: ${c.nom}`] = c.n;
    }
  });
  $("#cargos_activos option").each((_, o) => {
    const c = comptador($(o).text());
    if (c) comptadors[`càrrecs ${c.nom.toLowerCase()}`] = c.n;
  });
  $("#actos_acto option, #actos_vinculados option").each((_, o) => {
    const c = comptador($(o).text());
    if (c && $(o).attr("value") !== "0") comptadors[`actes: ${c.nom}`] = c.n;
  });

  const mapa = $('a[href*="maps.google"]').attr("href")?.match(/q=\(?(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
  const estatClasse = ($(".ficha-cargos").attr("class") ?? "").split(/\s+/).find((c) => c && c !== "ficha-cargos") ?? null;
  const capital = v(/^capital/i);
  let cif = prop("taxID") ?? v(/^(cif|nif)$/i);
  if (cif) cif = cif.replace(/[\s-]/g, "").toUpperCase();

  return {
    nom: net($("h1").first().text()) || null,
    tipus: esPersona ? "PERSONA" : "EMPRESA",
    cif: cif || null,
    razoSocial: prop("legalName") ?? v(/^raz[oó]n social/i),
    adreca: prop("streetAddress") ?? v(/^direcci[oó]n|^domicilio/i),
    codiPostal: prop("postalCode") ?? v(/^c[oó]digo postal/i),
    municipi: prop("addressLocality") ?? v(/^municipio|^localidad/i),
    provincia: prop("addressRegion") ?? v(/^provincia/i),
    capitalSocial: capital,
    capitalEur: capitalEnEuros(capital),
    telefon: prop("telephone") ?? v(/^tel[eé]fono/i),
    objecteSocial: net($(".obj-social > div").eq(1).text()) || v(/^objeto social/i),
    organAdministracio: v(/^[oó]rgano administraci[oó]n/i),
    estatEmpresa: esPersona ? null : estatClasse,
    coordenades: mapa ? { lat: Number(mapa[1]), lng: Number(mapa[2]) } : null,
    organigrama,
    carrecs,
    comptadors,
    codisCarrec,
    actes: parseActesHtml($("#actos_tabla").html() ?? ""),
    tokenActes: $("#actos_tabla").attr("data-token") ?? null,
    camps,
  };
}
