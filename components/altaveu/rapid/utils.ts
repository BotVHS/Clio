/**
 * Funcions pures del flux ràpid d'Altaveu (menú contextual de la transcripció
 * i modal «Genera clip per a xarxes»). Sense React: fàcils de provar.
 */

import {
  DURADA_MAX,
  DURADA_MIN,
  FORMAT_LIST,
  MARGE_INTERVENCIO,
  paraulesProporcionals,
  type FormatClip,
  type ParaulaTemps,
  type PlantillaSubtitolsId,
  type SegmentContext,
} from "@/lib/altaveu/base";
import type { PresetExportId } from "@/lib/altaveu/cataleg";
import type { ExportResum, ProjecteDetall } from "@/lib/altaveu/api";
import type { PleVideoFont } from "@/components/municipi/plens/PleVideoPlayer";

// ─── Tipus d'entrada ──────────────────────────────────────────────────────────

/** Torn de la transcripció amb el parlant ja resolt (nom i color de grup). */
export interface TornClip {
  idx: number;
  start: number;
  end: number;
  text: string;
  regidorId: string | null;
  speaker: string | null;
  nom: string;
  /** #rrggbb (color del grup o del parlant) */
  color: string;
  /** «PSC · Regidora d'Hisenda» */
  subtitol?: string;
  /** Índexs dels segments de la transcripció */
  segments: number[];
}

/** Context del ple que necessita el modal. */
export interface PleClipContext {
  /** Espai municipal del ple */
  slug: string;
  pleId: string;
  youtubeId: string;
  /** Font del vídeo (YouTube, enllaç directe o còpia local al Drive) per al reproductor */
  video?: PleVideoFont;
  /** Títol llegible del ple («Ple ordinari de març 2026») */
  titol: string;
  /** Durada del ple (s) */
  durada: number;
  segments: SegmentContext[];
  torns: TornClip[];
}

/** Interval de partida (una intervenció o una selecció de text dins d'un torn). */
export interface OrigenRapid {
  torn: TornClip;
  /** Si l'usuari havia seleccionat text: temps aproximats de la selecció */
  seleccio?: { inici: number; fi: number; text: string } | null;
}

// ─── Tall per defecte ─────────────────────────────────────────────────────────

/** Intervencions més llargues proposen només el primer minut. */
export const LLINDAR_LLARGA = 300;
export const PRIMER_TROS = 60;

export interface Tall {
  inici: number;
  fi: number;
}

const r1 = (t: number) => Math.round(t * 10) / 10;

export function limita(t: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, t));
}

/** [inici − 10 s, fi + 10 s] limitat a [0, durada]; les molt llargues, el primer minut. */
export function tallPerDefecte(start: number, end: number, durada: number): Tall & { llarga: boolean } {
  const d = durada > 0 ? durada : Math.max(end + MARGE_INTERVENCIO, start + 1);
  const llarga = end - start > LLINDAR_LLARGA;
  const inici = r1(Math.max(0, start - MARGE_INTERVENCIO));
  const fi = r1(Math.min(d, llarga ? start + PRIMER_TROS : end + MARGE_INTERVENCIO));
  return { inici, fi: Math.max(fi, Math.min(d, inici + DURADA_MIN)), llarga };
}

/** Tall d'una selecció de text: ±2 s. */
export function tallDeSeleccio(inici: number, fi: number, durada: number): Tall {
  const d = durada > 0 ? durada : fi + 2;
  return { inici: r1(Math.max(0, inici - 2)), fi: r1(Math.min(d, fi + 2)) };
}

/** Normalitza un tall: dins [0, durada], durada entre DURADA_MIN i DURADA_MAX. */
export function normalitzaTall(t: Tall, durada: number, fix: "inici" | "fi" = "fi"): Tall {
  let inici = limita(t.inici, 0, durada);
  let fi = limita(t.fi, 0, durada);
  if (fix === "inici") {
    // S'està movent l'entrada: la sortida queda fixa
    inici = limita(inici, Math.max(0, fi - DURADA_MAX), fi - DURADA_MIN);
  } else {
    fi = limita(fi, inici + DURADA_MIN, Math.min(durada, inici + DURADA_MAX));
  }
  return { inici: r1(Math.max(0, inici)), fi: r1(fi) };
}

/**
 * Finestra visible de la línia de temps del modal: del torn anterior al
 * posterior, almenys ±60 s al voltant del tall (i com a màxim ±150 s), i sempre
 * contenint el tall.
 */
export function finestraVisible(torns: TornClip[], torn: TornClip, tall: Tall, durada: number): Tall {
  const pos = torns.findIndex((t) => t.idx === torn.idx);
  const prev = pos > 0 ? torns[pos - 1] : null;
  const next = pos >= 0 && pos < torns.length - 1 ? torns[pos + 1] : null;
  const ref = { inici: Math.min(tall.inici, torn.start), fi: Math.max(tall.fi, torn.end) };
  let a = Math.min(ref.inici - 60, Math.max(prev?.start ?? 0, ref.inici - 150));
  let b = Math.max(ref.fi + 60, Math.min(next?.end ?? durada, ref.fi + 150));
  a = Math.max(0, Math.min(a, tall.inici));
  b = Math.min(durada > 0 ? durada : b, Math.max(b, tall.fi));
  return { inici: a, fi: Math.max(b, a + 1) };
}

// ─── Imantació ────────────────────────────────────────────────────────────────

export interface ObjectiuIman {
  t: number;
  tipus: "segment" | "paraula" | "torn";
}

/** Objectius d'imantació: límits de torn, de segment i de paraula (proporcionals si no n'hi ha de reals). */
export function objectiusImantacio(segments: SegmentContext[], torns: TornClip[], finestra: Tall): ObjectiuIman[] {
  const out: ObjectiuIman[] = [];
  const dins = (t: number) => t >= finestra.inici - 1 && t <= finestra.fi + 1;
  for (const t of torns) {
    if (dins(t.start)) out.push({ t: t.start, tipus: "torn" });
    if (dins(t.end)) out.push({ t: t.end, tipus: "torn" });
  }
  for (const s of segments) {
    if (s.end < finestra.inici - 1 || s.start > finestra.fi + 1) continue;
    out.push({ t: s.start, tipus: "segment" }, { t: s.end, tipus: "segment" });
    const ws = s.paraules?.length ? s.paraules.map(([i, f]) => ({ inici: i, fi: f })) : paraulesProporcionals(s.start, s.end, s.text);
    for (const w of ws) out.push({ t: w.inici, tipus: "paraula" });
  }
  return out;
}

/**
 * Imanta `t` a l'objectiu més proper dins la tolerància (segons). Els límits de
 * torn i segment tenen prioritat sobre les paraules (tolerància doble).
 */
export function imanta(t: number, objectius: ObjectiuIman[], tol: number): { t: number; objectiu: ObjectiuIman | null } {
  let millor: ObjectiuIman | null = null;
  let dist = Infinity;
  for (const o of objectius) {
    const pes = o.tipus === "paraula" ? 1 : 0.5;
    const d = Math.abs(o.t - t) * pes;
    if (d < dist && Math.abs(o.t - t) <= (o.tipus === "paraula" ? tol : tol * 2)) {
      dist = d;
      millor = o;
    }
  }
  return millor ? { t: millor.t, objectiu: millor } : { t, objectiu: null };
}

// ─── Paraules a l'entrada i a la sortida ──────────────────────────────────────

export interface ContextTall {
  /** Paraules abans del punt (fora del tall a l'entrada / dins a la sortida) */
  abans: string;
  despres: string;
  /** El tall cau enmig d'una frase */
  enmig: boolean;
  /** Límit de segment més proper (per a «Ajusta») */
  ajust: number | null;
}

/** Paraules de la transcripció al voltant d'un punt de tall. */
export function contextDelTall(paraules: ParaulaTemps[], segments: SegmentContext[], t: number, n = 5): ContextTall {
  const idx = paraules.findIndex((w) => (w.inici + w.fi) / 2 >= t);
  const tall = idx < 0 ? paraules.length : idx;
  const abans = paraules.slice(Math.max(0, tall - n), tall).map((w) => w.t).join(" ");
  const despres = paraules.slice(tall, tall + n).map((w) => w.t).join(" ");
  const prev = paraules[tall - 1];
  const seg = segments.find((s) => t > s.start + 0.3 && t < s.end - 0.3);
  const enmig = !!seg && !!prev && !/[.?!…:;]$/.test(prev.t);
  let ajust: number | null = null;
  if (seg) ajust = t - seg.start < seg.end - t ? seg.start : seg.end;
  return { abans, despres, enmig, ajust };
}

// ─── Selecció de text dins d'un torn ─────────────────────────────────────────

/**
 * Temps aproximats d'un fragment de text seleccionat dins d'un torn (paraules
 * proporcionals per segment). null si no es troba el text.
 */
export function tempsDeSeleccio(torn: TornClip, segments: SegmentContext[], seleccionat: string): { inici: number; fi: number } | null {
  const sel = seleccionat.trim().replace(/\s+/g, " ");
  if (!sel) return null;
  const text = torn.text.replace(/\s+/g, " ");
  const pos = text.indexOf(sel);
  if (pos < 0) return null;
  const paraulaA = text.slice(0, pos).split(" ").filter(Boolean).length;
  const paraulaB = paraulaA + sel.split(" ").filter(Boolean).length - 1;
  const ws: Array<{ inici: number; fi: number }> = [];
  for (const i of torn.segments) {
    const s = segments.find((x) => x.idx === i);
    if (!s || !s.text.trim()) continue;
    if (s.paraules?.length) ws.push(...s.paraules.map(([a, b]) => ({ inici: a, fi: b })));
    else ws.push(...paraulesProporcionals(s.start, s.end, s.text));
  }
  const a = ws[Math.min(paraulaA, ws.length - 1)];
  const b = ws[Math.min(paraulaB, ws.length - 1)];
  if (!a || !b) return null;
  return { inici: a.inici, fi: Math.max(b.fi, a.inici + 0.5) };
}

// ─── Format recordat ──────────────────────────────────────────────────────────

const CLAU_FORMAT = "clio.altaveu.formatRapid";

export function llegeixFormat(): FormatClip {
  try {
    const v = window.localStorage.getItem(CLAU_FORMAT);
    if (v && (FORMAT_LIST as string[]).includes(v)) return v as FormatClip;
  } catch {
    /* mode privat o emmagatzematge desactivat */
  }
  return "9:16";
}

export function desaFormat(f: FormatClip) {
  try {
    window.localStorage.setItem(CLAU_FORMAT, f);
  } catch {
    /* ignorat */
  }
}

export function plantillaPerDefecte(f: FormatClip): PlantillaSubtitolsId {
  return f === "16:9" ? "classic" : "ressaltat";
}

// ─── Colors ───────────────────────────────────────────────────────────────────

/** Mateixa paleta (i mateix índex) que `colorParlant` de plens/ui, en hexadecimal. */
const PALETA_HEX = ["#0284c7", "#7c3aed", "#059669", "#d97706", "#e11d48", "#0d9488", "#4f46e5", "#ea580c", "#c026d3", "#4d7c0f", "#0e7490", "#db2777"];

export function colorHexParlant(speaker: string | null): string {
  if (!speaker) return "#64748b";
  const m = speaker.match(/(\d+)$/);
  let idx: number;
  if (m) idx = parseInt(m[1], 10);
  else {
    idx = 0;
    for (let i = 0; i < speaker.length; i++) idx = (idx * 31 + speaker.charCodeAt(i)) >>> 0;
  }
  return PALETA_HEX[idx % PALETA_HEX.length];
}

// ─── Temps llegibles ──────────────────────────────────────────────────────────

/** «1:23» o «1:02:03» (temps del ple, sense decimals). */
export function hms(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/** Durada del clip: «0:52» o «1:12». */
export function durClip(s: number): string {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

/** Text per a lectors de pantalla: «1 hora 2 minuts 3 segons». */
export function tempsEnParaules(s: number): string {
  const t = Math.max(0, Math.round(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} ${h === 1 ? "hora" : "hores"}`);
  if (m) parts.push(`${m} ${m === 1 ? "minut" : "minuts"}`);
  if (sec || !parts.length) parts.push(`${sec} ${sec === 1 ? "segon" : "segons"}`);
  return parts.join(" ");
}

/** Interval de marques del regle perquè n'hi hagi ~6. */
export function pasRegle(durada: number): number {
  const passos = [5, 10, 15, 30, 60, 120, 300, 600];
  return passos.find((p) => durada / p <= 8) ?? 900;
}

// ─── Vibració ─────────────────────────────────────────────────────────────────

export function vibra(ms: number) {
  try {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    navigator.vibrate?.(Math.min(20, ms));
  } catch {
    /* no suportat */
  }
}

// ─── Progrés de l'exportació ──────────────────────────────────────────────────

/** Preset d'exportació per defecte de cada format al modal ràpid. */
export function presetPerFormat(f: FormatClip): PresetExportId {
  return f === "9:16" ? "instagram-reel" : f === "4:5" ? "instagram-feed" : f === "16:9" ? "youtube" : "web";
}

export interface EstatExportRapid {
  estat: "curs" | "llest" | "error";
  /** Text curt per al peu: «Descarregant 46 %», «Exportant 9:16 · 62 %», «A la cua» */
  text: string;
  /** 0-100; null si encara no hi ha progrés real */
  pct: number | null;
  error: string | null;
  exportacio: ExportResum | null;
}

/**
 * Estat del flux «Exporta» del modal a partir del detall del projecte (V2):
 * primer la preparació dels mitjans (descàrrega del tros), després l'exportació
 * del format triat.
 */
export function estatExport(p: Pick<ProjecteDetall, "recursos" | "darreraExportacio">, format: FormatClip, exportacions: ExportResum[] = []): EstatExportRapid {
  const exp = exportacions.find((e) => e.format === format && e.tipus === "FINAL") ?? (p.darreraExportacio?.format === format ? p.darreraExportacio : null);
  const pct = (v: number | null | undefined) => Math.max(0, Math.min(100, Math.round(v || 0)));
  const errorRecurs = p.recursos.find((r) => r.estat === "ERROR" || r.estat === "CANCELLAT");
  if (errorRecurs) return { estat: "error", text: "No s'ha pogut preparar el vídeo", pct: null, error: errorRecurs.error, exportacio: exp };
  if (exp?.estat === "ERROR" || exp?.estat === "CANCELLAT") return { estat: "error", text: `No s'ha pogut exportar el ${format}`, pct: null, error: exp.error, exportacio: exp };
  if (exp?.estat === "COMPLETAT") return { estat: "llest", text: "Exportat", pct: 100, error: null, exportacio: exp };
  const prep = p.recursos.find((r) => r.estat !== "LLEST");
  if (prep) {
    if (prep.estat === "PENDENT") return { estat: "curs", text: prep.posicioCua ? `A la cua · ${prep.posicioCua}a` : "A la cua", pct: null, error: null, exportacio: exp };
    const verb = prep.estat === "DESCARREGANT" ? "Descarregant" : prep.estat === "AMPLIANT" ? "Ampliant" : "Preparant";
    return { estat: "curs", text: verb, pct: pct(prep.progres), error: null, exportacio: exp };
  }
  if (exp?.estat === "RENDERITZANT") return { estat: "curs", text: `Exportant ${format}`, pct: pct(exp.progres), error: null, exportacio: exp };
  return { estat: "curs", text: exp?.posicioCua ? `A la cua · ${exp.posicioCua}a` : "A la cua", pct: null, error: null, exportacio: exp };
}

/**
 * Ruta de l'editor d'un projecte des d'un espai municipal (§3.6): comptes de
 * Clio al domini principal → secció global; `municipiOnly` o subdomini → muntatge acotat.
 */
export function rutaEditorDesDeMunicipi(basePath: string, clioUser: boolean, projecteId: string): string {
  return clioUser && basePath ? `/altaveu/p/${projecteId}` : `${basePath}/altaveu/p/${projecteId}`;
}

/** Ruta de la llista d'Altaveu des d'un espai municipal. */
export function rutaAltaveuDesDeMunicipi(basePath: string, clioUser: boolean, slug: string): string {
  return clioUser && basePath ? `/altaveu?ambit=mun:${encodeURIComponent(slug)}` : `${basePath}/altaveu`;
}

/** Temps dins del clip: «0:05,4» (coma decimal, una xifra). */
export function tc(s: number): string {
  const t = Math.max(0, Math.round(s * 10) / 10);
  const m = Math.floor(t / 60);
  const sec = (t - m * 60).toFixed(1).padStart(4, "0").replace(".", ",");
  return `${m}:${sec}`;
}
