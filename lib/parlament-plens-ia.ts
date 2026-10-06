/**
 * Anàlisi IA de les sessions del Parlament (plens i comissions) — contracte,
 * esquemes, normalitzador tolerant i validació de referències. Part pura
 * (client + servidor). Equivalent parlamentari de lib/municipi-plens-ia.ts,
 * independent dels models municipals.
 *
 * Flux: Clio construeix un DOSSIER de la sessió a partir de la transcripció
 * PRÒPIA (WhisperX revisada amb Qwen si n'hi ha; la del Parlament només si no
 * n'hi ha cap de pròpia, i ho marca) — lib/parlament-plens-dossier.ts. Un model
 * d'IA (el configurat a l'espai, automàticament en acabar la transcripció, o
 * una IA externa via MCP) l'analitza i el resultat queda en QUARANTENA
 * (ParlamentAnalisiProposta, estat PENDENT) fins que algú amb
 * «plens.analitzar» / «comissions.analitzar» l'accepta o la rebutja.
 *
 * Fases:
 *   SESSIO     — anàlisi d'una sessió. En acceptar-la passa a ser la vigent de la
 *                sessió (l'anterior queda SUBSTITUIDA) i els compromisos del
 *                Govern detectats es registren com a ParlamentCompromis.
 *   MULTI      — anàlisi transversal de diverses sessions.
 *   SEGUIMENT  — verificació de compromisos pendents contra sessions posteriors.
 *
 * Referències: grups pel codi del Parlament (`grupCodi`), persones per
 * `personaId` (codi del diputat o «nom:<clau>» per a membres del Govern i
 * altres oradors, tal com surten al dossier), punts per `puntId` («P3»),
 * intervencions per `seg` («S12»). Cada evidència porta `seg` o bé `t` (segons
 * dins de la font de vídeo) i `font` (id de la font del visor), perquè la UI
 * enllaci al moment exacte: visor de la sessió amb ?t=<t>&v=<font>.
 */

import { z } from "zod";

// ─── Peces comunes ────────────────────────────────────────────────────────────

const id = z.string().trim().min(1).max(80);
const txt = (max = 4000) => z.string().trim().min(1).max(max);
const opt = (max = 1000) => z.string().trim().max(max).optional();
const seg = z.number().min(0).max(48 * 3600);
const zeroU = z.number().min(0).max(1);
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format YYYY-MM-DD");

export const SENTIT_VOT = ["FAVOR", "CONTRA", "ABSTENCIO", "NO_VOTA", "DIVIDIT"] as const;
export const RESULTAT = ["APROVAT", "REBUTJAT", "SUBSTANCIAT", "RETIRAT", "DECAIGUT", "POSPOSAT", "ALTRE"] as const;
/** D'on surt el sentit del vot: l'acord publicat pel Parlament, la transcripció o tots dos */
export const FONT_VOT = ["ACORD", "TRANSCRIPCIO", "AMBDUES"] as const;
export const TIPUS_PUNT = [
  "PROJECTE_LLEI", "PROPOSICIO_LLEI", "DECRET_LLEI", "MOCIO", "INTERPELLACIO", "PREGUNTA", "PROPOSTA_RESOLUCIO",
  "COMPAREIXENCA", "DEBAT", "INFORME", "ELECCIO", "ALTRE",
] as const;
export const POSTURA = ["DEFENSA", "CRITICA", "QUESTIONA", "NEUTRAL"] as const;
export const ROL_ORADOR = ["DIPUTAT", "GOVERN", "PRESIDENCIA", "COMPAREIXENT", "ALTRE"] as const;
export const TO = ["CONSTRUCTIU", "CRITIC", "BELLIGERANT", "CONCILIADOR", "NEUTRAL"] as const;
export const TIPUS_ATAC = ["ATAC", "ALLUSIO", "RETRET", "DESQUALIFICACIO", "ELOGI"] as const;
export const TIPUS_COMPROMIS = ["TEMPORAL", "PRESSUPOSTARI", "NORMATIU", "INVERSIO", "SERVEI", "ANUNCI", "ALTRE"] as const;
export const ESTAT_COMPROMIS = ["PENDENT_VERIFICACIO", "EN_CURS", "COMPLERT", "PARCIAL", "INCOMPLERT", "DESCARTAT"] as const;
export const TIPUS_OPORTUNITAT = [
  "PREGUNTA_ORAL", "PREGUNTA_ESCRITA", "INTERPELLACIO", "MOCIO", "PROPOSTA_RESOLUCIO", "SOLLICITUD_INFORMACIO",
  "SOLLICITUD_COMPAREIXENCA", "ESMENA", "NOTA_PREMSA", "XARXES", "ALTRE",
] as const;
export const PRIORITAT = ["ALT", "MITJA", "BAIX"] as const;
export const TIPUS_ALERTA = ["ATAC_GRUP_PROPI", "COMPROMIS_GOVERN", "CANVI_POSICIO", "VOTACIO_AJUSTADA", "TEMA_EMERGENT", "CONTRADICCIO", "ALTRE"] as const;
export const TIPUS_ALIANCA = ["ESTABLE", "PUNTUAL", "EMERGENT", "TRENCADA"] as const;
export const TENDENCIA = ["ENDURIMENT", "MODERACIO", "CANVI", "ESTABLE"] as const;

export type SentitVot = (typeof SENTIT_VOT)[number];
export type EstatCompromis = (typeof ESTAT_COMPROMIS)[number];
export type Prioritat = (typeof PRIORITAT)[number];

/** Evidència: intervenció del dossier (`seg`) o segon (`t`) + font del visor, i la frase literal. */
export const evidenciaSchema = z.object({
  seg: z.string().trim().max(20).optional(),
  t: seg.optional(),
  font: z.string().trim().max(80).optional(),
  cita: z.string().trim().max(600).optional(),
});
export type Evidencia = z.infer<typeof evidenciaSchema>;
const evid = evidenciaSchema.shape;
const evidencies = z.array(evidenciaSchema).max(6).default([]);

/** Referència a un moment d'una sessió (transversal i seguiment). */
export const refSchema = z.object({
  sessioId: id,
  t: seg.optional(),
  font: z.string().trim().max(80).optional(),
  cita: z.string().trim().max(600).optional(),
});
export type RefSessio = z.infer<typeof refSchema>;
const refs = z.array(refSchema).max(10).default([]);

// ─── SESSIO: anàlisi d'una sessió ─────────────────────────────────────────────

export const posicioSchema = z.object({
  grupCodi: id.optional(),
  personaId: id.optional(),
  postura: z.enum(POSTURA),
  arguments: z.array(txt(600)).max(10).default([]),
  ...evid,
});

export const puntSchema = z.object({
  puntId: id.optional(),
  titol: txt(500),
  tipus: z.enum(TIPUS_PUNT).optional(),
  numTrams: z.array(z.string().trim().max(20)).max(10).default([]),
  /** Què s'hi ha debatut */
  resum: opt(3000),
  /** Què s'ha decidit */
  decisio: opt(2000),
  resultat: z.enum(RESULTAT).optional(),
  /** grupCodi → sentit del vot */
  vots: z.record(z.string(), z.enum(SENTIT_VOT)).default({}),
  votsTotals: z.object({ favor: z.number().int().min(0).optional(), contra: z.number().int().min(0).optional(), abstencio: z.number().int().min(0).optional() }).optional(),
  votsFont: z.enum(FONT_VOT).optional(),
  posicions: z.array(posicioSchema).max(40).default([]),
  ...evid,
});

export const intervencioClauSchema = z.object({
  personaId: id.optional(),
  nom: opt(200),
  grupCodi: id.optional(),
  rol: z.enum(ROL_ORADOR).optional(),
  carrec: opt(200),
  tema: opt(200),
  resum: txt(1500),
  rellevancia: zeroU.optional(),
  ...evid,
});

export const posicionamentSchema = z.object({
  grupCodi: id,
  resum: txt(1500),
  to: z.enum(TO).optional(),
  temes: z.array(txt(200)).max(10).default([]),
  ...evid,
});

export const atacSchema = z.object({
  tipus: z.enum(TIPUS_ATAC),
  dePersonaId: id.optional(),
  deNom: opt(200),
  deGrupCodi: id.optional(),
  /** Diputat del nostre grup que en rep (absent = el grup sencer) */
  contraPersonaId: id.optional(),
  descripcio: txt(1200),
  gravetat: zeroU.optional(),
  respostaSuggerida: opt(800),
  ...evid,
});

export const compromisSchema = z.object({
  text: txt(1500),
  personaId: id.optional(),
  nom: opt(200),
  /** «Conseller d'Economia», «President de la Generalitat»... */
  carrec: opt(200),
  departament: opt(200),
  grupCodi: id.optional(),
  tema: opt(200),
  tipus: z.enum(TIPUS_COMPROMIS).default("ALTRE"),
  /** Termini tal com es diu («abans de l'estiu») */
  termini: opt(200),
  dataPrevista: dataIso.optional(),
  ...evid,
});

export const contradiccioSchema = z.object({
  descripcio: txt(1500),
  personaId: id.optional(),
  grupCodi: id.optional(),
  evidencies,
});

export const oportunitatSchema = z.object({
  titol: txt(200),
  tipus: z.enum(TIPUS_OPORTUNITAT).default("ALTRE"),
  descripcio: txt(1500),
  prioritat: z.enum(PRIORITAT).default("MITJA"),
  /** Conseller/a o departament a qui va adreçada */
  destinatari: opt(200),
  /** Òrgan on es registraria (Ple, comissió...) */
  organ: opt(200),
  /** Esborrany del text (pregunta, moció...) */
  textProposat: opt(2000),
  evidencies,
});

export const alertaSchema = z.object({
  tipus: z.enum(TIPUS_ALERTA).default("ALTRE"),
  nivell: z.enum(PRIORITAT).default("MITJA"),
  text: txt(800),
  evidencies,
});

export const temaSchema = z.object({
  titol: txt(200),
  resum: opt(800),
  grupDominant: id.optional(),
  ...evid,
});

export const momentSchema = z.object({
  titol: txt(200),
  descripcio: opt(800),
  ...evid,
});

export const analisiSessioSchema = z.object({
  versio: z.literal(1),
  /** Titular d'una línia */
  titular: opt(200),
  /** Resum executiu de la sessió */
  resum: txt(8000),
  punts: z.array(puntSchema).max(120).default([]),
  intervencionsClau: z.array(intervencioClauSchema).max(150).default([]),
  posicionaments: z.array(posicionamentSchema).max(30).default([]),
  /** Atacs, al·lusions i retrets al NOSTRE grup (o elogis) */
  atacs: z.array(atacSchema).max(80).default([]),
  /** Compromisos i anuncis del Govern (o d'un grup): es registren per fer-ne el seguiment */
  compromisos: z.array(compromisSchema).max(100).default([]),
  contradiccions: z.array(contradiccioSchema).max(60).default([]),
  /** Oportunitats per al NOSTRE grup: preguntes, mocions, iniciatives a registrar */
  oportunitats: z.array(oportunitatSchema).max(60).default([]),
  alertes: z.array(alertaSchema).max(40).default([]),
  temes: z.array(temaSchema).max(60).default([]),
  momentsClau: z.array(momentSchema).max(40).default([]),
  /** Avisos de qualitat («la transcripció no distingeix bé els parlants entre 1:02 i 1:10») */
  limitacions: z.array(txt(800)).max(30).default([]),
});
export type AnalisiSessio = z.infer<typeof analisiSessioSchema>;

// ─── MULTI: transversal de diverses sessions ──────────────────────────────────

export const verificacioSchema = z.object({
  compromisId: id,
  estat: z.enum(ESTAT_COMPROMIS),
  sessioId: id.optional(),
  t: seg.optional(),
  font: z.string().trim().max(80).optional(),
  cita: z.string().trim().max(600).optional(),
  nota: txt(1500),
});
export type Verificacio = z.infer<typeof verificacioSchema>;

const oportunitatMultiSchema = oportunitatSchema.omit({ evidencies: true }).extend({ refs });
const alertaMultiSchema = alertaSchema.omit({ evidencies: true }).extend({ refs });

export const analisiMultiSchema = z.object({
  versio: z.literal(1),
  sessioIds: z.array(id).min(2).max(1000),
  titular: opt(200),
  resum: txt(6000),
  evolucioPosicions: z
    .array(z.object({ grupCodi: id.optional(), tema: txt(200), descripcio: txt(1500), tendencia: z.enum(TENDENCIA).optional(), refs }))
    .max(60)
    .default([]),
  aliances: z
    .array(z.object({ grupCodis: z.array(id).min(2).max(12), tipus: z.enum(TIPUS_ALIANCA), forca: z.number().min(0).max(100).optional(), temes: z.array(txt(200)).max(10).default([]), nota: opt(800), refs }))
    .max(40)
    .default([]),
  compromisosIncomplerts: z.array(z.object({ compromisId: id.optional(), descripcio: txt(1200), refs })).max(100).default([]),
  temesRecurrents: z
    .array(z.object({ tema: txt(200), descripcio: txt(1200), sessioIds: z.array(id).max(200).default([]), grupCodis: z.array(id).max(20).default([]) }))
    .max(60)
    .default([]),
  contradiccions: z.array(z.object({ personaId: id.optional(), grupCodi: id.optional(), tema: txt(200), descripcio: txt(1500), refs })).max(60).default([]),
  oportunitats: z.array(oportunitatMultiSchema).max(60).default([]),
  alertes: z.array(alertaMultiSchema).max(40).default([]),
  /** Verificació dels compromisos pendents (s'apliquen en acceptar-la) */
  verificacionsCompromisos: z.array(verificacioSchema).max(300).default([]),
  limitacions: z.array(txt(800)).max(30).default([]),
});
export type AnalisiMulti = z.infer<typeof analisiMultiSchema>;

// ─── SEGUIMENT ────────────────────────────────────────────────────────────────

export const seguimentSchema = z.object({
  versio: z.literal(1),
  verificacions: z.array(verificacioSchema).min(1).max(300),
});
export type Seguiment = z.infer<typeof seguimentSchema>;

// ─── Fases i estats ───────────────────────────────────────────────────────────

export const FASES_ANALISI = ["SESSIO", "MULTI", "SEGUIMENT"] as const;
export type FaseAnalisi = (typeof FASES_ANALISI)[number];
export const ESTATS_PROPOSTA = ["PENDENT", "ACCEPTADA", "REBUTJADA", "SUBSTITUIDA"] as const;
export type EstatProposta = (typeof ESTATS_PROPOSTA)[number];
export const ORIGENS_PROPOSTA = ["AUTO", "MANUAL", "MCP"] as const;
export type OrigenProposta = (typeof ORIGENS_PROPOSTA)[number];

export const FASE_LABEL: Record<FaseAnalisi, string> = {
  SESSIO: "Anàlisi d'una sessió",
  MULTI: "Anàlisi transversal",
  SEGUIMENT: "Seguiment de compromisos",
};

export function esFaseAnalisi(v: unknown): v is FaseAnalisi {
  return typeof v === "string" && (FASES_ANALISI as readonly string[]).includes(v);
}

export function esquemaDe(fase: FaseAnalisi) {
  return fase === "SESSIO" ? analisiSessioSchema : fase === "MULTI" ? analisiMultiSchema : seguimentSchema;
}

export function validarContingut(fase: FaseAnalisi, contingut: unknown) {
  return esquemaDe(fase).safeParse(contingut);
}

/** Missatge d'error llegible (la IA el rep i pot corregir). */
export function errorsValidacio(error: z.ZodError): string {
  return error.issues
    .slice(0, 25)
    .map((i) => `- ${i.path.join(".") || "(arrel)"}: ${i.message}`)
    .join("\n");
}

// ─── Normalitzador tolerant ───────────────────────────────────────────────────

/** Treu accents, «·», apòstrofs i espais: «Al·lusió» → «ALLUSIO», «a favor» → «A_FAVOR». */
export function clauEnum(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[·.]/g, "")
    .toUpperCase()
    .replace(/['’`]/g, "_")
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const SINONIMS: Record<string, string> = {
  A_FAVOR: "FAVOR", SI: "FAVOR", VOT_A_FAVOR: "FAVOR", FAVORABLE: "FAVOR",
  EN_CONTRA: "CONTRA", NO: "CONTRA", VOT_EN_CONTRA: "CONTRA",
  ABSTENCIO: "ABSTENCIO", ABSTENCION: "ABSTENCIO", ABSTENCIONS: "ABSTENCIO", ABSTE: "ABSTENCIO", S_ABSTE: "ABSTENCIO",
  ABSENT: "NO_VOTA", NO_PARTICIPA: "NO_VOTA", NO_VOTA: "NO_VOTA",
  APROVADA: "APROVAT", APROVADES: "APROVAT", APROVAT: "APROVAT", REBUTJADA: "REBUTJAT", REBUTJADES: "REBUTJAT",
  RETIRADA: "RETIRAT", DECAIGUDA: "DECAIGUT", AJORNAT: "POSPOSAT", AJORNADA: "POSPOSAT", POSPOSADA: "POSPOSAT", TINGUDA: "SUBSTANCIAT", SUBSTANCIADA: "SUBSTANCIAT",
  ACTA: "ACORD", ACORDS: "ACORD", OFICIAL: "ACORD",
  CRITIQUEN: "CRITICA", CRITICA: "CRITICA", DEFENSEN: "DEFENSA", QUESTIONEN: "QUESTIONA",
  CONSELLER: "GOVERN", CONSELLERA: "GOVERN", PRESIDENT: "PRESIDENCIA", MESA: "PRESIDENCIA",
  BEL_LIGERANT: "BELLIGERANT", AGRESSIU: "BELLIGERANT",
  AL_LUSIO: "ALLUSIO", ALUSIO: "ALLUSIO",
  ALTA: "ALT", ALTA_PRIORITAT: "ALT", MITJANA: "MITJA", BAIXA: "BAIX", HIGH: "ALT", MEDIUM: "MITJA", LOW: "BAIX",
  PREGUNTA: "PREGUNTA_ORAL", SOL_LICITUD_D_INFORMACIO: "SOLLICITUD_INFORMACIO", SOLLICITUD_D_INFORMACIO: "SOLLICITUD_INFORMACIO",
  SOL_LICITUD_DE_COMPAREIXENCA: "SOLLICITUD_COMPAREIXENCA", SOLLICITUD_DE_COMPAREIXENCA: "SOLLICITUD_COMPAREIXENCA",
  INTERPEL_LACIO: "INTERPELLACIO", PROPOSTA_DE_RESOLUCIO: "PROPOSTA_RESOLUCIO", PROJECTE_DE_LLEI: "PROJECTE_LLEI", PROPOSICIO_DE_LLEI: "PROPOSICIO_LLEI",
  DECRET_LLEI: "DECRET_LLEI", COMPAREIXENCA: "COMPAREIXENCA",
  COMPLERTA: "COMPLERT", INCOMPLERTA: "INCOMPLERT", PARCIALMENT: "PARCIAL", EN_PROCES: "EN_CURS", PENDENT: "PENDENT_VERIFICACIO",
};

/** Valor d'enum tolerant: majúscules, sense accents, sinònims i prefixos. null si no encaixa. */
export function enumTolerant<T extends string>(valors: readonly T[], v: unknown): T | null {
  if (typeof v !== "string") return null;
  const k = clauEnum(v);
  if (!k) return null;
  if ((valors as readonly string[]).includes(k)) return k as T;
  const s = SINONIMS[k];
  if (s && (valors as readonly string[]).includes(s)) return s as T;
  const pref = valors.find((x) => x.startsWith(k) || k.startsWith(x));
  return pref ?? null;
}

/** Segons a partir de número, «1:02:03», «62:03», «62.5» o «62 s». */
export function segonsTolerant(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : null;
  if (typeof v !== "string") return null;
  const s = v.trim();
  const m = s.match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?$/);
  if (m) return m[3] !== undefined ? +m[1] * 3600 + +m[2] * 60 + parseFloat(m[3]) : +m[1] * 60 + +m[2];
  const n = parseFloat(s.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Enums per camp, segons la llista on apareix (`<llista>.<camp>`) o genèrics (`*.<camp>`). */
const ENUMS: Record<string, readonly string[]> = {
  "punts.tipus": TIPUS_PUNT,
  "punts.resultat": RESULTAT,
  "punts.votsFont": FONT_VOT,
  "posicions.postura": POSTURA,
  "intervencionsClau.rol": ROL_ORADOR,
  "posicionaments.to": TO,
  "atacs.tipus": TIPUS_ATAC,
  "compromisos.tipus": TIPUS_COMPROMIS,
  "oportunitats.tipus": TIPUS_OPORTUNITAT,
  "oportunitats.prioritat": PRIORITAT,
  "alertes.tipus": TIPUS_ALERTA,
  "alertes.nivell": PRIORITAT,
  "aliances.tipus": TIPUS_ALIANCA,
  "evolucioPosicions.tendencia": TENDENCIA,
  "verificacions.estat": ESTAT_COMPROMIS,
  "verificacionsCompromisos.estat": ESTAT_COMPROMIS,
};
/** Enums obligatoris: si no encaixen, aquest valor (els altres s'ometen) */
const ENUM_DEFECTE: Record<string, string> = {
  "posicions.postura": "NEUTRAL",
  "atacs.tipus": "ATAC",
  "compromisos.tipus": "ALTRE",
  "oportunitats.tipus": "ALTRE",
  "oportunitats.prioritat": "MITJA",
  "alertes.tipus": "ALTRE",
  "alertes.nivell": "MITJA",
  "aliances.tipus": "PUNTUAL",
};
const CLAUS_TEMPS = new Set(["t"]);
const CLAUS_U = new Set(["gravetat", "rellevancia"]);
const CLAUS_TEXT_LLISTA = new Set(["arguments", "temes", "numTrams", "limitacions", "grupCodis", "sessioIds"]);
const CLAUS_LLISTA_OBJ = new Set([
  "punts", "posicions", "intervencionsClau", "posicionaments", "atacs", "compromisos", "contradiccions", "oportunitats", "alertes", "temes",
  "momentsClau", "evidencies", "refs", "evolucioPosicions", "aliances", "compromisosIncomplerts", "temesRecurrents", "verificacionsCompromisos", "verificacions",
]);
const CLAUS_ID = /^(puntId|personaId|dePersonaId|contraPersonaId|grupCodi|deGrupCodi|grupDominant|sessioId|compromisId|seg|font)$/;
/** Llistes «de text» dins de llistes d'objectes (temes és tots dos: a l'arrel d'una SESSIO són objectes) */
const LLISTA_TEXT_DINS = new Set(["aliances", "posicionaments", "temesRecurrents"]);

function coerceix(v: unknown, clau: string, llista: string, avisos: string[], cami: string): unknown {
  if (v === null || v === undefined) return undefined;
  const enumKey = ENUMS[`${llista}.${clau}`];
  if (enumKey) {
    const e = enumTolerant(enumKey, v);
    if (e) return e;
    const def = ENUM_DEFECTE[`${llista}.${clau}`];
    avisos.push(`${cami}: valor «${String(v).slice(0, 40)}» no vàlid${def ? `, s'ha posat ${def}` : ", s'ha omès"}`);
    return def ?? undefined;
  }
  if (clau === "vots" && v && typeof v === "object" && !Array.isArray(v)) {
    const out: Record<string, string> = {};
    for (const [g, s] of Object.entries(v as Record<string, unknown>)) {
      const e = enumTolerant(SENTIT_VOT, s);
      if (e) out[String(g).trim()] = e;
      else avisos.push(`${cami}.${g}: sentit de vot «${String(s).slice(0, 30)}» no vàlid, s'ha omès`);
    }
    return out;
  }
  if (CLAUS_TEMPS.has(clau)) {
    const n = segonsTolerant(v);
    if (n === null) avisos.push(`${cami}: temps «${String(v).slice(0, 20)}» no vàlid, s'ha omès`);
    return n ?? undefined;
  }
  if (CLAUS_U.has(clau)) {
    let n = typeof v === "string" ? parseFloat(v.replace(",", ".")) : typeof v === "number" ? v : NaN;
    if (!Number.isFinite(n)) return undefined;
    if (n > 1 && n <= 100) n = n / 100;
    return Math.max(0, Math.min(1, n));
  }
  if (clau === "forca") {
    const n = typeof v === "string" ? parseFloat(v) : typeof v === "number" ? v : NaN;
    if (!Number.isFinite(n)) return undefined;
    return Math.max(0, Math.min(100, n <= 1 ? n * 100 : n));
  }
  if (CLAUS_ID.test(clau) && typeof v === "number") return String(v);
  // `temes` a l'arrel d'una SESSIO és una llista d'objectes; dins d'un posicionament o aliança, de text
  if (CLAUS_TEXT_LLISTA.has(clau) && !(clau === "temes" && !LLISTA_TEXT_DINS.has(llista))) {
    const arr = Array.isArray(v) ? v : [v];
    return arr
      .map((x) => (typeof x === "string" ? x.trim() : typeof x === "number" ? String(x) : x && typeof x === "object" && typeof (x as { titol?: unknown }).titol === "string" ? (x as { titol: string }).titol : null))
      .filter((x): x is string => !!x);
  }
  if (CLAUS_LLISTA_OBJ.has(clau)) {
    const arr = Array.isArray(v) ? v : typeof v === "object" ? [v] : [];
    return arr.map((x, i) => (x && typeof x === "object" && !Array.isArray(x) ? coerceixObjecte(x as Record<string, unknown>, clau, avisos, `${cami}[${i}]`) : x));
  }
  if (typeof v === "string") return v.trim();
  if (v && typeof v === "object" && !Array.isArray(v)) return coerceixObjecte(v as Record<string, unknown>, llista, avisos, cami);
  return v;
}

function coerceixObjecte(o: Record<string, unknown>, llista: string, avisos: string[], cami: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(o)) {
    const c = coerceix(x, k, llista, avisos, cami ? `${cami}.${k}` : k);
    if (c !== undefined && c !== "") out[k] = c;
  }
  return out;
}

/** Llistes d'objectes de cada fase amb l'esquema de l'element (per descartar només els elements dolents). */
const ITEMS: Record<FaseAnalisi, Record<string, z.ZodTypeAny>> = {
  SESSIO: {
    punts: puntSchema, intervencionsClau: intervencioClauSchema, posicionaments: posicionamentSchema, atacs: atacSchema,
    compromisos: compromisSchema, contradiccions: contradiccioSchema, oportunitats: oportunitatSchema, alertes: alertaSchema,
    temes: temaSchema, momentsClau: momentSchema,
  },
  MULTI: {
    evolucioPosicions: analisiMultiSchema.shape.evolucioPosicions.unwrap().element,
    aliances: analisiMultiSchema.shape.aliances.unwrap().element,
    compromisosIncomplerts: analisiMultiSchema.shape.compromisosIncomplerts.unwrap().element,
    temesRecurrents: analisiMultiSchema.shape.temesRecurrents.unwrap().element,
    contradiccions: analisiMultiSchema.shape.contradiccions.unwrap().element,
    oportunitats: oportunitatMultiSchema,
    alertes: alertaMultiSchema,
    verificacionsCompromisos: verificacioSchema,
  },
  SEGUIMENT: { verificacions: verificacioSchema },
};
/** Llistes niuades que es filtren element a element abans de validar el pare */
const NIUADES: Record<string, z.ZodTypeAny> = { posicions: posicioSchema, evidencies: evidenciaSchema, refs: refSchema };

function filtra(arr: unknown[], schema: z.ZodTypeAny, cami: string, avisos: string[]): unknown[] {
  const out: unknown[] = [];
  arr.forEach((x, i) => {
    if (x && typeof x === "object" && !Array.isArray(x)) {
      for (const [k, sch] of Object.entries(NIUADES)) {
        const v = (x as Record<string, unknown>)[k];
        if (Array.isArray(v)) (x as Record<string, unknown>)[k] = filtra(v, sch, `${cami}[${i}].${k}`, avisos);
      }
    }
    const r = schema.safeParse(x);
    if (r.success) out.push(x);
    else avisos.push(`${cami}[${i}] descartat: ${r.error.issues.slice(0, 2).map((e) => `${e.path.join(".") || "(element)"} ${e.message}`).join("; ")}`);
  });
  return out;
}

/** Extreu un objecte JSON d'una resposta de model (blocs ```json, text abans/després). */
export function parseJsonTolerant(text: string): unknown {
  const net = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const bloc = net.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidats = [bloc?.[1], net];
  for (const c of candidats) {
    if (!c) continue;
    try {
      return JSON.parse(c);
    } catch {
      const a = c.indexOf("{");
      const b = c.lastIndexOf("}");
      if (a >= 0 && b > a) {
        try {
          return JSON.parse(c.slice(a, b + 1));
        } catch {
          /* següent */
        }
      }
    }
  }
  return null;
}

/** Context del dossier per resoldre `seg` i completar la font de les evidències. */
export interface ContextNormalitzacio {
  /** S12 → { t, font } */
  segments?: Map<string, { t: number; font: string }>;
  /** Font per defecte quan la sessió en té una sola */
  fontPerDefecte?: string | null;
}

function resolEvidencies(v: unknown, ctx: ContextNormalitzacio, avisos: string[], cami: string): void {
  if (Array.isArray(v)) return v.forEach((x, i) => resolEvidencies(x, ctx, avisos, `${cami}[${i}]`));
  if (!v || typeof v !== "object") return;
  const o = v as Record<string, unknown>;
  if (typeof o.seg === "string" && /^\d+$/.test(o.seg.trim())) o.seg = `S${o.seg.trim()}`;
  if (typeof o.seg === "string" && ctx.segments) {
    const s = ctx.segments.get(o.seg.trim().toUpperCase());
    if (s) {
      o.seg = o.seg.trim().toUpperCase();
      if (typeof o.t !== "number") o.t = s.t;
      if (typeof o.font !== "string") o.font = s.font;
    } else {
      avisos.push(`${cami}: intervenció «${o.seg}» desconeguda al dossier, s'ha omès`);
      delete o.seg;
    }
  }
  if (typeof o.t === "number" && typeof o.font !== "string" && ctx.fontPerDefecte) o.font = ctx.fontPerDefecte;
  for (const [k, x] of Object.entries(o)) if (x && typeof x === "object") resolEvidencies(x, ctx, avisos, `${cami}.${k}`);
}

export type ResultatNormalitzacio<T> = { ok: true; data: T; avisos: string[] } | { ok: false; errors: string; avisos: string[] };

/**
 * Normalitzador tolerant: accepta text (amb o sense ```json), corregeix enums
 * (accents, sinònims, minúscules), temps («1:02:03»), escales (0-100 → 0-1),
 * llistes escrites com a objecte o text, descarta NOMÉS els elements invàlids
 * (amb avís) i resol `seg` → `t` + `font` amb el dossier. Error només si
 * l'estructura principal no es pot salvar (p. ex. sense resum).
 */
export function normalitzaContingut<F extends FaseAnalisi>(fase: F, raw: unknown, ctx: ContextNormalitzacio = {}): ResultatNormalitzacio<F extends "SESSIO" ? AnalisiSessio : F extends "MULTI" ? AnalisiMulti : Seguiment> {
  const avisos: string[] = [];
  let entrada = raw;
  if (typeof entrada === "string") entrada = parseJsonTolerant(entrada);
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) {
    return { ok: false, errors: "- (arrel): cal un objecte JSON", avisos };
  }
  const o = coerceixObjecte(entrada as Record<string, unknown>, "", avisos, "");
  o.versio = 1;
  if (fase === "SESSIO" && typeof o.resum !== "string" && typeof o.titular === "string") o.resum = o.titular;
  if (fase === "SESSIO" && Array.isArray(o.temes)) {
    // Temes escrits com a llista de text
    o.temes = (o.temes as unknown[]).map((x) => (typeof x === "string" ? { titol: x } : x));
  }
  if (fase === "SEGUIMENT" && !Array.isArray(o.verificacions) && Array.isArray(o.verificacionsCompromisos)) o.verificacions = o.verificacionsCompromisos;
  resolEvidencies(o, ctx, avisos, "");
  for (const [k, sch] of Object.entries(ITEMS[fase])) {
    if (Array.isArray(o[k])) o[k] = filtra(o[k] as unknown[], sch, k, avisos);
  }
  const r = esquemaDe(fase).safeParse(o);
  if (!r.success) return { ok: false, errors: errorsValidacio(r.error), avisos };
  return { ok: true, data: r.data as never, avisos: avisos.slice(0, 100) };
}

// ─── Validació de referències ─────────────────────────────────────────────────

export interface RefsConegudes {
  grups: Set<string>;
  persones?: Set<string>;
  punts?: Set<string>;
  segments?: Set<string>;
  fonts?: Set<string>;
  sessions?: Set<string>;
  compromisos?: Set<string>;
  /** Accepta qualsevol «nom:<clau>» (fora del dossier d'una sessió no se'n coneix la llista) */
  personesNomLliures?: boolean;
}

/**
 * Referències (grups, persones, punts, intervencions, fonts, sessions,
 * compromisos) que no existeixen al dossier o a l'espai. No bloqueja: són
 * avisos per a qui revisa la proposta.
 */
export function refsDesconegudes(contingut: unknown, c: RefsConegudes): string[] {
  const avisos = new Set<string>();
  const comprova = (conj: Set<string> | undefined, v: string, etiqueta: string) => {
    if (conj && !conj.has(v)) avisos.add(`${etiqueta} desconegut: ${v}`);
  };
  const visita = (v: unknown, clau: string) => {
    if (Array.isArray(v)) {
      if (clau === "grupCodis") v.forEach((x) => typeof x === "string" && comprova(c.grups, x, "Grup"));
      else if (clau === "sessioIds") v.forEach((x) => typeof x === "string" && comprova(c.sessions, x, "Sessió"));
      else v.forEach((x) => visita(x, clau));
      return;
    }
    if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (k === "vots" && x && typeof x === "object" && !Array.isArray(x)) Object.keys(x).forEach((g) => comprova(c.grups, g, "Grup"));
        visita(x, k);
      }
      return;
    }
    if (typeof v !== "string" || !v) return;
    if (/^(grupCodi|deGrupCodi|grupDominant)$/.test(clau)) comprova(c.grups, v, "Grup");
    else if (/^(personaId|dePersonaId|contraPersonaId)$/.test(clau)) {
      if (!(c.personesNomLliures && v.startsWith("nom:"))) comprova(c.persones, v, "Persona");
    }
    else if (clau === "puntId") comprova(c.punts, v, "Punt");
    else if (clau === "seg") comprova(c.segments, v, "Intervenció");
    else if (clau === "font") comprova(c.fonts, v, "Font de vídeo");
    else if (clau === "sessioId") comprova(c.sessions, v, "Sessió");
    else if (clau === "compromisId") comprova(c.compromisos, v, "Compromís");
  };
  visita(contingut, "");
  return Array.from(avisos).slice(0, 100);
}

// ─── Enllaços al visor ────────────────────────────────────────────────────────

/** Ruta (relativa a l'espai) de la sessió: Ple → /plens/{id}; resta → /comissions/{organ}/{id} */
export function rutaSessioRel(s: { id: string; organCodi: string }): string {
  return s.organCodi === "46" ? `/plens/${s.id}` : `/comissions/${s.organCodi}/${s.id}`;
}

/** Enllaç profund al moment exacte del visor: ?t=<segons>&v=<font>. */
export function enllacMoment(basePath: string, s: { id: string; organCodi: string }, e: { t?: number | null; font?: string | null } | null | undefined): string {
  const base = `${basePath}${rutaSessioRel(s)}`;
  if (!e || typeof e.t !== "number") return base;
  const q = new URLSearchParams({ t: String(Math.floor(e.t)) });
  if (e.font) q.set("v", e.font);
  return `${base}?${q.toString()}`;
}

/** «1:02:03» / «12:05» */
export function formatSegons(t: number): string {
  const s = Math.max(0, Math.floor(t));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

// ─── Compromisos: verificacions ───────────────────────────────────────────────

export interface EntradaSeguiment {
  data: string;
  estat: EstatCompromis;
  nota: string;
  sessioId?: string | null;
  t?: number | null;
  font?: string | null;
  cita?: string | null;
  origen: "IA" | "MANUAL";
  autor?: string | null;
  propostaId?: string | null;
  fase?: FaseAnalisi | null;
}

export type AccioVerificacio = "APLICA" | "NOMES_HISTORIAL" | "OMET";

/**
 * Què fer amb una verificació IA: OMET si la darrera entrada ja diu el mateix;
 * NOMES_HISTORIAL si una persona l'ha actualitzat després que arribés la
 * proposta (mana la persona); si no, APLICA.
 */
export function decidirVerificacio(
  compromis: { estat: string; seguiment: unknown },
  v: Pick<Verificacio, "estat" | "sessioId" | "t">,
  propostaCreatedAt: Date | string
): { accio: AccioVerificacio; conflicteManual: boolean } {
  const hist = Array.isArray(compromis.seguiment) ? (compromis.seguiment as Partial<EntradaSeguiment>[]) : [];
  const darrera = hist[hist.length - 1];
  if (darrera && darrera.estat === v.estat && (darrera.sessioId ?? null) === (v.sessioId ?? null) && (darrera.t ?? null) === (v.t ?? null)) {
    return { accio: "OMET", conflicteManual: false };
  }
  const creada = new Date(propostaCreatedAt).getTime();
  if (darrera?.origen === "MANUAL" && darrera.data && new Date(darrera.data).getTime() > creada && compromis.estat !== v.estat) {
    return { accio: "NOMES_HISTORIAL", conflicteManual: true };
  }
  return { accio: "APLICA", conflicteManual: false };
}

/** Normalitza un text per detectar compromisos duplicats d'una mateixa sessió. */
export function textNorm(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Recompte d'elements d'un contingut (targetes de la quarantena). */
export function recompteContingut(fase: FaseAnalisi, c: unknown): Record<string, number> {
  if (!c || typeof c !== "object") return {};
  const o = c as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(o)
      .filter((k) => Array.isArray(o[k]) && k !== "sessioIds" && k !== "limitacions")
      .map((k) => [k, (o[k] as unknown[]).length])
      .filter(([, v]) => (v as number) > 0)
      .concat(fase === "MULTI" && Array.isArray(o.sessioIds) ? [["sessions", (o.sessioIds as unknown[]).length]] : [])
  );
}

// ─── Mètriques calculades per Clio ────────────────────────────────────────────

export interface MetriquesSessio {
  /** Segons de paraula totals amb orador */
  total: number;
  perGrup: Array<{ grupCodi: string; nom: string; segons: number; intervencions: number }>;
  perPersona: Array<{ personaId: string; nom: string; grupCodi: string | null; rol: string; segons: number; intervencions: number }>;
  /** Segons del Govern (consellers, president) */
  govern: number;
  presidencia: number;
}

// ─── Contracte de l'API (UI) ──────────────────────────────────────────────────

/**
 * GET  /api/parlament/espais/{slug}/analisi-ia                       resum (feines, configuració, propostes pendents)
 * POST /api/parlament/espais/{slug}/analisi-ia   { accio: "lot", ambit } | { accio: "multi" } | { accio: "seguiment" }
 *                                                { accio: "cancella", ambit?, feinaId? } | { accio: "config", auto?, maxDia? }
 * GET  /api/parlament/espais/{slug}/analisi-ia/propostes?estat=&fase=&sessioId=      → { items: PropostaResum[] }
 * GET  /api/parlament/espais/{slug}/analisi-ia/propostes/{id}                        → PropostaDetall
 * POST /api/parlament/espais/{slug}/analisi-ia/propostes/{id} { accio: "acceptar" | "rebutjar", motiu? }
 * PATCH /api/parlament/espais/{slug}/analisi-ia/propostes/{id} { contingut }  (edita una proposta PENDENT)
 * GET  /api/parlament/espais/{slug}/analisi-ia/compromisos?estat=&sessioId=          → { items: Compromis[] }
 * PATCH /api/parlament/espais/{slug}/analisi-ia/compromisos/{id} { estat?, nota?, dataPrevista? }
 * GET  /api/parlament/espais/{slug}/analisi-ia/multi                                 → MultiResponse
 * GET  /api/parlament/espais/{slug}/sessions/{id}/analisi-ia                         → AnalisiSessioResponse
 * POST /api/parlament/espais/{slug}/sessions/{id}/analisi-ia { accio: "analitza" | "refes" | "cancella" }
 */
export interface PropostaResum {
  id: string;
  fase: FaseAnalisi;
  estat: EstatProposta;
  origen: OrigenProposta;
  sessioId: string | null;
  sessio: { id: string; organCodi: string; organNom: string; numSessio: string | null; data: string } | null;
  model: string | null;
  font: string | null;
  notes: string | null;
  avisos: string[];
  autorId: string | null;
  revisatPerId: string | null;
  revisatAt: string | null;
  motiuRebuig: string | null;
  createdAt: string;
  recompte: Record<string, number>;
}

export interface CompromisAfectat {
  id: string;
  numero: number;
  text: string;
  estatActual: EstatCompromis;
  estatNou: EstatCompromis;
  conflicteManual: boolean;
  accio: AccioVerificacio;
}

export interface PropostaDetall extends PropostaResum {
  contingut: AnalisiSessio | AnalisiMulti | Seguiment;
  calculat: MetriquesSessio | Record<string, unknown> | null;
  compromisosAfectats?: CompromisAfectat[];
}

export interface Compromis {
  id: string;
  numero: number;
  sessioId: string;
  sessio: { id: string; organCodi: string; organNom: string; numSessio: string | null; data: string };
  text: string;
  autorNom: string | null;
  diputatCodi: string | null;
  carrec: string | null;
  departament: string | null;
  grupCodi: string | null;
  tema: string | null;
  tipus: (typeof TIPUS_COMPROMIS)[number];
  termini: string | null;
  dataPrevista: string | null;
  inici: number | null;
  fontId: string | null;
  cita: string | null;
  estat: EstatCompromis;
  seguiment: EntradaSeguiment[];
  createdAt: string;
}

export interface FeinaDTO {
  id: string;
  fase: FaseAnalisi;
  sessioId: string | null;
  ambit: string | null;
  estat: string;
  origen: string;
  progres: number;
  pas: string | null;
  error: string | null;
  model: string | null;
  propostaId: string | null;
  createdAt: string;
  iniciatAt: string | null;
  acabatAt: string | null;
}

export interface ConfigAnalisi {
  auto: { ple: boolean; comissions: boolean };
  /** Màxim d'anàlisis (crides de sessió) cada 24 h a l'espai */
  maxDia: number;
}

export interface AnalisiSessioResponse {
  /** Anàlisi vigent (acceptada) i la proposta d'on surt */
  vigent: { propostaId: string; analisi: AnalisiSessio; acceptadaAt: string | null; model: string | null; font: string | null; calculat: MetriquesSessio | null } | null;
  /** Propostes pendents de revisar d'aquesta sessió */
  pendents: PropostaResum[];
  feina: FeinaDTO | null;
  compromisos: Compromis[];
  grups: Array<{ codi: string; nom: string; sigles: string | null; color: string | null; propi: boolean }>;
  persones: Record<string, string>;
  potAnalitzar: boolean;
  /** Proveïdor d'IA efectiu (null: cap configurat) */
  model: string | null;
  /** Motiu pel qual encara no es pot analitzar (sense transcripció...) */
  motiu: string | null;
}

export interface MultiResponse {
  vigent: { propostaId: string; analisi: AnalisiMulti; acceptadaAt: string | null; model: string | null } | null;
  calcul: import("./parlament-plens-multi-calc").CalculMulti;
  sessionsAnalitzades: number;
  sessionsNoIncloses: Array<{ id: string; organNom: string; numSessio: string | null; data: string }>;
}

// ─── Etiquetes ────────────────────────────────────────────────────────────────

export const ESTAT_COMPROMIS_LABEL: Record<EstatCompromis, string> = {
  PENDENT_VERIFICACIO: "Pendent de verificació",
  EN_CURS: "En curs",
  COMPLERT: "Complert",
  PARCIAL: "Complert parcialment",
  INCOMPLERT: "Incomplert",
  DESCARTAT: "Descartat",
};
export const SENTIT_LABEL: Record<SentitVot, string> = { FAVOR: "A favor", CONTRA: "En contra", ABSTENCIO: "Abstenció", NO_VOTA: "No vota", DIVIDIT: "Vot dividit" };
export const RESULTAT_LABEL: Record<string, string> = {
  APROVAT: "Aprovat", REBUTJAT: "Rebutjat", SUBSTANCIAT: "Substanciat", RETIRAT: "Retirat", DECAIGUT: "Decaigut", POSPOSAT: "Posposat", ALTRE: "Altre",
};
export const POSTURA_LABEL: Record<string, string> = { DEFENSA: "Defensa", CRITICA: "Critica", QUESTIONA: "Qüestiona", NEUTRAL: "Neutral" };
export const TIPUS_ATAC_LABEL: Record<string, string> = { ATAC: "Atac", ALLUSIO: "Al·lusió", RETRET: "Retret", DESQUALIFICACIO: "Desqualificació", ELOGI: "Elogi" };
export const TIPUS_OPORTUNITAT_LABEL: Record<string, string> = {
  PREGUNTA_ORAL: "Pregunta oral", PREGUNTA_ESCRITA: "Pregunta per escrit", INTERPELLACIO: "Interpel·lació", MOCIO: "Moció",
  PROPOSTA_RESOLUCIO: "Proposta de resolució", SOLLICITUD_INFORMACIO: "Sol·licitud d'informació", SOLLICITUD_COMPAREIXENCA: "Sol·licitud de compareixença",
  ESMENA: "Esmena", NOTA_PREMSA: "Nota de premsa", XARXES: "Xarxes", ALTRE: "Altra acció",
};
export const TIPUS_COMPROMIS_LABEL: Record<string, string> = {
  TEMPORAL: "Amb termini", PRESSUPOSTARI: "Pressupostari", NORMATIU: "Normatiu", INVERSIO: "Inversió", SERVEI: "Servei", ANUNCI: "Anunci", ALTRE: "Altre",
};
export const PRIORITAT_LABEL: Record<Prioritat, string> = { ALT: "Alta", MITJA: "Mitjana", BAIX: "Baixa" };
export const TO_LABEL: Record<string, string> = { CONSTRUCTIU: "Constructiu", CRITIC: "Crític", BELLIGERANT: "Bel·ligerant", CONCILIADOR: "Conciliador", NEUTRAL: "Neutral" };
