/**
 * Històric de sessions del Parlament — part pura (sense BD ni xarxa).
 *
 * Fonts que es combinen (lib/parlament-sessions-sync.ts):
 *  - SIAP «Consulta de sessions» (APEX 300, pàg. 60, àlies `cerca-sessions`):
 *    TOTES les sessions tingudes de tots els òrgans d'una legislatura, paginat
 *    (màxim 100 files per pàgina encara que es demanin 500). La data és en UTC
 *    («29/09/2026 - 14:00» = 16:00 a Barcelona) i el número (NUM_SESS) és el
 *    número intern del SIAP, que NO sempre coincideix amb el número oficial de
 *    sessió («sessió núm. 53» del Ple = NUM_SESS 58). En canvi, el p_od0 de
 *    l'ordre del dia és òrgan (5 xifres) + legislatura (2) + NUM_SESS (3):
 *    0131615045 = CEFP (1316), XV, sessió SIAP 45.
 *  - Web «Sessions tingudes» (/web/…, número oficial i enllaç als acords).
 *  - DSPC (cercador de documents del SIAP): número oficial i part de cada
 *    sessió («50.3, ordinària 51.1, específica») amb la data de la reunió.
 *  - Agenda (sessions convocades amb p_od0).
 *
 * Cada fila de sessió desa a `fonts` d'on surt (SIAP, WEB, AGENDA, DSPC) i a
 * `raw` el registre de cada font.
 */

import { parseApexReport, type ApexInforme } from "./parlament-siap-core";
import { dataLocalIso, dataNumerica, netejaText, refDspc, sumaDies, tramsDeText } from "./parlament-sessions-core";

/** El SIAP retorna com a molt 100 files per pàgina (encara que se'n demanin 500). */
export const MIDA_PAGINA_SIAP = 100;

/**
 * Cert si una pàgina és la darrera: no ha retornat res o n'ha retornat menys
 * de les que pot retornar (mín. entre les demanades i el sostre del servidor).
 */
export function esDarreraPagina(rebudes: number, demanades: number, sostre = MIDA_PAGINA_SIAP): boolean {
  return rebudes === 0 || rebudes < Math.min(demanades, sostre);
}

// ─── Sessions del SIAP ────────────────────────────────────────────────────────

export interface SessioSiap {
  legislatura: string | null;
  /** Codi d'òrgan (p_codi) tret de l'enllaç d'acords; null si no n'hi ha */
  organCodi: string | null;
  organNom: string;
  organBreu: string | null;
  /** Número intern del SIAP (NUM_SESS) — no és el número oficial */
  siapNum: string;
  /** Data i hora locals (Barcelona) */
  dataIso: string;
  hora: string | null;
  /** Instant d'inici (UTC) */
  inici: string;
  caracter: string | null;
  urlAcords: string | null;
  /** p_od0 deduït (òrgan + legislatura + número SIAP) */
  pOd0: string | null;
  /** Fila tal com surt a l'informe */
  raw: Record<string, string>;
}

/** "29/09/2026 - 14:00" (UTC) → instant. null si no és una data. */
export function instantDeSiap(text: string | null | undefined): Date | null {
  const t = netejaText(text);
  const dia = dataNumerica(t);
  if (!dia) return null;
  const h = t.match(/(\d{1,2}):(\d{2})\s*$/);
  return new Date(`${dia}T${h ? `${h[1].padStart(2, "0")}:${h[2]}` : "00:00"}:00.000Z`);
}

/** Hora local de Barcelona d'un instant ("16:00"). */
export function horaLocal(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hour12: false })
    .format(d)
    .replace(/^24:/, "00:");
}

/** p_od0 d'una sessió: òrgan (5 xifres) + legislatura (2) + número SIAP (3). */
export function pOd0DeSiap(organCodi: string | null, legislatura: string | null, siapNum: string | null): string | null {
  if (!organCodi || !legislatura || !siapNum) return null;
  if (!/^\d{1,5}$/.test(organCodi) || !/^\d{1,2}$/.test(legislatura) || !/^\d{1,3}$/.test(siapNum)) return null;
  return `${organCodi.padStart(5, "0")}${legislatura.padStart(2, "0")}${siapNum.padStart(3, "0")}`;
}

export function sessionsDeInformeSiap(inf: ApexInforme): SessioSiap[] {
  const out: SessioSiap[] = [];
  for (const f of inf.files) {
    const t = f.text;
    const inici = instantDeSiap(t.DATA_INICI_SESS);
    const siapNum = netejaText(t.NUM_SESS);
    if (!inici || !siapNum) continue;
    const url = f.links.ACORDS?.[0] ?? null;
    const organCodi = url?.match(/[?&]p_codi=(\d+)/)?.[1] ?? null;
    const legislatura = netejaText(t.LEGISLATURA) || url?.match(/[?&]p_legislatura=(\d+)/)?.[1] || null;
    const hora = /\d{1,2}:\d{2}\s*$/.test(t.DATA_INICI_SESS ?? "") ? horaLocal(inici) : null;
    out.push({
      legislatura,
      organCodi,
      organNom: netejaText(t.DESC_LLARGA_ENT) || netejaText(t.DESC_ENT),
      organBreu: netejaText(t.DESC_ENT) || null,
      siapNum,
      dataIso: dataLocalIso(inici),
      hora,
      inici: inici.toISOString(),
      caracter: netejaText(t.DESC_CARACTER_SESS) || null,
      urlAcords: url,
      pOd0: pOd0DeSiap(organCodi, legislatura, siapNum),
      raw: { ...t, ...(url && { ACORDS_URL: url }) },
    });
  }
  return out;
}

/** Una pàgina de resultats del cercador de sessions (HTML de la regió). */
export function parseSessionsSiap(html: string): SessioSiap[] {
  return sessionsDeInformeSiap(parseApexReport(html));
}

// ─── Encaix d'una sessió amb les ja desades ──────────────────────────────────

export interface CandidataSessio {
  id: string;
  pOd0: string | null;
  siapNum: string | null;
  numSessio: string | null;
  hora: string | null;
  dataIso: string;
}

/**
 * Tria, entre les sessions desades del mateix òrgan i dia, la que correspon a
 * una sessió llegida d'una altra font. Per ordre: mateix p_od0, mateix número
 * SIAP, mateixa hora (si totes dues en tenen) i, si no, l'única del dia que
 * encara no té cap identificador d'aquesta font. Mai n'encaixa dues de
 * diferents: si n'hi ha diverses sense criteri, retorna null (es crea nova).
 */
export function encaixaSessio<T extends CandidataSessio>(
  candidates: T[],
  s: { pOd0?: string | null; siapNum?: string | null; numSessio?: string | null; hora?: string | null; dataIso: string }
): T | null {
  if (s.pOd0) {
    const x = candidates.find((c) => c.pOd0 === s.pOd0);
    if (x) return x;
  }
  if (s.siapNum) {
    const x = candidates.find((c) => c.siapNum === s.siapNum);
    if (x) return x;
  }
  if (s.numSessio) {
    const x = candidates.find((c) => c.numSessio === s.numSessio);
    if (x) return x;
  }
  const delDia = candidates.filter((c) => c.dataIso === s.dataIso);
  // Lliures: sense identificador incompatible
  const lliures = delDia.filter(
    (c) =>
      (!s.pOd0 || !c.pOd0) &&
      (!s.siapNum || !c.siapNum) &&
      (!s.numSessio || !c.numSessio)
  );
  if (lliures.length === 0) return null;
  if (s.hora) {
    const mateixaHora = lliures.filter((c) => c.hora === s.hora);
    if (mateixaHora.length === 1) return mateixaHora[0];
  }
  if (lliures.length !== 1) return null;
  const c = lliures[0];
  if (!c.hora || !s.hora) return c;
  // Hores diferents el mateix dia: si la diferència és petita (retard, hora de convocatòria) és la mateixa
  const min = (h: string) => parseInt(h.slice(0, 2), 10) * 60 + parseInt(h.slice(3, 5), 10);
  return Math.abs(min(c.hora) - min(s.hora)) <= 180 ? c : null;
}

// ─── DSPC ─────────────────────────────────────────────────────────────────────

/**
 * Parts de sessió d'un DSPC amb el caràcter: "50.3, ordinària 51.1, específica"
 * → [{ sessio: "50", part: "3", caracter: "ordinària" }, { sessio: "51", part: "1", caracter: "específica" }].
 */
export function partsDspc(text: string | null | undefined): Array<{ sessio: string; part: string | null; caracter: string | null }> {
  const out: Array<{ sessio: string; part: string | null; caracter: string | null }> = [];
  for (const m of Array.from(netejaText(text).matchAll(/(?:^|[\s,])(\d{1,3})(?:\.(\d{1,2}))?(?:,\s*([a-zà-ÿ]+))?(?=[\s,]|$)/gi))) {
    if (out.some((o) => o.sessio === m[1] && o.part === (m[2] ?? null))) continue;
    out.push({ sessio: m[1], part: m[2] ?? null, caracter: m[3] ? m[3].toLowerCase() : null });
  }
  return out;
}

export interface DspcSessions {
  serie: string;
  numero: string;
  /** Data de la reunió (ISO) */
  dataIso: string | null;
  organNom: string | null;
  parts: Array<{ sessio: string; part: string | null; caracter: string | null }>;
  url: string;
  titol: string;
}

/** Fila del cercador de documents → DSPC amb les sessions. null si no és un DSPC útil. */
export function dspcDeDocument(d: { titol: string; data: string | null; organ: string | null; sessions: string | null; url: string | null }): DspcSessions | null {
  const ref = refDspc(d.titol);
  if (!ref || !d.url) return null;
  return {
    serie: ref.serie,
    numero: ref.numero,
    dataIso: dataNumerica(d.data),
    organNom: d.organ ? netejaText(d.organ) : null,
    parts: partsDspc(d.sessions),
    url: d.url,
    titol: netejaText(d.titol),
  };
}

/** Ordre de processament: per data i número (les primeres parts assignen el número oficial). */
export function ordenaDspc<T extends { dataIso: string | null; numero: string }>(docs: T[]): T[] {
  return [...docs].sort((a, b) => (a.dataIso ?? "").localeCompare(b.dataIso ?? "") || parseInt(a.numero, 10) - parseInt(b.numero, 10));
}

/** Cert si la part és la primera reunió de la sessió (la data del DSPC és la d'inici). */
export function esPrimeraPart(part: string | null): boolean {
  return part === null || part === "1";
}

// ─── Reintents per fase (ParlamentSessio.syncInfo) ───────────────────────────

/** Fases de la càrrega amb reintents (`estrats` és la dels vídeos del Canal, a ParlamentSessioVideo.syncInfo). */
export const FASES_SESSIO = ["acords", "ordreDia", "torns", "transcripcions", "estrats"] as const;
export type FaseSessio = (typeof FASES_SESSIO)[number];

export interface EstatFase {
  intents: number;
  /** Darrer error (curt) */
  error?: string | null;
  /** Darrer intent (ISO) */
  at?: string | null;
  /** Font que ha resolt la fase (p. ex. "DSPC", "TRANSCRIPCIO", "WEB") */
  font?: string | null;
}

export type SyncInfo = Partial<Record<FaseSessio, EstatFase>>;

export const MAX_INTENTS_FASE = 6;

export function llegeixSyncInfo(v: unknown): SyncInfo {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as SyncInfo) : {};
}

/**
 * Cert si cal (re)intentar una fase: mai provada, o fallida amb menys de
 * `max` intents i passat el temps d'espera (1 h, 2 h, 4 h… fins a 2 dies).
 */
export function calIntentar(e: EstatFase | undefined, ara: Date, max = MAX_INTENTS_FASE): boolean {
  if (!e || !e.error) return true;
  if (e.intents >= max) return false;
  const espera = Math.min(48, 2 ** Math.max(0, e.intents - 1)) * 3_600_000;
  return !e.at || new Date(e.at).getTime() + espera <= ara.getTime();
}

/** Nou syncInfo amb el resultat d'un intent d'una fase. */
export function anotaFase(info: unknown, fase: FaseSessio, r: { ok: boolean; error?: string | null; font?: string | null }, ara: Date): SyncInfo {
  const base = llegeixSyncInfo(info);
  const prev = base[fase];
  return {
    ...base,
    [fase]: {
      intents: r.ok ? 0 : (prev?.intents ?? 0) + 1,
      error: r.ok ? null : (r.error ?? "Error").slice(0, 300),
      at: ara.toISOString(),
      ...(r.font !== undefined ? { font: r.font } : prev?.font ? { font: prev.font } : {}),
    },
  };
}

/** Cert si la fase ha esgotat els intents (error definitiu, es mostra a la salut). */
export function faseEsgotada(e: EstatFase | undefined, max = MAX_INTENTS_FASE): boolean {
  return !!e?.error && e.intents >= max;
}

// ─── Cobertura ────────────────────────────────────────────────────────────────

export function percentatge(n: number, total: number): number | null {
  return total > 0 ? Math.round((n / total) * 1000) / 10 : null;
}

/** Afegeix una font a la llista (sense duplicats, ordre estable). */
export function ambFont(fonts: string[] | null | undefined, font: string): string[] {
  const arr = Array.isArray(fonts) ? fonts : [];
  return arr.includes(font) ? arr : [...arr, font];
}

// ─── Transcripcions de comissions ────────────────────────────────────────────

/**
 * L'índex de transcripcions de comissions enllaça una fitxa HTML
 * (`…transcripcions-comissions/index.html?p_format=D&p_id=…`), no el PDF: el
 * PDF és l'enllaç `/document/trancripcio/<id>.pdf` de la fitxa. null si no n'hi ha.
 */
export function pdfDeFitxaTranscripcio(html: string, base = "https://www.parlament.cat"): string | null {
  const m = html.match(/href="([^"]*\/document\/trancripcio\/[^"]+\.pdf)"/i);
  if (!m) return null;
  return m[1].startsWith("http") ? m[1] : `${base}${m[1].startsWith("/") ? "" : "/"}${m[1]}`;
}

/** Cert si l'URL és la fitxa HTML d'una transcripció (i no el PDF). */
export function esFitxaTranscripcio(url: string): boolean {
  return /transcripcions-comissions\/index\.html\?[^#]*p_format=D/i.test(url);
}

// ─── Cues de l'històric: prioritat ────────────────────────────────────────────

/** Òrgans que sempre van primer: Ple, Mesa, Junta de Portaveus i Diputació Permanent. */
export const ORGANS_PRIORITARIS = ["46", "53", "54", "147"];

/**
 * Ordre de processament de les cues (acords, ordres del dia, vídeos): primer
 * els elements mai provats, després per prioritat de l'òrgan (Ple i òrgans de
 * govern de la cambra, després els òrgans on l'espai té iniciatives pròpies o
 * seguides, després la resta) i, dins de cada grup, del més nou al més antic.
 */
export function ordenaCua<T extends { organCodi: string | null; data: Date; provat?: boolean }>(items: T[], prioritaris: ReadonlySet<string>): T[] {
  const nivell = (c: string | null) => (c && ORGANS_PRIORITARIS.includes(c) ? 0 : c && prioritaris.has(c) ? 1 : 2);
  return [...items].sort(
    (a, b) => Number(!!a.provat) - Number(!!b.provat) || nivell(a.organCodi) - nivell(b.organCodi) || b.data.getTime() - a.data.getTime()
  );
}

// ─── Canal: quan cal (tornar a) llegir les intervencions d'un vídeo ─────────

const H = 3_600_000;

/**
 * Cert si cal llegir (o tornar a llegir) les intervencions d'un vídeo:
 *  - mai llegides (respectant l'espera dels reintents si ha fallat);
 *  - de menys de 3 dies (el Canal hi afegeix estrats durant el directe): cada 12 h;
 *  - llegides sense cap intervenció perquè el Canal encara no l'havia indexat
 *    (les comissions triguen mesos): cada 2 dies el primer mes, després cada
 *    7 dies, fins a un any.
 */
export function estratsPendents(
  v: { data: Date; estratsAt: Date | null; numEstrats: number | null; syncInfo?: unknown; signes?: boolean },
  ara: Date
): boolean {
  const info = llegeixSyncInfo(v.syncInfo).estrats;
  if (!calIntentar(info, ara)) return false;
  if (!v.estratsAt) return true;
  const edat = ara.getTime() - v.data.getTime();
  const desDe = ara.getTime() - v.estratsAt.getTime();
  if (edat < 3 * 24 * H) return desDe >= 12 * H;
  if ((v.numEstrats ?? 0) > 0 || v.signes) return false;
  if (edat > 365 * 24 * H) return false;
  return desDe >= (edat < 30 * 24 * H ? 2 : 7) * 24 * H;
}

/** Vídeo pendent que el Canal encara no ha indexat (llegit, sense intervencions). */
export function esperaIndexCanal(v: { estratsAt: Date | null; numEstrats: number | null; signes?: boolean }): boolean {
  return !!v.estratsAt && !v.signes && (v.numEstrats ?? 0) === 0;
}

/**
 * Sessió d'un vídeo: mateix òrgan, la sessió que comença el mateix dia o fins a
 * `marge` dies abans (el Ple dura diversos dies). Si n'hi ha diverses el mateix
 * dia, la que comença més a prop (abans o com a molt 1 h després) de l'hora del vídeo.
 */
export function sessioDeVideoPerData<T extends { dataIso: string; hora: string | null }>(sessions: T[], dataIso: string, hora: string | null, marge = 0): T | null {
  const cands = sessions.filter((s) => s.dataIso <= dataIso && sumaDies(s.dataIso, marge) >= dataIso);
  if (!cands.length) return null;
  const darrerDia = cands.reduce((m, s) => (s.dataIso > m ? s.dataIso : m), cands[0].dataIso);
  const delDia = cands.filter((s) => s.dataIso === darrerDia);
  if (delDia.length === 1 || !hora || darrerDia !== dataIso) return delDia.sort((a, b) => (b.hora ?? "").localeCompare(a.hora ?? ""))[0];
  const min = (h: string) => parseInt(h.slice(0, 2), 10) * 60 + parseInt(h.slice(3, 5), 10);
  const v = min(hora);
  const amb = delDia.filter((s) => s.hora);
  const abans = amb.filter((s) => min(s.hora!) <= v + 60).sort((a, b) => min(b.hora!) - min(a.hora!));
  return abans[0] ?? amb.sort((a, b) => min(a.hora!) - min(b.hora!))[0] ?? delDia[0];
}

// ─── Acords: URL candidates ───────────────────────────────────────────────────

/**
 * URL de la pàgina d'acords d'una sessió, per ordre de fiabilitat: la del número
 * oficial, la que ha donat la web «Sessions tingudes» i, si no n'hi ha cap, la
 * del número intern del SIAP (coincideix amb l'oficial a les comissions, la Mesa i
 * la Junta, però NO al Ple, on el SIAP numera cada reunió). La pàgina es valida
 * per la data abans de desar-la. `siap` indica que és la deduïda del SIAP.
 */
export function urlAcordsSessio(
  s: { organCodi: string; numSessio: string | null; urlAcords: string | null; siapNum: string | null },
  legislatura: string,
  url: (codi: string, leg: string, num: string) => string
): { url: string; siap: boolean } | null {
  if (s.numSessio) return { url: url(s.organCodi, legislatura, s.numSessio), siap: false };
  if (s.urlAcords) return { url: s.urlAcords, siap: false };
  if (s.siapNum && s.organCodi !== "46" && /^\d+$/.test(s.organCodi)) return { url: url(s.organCodi, legislatura, s.siapNum), siap: true };
  return null;
}

// ─── Acords des del SIAP: resolucions i mocions aprovades ────────────────────

export interface DocAcordSiap {
  tipus: "RESL" | "MOC";
  /** «Resolució 858/XV del Parlament de Catalunya, sobre…» */
  titol: string;
  /** Tram de la iniciativa (250-00760/15, 302-00284/15) */
  numTram: string | null;
  /** Data d'adopció (ISO) */
  dataIso: string | null;
  url: string | null;
}

export interface SessioPerAcords {
  id: string;
  organCodi: string;
  dataIso: string;
  /** Trams de l'ordre del dia (o dels punts del vídeo) */
  trams: ReadonlySet<string>;
}

export interface AcordSiap {
  ordre: number;
  titol: string;
  numTram: string | null;
  text: string;
  resultat: "APROVAT";
  font: "SIAP";
  document: string | null;
}

/** Document del cercador → acord adoptat (null si no és una resolució o moció datada). */
export function docAcordSiap(tipus: "RESL" | "MOC", d: { titol: string; numTram: string | null; data: string | null; url: string | null }): DocAcordSiap | null {
  const titol = netejaText(d.titol);
  const dataIso = dataNumerica(d.data);
  if (!titol || !dataIso) return null;
  return { tipus, titol, numTram: d.numTram ? tramsDeText(d.numTram)[0] ?? null : null, dataIso, url: d.url };
}

/**
 * Assigna les resolucions i mocions aprovades a les sessions que les han
 * adoptat: la sessió del mateix dia que tenia el tram a l'ordre del dia (o als
 * punts del vídeo); les mocions, si no, el Ple d'aquell dia (o fins a 3 dies
 * abans: el Ple dura diversos dies). Les que no encaixen no s'assignen.
 */
export function assignaAcordsSiap(docs: DocAcordSiap[], sessions: SessioPerAcords[]): Map<string, AcordSiap[]> {
  const perDia = new Map<string, SessioPerAcords[]>();
  for (const s of sessions) perDia.set(s.dataIso, [...(perDia.get(s.dataIso) ?? []), s]);
  const out = new Map<string, AcordSiap[]>();
  for (const d of docs) {
    if (!d.dataIso) continue;
    let s: SessioPerAcords | undefined;
    if (d.numTram) {
      for (let i = 0; i <= 3 && !s; i++) s = (perDia.get(sumaDies(d.dataIso, -i)) ?? []).find((x) => x.trams.has(d.numTram!));
    }
    if (!s && d.tipus === "MOC") {
      for (let i = 0; i <= 3 && !s; i++) s = (perDia.get(sumaDies(d.dataIso, -i)) ?? []).find((x) => x.organCodi === "46");
    }
    if (!s) continue;
    const l = out.get(s.id) ?? [];
    if (l.some((a) => a.titol === d.titol)) continue;
    const nom = d.titol.match(/^((?:Resolució|Moció)\s+\d+\/[IVXL]+)/i)?.[1] ?? (d.tipus === "MOC" ? "Moció" : "Resolució");
    l.push({ ordre: l.length + 1, titol: d.titol, numTram: d.numTram, text: `S'aprova la ${nom}.`, resultat: "APROVAT", font: "SIAP", document: d.url });
    out.set(s.id, l);
  }
  return out;
}

// ─── Torns de paraula: substitució transcripció → DSPC i presidència ────────

type TornClau = { orador: string; nom: string | null; carrec: string | null };

/** Clau d'orador d'un torn (nom propi si n'hi ha; si no, l'encapçalament normalitzat). */
export function clauOradorTorn(t: TornClau): string {
  const k = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  return t.nom ? k(t.nom) : k(t.orador);
}

/**
 * Quan el text d'una sessió es torna a partir (p. ex. el DSPC substitueix la
 * transcripció en brut), reaprofita l'id dels torns antics que corresponen als
 * nous: alineació seqüencial pel mateix orador dins d'una finestra. Així els
 * enllaços del visor (#torn-<id>) i els fragments del cercador (torn:<id>)
 * sobreviuen. Retorna, per a cada torn nou, l'id antic o null.
 */
export function reutilitzaIdsTorns(vells: Array<TornClau & { id: string }>, nous: TornClau[], finestra = 15): Array<string | null> {
  const claus = vells.map(clauOradorTorn);
  const usats = new Set<number>();
  const out: Array<string | null> = [];
  let j = 0;
  for (const t of nous) {
    const k = clauOradorTorn(t);
    let trobat: number | null = null;
    for (let x = j; x < Math.min(vells.length, j + finestra); x++) {
      if (!usats.has(x) && claus[x] === k) {
        trobat = x;
        break;
      }
    }
    if (trobat === null) {
      out.push(null);
      continue;
    }
    usats.add(trobat);
    out.push(vells[trobat].id);
    j = trobat + 1;
  }
  return out;
}

export interface PresidenciaOrgan {
  nom: string;
  diputatCodi: string | null;
  desde: Date | null;
  fins: Date | null;
}

/** Qui presidia l'òrgan en una data (el càrrec vigent aquell dia; si no se sap, el darrer conegut). */
export function presidentEnData(presidents: PresidenciaOrgan[], data: Date): PresidenciaOrgan | null {
  const t = data.getTime();
  const vigent = presidents.filter((p) => (!p.desde || p.desde.getTime() <= t) && (!p.fins || p.fins.getTime() >= t));
  if (vigent.length === 1) return vigent[0];
  if (vigent.length > 1) return null;
  return presidents.length === 1 ? presidents[0] : null;
}

/**
 * Resol els encapçalaments genèrics «El president» / «La presidenta» a la
 * persona que presideix (al Ple, el president del Parlament; a les comissions,
 * el president de l'òrgan). Els vicepresidents i els càrrecs del Govern («El
 * president de la Generalitat») no es toquen.
 */
export function resolPresidencia<T extends TornClau>(t: T, president: PresidenciaOrgan | null): T & { diputatCodi?: string | null } {
  if (t.nom || !president || !/^president(a)?$/.test((t.carrec ?? "").trim())) return t;
  return { ...t, nom: president.nom, diputatCodi: president.diputatCodi };
}
