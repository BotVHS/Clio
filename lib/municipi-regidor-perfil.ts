/**
 * Anàlisi de perfil i personalitat política d'un regidor/a amb IA — part pura
 * (client + servidor): contracte de l'API, esquema de la resposta del model,
 * normalització tolerant, construcció del context (amb pressupost de
 * caràcters i mostreig de la transcripció) i comparació entre versions.
 *
 * Només els administradors del municipi la poden llançar; la poden consultar
 * els administradors i els rols amb el permís `plens.personalitat` (VIEW).
 *
 * Flux (lib/municipi-regidor-perfil-server.ts): l'administrador llança
 * l'anàlisi → MunicipiRegidorPerfil PENDENT → PROCESSANT (crida al model propi
 * de RunPod amb `decretsLLM`, en segon pla) → COMPLETAT | ERROR. La UI en fa
 * el seguiment amb sondeig. Cada anàlisi es conserva (historial i diferències).
 *
 * És una ESTIMACIÓ de la IA sobre el comportament polític PÚBLIC observat als
 * plens i als documents adjunts: no és cap diagnòstic psicològic.
 *
 * API:
 *   GET    /api/municipi/{slug}/plens/regidors/{id}/perfil            → PerfilsResponse   (plens.personalitat VIEW o administrador)
 *   POST   /api/municipi/{slug}/plens/regidors/{id}/perfil            → PerfilDto (202)    (només administrador)
 *   GET    /api/municipi/{slug}/plens/regidors/{id}/documents         → DocumentsResponse (plens VIEW)
 *   POST   /api/municipi/{slug}/plens/regidors/{id}/documents         multipart (fitxers[], tipus, data, notes) o JSON DocumentEnllacInput → { documents: DocumentRegidor[] }  (administrador)
 *   GET    /api/municipi/{slug}/plens/regidors/{id}/documents/{docId} → fitxer (descàrrega; ?inline=1 per als PDF) (plens VIEW)
 *   DELETE /api/municipi/{slug}/plens/regidors/{id}/documents/{docId} → { ok }  (administrador)
 *
 * Tests a __tests__/municipi-regidor-perfil.test.ts.
 */

import { z } from "zod";

// ─── Documents adjunts ────────────────────────────────────────────────────────

export const TIPUS_DOCUMENT_REGIDOR = ["CURRICULUM", "NOTICIA", "ENTREVISTA", "XARXES", "DECLARACIO", "ALTRE"] as const;
export type TipusDocumentRegidor = (typeof TIPUS_DOCUMENT_REGIDOR)[number];

export const TIPUS_DOCUMENT_REGIDOR_LABEL: Record<TipusDocumentRegidor, string> = {
  CURRICULUM: "Currículum",
  NOTICIA: "Notícia",
  ENTREVISTA: "Entrevista",
  XARXES: "Xarxes socials",
  DECLARACIO: "Declaració",
  ALTRE: "Altre",
};

export function esTipusDocumentRegidor(v: unknown): v is TipusDocumentRegidor {
  return typeof v === "string" && (TIPUS_DOCUMENT_REGIDOR as readonly string[]).includes(v);
}

/** Màxim de documents per regidor i de caràcters d'un text enganxat. */
export const MAX_DOCUMENTS_REGIDOR = 60;
export const MAX_TEXT_ENGANXAT = 200_000;

export interface DocumentRegidor {
  id: string;
  tipus: TipusDocumentRegidor;
  nom: string;
  url: string | null;
  mimeType: string | null;
  mida: number | null;
  /** Té fitxer descarregable */
  teFitxer: boolean;
  caracters: number;
  /** YYYY-MM-DD */
  data: string | null;
  notes: string | null;
  autorNom: string | null;
  createdAt: string;
}

export interface DocumentsResponse {
  documents: DocumentRegidor[];
  /** L'usuari pot adjuntar i esborrar documents (administrador del municipi) */
  admin: boolean;
}

const dataDia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data no vàlida (AAAA-MM-DD)");

/** Cos JSON per afegir un enllaç i/o un text enganxat (p. ex. una notícia). */
export const documentEnllacSchema = z
  .object({
    tipus: z.enum(TIPUS_DOCUMENT_REGIDOR).default("NOTICIA"),
    nom: z.string().trim().max(200).optional(),
    url: z
      .string()
      .trim()
      .max(1000)
      .refine((v) => !v || /^https?:\/\//i.test(v), "L'enllaç ha de començar per http:// o https://")
      .optional(),
    text: z.string().max(MAX_TEXT_ENGANXAT, "El text és massa llarg").optional(),
    data: dataDia.nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .refine((d) => !!(d.url?.trim() || d.text?.trim()), "Cal un enllaç o un text");

export type DocumentEnllacInput = z.input<typeof documentEnllacSchema>;

/** Nom per defecte d'un enllaç: el domini i el camí. */
export function nomDeUrl(url: string): string {
  try {
    const u = new URL(url);
    const cami = u.pathname.replace(/\/+$/, "");
    return `${u.hostname.replace(/^www\./, "")}${cami.length > 1 ? cami : ""}`.slice(0, 200);
  } catch {
    return url.slice(0, 200);
  }
}

// ─── Estats i dimensions ──────────────────────────────────────────────────────

export const ESTAT_PERFIL = ["PENDENT", "PROCESSANT", "COMPLETAT", "ERROR"] as const;
export type EstatPerfil = (typeof ESTAT_PERFIL)[number];

export const ESTAT_PERFIL_LABEL: Record<EstatPerfil, string> = {
  PENDENT: "A la cua",
  PROCESSANT: "Analitzant",
  COMPLETAT: "Completada",
  ERROR: "Error",
};

export const BIG_FIVE = ["obertura", "responsabilitat", "extraversio", "amabilitat", "estabilitat"] as const;
export type TretBigFive = (typeof BIG_FIVE)[number];
export const BIG_FIVE_LABEL: Record<TretBigFive, string> = {
  obertura: "Obertura",
  responsabilitat: "Responsabilitat",
  extraversio: "Extraversió",
  amabilitat: "Amabilitat",
  estabilitat: "Estabilitat emocional",
};
export const BIG_FIVE_DESC: Record<TretBigFive, string> = {
  obertura: "Receptivitat a idees noves, flexibilitat de plantejaments",
  responsabilitat: "Rigor, preparació, seguiment dels compromisos",
  extraversio: "Protagonisme, energia i iniciativa en el debat",
  amabilitat: "Cordialitat, cooperació i to amb els altres",
  estabilitat: "Serenor sota pressió, control de les reaccions",
};

export const ESTIL_COMUNICATIU = ["assertivitat", "agressivitat", "empatia", "formalitat", "usDades", "ironia", "emocionalitat"] as const;
export type DimEstil = (typeof ESTIL_COMUNICATIU)[number];
export const ESTIL_LABEL: Record<DimEstil, string> = {
  assertivitat: "Assertivitat",
  agressivitat: "Agressivitat",
  empatia: "Empatia",
  formalitat: "Formalitat",
  usDades: "Ús de dades",
  ironia: "Ironia",
  emocionalitat: "Emocionalitat",
};

export const ESTIL_DEBAT = ["atac", "defensa", "proposta", "evasio"] as const;
export type DimDebat = (typeof ESTIL_DEBAT)[number];
export const DEBAT_LABEL: Record<DimDebat, string> = { atac: "Atac", defensa: "Defensa", proposta: "Proposta", evasio: "Evasió" };
export const DEBAT_COLOR: Record<DimDebat, string> = { atac: "#dc2626", defensa: "#0f4c81", proposta: "#059669", evasio: "#94a3b8" };

/** Eixos ideològics: −100 (extrem esquerre) … 100 (extrem dret). */
export const EIXOS = [
  { clau: "esquerraDreta", min: "Esquerra", max: "Dreta" },
  { clau: "progressistaConservador", min: "Progressista", max: "Conservador" },
  { clau: "municipalismeCentralisme", min: "Municipalisme", max: "Centralisme" },
  { clau: "publicPrivat", min: "Gestió pública", max: "Gestió privada" },
  { clau: "pragmatismeIdeologia", min: "Pragmatisme", max: "Ideologia" },
] as const;
export type ClauEix = (typeof EIXOS)[number]["clau"];

export const TIPUS_RELACIO = ["ALIAT", "ADVERSARI", "AMBIVALENT"] as const;
export type TipusRelacio = (typeof TIPUS_RELACIO)[number];
export const TIPUS_RELACIO_LABEL: Record<TipusRelacio, string> = { ALIAT: "Aliat/da", ADVERSARI: "Adversari/ària", AMBIVALENT: "Ambivalent" };

export const PRIORITATS = ["ALTA", "MITJANA", "BAIXA"] as const;
export type Prioritat = (typeof PRIORITATS)[number];
export const PRIORITAT_LABEL: Record<Prioritat, string> = { ALTA: "Prioritat alta", MITJANA: "Prioritat mitjana", BAIXA: "Prioritat baixa" };

export const IMPACTES = ["ALT", "MITJA", "BAIX"] as const;
export type Impacte = (typeof IMPACTES)[number];
export const IMPACTE_LABEL: Record<Impacte, string> = { ALT: "Impacte alt", MITJA: "Impacte mitjà", BAIX: "Impacte baix" };

export const TERMINIS = ["CURT", "MITJA", "LLARG"] as const;
export type Termini = (typeof TERMINIS)[number];
export const TERMINI_LABEL: Record<Termini, string> = { CURT: "Curt termini", MITJA: "Mitjà termini", LLARG: "Llarg termini" };

/** Àmbits de les accions del pla d'excel·lència */
export const AMBITS_ACCIO = ["PREPARACIO", "ORATORIA", "FISCALITZACIO", "PROPOSTA", "NEGOCIACIO", "COMUNICACIO", "TERRITORI", "EQUIP"] as const;
export type AmbitAccio = (typeof AMBITS_ACCIO)[number];
export const AMBIT_ACCIO_LABEL: Record<AmbitAccio, string> = {
  PREPARACIO: "Preparació", ORATORIA: "Oratòria", FISCALITZACIO: "Fiscalització", PROPOSTA: "Propostes",
  NEGOCIACIO: "Negociació", COMUNICACIO: "Comunicació", TERRITORI: "Territori", EQUIP: "Equip",
};

// ─── Esquema normalitzat ──────────────────────────────────────────────────────

const ref = z.object({ pleId: z.string().min(1), inici: z.number().min(0).nullable(), cita: z.string().nullable() });
export type RefPerfil = z.infer<typeof ref>;
const punt0100 = z.number().min(0).max(100);
const ambEvidencies = z.object({ text: z.string().min(1), evidencies: z.array(ref) });
/** Punt fort o feble detallat (perfils nous; els antics només tenen text i evidències) */
const puntDetallat = ambEvidencies.extend({
  titol: z.string().nullable().optional(),
  impacte: z.enum(IMPACTES).nullable().optional(),
  /** Fortalesa: com l'aprofita · Punt feble: on i quan es manifesta */
  context: z.string().nullable().optional(),
});
const aMillorarSchema = z.object({
  titol: z.string().min(1),
  diagnostic: z.string(),
  comMillorar: z.string(),
  prioritat: z.enum(PRIORITATS),
  evidencies: z.array(ref),
});
const accioPlaSchema = z.object({
  accio: z.string().min(1),
  detall: z.string(),
  ambit: z.enum(AMBITS_ACCIO),
  prioritat: z.enum(PRIORITATS),
  termini: z.enum(TERMINIS),
  indicador: z.string().nullable(),
});
const liniaAtacSchema = z.object({
  titol: z.string().min(1),
  argument: z.string(),
  quanUsar: z.string().nullable(),
  respostaPrevista: z.string().nullable(),
  riscos: z.string().nullable(),
  evidencies: z.array(ref),
});
const amenacaSchema = z.object({
  titol: z.string().min(1),
  comAtaca: z.string(),
  resposta: z.string(),
  prevencio: z.string().nullable(),
  evidencies: z.array(ref),
});
/** Objecte amb una clau per a cada element de `claus` (tipus complet, no parcial). */
function forma<K extends string, V extends z.ZodTypeAny>(claus: readonly K[], v: V) {
  return z.object(Object.fromEntries(claus.map((k) => [k, v])) as Record<K, V>);
}
const tretSchema = z.object({ valor: punt0100.nullable(), justificacio: z.string(), evidencies: z.array(ref) });

export const perfilIASchema = z.object({
  versio: z.literal(1),
  resum: z.string().min(1),
  /** 0-100 */
  confianca: punt0100,
  limitacions: z.array(z.string()),
  bigFive: forma(BIG_FIVE, tretSchema),
  estilComunicatiu: z.object({ valors: forma(ESTIL_COMUNICATIU, punt0100.nullable()), nota: z.string().nullable() }),
  /** Percentatges que sumen 100 (o tots null) */
  estilDebat: z.object({ valors: forma(ESTIL_DEBAT, punt0100.nullable()), nota: z.string().nullable() }),
  temes: z.array(z.object({ tema: z.string().min(1), pct: punt0100, postura: z.string().nullable() })),
  /** Només els eixos amb dades (clau de EIXOS) */
  ideologia: z.record(z.string(), z.object({ valor: z.number().min(-100).max(100).nullable(), confianca: punt0100, justificacio: z.string() })),
  fortaleses: z.array(puntDetallat),
  puntsFebles: z.array(puntDetallat),
  /** Àrees de millora amb el camí per millorar (perfils nous) */
  aMillorar: z.array(aMillorarSchema).optional(),
  /** Què hauria de fer per ser el millor regidor del ple (perfils nous) */
  plaExcellencia: z.object({ visio: z.string().nullable(), accions: z.array(accioPlaSchema) }).optional(),
  /** Com confrontar-lo dialècticament al ple (perfils nous) */
  estrategiaAtac: z.object({ enfoc: z.string().nullable(), linies: z.array(liniaAtacSchema), evitar: z.array(z.string()) }).optional(),
  /** Com defensar-se dels seus atacs (perfils nous) */
  estrategiaDefensa: z.object({ enfoc: z.string().nullable(), amenaces: z.array(amenacaSchema), principis: z.array(z.string()) }).optional(),
  patrons: z.object({
    contradiccions: z.array(ambEvidencies),
    temesIncomodes: z.array(ambEvidencies),
    reaccionsPressio: z.array(ambEvidencies),
  }),
  relacions: z.array(
    z.object({
      regidorId: z.string().nullable(),
      grupId: z.string().nullable(),
      nom: z.string().min(1),
      tipus: z.enum(TIPUS_RELACIO),
      intensitat: punt0100,
      nota: z.string().nullable(),
      evidencies: z.array(ref),
    })
  ),
  consistenciaDiscursVot: z.object({ valor: punt0100.nullable(), nota: z.string().nullable() }),
  predictibilitat: z.object({ valor: punt0100.nullable(), nota: z.string().nullable() }),
  recomanacions: z.object({ debatre: z.array(z.string()), negociar: z.array(z.string()) }),
  frases: z.array(z.object({ cita: z.string().min(1), context: z.string().nullable(), ref: ref.nullable() })),
});

export type PerfilIA = z.infer<typeof perfilIASchema>;
export type PuntPerfil = z.infer<typeof puntDetallat>;
export type AMillorar = z.infer<typeof aMillorarSchema>;
export type AccioPla = z.infer<typeof accioPlaSchema>;
export type LiniaAtac = z.infer<typeof liniaAtacSchema>;
export type AmenacaPerfil = z.infer<typeof amenacaSchema>;

/** Fonts que s'han enviat al model (MunicipiRegidorPerfil.fonts). */
export interface FontsPerfil {
  plens: number;
  plensAmbAnalisi: number;
  tornsTotals: number;
  tornsMostrejats: number;
  caractersTranscripcio: number;
  /** Elements de les anàlisis IA (posicions, preguntes, interaccions...) */
  elementsIA: number;
  /** Elements de la transversal (verificacions, contradiccions, cites...) */
  elementsTransversal: number;
  documents: number;
  caractersDocuments: number;
  caractersTotals: number;
  proveidor?: string | null;
  /** Avisos de la normalització (referències desconegudes...) */
  avisos?: string[];
  durada?: number | null;
  /** Edicions posteriors (MCP): qui, quan i quines seccions */
  edicions?: Array<{ at: string; autorId: string; model: string; seccions: string[] }>;
}

export interface PerfilDto {
  id: string;
  estat: EstatPerfil;
  contingut: PerfilIA | null;
  error: string | null;
  model: string | null;
  fonts: FontsPerfil | null;
  autorNom: string | null;
  createdAt: string;
  completatAt: string | null;
}

export interface PerfilsResponse {
  /** Més recent primer (màx. 20) */
  perfils: PerfilDto[];
  /** Pot llançar-ne una de nova */
  potAnalitzar: boolean;
  /** Hi ha model configurat (RunPod o proveïdor general) */
  disponible: boolean;
  model: string | null;
}

// ─── Normalització de la resposta del model ──────────────────────────────────

/** Context per resoldre els codis del prompt (P1 → pleId, R1 → regidorId). */
export interface CodisPerfil {
  plens: Record<string, string>;
  regidors: Record<string, { id: string; nom: string; grupId: string | null }>;
  grups?: Record<string, { id: string; nom: string }>;
}

function clamp(v: unknown, min: number, max: number): number | null {
  const n = typeof v === "string" ? Number(v.replace(",", ".").replace("%", "").trim()) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  return Math.round(Math.max(min, Math.min(max, n)));
}

function text(v: unknown, max = 2000): string {
  return typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "";
}

function textONull(v: unknown, max = 2000): string | null {
  return text(v, max) || null;
}

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function plega(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Accepta claus amb variants («estabilitatEmocional», «estabilitat_emocional»...). */
function camp(o: Record<string, unknown>, ...claus: string[]): unknown {
  for (const c of claus) if (c in o) return o[c];
  const plegades = new Map(Object.keys(o).map((k) => [plega(k), k]));
  for (const c of claus) {
    const k = plegades.get(plega(c));
    if (k) return o[k];
  }
  return undefined;
}

/**
 * Converteix la resposta del model (ja parsejada) en un PerfilIA vàlid: valors
 * fora de rang retallats, claus amb variants, codis de ple i regidor resolts,
 * referències desconegudes descartades (amb avís). null si no hi ha ni resum.
 */
export function normalitzaPerfil(raw: unknown, codis: CodisPerfil): { perfil: PerfilIA; avisos: string[] } | null {
  const o = obj(raw);
  const resum = text(camp(o, "resum", "summary"), 6000);
  if (!resum) return null;
  const avisos: string[] = [];
  const plensIds = new Set(Object.values(codis.plens));
  const plensPerCodi = new Map(Object.entries(codis.plens).map(([k, v]) => [k.toUpperCase(), v]));
  let desconegudes = 0;

  const aRef = (v: unknown): RefPerfil | null => {
    const r = obj(v);
    const brut = text(camp(r, "ple", "pleId", "p"), 80);
    const codi = brut.toUpperCase().replace(/\s+/g, "");
    const pleId = plensPerCodi.get(codi) ?? (plensIds.has(brut) ? brut : null);
    if (!pleId) {
      if (brut) desconegudes++;
      return null;
    }
    const t = camp(r, "t", "inici", "segon", "segons");
    const inici = clamp(t, 0, 24 * 3600);
    return { pleId, inici, cita: textONull(camp(r, "cita", "quote"), 600) };
  };
  const refs = (v: unknown, max = 6): RefPerfil[] => arr(v).map(aRef).filter((x): x is RefPerfil => !!x).slice(0, max);
  const ambEv = (v: unknown, max = 10) =>
    arr(v)
      .map((x) => (typeof x === "string" ? { text: x.trim().slice(0, 1200), evidencies: [] } : { text: text(camp(obj(x), "text", "descripcio", "punt"), 1200), evidencies: refs(camp(obj(x), "evidencies", "refs", "evidencia")) }))
      .filter((x) => x.text)
      .slice(0, max);
  const enumDe = <T extends string>(v: unknown, valors: readonly T[], perDefecte: T): T => {
    const b = plega(text(v, 40)).toUpperCase();
    return valors.find((x) => plega(x).toUpperCase() === b) ?? valors.find((x) => b && plega(x).toUpperCase().startsWith(b.slice(0, 4))) ?? perDefecte;
  };
  const enumONull = <T extends string>(v: unknown, valors: readonly T[]): T | null => (text(v, 40) ? enumDe(v, valors, valors[1] ?? valors[0]) : null);
  const punts = (v: unknown, max = 10): PuntPerfil[] =>
    arr(v)
      .map((x) => {
        if (typeof x === "string") return { text: x.trim().slice(0, 1500), evidencies: [], titol: null, impacte: null, context: null };
        const r = obj(x);
        return {
          text: text(camp(r, "text", "descripcio", "punt", "explicacio"), 1500),
          evidencies: refs(camp(r, "evidencies", "refs", "evidencia")),
          titol: textONull(camp(r, "titol", "nom"), 160),
          impacte: enumONull(camp(r, "impacte", "pes"), IMPACTES),
          context: textONull(camp(r, "context", "comAprofitar", "onEsManifesta", "quan"), 1000),
        };
      })
      .filter((x) => x.text)
      .slice(0, max)
      .sort((a, b) => (a.impacte ? IMPACTES.indexOf(a.impacte) : IMPACTES.length) - (b.impacte ? IMPACTES.indexOf(b.impacte) : IMPACTES.length));
  const llistaText = (v: unknown, max = 10) => arr(v).map((x) => (typeof x === "string" ? x.trim().slice(0, 800) : text(camp(obj(x), "text"), 800))).filter(Boolean).slice(0, max);

  // Big Five
  const bf = obj(camp(o, "bigFive", "big5", "trets"));
  const alies: Record<TretBigFive, string[]> = {
    obertura: ["obertura", "openness", "oberturaExperiencia"],
    responsabilitat: ["responsabilitat", "conscientiousness", "consciencia"],
    extraversio: ["extraversio", "extraversion"],
    amabilitat: ["amabilitat", "agreeableness", "cordialitat"],
    estabilitat: ["estabilitat", "estabilitatEmocional", "emotionalStability", "neuroticisme"],
  };
  const bigFive = {} as PerfilIA["bigFive"];
  for (const k of BIG_FIVE) {
    const brut = camp(bf, ...alies[k]);
    const t = typeof brut === "number" || typeof brut === "string" ? { valor: brut } : obj(brut);
    let valor = clamp(camp(t, "valor", "puntuacio", "score"), 0, 100);
    // Si el model dona neuroticisme, s'inverteix
    if (k === "estabilitat" && valor != null && !camp(bf, "estabilitat", "estabilitatEmocional", "emotionalStability") && camp(bf, "neuroticisme") !== undefined) valor = 100 - valor;
    bigFive[k] = { valor, justificacio: text(camp(t, "justificacio", "nota", "explicacio"), 1500), evidencies: refs(camp(t, "evidencies", "refs")) };
  }

  // Estil comunicatiu
  const ec = obj(camp(o, "estilComunicatiu", "comunicacio"));
  const ecVals = obj(camp(ec, "valors")) ;
  const fontEc = Object.keys(ecVals).length ? ecVals : ec;
  const estilValors = {} as Record<DimEstil, number | null>;
  for (const k of ESTIL_COMUNICATIU) estilValors[k] = clamp(camp(fontEc, k, k === "usDades" ? "dades" : k), 0, 100);

  // Estil de debat (percentatges que sumen 100)
  const ed = obj(camp(o, "estilDebat", "debat"));
  const edVals = obj(camp(ed, "valors"));
  const fontEd = Object.keys(edVals).length ? edVals : ed;
  const debatBrut = {} as Record<DimDebat, number | null>;
  for (const k of ESTIL_DEBAT) debatBrut[k] = clamp(camp(fontEd, k, k === "evasio" ? "evasiva" : k), 0, 100);
  const sumaDebat = ESTIL_DEBAT.reduce((a, k) => a + (debatBrut[k] ?? 0), 0);
  const debatValors = {} as Record<DimDebat, number | null>;
  if (sumaDebat > 0) {
    let resta = 100;
    ESTIL_DEBAT.forEach((k, i) => {
      const v = i === ESTIL_DEBAT.length - 1 ? resta : Math.round(((debatBrut[k] ?? 0) / sumaDebat) * 100);
      debatValors[k] = Math.max(0, v);
      resta -= v;
    });
  } else for (const k of ESTIL_DEBAT) debatValors[k] = null;

  // Temes (pct normalitzat a 100 si en sumen més)
  let temes = arr(camp(o, "temes", "temesDominants"))
    .map((t) => {
      const x = obj(t);
      return { tema: text(camp(x, "tema", "nom"), 200), pct: clamp(camp(x, "pct", "percentatge", "pes"), 0, 100) ?? 0, postura: textONull(camp(x, "postura", "nota"), 600) };
    })
    .filter((t) => t.tema)
    .slice(0, 12);
  const sumaTemes = temes.reduce((a, t) => a + t.pct, 0);
  if (sumaTemes > 100) temes = temes.map((t) => ({ ...t, pct: Math.round((t.pct / sumaTemes) * 100) }));
  temes.sort((a, b) => b.pct - a.pct);

  // Ideologia
  const id = obj(camp(o, "ideologia", "eixos"));
  const ideologia: PerfilIA["ideologia"] = {};
  for (const e of EIXOS) {
    const t = obj(camp(id, e.clau));
    if (!Object.keys(t).length) continue;
    ideologia[e.clau] = {
      valor: clamp(camp(t, "valor", "posicio"), -100, 100),
      confianca: clamp(camp(t, "confianca", "confiança"), 0, 100) ?? 0,
      justificacio: text(camp(t, "justificacio", "nota"), 1200),
    };
  }

  // Relacions
  const regPerCodi = new Map(Object.entries(codis.regidors).map(([k, v]) => [k.toUpperCase(), v]));
  const regPerNom = new Map(Object.values(codis.regidors).map((v) => [plega(v.nom), v]));
  const grupPerCodi = new Map(Object.entries(codis.grups ?? {}).map(([k, v]) => [k.toUpperCase(), v]));
  const grupPerNom = new Map(Object.values(codis.grups ?? {}).map((v) => [plega(v.nom), v]));
  const relacions: PerfilIA["relacions"] = [];
  for (const x of arr(camp(o, "relacions"))) {
    const r = obj(x);
    const qui = text(camp(r, "regidor", "qui", "nom", "grup"), 200);
    if (!qui) continue;
    const reg = regPerCodi.get(qui.toUpperCase()) ?? regPerNom.get(plega(qui));
    const grup = reg ? null : grupPerCodi.get(qui.toUpperCase()) ?? grupPerNom.get(plega(qui));
    const tipusBrut = text(camp(r, "tipus"), 30).toUpperCase();
    const tipus = (TIPUS_RELACIO as readonly string[]).includes(tipusBrut) ? (tipusBrut as TipusRelacio) : tipusBrut.startsWith("ALIA") ? "ALIAT" : tipusBrut.startsWith("ADVERS") ? "ADVERSARI" : "AMBIVALENT";
    relacions.push({
      regidorId: reg?.id ?? null,
      grupId: reg?.grupId ?? grup?.id ?? null,
      nom: reg?.nom ?? grup?.nom ?? qui.replace(/^R\d+\s*[·:-]?\s*/i, "") ?? qui,
      tipus,
      intensitat: clamp(camp(r, "intensitat", "forca"), 0, 100) ?? 50,
      nota: textONull(camp(r, "nota", "descripcio"), 800),
      evidencies: refs(camp(r, "evidencies", "refs"), 4),
    });
  }
  relacions.sort((a, b) => b.intensitat - a.intensitat);

  const valorNota = (v: unknown) => {
    const t = typeof v === "number" || typeof v === "string" ? { valor: v } : obj(v);
    return { valor: clamp(camp(t, "valor", "pct"), 0, 100), nota: textONull(camp(t, "nota", "justificacio"), 1200) };
  };

  const aMillorar: AMillorar[] = arr(camp(o, "aMillorar", "areesMillora", "millores"))
    .map((x) => {
      const r = obj(x);
      return {
        titol: text(camp(r, "titol", "area", "nom"), 160),
        diagnostic: text(camp(r, "diagnostic", "text", "descripcio"), 1500),
        comMillorar: text(camp(r, "comMillorar", "recomanacio", "accio"), 1500),
        prioritat: enumDe(camp(r, "prioritat"), PRIORITATS, "MITJANA"),
        evidencies: refs(camp(r, "evidencies", "refs")),
      };
    })
    .filter((x) => x.titol)
    .slice(0, 10);

  const pla = obj(camp(o, "plaExcellencia", "pla", "planExcellencia", "millorRegidor"));
  const accions: AccioPla[] = arr(camp(pla, "accions"))
    .map((x) => {
      const r = obj(x);
      return {
        accio: text(camp(r, "accio", "titol"), 240),
        detall: text(camp(r, "detall", "descripcio", "com"), 1500),
        ambit: enumDe(camp(r, "ambit"), AMBITS_ACCIO, "PREPARACIO"),
        prioritat: enumDe(camp(r, "prioritat"), PRIORITATS, "MITJANA"),
        termini: enumDe(camp(r, "termini"), TERMINIS, "MITJA"),
        indicador: textONull(camp(r, "indicador", "comMesurar"), 600),
      };
    })
    .filter((x) => x.accio)
    .slice(0, 12);
  const ordrePrioritat = (p: Prioritat) => PRIORITATS.indexOf(p);
  accions.sort((a, b) => ordrePrioritat(a.prioritat) - ordrePrioritat(b.prioritat));
  aMillorar.sort((a, b) => ordrePrioritat(a.prioritat) - ordrePrioritat(b.prioritat));

  const at = obj(camp(o, "estrategiaAtac", "comAtacar", "atac"));
  const linies: LiniaAtac[] = arr(camp(at, "linies", "tactiques"))
    .map((x) => {
      const r = obj(x);
      return {
        titol: text(camp(r, "titol", "tactica", "nom"), 200),
        argument: text(camp(r, "argument", "descripcio", "text"), 1800),
        quanUsar: textONull(camp(r, "quanUsar", "moment", "quan"), 800),
        respostaPrevista: textONull(camp(r, "respostaPrevista", "comRespondra", "reaccio"), 800),
        riscos: textONull(camp(r, "riscos", "risc"), 800),
        evidencies: refs(camp(r, "evidencies", "refs")),
      };
    })
    .filter((x) => x.titol)
    .slice(0, 10);

  const df = obj(camp(o, "estrategiaDefensa", "comDefensarse", "defensa"));
  const amenaces: AmenacaPerfil[] = arr(camp(df, "amenaces", "atacs"))
    .map((x) => {
      const r = obj(x);
      return {
        titol: text(camp(r, "titol", "nom"), 200),
        comAtaca: text(camp(r, "comAtaca", "atac", "descripcio"), 1500),
        resposta: text(camp(r, "resposta", "comRespondre"), 1800),
        prevencio: textONull(camp(r, "prevencio", "comPrevenir"), 800),
        evidencies: refs(camp(r, "evidencies", "refs")),
      };
    })
    .filter((x) => x.titol)
    .slice(0, 10);

  const pa = obj(camp(o, "patrons"));
  const rec = obj(camp(o, "recomanacions"));
  const frases = arr(camp(o, "frases", "frasesRepresentatives"))
    .map((f) => {
      const x = obj(f);
      const r = aRef(x) ?? aRef(camp(x, "ref"));
      return { cita: text(camp(x, "cita", "frase", "text"), 600), context: textONull(camp(x, "context", "nota"), 600), ref: r };
    })
    .filter((f) => f.cita)
    .slice(0, 12);

  const perfil: PerfilIA = {
    versio: 1,
    resum,
    confianca: clamp(camp(o, "confianca", "confiança", "confiancaGlobal"), 0, 100) ?? 50,
    limitacions: llistaText(camp(o, "limitacions"), 12),
    bigFive,
    estilComunicatiu: { valors: estilValors, nota: textONull(camp(ec, "nota"), 1500) },
    estilDebat: { valors: debatValors, nota: textONull(camp(ed, "nota"), 1500) },
    temes,
    ideologia,
    fortaleses: punts(camp(o, "fortaleses", "puntsForts")),
    puntsFebles: punts(camp(o, "puntsFebles", "debilitats")),
    aMillorar,
    plaExcellencia: { visio: textONull(camp(pla, "visio", "resum"), 1500), accions },
    estrategiaAtac: { enfoc: textONull(camp(at, "enfoc", "resum"), 1500), linies, evitar: llistaText(camp(at, "evitar", "limits"), 8) },
    estrategiaDefensa: { enfoc: textONull(camp(df, "enfoc", "resum"), 1500), amenaces, principis: llistaText(camp(df, "principis", "regles"), 8) },
    patrons: {
      contradiccions: ambEv(camp(pa, "contradiccions", "contradiccionsRecurrents")),
      temesIncomodes: ambEv(camp(pa, "temesIncomodes")),
      reaccionsPressio: ambEv(camp(pa, "reaccionsPressio", "reaccionsSotaPressio")),
    },
    relacions: relacions.slice(0, 15),
    consistenciaDiscursVot: valorNota(camp(o, "consistenciaDiscursVot", "consistencia")),
    predictibilitat: valorNota(camp(o, "predictibilitat")),
    recomanacions: { debatre: llistaText(camp(rec, "debatre", "perDebatre")), negociar: llistaText(camp(rec, "negociar", "perNegociar")) },
    frases,
  };
  if (desconegudes) avisos.push(`${desconegudes} referències a plens desconeguts s'han descartat`);
  const r = perfilIASchema.safeParse(perfil);
  if (!r.success) {
    avisos.push(`Validació: ${r.error.issues[0]?.path.join(".")} ${r.error.issues[0]?.message}`);
  }
  return { perfil, avisos };
}

/**
 * Extreu el primer objecte JSON d'una resposta (amb blocs ``` o text al
 * voltant). Respecta les cometes dins de les cadenes (les «» del català no es
 * toquen). Prova també de treure les comes finals. null si no n'hi ha.
 */
export function extreureObjecteJson(raw: string): unknown {
  const s = (raw ?? "").replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/```(?:json)?/gi, "");
  const ini = s.indexOf("{");
  if (ini < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  let fi = -1;
  for (let i = ini; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        fi = i;
        break;
      }
    }
  }
  const cos = fi >= 0 ? s.slice(ini, fi + 1) : s.slice(ini);
  for (const intent of [cos, cos.replace(/,\s*([}\]])/g, "$1")]) {
    try {
      return JSON.parse(intent);
    } catch {
      /* següent intent */
    }
  }
  return null;
}

// ─── Comparació entre versions ───────────────────────────────────────────────

export interface DiferenciesPerfil {
  bigFive: Record<TretBigFive, number | null>;
  estil: Record<DimEstil, number | null>;
  debat: Record<DimDebat, number | null>;
  ideologia: Record<string, number | null>;
  confianca: number | null;
  consistencia: number | null;
  predictibilitat: number | null;
}

function delta(a: number | null | undefined, b: number | null | undefined): number | null {
  return a == null || b == null ? null : a - b;
}

/** Diferències (actual − anterior) de tots els valors numèrics. */
export function compararPerfils(actual: PerfilIA, anterior: PerfilIA): DiferenciesPerfil {
  const bigFive = {} as DiferenciesPerfil["bigFive"];
  for (const k of BIG_FIVE) bigFive[k] = delta(actual.bigFive[k]?.valor, anterior.bigFive[k]?.valor);
  const estil = {} as DiferenciesPerfil["estil"];
  for (const k of ESTIL_COMUNICATIU) estil[k] = delta(actual.estilComunicatiu.valors[k], anterior.estilComunicatiu.valors[k]);
  const debat = {} as DiferenciesPerfil["debat"];
  for (const k of ESTIL_DEBAT) debat[k] = delta(actual.estilDebat.valors[k], anterior.estilDebat.valors[k]);
  const ideologia: Record<string, number | null> = {};
  for (const e of EIXOS) ideologia[e.clau] = delta(actual.ideologia[e.clau]?.valor, anterior.ideologia[e.clau]?.valor);
  return {
    bigFive,
    estil,
    debat,
    ideologia,
    confianca: delta(actual.confianca, anterior.confianca),
    consistencia: delta(actual.consistenciaDiscursVot.valor, anterior.consistenciaDiscursVot.valor),
    predictibilitat: delta(actual.predictibilitat.valor, anterior.predictibilitat.valor),
  };
}

// ─── Mostreig de la transcripció ─────────────────────────────────────────────

export interface TornMostra {
  /** Codi del ple al prompt (P1...) */
  ple: string;
  /** Ordre cronològic del ple (per ordenar la sortida) */
  ordrePle: number;
  inici: number;
  text: string;
  /** Torn immediatament anterior d'una altra persona (context de rèplica) */
  abans?: { qui: string; text: string } | null;
}

function tallaFrase(t: string, max: number): string {
  if (t.length <= max) return t;
  const tall = t.slice(0, max);
  const punt = Math.max(tall.lastIndexOf(". "), tall.lastIndexOf("? "), tall.lastIndexOf("! "));
  return `${(punt > max * 0.6 ? tall.slice(0, punt + 1) : tall).trim()} […]`;
}

/**
 * Tria torns representatius dins d'un pressupost de caràcters: reparteix per
 * igual entre plens (torn a torn, primer els més llargs de cada ple, perquè
 * són els que més diuen) i talla cada torn a `maxPerTorn`. La sortida queda
 * en ordre cronològic.
 */
export function mostrejarTorns(torns: TornMostra[], pressupost: number, maxPerTorn = 2500): { seleccionats: TornMostra[]; caracters: number } {
  const perPle = new Map<string, TornMostra[]>();
  for (const t of torns) {
    if (t.text.trim().split(/\s+/).length < 6) continue;
    const l = perPle.get(t.ple) ?? [];
    l.push(t);
    perPle.set(t.ple, l);
  }
  perPle.forEach((l) => l.sort((a, b) => b.text.length - a.text.length));
  const cues = Array.from(perPle.values());
  const out: TornMostra[] = [];
  let usat = 0;
  let algun = true;
  while (algun && usat < pressupost) {
    algun = false;
    for (const c of cues) {
      const t = c.shift();
      if (!t) continue;
      algun = true;
      const textT = tallaFrase(t.text.trim(), maxPerTorn);
      const abans = t.abans ? { qui: t.abans.qui, text: tallaFrase(t.abans.text.trim(), 300) } : null;
      const cost = textT.length + (abans ? abans.text.length + abans.qui.length + 20 : 0) + 40;
      if (usat + cost > pressupost) continue;
      out.push({ ...t, text: textT, abans });
      usat += cost;
    }
  }
  out.sort((a, b) => a.ordrePle - b.ordrePle || a.inici - b.inici);
  return { seleccionats: out, caracters: usat };
}

// ─── Prompt ───────────────────────────────────────────────────────────────────

export const SYSTEM_PERFIL = `Ets un analista polític expert en comunicació i comportament parlamentari municipal. Elabores perfils polítics PÚBLICS de càrrecs electes a partir de dades verificables.

Regles estrictes:
- Basa't EXCLUSIVAMENT en el material proporcionat (dades calculades, anàlisis dels plens, transcripcions i documents adjunts). No inventis fets, xifres ni cites.
- Analitza només el comportament polític i comunicatiu PÚBLIC (plens, declaracions, documents publicats). No especulis sobre la vida privada, la salut, la família, la religió, l'orientació sexual ni cap altra dada personal sensible.
- No facis cap diagnòstic mèdic, psicològic ni psiquiàtric. Els trets de personalitat (model Big Five) són una ESTIMACIÓ del perfil públic observable, no una avaluació clínica.
- Cada afirmació rellevant ha d'anar acompanyada d'evidències: referències a plens amb el codi del ple (P1, P2...) i el segon del vídeo (t) quan el tinguis, i una cita literal breu si n'hi ha.
- Les cites han de ser literals del material (no les reformulis). Si no tens cita literal, no n'inventis.
- Si les dades són escasses, digues-ho: abaixa la confiança, deixa a null els valors que no puguis estimar i explica-ho a "limitacions".
- Sigues equilibrat: fortaleses i punts febles amb el mateix rigor. Llenguatge professional i neutral, sense adjectius despectius.
- Les seccions estratègiques (àrees de millora, pla d'excel·lència, estratègia d'atac i de defensa) són d'assessorament polític professional, com les d'un consultor de debat: concretes, accionables i fonamentades en les evidències.
- L'estratègia d'ATAC és exclusivament DIALÈCTICA i sobre la seva actuació PÚBLICA: contradiccions entre discurs i vot, compromisos incomplerts, dades febles, temes on evita respondre, gestió de la seva àrea. MAI atacs personals, insults, ridiculització, desinformació, ni res sobre la vida privada, la salut, la família o dades sensibles. Si una línia d'atac no és legítima en un debat democràtic, no la proposis.
- L'estratègia de DEFENSA ha de preveure com ens ataca (tècniques retòriques, temes, moments) i donar respostes serenes, documentades i respectuoses.
- El pla d'excel·lència descriu què hauria de fer AQUEST regidor per ser el millor regidor del ple: accions concretes, mesurables i realistes, construïdes sobre les seves fortaleses i els seus punts febles.
- Escriu en català correcte.
- Respon NOMÉS amb un objecte JSON vàlid (sense text abans ni després, sense \`\`\`).`;

/** Instruccions de format (part final del missatge d'usuari). */
export const FORMAT_PERFIL = `Retorna un objecte JSON amb EXACTAMENT aquesta estructura (valors d'exemple):
{
  "resum": "4-8 frases: qui és políticament, rol, estil, prioritats i com actua al ple",
  "confianca": 0-100,
  "limitacions": ["què falta o pot esbiaixar l'anàlisi"],
  "bigFive": {
    "obertura": { "valor": 0-100, "justificacio": "...", "evidencies": [{ "ple": "P3", "t": 1234, "cita": "..." }] },
    "responsabilitat": { ... }, "extraversio": { ... }, "amabilitat": { ... }, "estabilitat": { ... }
  },
  "estilComunicatiu": { "assertivitat": 0-100, "agressivitat": 0-100, "empatia": 0-100, "formalitat": 0-100, "usDades": 0-100, "ironia": 0-100, "emocionalitat": 0-100, "nota": "..." },
  "estilDebat": { "atac": %, "defensa": %, "proposta": %, "evasio": %, "nota": "..." },
  "temes": [{ "tema": "...", "pct": %, "postura": "posició resumida" }],
  "ideologia": {
    "esquerraDreta": { "valor": -100..100 o null, "confianca": 0-100, "justificacio": "..." },
    "progressistaConservador": { ... }, "municipalismeCentralisme": { ... }, "publicPrivat": { ... }, "pragmatismeIdeologia": { ... }
  },
  "fortaleses": [{ "titol": "nom curt del punt fort", "text": "explicació detallada (2-4 frases)", "impacte": "ALT|MITJA|BAIX", "context": "com i quan l'aprofita", "evidencies": [{ "ple": "P1", "t": 300 }] }],
  "puntsFebles": [{ "titol": "nom curt del punt feble", "text": "explicació detallada (2-4 frases)", "impacte": "ALT|MITJA|BAIX", "context": "on i quan es manifesta", "evidencies": [] }],
  "aMillorar": [{ "titol": "àrea de millora", "diagnostic": "què falla ara i per què", "comMillorar": "com ho hauria de millorar, pas a pas", "prioritat": "ALTA|MITJANA|BAIXA", "evidencies": [] }],
  "plaExcellencia": {
    "visio": "2-4 frases: com seria la millor versió d'aquest regidor al ple",
    "accions": [{ "accio": "acció concreta", "detall": "com executar-la", "ambit": "PREPARACIO|ORATORIA|FISCALITZACIO|PROPOSTA|NEGOCIACIO|COMUNICACIO|TERRITORI|EQUIP", "prioritat": "ALTA|MITJANA|BAIXA", "termini": "CURT|MITJA|LLARG", "indicador": "com es mesura que ho ha aconseguit" }]
  },
  "estrategiaAtac": {
    "enfoc": "2-4 frases: estratègia general per confrontar-lo dialècticament al ple",
    "linies": [{ "titol": "línia d'atac", "argument": "argument concret, amb dades i cites", "quanUsar": "moment o tipus de punt on fer-la servir", "respostaPrevista": "com és previsible que respongui", "riscos": "efecte bumerang o risc", "evidencies": [] }],
    "evitar": ["què NO fer davant seu (li dona avantatge)"]
  },
  "estrategiaDefensa": {
    "enfoc": "2-4 frases: com protegir-nos dels seus atacs",
    "amenaces": [{ "titol": "tipus d'atac que fa", "comAtaca": "tècnica, temes i moments", "resposta": "com respondre-hi", "prevencio": "com evitar exposar-s'hi", "evidencies": [] }],
    "principis": ["regla general de defensa"]
  },
  "patrons": {
    "contradiccions": [{ "text": "contradicció recurrent", "evidencies": [] }],
    "temesIncomodes": [{ "text": "tema on evita respondre o es posa a la defensiva", "evidencies": [] }],
    "reaccionsPressio": [{ "text": "com reacciona quan l'ataquen", "evidencies": [] }]
  },
  "relacions": [{ "regidor": "R4", "tipus": "ALIAT|ADVERSARI|AMBIVALENT", "intensitat": 0-100, "nota": "...", "evidencies": [] }],
  "consistenciaDiscursVot": { "valor": 0-100 o null, "nota": "coherència entre el que diu i el que vota" },
  "predictibilitat": { "valor": 0-100 o null, "nota": "..." },
  "recomanacions": { "debatre": ["com debatre-hi amb eficàcia"], "negociar": ["com negociar-hi acords"] },
  "frases": [{ "cita": "frase literal representativa", "context": "...", "ple": "P2", "t": 456 }]
}
Notes: "estilDebat" són percentatges del seu temps que sumen 100. Escales ideològiques: −100 = extrem del primer pol (Esquerra, Progressista, Municipalisme, Gestió pública, Pragmatisme), 100 = extrem del segon. Fins a 8 elements per llista (fortaleses i punts febles: de 4 a 8 si les dades ho permeten; pla d'excel·lència: de 5 a 10 accions; atac i defensa: de 3 a 6 línies cadascuna), 12 frases com a màxim. Referències: "ple" ha de ser un codi P de la llista de plens; "regidor" un codi R.`;

export interface DocumentPerContext {
  tipus: TipusDocumentRegidor;
  nom: string;
  data: string | null;
  url: string | null;
  notes: string | null;
  text: string;
}

export interface ContextPerfil {
  /** Fitxa en text (identitat, trajectòria, dades automàtiques i elements IA): la construeix el servidor */
  seccions: Array<{ titol: string; cos: string }>;
  plens: Array<{ codi: string; titol: string }>;
  regidors: Array<{ codi: string; nom: string; grup: string | null }>;
  torns: TornMostra[];
  documents: DocumentPerContext[];
}

export interface PromptPerfil {
  system: string;
  user: string;
  fonts: Pick<FontsPerfil, "tornsTotals" | "tornsMostrejats" | "caractersTranscripcio" | "documents" | "caractersDocuments" | "caractersTotals">;
}

/**
 * Construeix el missatge d'usuari dins d'un pressupost de caràcters: primer
 * les dades estructurades (retallades si cal), després els documents (fins a
 * un terç del que queda) i la resta per a la mostra de la transcripció.
 */
export function construirPromptPerfil(ctx: ContextPerfil, pressupost: number): PromptPerfil {
  const parts: string[] = [];
  const maxDades = Math.round(pressupost * 0.35);
  let dades = ctx.seccions.map((s) => `## ${s.titol}\n${s.cos.trim()}`).join("\n\n");
  if (dades.length > maxDades) dades = `${dades.slice(0, maxDades)}\n[… dades retallades]`;
  parts.push(`# DADES DEL REGIDOR/A\n\n${dades}`);
  parts.push(`# CODIS DELS PLENS\n${ctx.plens.map((p) => `${p.codi} = ${p.titol}`).join("\n")}`);
  parts.push(`# CODIS DELS REGIDORS\n${ctx.regidors.map((r) => `${r.codi} = ${r.nom}${r.grup ? ` (${r.grup})` : ""}`).join("\n")}`);
  let usat = parts.reduce((a, p) => a + p.length, 0) + FORMAT_PERFIL.length + 200;

  // Documents
  const maxDocs = Math.max(0, Math.round((pressupost - usat) / 3));
  // Repartiment per igual; el que no fa servir un document curt passa als següents
  const docs: string[] = [];
  let caractersDocuments = 0;
  let nDocs = 0;
  ctx.documents.forEach((d, i) => {
    const cap = `### [${TIPUS_DOCUMENT_REGIDOR_LABEL[d.tipus]}] ${d.nom}${d.data ? ` · ${d.data}` : ""}${d.url ? ` · ${d.url}` : ""}${d.notes ? `\nNotes: ${d.notes.slice(0, 500)}` : ""}`;
    const disponible = Math.floor((maxDocs - caractersDocuments) / (ctx.documents.length - i)) - cap.length - 20;
    if (disponible < 300) return;
    const cos = d.text.trim() ? tallaFrase(d.text.trim(), disponible) : "(sense text extret)";
    docs.push(`${cap}\n${cos}`);
    caractersDocuments += cos.length + cap.length + 2;
    nDocs++;
  });
  if (docs.length) {
    const bloc = `# DOCUMENTS ADJUNTS (fonts externes: currículum, notícies, entrevistes...)\n\n${docs.join("\n\n")}`;
    parts.push(bloc);
    usat += bloc.length;
  }

  // Transcripció
  const { seleccionats, caracters } = mostrejarTorns(ctx.torns, Math.max(0, pressupost - usat));
  if (seleccionats.length) {
    const linies = seleccionats.map((t) => {
      const ctxAbans = t.abans ? `(abans, ${t.abans.qui}: «${t.abans.text}»)\n` : "";
      return `[${t.ple} · t=${Math.floor(t.inici)}]\n${ctxAbans}${t.text}`;
    });
    parts.push(`# MOSTRA DE LES SEVES INTERVENCIONS ALS PLENS (${seleccionats.length} de ${ctx.torns.length} torns, en ordre cronològic)\n\n${linies.join("\n\n")}`);
  }
  parts.push(FORMAT_PERFIL);
  const user = parts.join("\n\n");
  return {
    system: SYSTEM_PERFIL,
    user,
    fonts: {
      tornsTotals: ctx.torns.length,
      tornsMostrejats: seleccionats.length,
      caractersTranscripcio: caracters,
      documents: nDocs,
      caractersDocuments,
      caractersTotals: user.length + SYSTEM_PERFIL.length,
    },
  };
}
