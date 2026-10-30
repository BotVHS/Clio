/**
 * Transcripció amb IA dels vídeos del Canal Parlament — part pura (sense BD ni
 * xarxa): estats i transicions, selecció de candidats, límit de cost, ordres
 * d'ffmpeg, alineació de la sortida de WhisperX amb els torns oficials (DSPC o
 * transcripció) i atribució dels parlants diaritzats a diputats, Govern o
 * presidència. Testejat a __tests__/parlament-transcripcio-ia.test.ts.
 *
 * Servidor (pipeline, cua, font de sincronització): lib/parlament-transcripcio-ia.ts.
 * Equivalent municipal (del qual es reaprofita el format i el worker de RunPod):
 * lib/municipi-plens-pipeline.ts i lib/municipi-plens.ts.
 */

import type { PleSegment, PleTranscripcio } from "./municipi-plens";
import { clauNomPersona } from "./parlament-sessions-core";
import { IA_ESTATS, IA_ESTATS_ACTIUS, IA_ESTAT_LABEL, esActiu, esEstatIa, nomParlantIa, type IaEstat } from "./parlament-transcripcio-ia-estats";

// ─── Estats ───────────────────────────────────────────────────────────────────

export { IA_ESTATS, IA_ESTATS_ACTIUS, IA_ESTAT_LABEL, esActiu, esEstatIa, nomParlantIa, type IaEstat };

/** Transicions permeses de la màquina d'estats. */
const TRANSICIONS: Record<IaEstat, readonly IaEstat[]> = {
  PENDENT: ["EXTRAIENT", "ENVIAT", "ERROR", "CANCELLAT"],
  // PENDENT: represa després d'un reinici a mitja extracció
  EXTRAIENT: ["ENVIAT", "ERROR", "CANCELLAT", "PENDENT"],
  ENVIAT: ["TRANSCRIVINT", "COMPLETAT", "ERROR", "CANCELLAT"],
  TRANSCRIVINT: ["COMPLETAT", "ERROR", "CANCELLAT", "ENVIAT"],
  // Tornar a transcriure (manual)
  COMPLETAT: ["PENDENT"],
  ERROR: ["PENDENT"],
  CANCELLAT: ["PENDENT"],
};

export function potTransicio(de: string, a: IaEstat): boolean {
  return esEstatIa(de) && (de === a ? esActiu(a) : TRANSICIONS[de].includes(a));
}

/** Estats des dels quals es pot passar a `a` (per a updateMany condicionals). */
export function origensDe(a: IaEstat): IaEstat[] {
  return IA_ESTATS.filter((e) => potTransicio(e, a));
}

/** Intents automàtics màxims després d'un error (després, només manual). */
export const IA_MAX_INTENTS = 3;

/** Cert si un registre en ERROR es pot tornar a provar automàticament (espera 2, 4, 8 h…). */
export function calReintentar(r: { estat: string; intents: number; updatedAt: Date }, ara: Date, max = IA_MAX_INTENTS): boolean {
  if (r.estat !== "ERROR" || r.intents >= max) return false;
  const espera = Math.min(48, 2 ** Math.max(1, r.intents)) * 3_600_000;
  return r.updatedAt.getTime() + espera <= ara.getTime();
}

// ─── Configuració (variables d'entorn) ────────────────────────────────────────

export interface ConfigIa {
  /** La font horària encua vídeos sola (PARLAMENT_IA_AUTO, per defecte sí) */
  auto: boolean;
  /** Dies que s'espera el Canal abans de transcriure un vídeo sense torns (PARLAMENT_IA_DIES_ESPERA, 7) */
  diesEspera: number;
  /** Hores d'àudio màximes enviades a RunPod per dia (PARLAMENT_IA_MAX_HORES_DIA, 12) */
  maxHoresDia: number;
  /** Vídeos nous encuats per execució de la font (PARLAMENT_IA_MAX_PER_EXECUCIO, 6) */
  maxPerExecucio: number;
  /** Vídeos en paral·lel (PARLAMENT_IA_CONCURRENCIA o PLENS_CONCURRENCIA, 2) */
  concurrencia: number;
  /** Vídeos més llargs es descarten (PARLAMENT_IA_MAX_DURADA_HORES, 12) */
  maxDuradaHores: number;
  /** Només el Ple i els òrgans amb iniciatives pròpies/seguides (PARLAMENT_IA_NOMES_PRIORITARIS) */
  nomesPrioritaris: boolean;
  /** Esborra l'àudio en acabar bé (PARLAMENT_IA_ESBORRA_AUDIO, per defecte sí) */
  esborraAudio: boolean;
  /** Bitrat de l'mp3 (PARLAMENT_IA_AUDIO_KBPS, 32) */
  audioKbps: number;
  /** Idioma per a Whisper (PARLAMENT_IA_IDIOMA o PLENS_IDIOMA, "ca") */
  idioma: string | null;
  /** Model de Whisper (PARLAMENT_IA_WHISPER_MODEL o PLENS_WHISPER_MODEL, large-v3) */
  model: string;
  /** Temps màxim a la GPU per vídeo, minuts (PARLAMENT_IA_RUNPOD_TIMEOUT_MIN o PLENS_RUNPOD_TIMEOUT_MIN, 240) */
  timeoutMin: number;
  /** Límit superior de parlants per a la diarització (PARLAMENT_IA_MAX_PARLANTS, 40) */
  maxParlants: number;
}

function intDe(env: Record<string, string | undefined>, noms: string[], def: number, min: number, max: number): number {
  for (const n of noms) {
    const v = parseInt(env[n] ?? "", 10);
    if (Number.isFinite(v)) return Math.min(max, Math.max(min, v));
  }
  return def;
}

function boolDe(v: string | undefined, def: boolean): boolean {
  if (v === undefined || v.trim() === "") return def;
  return !/^(0|false|no|off)$/i.test(v.trim());
}

export function configIa(env: Record<string, string | undefined> = process.env): ConfigIa {
  const idioma = (env.PARLAMENT_IA_IDIOMA ?? env.PLENS_IDIOMA ?? "ca").trim();
  return {
    auto: boolDe(env.PARLAMENT_IA_AUTO, true),
    diesEspera: intDe(env, ["PARLAMENT_IA_DIES_ESPERA"], 7, 0, 365),
    maxHoresDia: intDe(env, ["PARLAMENT_IA_MAX_HORES_DIA"], 12, 0, 240),
    maxPerExecucio: intDe(env, ["PARLAMENT_IA_MAX_PER_EXECUCIO"], 6, 0, 200),
    concurrencia: intDe(env, ["PARLAMENT_IA_CONCURRENCIA", "PLENS_CONCURRENCIA"], 2, 1, 5),
    maxDuradaHores: intDe(env, ["PARLAMENT_IA_MAX_DURADA_HORES"], 12, 1, 24),
    nomesPrioritaris: boolDe(env.PARLAMENT_IA_NOMES_PRIORITARIS, false),
    esborraAudio: boolDe(env.PARLAMENT_IA_ESBORRA_AUDIO, true),
    audioKbps: intDe(env, ["PARLAMENT_IA_AUDIO_KBPS"], 32, 16, 128),
    idioma: idioma || null,
    model: (env.PARLAMENT_IA_WHISPER_MODEL ?? env.PLENS_WHISPER_MODEL ?? "").trim() || "large-v3",
    timeoutMin: intDe(env, ["PARLAMENT_IA_RUNPOD_TIMEOUT_MIN", "PLENS_RUNPOD_TIMEOUT_MIN"], 240, 10, 24 * 60),
    maxParlants: intDe(env, ["PARLAMENT_IA_MAX_PARLANTS"], 40, 2, 100),
  };
}

// ─── Selecció de candidats ────────────────────────────────────────────────────

const H = 3_600_000;
const D = 24 * H;

/** Codi de l'òrgan del Ple */
export const ORGAN_PLE = "46";

export interface VideoCandidat {
  id: string;
  data: Date;
  signes: boolean;
  /** Intervencions del Canal desades */
  nIntervencions: number;
  numEstrats: number | null;
  estratsAt: Date | null;
  /** La lectura dels estrats ha esgotat els reintents (el Canal no la sap servir) */
  estratsEsgotats?: boolean;
  urlAudio: string | null;
  urlHls: string | null;
  duradaSeg: number | null;
  organCodi: string | null;
  /** Estat de la transcripció amb IA existent, si n'hi ha */
  ia?: { estat: string; intents: number; updatedAt: Date } | null;
}

export type MotiuCandidat = "CANAL_SENSE_TORNS" | "CANAL_ESGOTAT" | "REINTENT";

/**
 * Motiu pel qual un vídeo s'ha de transcriure amb IA (o null si no cal):
 *  - no és una còpia en llengua de signes i té HLS (preferiblement d'àudio);
 *  - el Canal no l'ha partit en intervencions: llegit i encara amb 0 torns
 *    `diesEspera` dies després de la sessió, o la lectura ha esgotat els reintents;
 *  - no té cap transcripció amb IA, o la que té ha fallat i toca reintentar-la.
 */
export function motiuCandidat(v: VideoCandidat, ara: Date, cfg: Pick<ConfigIa, "diesEspera" | "maxDuradaHores">): MotiuCandidat | null {
  if (v.signes || v.nIntervencions > 0 || (v.numEstrats ?? 0) > 0) return null;
  if (!v.urlAudio && !v.urlHls) return null;
  if (v.duradaSeg && v.duradaSeg > cfg.maxDuradaHores * 3600) return null;
  if (v.ia) {
    if (!calReintentar(v.ia, ara)) return null;
  }
  const edat = ara.getTime() - v.data.getTime();
  // Mai abans d'un dia (pot ser un directe encara obert); sense lectura esgotada, s'espera el Canal
  if (edat < D) return null;
  if (edat < cfg.diesEspera * D && !v.estratsEsgotats) return null;
  if (v.estratsEsgotats) return v.ia ? "REINTENT" : "CANAL_ESGOTAT";
  if (!v.estratsAt) return null;
  return v.ia ? "REINTENT" : "CANAL_SENSE_TORNS";
}

/** 0: Ple · 1: òrgans amb iniciatives pròpies/seguides · 2: la resta */
export function nivellPrioritat(organCodi: string | null, prioritaris: ReadonlySet<string>): number {
  if (organCodi === ORGAN_PLE) return 0;
  return organCodi && prioritaris.has(organCodi) ? 1 : 2;
}

/** Ordena els candidats: Ple, òrgans prioritaris i la resta; dins de cada nivell, del més nou al més antic. */
export function ordenaCandidats<T extends { organCodi: string | null; data: Date }>(items: T[], prioritaris: ReadonlySet<string>): T[] {
  return [...items].sort((a, b) => nivellPrioritat(a.organCodi, prioritaris) - nivellPrioritat(b.organCodi, prioritaris) || b.data.getTime() - a.data.getTime());
}

/** Durada estimada d'un vídeo sense durada coneguda (per al límit de cost). */
export const DURADA_ESTIMADA_SEG = 3 * 3600;

/**
 * Límit de cost: tria, en ordre, els candidats que caben dins de les hores
 * d'àudio que queden avui (`restantSeg`) i del màxim per execució.
 */
export function seleccionaLot<T extends { duradaSeg: number | null }>(candidats: T[], restantSeg: number, maxN: number): T[] {
  const out: T[] = [];
  let resta = restantSeg;
  for (const c of candidats) {
    if (out.length >= maxN) break;
    const d = c.duradaSeg && c.duradaSeg > 0 ? c.duradaSeg : DURADA_ESTIMADA_SEG;
    if (d > resta) continue;
    out.push(c);
    resta -= d;
  }
  return out;
}

/** Segons d'àudio que encara es poden enviar avui (finestra mòbil de 24 h). */
export function segonsRestantsAvui(maxHoresDia: number, enviatsUltimes24hSeg: number): number {
  return Math.max(0, maxHoresDia * 3600 - enviatsUltimes24hSeg);
}

// ─── Àudio (HLS → mp3 amb ffmpeg) ─────────────────────────────────────────────

/** Arguments d'ffmpeg per extreure l'àudio d'un HLS en mp3 mono 16 kHz (el que fa servir Whisper). */
export function argsFfmpeg(url: string, sortida: string, opts: { kbps: number; maxSeg?: number }): string[] {
  return [
    "-hide_banner", "-nostdin", "-nostats", "-loglevel", "error", "-y",
    // HLS remot: reconnexió i temps màxim d'espera de lectura (30 s)
    "-rw_timeout", "30000000", "-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "30",
    ...(opts.maxSeg ? ["-t", String(opts.maxSeg)] : []),
    "-i", url,
    "-vn", "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", `${opts.kbps}k`, "-f", "mp3",
    "-progress", "pipe:1",
    sortida,
  ];
}

/** Segons processats a partir d'una línia de `-progress` d'ffmpeg (null si no n'és cap). */
export function parseProgresFfmpeg(linia: string): number | null {
  const us = linia.match(/^out_time_(?:us|ms)=(\d+)/);
  if (us) return parseInt(us[1], 10) / 1e6;
  const t = linia.match(/^out_time=(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
  if (t) return parseInt(t[1], 10) * 3600 + parseInt(t[2], 10) * 60 + parseFloat(t[3]);
  return null;
}

/**
 * Llista de reproducció HLS: durada total (suma dels #EXTINF) o, si és una
 * llista mestra, la primera variant (URL relativa resolta) per llegir-la.
 */
export function analitzaPlaylist(text: string, base: string): { duradaSeg: number | null; variant: string | null } {
  const linies = text.split(/\r?\n/).map((l) => l.trim());
  const iStream = linies.findIndex((l) => l.startsWith("#EXT-X-STREAM-INF"));
  if (iStream >= 0) {
    const uri = linies.slice(iStream + 1).find((l) => l && !l.startsWith("#"));
    let variant: string | null = null;
    try {
      variant = uri ? new URL(uri, base).toString() : null;
    } catch {
      variant = null;
    }
    return { duradaSeg: null, variant };
  }
  let total = 0;
  let n = 0;
  for (const l of linies) {
    const m = l.match(/^#EXTINF:\s*([\d.]+)/);
    if (m) {
      total += parseFloat(m[1]);
      n++;
    }
  }
  return { duradaSeg: n ? Math.round(total * 10) / 10 : null, variant: null };
}

// ─── Sortida del worker (amb paraules) ────────────────────────────────────────

export interface ParaulaIa {
  start: number;
  end: number;
  word: string;
}

export interface SegmentIa extends PleSegment {
  words?: ParaulaIa[];
}

export interface TranscripcioIa extends PleTranscripcio {
  segments: SegmentIa[];
}

/**
 * Afegeix les paraules (si el worker les ha enviat amb `words: true`) a la
 * transcripció normalitzada per normalitzarSortidaRunpod (lib/municipi-plens.ts).
 * Els segments normalitzats conserven l'ordre dels originals amb text.
 */
export function ambParaules(base: PleTranscripcio, output: unknown): TranscripcioIa {
  const raw = output && typeof output === "object" && Array.isArray((output as { segments?: unknown }).segments) ? ((output as { segments: unknown[] }).segments) : [];
  const ambText = raw.filter((r) => r && typeof r === "object" && typeof (r as { text?: unknown }).text === "string" && ((r as { text: string }).text.trim() !== "") && Number.isFinite(Number((r as { start?: unknown }).start)) && Number.isFinite(Number((r as { end?: unknown }).end)));
  return {
    ...base,
    segments: base.segments.map((s, i) => {
      const w = (ambText[i] as { words?: unknown } | undefined)?.words;
      if (!Array.isArray(w)) return s;
      const words: ParaulaIa[] = [];
      for (const x of w) {
        if (!x || typeof x !== "object") continue;
        const o = x as Record<string, unknown>;
        const start = Number(o.start);
        const end = Number(o.end);
        const word = typeof o.word === "string" ? o.word.trim() : "";
        if (!word || !Number.isFinite(start) || !Number.isFinite(end)) continue;
        words.push({ start: Math.round(start * 100) / 100, end: Math.round(Math.max(start, end) * 100) / 100, word });
      }
      return words.length ? { ...s, words } : s;
    }),
  };
}

// ─── Alineació amb els torns oficials ─────────────────────────────────────────

export interface TornOficial {
  /** Id estable (ParlamentTornTranscripcio.id) */
  id: string;
  /** Encapçalament («El president», «Sílvia Orriols Serra») */
  orador: string;
  nom: string | null;
  carrec: string | null;
  diputatCodi: string | null;
  text: string;
}

/** Paraules normalitzades (minúscules, sense accents ni puntuació). */
export function paraules(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

/** Subseqüència creixent més llarga (per `b`) d'una llista de parells ordenada per `a`. */
function lis(parells: Array<{ a: number; b: number }>): Array<{ a: number; b: number }> {
  const tails: number[] = [];
  const prev = new Array<number>(parells.length).fill(-1);
  for (let i = 0; i < parells.length; i++) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (parells[tails[mid]].b < parells[i].b) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[i] = tails[lo - 1];
    tails[lo] = i;
  }
  const out: Array<{ a: number; b: number }> = [];
  let k = tails.length ? tails[tails.length - 1] : -1;
  while (k >= 0) {
    out.push(parells[k]);
    k = prev[k];
  }
  return out.reverse();
}

export interface AlineacioText {
  /** Per segment de WhisperX: índex del torn oficial (o null) */
  tornDeSegment: Array<number | null>;
  /** Cert si el torn del segment surt d'àncores pròpies (no d'emplenar entre veïns) */
  directe: boolean[];
  /** Fracció de segments amb torn */
  cobertura: number;
  ancores: number;
}

/**
 * Alinea els segments de WhisperX amb els torns oficials per similitud de text:
 * n-grames de paraules que surten un sol cop a cada costat fan d'àncora; se'n
 * queda la subseqüència monòtona més llarga (l'ordre del discurs es manté) i
 * cada segment pren el torn majoritari de les seves àncores. Els segments
 * sense àncores entre dos segments del mateix torn hi queden inclosos.
 */
export function alineaAmbTorns(segments: Array<{ text: string }>, torns: Array<{ text: string }>, n = 4): AlineacioText {
  const wTok: string[] = [];
  const wSeg: number[] = [];
  segments.forEach((s, i) => paraules(s.text).forEach((p) => (wTok.push(p), wSeg.push(i))));
  const oTok: string[] = [];
  const oTorn: number[] = [];
  torns.forEach((t, i) => paraules(t.text).forEach((p) => (oTok.push(p), oTorn.push(i))));

  const comptaNgrames = (tok: string[]) => {
    const m = new Map<string, number>();
    for (let i = 0; i + n <= tok.length; i++) {
      const k = tok.slice(i, i + n).join(" ");
      m.set(k, m.has(k) ? -1 : i);
    }
    return m;
  };
  const wNg = comptaNgrames(wTok);
  const oNg = comptaNgrames(oTok);
  const parells: Array<{ a: number; b: number }> = [];
  for (const [k, wi] of Array.from(wNg.entries())) {
    if (wi < 0) continue;
    const oi = oNg.get(k);
    if (oi === undefined || oi < 0) continue;
    parells.push({ a: wi, b: oi });
  }
  parells.sort((x, y) => x.a - y.a);
  const ancores = lis(parells);

  const vots = segments.map(() => new Map<number, number>());
  for (const { a, b } of ancores) {
    for (let d = 0; d < n; d++) {
      const s = wSeg[a + d];
      const t = oTorn[b + d];
      vots[s].set(t, (vots[s].get(t) ?? 0) + 1);
    }
  }
  const tornDeSegment: Array<number | null> = vots.map((m) => {
    let best: number | null = null;
    let bv = 0;
    m.forEach((v, t) => {
      if (v > bv) {
        bv = v;
        best = t;
      }
    });
    return best;
  });
  const directe = tornDeSegment.map((t) => t !== null);
  // Emplena els forats entre segments del mateix torn
  let ultim = -1;
  for (let i = 0; i < tornDeSegment.length; i++) {
    if (tornDeSegment[i] === null || !directe[i]) continue;
    if (ultim >= 0 && tornDeSegment[ultim] === tornDeSegment[i]) {
      for (let x = ultim + 1; x < i; x++) tornDeSegment[x] = tornDeSegment[i];
    }
    ultim = i;
  }
  const amb = tornDeSegment.filter((t) => t !== null).length;
  return { tornDeSegment, directe, cobertura: segments.length ? amb / segments.length : 0, ancores: ancores.length };
}

// ─── Persones i mencions ──────────────────────────────────────────────────────

export interface PersonaRef {
  codi: string;
  nomComplet: string;
}

/** Clau d'identitat d'una persona dins de l'atribució. */
export const CLAU_PRESIDENCIA = "__presidencia";

const PARTICULES = new Set(["de", "del", "dels", "d", "la", "el", "i", "l", "les"]);

/**
 * Resol un nom (complet o només cognoms: «Orriols», «la senyora Sílvia Orriols»)
 * entre les persones; si n'hi ha diverses, desempata amb les esperades (p. ex.
 * membres de la comissió). null si és ambigu o no hi és.
 */
export function resolNom<T extends PersonaRef>(nom: string, persones: T[], esperats?: ReadonlySet<string>): T | null {
  const toks = clauNomPersona(nom)
    .split(" ")
    .filter((t) => t && !PARTICULES.has(t) && !/^(senyor|senyora|diputat|diputada|conseller|consellera|president|presidenta|vicepresident|vicepresidenta|honorable|molt|il lustre)$/.test(t));
  if (!toks.length) return null;
  const cands = persones.filter((p) => {
    const pk = clauNomPersona(p.nomComplet).split(" ");
    return toks.every((t) => pk.includes(t));
  });
  if (cands.length === 1) return cands[0];
  if (cands.length > 1 && esperats?.size) {
    const e = cands.filter((c) => esperats.has(c.codi));
    if (e.length === 1) return e[0];
  }
  return null;
}

const MAJ = "A-ZÀÁÈÉÍÏÒÓÚÜÇÑ";
const NOM_PROPI = `[${MAJ}][\\p{L}·'’-]+(?:\\s+(?:de\\s+|del\\s+|i\\s+|d['’])?[${MAJ}][\\p{L}·'’-]+){0,3}`;
const TRACTAMENT = "(?:(?:molt\\s+)?honorable\\s+|il·lustre\\s+)?(?:senyor|senyora|diputat|diputada|conseller|consellera|vicepresident|vicepresidenta|portaveu)?";
const RE_TE_PARAULA = new RegExp(
  `[tT][ée] (?:ara )?la paraula,?\\s+(?:en nom d[e'’][^,]{1,80},\\s*)?(?:l['’]|el\\s+|la\\s+)?${TRACTAMENT}\\s*,?\\s*(?:el\\s+|la\\s+|en\\s+|na\\s+)?(${NOM_PROPI})`,
  "u"
);
const RE_NOM_TE_PARAULA = new RegExp(`(?:[sS]enyor|[sS]enyora|[dD]iputat|[dD]iputada|[cC]onseller|[cC]onsellera)\\s+(${NOM_PROPI})\\s*,?\\s+(?:quan vulgui|t[ée] la paraula|endavant)`, "u");

/** Nom de la persona a qui es dona la paraula en un text («Té la paraula la diputada Sílvia Orriols»), o null. */
export function mencioTeLaParaula(text: string): string | null {
  const m = text.match(RE_TE_PARAULA) ?? text.match(RE_NOM_TE_PARAULA);
  if (!m) return null;
  const nom = m[1].replace(/[.,;:]+$/, "").trim();
  return nom.length >= 3 ? nom : null;
}

const RE_PRESIDENCIA = /\b(t[ée] la paraula|passem (?:ara )?(?:al|a la) (?:seg[üu]ent )?(?:punt|pregunta|interpel)|s'aixeca la sessi[óo]|es reprèn la sessi|comen[cç]a la votaci[óo]|votem|queda aprovad|queda rebutjad|ordre del dia|gr[àa]cies,? (?:senyor|senyora) (?:diputat|diputada|conseller|consellera))/i;

/** Cert si el text sona a ordenació del debat (presidència). */
export function esFrasePresidencia(text: string): boolean {
  return RE_PRESIDENCIA.test(text);
}

// ─── Atribució dels parlants ──────────────────────────────────────────────────

/**
 * TEXT: torn oficial (DSPC/transcripció) alineat · CANAL: rang de temps de la
 * intervenció del Canal Parlament · MENCIO: «té la paraula» · PRESIDENCIA:
 * ordenació del debat · QWEN: revisió amb el model de llenguatge · MANUAL.
 */
export type MetodeAtribucio = "TEXT" | "CANAL" | "MENCIO" | "PRESIDENCIA" | "QWEN" | "MANUAL";

export interface ParlantAtribuit {
  /** ParlamentDiputat.codi (null: no és un diputat conegut, o presidència sense codi) */
  codi: string | null;
  /** Nom visible */
  nom: string | null;
  /** 0-1 */
  confianca: number;
  metode: MetodeAtribucio | null;
  /** És la presidència de la sessió */
  presidencia?: boolean;
}

export interface AtribucioDesada {
  versio: 1;
  /** Etiqueta de la diarització → persona */
  parlants: Record<string, ParlantAtribuit>;
  /** Per segment de WhisperX: id del torn oficial alineat (o null) */
  tornsSegments: Array<string | null>;
  /** Fracció de segments alineats amb els torns oficials */
  cobertura: number;
  /** Per segment: índex de `canalPersones` de la intervenció del Canal que el cobreix (o null) */
  canalSegments?: Array<number | null>;
  /** Persones de les intervencions del Canal (clau d'identitat, codi i nom) */
  canalPersones?: Array<{ clau: string; codi: string | null; nom: string | null }>;
}

export interface ContextAtribucio {
  torns: TornOficial[];
  persones: PersonaRef[];
  /** Qui presideix (president del Parlament al Ple; president de la comissió) */
  presidencia: PersonaRef | null;
  /** Codis esperats (membres de l'òrgan, Govern...) per desempatar els noms */
  esperats?: ReadonlySet<string>;
  /**
   * Intervencions del Canal Parlament amb rang de temps dins del mateix àudio
   * (rangsCanalUtilitzables): bona font de temps encara que el text sigui dolent.
   */
  rangsCanal?: RangCanal[];
}

/** Intervenció del Canal (estrat) reduïda a rang de temps + orador. */
export interface RangCanal {
  iniciSeg: number;
  fiSeg: number;
  orador: string;
  /** «Mesa del Parlament», departament, grup... */
  grup: string | null;
  diputatCodi: string | null;
}

/**
 * Rangs de temps del Canal aprofitables per a la transcripció d'un vídeo: només
 * si totes les intervencions són d'un sol fragment HLS (els segons són relatius
 * al fragment; amb diversos fragments no es poden situar dins de l'àudio sencer)
 * o si el fragment és el mateix HLS que s'ha transcrit.
 */
export function rangsCanalUtilitzables(
  intervencions: Array<{ fragmentId: string | null; urlHls: string | null; offsetSeg: number; fiSeg: number | null; duradaSeg: number | null; orador: string; grup: string | null; diputatCodi: string | null }>,
  audioOrigen: string | null
): RangCanal[] {
  if (!intervencions.length) return [];
  const grups = new Map<string, typeof intervencions>();
  for (const i of intervencions) {
    const k = i.fragmentId ?? i.urlHls ?? "";
    grups.set(k, [...(grups.get(k) ?? []), i]);
  }
  let usables: typeof intervencions;
  if (grups.size === 1) usables = intervencions;
  else {
    const mateix = audioOrigen ? Array.from(grups.values()).find((g) => g.some((i) => i.urlHls === audioOrigen)) : undefined;
    if (!mateix) return [];
    usables = mateix;
  }
  const ordenades = [...usables].sort((a, b) => a.offsetSeg - b.offsetSeg);
  return ordenades.map((i, k) => {
    const seg = ordenades[k + 1];
    const fi = i.fiSeg ?? (i.duradaSeg ? i.offsetSeg + i.duradaSeg : seg ? seg.offsetSeg : i.offsetSeg + 60);
    return { iniciSeg: i.offsetSeg, fiSeg: Math.max(i.offsetSeg + 1, fi), orador: i.orador, grup: i.grup, diputatCodi: i.diputatCodi };
  });
}

/** Clau de persona d'una intervenció del Canal (codi, presidència o nom). */
export function clauRangCanal(r: RangCanal, persones: PersonaRef[], presidencia: PersonaRef | null): string | null {
  if (r.diputatCodi) return presidencia && r.diputatCodi === presidencia.codi ? CLAU_PRESIDENCIA : `c:${r.diputatCodi}`;
  const nom = r.orador.trim();
  if (!nom) return null;
  if (/^(el |la )?(president|presidenta)( del parlament)?$/i.test(nom)) return CLAU_PRESIDENCIA;
  const p = resolNom(nom, persones);
  if (p) return presidencia && p.codi === presidencia.codi ? CLAU_PRESIDENCIA : `c:${p.codi}`;
  return clauNomPersona(nom) ? `n:${nom}` : null;
}

/** Segons de solapament entre dos intervals. */
export function solapament(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/** Clau de persona d'un torn oficial (codi, presidència o nom normalitzat). */
export function clauTorn(t: TornOficial, persones: PersonaRef[], presidencia: PersonaRef | null): string | null {
  if (t.diputatCodi) return presidencia && t.diputatCodi === presidencia.codi ? CLAU_PRESIDENCIA : `c:${t.diputatCodi}`;
  if (!t.nom && /^(el |la )?(president|presidenta)$/i.test(`${t.carrec ?? t.orador}`.trim())) return CLAU_PRESIDENCIA;
  const nom = t.nom ?? t.orador;
  const p = resolNom(nom, persones);
  if (p) return presidencia && p.codi === presidencia.codi ? CLAU_PRESIDENCIA : `c:${p.codi}`;
  const k = clauNomPersona(nom);
  return k ? `n:${nom}` : null;
}

const PES_MENCIO = 45;
/** Vot per segon de solapament amb una intervenció del Canal (com el text oficial) */
const PES_CANAL = 1;
const PES_FRASE_PRESIDENCIA = 12;
/** Segons d'evidència a partir dels quals la confiança no es penalitza per manca de dades */
const EVIDENCIA_PLENA = 90;
/** Confiança mínima per mostrar el nom atribuït (per sota: «Parlant N») */
export const CONFIANCA_MINIMA = 0.35;

/**
 * Atribueix cada parlant de la diarització a una persona combinant:
 *  - text: segments alineats amb un torn oficial voten (amb la durada) per l'orador del torn;
 *  - mencions: «té la paraula la diputada X» vota per X al torn del parlant següent;
 *  - presidència: qui dona la paraula i ordena el debat vota per la presidència.
 * Confiança = proporció de vots del guanyador × suficiència d'evidència.
 */
export function atribueixParlants(segments: SegmentIa[], ctx: ContextAtribucio): AtribucioDesada {
  const { torns, persones, presidencia, esperats } = ctx;
  const alin = alineaAmbTorns(segments, torns);
  const clausTorns = torns.map((t) => clauTorn(t, persones, presidencia));
  type Comptes = { total: number; TEXT: number; CANAL: number; MENCIO: number; PRESIDENCIA: number };
  type Vots = Map<string, Comptes>;
  const vots = new Map<string, Vots>();
  const vota = (sp: string | null, clau: string | null, pes: number, metode: "TEXT" | "CANAL" | "MENCIO" | "PRESIDENCIA") => {
    if (!sp || !clau || pes <= 0) return;
    let m = vots.get(sp);
    if (!m) vots.set(sp, (m = new Map()));
    const v = m.get(clau) ?? { total: 0, TEXT: 0, CANAL: 0, MENCIO: 0, PRESIDENCIA: 0 };
    v.total += pes;
    v[metode] += pes;
    m.set(clau, v);
  };

  // Rangs de temps del Canal: cada segment vota (pel solapament) per l'orador de la intervenció
  const rangs = [...(ctx.rangsCanal ?? [])].sort((a, b) => a.iniciSeg - b.iniciSeg);
  const canalPersones: NonNullable<AtribucioDesada["canalPersones"]> = [];
  const idxPersona = new Map<string, number>();
  const clausRangs = rangs.map((r) => {
    const clau = clauRangCanal(r, persones, presidencia);
    if (clau && !idxPersona.has(clau)) {
      idxPersona.set(clau, canalPersones.length);
      const codi = clau === CLAU_PRESIDENCIA ? presidencia?.codi ?? null : clau.startsWith("c:") ? clau.slice(2) : null;
      const nom = clau === CLAU_PRESIDENCIA ? presidencia?.nomComplet ?? "Presidència" : codi ? persones.find((p) => p.codi === codi)?.nomComplet ?? r.orador : r.orador;
      canalPersones.push({ clau, codi, nom });
    }
    return clau;
  });
  const canalSegments: Array<number | null> = segments.map(() => null);
  if (rangs.length) {
    let j0 = 0;
    segments.forEach((s, i) => {
      while (j0 < rangs.length && rangs[j0].fiSeg <= s.start) j0++;
      const dur = Math.max(0.01, s.end - s.start);
      let millor: { clau: string; ov: number } | null = null;
      for (let j = j0; j < rangs.length && rangs[j].iniciSeg < s.end; j++) {
        const ov = solapament(s.start, s.end, rangs[j].iniciSeg, rangs[j].fiSeg);
        const clau = clausRangs[j];
        if (!clau || ov <= 0) continue;
        vota(s.speaker, clau, ov * PES_CANAL, "CANAL");
        if (!millor || ov > millor.ov) millor = { clau, ov };
      }
      if (millor && millor.ov / dur >= 0.6) canalSegments[i] = idxPersona.get(millor.clau) ?? null;
    });
  }

  segments.forEach((s, i) => {
    const t = alin.tornDeSegment[i];
    if (t !== null && alin.directe[i]) vota(s.speaker, clausTorns[t], Math.max(0.5, s.end - s.start), "TEXT");
    if (esFrasePresidencia(s.text)) vota(s.speaker, CLAU_PRESIDENCIA, PES_FRASE_PRESIDENCIA, "PRESIDENCIA");
    const nom = mencioTeLaParaula(s.text);
    if (nom && s.speaker) {
      const p = resolNom(nom, persones, esperats);
      const clau = p ? (presidencia && p.codi === presidencia.codi ? CLAU_PRESIDENCIA : `c:${p.codi}`) : null;
      // Següent parlant diferent dins dels 90 s
      const seg = segments.slice(i + 1).find((x) => x.speaker && x.speaker !== s.speaker && x.start - s.end < 90);
      if (seg && clau) vota(seg.speaker, clau, PES_MENCIO, "MENCIO");
    }
  });

  const perCodi = new Map(persones.map((p) => [p.codi, p]));
  const parlants: Record<string, ParlantAtribuit> = {};
  const etiquetes = Array.from(new Set(segments.map((s) => s.speaker).filter((x): x is string => !!x))).sort();
  for (const sp of etiquetes) {
    const m = vots.get(sp);
    if (!m || m.size === 0) {
      parlants[sp] = { codi: null, nom: null, confianca: 0, metode: null };
      continue;
    }
    let millor = "";
    let mv: Comptes = { total: 0, TEXT: 0, CANAL: 0, MENCIO: 0, PRESIDENCIA: 0 };
    let suma = 0;
    m.forEach((v, k) => {
      suma += v.total;
      if (v.total > mv.total) {
        mv = v;
        millor = k;
      }
    });
    const confianca = Math.round((mv.total / suma) * Math.min(1, suma / EVIDENCIA_PLENA) * 100) / 100;
    // El text oficial és l'evidència més forta: si hi ha contribuït, mana
    const metode: MetodeAtribucio = mv.TEXT > 0 && mv.TEXT >= mv.CANAL ? "TEXT" : mv.CANAL > 0 ? "CANAL" : mv.MENCIO >= mv.PRESIDENCIA ? "MENCIO" : "PRESIDENCIA";
    if (millor === CLAU_PRESIDENCIA) {
      parlants[sp] = { codi: presidencia?.codi ?? null, nom: presidencia?.nomComplet ?? "Presidència", confianca, metode, presidencia: true };
    } else if (millor.startsWith("c:")) {
      const p = perCodi.get(millor.slice(2));
      parlants[sp] = { codi: millor.slice(2), nom: p?.nomComplet ?? null, confianca, metode };
    } else {
      parlants[sp] = { codi: null, nom: millor.slice(2), confianca, metode };
    }
  }
  return {
    versio: 1,
    parlants,
    tornsSegments: alin.tornDeSegment.map((t) => (t === null ? null : torns[t].id)),
    cobertura: Math.round(alin.cobertura * 1000) / 1000,
    ...(rangs.length ? { canalSegments, canalPersones } : {}),
  };
}

/** Llegeix una atribució desada (tolerant amb dades antigues o buides). */
export function llegeixAtribucio(raw: unknown): AtribucioDesada | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Partial<AtribucioDesada>;
  if (!o.parlants || typeof o.parlants !== "object") return null;
  return {
    versio: 1,
    parlants: o.parlants,
    tornsSegments: Array.isArray(o.tornsSegments) ? o.tornsSegments : [],
    cobertura: Number(o.cobertura) || 0,
    ...(Array.isArray(o.canalSegments) && Array.isArray(o.canalPersones) ? { canalSegments: o.canalSegments, canalPersones: o.canalPersones } : {}),
  };
}

/**
 * Correccions manuals: per veu ({ "SPEAKER_03": persona }) i per segment
 * ({ "seg:12": persona }, mana sobre tot). `null` (persona sense codi ni nom)
 * a un segment el marca com a «sense identificar».
 */
export type CorreccionsParlants = Record<string, { codi: string | null; nom: string | null }>;

/** Clau d'una correcció per segment */
export const clauSegment = (i: number) => `seg:${i}`;
export const esClauSegment = (k: string) => k.startsWith("seg:");

export function llegeixCorreccions(raw: unknown): CorreccionsParlants {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: CorreccionsParlants = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const o = v as { codi?: unknown; nom?: unknown };
    out[k] = { codi: typeof o.codi === "string" ? o.codi : null, nom: typeof o.nom === "string" ? o.nom : null };
  }
  return out;
}

/** Atribució final d'un parlant: la correcció manual mana sobre l'automàtica. */
export function parlantFinal(speaker: string | null, atr: AtribucioDesada | null, manual: CorreccionsParlants): ParlantAtribuit | null {
  if (!speaker) return null;
  const m = manual[speaker];
  if (m) return { codi: m.codi, nom: m.nom, confianca: 1, metode: "MANUAL" };
  return atr?.parlants[speaker] ?? null;
}

// ─── Segments per al visor ────────────────────────────────────────────────────

export interface TornIaVisor {
  /** Índex del primer segment de WhisperX (id estable: w<transcripcioId>-<primer>) */
  primer: number;
  /** Índexs de tots els segments de WhisperX de la intervenció (per corregir-ne l'orador) */
  segments: number[];
  speaker: string | null;
  /** Clau d'identitat (c:codi, n:nom, __presidencia) o null (parlant sense identificar) */
  clau: string | null;
  codi: string | null;
  nom: string | null;
  confianca: number;
  metode: MetodeAtribucio | null;
  iniciSeg: number;
  fiSeg: number;
  text: string;
  /** Ids dels torns oficials alineats */
  torns: string[];
  alineacio: Array<{ iniciSeg: number; fiSeg: number; text: string; paraules?: Array<{ iniciSeg: number; fiSeg: number; text: string }> }>;
}

/**
 * Agrupa els segments de WhisperX en intervencions per al visor: segments
 * consecutius de la mateixa persona (atribució final) amb pauses de menys de
 * `maxPausa` segons. Un segment alineat amb el torn oficial d'una altra
 * persona (text) pren aquesta persona si el seu parlant no té correcció manual.
 */
export function tornsPerVisor(
  t: TranscripcioIa,
  atr: AtribucioDesada | null,
  manual: CorreccionsParlants,
  tornsOficials: Map<string, { clau: string | null; codi: string | null; nom: string | null }>,
  maxPausa = 4,
  /** Atribucions per segment de la revisió amb Qwen (índex → persona); manen sobre el text oficial i el Canal */
  segmentsParlant?: Record<string, { codi: string | null; nom: string | null; presidencia?: boolean }>
): TornIaVisor[] {
  const out: TornIaVisor[] = [];
  t.segments.forEach((s, i) => {
    const text = s.text.trim();
    if (!text) return;
    const ms = manual[clauSegment(i)];
    const p: ParlantAtribuit | null = ms ? { codi: ms.codi, nom: ms.nom, confianca: 1, metode: "MANUAL" } : parlantFinal(s.speaker, atr, manual);
    const tornId = atr?.tornsSegments[i] ?? null;
    const oficial = tornId ? tornsOficials.get(tornId) : undefined;
    const ic = atr?.canalSegments?.[i];
    const canal = ic !== null && ic !== undefined ? atr?.canalPersones?.[ic] : undefined;
    const sq = segmentsParlant?.[String(i)];
    let clau: string | null = null;
    let codi: string | null = null;
    let nom: string | null = null;
    let confianca = 0;
    let metode: MetodeAtribucio | null = null;
    if (p && p.metode === "MANUAL") {
      ({ codi, nom, confianca, metode } = p);
      clau = p.codi ? `c:${p.codi}` : p.nom ? `n:${p.nom}` : null;
    } else if (sq && (sq.codi || sq.nom)) {
      codi = sq.codi;
      nom = sq.nom;
      confianca = 0.85;
      metode = "QWEN";
      clau = sq.presidencia ? CLAU_PRESIDENCIA : sq.codi ? `c:${sq.codi}` : `n:${sq.nom}`;
    } else if (oficial?.clau) {
      clau = oficial.clau;
      codi = oficial.codi;
      nom = oficial.nom;
      confianca = Math.max(0.8, p?.confianca ?? 0);
      metode = "TEXT";
    } else if (canal && !(p && p.metode === "QWEN" && p.confianca >= 0.8 && (p.codi ?? p.nom) !== (canal.codi ?? canal.nom))) {
      // Rang de temps del Canal (excepte si Qwen ha identificat el parlant amb seguretat i en discrepa)
      clau = canal.clau;
      codi = canal.codi;
      nom = canal.nom;
      confianca = Math.max(0.75, p?.confianca ?? 0);
      metode = "CANAL";
    } else if (p && p.confianca >= CONFIANCA_MINIMA && (p.codi || p.nom)) {
      ({ codi, nom, confianca, metode } = p);
      clau = p.presidencia ? CLAU_PRESIDENCIA : p.codi ? `c:${p.codi}` : `n:${p.nom}`;
    }
    const ultim = out[out.length - 1];
    const mateix = ultim && (clau ? ultim.clau === clau : !ultim.clau && ultim.speaker === s.speaker) && s.start - ultim.fiSeg <= maxPausa;
    const frase = {
      iniciSeg: s.start,
      fiSeg: s.end,
      text,
      ...(s.words?.length ? { paraules: s.words.map((w) => ({ iniciSeg: w.start, fiSeg: w.end, text: w.word })) } : {}),
    };
    if (mateix) {
      ultim.fiSeg = Math.max(ultim.fiSeg, s.end);
      ultim.text += ` ${text}`;
      ultim.alineacio.push(frase);
      ultim.confianca = Math.min(ultim.confianca, confianca);
      if (tornId && !ultim.torns.includes(tornId)) ultim.torns.push(tornId);
      ultim.segments.push(i);
    } else {
      out.push({ primer: i, segments: [i], speaker: s.speaker, clau, codi, nom, confianca, metode, iniciSeg: s.start, fiSeg: s.end, text, torns: tornId ? [tornId] : [], alineacio: [frase] });
    }
  });
  return out;
}

// ─── Campanyes: transcriure tots els plens / totes les comissions ─────────────

export const AMBITS_CAMPANYA = ["PLE", "COMISSIONS"] as const;
export type AmbitCampanya = (typeof AMBITS_CAMPANYA)[number];
export const ESTATS_CAMPANYA = ["ACTIVA", "PAUSADA", "CANCELLADA", "COMPLETADA"] as const;
export type EstatCampanya = (typeof ESTATS_CAMPANYA)[number];

export function esAmbitCampanya(v: unknown): v is AmbitCampanya {
  return typeof v === "string" && (AMBITS_CAMPANYA as readonly string[]).includes(v);
}

/** Agrupació del Canal Parlament de les comissions (17488: Plens) */
const AGRUPACIO_COMISSIONS = "17489";

/** Àmbit d'un vídeo: el Ple (òrgan 46, agrupació de plens o títol «Ple ...») o les comissions (la resta). */
export function ambitVideo(v: { organCodi: string | null; agrupacio?: string | null; organNom?: string | null }): AmbitCampanya {
  if (v.organCodi) return v.organCodi === ORGAN_PLE ? "PLE" : "COMISSIONS";
  if (v.agrupacio === AGRUPACIO_COMISSIONS) return "COMISSIONS";
  if (v.agrupacio === "17488") return "PLE";
  return /^\s*ple\b/i.test(v.organNom ?? "") ? "PLE" : "COMISSIONS";
}

/**
 * Cert si un vídeo és candidat d'una campanya («transcriu-ho tot amb IA»): tots
 * els vídeos de sessió, tinguin o no torns del Canal, excepte les còpies en
 * llengua de signes, els vídeos sense HLS, els massa llargs, els d'avui (directe
 * encara obert) i els que ja tenen una transcripció feta o en curs. Els que
 * va cancel·lar una campanya (pausa) es tornen a agafar; els cancel·lats a mà no.
 */
export function esCandidatCampanya(
  v: Pick<VideoCandidat, "signes" | "urlAudio" | "urlHls" | "duradaSeg" | "data"> & { ia?: { estat: string; intents: number; updatedAt: Date; origen?: string | null } | null },
  ara: Date,
  cfg: Pick<ConfigIa, "maxDuradaHores">
): boolean {
  if (v.signes) return false;
  if (!v.urlAudio && !v.urlHls) return false;
  if (v.duradaSeg && v.duradaSeg > cfg.maxDuradaHores * 3600) return false;
  if (ara.getTime() - v.data.getTime() < D) return false;
  if (v.ia) {
    if (v.ia.estat === "CANCELLAT") return v.ia.origen === "CAMPANYA";
    if (v.ia.estat === "ERROR") return calReintentar(v.ia, ara);
    return false;
  }
  return true;
}

/** Ordre de les campanyes: del més nou al més antic. */
export function ordenaNousPrimer<T extends { data: Date }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.data.getTime() - a.data.getTime());
}

/**
 * Límit d'hores d'àudio cada 24 h: el més alt entre el de l'entorn i el de les
 * campanyes actives que el sobreescriuen (camp «límit diari» de Configuració).
 */
export function limitHoresEfectiu(maxHoresDiaEntorn: number, campanyes: Array<{ estat: string; maxHoresDia: number | null }>): number {
  let max = maxHoresDiaEntorn;
  for (const c of campanyes) if (c.estat === "ACTIVA" && c.maxHoresDia !== null && c.maxHoresDia > max) max = c.maxHoresDia;
  return Math.min(240, max);
}

export interface ProgresCampanya {
  /** Vídeos de l'àmbit que entren a la campanya (sense signes, amb HLS) */
  total: number;
  fets: number;
  revisatsQwen: number;
  enCurs: number;
  aLaCua: number;
  errors: number;
  pendents: number;
  /** Hores d'àudio estimades encara per transcriure */
  horesPendents: number;
  horesFetes: number;
  percent: number;
}

/** Recompte d'una campanya a partir dels vídeos de l'àmbit (amb l'estat de la transcripció). */
export function progresCampanya(
  videos: Array<{ signes: boolean; urlAudio: string | null; urlHls: string | null; duradaSeg: number | null; ia?: { estat: string; audioSeg: number | null; revisioVersio?: number | null } | null }>
): ProgresCampanya {
  const r: ProgresCampanya = { total: 0, fets: 0, revisatsQwen: 0, enCurs: 0, aLaCua: 0, errors: 0, pendents: 0, horesPendents: 0, horesFetes: 0, percent: 0 };
  for (const v of videos) {
    if (v.signes || (!v.urlAudio && !v.urlHls)) continue;
    r.total++;
    const e = v.ia?.estat;
    const dur = v.ia?.audioSeg ?? v.duradaSeg ?? DURADA_ESTIMADA_SEG;
    if (e === "COMPLETAT") {
      r.fets++;
      r.horesFetes += dur / 3600;
      if ((v.ia?.revisioVersio ?? 0) > 0) r.revisatsQwen++;
    } else {
      if (e === "PENDENT") r.aLaCua++;
      else if (e && esActiu(e)) r.enCurs++;
      else if (e === "ERROR") r.errors++;
      else r.pendents++;
      r.horesPendents += dur / 3600;
    }
  }
  r.horesPendents = Math.round(r.horesPendents * 10) / 10;
  r.horesFetes = Math.round(r.horesFetes * 10) / 10;
  r.percent = r.total ? Math.round((r.fets / r.total) * 1000) / 10 : 0;
  return r;
}

// ─── Resum per a la salut ─────────────────────────────────────────────────────

export interface ResumIa {
  pendents: number;
  enCurs: number;
  fets: number;
  errors: number;
  horesAudio: number;
  horesUltimes24h: number;
}

export function resumIa(rows: Array<{ estat: string; audioSeg: number | null; enviatAt: Date | null }>, ara: Date): ResumIa {
  const r: ResumIa = { pendents: 0, enCurs: 0, fets: 0, errors: 0, horesAudio: 0, horesUltimes24h: 0 };
  for (const x of rows) {
    if (x.estat === "PENDENT") r.pendents++;
    else if (esActiu(x.estat)) r.enCurs++;
    else if (x.estat === "COMPLETAT") r.fets++;
    else if (x.estat === "ERROR") r.errors++;
    if (x.estat === "COMPLETAT" && x.audioSeg) r.horesAudio += x.audioSeg / 3600;
    if (x.enviatAt && ara.getTime() - x.enviatAt.getTime() < D && x.audioSeg) r.horesUltimes24h += x.audioSeg / 3600;
  }
  r.horesAudio = Math.round(r.horesAudio * 10) / 10;
  r.horesUltimes24h = Math.round(r.horesUltimes24h * 10) / 10;
  return r;
}
