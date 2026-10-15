/**
 * Plens municipals (transcripció de vídeos de YouTube o d'enllaços directes a
 * un fitxer de vídeo: mp4, webm, HLS...) — part pura.
 *
 * Tipus del contracte de l'API, estats del pipeline i utilitats sense
 * dependències de servidor: s'importa des del client (llista, visor de la
 * transcripció) i es testeja a __tests__/municipi-plens.test.ts.
 *
 * Pipeline (lib/municipi-plens-pipeline.ts):
 *   PENDENT → DESCARREGANT (yt-dlp o ffmpeg, àudio mp3) → ENVIAT (RunPod, a la cua)
 *   → TRANSCRIVINT (Whisper large-v3 + diarització) → COMPLETAT
 *   Qualsevol fase pot acabar en ERROR o CANCELLAT.
 *
 * Font del vídeo (MunicipiPle.font): YOUTUBE (youtubeId = id de YouTube) o
 * DIRECTE (youtubeUrl = enllaç al fitxer; youtubeId = «url-<hash>» estable de
 * l'enllaç, per detectar duplicats). Els noms de columna es mantenen per
 * compatibilitat.
 *
 * Còpia local (MP4) del vídeo al Drive: lib/municipi-plens-videos.ts.
 */

export const PLE_ESTATS = ["PENDENT", "DESCARREGANT", "ENVIAT", "TRANSCRIVINT", "COMPLETAT", "ERROR", "CANCELLAT"] as const;
export type PleEstat = (typeof PLE_ESTATS)[number];

/** Estats en què el ple encara s'està processant (o espera torn a la cua). */
export const PLE_ESTATS_ACTIUS: readonly PleEstat[] = ["PENDENT", "DESCARREGANT", "ENVIAT", "TRANSCRIVINT"];
export const PLE_ESTATS_FINALS: readonly PleEstat[] = ["COMPLETAT", "ERROR", "CANCELLAT"];

export function esEstatActiu(estat: string): boolean {
  return (PLE_ESTATS_ACTIUS as readonly string[]).includes(estat);
}

export const PLE_ESTAT_LABEL: Record<PleEstat, string> = {
  PENDENT: "A la cua",
  DESCARREGANT: "Descarregant àudio",
  ENVIAT: "Esperant GPU",
  TRANSCRIVINT: "Transcrivint",
  COMPLETAT: "Completat",
  ERROR: "Error",
  CANCELLAT: "Cancel·lat",
};

/** Màxim de vídeos per enviament en bloc. */
export const PLENS_MAX_LOT = 50;

/** Validesa de l'enllaç públic de descàrrega de l'àudio. */
export const PLE_ENLLAC_HORES = 24;

// ─── Contracte de l'API ───────────────────────────────────────────────────────

/** Estat de la còpia local del vídeo al Drive (lib/municipi-plens-videos.ts). */
export interface PleVideoCopia {
  /** null = encara no s'ha encuat · PENDENT | DESCARREGANT | COMPLETAT | ERROR */
  estat: string | null;
  progres: number | null;
  midaBytes: number | null;
  error: string | null;
  /** Fitxer del Drive (null si no n'hi ha) */
  driveNodeId: string | null;
}

/** Fila de la llista (GET /api/municipi/{slug}/plens). */
export interface PleResum {
  id: string;
  /** YOUTUBE | DIRECTE (enllaç directe a un fitxer de vídeo) */
  font: PleFontVideo;
  /** Enllaç del vídeo (de YouTube o directe al fitxer) */
  youtubeUrl: string;
  /** Id de YouTube, o «url-<hash>» per als enllaços directes */
  youtubeId: string;
  titol: string | null;
  canal: string | null;
  /** Data de celebració (ISO) */
  dataPle: string | null;
  /** Mes i any als quals correspon el ple (null = els de dataPle) */
  periodeAny: number | null;
  periodeMes: number | null;
  descripcio: string | null;
  /** Ordre del dia (text lliure, un punt per línia) */
  ordreDia: string | null;
  duradaSegons: number | null;
  miniatura: string | null;
  estat: PleEstat;
  /** 0-100 */
  progres: number;
  /** Text descriptiu de la fase actual ("Descarregant 42%", "A la cua de RunPod"...) */
  fase: string | null;
  error: string | null;
  loteId: string | null;
  numParlants: number | null;
  numSegments: number | null;
  iniciatAt: string | null;
  completatAt: string | null;
  createdAt: string;
  autor: { id: string; name: string | null } | null;
  /** Documents adjunts (actes, ordre del dia...) */
  numDocuments: number;
  /** Té l'acta oficial adjunta */
  teActa: boolean;
  /** Còpia local del vídeo al Drive */
  video: PleVideoCopia;
}

export interface PlensResumEstat {
  total: number;
  actius: number;
  enCua: number;
  processant: number;
  completats: number;
  errors: number;
}

export interface PlensConfigEstat {
  /** RUNPOD_API_KEY i RUNPOD_PLENS_ENDPOINT_ID configurats */
  runpodConfigurat: boolean;
  /** PLENS_PUBLIC_BASE_URL (o NEXT_PUBLIC_APP_URL) configurat */
  urlPublicaConfigurada: boolean;
  /** Transcriptor que farà el pròxim ple (RUNPOD | LOCAL), o null si no n'hi ha cap */
  transcriptor: "RUNPOD" | "LOCAL" | null;
  /** Motiu si no n'hi ha cap */
  transcriptorMotiu: string | null;
  /** El transcriptor triat pot baixar l'àudio (URL pública, o PLENS_LOCAL_AUDIO_BASE_URL per al servidor propi) */
  urlAudioConfigurada: boolean;
  /** Plens que es processen alhora */
  concurrencia: number;
  maxLot: number;
}

export interface PlensLlistaResponse {
  items: PleResum[];
  resum: PlensResumEstat;
  config: PlensConfigEstat;
}

/**
 * POST /api/municipi/{slug}/plens
 *   body: { urls: string[] (1..50), metadades?: { titol?, dataPle? ("YYYY-MM-DD"), periode?: Periode, descripcio?, ordreDia? } }
 *   Les metadades s'apliquen a tots els vídeos creats (pensat per a l'alta d'un sol ple).
 */
export interface PlensCrearResponse {
  loteId: string | null;
  creats: PleResum[];
  /** Enllaços que ja existien al municipi (no es tornen a processar) */
  duplicats: string[];
  /** Línies que no són enllaços de YouTube ni enllaços directes a un vídeo */
  invalids: string[];
}

export interface PleSegment {
  /** segons */
  start: number;
  end: number;
  /** "SPEAKER_00"... (o null si no s'ha pogut diaritzar) */
  speaker: string | null;
  text: string;
}

export interface PleTranscripcio {
  idioma: string | null;
  model: string | null;
  diaritzat: boolean;
  segments: PleSegment[];
}

/** Detall (GET /api/municipi/{slug}/plens/{id}). */
export interface PleDetall extends PleResum {
  /** Transcripcions anteriors arxivades (en tornar a transcriure no es perd res) */
  versionsArxivades: number;
  transcripcio: PleTranscripcio | null;
  /** Noms assignats als parlants: { "SPEAKER_00": "Alcaldessa" } */
  parlants: Record<string, string>;
  /** Parlant de la diarització → regidorId (vegeu lib/municipi-grups.ts) */
  parlantsRegidors: Record<string, string>;
  /** Correccions per segment: índex → regidorId ("" = forçat a no identificat) */
  segmentsRegidors: Record<string, string>;
  /** Anàlisi IA acceptada (AnalisiPle v2 de lib/municipi-plens-ia.ts, o v1 antiga) */
  analisi: unknown | null;
  analisiAt: string | null;
  /** Propostes d'anàlisi IA d'aquest ple pendents de revisió (quarantena) */
  propostesPendents: number;
  /** Actes i altres documents adjunts */
  documents: PleDocument[];
  audio: {
    disponible: boolean;
    format: string | null;
    midaBytes: number | null;
    /** Enllaç públic temporal (null si ha caducat o no n'hi ha) — només amb permís d'edició */
    enllac: string | null;
    expira: string | null;
  };
}

/**
 * PATCH /api/municipi/{slug}/plens/{id}
 *   { titol?: string, dataPle?: string | null ("YYYY-MM-DD"), descripcio?: string | null, ordreDia?: string | null,
 *     periode?: { any: number, mes: number } | null, parlants?: Record<string, string>,
 *     parlantsRegidors?: Record<string, string | null>, assignarSegments?: AssignarSegmentsInput }
 * POST /api/municipi/{slug}/plens/{id}/accions
 *   { accio: "reintentar" | "cancellar" | "regenerar-enllac" | "descarregar-video" } → PleDetall
 */
export type PleAccio = "reintentar" | "cancellar" | "regenerar-enllac" | "descarregar-video";

/** URL de la còpia local del vídeo (servida amb Range; requereix el permís de plens) */
export function urlVideoLocal(slug: string, pleId: string): string {
  return `/api/municipi/${encodeURIComponent(slug)}/plens/${pleId}/video`;
}

// ─── Documents adjunts (actes) ─────────────────────────────────────────────────

export const TIPUS_DOCUMENT = ["ACTA", "ORDRE_DIA", "ALTRE"] as const;
export type TipusDocument = (typeof TIPUS_DOCUMENT)[number];
export const TIPUS_DOCUMENT_LABEL: Record<TipusDocument, string> = {
  ACTA: "Acta del ple",
  ORDRE_DIA: "Ordre del dia",
  ALTRE: "Altre document",
};
/** Formats acceptats (el text se n'extreu per a la IA) */
export const DOCUMENT_EXTENSIONS = [".pdf", ".docx", ".txt", ".md"] as const;
export const DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;

export interface PleDocument {
  id: string;
  tipus: TipusDocument;
  nom: string;
  mimeType: string;
  mida: number;
  /** Caràcters de text extret (0 = no s'ha pogut extreure, p. ex. PDF escanejat) */
  caracters: number;
  pagines: number | null;
  createdAt: string;
}

/** URL de descàrrega d'un document (requereix sessió amb permís de plens) */
export function urlDocument(slug: string, pleId: string, docId: string, inline = false): string {
  return `/api/municipi/${encodeURIComponent(slug)}/plens/${pleId}/documents/${docId}${inline ? "?inline=1" : ""}`;
}

export function esTipusDocument(v: unknown): v is TipusDocument {
  return typeof v === "string" && (TIPUS_DOCUMENT as readonly string[]).includes(v);
}

// ─── Període (mes/any al qual correspon el ple) ────────────────────────────────

/** Abreviatures catalanes dels mesos */
export const MESOS_CURTS = ["gen.", "febr.", "març", "abr.", "maig", "juny", "jul.", "ag.", "set.", "oct.", "nov.", "des."] as const;

export const MESOS = ["gener", "febrer", "març", "abril", "maig", "juny", "juliol", "agost", "setembre", "octubre", "novembre", "desembre"] as const;

export interface Periode {
  any: number;
  /** 1-12 */
  mes: number;
}

/**
 * Període efectiu d'un ple: el mes/any indicat expressament o, si no n'hi ha,
 * el de la data de celebració. null si no té cap de les dues coses.
 */
export function periodeEfectiu(p: { periodeAny: number | null; periodeMes: number | null; dataPle: string | Date | null }): Periode | null {
  if (p.periodeAny && p.periodeMes) return { any: p.periodeAny, mes: p.periodeMes };
  if (!p.dataPle) return null;
  const d = typeof p.dataPle === "string" ? new Date(p.dataPle) : p.dataPle;
  if (isNaN(d.getTime())) return null;
  return { any: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 };
}

/** { any: 2026, mes: 8 } → "agost 2026" (amb `curt`: "ag. 2026") */
export function formatPeriode(p: Periode | null, curt = false): string {
  if (!p) return "Sense període";
  const nom = MESOS[p.mes - 1] ?? "?";
  return `${curt ? MESOS_CURTS[p.mes - 1] ?? "?" : nom} ${p.any}`;
}

/** { any: 2026, mes: 8 } → "Ple d'agost de 2026" */
export function titolPeriodeText(p: Periode): string {
  const nom = MESOS[p.mes - 1] ?? "?";
  return `Ple ${/^[aeiouàèéíòóú]/i.test(nom) ? `d'${nom}` : `de ${nom}`} de ${p.any}`;
}

/** Clau ordenable "2026-08" */
export function clauPeriode(p: Periode): string {
  return `${p.any}-${String(p.mes).padStart(2, "0")}`;
}

/** Cert si el període explícit no coincideix amb el mes de celebració (p. ex. ple d'agost celebrat al juliol). */
export function periodeDiferentDeData(p: { periodeAny: number | null; periodeMes: number | null; dataPle: string | null }): boolean {
  if (!p.periodeAny || !p.periodeMes || !p.dataPle) return false;
  const d = new Date(p.dataPle);
  return d.getUTCFullYear() !== p.periodeAny || d.getUTCMonth() + 1 !== p.periodeMes;
}

// ─── Font del vídeo (YouTube o enllaç directe) ─────────────────────────────────

export const PLE_FONTS_VIDEO = ["YOUTUBE", "DIRECTE"] as const;
export type PleFontVideo = (typeof PLE_FONTS_VIDEO)[number];

/** Extensions dels enllaços directes acceptats (fitxers de vídeo i llistes HLS) */
export const EXTENSIONS_VIDEO_DIRECTE = ["mp4", "m4v", "mov", "webm", "mkv", "m3u8", "ts"] as const;

export interface VideoPleUrl {
  font: PleFontVideo;
  /** Id de YouTube, o «url-<hash>» per als enllaços directes */
  id: string;
  /** Enllaç canònic que es desa */
  url: string;
}

/** Hash curt i estable (FNV-1a de 2×32 bits → 16 hex). No criptogràfic: només per identificar duplicats. */
export function hashCurt(s: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 15);
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}

/**
 * Enllaç directe a un fitxer de vídeo (p. ex. el mp4 del videoacta de
 * l'ajuntament): http(s) públic, sense credencials i amb una extensió de vídeo
 * coneguda. Retorna l'enllaç canònic (sense el fragment #) o null.
 */
export function urlVideoDirecte(raw: string): string | null {
  const s = raw.trim();
  if (!s || !/^https?:\/\//i.test(s)) return null;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (!esUrlPublica(url.toString())) return null;
  const ext = url.pathname.toLowerCase().match(/\.([a-z0-9]{1,5})$/)?.[1];
  if (!ext || !(EXTENSIONS_VIDEO_DIRECTE as readonly string[]).includes(ext)) return null;
  url.hash = "";
  const out = url.toString();
  return out.length <= 1000 ? out : null;
}

/** Reconeix un enllaç de vídeo d'un ple: YouTube o enllaç directe al fitxer. */
export function videoPleDeUrl(raw: string): VideoPleUrl | null {
  const yt = youtubeIdFromUrl(raw);
  if (yt) return { font: "YOUTUBE", id: yt, url: youtubeCanonicalUrl(yt) };
  const directe = urlVideoDirecte(raw);
  if (directe) return { font: "DIRECTE", id: `url-${hashCurt(directe)}`, url: directe };
  return null;
}

/**
 * Separa un text enganxat (un enllaç per línia, o separats per espais) en
 * vídeos vàlids (YouTube o directes, sense repetits) i línies invàlides.
 */
export function parseVideosPle(text: string): { videos: VideoPleUrl[]; invalids: string[] } {
  const videos: VideoPleUrl[] = [];
  const invalids: string[] = [];
  const afegeix = (t: string) => {
    const v = videoPleDeUrl(t);
    if (!v) invalids.push(t);
    else if (!videos.some((x) => x.id === v.id)) videos.push(v);
  };
  for (const token of text.split(/[\s;]+/)) {
    const t = token.trim();
    if (!t) continue;
    // Les comes separen enllaços, però un enllaç directe en pot contenir
    if (t.includes(",") && !videoPleDeUrl(t)) t.split(",").map((x) => x.trim()).filter(Boolean).forEach(afegeix);
    else afegeix(t);
  }
  return { videos, invalids };
}

/**
 * Títol, data i origen deduïts d'un enllaç directe quan no n'hi ha d'altres
 * (p. ex. «…/Ple_21-07-2026/video_2026….mp4» → «Ple 21-07-2026», 2026-07-21).
 */
export function metadadesDeUrlDirecta(raw: string): { titol: string | null; data: Date | null; canal: string | null } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { titol: null, data: null, canal: null };
  }
  const parts = url.pathname.split("/").filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  const net = (p: string) => p.replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[_+]+/g, " ").replace(/\s+/g, " ").trim();
  // El segment més descriptiu: el que parla del ple; si no, el nom del fitxer
  const candidat = [...parts].reverse().find((p) => /\bple|sessi[oó]/i.test(net(p))) ?? parts[parts.length - 1] ?? "";
  const titol = net(candidat).slice(0, 300) || null;

  const dataDe = (a: number, m: number, d: number): Date | null => {
    if (a < 1990 || a > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const dt = new Date(Date.UTC(a, m - 1, d, 12));
    return dt.getUTCDate() === d ? dt : null;
  };
  const tot = parts.join("/");
  let data: Date | null = null;
  const dma = tot.match(/(?:^|\D)(\d{2})[-_.](\d{2})[-_.](\d{4})(?:\D|$)/);
  if (dma) data = dataDe(+dma[3], +dma[2], +dma[1]);
  if (!data) {
    const amd = tot.match(/(?:^|\D)(\d{4})[/_.-](\d{2})[/_.-](\d{2})(?:\D|$)/);
    if (amd) data = dataDe(+amd[1], +amd[2], +amd[3]);
  }
  if (!data) {
    const compacta = tot.match(/(?:^|\D)(20\d{2})(\d{2})(\d{2})/);
    if (compacta) data = dataDe(+compacta[1], +compacta[2], +compacta[3]);
  }
  return { titol, data, canal: url.hostname.replace(/^www\./, "").slice(0, 200) || null };
}

/** El ple té el vídeo a YouTube (els antics no tenen `font`: eren tots de YouTube). */
export function esPleYoutube(p: { font?: string | null }): boolean {
  return (p.font ?? "YOUTUBE") === "YOUTUBE";
}

/**
 * Enllaç públic per obrir el vídeo del ple al segon indicat: YouTube amb `t=`
 * o l'enllaç directe amb el fragment de mèdia `#t=` (el navegador hi salta).
 */
export function enllacVideoPle(p: { font?: string | null; youtubeUrl?: string | null; youtubeId: string }, segons?: number | null): string {
  const t = segons != null && Number.isFinite(segons) ? Math.max(0, Math.floor(segons)) : null;
  if (esPleYoutube(p)) return `https://youtu.be/${encodeURIComponent(p.youtubeId)}${t !== null ? `?t=${t}` : ""}`;
  const base = (p.youtubeUrl ?? "").replace(/#.*$/, "");
  return t !== null ? `${base}#t=${t}` : base;
}

/** Nom curt de l'origen per a les etiquetes («YouTube», «videoacta.exemple.cat»). */
export function nomOrigenVideo(p: { font?: string | null; youtubeUrl?: string | null }): string {
  if (esPleYoutube(p)) return "YouTube";
  try {
    return new URL(p.youtubeUrl ?? "").hostname.replace(/^www\./, "");
  } catch {
    return "Enllaç directe";
  }
}

// ─── Utilitats ────────────────────────────────────────────────────────────────

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extreu l'identificador d'un vídeo de YouTube de qualsevol forma d'enllaç
 * habitual (watch?v=, youtu.be/, /live/, /shorts/, /embed/). null si no ho és.
 */
export function youtubeIdFromUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") {
    id = url.pathname.split("/")[1] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else {
      const m = url.pathname.match(/^\/(?:live|shorts|embed|v)\/([^/?#]+)/);
      id = m ? m[1] : null;
    }
  }
  return id && YT_ID_RE.test(id) ? id : null;
}

export function youtubeCanonicalUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

/**
 * Separa un text enganxat (un enllaç per línia, o separats per espais/comes)
 * en vídeos vàlids (sense repetits) i línies invàlides.
 */
export function parseYoutubeUrls(text: string): { ids: string[]; invalids: string[] } {
  const ids: string[] = [];
  const invalids: string[] = [];
  for (const token of text.split(/[\s,;]+/)) {
    const t = token.trim();
    if (!t) continue;
    const id = youtubeIdFromUrl(t);
    if (!id) invalids.push(t);
    else if (!ids.includes(id)) ids.push(id);
  }
  return { ids, invalids };
}

/** 3725 → "1:02:05"; 65 → "1:05" */
export function formatTemps(segons: number): string {
  const s = Math.max(0, Math.floor(segons));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

/** Temps SRT: 3725.5 → "01:02:05,500" */
export function formatTempsSrt(segons: number): string {
  const ms = Math.max(0, Math.round(segons * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
}

export interface PleTorn {
  speaker: string | null;
  start: number;
  end: number;
  text: string;
  /** Índexs dels segments originals */
  segments: number[];
}

/** Agrupa segments consecutius del mateix parlant en torns de paraula. */
export function agruparTorns(segments: PleSegment[], maxPausa = 4): PleTorn[] {
  const torns: PleTorn[] = [];
  segments.forEach((seg, i) => {
    const text = seg.text.trim();
    if (!text) return;
    const last = torns[torns.length - 1];
    if (last && last.speaker === seg.speaker && seg.start - last.end <= maxPausa) {
      last.text += ` ${text}`;
      last.end = seg.end;
      last.segments.push(i);
    } else {
      torns.push({ speaker: seg.speaker, start: seg.start, end: seg.end, text, segments: [i] });
    }
  });
  return torns;
}

/** Nom visible d'un parlant: el nom assignat o "Parlant 1", "Parlant 2"... */
export function nomParlant(speaker: string | null, parlants: Record<string, string>): string {
  if (!speaker) return "Parlant desconegut";
  const assignat = parlants[speaker]?.trim();
  if (assignat) return assignat;
  const m = speaker.match(/(\d+)$/);
  return m ? `Parlant ${parseInt(m[1], 10) + 1}` : speaker;
}

/** Llista ordenada de parlants que apareixen a la transcripció. */
export function parlantsDe(segments: PleSegment[]): string[] {
  const set = new Set<string>();
  for (const s of segments) if (s.speaker) set.add(s.speaker);
  return Array.from(set).sort();
}

export function transcripcioATxt(t: PleTranscripcio, parlants: Record<string, string>): string {
  return agruparTorns(t.segments)
    .map((torn) => `[${formatTemps(torn.start)}] ${nomParlant(torn.speaker, parlants)}:\n${torn.text}`)
    .join("\n\n");
}

export function transcripcioASrt(t: PleTranscripcio, parlants: Record<string, string>): string {
  return t.segments
    .filter((s) => s.text.trim())
    .map((s, i) => {
      const qui = t.diaritzat && s.speaker ? `${nomParlant(s.speaker, parlants)}: ` : "";
      return `${i + 1}\n${formatTempsSrt(s.start)} --> ${formatTempsSrt(s.end)}\n${qui}${s.text.trim()}`;
    })
    .join("\n\n");
}

/**
 * Normalitza la sortida del worker de RunPod (vegeu runpod/plens-worker) a
 * PleTranscripcio. Accepta també la forma de WhisperX/faster-whisper
 * ({ segments: [{ start, end, text, speaker }] }).
 */
export function normalitzarSortidaRunpod(output: unknown): PleTranscripcio | null {
  if (!output || typeof output !== "object") return null;
  const o = output as Record<string, unknown>;
  const raw = Array.isArray(o.segments) ? o.segments : null;
  if (!raw) return null;
  const segments: PleSegment[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const s = r as Record<string, unknown>;
    const start = Number(s.start);
    const end = Number(s.end);
    const text = typeof s.text === "string" ? s.text : "";
    if (!Number.isFinite(start) || !Number.isFinite(end) || !text.trim()) continue;
    segments.push({
      start: Math.max(0, start),
      end: Math.max(start, end),
      speaker: typeof s.speaker === "string" && s.speaker ? s.speaker.slice(0, 40) : null,
      text: text.trim(),
    });
  }
  return {
    idioma: typeof o.language === "string" ? o.language : null,
    model: typeof o.model === "string" ? o.model : null,
    diaritzat: segments.some((s) => s.speaker),
    segments,
  };
}

/**
 * Temps per paraula de la sortida del worker (`words: true`), alineats amb els
 * segments de normalitzarSortidaRunpod (mateix filtre de segments buits).
 * Retorna null si el worker no n'ha enviat cap (worker antic o `words` desactivat).
 * Format: ParaulesPle de lib/altaveu.ts → { versio: 1, segments: [[inici, fi, paraula][] | null] }.
 */
export function extreureParaules(output: unknown): { versio: 1; segments: Array<Array<[number, number, string]> | null> } | null {
  if (!output || typeof output !== "object") return null;
  const raw = (output as Record<string, unknown>).segments;
  if (!Array.isArray(raw)) return null;
  const segments: Array<Array<[number, number, string]> | null> = [];
  let alguna = false;
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const s = r as Record<string, unknown>;
    const start = Number(s.start);
    const end = Number(s.end);
    const text = typeof s.text === "string" ? s.text : "";
    // Mateix criteri que normalitzarSortidaRunpod: els índexs han de coincidir
    if (!Number.isFinite(start) || !Number.isFinite(end) || !text.trim()) continue;
    const ws = Array.isArray(s.words) ? s.words : null;
    if (!ws) {
      segments.push(null);
      continue;
    }
    const out: Array<[number, number, string]> = [];
    for (const w of ws) {
      if (!w || typeof w !== "object") continue;
      const o = w as Record<string, unknown>;
      const a = Number(o.start);
      const b = Number(o.end);
      const t = typeof o.word === "string" ? o.word.trim() : "";
      if (!Number.isFinite(a) || !Number.isFinite(b) || !t) continue;
      out.push([Math.round(Math.max(0, a) * 100) / 100, Math.round(Math.max(a, b) * 100) / 100, t.slice(0, 80)]);
    }
    if (out.length) alguna = true;
    segments.push(out.length ? out : null);
  }
  return alguna ? { versio: 1, segments } : null;
}

/**
 * Cert si l'URL és accessible des d'Internet (RunPod n'ha de poder descarregar
 * l'àudio): https/http amb un host que no sigui localhost ni una IP privada.
 */
export function esUrlPublica(raw: string | null | undefined): boolean {
  if (!raw) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  const h = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h.includes(".") && !h.includes(":")) return false; // "localhost", "nas"...
  if (h.endsWith(".local") || h.endsWith(".localhost") || h.endsWith(".lan") || h.endsWith(".internal")) return false;
  return esIpPublica(h);
}

/**
 * Cert si l'adreça (o un nom de host, que es dona per bo) no és local, privada
 * ni reservada. Serveix també per validar les IP resoltes per DNS abans de
 * descarregar un enllaç directe (que un nom públic no apunti a la xarxa interna).
 */
export function esIpPublica(adreca: string): boolean {
  let h = adreca.toLowerCase().replace(/^\[|\]$/g, "");
  // IPv4 mapejada a IPv6 (::ffff:10.0.0.1)
  const mapejada = h.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapejada) h = mapejada[1];
  const ip4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ip4) {
    const [a, b] = [Number(ip4[1]), Number(ip4[2])];
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 192 && b === 168) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 169 && b === 254) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT / Tailscale
    if (a >= 224) return false; // multidifusió i reservades
    return true;
  }
  if (!h.includes(":")) return true; // nom de host
  if (h === "::" || h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80") || h.startsWith("::ffff:")) return false;
  return true;
}
