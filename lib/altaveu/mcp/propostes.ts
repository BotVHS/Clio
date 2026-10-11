/**
 * Altaveu · MCP — propostes de vídeos (pur). Esquema d'una proposta, dades que
 * es desen a `VideoProjecte.proposta` i candidats de clips a partir de l'anàlisi
 * IA d'un ple (moments clau, confrontacions, votacions, preguntes,
 * contradiccions…) i la seva transcripció, sense crear res.
 *
 * Flux (docs/altaveu/mcp.md): `proposar_video_altaveu` crea un projecte amb
 * `propostaEstat = PENDENT` (origen MCP); una persona amb edició l'accepta
 * (passa a esborrany normal, ACCEPTADA) o el descarta (DESCARTADA i arxivat).
 * Mentre és PENDENT no es pot exportar (lib/altaveu/colaboracio/exportacio.ts).
 */

import { z } from "zod";
import { FORMAT_LIST, PLANTILLA_SUBTITOLS_LIST, type FormatClip, type PlantillaSubtitolsId, type SegmentContext } from "../base";
import { XARXES_CALENDARI } from "../colaboracio/regles";

export const ESTATS_PROPOSTA = ["PENDENT", "ACCEPTADA", "DESCARTADA"] as const;
export type EstatPropostaMcp = (typeof ESTATS_PROPOSTA)[number];

export const ETIQUETA_PROPOSTA: Record<EstatPropostaMcp, string> = {
  PENDENT: "Proposta (MCP)",
  ACCEPTADA: "Proposta acceptada",
  DESCARTADA: "Proposta descartada",
};

const zT = z.number().finite().min(0).max(24 * 3600);

export const zTramProposta = z
  .object({
    pleId: z.string().min(1).max(64),
    inici: zT,
    fi: zT,
    /** per què aquest tram (es desa a la proposta) */
    nota: z.string().max(500).optional(),
  })
  .refine((t) => t.fi - t.inici >= 1, { message: "cada tram ha de durar com a mínim 1 s" })
  .refine((t) => t.fi - t.inici <= 600, { message: "cada tram pot durar com a màxim 10 minuts" });

export const zTitolProposta = z.object({
  text: z.string().min(1).max(300),
  inici: zT,
  durada: z.number().min(0.3).max(60),
  funcio: z.enum(["ganxo", "titol", "cita", "lliure", "capitol"]).optional(),
});

export const zProposta = z.object({
  titol: z.string().trim().min(1).max(200),
  justificacio: z.string().trim().min(1).max(4000).describe("Per què val la pena aquest vídeo (què hi passa, per què ara, quin missatge)"),
  public: z.string().trim().max(500).optional().describe("Públic objectiu"),
  xarxes: z.array(z.enum(XARXES_CALENDARI)).max(XARXES_CALENDARI.length).optional(),
  format: z.enum(FORMAT_LIST as [FormatClip, ...FormatClip[]]).optional(),
  duradaObjectiu: z.number().min(3).max(600).optional().describe("Durada orientativa en segons"),
  textPublicacio: z.string().trim().max(5000).optional().describe("Text suggerit per publicar el vídeo"),
  ganxo: z.string().trim().max(200).optional().describe("Text gran dels primers segons"),
  plantillaSubtitols: z.enum(PLANTILLA_SUBTITOLS_LIST as [PlantillaSubtitolsId, ...PlantillaSubtitolsId[]]).optional(),
  subtitols: z.boolean().optional(),
  retols: z.boolean().optional().describe("Rètols automàtics amb el nom de qui parla (per defecte sí)"),
  trams: z.array(zTramProposta).min(1).max(12),
  titols: z.array(zTitolProposta).max(20).optional().describe("Textos addicionals (temps de la línia de temps del vídeo)"),
  /** Operacions addicionals (mateix format que editar_projecte_altaveu) */
  operacions: z.array(z.unknown()).max(100).optional(),
});
export type PropostaInput = z.infer<typeof zProposta>;

/** Dades desades a `VideoProjecte.proposta` (Json) */
export interface DadesProposta {
  versio: 1;
  justificacio: string;
  public: string | null;
  xarxes: string[];
  duradaObjectiu: number | null;
  textPublicacio: string | null;
  trams: Array<{ pleId: string; inici: number; fi: number; nota?: string }>;
  /** id de la clau MCP o del token OAuth que l'ha creada */
  clauMcp: string | null;
  creadaAt: string;
  resoltaPerId?: string | null;
  resoltaAt?: string | null;
  motiu?: string | null;
}

export function dadesProposta(p: PropostaInput, clauMcp: string | null, ara = new Date()): DadesProposta {
  return {
    versio: 1,
    justificacio: p.justificacio,
    public: p.public ?? null,
    xarxes: p.xarxes ?? [],
    duradaObjectiu: p.duradaObjectiu ?? null,
    textPublicacio: p.textPublicacio ?? null,
    trams: p.trams.map((t) => ({ pleId: t.pleId, inici: t.inici, fi: t.fi, ...(t.nota ? { nota: t.nota } : {}) })),
    clauMcp,
    creadaAt: ara.toISOString(),
  };
}

export function llegeixProposta(raw: unknown): DadesProposta | null {
  if (!raw || typeof raw !== "object" || (raw as { versio?: unknown }).versio !== 1) return null;
  return raw as DadesProposta;
}

/** Transicions de l'estat d'una proposta: només des de PENDENT */
export function transicioProposta(actual: string | null, accio: "accepta" | "descarta"): { ok: true; estat: EstatPropostaMcp; estatProjecte: string | null } | { ok: false; error: string } {
  if (actual !== "PENDENT") return { ok: false, error: actual ? "Aquesta proposta ja s'ha resolt" : "Aquest projecte no és una proposta" };
  return accio === "accepta" ? { ok: true, estat: "ACCEPTADA", estatProjecte: null } : { ok: true, estat: "DESCARTADA", estatProjecte: "ARXIVAT" };
}

// ─── Candidats de clips d'un ple ──────────────────────────────────────────────

export type TipusCandidat = "moment" | "confrontacio" | "votacio" | "pregunta" | "contradiccio" | "compromis" | "anunci" | "posicio" | "proposta";

export interface CandidatClip {
  tipus: TipusCandidat;
  titol: string;
  motiu: string;
  inici: number;
  fi: number;
  durada: number;
  /** regidor/a o veu que parla més dins del tram */
  qui: string | null;
  regidorId: string | null;
  /** frase literal de l'anàlisi, si n'hi ha */
  cita: string | null;
  /** transcripció del tram (retallada) */
  text: string;
  puntuacio: number;
}

export interface EvidenciaPle {
  tipus: TipusCandidat;
  titol: string;
  motiu: string;
  inici: number;
  cita?: string | null;
  /** inclou la intervenció següent d'un altre parlant (rèplica) */
  ambRepica?: boolean;
  pes: number;
}

const PES: Record<TipusCandidat, number> = { confrontacio: 1, contradiccio: 0.95, moment: 0.9, votacio: 0.8, pregunta: 0.75, compromis: 0.7, posicio: 0.65, anunci: 0.6, proposta: 0.55 };

type Obj = Record<string, unknown>;
const arr = (o: Obj, k: string): Obj[] => (Array.isArray(o[k]) ? (o[k] as Obj[]).filter((x) => x && typeof x === "object") : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Evidències amb temps de l'anàlisi d'un ple (AnalisiPle v2 normalitzada; tolera camps absents). */
export function evidenciesAnalisi(analisi: unknown, noms: { grup?: (id: string) => string | null } = {}): EvidenciaPle[] {
  if (!analisi || typeof analisi !== "object") return [];
  const a = analisi as Obj;
  const g = (id: unknown) => (typeof id === "string" ? noms.grup?.(id) ?? id : "?");
  const out: EvidenciaPle[] = [];
  for (const m of arr(a, "momentsClau")) {
    const t = num(m.inici);
    if (t != null) out.push({ tipus: "moment", titol: str(m.titol) ?? "Moment clau", motiu: str(m.descripcio) ?? "Moment clau de l'anàlisi", inici: t, pes: PES.moment });
  }
  for (const c of arr(a, "confrontacions")) {
    const t = num(c.inici);
    if (t == null) continue;
    const intensitat = num(c.intensitat) ?? 0.5;
    out.push({ tipus: "confrontacio", titol: `${g(c.grupA)} vs ${g(c.grupB)}${str(c.tema) ? `: ${str(c.tema)}` : ""}`, motiu: `Confrontació (intensitat ${Math.round(intensitat * 100)} %)`, inici: t, cita: str(c.cita), ambRepica: true, pes: PES.confrontacio * (0.6 + 0.4 * intensitat) });
  }
  for (const v of arr(a, "votacions")) {
    const t = num(v.inici);
    if (t != null) out.push({ tipus: "votacio", titol: `Votació: ${str(v.punt) ?? "punt"}`, motiu: `Resultat: ${str(v.resultat) ?? "?"}${v.unanimitat ? " (unanimitat)" : ""}`, inici: t, cita: str(v.cita), pes: PES.votacio });
  }
  for (const p of arr(a, "punts")) {
    const vot = p.votacio && typeof p.votacio === "object" ? (p.votacio as Obj) : null;
    const t = vot ? num(vot.inici) : null;
    if (vot && t != null) out.push({ tipus: "votacio", titol: `Votació: ${str(p.titol) ?? "punt"}`, motiu: `Resultat: ${str(vot.resultat) ?? "?"}`, inici: t, cita: str(vot.cita), pes: PES.votacio });
    for (const pos of arr(p, "posicions")) {
      const tp = num(pos.inici);
      if (tp != null && str(pos.cita)) out.push({ tipus: "posicio", titol: `${str(p.titol) ?? "Punt"}: posició ${str(pos.postura) ?? ""}`.trim(), motiu: "Argument d'un grup sobre el punt", inici: tp, cita: str(pos.cita), pes: PES.posicio });
    }
  }
  for (const q of arr(a, "preguntes")) {
    const t = num(q.inici);
    if (t == null) continue;
    const insat = q.respostaSatisfactoria === false;
    out.push({ tipus: "pregunta", titol: str(q.pregunta)?.slice(0, 120) ?? "Pregunta", motiu: insat ? "Pregunta sense resposta satisfactòria" : "Pregunta i resposta", inici: t, cita: str(q.cita), ambRepica: true, pes: PES.pregunta * (insat ? 1.2 : 1) });
  }
  for (const c of arr(a, "contradiccions")) {
    for (const [k, t] of [["cita1", num(c.inici1)], ["cita2", num(c.inici2)]] as const) {
      if (t != null) out.push({ tipus: "contradiccio", titol: str(c.descripcio)?.slice(0, 120) ?? "Contradicció", motiu: "Contradicció detectada per l'anàlisi", inici: t, cita: str(c[k]), pes: PES.contradiccio });
    }
  }
  for (const c of arr(a, "compromisos")) {
    const t = num(c.inici);
    if (t != null) out.push({ tipus: "compromis", titol: str(c.text)?.slice(0, 120) ?? "Compromís", motiu: "Compromís o anunci del govern", inici: t, cita: str(c.cita), pes: PES.compromis });
  }
  for (const c of arr(a, "anuncis")) {
    const t = num(c.inici);
    if (t != null) out.push({ tipus: "anunci", titol: str(c.text)?.slice(0, 120) ?? "Anunci", motiu: "Anunci", inici: t, cita: str(c.cita), pes: PES.anunci });
  }
  for (const c of arr(a, "propostes")) {
    const t = num(c.inici);
    if (t != null) out.push({ tipus: "proposta", titol: str(c.titol)?.slice(0, 120) ?? "Proposta", motiu: "Proposta o moció presentada", inici: t, cita: str(c.cita), pes: PES.proposta });
  }
  return out;
}

export interface OpcionsCandidats {
  duradaMin?: number;
  duradaMax?: number;
  max?: number;
  /** nom de qui parla per regidorId o veu */
  nomDe?: (s: SegmentContext) => string | null;
}

/**
 * Tram ajustat a frases senceres al voltant de `t`: comença a l'inici del
 * segment que conté `t` i s'allarga amb els segments del mateix parlant (i, si
 * `ambRepica`, el primer d'un altre parlant) fins a `duradaMin`, sense passar
 * de `duradaMax`.
 */
export function tramAlVoltant(segments: SegmentContext[], t: number, op: { duradaMin: number; duradaMax: number; ambRepica?: boolean }): { inici: number; fi: number; segs: SegmentContext[] } | null {
  const segs = segments.filter((s) => s.text.trim()).sort((a, b) => a.start - b.start);
  if (!segs.length) return null;
  let k = segs.findIndex((s) => s.start <= t + 0.5 && s.end >= t - 0.5);
  if (k < 0) k = segs.findIndex((s) => s.start >= t);
  if (k < 0) k = segs.length - 1;
  const parlant = (s: SegmentContext) => s.regidorId ?? s.speaker ?? null;
  const qui = parlant(segs[k]);
  // Si el segment és molt curt i el parlant hi és abans, comença un segment abans
  if (k > 0 && parlant(segs[k - 1]) === qui && segs[k].end - segs[k].start < 3) k--;
  const inici = segs[k].start;
  const triats = [segs[k]];
  let fi = segs[k].end;
  let segon: string | null | undefined;
  for (let j = k + 1; j < segs.length; j++) {
    if (fi - inici >= op.duradaMin && (!op.ambRepica || segon !== undefined)) break;
    const s = segs[j];
    if (s.end - inici > op.duradaMax) break;
    const p = parlant(s);
    if (p === qui && segon === undefined) triats.push(s);
    else if (op.ambRepica && (segon === undefined || p === segon)) {
      segon = p;
      triats.push(s);
    } else break;
    fi = s.end;
  }
  if (fi - inici > op.duradaMax) fi = inici + op.duradaMax;
  return { inici: Math.round(inici * 100) / 100, fi: Math.round(fi * 100) / 100, segs: triats };
}

/** Candidats de clips (sense solapaments, ordenats per puntuació) */
export function candidatsClips(evidencies: EvidenciaPle[], segments: SegmentContext[], op: OpcionsCandidats = {}): CandidatClip[] {
  const duradaMin = op.duradaMin ?? 15;
  const duradaMax = Math.max(duradaMin, op.duradaMax ?? 75);
  const max = op.max ?? 12;
  const ordenades = [...evidencies].sort((a, b) => b.pes - a.pes || a.inici - b.inici);
  const out: CandidatClip[] = [];
  for (const ev of ordenades) {
    if (out.length >= max) break;
    const tram = tramAlVoltant(segments, ev.inici, { duradaMin, duradaMax, ambRepica: ev.ambRepica });
    const inici = tram?.inici ?? Math.max(0, ev.inici - 2);
    const fi = tram?.fi ?? ev.inici + duradaMin;
    if (out.some((c) => c.inici < fi - 1 && c.fi > inici + 1)) continue;
    const temps = new Map<string, number>();
    for (const s of tram?.segs ?? []) {
      const k = s.regidorId ?? s.speaker;
      if (k) temps.set(k, (temps.get(k) ?? 0) + (s.end - s.start));
    }
    const principal = Array.from(temps.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const segPrincipal = tram?.segs.find((s) => (s.regidorId ?? s.speaker) === principal) ?? null;
    const text = (tram?.segs ?? []).map((s) => s.text.trim()).join(" ");
    out.push({
      tipus: ev.tipus,
      titol: ev.titol,
      motiu: ev.motiu,
      inici,
      fi,
      durada: Math.round((fi - inici) * 10) / 10,
      qui: segPrincipal ? op.nomDe?.(segPrincipal) ?? principal : null,
      regidorId: segPrincipal?.regidorId ?? null,
      cita: ev.cita ?? null,
      text: text.length > 600 ? `${text.slice(0, 600)}…` : text,
      puntuacio: Math.round(ev.pes * 100) / 100,
    });
  }
  return out;
}
