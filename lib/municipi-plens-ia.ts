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

export const analisiMultiV1Schema = z.object({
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

export type AnalisiMultiV1 = z.infer<typeof analisiMultiV1Schema>;

// ─── Fase 4: seguiment de compromisos ─────────────────────────────────────────

/** Verificació d'un compromís (fase SEGUIMENT i `verificacionsCompromisos` de la transversal). */
export const verificacioSchema = z.object({
  compromisId: id,
  estat: z.enum(ESTAT_COMPROMIS),
  /** Ple on s'ha trobat l'evidència */
  pleId: id.optional(),
  nota: txt(2000),
  ...evidencia,
});

export type Verificacio = z.infer<typeof verificacioSchema>;

export const seguimentSchema = z.object({
  versio: z.literal(1),
  verificacions: z.array(verificacioSchema).min(1).max(500),
});

export type Seguiment = z.infer<typeof seguimentSchema>;

// ─── Fase 2 (v2): transversal evolutiva, basada en dades ─────────────────────

/**
 * La v2 de la transversal és una ACTUALITZACIÓ INCREMENTAL sobre la vigent:
 * menys text i més dades. Els números objectius (vots, % d'èxit, temps de
 * paraula, cohesió, balanç de compromisos...) els calcula Clio
 * (lib/municipi-plens-multi-calc.ts) i NO els envia la IA. La IA aporta el
 * judici: verificació de fets, contradiccions, oportunitats, alertes,
 * posicions per tema, prediccions... Cada element porta referències
 * `{ pleId, inici?, cita? }` perquè la UI enllaci al moment del vídeo.
 *
 * Les claus (`clau`) dels kpis i dels indicadors han de ser ESTABLES entre
 * versions perquè Clio en pugui mostrar l'evolució i les diferències.
 */

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format YYYY-MM-DD");
const breu = (max = 600) => z.string().trim().min(1).max(max);
const breuOpt = (max = 600) => z.string().trim().max(max).optional();
const clauEstable = z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,59}$/, "Clau en minúscules, sense espais (p. ex. «confrontacio.global»)");

/** Referència a un moment d'un ple: enllaça al vídeo (`/plens/{pleId}?t={inici}`). */
export const refSchema = z.object({
  pleId: id,
  inici: seg.optional(),
  cita: z.string().trim().max(500).optional(),
});
export type RefPle = z.infer<typeof refSchema>;

const refs = z.array(refSchema).max(10).default([]);
const refAmbText = refSchema.extend({ text: breu(600) });
const refAmbSentit = refSchema.extend({ sentit: z.enum(SENTIT_VOT) });

export const TIPUS_NOVETAT = ["NOU_TEMA", "CANVI_VOT", "CANVI_ALIANCA", "CONFRONTACIO", "COMPROMIS", "MENTIDA", "ALTRE"] as const;
export const TIPUS_AFIRMACIO = ["XIFRA", "FET", "PROMESA", "ATRIBUCIO", "COMPARATIVA"] as const;
export const VEREDICTE = ["FALS", "ENGANYOS", "PARCIAL", "CERT", "INVERIFICABLE"] as const;
export const TIPUS_FONT = ["PLE", "ACTA", "DECRET", "DOCUMENT", "COMPROMIS", "EXTERN"] as const;
export const TIPUS_CONTRADICCIO = ["DISCURS_VS_VOT", "DISCURS_VS_DISCURS", "VOT_VS_VOT", "PROMESA_VS_FET"] as const;
export const TIPUS_OPORTUNITAT = ["MOCIO", "PREGUNTA", "PREC", "NOTA_PREMSA", "XARXES", "ALIANCA", "ESMENA"] as const;
export const PRIORITAT = ["ALT", "MITJA", "BAIX"] as const;
export const ORIGEN_VULNERABILITAT = ["CONTRADICCIO", "VOT", "ABSENCIA", "AFIRMACIO", "COMPROMIS"] as const;
export const TIPUS_ALERTA = ["RUPTURA_ALIANCA", "PIC_CONFRONTACIO", "COMPROMIS_VENCUT", "CANVI_VOT", "DESCENS_SINTONIA", "TEMA_EMERGENT", "DISSIDENCIA", "ALTRE"] as const;
export const TIPUS_ALIANCA = ["ESTABLE", "PUNTUAL", "EMERGENT", "TRENCADA"] as const;
export const US_CITA = ["ATAC", "DEFENSA", "CONTRADICCIO", "TITULAR"] as const;

export type Veredicte = (typeof VEREDICTE)[number];
export type Prioritat = (typeof PRIORITAT)[number];

/** Ítem de context (llistes de text de la v1, ara opcionals i curtes). */
const itemContext = z.object({
  titol: z.string().trim().max(200).optional(),
  descripcio: breu(1200),
  grupIds: z.array(id).max(30).optional(),
  regidorIds: z.array(id).max(60).optional(),
  pleIds: z.array(id).max(200).optional(),
  tema: z.string().trim().max(200).optional(),
  serie: z.array(z.object({ pleId: id, valor: z.number().optional(), nota: z.string().max(300).optional() })).max(300).optional(),
  evidencies: z.array(refSchema).max(10).optional(),
});
export type ItemContext = z.infer<typeof itemContext>;

const llistaContext = z.array(itemContext).max(60).default([]);

export const analisiMultiV2Schema = z.object({
  versio: z.literal(2),
  /** Data de tall: fins a quin ple/dia arriba aquesta versió (YYYY-MM-DD) */
  dataTall: dataIso,
  /** Actualització incremental sobre la transversal vigent */
  base: z.object({
    /** Proposta MULTI vigent sobre la qual s'ha construït (null = primera versió) */
    propostaIdAnterior: id.nullable(),
    /** Plens que s'hi afegeixen respecte de l'anterior */
    pleIdsNous: z.array(id).max(1000).default([]),
  }),
  /** Cobertura COMPLETA: tots els plens que inclou aquesta versió (anteriors + nous) */
  pleIds: z.array(id).min(2).max(1000),
  titular: breu(200),
  resum: breu(1500),
  /** Indicadors de valoració (no els que calcula Clio). `clau` estable entre versions. */
  kpis: z
    .array(
      z.object({
        clau: clauEstable,
        titol: breu(120),
        valor: z.number(),
        unitat: breuOpt(20),
        grupId: id.optional(),
        regidorId: id.optional(),
        /** Si un valor més alt és bo (PUJA) o dolent (BAIXA) */
        sentitBo: z.enum(["PUJA", "BAIXA"]).optional(),
        nota: breuOpt(300),
      })
    )
    .max(12)
    .default([]),
  /** Sèries temporals per ple. Amplia la sèrie de la versió anterior (mateixa `clau`). */
  indicadors: z
    .array(
      z.object({
        clau: clauEstable,
        titol: breu(120),
        unitat: breuOpt(20),
        grupId: id.optional(),
        regidorId: id.optional(),
        tema: breuOpt(200),
        serie: z.array(z.object({ pleId: id, valor: z.number(), nota: breuOpt(300) })).max(300),
      })
    )
    .max(80)
    .default([]),
  /** Què hi ha de nou des de la versió anterior */
  novetats: z
    .array(
      z.object({
        tipus: z.enum(TIPUS_NOVETAT),
        titol: breu(200),
        descripcio: breuOpt(600),
        grupIds: z.array(id).max(20).optional(),
        regidorIds: z.array(id).max(30).optional(),
        refs,
      })
    )
    .max(60)
    .default([]),
  /** Verificació dels compromisos pendents contra els plens nous (s'apliquen en acceptar-la) */
  verificacionsCompromisos: z.array(verificacioSchema).max(500).default([]),
  /** Verificació de fets: afirmacions fetes als plens contrastades amb fonts */
  verificacions: z
    .array(
      z.object({
        afirmacio: breu(600),
        autorRegidorId: id.optional(),
        grupId: id.optional(),
        ref: refSchema,
        tema: breuOpt(200),
        tipus: z.enum(TIPUS_AFIRMACIO),
        veredicte: z.enum(VEREDICTE).default("INVERIFICABLE"),
        /** 0 … 1 */
        confianca: zeroU,
        evidencia: breu(1200),
        fonts: z
          .array(
            z.object({
              tipus: z.enum(TIPUS_FONT),
              pleId: id.optional(),
              decretId: id.optional(),
              compromisId: id.optional(),
              url: z.string().trim().url().max(500).optional(),
              inici: seg.optional(),
              extracte: breuOpt(600),
            })
          )
          .max(10)
          .default([]),
        dadaCorrecta: breuOpt(600),
      })
    )
    .max(150)
    .default([]),
  contradiccionsTransversals: z
    .array(
      z.object({
        regidorId: id.optional(),
        grupId: id.optional(),
        tema: breu(200),
        tipus: z.enum(TIPUS_CONTRADICCIO),
        abans: refAmbText,
        despres: refAmbText,
        /** 0 … 1 */
        gravetat: zeroU,
        /** Es pot fer servir políticament (ho ha de poder sostenir un portaveu) */
        explotable: z.boolean().default(false),
        nota: breuOpt(600),
      })
    )
    .max(100)
    .default([]),
  /** Oportunitats per al NOSTRE grup (grup marcat com a propi a Clio) */
  oportunitats: z
    .array(
      z.object({
        titol: breu(200),
        tipus: z.enum(TIPUS_OPORTUNITAT),
        tema: breu(200),
        contraGrupId: id.optional(),
        contraRegidorId: id.optional(),
        prioritat: z.enum(PRIORITAT),
        impacte: zeroU,
        urgencia: zeroU,
        accioSuggerida: breu(800),
        missatgeClau: breuOpt(300),
        refs,
      })
    )
    .max(60)
    .default([]),
  /** Punts febles del NOSTRE grup que els altres poden atacar */
  vulnerabilitats: z
    .array(
      z.object({
        titol: breu(200),
        tema: breu(200),
        risc: breu(600),
        probabilitatAtac: zeroU,
        origen: z.enum(ORIGEN_VULNERABILITAT),
        argumentContrari: breu(600),
        resposta: breu(800),
        refs,
      })
    )
    .max(60)
    .default([]),
  alertes: z
    .array(
      z.object({
        tipus: z.enum(TIPUS_ALERTA),
        nivell: z.enum(PRIORITAT),
        grupIds: z.array(id).max(20).optional(),
        regidorIds: z.array(id).max(30).optional(),
        metrica: z.object({ nom: breu(120), abans: z.number(), ara: z.number() }).optional(),
        text: breu(600),
        refs,
      })
    )
    .max(40)
    .default([]),
  /** Postura de cada grup per tema: -1 (en contra) … 1 (a favor) */
  posicionsTema: z
    .array(
      z.object({
        tema: breu(200),
        posicions: z
          .array(z.object({ grupId: id, postura: sentiment, estabilitat: zeroU, refs }))
          .max(30),
      })
    )
    .max(40)
    .default([]),
  canvisVot: z
    .array(
      z.object({
        grupId: id,
        tema: breu(200),
        abans: refAmbSentit,
        despres: refAmbSentit,
        motiuDeclarat: breuOpt(600),
        coherent: z.boolean(),
      })
    )
    .max(100)
    .default([]),
  /** Propostes rebutjades i aprovades després (potser presentades per un altre grup) */
  propostesRecuperades: z
    .array(
      z.object({
        titol: breu(300),
        rebutjada: refSchema.extend({ proposantGrupId: id.optional() }),
        aprovada: refSchema.extend({ proposantGrupId: id.optional() }),
        /** L'aprova un altre grup com si fos seva */
        apropiacio: z.boolean().default(false),
        nota: breuOpt(600),
      })
    )
    .max(60)
    .default([]),
  aliances: z
    .array(
      z.object({
        grupIds: z.array(id).min(2).max(10),
        tipus: z.enum(TIPUS_ALIANCA),
        /** 0 … 100 */
        forca: z.number().min(0).max(100),
        temes: z.array(breu(200)).max(10).default([]),
        nota: breuOpt(600),
        refs,
      })
    )
    .max(40)
    .default([]),
  prediccions: z
    .array(
      z.object({
        tema: breu(200),
        grupId: id,
        sentitPrevist: z.enum(SENTIT_VOT),
        probabilitat: zeroU,
        basatEn: breu(600),
      })
    )
    .max(60)
    .default([]),
  citesClau: z
    .array(
      z.object({
        regidorId: id,
        ref: refSchema,
        cita: breu(600),
        tema: breu(200),
        us: z.enum(US_CITA),
        impacte: zeroU,
      })
    )
    .max(60)
    .default([]),
  argumentari: z
    .array(
      z.object({
        tema: breu(200),
        dadesClau: z.array(z.object({ dada: breu(300), valor: breu(100), ref: refSchema.optional() })).max(10).default([]),
        missatges: z.array(breu(300)).max(6).default([]),
        contraarguments: z.array(z.object({ argument: breu(400), resposta: breu(600) })).max(8).default([]),
      })
    )
    .max(20)
    .default([]),
  cronologia: z
    .array(z.object({ data: z.string().max(20), pleId: id.optional(), titol: breu(300), descripcio: breuOpt(1200), inici: seg.optional() }))
    .max(300)
    .default([]),
  // Context (llistes de text de la v1): opcionals i curtes
  temesPrioritaris: z.array(z.object({ grupId: id, temes: z.array(breu(200)).max(30) })).max(60).default([]),
  evolucioPosicionament: llistaContext,
  sintoniaGovernOposicio: llistaContext,
  evolucioDiscurs: llistaContext,
  regidorsActius: llistaContext,
  temesRecurrents: llistaContext,
  evolucioConfrontacio: llistaContext,
  canvisPrioritats: llistaContext,
  canvisDiscurs: llistaContext,
  limitacions: z.array(breu(600)).max(30).default([]),
});

export type AnalisiMultiV2 = z.infer<typeof analisiMultiV2Schema>;

/** Accepta la v1 (anàlisis antigues) i la v2. Els enviaments nous han de ser v2. */
export const analisiMultiSchema = z.discriminatedUnion("versio", [analisiMultiV1Schema, analisiMultiV2Schema]);
export type AnalisiMulti = z.infer<typeof analisiMultiSchema>;

/** Llistes de context de la v2 (text, plegades a la UI). */
export const CLAUS_CONTEXT = [
  "evolucioPosicionament",
  "sintoniaGovernOposicio",
  "evolucioDiscurs",
  "regidorsActius",
  "temesRecurrents",
  "evolucioConfrontacio",
  "canvisPrioritats",
  "canvisDiscurs",
] as const;
export type ClauContext = (typeof CLAUS_CONTEXT)[number];

/**
 * Transversal normalitzada per a la UI: sempre amb forma v2. Una v1 antiga
 * s'adapta (llistes noves buides) i conserva les llistes de text que no tenen
 * equivalent estructurat a `v1Llistes` i la matriu de coincidències de la IA.
 */
export type AnalisiMultiNorm = AnalisiMultiV2 & {
  v1Llistes: Array<{ clau: string; items: ItemContext[] }>;
  coincidenciesVotV1: AnalisiMultiV1["coincidenciesVot"];
};

function multiBuida(): AnalisiMultiV2 {
  return {
    versio: 2, dataTall: "", base: { propostaIdAnterior: null, pleIdsNous: [] }, pleIds: [], titular: "", resum: "",
    kpis: [], indicadors: [], novetats: [], verificacionsCompromisos: [], verificacions: [], contradiccionsTransversals: [],
    oportunitats: [], vulnerabilitats: [], alertes: [], posicionsTema: [], canvisVot: [], propostesRecuperades: [], aliances: [],
    prediccions: [], citesClau: [], argumentari: [], cronologia: [], temesPrioritaris: [], evolucioPosicionament: [],
    sintoniaGovernOposicio: [], evolucioDiscurs: [], regidorsActius: [], temesRecurrents: [], evolucioConfrontacio: [],
    canvisPrioritats: [], canvisDiscurs: [], limitacions: [],
  };
}

/** Converteix una transversal guardada (v1 o v2) a la forma v2 per a la UI. null si no es pot llegir. */
export function normalitzaMulti(raw: unknown): { analisi: AnalisiMultiNorm; v1: boolean } | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.versio === 2) {
    const r = analisiMultiV2Schema.safeParse(raw);
    // Validada en enviar-la: si ara falla (p. ex. un límit nou), la mostrem igualment
    const a = r.success ? r.data : ({ ...multiBuida(), ...(o as Partial<AnalisiMultiV2>) } as AnalisiMultiV2);
    return { v1: false, analisi: { ...a, v1Llistes: [], coincidenciesVotV1: [] } };
  }
  const r = analisiMultiV1Schema.safeParse(raw);
  const v = r.success ? r.data : ({ ...(o as Partial<AnalisiMultiV1>) } as AnalisiMultiV1);
  const llista = (x: unknown): ItemContext[] =>
    (Array.isArray(x) ? x : [])
      .filter((i): i is Record<string, unknown> => !!i && typeof i === "object" && typeof (i as { descripcio?: unknown }).descripcio === "string")
      .map((i) => ({
        titol: typeof i.titol === "string" ? i.titol : undefined,
        descripcio: i.descripcio as string,
        grupIds: Array.isArray(i.grupIds) ? (i.grupIds as string[]) : undefined,
        regidorIds: Array.isArray(i.regidorIds) ? (i.regidorIds as string[]) : undefined,
        pleIds: Array.isArray(i.pleIds) ? (i.pleIds as string[]) : undefined,
        tema: typeof i.tema === "string" ? i.tema : undefined,
        serie: Array.isArray(i.serie) ? (i.serie as ItemContext["serie"]) : undefined,
      }));
  const resum = typeof v.resum === "string" ? v.resum : "";
  const primeraFrase = (/^[\s\S]*?[.!?](?=\s|$)/.exec(resum)?.[0] ?? resum).trim();
  const pleIds = Array.isArray(v.pleIds) ? v.pleIds : [];
  const base = multiBuida();
  return {
    v1: true,
    analisi: {
      ...base,
      pleIds,
      base: { propostaIdAnterior: null, pleIdsNous: pleIds },
      titular: primeraFrase.length > 200 ? `${primeraFrase.slice(0, 197)}…` : primeraFrase,
      resum,
      cronologia: Array.isArray(v.cronologia) ? v.cronologia : [],
      temesPrioritaris: Array.isArray(v.temesPrioritaris) ? v.temesPrioritaris : [],
      evolucioPosicionament: llista(v.evolucioPosicionament),
      sintoniaGovernOposicio: llista(v.sintoniaGovernOposicio),
      evolucioDiscurs: llista(v.evolucioDiscurs),
      regidorsActius: llista(v.regidorsActius),
      temesRecurrents: llista(v.temesRecurrents),
      evolucioConfrontacio: llista(v.evolucioConfrontacio),
      canvisPrioritats: llista(v.canvisPrioritats),
      canvisDiscurs: llista(v.canvisDiscurs),
      limitacions: Array.isArray(v.limitacions) ? v.limitacions : [],
      v1Llistes: [
        { clau: "aliances", items: llista(v.aliances) },
        { clau: "canvisVot", items: llista(v.canvisVot) },
        { clau: "propostesRecuperades", items: llista(v.propostesRecuperades) },
        { clau: "seguimentCompromisos", items: llista(v.seguimentCompromisos) },
      ].filter((l) => l.items.length > 0),
      coincidenciesVotV1: Array.isArray(v.coincidenciesVot) ? v.coincidenciesVot : [],
    },
  };
}

// ─── Aplicació de verificacions de compromisos (part pura) ───────────────────

/** Entrada de l'historial de seguiment d'un compromís (MunicipiCompromis.seguiment). */
export interface EntradaSeguiment {
  data: string;
  estat: EstatCompromis;
  nota: string;
  pleId?: string | null;
  inici?: number | null;
  cita?: string | null;
  origen: "IA" | "MANUAL";
  autor?: string | null;
  /** Proposta IA d'on surt (origen IA) */
  propostaId?: string | null;
  /** Fase de la proposta: SEGUIMENT o MULTI (transversal); DECRET = creuament IA amb un decret d'alcaldia */
  fase?: FaseAnalisi | "DECRET" | null;
  /** Decret d'alcaldia que l'evidencia (fase DECRET) */
  decretId?: string | null;
}

export type AccioVerificacio = "APLICA" | "NOMES_HISTORIAL" | "OMET";

/**
 * Decideix què fer amb una verificació IA d'un compromís:
 *   - OMET: la darrera entrada ja diu el mateix (estat, ple i moment): idempotent.
 *   - NOMES_HISTORIAL: la darrera entrada és MANUAL i posterior a la creació de la
 *     proposta: s'afegeix a l'historial però l'estat no canvia (mana la persona).
 *   - APLICA: s'afegeix a l'historial i el compromís passa a l'estat nou.
 */
export function decidirVerificacio(
  compromis: { estat: string; seguiment: unknown },
  v: Pick<Verificacio, "estat" | "pleId" | "inici">,
  propostaCreatedAt: Date | string
): { accio: AccioVerificacio; conflicteManual: boolean } {
  // Les entrades dels decrets (fase DECRET) són suggeriments: no compten com a darrera verificació
  const hist = (Array.isArray(compromis.seguiment) ? (compromis.seguiment as Partial<EntradaSeguiment>[]) : []).filter((e) => e?.fase !== "DECRET");
  const darrera = hist[hist.length - 1];
  if (darrera && darrera.estat === v.estat && (darrera.pleId ?? null) === (v.pleId ?? null) && (darrera.inici ?? null) === (v.inici ?? null)) {
    return { accio: "OMET", conflicteManual: false };
  }
  const creada = new Date(propostaCreatedAt).getTime();
  if (darrera?.origen === "MANUAL" && darrera.data && new Date(darrera.data).getTime() > creada && compromis.estat !== v.estat) {
    return { accio: "NOMES_HISTORIAL", conflicteManual: true };
  }
  return { accio: "APLICA", conflicteManual: false };
}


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

/**
 * Valida el contingut segons la fase. `nou: true` = enviament nou (la
 * transversal MULTI ha de ser v2); sense, s'accepten també les versions
 * antigues guardades (revalidació en acceptar-la).
 */
export function validarContingut(fase: FaseAnalisi, contingut: unknown, opts?: { nou?: boolean }) {
  if (fase === "PLE") return analisiPleSchema.safeParse(contingut);
  if (fase === "MULTI") return opts?.nou ? analisiMultiV2Schema.safeParse(contingut) : analisiMultiSchema.safeParse(contingut);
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
  conegut: { grups: Set<string>; regidors: Set<string>; plens: Set<string>; compromisos?: Set<string>; propostes?: Set<string> }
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
    // contraGrupId, proposantGrupId, aGrupId... (decretId no es comprova: els decrets tenen el seu propi mòdul)
    if (/grup(Id|A|B|Dominant)$/i.test(clau) && !conegut.grups.has(v)) avisos.add(`Grup desconegut: ${v}`);
    if (/RegidorId$|^regidorId$/i.test(clau) && !conegut.regidors.has(v)) avisos.add(`Regidor desconegut: ${v}`);
    if (/^pleId$/.test(clau) && !conegut.plens.has(v)) avisos.add(`Ple desconegut: ${v}`);
    if (/^propostaIdAnterior$/.test(clau) && conegut.propostes && !conegut.propostes.has(v)) avisos.add(`Proposta anterior desconeguda: ${v}`);
    if (/^compromisId$/.test(clau) && conegut.compromisos && !conegut.compromisos.has(v)) avisos.add(`Compromís desconegut: ${v}`);
  };
  visita(contingut, "");
  // També dins de llistes d'ids
  const llistes = (v: unknown, clau: string) => {
    if (Array.isArray(v) && /^(grupIds|regidorIds|pleIds|pleIdsNous)$/.test(clau)) {
      for (const x of v) {
        if (typeof x !== "string") continue;
        if (clau === "grupIds" && !conegut.grups.has(x)) avisos.add(`Grup desconegut: ${x}`);
        if (clau === "regidorIds" && !conegut.regidors.has(x)) avisos.add(`Regidor desconegut: ${x}`);
        if ((clau === "pleIds" || clau === "pleIdsNous") && !conegut.plens.has(x)) avisos.add(`Ple desconegut: ${x}`);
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
 * GET  /api/municipi/{slug}/plens/ia/multi?propostaId=                 (plens VIEW) → MultiResponse
 *      Transversal vigent (o la versió indicada), normalitzada a v2, amb la cobertura, les versions,
 *      els indicadors calculats per Clio en directe (`calcul`) i congelats (`calculVersio`) i la
 *      diferència respecte la versió anterior.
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

/** Compromís que canviarà en acceptar una proposta MULTI (v2) o SEGUIMENT. */
export interface CompromisAfectat {
  id: string;
  numero: number;
  text: string;
  estatActual: EstatCompromis;
  estatNou: EstatCompromis;
  /** Un humà l'ha actualitzat després que arribés la proposta: es desarà a l'historial però no en canviarà l'estat */
  conflicteManual: boolean;
  accio: AccioVerificacio;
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
  /** Fases MULTI i SEGUIMENT: compromisos que canviaran en acceptar-la */
  compromisosAfectats?: CompromisAfectat[];
}

/** Versió de la transversal (cada proposta MULTI acceptada, també les substituïdes). */
export interface VersioMulti {
  propostaId: string;
  acceptadaAt: string | null;
  nPlens: number;
  model: string | null;
  titular: string | null;
  vigent: boolean;
}

export type MotiuPendent = "NOU" | "REANALITZAT" | "SENSE_ANALISI";

export interface DiffKpi {
  clau: string;
  titol: string;
  abans: number | null;
  ara: number | null;
  delta: number | null;
  /** IA (kpis de la transversal) o CLIO (calculats) */
  origen: "IA" | "CLIO";
  sentitBo?: "PUJA" | "BAIXA";
  unitat?: string;
}

export interface MultiResponse {
  vigent: AnalisiMultiNorm | null;
  /** La versió mostrada era v1 (anàlisi antiga) */
  v1: boolean;
  acceptadaAt: string | null;
  propostaId: string | null;
  /** És la versió vigent (no una d'anterior seleccionada) */
  esVigent: boolean;
  versions: VersioMulti[];
  cobertura: {
    /** Plens transcrits del municipi */
    total: number;
    inclosos: number;
    pendents: Array<{ pleId: string; titol: string | null; dataPle: string | null; motiu: MotiuPendent }>;
  };
  /** Indicadors calculats per Clio ARA (sempre al dia, encara que no hi hagi transversal nova) */
  calcul: import("./municipi-plens-multi-calc").CalculMulti;
  /** Indicadors calculats per Clio en acceptar aquesta versió */
  calculVersio: import("./municipi-plens-multi-calc").CalculMulti | null;
  /** Diferència respecte la versió anterior */
  diff: {
    anteriorPropostaId: string | null;
    anteriorAcceptadaAt: string | null;
    plensNous: string[];
    kpis: DiffKpi[];
    verificacionsAplicades: number;
  } | null;
  /** clau → valor a cada versió (kpis de la IA i, amb el prefix «clio:», els de Clio) */
  evolucioKpis: Record<string, Array<{ propostaId: string; acceptadaAt: string | null; valor: number }>>;
  /** Grup marcat com a propi («el nostre grup») */
  grupPropiId: string | null;
  /** Regidors «nostres» (grup propi + marcats individualment, p. ex. no adscrits) */
  regidorsPropisIds: string[];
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
  seguiment: EntradaSeguiment[];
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
