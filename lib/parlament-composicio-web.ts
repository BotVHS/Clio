/**
 * Composició del Parlament des de parlament.cat (grups i diputats) — part pura.
 *
 * Port a TypeScript de scripts/parlament-composicio.py (mateixes pàgines, mateix
 * format de sortida JSON v1): llista de grups, pàgina de cada grup (membres i
 * càrrecs), composició actual del Ple (contrast) i fitxa de cada diputat
 * (filiació, càrrecs, contacte, biografia). El resultat passa per
 * parseComposicioJson() i s'importa amb importarComposicio()
 * (lib/parlament-composicio-server.ts), igual que una importació manual.
 *
 * Sense xarxa: la descàrrega i la font de sincronització són a
 * lib/parlament-sync-composicio.ts. Provat amb mostres reals a
 * __tests__/fixtures/parlament-composicio/.
 */

import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";

export const COMPOSICIO_BASE = "https://www.parlament.cat";
export const URL_GRUPS = `${COMPOSICIO_BASE}/web/composicio/grups-parlamentaris/index.html`;
export const urlGrup = (codi: string, leg: string) =>
  `${COMPOSICIO_BASE}/web/composicio/grups-parlamentaris/grup-parlamentari/index.html?p_codi=${codi}&p_legislatura=${leg}`;
export const urlFitxa = (codi: string) => `${COMPOSICIO_BASE}/web/composicio/diputats-fitxa/index.html?p_codi=${codi}`;
export const URL_PLE = `${COMPOSICIO_BASE}/web/composicio/ple-parlament/composicio-actual/index.html`;

/** Colors orientatius per sigles (els mateixos que l'script). */
export const COLORS_GRUPS: Record<string, string> = {
  "PSC-Units": "#e73b39", Junts: "#00c3b2", ERC: "#ffb232", PPC: "#1d84ce",
  VOX: "#63be21", Comuns: "#c3113b", "CUP-DT": "#ffed00", Mixt: "#1e3a8a",
};

const SIGLES_PER_NOM: Array<[string, string]> = [
  ["Socialistes", "PSC-Units"], ["Junts", "Junts"], ["Esquerra Republicana", "ERC"],
  ["Partit Popular", "PPC"], ["VOX", "VOX"], ["Comuns", "Comuns"],
  ["Candidatura d'Unitat Popular", "CUP-DT"], ["Grup Mixt", "Mixt"],
];

// ─── Utilitats ────────────────────────────────────────────────────────────────

export function norm(s: string | null | undefined): string {
  return (s ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
}

function decode(s: string): string {
  return cheerio.load(`<p>${s}</p>`)("p").text();
}

function absurl(u: string | null | undefined): string | null {
  if (!u) return null;
  const t = decode(u).trim();
  if (t.startsWith("//")) return `https:${t}`;
  if (t.startsWith("/")) return `${COMPOSICIO_BASE}${t}`;
  return t;
}

function qparam(u: string | null | undefined, name: string): string | null {
  const m = (u ?? "").match(new RegExp(`[?&](?:amp;)?${name}=([^&#]+)`));
  return m ? m[1] : null;
}

function iso(d: string | null | undefined): string | null {
  const m = (d ?? "").trim().match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

const TRACTAMENTS = /^(?:M\.\s*H\.|Molt Hble\.|H\.|Il·lm[a]?\.|Il\.lm[a]?\.|I\.|Excm[a]?\.)\s*(?:Sr\.|Sra\.)\s*/;

export function splitTractament(s: string): { tractament: string | null; nom: string } {
  const t = norm(s);
  let m = t.match(TRACTAMENTS);
  if (m) return { tractament: m[0].trim(), nom: t.slice(m[0].length).trim() };
  m = t.match(/^(Sr\.|Sra\.)\s*/);
  if (m) return { tractament: m[0].trim(), nom: t.slice(m[0].length).trim() };
  return { tractament: null, nom: t };
}

const PARTICLES = new Set(["i", "y", "de", "del", "la", "las", "los", "el", "dels", "d'", "van", "von", "da", "dos", "ben"]);
const NOMS_EXCEPCIONS: Record<string, [string, string]> = {
  "Ignacio Garriga Vaz de Concicao": ["Ignacio", "Garriga Vaz de Concicao"],
};

/** Heurística de l'script: els dos darrers cognoms (amb partícules) són cognoms. */
export function splitNom(full: string): { nom: string; cognoms: string } {
  const exc = NOMS_EXCEPCIONS[full];
  if (exc) return { nom: exc[0], cognoms: exc[1] };
  const toks = full.split(/\s+/).filter(Boolean);
  if (toks.length <= 2) return { nom: toks[0] ?? "", cognoms: toks.slice(1).join(" ") };
  let i = toks.length;
  let cognoms = 0;
  while (i > 1 && cognoms < 2) {
    i -= 1;
    cognoms += 1;
    while (i > 1 && PARTICLES.has(toks[i - 1].toLowerCase())) i -= 1;
  }
  if (i < 1) i = 1;
  return { nom: toks.slice(0, i).join(" "), cognoms: toks.slice(i).join(" ") };
}

export interface Periode {
  carrec: string;
  desde: string | null;
  fins: string | null;
}

/** "Membre. Alta: 10.06.2024, BOPC, 3. Baixa: 19.08.2024. President. Alta: 19.08.2024." */
export function parsePeriodes(text: string): Periode[] {
  const t = text.replace(/Repr\. /g, "Representant ");
  const out: Periode[] = [];
  const re = /([^.]+?)\.\s*Alta:?\s*(\d{1,2}\.\d{1,2}\.\d{4})(.*?)(?=(?:[^.]+?\.\s*Alta:)|$)/g;
  for (const m of Array.from(t.matchAll(re))) {
    const baixa = m[3].match(/Baixa:?\s*(\d{1,2}\.\d{1,2}\.\d{4})/);
    out.push({ carrec: norm(m[1]).replace(/^[.,\s]+|[.,\s]+$/g, ""), desde: iso(m[2]), fins: baixa ? iso(baixa[1]) : null });
  }
  return out;
}

// ─── Grups ────────────────────────────────────────────────────────────────────

export interface GrupIndex {
  codi: string;
  nom: string;
  sigles: string | null;
}

export function parseGrupsIndex(html: string, leg: string): GrupIndex[] {
  const out: GrupIndex[] = [];
  const re = /(?:<a name="([^"]+)"><\/a>\s*)?<li[^>]*>\s*<h3><a href="([^"]*grup-parlamentari\/index\.html\?[^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  for (const m of Array.from(html.matchAll(re))) {
    const href = decode(m[2]);
    const pLeg = qparam(href, "p_legislatura");
    if (pLeg !== null && pLeg !== leg) continue;
    const codi = qparam(href, "p_codi");
    if (!codi) continue;
    const nom = norm(decode(m[3].replace(/<[^>]+>/g, "")));
    let sigles = m[1] ? m[1].replace(/^(GP|G)_/, "") : null;
    if (!sigles) sigles = SIGLES_PER_NOM.find(([k]) => nom.toLowerCase().includes(k.toLowerCase()))?.[1] ?? null;
    out.push({ codi, nom, sigles });
  }
  return out;
}

export interface MembreGrup {
  codi: string;
  nomComplet: string;
  tractament: string | null;
  carrecGrup: string | null;
  foto: string | null;
}

export interface InfoGrup {
  email: string | null;
  logo: string | null;
  membres: MembreGrup[];
}

export function parseGrup(html: string): InfoGrup {
  const $ = cheerio.load(html);
  const mail = $("ul.grup_parla_list a[href^='mailto:']").first().attr("href");
  const logo = $("img.composicio_logo_gp").first().attr("src");
  const membres: MembreGrup[] = [];
  const vistos = new Set<string>();
  $("h2 a[href*='diputats-fitxa']").each((_, a) => {
    const href = $(a).attr("href") ?? "";
    const codi = qparam(href, "p_codi");
    if (!codi || vistos.has(codi)) return;
    vistos.add(codi);
    const li = $(a).closest("li");
    let carrec: string | null = null;
    li.find("p.marg-0").each((__, p) => {
      const t = norm($(p).text());
      if (t) carrec = t;
    });
    const { tractament, nom } = splitTractament($(a).text());
    membres.push({ codi, nomComplet: nom, tractament, carrecGrup: carrec, foto: absurl(li.find("img.foto_fitxa").first().attr("src")) });
  });
  return { email: mail ? mail.slice(7).trim() : null, logo: absurl(logo), membres };
}

/** Composició actual del Ple: codi → nom (amb tractament). */
export function parsePle(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of Array.from(html.matchAll(/diputats-fitxa\/index\.html\?p_codi=(\d+)[^"]*"[^>]*>([^<]+)<\/a>/g))) {
    if (!out.has(m[1])) out.set(m[1], norm(decode(m[2])));
  }
  return out;
}

// ─── Fitxa de diputat ─────────────────────────────────────────────────────────

const XARXA_CLASSES: Record<string, string> = {
  twitter: "x", x: "x", instagram: "instagram", facebook: "facebook", tiktok: "tiktok",
  youtube: "youtube", linkedin: "linkedin", bluesky: "bluesky", telegram: "telegram",
  mastodon: "mastodon", threads: "threads", flickr: "flickr",
};
const XARXA_DOMINIS: Array<[string, string]> = [
  ["twitter.com", "x"], ["x.com", "x"], ["instagram.com", "instagram"], ["facebook.com", "facebook"],
  ["tiktok.com", "tiktok"], ["youtube.com", "youtube"], ["youtu.be", "youtube"], ["linkedin.com", "linkedin"],
  ["bsky.app", "bluesky"], ["t.me", "telegram"], ["telegram.me", "telegram"], ["threads.net", "threads"],
];

export interface CarrecFitxa {
  organ: string;
  carrec: string;
  desde: string | null;
  fins: string | null;
  url: string | null;
  context?: string;
}

export interface FitxaDiputat {
  codi: string;
  nomComplet: string;
  tractament: string | null;
  foto: string | null;
  circumscripcio: string | null;
  partit: string | null;
  llistaElectoral: string | null;
  grupCodiFitxa: string | null;
  periodesGrup: Periode[];
  carrecs: CarrecFitxa[];
  email: string | null;
  web: string | null;
  xarxes: Record<string, string>;
  biografia: string | null;
}

/** Text propi d'un node excloent les sub-llistes (ul/ol). */
function ownText($: cheerio.CheerioAPI, el: Element): string {
  const parts: string[] = [];
  const walk = (n: AnyNode) => {
    if (n.type === "text") parts.push((n as unknown as { data: string }).data);
    else if (n.type === "tag" || n.type === "script" || n.type === "style") {
      const e = n as Element;
      if (["ul", "ol", "script", "style"].includes(e.name)) return;
      for (const c of e.children) walk(c);
    }
  };
  for (const c of el.children) walk(c);
  return norm(parts.join(""));
}

function parseCarrecLi($: cheerio.CheerioAPI, li: Element): CarrecFitxa[] {
  const out: CarrecFitxa[] = [];
  const a = $(li).children("a").first();
  const txt = ownText($, li);
  const organTxt = a.length ? norm(a.text()) : null;
  let organ: string;
  let rest: string;
  if (organTxt && txt.startsWith(organTxt)) {
    organ = organTxt;
    rest = txt.slice(organTxt.length).replace(/^[.\s]+/, "");
  } else {
    const m = txt.match(/^(.+?)\.\s+(?=[^.]*\.\s*Alta:)/);
    organ = m ? m[1] : txt;
    rest = m ? txt.slice(m[1].length).replace(/^[.\s]+/, "") : "";
  }
  for (const p of parsePeriodes(rest)) {
    out.push({ organ, carrec: p.carrec, desde: p.desde, fins: p.fins, url: a.length ? absurl(a.attr("href")) : null });
  }
  $(li).children("ul").children("li").each((_, sli) => {
    for (const c of parseCarrecLi($, sli as Element)) out.push({ ...c, context: c.context ?? organ });
  });
  return out;
}

export function parseFitxa(html: string, codi: string): FitxaDiputat {
  const $ = cheerio.load(html);
  const h1 = norm($("h1.titol_pagina").first().text());
  const { tractament, nom: nomH1 } = splitTractament(h1);
  let nom = nomH1;
  const seccio = (name: string) => $(`a[name="${name}"]`).first().nextAll("div.fitxa_parlamentari").first();

  const fil = seccio("filiacio");
  let foto: string | null = null;
  const img = fil.find("img.foto_fitxa").first();
  if (img.length) {
    foto = absurl(img.attr("src"));
    const alt = norm(img.attr("alt"));
    if (alt.startsWith("Fotografia de ")) nom = alt.slice("Fotografia de ".length);
  }
  const dl: Record<string, cheerio.Cheerio<Element>> = {};
  fil.find("dl").each((_, d) => {
    let key: string | null = null;
    $(d).children().each((__, c) => {
      const el = c as Element;
      if (el.name === "dt") key = norm($(el).text()).replace(/[:\s]+$/, "");
      else if (el.name === "dd" && key) dl[key] = $(el);
    });
  });
  const txt = (k: string) => (dl[k] ? norm(dl[k].text()) || null : null);
  const circ = txt("Circumscripció");
  let grupCodiFitxa: string | null = null;
  let periodesGrup: Periode[] = [];
  const gp = dl["Grup parlamentari"];
  if (gp) {
    const a = gp.find("a").first();
    const grupNom = a.length ? norm(a.text()) : null;
    grupCodiFitxa = a.length ? qparam(a.attr("href"), "p_codi") : null;
    let t = norm(gp.text());
    if (grupNom && t.startsWith(grupNom)) t = t.slice(grupNom.length).replace(/^[.\s]+/, "");
    periodesGrup = parsePeriodes(t);
  }

  const carrecs: CarrecFitxa[] = [];
  seccio("carrecs").children("ul").children("li").each((_, li) => {
    carrecs.push(...parseCarrecLi($, li as Element));
  });

  const xarxes: Record<string, string> = {};
  let web: string | null = null;
  let email: string | null = null;
  seccio("contacte").find("li").each((_, li) => {
    const a = $(li).find("a").first();
    const href = absurl(a.attr("href") ?? "");
    if (!href) return;
    if (href.startsWith("mailto:")) {
      email = email ?? href.slice(7).trim();
      return;
    }
    const classes = ($(li).attr("class") ?? "").split(/\s+/);
    let kind = classes.map((c) => XARXA_CLASSES[c]).find(Boolean) ?? null;
    if (!kind) {
      const host = href.replace(/^https?:\/\/(www\.)?/, "").split("/")[0].toLowerCase();
      kind = XARXA_DOMINIS.find(([d]) => host === d || host.endsWith(`.${d}`))?.[1] ?? null;
    }
    if (kind) {
      if (!xarxes[kind]) xarxes[kind] = href;
    } else if (!web) web = href;
  });

  // Biografia: primer bloc de naixement/formació (com l'script), retallat a ~700 caràcters
  const bio: Array<{ titol: string | null; text: string }> = [];
  const bioDiv = seccio("biografia");
  let cur: { titol: string | null; text: string } | null = null;
  bioDiv.find("h3, p.text").each((_, el) => {
    const e = el as Element;
    if (e.name === "h3") {
      cur = { titol: norm($(e).text()), text: "" };
      bio.push(cur);
    } else if ($(e).find("h3").length === 0) {
      const t = norm($(e).text());
      if (!t) return;
      if (!cur) {
        cur = { titol: null, text: "" };
        bio.push(cur);
      }
      cur.text = `${cur.text} ${t}`.trim();
    }
  });
  let biografia: string | null = null;
  if (bio.length) {
    const parts = bio.filter((s) => s.titol === null || /^(Naixement|Formació)/.test(s.titol ?? "")).map((s) => s.text).filter(Boolean);
    let short = parts.join(" ") || bio[0].text;
    if (short.length > 700) {
      const cut = short.slice(0, 700);
      short = cut.includes(". ") ? cut.slice(0, cut.lastIndexOf(". ") + 1) : `${cut}…`;
    }
    biografia = short || null;
  }

  return {
    codi,
    nomComplet: nom,
    tractament,
    foto,
    circumscripcio: circ ? circ.replace(/^Circumscripció electoral de\s*/, "").trim() || circ : null,
    partit: txt("Partit Polític"),
    llistaElectoral: txt("Llista Electoral"),
    grupCodiFitxa,
    periodesGrup,
    carrecs,
    email,
    web,
    xarxes,
    biografia,
  };
}

/** (càrrec actual al grup, data d'alta més antiga al grup) */
export function carrecActual(periodes: Periode[]): { carrec: string | null; alta: string | null } {
  if (!periodes.length) return { carrec: null, alta: null };
  const actius = periodes.filter((p) => !p.fins);
  const altes = periodes.map((p) => p.desde).filter((d): d is string => !!d).sort();
  return { carrec: actius.length ? actius[actius.length - 1].carrec : null, alta: altes[0] ?? null };
}

// ─── Muntatge (format JSON v1) ───────────────────────────────────────────────

export interface GrupV1 {
  codi: string;
  nom: string;
  sigles: string | null;
  color: string | null;
  tipus: "GRUP" | "MIXT";
  grupPareCodi: null;
  nDiputats: number;
  carrecs: Array<{ carrec: string; diputatCodi: string; nom: string }>;
  url: string;
  dataConstitucio: null;
}

export interface DiputatV1 {
  codi: string;
  nom: string;
  cognoms: string;
  nomComplet: string;
  grupCodi: string | null;
  circumscripcio: string | null;
  partit: string | null;
  carrecGrup: string | null;
  carrecs: Array<{ organ: string; carrec: string; desde: string | null; fins: string | null }>;
  dataAlta: string | null;
  dataBaixa: null;
  email: string | null;
  web: string | null;
  xarxes: Record<string, string>;
  foto: string | null;
  biografia: string | null;
  url: string;
}

export function grupV1(g: GrupIndex, info: InfoGrup, leg: string): GrupV1 {
  return {
    codi: g.codi,
    nom: g.nom,
    sigles: g.sigles,
    color: (g.sigles && COLORS_GRUPS[g.sigles]) || null,
    tipus: /mixt/i.test(g.nom) ? "MIXT" : "GRUP",
    grupPareCodi: null,
    nDiputats: info.membres.length,
    carrecs: info.membres.filter((m) => m.carrecGrup).map((m) => ({ carrec: m.carrecGrup as string, diputatCodi: m.codi, nom: m.nomComplet })),
    url: urlGrup(g.codi, leg),
    dataConstitucio: null,
  };
}

/** Diputat en format v1 a partir de la fitxa i del que diu la pàgina del grup. */
export function diputatV1(codi: string, grupCodi: string | null, membre: Partial<MembreGrup> | null, fx: FitxaDiputat): DiputatV1 {
  const { carrec: cgFitxa, alta } = carrecActual(fx.periodesGrup);
  const nomComplet = fx.nomComplet || membre?.nomComplet || "";
  const { nom, cognoms } = splitNom(nomComplet);
  return {
    codi,
    nom,
    cognoms,
    nomComplet,
    grupCodi: grupCodi ?? fx.grupCodiFitxa,
    circumscripcio: fx.circumscripcio,
    partit: fx.partit ?? fx.llistaElectoral,
    carrecGrup: membre?.carrecGrup ?? (cgFitxa && cgFitxa !== "Membre" ? cgFitxa : null),
    carrecs: fx.carrecs.map((c) => ({ organ: c.organ, carrec: c.carrec, desde: c.desde, fins: c.fins })),
    dataAlta: alta,
    dataBaixa: null,
    email: fx.email,
    web: fx.web,
    xarxes: fx.xarxes,
    foto: fx.foto ?? membre?.foto ?? null,
    biografia: fx.biografia,
    url: urlFitxa(codi),
  };
}

/** Decodifica una resposta de parlament.cat (ISO-8859-1 per defecte a /web). */
export function decodeHtml(buf: Uint8Array, contentType?: string | null): string {
  const head = new TextDecoder("latin1").decode(buf.subarray(0, 3000));
  const charset = (contentType?.match(/charset=([\w-]+)/i)?.[1] ?? head.match(/charset=["']?([\w-]+)/i)?.[1] ?? "iso-8859-1").toLowerCase();
  try {
    return new TextDecoder(charset === "iso-8859-1" ? "windows-1252" : charset).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}
