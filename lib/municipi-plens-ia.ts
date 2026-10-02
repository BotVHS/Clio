/**
 * Anàlisi IA dels plens — contracte i validació (part pura, client + servidor).
 *
 * Flux: una IA externa (p. ex. Claude via MCP) llegeix un ple complet
 * (composició, ordre del dia, transcripció amb torns atribuïts...), l'analitza
 * i retorna el resultat a Clio amb l'eina MCP `enviar_analisi`. Res no s'aplica
 * directament: queda en QUARANTENA (MunicipiAnalisiProposta, estat PENDENT)
 * fins que un administrador l'accepta o la rebutja.
 *
 * Fases:
 *   PLE        — anàlisi d'un sol ple (fase 1). En acceptar-la passa a ser
 *                `MunicipiPle.analisi` (l'anterior s'arxiva) i els compromisos
 *                detectats es registren com a MunicipiCompromis.
 *   MULTI      — anàlisi transversal de diversos plens (fase 2). En acceptar-la
 *                queda com a anàlisi vigent del municipi.
 *   SEGUIMENT  — verificació de compromisos pendents contra plens posteriors
 *                (fase 4). En acceptar-la s'actualitza l'estat dels compromisos.
 *
 * Totes les referències a grups i regidors són els ids de Clio que l'eina
 * `obtenir_ple` / el recurs del municipi proporcionen. Tots els temps són
 * segons des de l'inici del vídeo (camp `inici`), perquè la UI pugui enllaçar
 * cada evidència al moment exacte (`/plens/{id}?t=...`).
 */

import { z } from "zod";

// ─── Peces comunes ────────────────────────────────────────────────────────────

const id = z.string().min(1).max(60);
const txt = (max = 4000) => z.string().trim().min(1).max(max);
const seg = z.number().min(0).max(24 * 3600);
const zeroU = z.number().min(0).max(1);
const sentiment = z.number().min(-1).max(1);

/** Evidència: frase literal i segon del vídeo on es diu. */
const evidencia = {
  cita: z.string().trim().max(1000).optional(),
  inici: seg.optional(),
};

export const SENTIT_VOT = ["FAVOR", "CONTRA", "ABSTENCIO", "ABSENT", "DIVIDIT"] as const;
export const RESULTAT_VOT = ["APROVAT", "REBUTJAT", "RETIRAT", "AJORNAT", "ALTRE"] as const;
/** D'on surt una votació: l'acta oficial adjunta, la transcripció o totes dues coincideixen */
export const FONT_VOT = ["ACTA", "TRANSCRIPCIO", "AMBDUES"] as const;
export const POSTURA = ["DEFENSA", "CRITICA", "QUESTIONA", "NEUTRAL"] as const;
export const TIPUS_PUNT = ["MOCIO", "PROPOSTA", "DICTAMEN", "PREGUNTA", "INFORMACIO", "PRESSUPOST", "ORDENANCA", "ALTRE"] as const;
export const TIPUS_INTERACCIO = ["REPLICA", "PREGUNTA", "AL·LUSIO", "INTERRUPCIO", "ACORD", "RETRET"] as const;
export const TIPUS_COMPROMIS = ["TEMPORAL", "PRESSUPOSTARI", "NORMATIU", "OBRA", "SERVEI", "ALTRE"] as const;
export const ESTAT_COMPROMIS = ["PENDENT_VERIFICACIO", "EN_CURS", "COMPLERT", "PARCIAL", "INCOMPLERT", "DESCARTAT"] as const;

export type SentitVot = (typeof SENTIT_VOT)[number];
export type EstatCompromis = (typeof ESTAT_COMPROMIS)[number];

export const ESTAT_COMPROMIS_LABEL: Record<EstatCompromis, string> = {
  PENDENT_VERIFICACIO: "Pendent de verificació",
  EN_CURS: "En curs",
  COMPLERT: "Complert",
  PARCIAL: "Complert parcialment",
  INCOMPLERT: "Incomplert",
  DESCARTAT: "Descartat",
};

const toDiscurs = z.object({
  /** -1 (molt negatiu) … 1 (molt positiu) */
  sentiment: sentiment.optional(),
  /** 0 … 1 */
  carregaEmocional: zeroU.optional(),
  /** 0 (col·loquial/despectiu) … 1 (molt formal i respectuós) */
  formalitat: zeroU.optional(),
  /** 0 … 1 */
  confrontacio: zeroU.optional(),
  nota: z.string().trim().max(1000).optional(),
});

// ─── Fase 1: anàlisi d'un sol ple ─────────────────────────────────────────────

export const analisiPleSchema = z.object({
  versio: z.literal(2),
  /** Resum executiu de la sessió */
  resum: txt(8000),
  /** Punts de l'ordre del dia, en ordre */
  punts: z
    .array(
      z.object({
        numero: z.string().trim().max(20).optional(),
        titol: txt(500),
        tipus: z.enum(TIPUS_PUNT).optional(),
        resum: z.string().trim().max(4000).optional(),
        inici: seg.optional(),
        fi: seg.optional(),
        /** Grup o regidor que el proposa */
        proposantGrupId: id.optional(),
        proposantRegidorId: id.optional(),
        /** Qui defensa, critica o qüestiona la proposta, i amb quins arguments */
        posicions: z
          .array(
            z.object({
              grupId: id.optional(),
              regidorId: id.optional(),
              postura: z.enum(POSTURA),
              arguments: z.array(txt(1000)).max(20).default([]),
              ...evidencia,
            })
          )
          .max(60)
          .default([]),
        votacio: z
          .object({
            resultat: z.enum(RESULTAT_VOT),
            unanimitat: z.boolean().optional(),
            /** grupId → sentit del vot */
            vots: z.record(z.string(), z.enum(SENTIT_VOT)).default({}),
            /** Vots individuals que trenquen la disciplina de grup: regidorId → sentit */
            votsIndividuals: z.record(z.string(), z.enum(SENTIT_VOT)).optional(),
            detall: z.string().trim().max(1000).optional(),
            font: z.enum(FONT_VOT).optional(),
            ...evidencia,
          })
          .optional(),
        acord: z.string().trim().max(4000).optional(),
      })
    )
    .max(150)
    .default([]),
  /** Compatibles amb la v1 (lib/municipi-grups.ts PleAnalisiIA): les estadístiques ja les llegeixen */
  votacions: z
    .array(
      z.object({
        punt: txt(500),
        resultat: z.enum(RESULTAT_VOT),
        vots: z.record(z.string(), z.enum(SENTIT_VOT)).default({}),
        unanimitat: z.boolean().optional(),
        font: z.enum(FONT_VOT).optional(),
        ...evidencia,
      })
    )
    .max(150)
    .default([]),
  acords: z.array(z.object({ text: txt(4000), punt: z.string().max(500).optional(), ...evidencia })).max(150).default([]),
  /** Temes tractats, temps dedicat i quin grup en parla més */
  temes: z
    .array(
      z.object({
        titol: txt(200),
        inici: seg.optional(),
        fi: seg.optional(),
        segons: z.number().min(0).max(24 * 3600).optional(),
        grupDominant: id.optional(),
        /** grupId → segons */
        perGrup: z.record(z.string(), z.number().min(0)).optional(),
      })
    )
    .max(100)
    .default([]),
  interaccions: z
    .array(
      z.object({
        deRegidorId: id,
        aRegidorId: id.optional(),
        aGrupId: id.optional(),
        tipus: z.enum(TIPUS_INTERACCIO),
        to: toDiscurs.optional(),
        ...evidencia,
      })
    )
    .max(500)
    .default([]),
  preguntes: z
    .array(
      z.object({
        pregunta: txt(2000),
        autorRegidorId: id.optional(),
        destinatariRegidorId: id.optional(),
        resposta: z.string().trim().max(4000).optional(),
        respostaRegidorId: id.optional(),
        respostaInici: seg.optional(),
        /** La resposta respon realment la pregunta? */
        respostaSatisfactoria: z.boolean().nullable().optional(),
        ...evidencia,
      })
    )
    .max(200)
    .default([]),
  /** Propostes i mocions presentades (també fora de l'ordre del dia, p. ex. precs) */
  propostes: z
    .array(z.object({ titol: txt(500), tipus: z.enum(TIPUS_PUNT).optional(), grupId: id.optional(), regidorId: id.optional(), resum: z.string().max(4000).optional(), ...evidencia }))
    .max(150)
    .default([]),
  /** Compromisos i anuncis: es registren per fer-ne el seguiment (fase 4) */
  compromisos: z
    .array(
      z.object({
        text: txt(2000),
        autorRegidorId: id.optional(),
        grupId: id.optional(),
        tema: z.string().trim().max(200).optional(),
        tipus: z.enum(TIPUS_COMPROMIS).default("ALTRE"),
        /** YYYY-MM-DD */
        dataPrevista: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        ...evidencia,
      })
    )
    .max(200)
    .default([]),
  anuncis: z.array(z.object({ text: txt(2000), autorRegidorId: id.optional(), grupId: id.optional(), ...evidencia })).max(200).default([]),
  /** To, sentiment, càrrega emocional, formalitat i confrontació */
  to: z
    .object({
      global: toDiscurs.optional(),
      perGrup: z.record(z.string(), toDiscurs).optional(),
      perRegidor: z.record(z.string(), toDiscurs).optional(),
    })
    .optional(),
  confrontacions: z
    .array(z.object({ grupA: id, grupB: id, intensitat: zeroU, tema: z.string().max(200).optional(), ...evidencia }))
    .max(200)
    .default([]),
  paraulesClau: z
    .array(z.object({ terme: txt(100), freq: z.number().int().min(1).optional(), perGrup: z.record(z.string(), z.number().int().min(0)).optional() }))
    .max(100)
    .default([]),
  momentsClau: z.array(z.object({ inici: seg, titol: txt(200), descripcio: z.string().max(2000).optional() })).max(60).default([]),
  contradiccions: z
    .array(
      z.object({
        descripcio: txt(2000),
        regidorId: id.optional(),
        grupId: id.optional(),
        cita1: z.string().max(1000).optional(),
        inici1: seg.optional(),
        cita2: z.string().max(1000).optional(),
        inici2: seg.optional(),
      })
    )
    .max(100)
    .default([]),
  /** Avisos de qualitat (p. ex. "els vots del punt 3 no són audibles") */
  limitacions: z.array(txt(1000)).max(50).default([]),
});

export type AnalisiPle = z.infer<typeof analisiPleSchema>;

// ─── Fase 2: anàlisi de diversos plens ────────────────────────────────────────

/** Ítem flexible: descripció + referències opcionals (la fase 2 és oberta per naturalesa). */
const itemMulti = z
  .object({
    titol: z.string().trim().max(300).optional(),
    descripcio: txt(4000),
    grupIds: z.array(id).max(30).optional(),
    regidorIds: z.array(id).max(60).optional(),
    pleIds: z.array(id).max(200).optional(),
    tema: z.string().trim().max(200).optional(),
    /** Sèrie temporal opcional: [{ pleId, valor, nota }] */
    serie: z.array(z.object({ pleId: id, valor: z.number().optional(), nota: z.string().max(500).optional() })).max(500).optional(),
  })
  .passthrough();

export const analisiMultiSchema = z.object({
  versio: z.literal(1),
  /** Plens que s'han tingut en compte */
  pleIds: z.array(id).min(2).max(1000),
  resum: txt(10000),
  evolucioPosicionament: z.array(itemMulti).max(200).default([]),
  /** Matriu històrica de coincidències de vot */
  coincidenciesVot: z.array(z.object({ grupA: id, grupB: id, percent: z.number().min(0).max(100), n: z.number().int().min(0) })).max(500).default([]),
  sintoniaGovernOposicio: z.array(itemMulti).max(200).default([]),
  temesPrioritaris: z.array(z.object({ grupId: id, temes: z.array(txt(200)).max(30) })).max(60).default([]),
  evolucioDiscurs: z.array(itemMulti).max(200).default([]),
  regidorsActius: z.array(itemMulti).max(200).default([]),
  temesRecurrents: z.array(itemMulti).max(200).default([]),
  evolucioConfrontacio: z.array(itemMulti).max(200).default([]),
  canvisPrioritats: z.array(itemMulti).max(200).default([]),
  /** Balanç del seguiment dels compromisos anunciats (el detall per compromís va a la fase SEGUIMENT) */
  seguimentCompromisos: z.array(itemMulti).max(200).default([]),
  /** Propostes rebutjades que després s'han aprovat */
  propostesRecuperades: z.array(itemMulti).max(200).default([]),
  canvisVot: z.array(itemMulti).max(200).default([]),
  canvisDiscurs: z.array(itemMulti).max(200).default([]),
  cronologia: z.array(z.object({ data: z.string().max(20), pleId: id.optional(), titol: txt(300), descripcio: z.string().max(4000).optional() })).max(500).default([]),
  aliances: z.array(itemMulti).max(200).default([]),
  limitacions: z.array(txt(1000)).max(50).default([]),
});

export type AnalisiMulti = z.infer<typeof analisiMultiSchema>;

// ─── Fase 4: seguiment de compromisos ─────────────────────────────────────────

export const seguimentSchema = z.object({
  versio: z.literal(1),
  verificacions: z
    .array(
      z.object({
        compromisId: id,
        estat: z.enum(ESTAT_COMPROMIS),
        /** Ple on s'ha trobat l'evidència */
        pleId: id.optional(),
        nota: txt(2000),
        ...evidencia,
      })
    )
    .min(1)
    .max(500),
});

export type Seguiment = z.infer<typeof seguimentSchema>;

// ─── Correcció de transcripcions ──────────────────────────────────────────────

/**
 * Correccions d'una transcripció (fase TRANSCRIPCIO). Els segments s'identifiquen
 * pel número `#N` que mostra `obtenir_ple` amb `perSegments: true`. En acceptar-la,
 * la transcripció anterior s'arxiva i s'apliquen en aquest ordre: PARLANT,
 * SUBSTITUIR, TEXT, ATRIBUCIO i DIVIDIR (de l'últim segment al primer).
 */
export const TIPUS_CORRECCIO = ["TEXT", "SUBSTITUIR", "ATRIBUCIO", "DIVIDIR", "PARLANT"] as const;
export type TipusCorreccio = (typeof TIPUS_CORRECCIO)[number];

const segIdx = z.number().int().min(0).max(200_000);
const motiu = z.string().trim().max(500).optional();
/** Id de regidor o "" (= forçar «no identificat») */
const regidorOBuit = z.union([id, z.literal("")]);

export const correccioSchema = z.discriminatedUnion("tipus", [
  /** Reescriu el text d'un segment (errors de reconeixement) */
  z.object({ tipus: z.literal("TEXT"), segment: segIdx, textOriginal: z.string().max(4000).optional(), textNou: txt(4000), motiu }),
  /** Substitució en tota la transcripció (o en uns segments): noms propis, topònims... */
  z.object({
    tipus: z.literal("SUBSTITUIR"),
    cerca: txt(120),
    substitut: z.string().trim().max(120),
    /** Per defecte, paraula sencera i distingint majúscules */
    paraulaSencera: z.boolean().default(true),
    segments: z.array(segIdx).max(5000).optional(),
    motiu,
  }),
  /** Atribueix un segment sencer a un regidor ("" = no identificat) */
  z.object({ tipus: z.literal("ATRIBUCIO"), segment: segIdx, regidorId: regidorOBuit, motiu }),
  /**
   * Un segment conté paraules de dues persones: es divideix en dos. El temps de
   * tall s'estima en proporció als caràcters si no s'indica `tallSegons`.
   */
  z.object({
    tipus: z.literal("DIVIDIR"),
    segment: segIdx,
    textPrimer: txt(4000),
    textSegon: txt(4000),
    regidorIdPrimer: regidorOBuit.optional(),
    regidorIdSegon: regidorOBuit,
    tallSegons: z.number().min(0).max(24 * 3600).optional(),
    motiu,
  }),
  /** Identifica una veu de la diarització (SPEAKER_05) amb un regidor */
  z.object({ tipus: z.literal("PARLANT"), speaker: z.string().regex(/^[A-Za-z0-9_ -]{1,40}$/), regidorId: regidorOBuit, motiu }),
]);

export const correccioTranscripcioSchema = z.object({
  versio: z.literal(1),
  correccions: z.array(correccioSchema).min(1).max(2000),
  /** Resum per a l'administrador */
  resum: z.string().trim().max(4000).optional(),
});

export type Correccio = z.infer<typeof correccioSchema>;
export type CorreccioTranscripcio = z.infer<typeof correccioTranscripcioSchema>;

export const TIPUS_CORRECCIO_LABEL: Record<TipusCorreccio, string> = {
  TEXT: "Text corregit",
  SUBSTITUIR: "Substitució de nom/terme",
  ATRIBUCIO: "Torn atribuït a una altra persona",
  DIVIDIR: "Torn dividit entre dues persones",
  PARLANT: "Veu identificada",
};

// ─── Propostes en quarantena ──────────────────────────────────────────────────

export const FASES_ANALISI = ["PLE", "MULTI", "SEGUIMENT", "TRANSCRIPCIO"] as const;
export type FaseAnalisi = (typeof FASES_ANALISI)[number];
export const ESTATS_PROPOSTA = ["PENDENT", "ACCEPTADA", "REBUTJADA", "SUBSTITUIDA"] as const;
export type EstatProposta = (typeof ESTATS_PROPOSTA)[number];

export const FASE_LABEL: Record<FaseAnalisi, string> = {
  PLE: "Anàlisi d'un ple",
  MULTI: "Anàlisi de diversos plens",
  SEGUIMENT: "Seguiment de compromisos",
  TRANSCRIPCIO: "Correcció de la transcripció",
};

/** Valida el contingut segons la fase. */
export function validarContingut(fase: FaseAnalisi, contingut: unknown) {
  if (fase === "PLE") return analisiPleSchema.safeParse(contingut);
  if (fase === "MULTI") return analisiMultiSchema.safeParse(contingut);
  if (fase === "TRANSCRIPCIO") return correccioTranscripcioSchema.safeParse(contingut);
  return seguimentSchema.safeParse(contingut);
}

/** Missatge d'error llegible (per a l'eina MCP: la IA el rep i pot corregir). */
export function errorsValidacio(error: z.ZodError): string {
  return error.issues
    .slice(0, 25)
    .map((i) => `- ${i.path.join(".") || "(arrel)"}: ${i.message}`)
    .join("\n");
}

/**
 * Comprova que els ids de grups, regidors, plens i compromisos que cita el
 * contingut existeixen al municipi. Retorna avisos (no bloqueja: l'administrador
 * decideix en revisar-ho).
 */
export function idsDesconeguts(
  contingut: unknown,
  conegut: { grups: Set<string>; regidors: Set<string>; plens: Set<string>; compromisos?: Set<string> }
): string[] {
  const avisos = new Set<string>();
  const visita = (v: unknown, clau: string) => {
    if (Array.isArray(v)) return v.forEach((x) => visita(x, clau));
    if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        // Registres indexats per id (vots, perGrup, perRegidor)
        if (["vots", "perGrup"].includes(k) && x && typeof x === "object") {
          Object.keys(x as object).forEach((g) => !conegut.grups.has(g) && avisos.add(`Grup desconegut: ${g}`));
        }
        if (["votsIndividuals", "perRegidor"].includes(k) && x && typeof x === "object") {
          Object.keys(x as object).forEach((r) => !conegut.regidors.has(r) && avisos.add(`Regidor desconegut: ${r}`));
        }
        visita(x, k);
      }
      return;
    }
    // "" = «no identificat» (vàlid a les correccions de transcripció)
    if (typeof v !== "string" || !v) return;
    if (/grup(Id|A|B|Dominant)$|^proposantGrupId$|^aGrupId$/i.test(clau) && !conegut.grups.has(v)) avisos.add(`Grup desconegut: ${v}`);
    if (/RegidorId$|^regidorId$/i.test(clau) && !conegut.regidors.has(v)) avisos.add(`Regidor desconegut: ${v}`);
    if (/^pleId$/.test(clau) && !conegut.plens.has(v)) avisos.add(`Ple desconegut: ${v}`);
    if (/^compromisId$/.test(clau) && conegut.compromisos && !conegut.compromisos.has(v)) avisos.add(`Compromís desconegut: ${v}`);
  };
  visita(contingut, "");
  // També dins de llistes d'ids
  const llistes = (v: unknown, clau: string) => {
    if (Array.isArray(v) && /^(grupIds|regidorIds|pleIds)$/.test(clau)) {
      for (const x of v) {
        if (typeof x !== "string") continue;
        if (clau === "grupIds" && !conegut.grups.has(x)) avisos.add(`Grup desconegut: ${x}`);
        if (clau === "regidorIds" && !conegut.regidors.has(x)) avisos.add(`Regidor desconegut: ${x}`);
        if (clau === "pleIds" && !conegut.plens.has(x)) avisos.add(`Ple desconegut: ${x}`);
      }
    } else if (Array.isArray(v)) v.forEach((x) => llistes(x, clau));
    else if (v && typeof v === "object") Object.entries(v as Record<string, unknown>).forEach(([k, x]) => llistes(x, k));
  };
  llistes(contingut, "");
  return Array.from(avisos).slice(0, 100);
}

// ─── Contracte de l'API (UI) ──────────────────────────────────────────────────

/**
 * GET  /api/municipi/{slug}/plens/ia/propostes?estat=PENDENT&fase=PLE  (plens VIEW) → { items: PropostaResum[], potRevisar }
 * GET  /api/municipi/{slug}/plens/ia/propostes/{id}                     (plens VIEW) → PropostaDetall
 * POST /api/municipi/{slug}/plens/ia/propostes/{id}  { accio: "acceptar" | "rebutjar", motiu? }  (plens.ia EDIT o admin de Clio) → PropostaDetall
 * GET  /api/municipi/{slug}/plens/ia/compromisos?estat=&pleId=          (plens VIEW) → { items: Compromis[] }
 * PATCH /api/municipi/{slug}/plens/ia/compromisos/{id}  { estat?, nota?, dataPrevista? } (plens.ia EDIT) → Compromis
 * (fase TRANSCRIPCIO: el detall inclou `previsualitzacio` amb cada canvi abans/després)
 * GET  /api/municipi/{slug}/plens/ia/multi                              (plens VIEW) → { vigent: AnalisiMulti | null, acceptadaAt, propostaId }
 */
export interface PropostaResum {
  id: string;
  fase: FaseAnalisi;
  estat: EstatProposta;
  pleId: string | null;
  pleTitol: string | null;
  /** Nom del model d'IA que diu haver-la generat (informatiu) */
  model: string | null;
  notes: string | null;
  avisos: string[];
  autor: { id: string; name: string } | null;
  revisatPer: { id: string; name: string } | null;
  revisatAt: string | null;
  motiuRebuig: string | null;
  createdAt: string;
  /** Recompte d'elements per previsualitzar (p. ex. { punts: 12, votacions: 8, compromisos: 3 }) */
  recompte: Record<string, number>;
}

export interface PropostaDetall extends PropostaResum {
  contingut: AnalisiPle | AnalisiMulti | Seguiment | CorreccioTranscripcio;
  /** Per a fase PLE: anàlisi vigent del ple (per comparar) */
  analisiVigent: AnalisiPle | null;
  /**
   * Per a fase TRANSCRIPCIO: cada correcció amb el text abans/després, el segon
   * del vídeo i l'atribució (CanviTranscripcio de lib/municipi-plens-correccions.ts)
   */
  previsualitzacio: import("./municipi-plens-correccions").CanviTranscripcio[] | null;
}

export interface Compromis {
  id: string;
  /** Número correlatiu dins del municipi (COMPROMÍS #047) */
  numero: number;
  pleId: string;
  pleTitol: string | null;
  text: string;
  autorRegidorId: string | null;
  grupId: string | null;
  tema: string | null;
  tipus: (typeof TIPUS_COMPROMIS)[number];
  /** ISO de la data del ple on es va fer */
  dataCompromis: string | null;
  dataPrevista: string | null;
  inici: number | null;
  cita: string | null;
  estat: EstatCompromis;
  /** Historial de verificacions (IA acceptades o manuals) */
  seguiment: Array<{ data: string; estat: EstatCompromis; nota: string; pleId?: string | null; inici?: number | null; cita?: string | null; origen: "IA" | "MANUAL"; autor?: string | null }>;
  createdAt: string;
}

/** Recompte d'elements d'un contingut, per a les targetes de la quarantena. */
export function recompteContingut(fase: FaseAnalisi, c: unknown): Record<string, number> {
  if (!c || typeof c !== "object") return {};
  const o = c as Record<string, unknown>;
  const n = (k: string) => (Array.isArray(o[k]) ? (o[k] as unknown[]).length : 0);
  if (fase === "PLE") {
    return Object.fromEntries(
      ["punts", "votacions", "acords", "temes", "preguntes", "propostes", "compromisos", "anuncis", "interaccions", "confrontacions", "momentsClau", "contradiccions"].map((k) => [k, n(k)]).filter(([, v]) => (v as number) > 0)
    );
  }
  if (fase === "MULTI") {
    return Object.fromEntries(
      Object.keys(o).filter((k) => Array.isArray(o[k]) && k !== "pleIds").map((k) => [k, n(k)]).filter(([, v]) => (v as number) > 0)
    );
  }
  if (fase === "TRANSCRIPCIO") {
    const out: Record<string, number> = {};
    for (const k of Array.isArray(o.correccions) ? (o.correccions as Array<{ tipus?: string }>) : []) {
      const t = String(k?.tipus ?? "ALTRE").toLowerCase();
      out[t] = (out[t] ?? 0) + 1;
    }
    return out;
  }
  return { verificacions: n("verificacions") };
}

// ─── Normalització (v2 o v1 antiga) ──────────────────────────────────────────

/**
 * Converteix l'anàlisi guardada en una AnalisiPle v2 completa (amb els valors
 * per defecte). La v1 antiga ({ resum, temes, votacions, acords }) s'adapta.
 * null si no es pot llegir.
 */
export function normalitzaAnalisi(raw: unknown): { analisi: AnalisiPle; v1: boolean } | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.versio === 2) {
    const r = analisiPleSchema.safeParse(raw);
    if (r.success) return { analisi: r.data, v1: false };
    // Validada en enviar-la: si ara falla (p. ex. un límit nou), la mostrem igualment
    return { analisi: { ...buida(), ...(o as Partial<AnalisiPle>) } as AnalisiPle, v1: false };
  }
  const arr = <T,>(k: string): T[] => (Array.isArray(o[k]) ? (o[k] as T[]) : []);
  type V1Vot = { punt?: string; resultat?: string; vots?: Record<string, string>; inici?: number };
  const resultats = ["APROVAT", "REBUTJAT", "RETIRAT", "AJORNAT", "ALTRE"];
  return {
    v1: true,
    analisi: {
      ...buida(),
      resum: typeof o.resum === "string" ? o.resum : "",
      temes: arr<{ titol?: string; inici?: number; fi?: number }>("temes")
        .filter((t) => typeof t?.titol === "string")
        .map((t) => ({ titol: t.titol!, inici: t.inici, fi: t.fi })),
      votacions: arr<V1Vot>("votacions")
        .filter((v) => typeof v?.punt === "string")
        .map((v) => ({
          punt: v.punt!,
          resultat: (resultats.includes(v.resultat ?? "") ? v.resultat : "ALTRE") as AnalisiPle["votacions"][number]["resultat"],
          vots: (v.vots ?? {}) as Record<string, SentitVot>,
          inici: v.inici,
        })),
      acords: arr<{ text?: string; inici?: number }>("acords")
        .filter((a) => typeof a?.text === "string")
        .map((a) => ({ text: a.text!, inici: a.inici })),
    },
  };
}

function buida(): AnalisiPle {
  return {
    versio: 2,
    resum: "",
    punts: [],
    votacions: [],
    acords: [],
    temes: [],
    interaccions: [],
    preguntes: [],
    propostes: [],
    compromisos: [],
    anuncis: [],
    confrontacions: [],
    paraulesClau: [],
    momentsClau: [],
    contradiccions: [],
    limitacions: [],
  };
}

// ─── Etiquetes (compartides per la UI i l'informe PDF) ──────────────────────

export const SENTIT_LABEL: Record<SentitVot, string> = {
  FAVOR: "A favor",
  CONTRA: "En contra",
  ABSTENCIO: "Abstenció",
  ABSENT: "Absent",
  DIVIDIT: "Vot dividit",
};

export const RESULTAT_LABEL: Record<string, string> = {
  APROVAT: "Aprovat",
  REBUTJAT: "Rebutjat",
  RETIRAT: "Retirat",
  AJORNAT: "Ajornat",
  ALTRE: "Altre resultat",
};

export const POSTURA_LABEL: Record<string, string> = {
  DEFENSA: "Defensen",
  CRITICA: "Critiquen",
  QUESTIONA: "Qüestionen",
  NEUTRAL: "Posició neutral",
};

export const TIPUS_PUNT_LABEL: Record<string, string> = {
  MOCIO: "Moció",
  PROPOSTA: "Proposta",
  DICTAMEN: "Dictamen",
  PREGUNTA: "Pregunta",
  INFORMACIO: "Informació",
  PRESSUPOST: "Pressupost",
  ORDENANCA: "Ordenança",
  ALTRE: "Altre",
};

export const TIPUS_INTERACCIO_LABEL: Record<string, string> = {
  REPLICA: "Rèplica",
  PREGUNTA: "Pregunta",
  "AL·LUSIO": "Al·lusió",
  INTERRUPCIO: "Interrupció",
  ACORD: "Acord",
  RETRET: "Retret",
};

export const TIPUS_COMPROMIS_LABEL: Record<string, string> = {
  TEMPORAL: "Amb termini",
  PRESSUPOSTARI: "Pressupostari",
  NORMATIU: "Normatiu",
  OBRA: "Obra",
  SERVEI: "Servei",
  ALTRE: "Altre",
};
