/**
 * Agenda, sessions (Plens i Comissions), òrgans i Canal Parlament — part pura.
 *
 * Analitzadors de les pàgines públiques de parlament.cat (sense xarxa ni BD),
 * provats amb mostres reals a __tests__/fixtures/parlament-sessions/:
 *
 *  - Agenda setmanal (`/web/actualitat/sessions-organs/index.html?p_mode=S&p_data=DDMMAAAA`)
 *  - Ordre del dia (`/web/actualitat/ordre-dia/index.html?p_od0=…`)
 *  - Sessions tingudes i acords (`/web/activitat-parlamentaria/sessions-organs/sessions-tingudes/…`)
 *  - Llista de comissions i d'òrgans de la legislatura, i composició d'un òrgan
 *    (Mesa i grups amb portaveus)
 *  - Índexs de transcripcions en brut (Ple i comissions)
 *  - Canal Parlament (APEX app 700): llista de vídeos per agrupació, ítems de
 *    la pàgina de vídeo i intervencions amb marques de temps (`regio_estrats`)
 *  - Dataset obert «Intervencions del Govern al Parlament» (Socrata 7chp-hkce)
 *  - Resultats de votació publicats (acords de la Junta de Portaveus, DSPC i
 *    transcripcions: «aprovat per 99 vots a favor, 35 vots en contra i cap abstenció»)
 *
 * Les pàgines /web són ISO-8859-1: cal descodificar-les abans (textResposta de
 * lib/parlament-siap.ts ja ho fa).
 */

import * as cheerio from "cheerio";
import { normalitzaTram } from "./parlament-siap-core";
import type { OrganCarrec, OrganTipus, ResultatAcord } from "./parlament-sessions-labels";

export * from "./parlament-sessions-labels";

export const PARLAMENT_BASE = "https://www.parlament.cat";

// ─── Utilitats ────────────────────────────────────────────────────────────────

export function netejaText(s: string | null | undefined): string {
  return (s ?? "")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function absUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  const t = u.trim().replace(/&amp;/g, "&");
  if (!t || t.startsWith("javascript:")) return null;
  if (t.startsWith("//")) return `https:${t}`;
  if (t.startsWith("/")) return `${PARLAMENT_BASE}${t}`;
  if (t.startsWith("f?p=")) return `${PARLAMENT_BASE}/ext/${t}`;
  return t;
}

function decodeEntitats(s: string): string {
  return cheerio.load(`<p>${s}</p>`)("p").text();
}

/** Desfà entitats HTML sense treure etiquetes (per a fragments amb atributs). */
function desentitats(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function qparam(u: string | null | undefined, name: string): string | null {
  const m = (u ?? "").match(new RegExp(`[?&](?:amp;)?${name}=([^&#]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

/** Trams ("250-00700/15") que apareixen en un text, normalitzats i sense repetits. */
export function tramsDeText(text: string): string[] {
  const out: string[] = [];
  for (const m of Array.from(text.matchAll(/\b\d{3}-\d{5}\/\d{2}\b/g))) {
    const t = normalitzaTram(m[0]);
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

// ─── Dates i hores (Europe/Madrid) ────────────────────────────────────────────

const MESOS: Record<string, number> = {
  gener: 1, febrer: 2, "març": 3, marc: 3, abril: 4, maig: 5, juny: 6, juliol: 7,
  agost: 8, setembre: 9, octubre: 10, novembre: 11, desembre: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Data en català dins d'un text ("Dimarts, 6 d'octubre de 2026", "del 22 de
 * setembre de 2026", "1 de juliol de 2026") → "2026-10-06".
 */
export function dataCatalana(text: string | null | undefined): string | null {
  const t = netejaText(text).toLowerCase().replace(/’/g, "'");
  const m = t.match(/(\d{1,2})\s+(?:de\s+|d')\s*([a-zç]+)\s+de\s+(\d{4})/);
  if (!m) return null;
  const mes = MESOS[m[2]];
  const dia = parseInt(m[1], 10);
  if (!mes || dia < 1 || dia > 31) return null;
  return `${m[3]}-${pad(mes)}-${pad(dia)}`;
}

/** "29/09/2026", "29/09/26" → "2026-09-29". */
export function dataNumerica(text: string | null | undefined): string | null {
  const m = netejaText(text).match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m) return null;
  const any = m[3].length === 2 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10);
  const mes = parseInt(m[2], 10);
  const dia = parseInt(m[1], 10);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  return `${any}-${pad(mes)}-${pad(dia)}`;
}

/** "10:00h", "16:00", "9:00h" → "10:00"; null si no hi ha hora ("Pendent"). */
export function horaDeText(text: string | null | undefined): string | null {
  const m = netejaText(text).match(/\b(\d{1,2})[:.](\d{2})\s*h?\b/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const mi = parseInt(m[2], 10);
  if (h > 23 || mi > 59) return null;
  return `${pad(h)}:${m[2]}`;
}

/** Desplaçament (minuts) de Europe/Madrid respecte d'UTC en un instant donat. */
function offsetMadrid(utc: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(utc);
  const g = (t: string) => parseInt(parts.find((p) => p.type === t)?.value ?? "0", 10);
  const local = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"));
  return Math.round((local - utc.getTime()) / 60000);
}

/**
 * Instant UTC d'una data i hora locals de Barcelona ("2026-10-06", "15:00").
 * Sense hora, les 00:00 locals (sessions «Pendent»).
 */
export function instantMadrid(dataIso: string, hora?: string | null): Date {
  const [y, mo, d] = dataIso.split("-").map((x) => parseInt(x, 10));
  const [h, mi] = (hora ?? "00:00").split(":").map((x) => parseInt(x, 10));
  const comLocal = Date.UTC(y, mo - 1, d, h, mi);
  let utc = new Date(comLocal - offsetMadrid(new Date(comLocal)) * 60000);
  // Segona passada (canvis d'horari)
  utc = new Date(comLocal - offsetMadrid(utc) * 60000);
  return utc;
}

/** Data local (Barcelona) d'un instant: "2026-10-06". */
export function dataLocalIso(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return parts;
}

/** Suma dies a una data ISO. */
export function sumaDies(iso: string, dies: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dies);
  return d.toISOString().slice(0, 10);
}

/** "2026-10-06" → "06102026" (paràmetre p_data de l'agenda). */
export function pDataAgenda(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}${m}${y}`;
}

/** "01:32:10" → 5530 segons. */
export function segonsDeDurada(text: string | null | undefined): number | null {
  const m = netejaText(text).match(/^(\d{1,3}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
}

// ─── Òrgans ───────────────────────────────────────────────────────────────────

/** Òrgans de govern de la cambra amb codi fix (p_codi). */
export const ORGANS_FIXOS: Array<{ codi: string; nom: string; tipus: OrganTipus; url: string | null }> = [
  { codi: "46", nom: "Ple del Parlament", tipus: "PLE", url: null },
  { codi: "53", nom: "Mesa del Parlament", tipus: "MESA", url: `${PARLAMENT_BASE}/web/composicio/president-mesa/index.html` },
  { codi: "54", nom: "Junta de Portaveus", tipus: "JUNTA_PORTAVEUS", url: `${PARLAMENT_BASE}/web/composicio/junta-portaveus/index.html` },
  { codi: "147", nom: "Diputació Permanent", tipus: "DIPUTACIO_PERMANENT", url: `${PARLAMENT_BASE}/web/composicio/diputacio-permanent/index.html` },
];

export const urlComissio = (codi: string, leg: string) =>
  `${PARLAMENT_BASE}/web/composicio/comissions/informacio-comissio/index.html?p_legislatura=${leg}&p_tipus=COM&p_codi=${codi}`;
export const urlSessionsTingudes = (codi: string, leg: string, pagina = 1) =>
  `${PARLAMENT_BASE}/web/activitat-parlamentaria/sessions-organs/sessions-tingudes/index.html?p_legislatura=${leg}&p_codi=${codi}${pagina > 1 ? `&p_pagina=${pagina}` : ""}`;
export const urlAcords = (codi: string, leg: string, sessio: string, pagina = 1) =>
  `${PARLAMENT_BASE}/web/activitat-parlamentaria/sessions-organs/sessions-tingudes/acords-sessions/index.html?p_legislatura=${leg}&p_codi=${codi}&p_sessio=${sessio}${pagina > 1 ? `&p_pagina=${pagina}` : ""}`;
export const urlOrdreDia = (pOd0: string) => `${PARLAMENT_BASE}/web/actualitat/ordre-dia/index.html?p_od0=${pOd0}`;
export const urlAgendaSessions = (iso: string) =>
  `${PARLAMENT_BASE}/web/actualitat/sessions-organs/index.html?p_categoria=SESSIO&p_hr=AGENDA_SES_ORGANS&p_mode=S&p_data=${pDataAgenda(iso)}`;
export const URL_COMISSIONS = `${PARLAMENT_BASE}/web/composicio/comissions/index.html`;
export const urlOrgansLegislatura = (romana: string) =>
  `${PARLAMENT_BASE}/web/activitat-parlamentaria/sessions-organs/${romana}-legislatura/index.html`;
export const URL_TRANSCRIPCIONS_PLE = `${PARLAMENT_BASE}/web/documentacio/transcripcions/transcripcions-ple/index.html`;
export const URL_TRANSCRIPCIONS_COMISSIONS = `${PARLAMENT_BASE}/web/documentacio/transcripcions/transcripcions-comissions/index.html`;

/** Codi d'òrgan d'un p_od0 ("0004615059" → "46", "0131615045" → "1316"). */
export function organDePOd0(pOd0: string | null | undefined): string | null {
  const m = (pOd0 ?? "").match(/^(\d{5})\d{2}\d+$/);
  if (!m) return null;
  return String(parseInt(m[1], 10));
}

/** Nom normalitzat per comparar òrgans ("Comissió d'Afers Institucionals (CAI)" → "comissio d'afers institucionals"). */
export function clauNomOrgan(nom: string): string {
  return netejaText(nom)
    .replace(/\s*\([A-Z][A-Za-z-]{1,12}\)\s*$/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’`´]/g, "'")
    .toLowerCase();
}

/** "Comissió d'Afers Institucionals (CAI)" → { nom: "Comissió d'Afers Institucionals", sigla: "CAI" }. */
export function separaSigla(text: string): { nom: string; sigla: string | null } {
  const t = netejaText(text);
  const m = t.match(/^(.*?)\s*\(([A-ZÀ-Ú][A-Za-zÀ-ú-]{1,14})\)\s*$/);
  return m ? { nom: m[1], sigla: m[2] } : { nom: t, sigla: null };
}

function tipusDeSeccio(titol: string): OrganTipus {
  const t = titol.toLowerCase();
  if (t.includes("legislatives")) return "COMISSIO_LEGISLATIVA";
  if (t.includes("reglament")) return "COMISSIO_REGLAMENT";
  if (t.includes("per llei")) return "CONTROL";
  if (t.includes("seguiment")) return "SEGUIMENT";
  if (t.includes("estudi")) return "ESTUDI";
  if (t.includes("investigaci")) return "INVESTIGACIO";
  return "ALTRE";
}

/** Tipus d'un òrgan deduït del nom (per als que no surten a la llista de comissions). */
export function tipusDeNomOrgan(nom: string): OrganTipus {
  const t = clauNomOrgan(nom);
  if (t.startsWith("ple del parlament")) return "PLE";
  if (t.startsWith("mesa del parlament")) return "MESA";
  if (t.startsWith("junta de portaveus")) return "JUNTA_PORTAVEUS";
  if (t.startsWith("diputacio permanent")) return "DIPUTACIO_PERMANENT";
  if (t.startsWith("ponencia")) return "PONENCIA";
  if (t.startsWith("comissio d'investigacio")) return "INVESTIGACIO";
  if (t.startsWith("comissio d'estudi")) return "ESTUDI";
  if (t.startsWith("comissio de seguiment")) return "SEGUIMENT";
  if (t.startsWith("comissio")) return "COMISSIO_LEGISLATIVA";
  return "ALTRE";
}

export interface OrganLlista {
  codi: string;
  nom: string;
  sigla: string | null;
  tipus: OrganTipus;
  ambits: string | null;
  finalitzada: boolean;
}

/** Pàgina «Comissions» (/web/composicio/comissions/index.html): comissions per tipus. */
export function parseLlistaComissions(html: string): OrganLlista[] {
  const $ = cheerio.load(html);
  const out: OrganLlista[] = [];
  $("h2.titol_caixa").each((_, h2) => {
    const seccio = netejaText($(h2).text());
    const finalitzada = /finalitzat/i.test(seccio);
    const tipus = tipusDeSeccio(seccio);
    const llista = $(h2).nextAll("div.llista_completa").first();
    llista.find("li").each((__, li) => {
      const a = $(li).find("h3 a").first();
      const codi = qparam(a.attr("href"), "p_codi");
      if (!codi) return;
      const { nom, sigla } = separaSigla(a.text());
      const ambitsTxt = netejaText($(li).find("p.text").first().text()).replace(/^Àmbits:\s*/i, "");
      if (out.some((o) => o.codi === codi)) return;
      out.push({ codi, nom, sigla, tipus, ambits: ambitsTxt || null, finalitzada });
    });
  });
  return out;
}

/** Pàgina «Sessions dels òrgans: XV legislatura»: tots els òrgans amb sessions. */
export function parseOrgansLegislatura(html: string): Array<{ codi: string; nom: string; sigla: string | null; tipus: OrganTipus }> {
  const $ = cheerio.load(html);
  const out: Array<{ codi: string; nom: string; sigla: string | null; tipus: OrganTipus }> = [];
  $(".ccentral h3 a").each((_, a) => {
    const href = $(a).attr("href") ?? "";
    if (!href.includes("sessions-tingudes")) return;
    const codi = qparam(href, "p_codi");
    if (!codi || out.some((o) => o.codi === codi)) return;
    const { nom, sigla } = separaSigla($(a).text());
    const fix = ORGANS_FIXOS.find((f) => f.codi === codi);
    out.push({ codi, nom, sigla, tipus: fix?.tipus ?? tipusDeNomOrgan(nom) });
  });
  return out;
}

// ─── Composició d'un òrgan ────────────────────────────────────────────────────

export function carrecDeText(text: string | null | undefined): OrganCarrec {
  const t = netejaText(text).toLowerCase();
  if (!t) return "MEMBRE";
  if (t.includes("portaveu")) return "PORTAVEU";
  if (t.includes("vicepresident")) return "VICEPRESIDENT";
  if (t.startsWith("president")) return "PRESIDENT";
  if (t.startsWith("secret")) return "SECRETARI";
  if (t.includes("suplent")) return "SUPLENT";
  if (t === "membre" || t === "vocal") return "MEMBRE";
  return "ALTRE";
}

const HONORIFICS = /^(?:(?:M\.\s*H\.|Il·lm[ao]\.?|Il\.lm[ao]\.?|Excm[ao]?\.?|Hble\.?|I\.|H\.)\s*)*(?:Sr\.|Sra\.)\s*/i;

/** Treu el tractament ("M. H. Sr.", "I. Sra.", "Il·lma. Sra.") d'un nom. */
export function treuTractament(nom: string): string {
  return netejaText(nom).replace(HONORIFICS, "").trim();
}

/** Clau per comparar noms de persones (sense accents, tractament, «i» ni puntuació). */
export function clauNomPersona(nom: string): string {
  return treuTractament(nom)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s-]/g, " ")
    .replace(/\s+i\s+/g, " ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface MembreOrganWeb {
  codi: string;
  nom: string;
  carrec: OrganCarrec;
  carrecText: string | null;
  grupNom: string | null;
}

export interface ComposicioOrganWeb {
  titol: string | null;
  sigla: string | null;
  ambits: string | null;
  dataConstitucio: string | null;
  ponencies: Array<{ codi: string; nom: string }>;
  membres: MembreOrganWeb[];
}

/**
 * Composició d'un òrgan (fitxa de comissió, Presidència i Mesa, Junta de
 * Portaveus, Diputació Permanent): Mesa de l'òrgan amb càrrecs i membres per
 * grup amb portaveus. El personal de suport (sense fitxa de diputat) s'ignora.
 */
export function parseComposicioOrgan(html: string): ComposicioOrganWeb {
  const $ = cheerio.load(html);
  const { nom: titol, sigla } = separaSigla($("h1.titol_pagina").first().text());
  let ambits: string | null = null;
  let dataConstitucio: string | null = null;
  $("a[name='ambits']").parent().find(".bloc_contingut p").each((_, p) => {
    const t = netejaText($(p).text());
    if (!t) return;
    const dc = t.match(/^Data de constitució:\s*(.+)$/i);
    if (dc) dataConstitucio = dataNumerica(dc[1]);
    else ambits = ambits ? `${ambits} ${t}` : t;
  });
  const ponencies: Array<{ codi: string; nom: string }> = [];
  $("a[href*='ponencies/index.html']").each((_, a) => {
    const codi = ($(a).attr("href") ?? "").match(/#(\d+)/)?.[1];
    if (codi && !ponencies.some((p) => p.codi === codi)) ponencies.push({ codi, nom: netejaText($(a).text()) });
  });

  // Recorregut seqüencial: capçaleres de grup (titol_pod) i fitxes de persona
  const membres: MembreOrganWeb[] = [];
  let grupActual: string | null = null;
  let seccio = "";
  const re = /<h2>([^<]+)<\/h2>|titol_pod">([^<]*)<|<li>\s*<a title="Vegeu la fitxa de [^"]*" href="[^"]*diputats-fitxa\/index\.html\?p_codi=(\d+)"([\s\S]*?)<\/li>/g;
  for (const m of Array.from(html.matchAll(re))) {
    if (m[1] !== undefined) {
      seccio = netejaText(decodeEntitats(m[1]));
      grupActual = null;
      continue;
    }
    if (m[2] !== undefined) {
      grupActual = netejaText(decodeEntitats(m[2]));
      continue;
    }
    if (/personal de suport/i.test(seccio)) continue;
    const codi = m[3];
    const cos = m[4];
    const nomRaw = cos.match(/<h2><a[^>]*>([^<]+)<\/a><\/h2>/)?.[1] ?? "";
    const carrecText = netejaText(decodeEntitats(cos.match(/<p class="marg-0"[^>]*>([^<]+)<\/p>/)?.[1] ?? "")) || null;
    const grupText = netejaText(decodeEntitats(cos.match(/<p class="marg-1"[^>]*>([^<]+)<\/p>/)?.[1] ?? "")) || null;
    const carrec = carrecDeText(carrecText);
    const nom = treuTractament(decodeEntitats(nomRaw));
    if (!nom) continue;
    if (membres.some((x) => x.codi === codi && x.carrec === carrec)) continue;
    membres.push({ codi, nom, carrec, carrecText, grupNom: grupText ?? grupActual });
  }
  return { titol: titol || null, sigla, ambits, dataConstitucio, ponencies, membres };
}

// ─── Agenda ───────────────────────────────────────────────────────────────────

export interface AgendaEntrada {
  dataIso: string;
  hora: string | null;
  /** Text de l'hora tal com surt ("10:00h", "Pendent") */
  horaText: string;
  titol: string;
  /** Condició quan l'hora és pendent ("En acabar la sessió núm. 135…") */
  condicio: string | null;
  caracter: string | null;
  lloc: string | null;
  directe: boolean;
  pOd0: string | null;
  organCodi: string | null;
  urlOrdreDia: string | null;
  urlPrevisio: string | null;
  aparicio: string | null;
}

/**
 * Agenda setmanal (completa o només sessions dels òrgans). Els dies surten com
 * «Dimarts, 6»: el mes i l'any es dedueixen del rang de la capçalera
 * («5 d'octubre de 2026 - 11 d'octubre de 2026»).
 */
export function parseAgenda(html: string): AgendaEntrada[] {
  const $ = cheerio.load(html);
  const rang = netejaText($(".ccentral h2.titol_caixa").first().text());
  const [iniciTxt, fiTxt] = rang.split(/\s+-\s+/);
  const inici = dataCatalana(iniciTxt);
  const fi = dataCatalana(fiTxt) ?? (inici ? sumaDies(inici, 6) : null);
  if (!inici || !fi) return [];
  const dies: string[] = [];
  for (let d = inici; d <= fi && dies.length < 40; d = sumaDies(d, 1)) dies.push(d);

  const out: AgendaEntrada[] = [];
  $(".ccentral h3.sub_titol_caixa").each((_, h3) => {
    const num = parseInt(netejaText($(h3).text()).match(/(\d{1,2})\s*$/)?.[1] ?? "", 10);
    const dataIso = dies.find((d) => parseInt(d.slice(8), 10) === num);
    if (!dataIso) return;
    const taula = $(h3).nextAll("table.taula_actes_agenda").first();
    const files = taula.find("tr").toArray();
    for (let i = 0; i < files.length; i++) {
      const th = $(files[i]).find("th.hora_lloc");
      if (!th.length) continue;
      const horaText = netejaText(th.find("p").first().text());
      const titol = netejaText($(files[i]).find("td strong").first().text());
      const det = $(files[i + 1]).find("td.tema_acte");
      const directe = th.find("a.fa-video-camera").length > 0 || /Emissió en directe/i.test(det.text());
      let condicio: string | null = null;
      let caracter: string | null = null;
      let lloc: string | null = null;
      let aparicio: string | null = null;
      det.children("p").each((__, p) => {
        const t = netejaText($(p).text());
        if (!t) return;
        const ap = t.match(/^\(Aparició al web:\s*([\d/]+)\)$/i);
        if (ap) aparicio = dataNumerica(ap[1]);
        else if ($(p).find("em").length && $(p).text().trim() === $(p).find("em").text().trim()) condicio = t;
        else if (/^Sessi[óo]\s/i.test(t)) caracter = t;
        else if (/^Emissió en directe$/i.test(t)) return;
        else if (!lloc) lloc = t;
      });
      let urlOrdreDia: string | null = null;
      let urlPrevisio: string | null = null;
      det.find("ul a").each((__, a) => {
        const href = $(a).attr("href") ?? "";
        if (href.includes("ordre-dia")) urlOrdreDia = absUrl(href);
        else if (href.includes("/document/agenda/")) urlPrevisio = absUrl(href);
      });
      const pOd0 = qparam(urlOrdreDia, "p_od0");
      if (!titol) continue;
      out.push({
        dataIso,
        hora: horaDeText(horaText),
        horaText,
        titol,
        condicio,
        caracter,
        lloc,
        directe,
        pOd0,
        organCodi: organDePOd0(pOd0),
        urlOrdreDia,
        urlPrevisio,
        aparicio,
      });
      i++;
    }
  });
  return out;
}

// ─── Ordre del dia ────────────────────────────────────────────────────────────

export interface RefDocumentPunt {
  /** "Text presentat", "esmenes presentades", "dictamen"... */
  etiqueta: string;
  /** "BOPC, 272, 8" */
  text: string;
  url: string | null;
}

export interface PuntOrdreWeb {
  ordre: number;
  titol: string;
  numTrams: string[];
  proponents: string | null;
  tramit: string | null;
  nota: string | null;
  refs: RefDocumentPunt[];
}

export interface OrdreDiaWeb {
  organNom: string | null;
  dataIso: string | null;
  hora: string | null;
  lloc: string | null;
  caracter: string | null;
  punts: PuntOrdreWeb[];
}

function capcaleraConvocatoria($: cheerio.CheerioAPI): { dataIso: string | null; hora: string | null; lloc: string | null; caracter: string | null } {
  const camps: Record<string, string> = {};
  $("dl.dades_convocatoria dt").each((_, dt) => {
    const k = netejaText($(dt).text()).replace(/:$/, "").toLowerCase();
    // El <dd> del lloc no es tanca bé (<dd>…</p>): agafem el text fins al dt següent
    let v = "";
    let n = $(dt).next();
    while (n.length && !n.is("dt")) {
      v += ` ${n.text()}`;
      n = n.next();
    }
    camps[k] = netejaText(v);
  });
  return {
    dataIso: dataCatalana(camps["dia"]),
    hora: horaDeText(camps["hora"]),
    lloc: camps["lloc"] || null,
    caracter: camps["caràcter de la sessió"] || null,
  };
}

/** Pàgina d'ordre del dia (`?p_od0=`): capçalera i punts amb trams, proponents, tràmit i documents. */
export function parseOrdreDia(html: string): OrdreDiaWeb {
  const $ = cheerio.load(html);
  const organNom = netejaText($(".ccentral h2.titol_caixa").first().text()) || null;
  const cap = capcaleraConvocatoria($);
  const punts: PuntOrdreWeb[] = [];
  $("ul.llista_numerada > li").each((_, li) => {
    const ordre = parseInt(netejaText($(li).children("strong.punt_ordre").text()), 10);
    if (!Number.isFinite(ordre)) return;
    const ps = $(li).children("div").children("p").toArray();
    const p0 = ps[0] ? $(ps[0]) : null;
    if (!p0) return;
    const numTrams = tramsDeText(p0.text());
    let titolTxt = netejaText(p0.text().replace(/\(Tram\.[^)]*\)/g, ""));
    let nota: string | null = null;
    const notaM = titolTxt.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
    if (notaM && !numTrams.length) {
      titolTxt = notaM[1];
      nota = notaM[2];
    }
    const titol = titolTxt.replace(/\.$/, "");
    let proponents: string | null = null;
    let tramit: string | null = null;
    const refs: RefDocumentPunt[] = [];
    const resta = ps.slice(1);
    let pos = 0;
    for (const p of resta) {
      const $p = $(p);
      const t = netejaText($p.text());
      if ($p.find("a.link_doc").length) {
        // "(Text presentat: <a>BOPC, 272, 8</a>; esmenes presentades: <a>…</a>)": l'etiqueta és el text entre enllaços
        let previ = "";
        $p.contents().each((__, n) => {
          if (n.type === "tag" && (n as { name?: string }).name === "a") {
            const a = $(n);
            const etiqueta = netejaText(previ.replace(/[();]/g, " ")).replace(/:$/, "").trim();
            refs.push({ etiqueta: etiqueta ? etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1) : "Document", text: netejaText(a.text()), url: absUrl(a.attr("href")) });
            previ = "";
          } else {
            previ += $(n).text();
          }
        });
        continue;
      }
      if (pos === 0) proponents = t || null;
      else if (pos === 1) tramit = t ? t.replace(/\.$/, "") : null;
      else if (t && !tramit) tramit = t.replace(/\.$/, "");
      pos++;
    }
    punts.push({ ordre, titol, numTrams, proponents, tramit, nota, refs });
  });
  return { organNom, ...cap, punts };
}

// ─── Sessions tingudes i acords ───────────────────────────────────────────────

export interface Paginacio {
  actual: number;
  total: number;
}

function paginacio($: cheerio.CheerioAPI): Paginacio {
  const t = netejaText($("p.pagines_num").first().text());
  const m = t.match(/(\d+)\s+de\s+(\d+)/);
  return m ? { actual: parseInt(m[1], 10), total: parseInt(m[2], 10) } : { actual: 1, total: 1 };
}

export interface SessioTinguda {
  num: string;
  /** "ordinària", "específica", "extraordinària", "constitutiva"... */
  caracter: string | null;
  dataIso: string;
  hora: string | null;
  urlAcords: string | null;
}

/** Llista «Sessions tingudes» d'un òrgan (una pàgina). */
export function parseSessionsTingudes(html: string): { organNom: string | null; sessions: SessioTinguda[]; pagines: Paginacio } {
  const $ = cheerio.load(html);
  const caption = netejaText($("table.taula_pijama caption").first().text());
  const organNom = caption ? caption.replace(/\s*-\s*[IVXL]+ Legislatura$/i, "") : null;
  const sessions: SessioTinguda[] = [];
  $("table.taula_pijama tbody tr").each((_, tr) => {
    const th = netejaText($(tr).find("th").first().text());
    const m = th.match(/Sessió núm\.\s*([\d.]+)(?:,\s*(.+))?/i);
    if (!m) return;
    const dt = netejaText($(tr).find("td").first().text());
    const dataIso = dataNumerica(dt);
    if (!dataIso) return;
    const a = $(tr).find("a[href*='acords-sessions']").first();
    sessions.push({ num: m[1], caracter: m[2] ? netejaText(m[2]) : null, dataIso, hora: horaDeText(dt.split("-")[1] ?? ""), urlAcords: absUrl(a.attr("href")) });
  });
  return { organNom, sessions, pagines: paginacio($) };
}

/** Classifica el text d'un acord («S'aprova la Moció», «Es rebutja…», «Se substancia»). */
export function resultatDeText(text: string | null | undefined): ResultatAcord | null {
  const t = netejaText(text).toLowerCase();
  if (!t) return null;
  if (/^es rebutja|rebutjad|no s'aprova|no es pren en consideraci/.test(t)) return "REBUTJAT";
  if (/^s'aprova|^s'adopta|aprovad|^es ratifica|^es pren en consideraci|^es convalida|favorable|^s'accepta|^es designa|^s'elegeix/.test(t)) return "APROVAT";
  if (/substancia/.test(t)) return "SUBSTANCIAT";
  if (/s'ha tingut|s'ha debatut|^es tenen|^es té|^té lloc/.test(t)) return "TINGUDA";
  if (/^es posposa|ajorna/.test(t)) return "POSPOSAT";
  if (/retira/.test(t)) return "RETIRAT";
  if (/decau/.test(t)) return "DECAIGUT";
  return "ALTRE";
}

export interface VotsPublicats {
  favor: number | null;
  contra: number | null;
  abstencio: number | null;
  unanimitat?: boolean;
  /** Grups amb el sentit del vot quan el text els detalla (Junta de Portaveus) */
  grups?: { favor?: string[]; contra?: string[]; abstencio?: string[] };
}

function grupsDeLlista(text: string): string[] {
  return text
    .replace(/^.*?(?:del|de la|dels)\s+(?=GP|Grup|G\.)/i, "")
    .split(/,\s*|\s+i\s+(?=(?:el |la )?(?:GP|Grup|G\.))/)
    .map((s) => netejaText(s.replace(/^(?:el|la|els)\s+/i, "")))
    .filter((s) => /^(GP|Grup|G\.)/i.test(s));
}

/**
 * Totals de vots tal com es publiquen. Dos formats:
 *  - Junta de Portaveus (vot ponderat): «amb els vots a favor del GP de Junts, … (65) i els vots en contra del … (68)»
 *  - DSPC / transcripció: «aprovat per 99 vots a favor, 35 vots en contra i cap abstenció»
 * Retorna null si el text no conté cap votació.
 */
export function parseVotsText(text: string | null | undefined): VotsPublicats | null {
  const t = netejaText(text).replace(/-\s+(?=[a-z])/g, "");
  if (!t) return null;
  if (/per unanimitat/i.test(t) && !/vots? a favor/i.test(t)) return { favor: null, contra: 0, abstencio: 0, unanimitat: true };
  const num = (s: string | undefined) => (s === undefined ? null : /^cap$/i.test(s) ? 0 : parseInt(s, 10));

  // Format ponderat amb grups i total entre parèntesis
  const pond = Array.from(t.matchAll(/vots?\s+(a favor|en contra)\s+((?:del?|de la|dels)\s+[^()]*?)\((\d+)\)|abstenci[óo]\s+((?:del?|de la|dels)\s+[^()]*?)\((\d+)\)/gi));
  if (pond.length) {
    const r: VotsPublicats = { favor: null, contra: null, abstencio: null, grups: {} };
    for (const m of pond) {
      if (m[1]) {
        const k = m[1].toLowerCase() === "a favor" ? "favor" : "contra";
        r[k] = parseInt(m[3], 10);
        r.grups![k] = grupsDeLlista(m[2]);
      } else {
        r.abstencio = parseInt(m[5], 10);
        r.grups!.abstencio = grupsDeLlista(m[4]);
      }
    }
    return r;
  }

  const favor = t.match(/(\d+|cap)\s+vots?\s+a\s+favor/i)?.[1];
  const contra = t.match(/(\d+|cap)\s+vots?\s+en\s+contra/i)?.[1];
  const abst = t.match(/(\d+|cap)\s+abstenci/i)?.[1];
  if (favor === undefined && contra === undefined && abst === undefined) return null;
  return { favor: num(favor), contra: num(contra), abstencio: num(abst) };
}

export interface AcordWeb {
  ordre: number;
  titol: string;
  numTram: string | null;
  text: string;
  resultat: ResultatAcord | null;
  organSigla: string | null;
  vots: VotsPublicats | null;
}

export interface AcordsSessioWeb {
  organNom: string | null;
  dataIso: string | null;
  hora: string | null;
  lloc: string | null;
  caracter: string | null;
  acords: AcordWeb[];
  pagines: Paginacio;
}

/** Pàgina d'acords d'una sessió (una pàgina de resultats). */
export function parseAcordsSessio(html: string): AcordsSessioWeb {
  const $ = cheerio.load(html);
  const organNom = netejaText($(".ccentral h2.titol_caixa").first().text()).replace(/\s*-\s*[IVXL]+ Legislatura$/i, "") || null;
  const cap = capcaleraConvocatoria($);
  const acords: AcordWeb[] = [];
  $("ul.llista_numerada > li").each((_, li) => {
    const ordre = parseInt(netejaText($(li).children("strong.punt_ordre").text()), 10);
    if (!Number.isFinite(ordre)) return;
    const ps = $(li).children("div").children("p").toArray().map((p) => $(p));
    const titol = netejaText(ps[0]?.text());
    const pTram = ps.find((p) => /Número d'expedient/i.test(p.text()));
    const numTram = pTram ? tramsDeText(pTram.text())[0] ?? null : null;
    const pText = ps.find((p) => p.find("i").length > 0);
    let text = netejaText(pText?.find("i").text());
    let organSigla: string | null = null;
    const sig = text.match(/(?:^|[.\s])\s*([A-Z][A-Z-]{1,11})$/);
    if (sig && !/\(\d+\)\.?$/.test(text)) {
      organSigla = sig[1];
      text = netejaText(text.slice(0, text.length - sig[1].length));
    }
    // Controls de compliment (390) assignats a una comissió: el text és el nom de la comissió
    const assignacio = /^Comissi[óo]\s/.test(text);
    acords.push({ ordre, titol, numTram, text, resultat: assignacio || !text ? null : resultatDeText(text), organSigla, vots: parseVotsText(text) });
  });
  return { organNom, ...cap, acords, pagines: paginacio($) };
}

// ─── Votacions a la transcripció o al DSPC ────────────────────────────────────

export interface VotacioText {
  /** Context immediat («el punt 2», «els punts 10 i 11», «la moció»…) */
  context: string | null;
  /** Darrer tram citat abans de la votació (iniciativa que es vota) */
  numTram: string | null;
  resultat: "APROVAT" | "REBUTJAT";
  favor: number | null;
  contra: number | null;
  abstencio: number | null;
  unanimitat: boolean;
}

/**
 * Resultats de votació anunciats per la presidència en una transcripció o DSPC
 * («Aquest punt ha estat aprovat per 99 vots a favor, 35 vots en contra i cap
 * abstenció», «han estat aprovats per unanimitat»). Uneix les síl·labes
 * partides a final de línia.
 */
export function extreuVotacions(textBrut: string): VotacioText[] {
  const text = textBrut
    .replace(/\r/g, "")
    .replace(/([A-Za-zÀ-ÿ·])-[ \t]*\n\s*([a-zà-ÿ])/g, "$1$2")
    .replace(/\s+/g, " ");
  const out: VotacioText[] = [];
  const re = /(?:ha|han) estat (aprovad[ae]s|aprovats?|aprovada|rebutjad[ae]s|rebutjats?|rebutjada)\s+(?:per\s+)?([^.]*)/gi;
  let ultimTram: string | null = null;
  let cursor = 0;
  for (const m of Array.from(text.matchAll(re))) {
    if (!/unanimitat|vots?\s|abstenci/i.test(m[2])) continue;
    const idx = m.index ?? 0;
    const abans = text.slice(cursor, idx);
    const trams = tramsDeText(abans);
    if (trams.length) ultimTram = trams[trams.length - 1];
    cursor = idx + m[0].length;
    const previ = text.slice(Math.max(0, idx - 240), idx);
    const ctxM = Array.from(previ.matchAll(/Vot(?:em|arem)\s+(?:ara\s+)?(?:conjuntament\s+)?([^.]{1,80})\./gi)).pop();
    const unanimitat = /unanimitat/i.test(m[2]);
    const vots = unanimitat ? null : parseVotsText(m[2]);
    out.push({
      context: ctxM ? netejaText(ctxM[1]) : null,
      numTram: ultimTram,
      resultat: /^rebutj/i.test(m[1]) ? "REBUTJAT" : "APROVAT",
      favor: vots?.favor ?? null,
      contra: unanimitat ? 0 : vots?.contra ?? null,
      abstencio: unanimitat ? 0 : vots?.abstencio ?? null,
      unanimitat,
    });
  }
  return out;
}

// ─── Transcripcions en brut ───────────────────────────────────────────────────

export interface TranscripcioPle {
  /** "53.2" */
  num: string;
  sessio: string;
  part: string | null;
  dataIso: string | null;
  descripcio: string | null;
  documents: Array<{ titol: string; url: string }>;
}

/** Índex de transcripcions de sessions plenàries. */
export function parseTranscripcionsPle(html: string): TranscripcioPle[] {
  const $ = cheerio.load(html);
  const out: TranscripcioPle[] = [];
  $(".ccentral h2.titol_caixa").each((_, h2) => {
    const m = netejaText($(h2).text()).match(/núm\.\s*(\d+)(?:\.(\d+))?/i);
    if (!m) return;
    const h3 = $(h2).nextAll("h3.sub_titol_caixa").first();
    const llista = $(h2).nextAll("div.llista_simple").first();
    const documents: Array<{ titol: string; url: string }> = [];
    llista.find("li a").each((__, a) => {
      const url = absUrl($(a).attr("href"));
      if (url) documents.push({ titol: netejaText($(a).text()), url });
    });
    out.push({
      num: m[2] ? `${m[1]}.${m[2]}` : m[1],
      sessio: m[1],
      part: m[2] ?? null,
      dataIso: dataCatalana(h3.text()),
      descripcio: netejaText(llista.find("p.text").first().text()) || null,
      documents,
    });
  });
  return out;
}

export interface TranscripcioComissio {
  organNom: string;
  num: string;
  dataIso: string | null;
  url: string;
}

/** Índex de transcripcions de comissions («Comissió de Peticions, sessió núm. 13, del 22 de setembre de 2026»). */
export function parseTranscripcionsComissions(html: string): { items: TranscripcioComissio[]; pagines: Paginacio } {
  const $ = cheerio.load(html);
  const items: TranscripcioComissio[] = [];
  $(".ccentral ul.elements_indentats li h2 a").each((_, a) => {
    const t = netejaText($(a).text());
    const m = t.match(/^(.*?),\s*sessió núm\.\s*([\d.]+),\s*(.*)$/i);
    const url = absUrl($(a).attr("href"));
    if (!m || !url) return;
    items.push({ organNom: m[1], num: m[2], dataIso: dataCatalana(m[3]), url });
  });
  return { items, pagines: paginacio($) };
}

// ─── DSPC (cercador de documents del SIAP) ────────────────────────────────────

/** "50.3, ordinària 51.1, específica" → [{ sessio: "50", part: "3" }, { sessio: "51", part: "1" }]. */
export function sessionsDeDspc(text: string | null | undefined): Array<{ sessio: string; part: string | null }> {
  const out: Array<{ sessio: string; part: string | null }> = [];
  for (const m of Array.from(netejaText(text).matchAll(/(?:^|[\s,])(\d{1,3})(?:\.(\d{1,2}))?(?=,|\s|$)/g))) {
    if (!out.some((o) => o.sessio === m[1] && o.part === (m[2] ?? null))) out.push({ sessio: m[1], part: m[2] ?? null });
  }
  return out;
}

/** "DSPC-P 110" → { serie: "P", numero: "110" }. */
export function refDspc(titol: string | null | undefined): { serie: string; numero: string } | null {
  const m = netejaText(titol).match(/DSPC-([PCD])\s+(\d+)/i);
  return m ? { serie: m[1].toUpperCase(), numero: m[2] } : null;
}

// ─── Canal Parlament (APEX app 700) ──────────────────────────────────────────

export const CANAL_AGRUPACIO_PLENS = "17488";
export const CANAL_AGRUPACIO_COMISSIONS = "17489";

export const urlCanalVideo = (videoId: string, agrupacio: string) =>
  `${PARLAMENT_BASE}/ext/f?p=700:15:0:::15:P15_ID_VIDEO,P15_ID_AGRUPACIO:${videoId},${agrupacio}`;

export interface VideoCanal {
  videoId: string;
  agrupacio: string;
  titol: string;
  descripcio: string | null;
  dataIso: string | null;
  hora: string | null;
  duradaSeg: number | null;
  /** Emissió en llengua de signes (duplicat de l'emissió principal) */
  signes: boolean;
  /** Nom de l'òrgan deduït del títol ("Ple del Parlament", "Comissió de Salut") */
  organNom: string;
}

function itemsMediaList(html: string): string[] {
  return html.split(/<li class="t-MediaList-item/).slice(1);
}

/** Llista de vídeos d'una agrupació (regió R1304160574422187443 de la pàgina 15). */
export function parseLlistaVideosCanal(html: string): VideoCanal[] {
  const out: VideoCanal[] = [];
  for (const it of itemsMediaList(html)) {
    const v = it.match(/P15_ID_VIDEO,P15_ID_AGRUPACIO:(\d+),(\d+)/);
    if (!v) continue;
    const titol = netejaText(decodeEntitats(it.match(/MediaList-title">([^<]*)/)?.[1] ?? ""));
    const descripcio = netejaText(decodeEntitats(it.match(/MediaList-desc">([\s\S]*?)<\/p>/)?.[1] ?? "")) || null;
    const dataTxt = decodeEntitats(it.match(/<\/p>\s*<span>([^<]*)<\/span>/)?.[1] ?? "");
    const signes = /llengua de signes/i.test(`${titol} ${descripcio ?? ""}`);
    const organNom = netejaText(titol.replace(/\s*-\s*Emissió en llengua de signes.*$/i, "").replace(/\.\s*\d{2}\/\d{2}\/\d{4}\s*$/, ""));
    if (out.some((o) => o.videoId === v[1])) continue;
    out.push({
      videoId: v[1],
      agrupacio: v[2],
      titol,
      descripcio,
      dataIso: dataNumerica(dataTxt),
      hora: horaDeText(dataTxt.split(" ")[1] ?? ""),
      duradaSeg: segonsDeDurada(it.match(/cp19-duration">([^<]*)/)?.[1]),
      signes,
      organNom,
    });
  }
  return out;
}

export interface PaginaVideoCanal {
  titol: string | null;
  dataIso: string | null;
  hora: string | null;
  urlVideo: string | null;
  urlAudio: string | null;
  numEstrats: number | null;
  estratificat: boolean;
}

/** Ítems ocults de la pàgina de vídeo (URL HLS, àudio, nombre d'intervencions). */
export function parsePaginaVideoCanal(html: string): PaginaVideoCanal {
  const item = (n: string) => {
    const tag = html.match(new RegExp(`<input[^>]*id="${n}"[^>]*>`, "i"))?.[0];
    const v = tag?.match(/value="([^"]*)"/i)?.[1];
    return v === undefined ? null : netejaText(decodeEntitats(v)) || null;
  };
  const dataVideo = item("P15_DATA_VIDEO");
  const n = parseInt(item("P15_NUM_ESTRATS") ?? "", 10);
  return {
    titol: item("P15_TITOL"),
    dataIso: dataNumerica(dataVideo),
    hora: horaDeText(dataVideo?.split(" ")[1] ?? ""),
    urlVideo: item("P15_URL_VIDEO"),
    urlAudio: item("P15_URL_AUDIO"),
    numEstrats: Number.isFinite(n) ? n : null,
    estratificat: item("P15_ES_ESTRATIFICAT") === "S",
  };
}

export interface IntervencioCanal {
  estratId: string;
  fragmentId: string | null;
  ordre: number;
  urlHls: string | null;
  /** Segon d'inici dins del fragment de vídeo */
  offsetSeg: number;
  fiSeg: number | null;
  duradaSeg: number | null;
  /** Hora de rellotge ("09:00:04") */
  inici: string | null;
  /** "Exposició", "Resposta", "Rèplica", "Ordenació del debat"... */
  tipus: string | null;
  orador: string;
  /** Grup parlamentari, departament o òrgan ("Mesa del Parlament") */
  grup: string | null;
  keyframe: string | null;
}

/** Intervencions d'un vídeo amb marques de temps (regió `regio_estrats`). */
export function parseIntervencionsCanal(html: string): IntervencioCanal[] {
  const out: IntervencioCanal[] = [];
  let ordre = 0;
  for (const raw of itemsMediaList(html)) {
    const it = desentitats(raw);
    const p = it.match(/posicionar\('([^']*)',\s*(\d+),\s*(\d+),\s*'(\d*)',\s*'(\d*)',\s*(\d+)\)/);
    if (!p) continue;
    const estratId = p[3];
    if (out.some((o) => o.estratId === estratId)) continue;
    const titol = netejaText(raw.match(/MediaList-title">([^<]*)/)?.[1] ? decodeEntitats(raw.match(/MediaList-title">([^<]*)/)![1]) : "");
    const tm = titol.match(/^(\d{2}:\d{2}:\d{2})\s*-\s*(.*)$/);
    const desc = raw.match(/MediaList-desc">([\s\S]*?)<\/p>/)?.[1] ?? "";
    const [oradorRaw, grupRaw] = desc.split(/<br\s*\/?>/i).map((s) => netejaText(decodeEntitats(s.replace(/<[^>]+>/g, " "))));
    const posFi = p[5] ? parseInt(p[5], 10) : null;
    const offset = parseInt(p[2], 10);
    const keyframe = it.match(/<img[^>]*src="([^"]+\.jpe?g)"/i)?.[1] ?? null;
    out.push({
      estratId,
      fragmentId: p[6],
      ordre: ordre++,
      urlHls: p[1] || null,
      offsetSeg: offset,
      fiSeg: posFi,
      duradaSeg: segonsDeDurada(raw.match(/cp19-duration">([^<]*)/)?.[1]) ?? (posFi !== null ? posFi - offset : null),
      inici: tm?.[1] ?? null,
      tipus: (tm?.[2] ?? titol) || null,
      orador: treuTractament(oradorRaw ?? ""),
      grup: grupRaw || null,
      keyframe,
    });
  }
  return out;
}

// ─── Socrata: Intervencions del Govern al Parlament (7chp-hkce) ──────────────

export const URL_SOCRATA_INTERVENCIONS_GOVERN = "https://analisi.transparenciacatalunya.cat/resource/7chp-hkce.json";

export interface IntervencioGovernObert {
  clau: string;
  nom: string;
  carrec: string | null;
  departament: string | null;
  legislatura: string | null;
  dataIso: string | null;
  sessioPlenaria: string | null;
  tipus: string | null;
  descripcio: string | null;
  numTram: string | null;
  urlTranscripcio: string | null;
  urlVideo: string | null;
  videoId: string | null;
  agrupacio: string | null;
  /** Fila original del dataset */
  font: Record<string, unknown>;
}

/** Files del dataset obert «Intervencions del Govern al Parlament». */
export function parseIntervencionsGovern(json: unknown): IntervencioGovernObert[] {
  if (!Array.isArray(json)) return [];
  const out: IntervencioGovernObert[] = [];
  for (const r of json as Array<Record<string, unknown>>) {
    if (!r || typeof r !== "object") continue;
    const s = (k: string) => (typeof r[k] === "string" ? netejaText(r[k] as string) || null : null);
    const url = (k: string) => {
      const v = r[k] as { url?: unknown } | undefined;
      return v && typeof v.url === "string" ? v.url : null;
    };
    const nom = s("nom");
    if (!nom) continue;
    const dataIso = s("data")?.slice(0, 10) ?? null;
    const numTram = tramsDeText(s("tram") ?? "")[0] ?? null;
    const urlVideo = url("enlla_v_deo");
    const v = urlVideo?.match(/P15_ID_VIDEO,P15_ID_AGRUPACIO:(\d+),(\d+)/);
    const tipus = s("tipus_d_intervenci");
    out.push({
      clau: [numTram ?? "", clauNomPersona(nom), dataIso ?? "", tipus ?? "", v?.[1] ?? ""].join("|"),
      nom,
      carrec: s("c_rrec"),
      departament: s("departament") === "N/A" ? null : s("departament"),
      legislatura: s("legislatura"),
      dataIso,
      sessioPlenaria: s("sessi_plen_ria"),
      tipus,
      descripcio: s("descripci"),
      numTram,
      urlTranscripcio: url("enlla_transcripci"),
      urlVideo,
      videoId: v?.[1] ?? null,
      agrupacio: v?.[2] ?? null,
      font: r,
    });
  }
  return out;
}

// ─── Estat i encaix de sessions ───────────────────────────────────────────────

/** "Sessió ordinària" / "ordinària" → "ORDINARIA". */
export function tipusSessio(caracter: string | null | undefined): string | null {
  const t = netejaText(caracter).toLowerCase().replace(/^sessi[óo]\s+/, "");
  if (!t) return null;
  if (t.startsWith("ordin")) return "ORDINARIA";
  if (t.startsWith("extraordin")) return "EXTRAORDINARIA";
  if (t.startsWith("específ") || t.startsWith("especif")) return "ESPECIFICA";
  if (t.startsWith("constitut")) return "CONSTITUTIVA";
  if (t.startsWith("informativ")) return "INFORMATIVA";
  return t.toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z]+/g, "_").slice(0, 30);
}

/**
 * Tria la sessió d'un òrgan a la qual pertany un esdeveniment d'una data
 * (vídeo, transcripció): la darrera sessió que comença aquell dia o abans, dins
 * d'un marge de `marge` dies (els plens duren diversos dies).
 */
export function sessioPerData<T extends { dataIso: string }>(sessions: T[], dataIso: string, marge = 4): T | null {
  let millor: T | null = null;
  for (const s of sessions) {
    if (s.dataIso > dataIso) continue;
    if (sumaDies(s.dataIso, marge) < dataIso) continue;
    if (!millor || s.dataIso > millor.dataIso) millor = s;
  }
  return millor;
}

/** Cerca un diputat pel nom (sense tractament ni accents). */
export function trobaPerNom<T extends { nomComplet: string }>(nom: string, persones: T[]): T | null {
  const k = clauNomPersona(nom);
  if (!k) return null;
  const exacte = persones.find((p) => clauNomPersona(p.nomComplet) === k);
  if (exacte) return exacte;
  const parts = k.split(" ");
  if (parts.length < 2) return null;
  const candidats = persones.filter((p) => {
    const pk = clauNomPersona(p.nomComplet);
    return parts.every((x) => pk.includes(x));
  });
  return candidats.length === 1 ? candidats[0] : null;
}

/** Cerca un grup pel nom llarg ("Grup Parlamentari de Junts") o les sigles. */
export function trobaGrup<T extends { nom: string; sigles: string | null }>(nom: string | null | undefined, grups: T[]): T | null {
  if (!nom) return null;
  const k = clauNomOrgan(nom).replace(/^gp\s+/, "grup parlamentari ");
  return (
    grups.find((g) => clauNomOrgan(g.nom) === k) ??
    grups.find((g) => g.sigles && clauNomOrgan(g.sigles) === k) ??
    grups.find((g) => k.includes(clauNomOrgan(g.nom)) || clauNomOrgan(g.nom).includes(k)) ??
    null
  );
}

// ─── Canal: punts de l'ordre del dia dins del vídeo (regió `regio_pods`) ─────

export interface PuntVideoCanal {
  podId: string;
  fragmentId: string;
  /** Títol del punt tal com el dona el Canal (acaba amb el tram entre parèntesis) */
  titol: string;
  numTram: string | null;
  /** Segons d'inici i de fi dins de l'HLS del fragment */
  iniciSeg: number;
  fiSeg: number | null;
  /** Hora de rellotge ("09:31") */
  hora: string | null;
}

/** Punts de l'ordre del dia d'un vídeo amb el tram i el rang de temps (inici/fi) dins del fragment. */
export function parsePuntsVideoCanal(html: string): PuntVideoCanal[] {
  const out: PuntVideoCanal[] = [];
  for (const raw of itemsMediaList(html)) {
    const it = desentitats(raw).replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
    const m = it.match(/posicionar_agrupacio_pod\('(\d+)',\s*(\d+),\s*'([\s\S]*?)',\s*'(\d*)',\s*'(\d*)'\)/);
    if (!m) continue;
    const titol = netejaText(m[3]);
    const hora = horaDeText(raw.match(/MediaList-title">([^<]*)/)?.[1] ?? "");
    if (out.some((o) => o.podId === m[2])) continue;
    out.push({
      podId: m[2],
      fragmentId: m[1],
      titol: netejaText(titol.replace(/\s*\(\d{3}-\d{5}\/\d{2}\)\s*$/, "")),
      numTram: tramsDeText(titol).pop() ?? null,
      iniciSeg: parseInt(m[4] || "0", 10),
      fiSeg: m[5] ? parseInt(m[5], 10) : null,
      hora,
    });
  }
  return out;
}

// ─── Transcripció / DSPC: torns de paraula ───────────────────────────────────

export interface TornTranscripcio {
  ordre: number;
  /** Nom de l'orador tal com surt ("El president", "Sílvia Orriols Serra") */
  orador: string;
  /** Nom propi quan es pot deduir ("El president de la Generalitat (Salvador Illa Roca)" → "Salvador Illa Roca") */
  nom: string | null;
  /** Càrrec quan l'encapçalament és un càrrec ("president", "consellera de Salut") */
  carrec: string | null;
  text: string;
  /** Pàgina del PDF on comença (1-based, segons els separadors de pàgina) */
  pagina: number | null;
}

const CAPCALERES_PAGINA = [
  /^TRANSCRIPCIÓ EN BRUT$/,
  /^Ple del Parlament$/,
  /^Sessió núm\. [\d.]+ \/ .+$/,
  /^Diari de Sessions del Parlament de Catalunya$/,
  /^DSPC-[PCD] \d+$/,
  /^Sèrie [PCD] - Núm\. \d+$/i,
  /^\d{1,4}$/,
];

const CARREC_RE = /^(?:El|La)\s+((?:vice)?president[a]?(?:\s+(?:primer|primera|segon|segona))?|secretari[a]?\s+(?:primer|primera|segon|segona|tercer|tercera|quart|quarta)|president[a]? de la Generalitat|conseller[a]?\s+(?:de\s+|d['’])[A-ZÀ-Ú][^()]{0,90}|(?:vice)?president[a]? del Govern)(?:\s*\(([^)]+)\))?$/;

/**
 * Parteix el text d'una transcripció en brut o d'un DSPC en torns de paraula.
 * Un torn comença amb una línia sola que és l'orador: un càrrec («El president»,
 * «La consellera de Salut (Nom)») o un nom conegut (diputats i oradors del vídeo).
 * Es descarten les capçaleres de pàgina i el preàmbul anterior al primer orador.
 */
export function segmentaTranscripcio(textBrut: string, nomsConeguts: string[]): TornTranscripcio[] {
  const noms = new Map<string, string>();
  for (const n of nomsConeguts) {
    const k = clauNomPersona(n);
    if (k.split(" ").length >= 2) noms.set(k, treuTractament(n));
  }
  const torns: TornTranscripcio[] = [];
  let actual: TornTranscripcio | null = null;
  let pagina = 1;
  for (const brut of textBrut.replace(/\r/g, "").split("\n")) {
    const linia = brut.replace(/\t+/g, " ").replace(/ꞏ/g, "·").replace(/\s+/g, " ").trim();
    if (linia === "---") {
      pagina++;
      continue;
    }
    if (!linia || CAPCALERES_PAGINA.some((r) => r.test(linia))) continue;
    let orador: { orador: string; nom: string | null; carrec: string | null } | null = null;
    if (linia.length <= 140 && !/[.:;,]$/.test(linia)) {
      const c = linia.match(CARREC_RE);
      if (c) orador = { orador: linia, nom: c[2] ? treuTractament(c[2]) : null, carrec: c[1].toLowerCase() };
      else {
        const k = clauNomPersona(linia);
        if (noms.has(k)) orador = { orador: linia, nom: noms.get(k)!, carrec: null };
      }
    }
    if (orador) {
      if (actual) torns.push(actual);
      actual = { ordre: torns.length, ...orador, text: "", pagina };
      continue;
    }
    if (!actual) continue;
    // Uneix línies (i síl·labes partides a final de línia)
    if (actual.text.endsWith("-") && /^[a-zà-ÿ]/.test(linia)) actual.text = actual.text.slice(0, -1) + linia;
    else actual.text = actual.text ? `${actual.text}\n${linia}` : linia;
  }
  if (actual) torns.push(actual);
  return torns
    .map((t) => ({ ...t, text: t.text.replace(/([^.!?:»)])\n(?=[a-zà-ÿ(«])/g, "$1 ").trim() }))
    .filter((t) => t.text.length > 0)
    .map((t, i) => ({ ...t, ordre: i }));
}

/**
 * Alinea seqüencialment les intervencions del vídeo amb els torns de la
 * transcripció (mateix orador, en ordre): retorna, per a cada intervenció,
 * l'índex del torn o null. Els torns «El president/La presidenta» casen amb
 * les intervencions de la Mesa.
 */
export function alineaTorns(
  intervencions: Array<{ orador: string; grup: string | null }>,
  torns: Array<{ nom: string | null; orador: string; carrec: string | null }>,
  finestra = 12
): Array<number | null> {
  const clauTorn = (t: { nom: string | null; orador: string; carrec: string | null }) =>
    t.nom ? clauNomPersona(t.nom) : /^president[a]?$|^vicepresident/.test(t.carrec ?? "") ? "__mesa" : clauNomPersona(t.orador);
  const claus = torns.map(clauTorn);
  const out: Array<number | null> = [];
  let j = 0;
  for (const it of intervencions) {
    const mesa = /^Mesa del Parlament$/i.test(it.grup ?? "");
    const k = clauNomPersona(it.orador);
    let trobat: number | null = null;
    for (let x = j; x < Math.min(claus.length, j + finestra); x++) {
      if (claus[x] === k || (mesa && claus[x] === "__mesa")) {
        trobat = x;
        break;
      }
    }
    out.push(trobat);
    if (trobat !== null) j = trobat + 1;
  }
  return out;
}
