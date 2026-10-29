/**
 * Reunions — informes IA: ANÀLISI PRÈVIA i CONCLUSIONS. Mòdul PUR (client i
 * servidor): esquemes zod, normalització tolerant, validació de referències,
 * prompts del model de Clio i guies per a l'MCP.
 *
 * Mateix patró que la preparació i les conclusions del ple
 * (lib/municipi-preparacio.ts, lib/municipi-conclusions.ts): la IA cita les fonts
 * amb els ids del dossier, i Clio descarta els ids inventats amb un avís.
 * Les DISCREPÀNCIES (el que un participant ha dit a la reunió vs el que havia
 * dit abans) sempre porten la font anterior; sense font verificable, es descarten.
 */

import { z } from "zod";
import { coaccionarEsquema, esPla, fmtCami, parseJSONTolerant, PRIORITAT, SEMAFOR, ACCIO_RECOMANADA, type AvisRef } from "./municipi-preparacio";
import { ENCERT_PREVISIO, ESTAT_FORMULACIO, ESTAT_RISC, TO_INTERVENCIO, VALORACIO_RESPOSTA } from "./municipi-conclusions";
import { ESTIL_COMUNICATIU } from "./municipi-regidor-perfil";
import { BANDOLS } from "./municipi-reunions";

export const REUNIO_INFORME_VERSIO = 1;

// ─── Enums ────────────────────────────────────────────────────────────────────

export const TIPUS_FONT_REUNIO = [
  "TRANSCRIPCIO", "ACTA", "NOTES", "RECURS", "FITXA", "PREVIA",
  "PLE", "INTERVENCIO", "DECRET", "JUNTA_ACORD", "COMPROMIS", "CONEIXEMENT", "MOCIO",
  "PREPARACIO", "REUNIO", "PERFIL", "FITXA_REGIDOR", "WEB", "ALTRE",
] as const;
export const TIPUS_OBJECTIU = ["INFORMACIO", "DOCUMENTACIO", "COMPROMIS", "CONCESSIO", "POSICIONAMENT", "RELACIO", "VERIFICACIO", "ALTRE"] as const;
export const TIPUS_PREGUNTA_REUNIO = ["OBERTA", "TANCADA", "DADA", "VERIFICACIO", "COMPROMIS", "PRESSIO", "SEGUIMENT"] as const;
export const PALANCA = ["DADA", "PROMESA_INCOMPLERTA", "CONTRADICCIO", "VOT_PLE", "TERMINI_LEGAL", "OPINIO_PUBLICA", "INFORME_TECNIC", "ALTRE"] as const;
export const ACTITUD_PREVISTA = ["COOPERATIVA", "NEUTRA", "DEFENSIVA", "EVASIVA", "HOSTIL", "DESCONEGUDA"] as const;
export const INFLUENCIA = ["ALTA", "MITJANA", "BAIXA"] as const;
export const ROL_NOSTRE = ["PORTAVEU", "TECNIC", "PREGUNTES", "PRESA_NOTES", "POLI_BO", "POLI_DOLENT", "OBSERVADOR", "ALTRE"] as const;
export const TIPUS_RISC_REUNIO = ["TRAMPA", "COMPROMIS_NOSTRE", "FILTRACIO", "DIVISIO_INTERNA", "MANCA_INFO", "REPUTACIONAL", "JURIDIC", "TEMPS", "ALTRE"] as const;
export const RESULTAT_GLOBAL = ["EXIT", "EXIT_PARCIAL", "SENSE_RESULTAT", "NEGATIU", "DESCONEGUT"] as const;
export const ESTAT_OBJECTIU = ["ASSOLIT", "PARCIAL", "NO_ASSOLIT", "NO_TRACTAT", "DESCONEGUT"] as const;
export const TRACTAT = ["SI", "PARCIAL", "NO"] as const;
export const FERMESA = ["FERM", "CONDICIONAT", "VAG", "IMPLICIT"] as const;
export const TO_REUNIO = ["CORDIAL", "CONSTRUCTIU", "TECNIC", "FORMAL", "TENS", "HOSTIL", "EVASIU", "CANVIANT"] as const;
export const TIPUS_MOMENT = ["TENSIO", "ACOSTAMENT", "ATAC", "CONCESSIO", "EVASIO", "ANUNCI", "SORPRESA", "ACORD", "RUPTURA"] as const;
export const POSTURA = ["A_FAVOR", "EN_CONTRA", "AMBIGUA", "CANVIANT", "CONDICIONADA", "NO_ES_POSICIONA"] as const;
export const TIPUS_COMPROMIS_REUNIO = ["ACCIO", "INFORMACIO", "DOCUMENT", "REUNIO", "VOT", "ESTUDI", "ESMENA", "COMUNICACIO", "ALTRE"] as const;
export const TIPUS_DISCREPANCIA = [
  "CONTRADICCIO_DIRECTA", "CANVI_POSICIO", "MATISACIO", "INCOMPLIMENT_COMPROMIS", "DADA_DIFERENT", "PROMESA_REPETIDA",
  "DIFERENT_DEL_VOT", "DIFERENT_DEL_DECRET", "DIFERENT_DE_REUNIO_ANTERIOR", "ALTRE",
] as const;
export const ACCIO_SEGUIMENT = [...ACCIO_RECOMANADA, "REUNIO_SEGUIMENT", "CORREU", "TRUCADA", "DOCUMENT_INTERN"] as const;
export const TIPUS_AFIRMACIO = ["POSICIO", "DADA", "PROMESA", "COMPROMIS", "CRITICA"] as const;

// ─── Peces comunes ────────────────────────────────────────────────────────────

const idClio = z.string().trim().min(1).max(80);
const txt = (max = 4000) => z.string().trim().min(1).max(max);
const optTxt = (max = 4000) => txt(max).optional();
const llista = (max = 20, mida = 1000) => z.array(txt(mida)).max(max).default([]);
const gravetat = z.number().int().min(1).max(3).describe("1 baixa, 2 mitjana, 3 alta");
const nota = z.number().min(0).max(10).describe("Nota de 0 a 10");
const percentatge = z.number().min(0).max(100).describe("Percentatge 0-100");
const segons = z.number().min(0).max(24 * 3600).describe("Segon de la gravació de la reunió (només de la transcripció)");
const data = z.string().trim().max(40).describe("Data YYYY-MM-DD o expressió breu ('abans del ple', 'aquesta setmana')");

export const refFontReunioSchema = z
  .object({
    tipus: z.enum(TIPUS_FONT_REUNIO),
    id: idClio.optional().describe("Id TAL COM APAREIX al dossier (mai inventat)"),
    titol: optTxt(300),
    cita: optTxt(1200).describe("Cita LITERAL"),
    inici: segons.optional().describe("TRANSCRIPCIO/PLE: segon"),
    segment: z.number().int().min(0).max(200_000).optional().describe("TRANSCRIPCIO: índex del segment"),
    data: optTxt(40).describe("Data de la font (YYYY-MM-DD)"),
    url: z.string().trim().max(600).optional(),
  })
  .describe("Font citada");
export type RefFontReunio = z.infer<typeof refFontReunioSchema>;
const fonts = (d = "Fonts (ids del dossier)") => z.array(refFontReunioSchema).max(30).default([]).describe(d);

/** Qui: participant de la reunió, regidor i/o grup de parlants */
export const quiSchema = z
  .object({
    participantId: idClio.optional().describe("Id del participant de la reunió (del dossier)"),
    regidorId: idClio.optional(),
    grupParlantsId: idClio.optional().describe("Bloc de parlants («Govern», «Nosaltres»...)"),
    grupId: idClio.optional().describe("Grup municipal"),
    nosaltres: z.boolean().optional(),
    nom: optTxt(200),
  })
  .describe("Qui");
export type QuiReunio = z.infer<typeof quiSchema>;

const citaSchema = z.object({ text: txt(1200), qui: quiSchema.optional(), inici: segons.optional(), segment: z.number().int().min(0).optional() });

// ─── ANÀLISI PRÈVIA ───────────────────────────────────────────────────────────

export const analisiPreviaSchema = z.object({
  versio: z.literal(1),
  metadades: z
    .object({
      reunioId: idClio.optional(),
      municipi: optTxt(200),
      dataReunio: optTxt(40),
      generatPer: optTxt(120),
      dataGeneracio: optTxt(40),
    })
    .optional(),
  resumExecutiu: z
    .object({
      titular: txt(300).describe("Una frase: què ens hi juguem"),
      situacio: optTxt(1500),
      objectiuPrincipal: optTxt(600),
      resultatIdeal: optTxt(600),
      resultatMinimAcceptable: optTxt(600),
      expectativa: z.enum(SEMAFOR).default("GROC").describe("Probabilitat d'obtenir el que volem"),
      claus: llista(6, 600),
    })
    .optional(),
  context: z
    .object({
      deQueVa: optTxt(3000),
      perQueAra: optTxt(1200),
      antecedents: z.array(z.object({ data: data.optional(), text: txt(1000), fonts: fonts() })).max(20).default([]),
      calendari: z.array(z.object({ data: data, fet: txt(400), rellevancia: optTxt(400) })).max(15).default([]).describe("Terminis: ple de votació, al·legacions, comissió informativa..."),
      dadesClau: z.array(z.object({ etiqueta: txt(200), valor: txt(200), context: optTxt(500), fonts: fonts() })).max(30).default([]),
      marcNormatiu: llista(10, 600),
    })
    .optional(),
  objectius: z
    .array(
      z.object({
        id: txt(40).describe("o1, o2... (es referencia a les conclusions)"),
        titol: txt(300),
        descripcio: optTxt(1000),
        tipus: z.enum(TIPUS_OBJECTIU).default("INFORMACIO"),
        prioritat: z.enum(PRIORITAT).default("MITJANA"),
        temaId: idClio.optional(),
        comMesurar: optTxt(500).describe("Com sabrem que s'ha assolit"),
      })
    )
    .max(20)
    .default([]),
  temes: z
    .array(
      z.object({
        temaId: idClio.optional(),
        titol: txt(400),
        prioritat: z.enum(PRIORITAT).default("MITJANA"),
        situacio: optTxt(2000),
        queSabem: llista(12, 800),
        queNoSabem: llista(12, 800),
        posicioNostra: optTxt(1200),
        posicioPrevistaInterlocutors: z.array(z.object({ qui: quiSchema, postura: z.enum(POSTURA).optional(), text: txt(800), fonts: fonts() })).max(10).default([]),
        preguntes: z
          .array(
            z.object({
              pregunta: txt(800),
              tipus: z.enum(TIPUS_PREGUNTA_REUNIO).default("OBERTA"),
              destinatari: quiSchema.optional(),
              perQue: optTxt(600),
              ordre: z.number().int().min(1).optional(),
              respostaEsperada: optTxt(600),
              siEvita: optTxt(600).describe("Repregunta si la resposta és evasiva"),
              prioritat: z.enum(PRIORITAT).default("MITJANA"),
              fonts: fonts(),
            })
          )
          .max(25)
          .default([]),
        puntsPressio: llista(8, 600),
        documentsADemanar: llista(10, 400),
        fonts: fonts(),
      })
    )
    .max(30)
    .default([]),
  interlocutors: z
    .array(
      z.object({
        participantId: idClio.optional(),
        regidorId: idClio.optional(),
        nom: optTxt(200),
        bandol: z.enum(BANDOLS).optional(),
        rolIInfluencia: optTxt(600),
        influencia: z.enum(INFLUENCIA).optional(),
        quiDecideix: z.boolean().optional(),
        perfil: optTxt(1500).describe("Estil i personalitat (perfil IA i fitxa)"),
        estilComunicacio: llista(6, 300),
        interessos: llista(8, 400),
        previsioActitud: z.enum(ACTITUD_PREVISTA).default("DESCONEGUDA"),
        posicionsPrevies: z
          .array(z.object({ temaId: idClio.optional(), tema: optTxt(300), posicio: txt(800), data: data.optional(), cita: optTxt(1000), fonts: fonts() }))
          .max(20)
          .default([])
          .describe("Què ha dit ABANS (plens, intervencions, reunions anteriors) — amb cita i font"),
        compromisosPrevis: z.array(z.object({ text: txt(800), estat: optTxt(60), compromisId: idClio.optional(), fonts: fonts() })).max(20).default([]),
        contradiccionsPrevies: z.array(z.object({ titol: txt(300), descripcio: optTxt(1000), fonts: fonts() })).max(15).default([]),
        puntsForts: llista(6, 400),
        puntsFebles: llista(6, 400),
        comAbordar: optTxt(1200),
        evitar: llista(6, 400),
      })
    )
    .max(20)
    .default([]),
  estrategia: z
    .object({
      enfocament: optTxt(1500),
      toRecomanat: optTxt(400),
      ordreTemes: z.array(idClio).max(30).default([]).describe("temaId en l'ordre recomanat"),
      obertura: optTxt(1000),
      tancament: optTxt(1000).describe("Com tancar: compromís concret, responsable i data"),
      liniesVermelles: llista(10, 500),
      concessionsPossibles: z.array(z.object({ que: txt(500), aCanviDe: optTxt(500), limit: optTxt(400) })).max(10).default([]),
      alternativa: optTxt(800).describe("Què fem si no hi ha acord: moció, pregunta al ple, premsa..."),
      repartimentRols: z
        .array(z.object({ participantId: idClio.optional(), nom: optTxt(200), rol: z.enum(ROL_NOSTRE).default("ALTRE"), temes: z.array(idClio).max(20).default([]), notes: optTxt(400) }))
        .max(10)
        .default([]),
      gestioTemps: optTxt(600),
      queNoDir: llista(8, 400),
    })
    .optional(),
  argumentari: z
    .array(
      z.object({
        temaId: idClio.optional(),
        missatge: txt(600),
        arguments: llista(8, 600),
        dades: llista(6, 400),
        objeccions: z.array(z.object({ objeccio: txt(600), resposta: txt(1000), fonts: fonts() })).max(10).default([]),
        fonts: fonts(),
      })
    )
    .max(20)
    .default([]),
  puntsPressio: z
    .array(
      z.object({
        titol: txt(300),
        descripcio: optTxt(1000),
        palanca: z.enum(PALANCA).default("ALTRE"),
        quanUsarlo: optTxt(500),
        gravetat: gravetat.default(2),
        destinatari: quiSchema.optional(),
        fonts: fonts(),
      })
    )
    .max(20)
    .default([]),
  riscos: z
    .array(
      z.object({
        titol: txt(300),
        tipus: z.enum(TIPUS_RISC_REUNIO).default("ALTRE"),
        probabilitat: gravetat.default(2),
        impacte: gravetat.default(2),
        mitigacio: optTxt(800),
        fonts: fonts(),
      })
    )
    .max(15)
    .default([]),
  checklist: z.array(z.object({ tasca: txt(400), responsable: optTxt(200), termini: data.optional(), fet: z.boolean().default(false) })).max(30).default([]),
  guiaPresaNotes: z.object({ queAnotar: llista(12, 300), senyals: llista(10, 300).describe("Senyals verbals/no verbals a vigilar") }).optional(),
  seguimentPrevist: llista(10, 500),
  limitacions: llista(15, 800),
  fontsConsultades: z.array(refFontReunioSchema).max(200).default([]),
});
export type AnalisiPrevia = z.infer<typeof analisiPreviaSchema>;

// ─── CONCLUSIONS ──────────────────────────────────────────────────────────────

const estilSchema = z
  .object(Object.fromEntries(ESTIL_COMUNICATIU.map((d) => [d, z.number().min(0).max(100).optional()])) as Record<(typeof ESTIL_COMUNICATIU)[number], z.ZodOptional<z.ZodNumber>>)
  .describe("Mateixes dimensions que el perfil de regidor (0-100) observades A LA REUNIÓ");

export const conclusionsReunioSchema = z.object({
  versio: z.literal(1),
  metadades: z
    .object({
      reunioId: idClio.optional(),
      previaId: idClio.optional(),
      versioTranscripcio: z.number().int().optional(),
      generatPer: optTxt(120),
      dataGeneracio: optTxt(40),
    })
    .optional(),
  resumExecutiu: z
    .object({
      titular: txt(300),
      resultatGlobal: z.enum(RESULTAT_GLOBAL).default("DESCONEGUT"),
      valoracio: z.object({ nota: nota.optional(), semafor: z.enum(SEMAFOR).default("GROC"), explicacio: optTxt(1200) }).optional(),
      aconseguit: llista(10, 600).describe("Què hem aconseguit"),
      noAconseguit: llista(10, 600).describe("Què no hem aconseguit"),
      obert: llista(10, 600).describe("Què queda obert"),
      claus: llista(8, 600),
      fraseResum: optTxt(400),
    })
    .optional(),
  dadesReunio: z
    .object({
      data: optTxt(40),
      horaInici: optTxt(10),
      horaFi: optTxt(10),
      duradaMinuts: z.number().int().min(0).optional(),
      assistencia: z.array(z.object({ participantId: idClio.optional(), nom: optTxt(200), present: z.boolean().default(true), parcial: optTxt(300) })).max(40).default([]),
      noPrevistos: z.array(z.object({ nom: txt(200), rol: optTxt(200), participantId: idClio.optional() })).max(10).default([]),
      ambient: optTxt(1000),
      incidencies: llista(10, 600),
    })
    .optional(),
  acords: z
    .array(
      z.object({
        titol: txt(400),
        descripcio: optTxt(1500),
        temaId: idClio.optional(),
        fermesa: z.enum(FERMESA).default("VAG"),
        explicit: z.boolean().default(true),
        parts: z.array(quiSchema).max(20).default([]),
        condicions: optTxt(800),
        cites: z.array(citaSchema).max(6).default([]),
        fonts: fonts(),
      })
    )
    .max(30)
    .default([]),
  desacords: z
    .array(
      z.object({
        titol: txt(400),
        temaId: idClio.optional(),
        posicions: z.array(z.object({ qui: quiSchema, posicio: txt(800), inici: segons.optional(), cita: optTxt(1000) })).max(10).default([]),
        motiu: optTxt(1000),
        intensitat: gravetat.optional(),
        recuperable: z.enum(["SI", "POTSER", "NO"]).default("POTSER"),
        comDesbloquejar: optTxt(800),
        fonts: fonts(),
      })
    )
    .max(30)
    .default([]),
  temes: z
    .array(
      z.object({
        temaId: idClio.optional(),
        titol: txt(400),
        tractat: z.enum(TRACTAT).default("SI"),
        resum: optTxt(2500),
        resultat: optTxt(1000),
        objectius: z
          .array(z.object({ objectiuId: idClio.optional(), titol: optTxt(300), estat: z.enum(ESTAT_OBJECTIU).default("DESCONEGUT"), comentari: optTxt(600) }))
          .max(10)
          .default([]),
        preguntes: z
          .array(
            z.object({
              pregunta: txt(800),
              preparada: z.boolean().default(false),
              estat: z.enum(ESTAT_FORMULACIO).default("DESCONEGUT"),
              resposta: optTxt(1500),
              valoracio: z.enum(VALORACIO_RESPOSTA).default("DESCONEGUT"),
              qui: quiSchema.optional(),
              inici: segons.optional(),
              fonts: fonts(),
            })
          )
          .max(30)
          .default([]),
        informacioNova: llista(12, 800),
        dadesNoves: z.array(z.object({ etiqueta: txt(200), valor: txt(200), qui: quiSchema.optional(), inici: segons.optional() })).max(20).default([]),
        fonts: fonts(),
      })
    )
    .max(30)
    .default([]),
  to: z
    .object({
      general: z.enum(TO_REUNIO).default("FORMAL"),
      descripcio: optTxt(1200),
      indicadors: z
        .object({
          cordialitat: z.number().min(0).max(1).optional(),
          tensio: z.number().min(0).max(1).optional(),
          formalitat: z.number().min(0).max(1).optional(),
          franquesa: z.number().min(0).max(1).optional(),
        })
        .optional(),
      perGrup: z.array(z.object({ grupParlantsId: idClio.optional(), nom: optTxt(200), to: z.enum(TO_REUNIO), descripcio: optTxt(600) })).max(10).default([]),
      evolucio: z.array(z.object({ inici: segons, to: z.enum(TO_REUNIO), desencadenant: optTxt(500) })).max(15).default([]),
      momentsClau: z
        .array(z.object({ inici: segons.optional(), tipus: z.enum(TIPUS_MOMENT), descripcio: txt(800), qui: z.array(quiSchema).max(6).default([]), cita: optTxt(1000) }))
        .max(20)
        .default([]),
    })
    .optional(),
  paraulesClau: z.array(z.object({ terme: txt(80), qui: z.array(quiSchema).max(6).default([]), vegades: z.number().int().min(0).optional(), context: optTxt(400), significat: optTxt(400) })).max(25).default([]),
  expressionsClau: z.array(z.object({ expressio: txt(400), qui: quiSchema.optional(), inici: segons.optional(), interpretacio: optTxt(600) })).max(25).default([]),
  participants: z
    .array(
      z.object({
        participantId: idClio.optional(),
        regidorId: idClio.optional(),
        nom: optTxt(200),
        bandol: z.enum(BANDOLS).optional(),
        grupParlantsId: idClio.optional(),
        rolALaReunio: optTxt(400),
        resum: optTxt(1500),
        posicions: z
          .array(z.object({ temaId: idClio.optional(), tema: optTxt(300), postura: z.enum(POSTURA).default("NO_ES_POSICIONA"), resum: txt(800), inici: segons.optional(), cita: optTxt(1000) }))
          .max(20)
          .default([]),
        estil: estilSchema.optional(),
        trets: llista(8, 120).describe("Trets d'estil a la reunió: «Dialogant», «Tècnica», «Evasiva en xifres»..."),
        estrategiaObservada: optTxt(800),
        interessosDetectats: llista(8, 400),
        respostaPressio: optTxt(600).describe("Com respon a la pressió"),
        comTractarProperaVegada: optTxt(800),
        puntsFebles: llista(6, 400),
        to: z.enum(TO_INTERVENCIO).optional(),
        evasives: z.number().int().min(0).optional(),
        coherenciaHistorial: z.object({ nivell: z.enum(INFLUENCIA), resum: optTxt(800) }).optional(),
        comparatPerfil: optTxt(800).describe("Diferències respecte del seu perfil habitual (si n'hi ha al dossier)"),
        fiabilitat: optTxt(600).describe("Probabilitat que compleixi el que ha dit"),
        citesDestacades: z.array(z.object({ text: txt(1200), inici: segons.optional(), segment: z.number().int().optional(), perQue: optTxt(400) })).max(8).default([]),
      })
    )
    .max(20)
    .default([]),
  grups: z
    .array(
      z.object({
        grupParlantsId: idClio.optional(),
        nom: optTxt(200),
        posicioComuna: optTxt(1200),
        cohesio: z.enum(INFLUENCIA).optional().describe("ALTA = sense fissures"),
        discrepanciesInternes: llista(6, 600),
        estrategia: optTxt(800),
        resultat: optTxt(800),
        compromisosIds: z.array(txt(40)).max(30).default([]),
      })
    )
    .max(10)
    .default([]),
  compromisos: z
    .array(
      z.object({
        id: txt(40).describe("c1, c2... (referenciat per grups i passos següents)"),
        text: txt(1200),
        qui: quiSchema.describe("Qui es compromet (participant, grup o nosaltres)"),
        aQui: quiSchema.optional(),
        que: optTxt(800),
        quan: data.optional(),
        condicions: optTxt(600),
        tipus: z.enum(TIPUS_COMPROMIS_REUNIO).default("ACCIO"),
        fermesa: z.enum(FERMESA).default("VAG"),
        verificable: z.boolean().default(true),
        propi: z.boolean().default(false).describe("true = compromís NOSTRE"),
        cita: optTxt(1200),
        inici: segons.optional(),
        segment: z.number().int().optional(),
        prioritatSeguiment: z.enum(PRIORITAT).default("MITJANA"),
        fonts: fonts(),
      })
    )
    .max(60)
    .default([]),
  pendents: z
    .array(z.object({ titol: txt(400), temaId: idClio.optional(), descripcio: optTxt(1000), responsable: quiSchema.optional(), termini: data.optional(), motiu: optTxt(600) }))
    .max(30)
    .default([]),
  seguentsPassos: z
    .array(
      z.object({
        tipus: z.enum(ACCIO_SEGUIMENT).default("SEGUIMENT"),
        titol: txt(400),
        descripcio: optTxt(1500),
        textProposat: optTxt(6000).describe("Correu, pregunta escrita, moció... llest"),
        responsable: quiSchema.optional(),
        termini: data.optional(),
        prioritat: z.enum(PRIORITAT).default("MITJANA"),
        compromisId: txt(40).optional(),
        properPle: z.boolean().default(false),
        fonts: fonts(),
      })
    )
    .max(40)
    .default([]),
  comparativaPreparacio: z
    .object({
      disponible: z.boolean().default(false),
      encertGlobal: percentatge.optional(),
      objectius: z.array(z.object({ objectiuId: idClio.optional(), titol: optTxt(300), estat: z.enum(ESTAT_OBJECTIU), resultat: optTxt(600), inici: segons.optional() })).max(20).default([]),
      actituds: z
        .array(
          z.object({
            participantId: idClio.optional(),
            prevista: z.enum(ACTITUD_PREVISTA).optional(),
            observada: z.enum(ACTITUD_PREVISTA).optional(),
            encert: z.enum(ENCERT_PREVISIO).default("SENSE_PREVISIO"),
            comentari: optTxt(500),
          })
        )
        .max(20)
        .default([]),
      preguntesPreparades: z.object({ formulades: z.number().int().min(0).optional(), total: z.number().int().min(0).optional(), evasives: z.number().int().min(0).optional() }).optional(),
      riscos: z.array(z.object({ titol: txt(300), estat: z.enum(ESTAT_RISC).default("DESCONEGUT"), comentari: optTxt(600) })).max(15).default([]),
      estrategiaSeguida: optTxt(1000),
      sorpreses: llista(10, 800),
      llicons: llista(10, 800),
    })
    .optional(),
  discrepancies: z
    .array(
      z.object({
        titol: txt(300),
        tipus: z.enum(TIPUS_DISCREPANCIA).default("ALTRE"),
        qui: quiSchema.describe("Participant (normalment regidor) que es contradiu"),
        temaId: idClio.optional(),
        araHaDit: z.object({ text: txt(1500).describe("Cita LITERAL de la reunió"), inici: segons.optional(), segment: z.number().int().optional() }),
        abansHaDit: z.object({
          text: txt(1500).describe("Cita o fet anterior"),
          data: data.optional(),
          font: refFontReunioSchema.describe("OBLIGATÒRIA: PLE (+inici), INTERVENCIO, COMPROMIS, DECRET, JUNTA_ACORD, REUNIO o RECURS del dossier"),
        }),
        explicacio: optTxt(1500),
        gravetat: gravetat.default(1),
        confianca: z.number().min(0).max(1).default(0.5),
        comVerificar: optTxt(600),
        usRecomanat: z.enum(ACCIO_SEGUIMENT).optional(),
      })
    )
    .max(40)
    .default([]),
  incoherenciesNostres: z
    .array(z.object({ titol: txt(300), descripcio: optTxt(1000), qui: quiSchema.optional(), inici: segons.optional(), risc: optTxt(600), fonts: fonts() }))
    .max(10)
    .default([]),
  actuacioNostra: z
    .object({
      valoracio: optTxt(1500),
      nota: nota.optional(),
      puntsForts: llista(8, 500),
      puntsMillorar: llista(8, 500),
      oportunitatsPerdudes: llista(8, 500),
      errors: llista(6, 500),
    })
    .optional(),
  recomanacionsPle: z
    .array(z.object({ titol: txt(400), descripcio: optTxt(1200), tipus: z.enum(ACCIO_SEGUIMENT).default("SEGUIMENT"), fonts: fonts() }))
    .max(15)
    .default([])
    .describe("Què portar al ple vinculat (si n'hi ha)"),
  observacionsTemps: optTxt(1200).describe("Interpretació del repartiment de temps (les xifres les calcula Clio)"),
  limitacions: llista(15, 800),
  fontsConsultades: z.array(refFontReunioSchema).max(200).default([]),
});
export type ConclusionsReunio = z.infer<typeof conclusionsReunioSchema>;

/** Pas 1 de les conclusions: afirmacions verificables de cada participant */
const afirmacioSchema = z.object({
  participantId: idClio.optional(),
  temaId: idClio.optional(),
  text: txt(800).describe("Què ha dit (cita o paràfrasi molt fidel)"),
  tipus: z.enum(TIPUS_AFIRMACIO).default("POSICIO"),
  inici: segons.optional(),
  segment: z.number().int().optional(),
});
export const extraccioSchema = z.object({ afirmacions: z.array(afirmacioSchema).max(60).default([]) });
export type ExtraccioReunio = z.infer<typeof extraccioSchema>;

// ─── Normalització ────────────────────────────────────────────────────────────

const ALIES: Record<string, string> = {
  FAVOR: "A_FAVOR", "A FAVOR": "A_FAVOR", CONTRA: "EN_CONTRA", "EN CONTRA": "EN_CONTRA", AMBIGU: "AMBIGUA",
  EXIT_TOTAL: "EXIT", PARCIAL_EXIT: "EXIT_PARCIAL", CONCRET: "FERM", VAGUE: "VAG", TENSA: "TENS", HOSTILITAT: "HOSTIL",
};

function normalitzar<T>(schema: z.ZodType<T>, raw: unknown, embolcalls: string[]): { valor: T | null; errors: string[] } {
  const errors: string[] = [];
  let pres: unknown = raw;
  if (typeof pres === "string") {
    pres = parseJSONTolerant(pres);
    if (pres === undefined) return { valor: null, errors: ["La resposta no és un JSON vàlid"] };
  }
  if (esPla(pres) && !("versio" in pres)) {
    for (const k of embolcalls) {
      const dins: unknown = (pres as Record<string, unknown>)[k];
      if (esPla(dins)) pres = dins;
    }
  }
  if (!esPla(pres)) return { valor: null, errors: ["Ha de ser un objecte JSON"] };
  let entrada = pres as Record<string, unknown>;
  if (!("versio" in entrada)) entrada = { versio: 1, ...entrada };
  const directe = schema.safeParse(entrada);
  if (directe.success) return { valor: directe.data, errors };
  if (Number((entrada as { versio?: unknown }).versio) !== 1) {
    errors.push(`versio: s'esperava 1 i s'ha rebut «${String((entrada as { versio?: unknown }).versio)}»; s'interpreta com a versió 1`);
    entrada = { ...entrada, versio: 1 };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = coaccionarEsquema(schema as any, entrada, errors, ALIES);
  if (!r.ok) return { valor: null, errors: [...errors, `(arrel): ${r.motiu}`] };
  const final = schema.safeParse(r.v);
  if (!final.success) return { valor: null, errors: [...errors, ...final.error.issues.map((i) => `${fmtCami(i.path as (string | number)[])}: ${i.message}`)] };
  return { valor: final.data, errors };
}

export function normalitzarPrevia(raw: unknown): { previa: AnalisiPrevia | null; errors: string[] } {
  const r = normalitzar(analisiPreviaSchema, raw, ["analisi", "analisiPrevia", "informe", "previa"]);
  return { previa: r.valor, errors: r.errors };
}

export function normalitzarConclusionsReunio(raw: unknown): { conclusions: ConclusionsReunio | null; errors: string[] } {
  const r = normalitzar(conclusionsReunioSchema, raw, ["conclusions", "informe"]);
  if (!r.valor) return { conclusions: null, errors: r.errors };
  const c = r.valor;
  const errors = [...r.errors];
  // Ids de compromís únics i referències internes existents
  const vist = new Set<string>();
  c.compromisos = c.compromisos.map((x, i) => {
    let id = x.id;
    if (vist.has(id)) {
      id = `${id}_${i + 1}`;
      errors.push(`compromisos.${i}.id: «${x.id}» repetit, es desa com a «${id}»`);
    }
    vist.add(id);
    return { ...x, id };
  });
  c.grups = c.grups.map((g, i) => {
    const bons = g.compromisosIds.filter((id) => vist.has(id));
    if (bons.length !== g.compromisosIds.length) errors.push(`grups.${i}.compromisosIds: s'han tret referències a compromisos inexistents`);
    return { ...g, compromisosIds: bons };
  });
  c.seguentsPassos = c.seguentsPassos.map((p, i) => {
    if (p.compromisId && !vist.has(p.compromisId)) {
      errors.push(`seguentsPassos.${i}.compromisId: «${p.compromisId}» no existeix`);
      const { compromisId: _x, ...resta } = p;
      void _x;
      return resta;
    }
    return p;
  });
  return { conclusions: c, errors };
}

export function normalitzarExtraccio(raw: unknown): ExtraccioReunio {
  let entrada = typeof raw === "string" ? parseJSONTolerant(raw) : raw;
  if (Array.isArray(entrada)) entrada = { afirmacions: entrada };
  const r = extraccioSchema.safeParse(entrada);
  if (r.success) return r.data;
  if (esPla(entrada) && Array.isArray((entrada as { afirmacions?: unknown }).afirmacions)) {
    return { afirmacions: ((entrada as { afirmacions: unknown[] }).afirmacions).slice(0, 60).map((a) => afirmacioSchema.safeParse(a)).filter((x) => x.success).map((x) => x.data!) };
  }
  return { afirmacions: [] };
}

// ─── Validació de referències ─────────────────────────────────────────────────

const ES_ID_REUNIO = /^(id|participantId|regidorId|grupParlantsId|grupId|temaId|objectiuId|recursId|compromisId|pleId|reunioId|previaId|preparacioId|informeId)$/;
/** Camps que no són referències al dossier sinó ids interns de l'informe */
const IDS_INTERNS = new Set(["compromisos.id", "objectius.id"]);

function recorreIds(v: unknown, cami: (string | number)[], fn: (camp: string, id: string, cami: (string | number)[]) => void) {
  if (Array.isArray(v)) v.forEach((x, i) => recorreIds(x, [...cami, i], fn));
  else if (esPla(v)) {
    for (const [k, x] of Object.entries(v)) {
      const clauInterna = `${String(cami.filter((c) => typeof c === "string").slice(-1)[0] ?? "")}.${k}`;
      if (ES_ID_REUNIO.test(k) && typeof x === "string") {
        if (!IDS_INTERNS.has(clauInterna)) fn(k, x, [...cami, k]);
      } else if ((k === "ordreTemes" || k === "temes") && Array.isArray(x) && x.every((y) => typeof y === "string")) {
        x.forEach((id, i) => fn("temaId", id as string, [...cami, k, i]));
      } else recorreIds(x, [...cami, k], fn);
    }
  }
}

/** Avisos per a cada id que no és al dossier (ids inventats o erronis). */
export function validarRefsReunio(informe: unknown, idsConeguts: Set<string>): AvisRef[] {
  const avisos: AvisRef[] = [];
  recorreIds(informe, [], (camp, id, cami) => {
    if (!idsConeguts.has(id)) {
      const c = fmtCami(cami);
      avisos.push({ cami: c, camp, id, missatge: `${c}: l'id «${id}» no és al dossier` });
    }
  });
  return avisos;
}

/** Treu els ids desconeguts (la resta es conserva) i les discrepàncies sense font anterior verificable. */
export function netejarRefsReunio<T extends AnalisiPrevia | ConclusionsReunio>(informe: T, idsConeguts: Set<string>): { informe: T; avisos: AvisRef[] } {
  const avisos = validarRefsReunio(informe, idsConeguts);
  const copia = JSON.parse(JSON.stringify(informe)) as T;
  const treu = (v: unknown, cami: (string | number)[]) => {
    if (Array.isArray(v)) {
      for (let i = v.length - 1; i >= 0; i--) {
        if (typeof v[i] === "string" && (cami[cami.length - 1] === "ordreTemes" || cami[cami.length - 1] === "temes") && !idsConeguts.has(v[i] as string)) v.splice(i, 1);
        else treu(v[i], [...cami, i]);
      }
    } else if (esPla(v)) {
      for (const [k, x] of Object.entries(v)) {
        const clauInterna = `${String(cami.filter((c) => typeof c === "string").slice(-1)[0] ?? "")}.${k}`;
        if (ES_ID_REUNIO.test(k) && typeof x === "string" && !IDS_INTERNS.has(clauInterna) && !idsConeguts.has(x)) delete v[k];
        else treu(x, [...cami, k]);
      }
    }
  };
  treu(copia, []);
  if ("discrepancies" in copia) {
    const c = copia as ConclusionsReunio;
    const abans = c.discrepancies.length;
    c.discrepancies = c.discrepancies.filter((d) => !!d.abansHaDit.font.id || d.abansHaDit.font.tipus === "WEB");
    if (c.discrepancies.length < abans) {
      avisos.push({
        cami: "discrepancies",
        camp: "font",
        id: "",
        missatge: `S'han descartat ${abans - c.discrepancies.length} discrepàncies sense una font anterior verificable del dossier`,
      });
    }
  }
  return { informe: copia, avisos };
}

// ─── Esquemes JSON (per a l'MCP) ──────────────────────────────────────────────

let _jsonPrevia: unknown = null;
let _jsonConclusions: unknown = null;
export function esquemaPreviaJSON(): unknown {
  if (!_jsonPrevia) _jsonPrevia = z.toJSONSchema(analisiPreviaSchema);
  return _jsonPrevia;
}
export function esquemaConclusionsReunioJSON(): unknown {
  if (!_jsonConclusions) _jsonConclusions = z.toJSONSchema(conclusionsReunioSchema);
  return _jsonConclusions;
}

// ─── Prompts del model de Clio ────────────────────────────────────────────────

const REGLES_COMUNES = `REGLES:
- Escriu en CATALÀ, to professional i directe. Som el grup municipal d'Aliança Catalana («nosaltres»).
- Cita sempre les fonts amb els ids EXACTES del dossier (participantId, regidorId, temaId, recursId, pleId...). MAI no inventis ids, xifres, dates ni cites.
- Les cites són LITERALS. "inici" (segons) només surt de la transcripció d'aquesta reunió o d'un ple (amb el pleId).
- Si alguna cosa no consta al dossier, digues-ho a "limitacions" en lloc d'inventar-la.
- Persones externes: només el nom i el rol. No inferis cap dada personal ni sensible de particulars.
- Retorna NOMÉS un objecte JSON vàlid (sense markdown ni text fora del JSON) amb "versio": 1.`;

export const SYSTEM_PREVIA_REUNIO = `Ets l'analista estratègic d'un grup municipal i prepares una REUNIÓ (amb el govern, tècnics, entitats...).
A partir del DOSSIER (fitxa de la reunió, temes, participants, recursos adjunts, què ha dit abans cada interlocutor als plens, els seus compromisos i contradiccions, el context municipal i el posicionament del partit) elabora l'ANÀLISI PRÈVIA:
- resumExecutiu: què ens hi juguem, resultat ideal i mínim acceptable, expectativa (semàfor).
- context: de què va, per què ara, antecedents, calendari (terminis com el ple de votació), dades clau.
- objectius (o1, o2...) amb com mesurar-los; temes amb el que sabem, el que no, posició nostra i la prevista de cada interlocutor, PREGUNTES concretes (resposta esperada i repregunta si és evasiva), punts de pressió i documents a demanar.
- interlocutors: per a cada participant rellevant, influència, perfil i estil (si el dossier en té), interessos, actitud prevista, què ha dit ABANS sobre aquests temes (amb cita i font: PLE amb pleId i inici), compromisos previs, contradiccions prèvies i com abordar-lo.
- estratègia (enfocament, to, ordre dels temes, obertura, tancament amb compromís concret, línies vermelles, concessions possibles, alternativa si no hi ha acord, repartiment de rols del nostre equip), argumentari amb objeccions, punts de pressió, riscos, checklist, guia de presa de notes i seguiment previst.
${REGLES_COMUNES}`;

export const SYSTEM_EXTRACCIO_REUNIO = `Llegeix la transcripció d'una reunió i extreu fins a 60 AFIRMACIONS VERIFICABLES dels participants (prioritza els regidors i el govern): posicions, dades, promeses, compromisos i crítiques. Per a cadascuna: participantId (del dossier), temaId si s'escau, text (cita o paràfrasi molt fidel), tipus (POSICIO, DADA, PROMESA, COMPROMIS, CRITICA), inici (segon) i segment.
Retorna NOMÉS {"afirmacions": [...]} en JSON vàlid. No inventis res.`;

export const SYSTEM_CONCLUSIONS_REUNIO = `Ets l'analista d'un grup municipal i fas les CONCLUSIONS d'una REUNIÓ ja celebrada a partir del DOSSIER: la transcripció amb els parlants identificats (★ = el nostre equip), l'acta i les notes, la fitxa, l'anàlisi prèvia (si n'hi havia), les estadístiques de temps de paraula (calculades per Clio: no les recalculis), el que ha dit ABANS cada interlocutor i els antecedents trobats per a cada afirmació (historialAfirmacions).
Elabora un informe MOLT DETALLAT:
- resumExecutiu (resultat global, valoració, què hem aconseguit, què no, què queda obert), dadesReunio (assistència, ambient).
- acords (a què s'ha arribat, amb fermesa i cites) i desacords (a què NO, amb les posicions enfrontades, intensitat, si és recuperable i com desbloquejar-ho).
- temes: tractat o no, resum, resultat, objectius de la prèvia, preguntes (formulades o no, resposta i valoració), informació i dades noves.
- to de la conversa (general, indicadors 0-1, per bloc, evolució i moments clau amb "inici"), paraules i expressions clau (qui les fa servir i què volen dir).
- participants: rol, posició per tema, estil observat (mateixes dimensions 0-100 que el perfil de regidor), trets, estratègia, interessos, com respon a la pressió, evasives, coherència amb el seu historial, comparació amb el perfil (si n'hi ha), fiabilitat i cites destacades.
- grups (blocs de parlants): posició comuna, cohesió, discrepàncies internes, estratègia i resultat.
- compromisos (c1, c2...): de cada participant i NOSTRES (propi: true), amb qui, què, quan, condicions, fermesa i cita amb "inici".
- pendents, seguentsPassos (amb text proposat: correu, pregunta escrita...), recomanacionsPle.
- comparativaPreparacio (si hi ha anàlisi prèvia): objectius assolits, actituds previstes vs observades, preguntes formulades, riscos, sorpreses i lliçons.
- discrepancies: quan un participant diu a la reunió una cosa diferent del que havia dit o fet ABANS. OBLIGATORI: "araHaDit" amb cita literal i inici, i "abansHaDit.font" amb una font del dossier (PLE amb id i inici, COMPROMIS, DECRET, JUNTA_ACORD, REUNIO, RECURS...). Sense font, NO és una discrepància. Indica gravetat i confiança honestes.
- incoherenciesNostres i actuacioNostra (autocrítica), observacionsTemps i limitacions.
Les discrepàncies i els compromisos queden NOMÉS en aquesta reunió: no els registris enlloc més.
${REGLES_COMUNES}`;

// ─── Guies per a l'MCP ────────────────────────────────────────────────────────

export const GUIA_PREVIA_MCP = {
  proposit: "Anàlisi prèvia d'una reunió: llegeix el dossier i retorna un JSON amb `enviar_analisi_previa` (es desa com a versió nova).",
  flux: [
    "1. `obtenir_dossier_reunio` amb tipus PREVIA (i ambEsquema: true la primera vegada).",
    "2. Si cal, llegeix recursos sencers amb `obtenir_dossier_reunio` + recursId, i per a cada regidor interlocutor cerca què ha dit abans amb `cerca_plens` (regidorId) i `llistar_compromisos`.",
    "3. Redacta l'anàlisi seguint `guia.esquema` i envia-la amb `enviar_analisi_previa`.",
  ],
  regles: [
    "Català; ids exactes del dossier; cites literals; mai xifres ni dates inventades.",
    "Persones externes: només nom i rol.",
  ],
};

export const GUIA_CONCLUSIONS_REUNIO_MCP = {
  proposit: "Conclusions d'una reunió celebrada: llegeix el dossier (transcripció, acta, notes, prèvia, historial dels interlocutors) i retorna un JSON amb `enviar_conclusions_reunio`.",
  flux: [
    "1. `obtenir_dossier_reunio` amb tipus CONCLUSIONS (i ambEsquema: true la primera vegada).",
    "2. `obtenir_transcripcio_reunio` si necessites la transcripció sencera o per segments.",
    "3. Per a cada afirmació verificable d'un regidor, cerca antecedents: `cerca_plens` (regidorId), `cerca_municipal`, `llistar_compromisos`.",
    "4. Redacta les conclusions seguint `guia.esquema` i envia-les amb `enviar_conclusions_reunio`.",
  ],
  regles: [
    "Català; ids exactes; cites literals; `inici` només de la transcripció de la reunió o d'un ple.",
    "Una discrepància SEMPRE porta `abansHaDit.font` amb una font del dossier; sense font es descarta.",
    "Els compromisos i les discrepàncies NO s'han de registrar enlloc més (són confidencials de la reunió).",
    "Les xifres de temps de paraula les calcula Clio.",
  ],
};

// ─── Etiquetes (UI) ───────────────────────────────────────────────────────────

export const SECCIONS_PREVIA = [
  { clau: "resum", label: "Resum" },
  { clau: "objectius", label: "Objectius" },
  { clau: "context", label: "Context" },
  { clau: "temes", label: "Punts a tractar" },
  { clau: "preguntes", label: "Preguntes" },
  { clau: "interlocutors", label: "Què han dit abans" },
  { clau: "estrategia", label: "Estratègia i guió" },
  { clau: "argumentari", label: "Argumentari" },
  { clau: "pressio", label: "Punts de pressió" },
  { clau: "riscos", label: "Riscos" },
  { clau: "checklist", label: "Checklist" },
  { clau: "limitacions", label: "Limitacions i fonts" },
] as const;

export const SECCIONS_CONCLUSIONS_REUNIO = [
  { clau: "resum", label: "Resum executiu", confidencial: false },
  { clau: "comparativa", label: "Preparació vs resultat", confidencial: false },
  { clau: "acords", label: "Acords", confidencial: false },
  { clau: "desacords", label: "Desacords", confidencial: false },
  { clau: "compromisos", label: "Compromisos", confidencial: false },
  { clau: "pendents", label: "Pendents i propers passos", confidencial: false },
  { clau: "temes", label: "Temes tractats", confidencial: false },
  { clau: "posicions", label: "Posició de cada participant", confidencial: false },
  { clau: "grups", label: "Per blocs", confidencial: false },
  { clau: "to", label: "To de la conversa", confidencial: false },
  { clau: "paraules", label: "Paraules clau", confidencial: false },
  { clau: "temps", label: "Temps de paraula", confidencial: false },
  { clau: "perfils", label: "Perfil i estil a la reunió", confidencial: true },
  { clau: "contradiccions", label: "Contradiccions", confidencial: true },
  { clau: "moments", label: "Moments clau", confidencial: false },
  { clau: "actuacio", label: "La nostra actuació", confidencial: false },
  { clau: "seguents", label: "Recomanacions per al ple", confidencial: false },
  { clau: "limitacions", label: "Limitacions i fonts", confidencial: false },
] as const;

export const POSTURA_LABEL: Record<(typeof POSTURA)[number], string> = {
  A_FAVOR: "A favor", EN_CONTRA: "En contra", AMBIGUA: "Ambigua", CANVIANT: "Canviant", CONDICIONADA: "Condicionada", NO_ES_POSICIONA: "No es pronuncia",
};
export const FERMESA_LABEL: Record<(typeof FERMESA)[number], string> = { FERM: "Ferm", CONDICIONAT: "Condicionat", VAG: "Vague", IMPLICIT: "Implícit" };
export const TO_REUNIO_LABEL: Record<(typeof TO_REUNIO)[number], string> = {
  CORDIAL: "Cordial", CONSTRUCTIU: "Constructiu", TECNIC: "Tècnic", FORMAL: "Formal", TENS: "Tens", HOSTIL: "Hostil", EVASIU: "Evasiu", CANVIANT: "Canviant",
};
export const RESULTAT_GLOBAL_LABEL: Record<(typeof RESULTAT_GLOBAL)[number], string> = {
  EXIT: "Èxit", EXIT_PARCIAL: "Èxit parcial", SENSE_RESULTAT: "Sense resultat", NEGATIU: "Negatiu", DESCONEGUT: "Desconegut",
};
export const ESTAT_OBJECTIU_LABEL: Record<(typeof ESTAT_OBJECTIU)[number], string> = {
  ASSOLIT: "Assolit", PARCIAL: "Parcial", NO_ASSOLIT: "No assolit", NO_TRACTAT: "No tractat", DESCONEGUT: "Desconegut",
};
export const TIPUS_DISCREPANCIA_LABEL: Record<(typeof TIPUS_DISCREPANCIA)[number], string> = {
  CONTRADICCIO_DIRECTA: "Contradicció directa", CANVI_POSICIO: "Canvi de posició", MATISACIO: "Matisació", INCOMPLIMENT_COMPROMIS: "Incompliment d'un compromís",
  DADA_DIFERENT: "Dada diferent", PROMESA_REPETIDA: "Promesa repetida", DIFERENT_DEL_VOT: "Diferent del que va votar", DIFERENT_DEL_DECRET: "Diferent del decret",
  DIFERENT_DE_REUNIO_ANTERIOR: "Diferent d'una reunió anterior", ALTRE: "Altres",
};
export const TIPUS_MOMENT_LABEL: Record<(typeof TIPUS_MOMENT)[number], string> = {
  TENSIO: "Tensió", ACOSTAMENT: "Acostament", ATAC: "Atac", CONCESSIO: "Concessió", EVASIO: "Evasió", ANUNCI: "Anunci", SORPRESA: "Sorpresa", ACORD: "Acord", RUPTURA: "Ruptura",
};
export const ACTITUD_PREVISTA_LABEL: Record<(typeof ACTITUD_PREVISTA)[number], string> = {
  COOPERATIVA: "Cooperativa", NEUTRA: "Neutra", DEFENSIVA: "Defensiva", EVASIVA: "Evasiva", HOSTIL: "Hostil", DESCONEGUDA: "Desconeguda",
};
export const TIPUS_PREGUNTA_REUNIO_LABEL: Record<(typeof TIPUS_PREGUNTA_REUNIO)[number], string> = {
  OBERTA: "Oberta", TANCADA: "Tancada", DADA: "Dada", VERIFICACIO: "Verificació", COMPROMIS: "Compromís", PRESSIO: "Pressió", SEGUIMENT: "Seguiment",
};
export const TIPUS_COMPROMIS_REUNIO_LABEL: Record<(typeof TIPUS_COMPROMIS_REUNIO)[number], string> = {
  ACCIO: "Acció", INFORMACIO: "Informació", DOCUMENT: "Document", REUNIO: "Reunió", VOT: "Vot", ESTUDI: "Estudi", ESMENA: "Esmena", COMUNICACIO: "Comunicació", ALTRE: "Altres",
};
export const PALANCA_LABEL: Record<(typeof PALANCA)[number], string> = {
  DADA: "Dada", PROMESA_INCOMPLERTA: "Promesa incomplerta", CONTRADICCIO: "Contradicció", VOT_PLE: "Vot al ple", TERMINI_LEGAL: "Termini legal",
  OPINIO_PUBLICA: "Opinió pública", INFORME_TECNIC: "Informe tècnic", ALTRE: "Altres",
};
export const TIPUS_RISC_REUNIO_LABEL: Record<(typeof TIPUS_RISC_REUNIO)[number], string> = {
  TRAMPA: "Trampa", COMPROMIS_NOSTRE: "Compromís nostre", FILTRACIO: "Filtració", DIVISIO_INTERNA: "Divisió interna", MANCA_INFO: "Manca d'informació",
  REPUTACIONAL: "Reputacional", JURIDIC: "Jurídic", TEMPS: "Temps", ALTRE: "Altres",
};
export const ROL_NOSTRE_LABEL: Record<(typeof ROL_NOSTRE)[number], string> = {
  PORTAVEU: "Portaveu", TECNIC: "Tècnic", PREGUNTES: "Preguntes", PRESA_NOTES: "Presa de notes", POLI_BO: "Poli bo", POLI_DOLENT: "Poli dolent", OBSERVADOR: "Observador", ALTRE: "Altres",
};

/** Comptadors per a la capçalera de les conclusions */
export function comptadorsConclusionsReunio(c: ConclusionsReunio) {
  const objectius = c.comparativaPreparacio?.objectius ?? [];
  return {
    objectius: { total: objectius.length, assolits: objectius.filter((o) => o.estat === "ASSOLIT").length, parcials: objectius.filter((o) => o.estat === "PARCIAL").length },
    acords: c.acords.length,
    desacords: c.desacords.length,
    desacordsGreus: c.desacords.filter((d) => (d.intensitat ?? 1) >= 3).length,
    compromisos: c.compromisos.length,
    compromisosNostres: c.compromisos.filter((x) => x.propi).length,
    pendents: c.pendents.length,
    pendentsSenseResponsable: c.pendents.filter((p) => !p.responsable).length,
    discrepancies: c.discrepancies.length,
  };
}
