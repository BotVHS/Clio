/**
 * Tokens visuals de les dades parlamentàries: tipologies d'iniciativa (per
 * prefix del número d'expedient), estats d'iniciativa, resultats de votació,
 * tipus d'òrgan i referències de publicació (BOPC, DSPC, DOGC, BOE).
 *
 * Un sol lloc per a icona + color + etiqueta: totes les pantalles (radar,
 * agenda, sessions, comissions) fan servir els mateixos codis.
 * Les classes són literals perquè Tailwind les detecti.
 */

import {
  BookOpen, CalendarClock, FileCheck, FilePen, FileSearch, FileText, Flag, Gavel, Hand, type LucideIcon,
  Megaphone, MessageSquare, MessagesSquare, MicVocal, PenLine, Presentation, Scale, ScrollText, Stamp, UserRound, Zap,
} from "lucide-react";
import type { Tone } from "../badges";

// ─── Tipologies ───────────────────────────────────────────────────────────────

export type TipologiaKey =
  | "PL" | "PPL" | "DL" | "PR" | "INTERP" | "MOCIO" | "PREG_ORAL" | "PREG_PRES" | "PREG_ESCRITA"
  | "SOL_INFO" | "COMPAREIXENCA" | "SESSIO_INFO" | "DECLARACIO" | "RESOLUCIO" | "ALTRES";

export interface TipologiaToken {
  key: TipologiaKey;
  /** Sigla curta (2-3 lletres) per a les icones compactes */
  sigla: string;
  label: string;
  /** Plural per als filtres i KPI */
  plural: string;
  icon: LucideIcon;
  /** Color principal (hex) per a gràfics i franges */
  color: string;
  /** Fons -50, text -700, vora -200 */
  cls: string;
  /** Fons sòlid suau per a la icona quadrada */
  iconCls: string;
}

const T = (
  key: TipologiaKey, sigla: string, label: string, plural: string, icon: LucideIcon, color: string, cls: string, iconCls: string
): TipologiaToken => ({ key, sigla, label, plural, icon, color, cls, iconCls });

export const TIPOLOGIES: Record<TipologiaKey, TipologiaToken> = {
  PL: T("PL", "PL", "Projecte de llei", "Projectes de llei", ScrollText, "#4f46e5", "bg-indigo-50 text-indigo-700 border-indigo-200", "bg-indigo-100 text-indigo-700"),
  PPL: T("PPL", "PPL", "Proposició de llei", "Proposicions de llei", FilePen, "#7c3aed", "bg-violet-50 text-violet-700 border-violet-200", "bg-violet-100 text-violet-700"),
  DL: T("DL", "DL", "Decret llei", "Decrets llei", Zap, "#a21caf", "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200", "bg-fuchsia-100 text-fuchsia-700"),
  PR: T("PR", "PR", "Proposta de resolució", "Propostes de resolució", FileText, "#0f4c81", "bg-brand-light text-brand border-brand/20", "bg-brand/10 text-brand"),
  INTERP: T("INTERP", "INT", "Interpel·lació", "Interpel·lacions", Megaphone, "#c2410c", "bg-orange-50 text-orange-700 border-orange-200", "bg-orange-100 text-orange-700"),
  MOCIO: T("MOCIO", "MOC", "Moció", "Mocions", Flag, "#b45309", "bg-amber-50 text-amber-800 border-amber-200", "bg-amber-100 text-amber-800"),
  PREG_ORAL: T("PREG_ORAL", "PO", "Pregunta oral", "Preguntes orals", MessageSquare, "#0369a1", "bg-sky-50 text-sky-800 border-sky-200", "bg-sky-100 text-sky-800"),
  PREG_PRES: T("PREG_PRES", "PP", "Pregunta al president", "Preguntes al president", MicVocal, "#0e7490", "bg-cyan-50 text-cyan-800 border-cyan-200", "bg-cyan-100 text-cyan-800"),
  PREG_ESCRITA: T("PREG_ESCRITA", "PE", "Pregunta per escrit", "Preguntes per escrit", PenLine, "#0f766e", "bg-teal-50 text-teal-800 border-teal-200", "bg-teal-100 text-teal-800"),
  SOL_INFO: T("SOL_INFO", "SI", "Sol·licitud d'informació", "Sol·licituds d'informació", FileSearch, "#475569", "bg-slate-50 text-slate-700 border-slate-200", "bg-slate-200/70 text-slate-700"),
  COMPAREIXENCA: T("COMPAREIXENCA", "CMP", "Compareixença", "Compareixences", UserRound, "#be123c", "bg-rose-50 text-rose-700 border-rose-200", "bg-rose-100 text-rose-700"),
  SESSIO_INFO: T("SESSIO_INFO", "SIN", "Sessió informativa", "Sessions informatives", Presentation, "#be185d", "bg-pink-50 text-pink-700 border-pink-200", "bg-pink-100 text-pink-700"),
  DECLARACIO: T("DECLARACIO", "DI", "Declaració institucional", "Declaracions", Stamp, "#047857", "bg-emerald-50 text-emerald-800 border-emerald-200", "bg-emerald-100 text-emerald-800"),
  RESOLUCIO: T("RESOLUCIO", "RES", "Resolució", "Resolucions", FileCheck, "#15803d", "bg-green-50 text-green-800 border-green-200", "bg-green-100 text-green-800"),
  ALTRES: T("ALTRES", "ALT", "Altres tràmits", "Altres tràmits", BookOpen, "#64748b", "bg-slate-50 text-slate-700 border-slate-200", "bg-slate-100 text-slate-600"),
};

/** Ordre de presentació (filtres, llegendes). */
export const TIPOLOGIES_ORDRE: TipologiaKey[] = [
  "PL", "PPL", "DL", "PR", "MOCIO", "INTERP", "PREG_ORAL", "PREG_PRES", "PREG_ESCRITA", "SOL_INFO", "COMPAREIXENCA", "SESSIO_INFO", "DECLARACIO", "RESOLUCIO", "ALTRES",
];

const PREFIX: Record<string, TipologiaKey> = {
  "200": "PL", "202": "PPL", "270": "PPL", "203": "DL", "250": "PR", "290": "RESOLUCIO", "300": "INTERP",
  "302": "MOCIO", "390": "MOCIO", "310": "PREG_ORAL", "311": "PREG_ORAL", "322": "PREG_ORAL", "323": "PREG_ORAL",
  "317": "PREG_PRES", "314": "PREG_ESCRITA", "320": "SOL_INFO", "350": "COMPAREIXENCA", "352": "COMPAREIXENCA",
  "353": "COMPAREIXENCA", "356": "COMPAREIXENCA", "357": "COMPAREIXENCA", "361": "COMPAREIXENCA",
  "354": "SESSIO_INFO", "355": "SESSIO_INFO", "401": "DECLARACIO",
  // Catàleg del SIAP (/api/siap/v1/tipus_expedients)
  "252": "PR", "359": "SESSIO_INFO", "365": "COMPAREIXENCA",
};

/**
 * Tipologia a partir d'un número d'expedient ("250-00700/15"), d'un codi de
 * tipologia ("250") o d'una clau ("PR").
 */
export function tipologia(valor: string | null | undefined): TipologiaToken {
  const v = (valor ?? "").trim().toUpperCase();
  if (v in TIPOLOGIES) return TIPOLOGIES[v as TipologiaKey];
  const prefix = v.match(/^(\d{3})/)?.[1];
  return TIPOLOGIES[(prefix && PREFIX[prefix]) || "ALTRES"];
}

// ─── Estats d'iniciativa ──────────────────────────────────────────────────────

export type EstatIniciativa =
  | "REGISTRADA" | "ADMESA" | "EN_TRAMITACIO" | "PENDENT_RESPOSTA" | "RESPOSTA" | "SUBSTANCIADA"
  | "APROVADA" | "REBUTJADA" | "RETIRADA" | "DECAIGUDA" | "TANCADA"
  // Claus de lib/parlament-iniciatives-core.ts
  | "TRAMITACIO" | "SENSE_DETALL";

export const ESTATS_INICIATIVA: Record<EstatIniciativa, { label: string; tone: Tone; final: boolean }> = {
  REGISTRADA: { label: "Registrada", tone: "neutral", final: false },
  ADMESA: { label: "Admesa a tràmit", tone: "info", final: false },
  EN_TRAMITACIO: { label: "En tramitació", tone: "progress", final: false },
  PENDENT_RESPOSTA: { label: "Pendent de resposta", tone: "warning", final: false },
  RESPOSTA: { label: "Resposta", tone: "success", final: true },
  SUBSTANCIADA: { label: "Substanciada", tone: "success", final: true },
  APROVADA: { label: "Aprovada", tone: "success", final: true },
  REBUTJADA: { label: "Rebutjada", tone: "danger", final: true },
  RETIRADA: { label: "Retirada", tone: "neutral", final: true },
  DECAIGUDA: { label: "Decaiguda", tone: "neutral", final: true },
  TANCADA: { label: "Tancada", tone: "neutral", final: true },
  TRAMITACIO: { label: "En tramitació", tone: "progress", final: false },
  SENSE_DETALL: { label: "Pendent de detall", tone: "neutral", final: false },
};

/** Estat (clau o text lliure) → informació de presentació. */
export function estatIniciativa(v: string | null | undefined): { key: string; label: string; tone: Tone; final: boolean } {
  const k = (v ?? "").toUpperCase().replace(/\s+/g, "_") as EstatIniciativa;
  if (k in ESTATS_INICIATIVA) return { key: k, ...ESTATS_INICIATIVA[k] };
  return { key: v ?? "", label: v || "Sense estat", tone: "neutral", final: false };
}

// ─── Resultats de votació / punts de l'ordre del dia ─────────────────────────

export type ResultatPunt = "APROVAT" | "REBUTJAT" | "SUBSTANCIAT" | "RETIRAT" | "AJORNAT" | "DECAIGUT" | "PENDENT" | "TINGUDA" | "ALTRE";

export const RESULTATS_PUNT: Record<ResultatPunt, { label: string; tone: Tone }> = {
  APROVAT: { label: "Aprovat", tone: "success" },
  REBUTJAT: { label: "Rebutjat", tone: "danger" },
  SUBSTANCIAT: { label: "Substanciat", tone: "info" },
  RETIRAT: { label: "Retirat", tone: "neutral" },
  AJORNAT: { label: "Ajornat", tone: "warning" },
  DECAIGUT: { label: "Decaigut", tone: "neutral" },
  PENDENT: { label: "Pendent", tone: "neutral" },
  TINGUDA: { label: "Tinguda", tone: "info" },
  ALTRE: { label: "Altres", tone: "neutral" },
};

export function resultatPunt(v: string | null | undefined): { key: ResultatPunt; label: string; tone: Tone } {
  let k = (v ?? "PENDENT").toUpperCase() as ResultatPunt;
  if ((k as string) === "POSPOSAT") k = "AJORNAT";
  return k in RESULTATS_PUNT ? { key: k, ...RESULTATS_PUNT[k] } : { key: "PENDENT", ...RESULTATS_PUNT.PENDENT };
}

/** Colors dels vots (barres apilades). */
export const VOT_COLORS = { favor: "#059669", contra: "#dc2626", abstencio: "#94a3b8", noVoten: "#e2e8f0" } as const;

// ─── Òrgans ───────────────────────────────────────────────────────────────────

export type OrganTipus = "PLE" | "MESA" | "JP" | "DP" | "COMISSIO" | "PONENCIA" | "INTERGRUP" | "PREMSA" | "INSTITUCIONAL" | "ALTRE";

export interface OrganToken {
  key: OrganTipus;
  label: string;
  /** Etiqueta curta per a xips («Ple», «JP», «Acte») */
  curt: string;
  color: string;
  /** Fons suau + text per a etiquetes */
  cls: string;
  icon: LucideIcon;
}

export const ORGANS: Record<OrganTipus, OrganToken> = {
  PLE: { key: "PLE", label: "Ple", curt: "Ple", color: "#0f4c81", cls: "bg-brand-light text-brand", icon: Scale },
  MESA: { key: "MESA", label: "Mesa", curt: "Mesa", color: "#334155", cls: "bg-slate-100 text-slate-700", icon: Gavel },
  JP: { key: "JP", label: "Junta de Portaveus", curt: "JP", color: "#6d28d9", cls: "bg-violet-50 text-violet-700", icon: MessagesSquare },
  DP: { key: "DP", label: "Diputació Permanent", curt: "DP", color: "#7e22ce", cls: "bg-purple-50 text-purple-700", icon: Scale },
  COMISSIO: { key: "COMISSIO", label: "Comissió", curt: "Comissió", color: "#0f766e", cls: "bg-teal-50 text-teal-800", icon: MessagesSquare },
  PONENCIA: { key: "PONENCIA", label: "Ponència", curt: "Ponència", color: "#0e7490", cls: "bg-cyan-50 text-cyan-800", icon: FilePen },
  INTERGRUP: { key: "INTERGRUP", label: "Intergrup", curt: "Intergrup", color: "#a16207", cls: "bg-yellow-50 text-yellow-800", icon: Hand },
  PREMSA: { key: "PREMSA", label: "Premsa", curt: "Premsa", color: "#be185d", cls: "bg-pink-50 text-pink-700", icon: Megaphone },
  INSTITUCIONAL: { key: "INSTITUCIONAL", label: "Acte institucional", curt: "Acte", color: "#64748b", cls: "bg-slate-100 text-slate-700", icon: CalendarClock },
  ALTRE: { key: "ALTRE", label: "Altres", curt: "Altres", color: "#64748b", cls: "bg-slate-100 text-slate-700", icon: CalendarClock },
};

/** Tipus d'òrgan a partir d'una clau o del nom («Comissió de Salut», «Ponència: …»). */
export function organ(tipusONom: string | null | undefined): OrganToken {
  const v = (tipusONom ?? "").trim();
  const up = v.toUpperCase();
  if (up in ORGANS) return ORGANS[up as OrganTipus];
  // Claus de lib/parlament-sessions-labels.ts
  if (up === "JUNTA_PORTAVEUS") return ORGANS.JP;
  if (up === "DIPUTACIO_PERMANENT") return ORGANS.DP;
  if (/^(COMISSIO_|CONTROL$|SEGUIMENT$|ESTUDI$|INVESTIGACIO$)/.test(up)) return ORGANS.COMISSIO;
  const n = v.toLowerCase();
  if (/^ple\b|ple del parlament/.test(n)) return ORGANS.PLE;
  if (/^mesa\b/.test(n)) return ORGANS.MESA;
  if (/junta de portaveus/.test(n)) return ORGANS.JP;
  if (/diputació permanent/.test(n)) return ORGANS.DP;
  if (/^ponència/.test(n)) return ORGANS.PONENCIA;
  if (/^comissió/.test(n)) return ORGANS.COMISSIO;
  if (/^intergrup/.test(n)) return ORGANS.INTERGRUP;
  if (/conferència de premsa|roda de premsa/.test(n)) return ORGANS.PREMSA;
  if (/president|acte|rep |recepció/.test(n)) return ORGANS.INSTITUCIONAL;
  return ORGANS.ALTRE;
}

// ─── Publicacions ─────────────────────────────────────────────────────────────

export type PublicacioTipus = "BOPC" | "DSPC" | "DOGC" | "BOE" | "ALTRE";

export interface PublicacioRef {
  tipus: PublicacioTipus;
  /** Text complet per mostrar: "BOPC 166", "DSPC-P 49" */
  label: string;
  num: string | null;
  serie: string | null;
  pagina: number | null;
  href?: string | null;
  /** Context de la referència («Text presentat», «esmenes presentades») */
  context?: string | null;
}

/**
 * Interpreta el camp de publicació dels tràmits: "BOPC 166 T", "DSPC-P 049",
 * "DOGC 9467,1", "BOE 195 pàg.110750", "BOPC, 272, 8".
 */
export function parsePublicacio(raw: string | null | undefined, href?: string | null): PublicacioRef | null {
  let s = (raw ?? "").trim();
  if (!s) return null;
  // Referències amb context: «Text presentat: BOPC, 272, 8» → context a `context`
  let context: string | null = null;
  const ctx = s.match(/^([^:]{2,60}):\s*(.+)$/);
  if (ctx && /\b(BOPC|DSPC|DOGC|BOE)\b/i.test(ctx[2])) {
    context = ctx[1].trim();
    s = ctx[2].trim();
  }
  const r = parsePublicacioNua(s, href);
  return r && context ? { ...r, context } : r;
}

function parsePublicacioNua(s: string, href?: string | null): PublicacioRef | null {
  let m = s.match(/^BOPC[\s,]+(\d+)(?:\s+([A-Z]))?(?:[\s,]+(?:p(?:àg)?\.?\s*)?(\d+))?/i);
  if (m) {
    const num = String(Number(m[1]));
    const pagina = m[3] ? Number(m[3]) : null;
    return { tipus: "BOPC", num, serie: m[2] ?? null, pagina, label: `BOPC ${num}${pagina ? `, p. ${pagina}` : ""}`, href };
  }
  m = s.match(/^DSPC(?:\s*-\s*|\s+)?([PCD])?[\s,]*(\d+)/i);
  if (m) {
    const num = String(Number(m[2]));
    const serie = m[1]?.toUpperCase() ?? null;
    return { tipus: "DSPC", num, serie, pagina: null, label: serie ? `DSPC-${serie} ${num}` : `DSPC ${num}`, href };
  }
  m = s.match(/^DOGC\s+(\d+)/i);
  if (m) return { tipus: "DOGC", num: m[1], serie: null, pagina: null, label: `DOGC ${m[1]}`, href };
  m = s.match(/^BOE\s+(\d+)(?:\s*p(?:àg)?\.?\s*(\d+))?/i);
  if (m) return { tipus: "BOE", num: m[1], serie: null, pagina: m[2] ? Number(m[2]) : null, label: `BOE ${m[1]}`, href };
  return { tipus: "ALTRE", num: null, serie: null, pagina: null, label: s, href };
}

export const PUBLICACIO_CLS: Record<PublicacioTipus, string> = {
  BOPC: "border-brand/25 text-brand bg-brand-light/60",
  DSPC: "border-violet-200 text-violet-700 bg-violet-50",
  DOGC: "border-amber-200 text-amber-800 bg-amber-50",
  BOE: "border-red-200 text-red-700 bg-red-50",
  ALTRE: "border-border text-text-secondary bg-surface",
};

// ─── Grups ────────────────────────────────────────────────────────────────────

/** Referència mínima a un grup per a xips i gràfics. */
export interface GrupRef {
  /** Sigla o nom curt («ERC», «PSC-Units») */
  label: string;
  color: string;
  nom?: string;
  /** És el grup de l'espai */
  propi?: boolean;
}

/** Color de reserva per a grups sense color (Govern, Mesa...). */
export const COLOR_SENSE_GRUP = "#94a3b8";
