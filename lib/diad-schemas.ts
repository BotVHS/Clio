/**
 * Dia D — esquemes Zod (v4) de totes les entrades de l'API. PUR: també es poden fer
 * servir al client per validar abans d'encuar una mutació.
 */

import { z } from "zod";
import { DIAD_ENUMS } from "./diad-contracte";

const E = DIAD_ENUMS;

export const zTipusEleccio = z.enum(E.tipusEleccio);
export const zEstatEleccio = z.enum(E.estatEleccio);
export const zNivell = z.enum(E.nivell);
export const zRol = z.enum(E.rol);
export const zEstatAcreditacio = z.enum(E.estatAcreditacio);
export const zTorn = z.enum(E.torn);
export const zFase = z.enum(E.fase);
export const zTipusCheckin = z.enum(E.tipusCheckin);
export const zGravetat = z.enum(E.gravetat);
export const zTipusSollicitud = z.enum(E.tipusSollicitud);
export const zPrioritat = z.enum(E.prioritat);
export const zEstatTriatge = z.enum(E.estatTriatge);
export const zFontRecompte = z.enum(E.fontRecompte);
export const zTipusMissatge = z.enum(E.tipusMissatge);
export const zValorChecklist = z.enum(E.valorChecklist);
export const zTipusDocument = z.enum(E.tipusDocument);

const id = z.string().min(1).max(64);
/** Identificador generat pel client (UUID o similar) per a la idempotència */
export const zClientId = z.string().regex(/^[A-Za-z0-9_:.-]{8,80}$/, "clientId invàlid");
const ine = z.string().regex(/^\d{5}$/, "Codi INE de municipi invàlid (5 xifres)");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora invàlida (HH:mm)");
const dataDia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data invàlida (YYYY-MM-DD)");
const instant = z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Data i hora invàlides");
const textCurt = (max = 200) => z.string().trim().min(1).max(max);
const textLlarg = (max = 4000) => z.string().trim().max(max);
const enter = z.number().int().min(0).max(10_000_000);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color invàlid (#RRGGBB)");

const minutsPerPrioritat = z
  .object({ URGENT: z.number().int().min(1).max(60), ALTA: z.number().int().min(1).max(60), NORMAL: z.number().int().min(1).max(60), BAIXA: z.number().int().min(1).max(60) })
  .partial();

export const configEscalatSchema = z
  .object({ minuts: minutsPerPrioritat.optional(), sla: minutsPerPrioritat.optional(), nomesEnDirecte: z.boolean().optional() })
  .refine((c) => {
    if (!c.minuts || !c.sla) return true;
    return (Object.keys(c.sla) as (keyof typeof c.sla)[]).every((k) => c.minuts?.[k] == null || (c.sla?.[k] ?? 0) <= (c.minuts?.[k] ?? 60));
  }, "L'escalada no pot ser abans del SLA de resposta");

export const configAlertesSchema = z.object({
  horaCheckin: hhmm.optional(),
  minutsActaPendent: z.number().int().min(10).max(600).optional(),
  maxVotantsMinut: z.number().min(0.5).max(10).optional(),
});

export const configMunicipisSchema = z.record(ine, z.object({ poblacio: enter.nullable().optional(), regidors: z.number().int().min(3).max(99).nullable().optional() }));

// ── Eleccions ──────────────────────────────────────────────────────────────

export const eleccioCreaSchema = z.object({
  nom: textCurt(160),
  tipus: zTipusEleccio,
  data: dataDia,
  ambitDescripcio: textLlarg(300).nullable().optional(),
  horaObertura: hhmm.optional(),
  horaTancament: hhmm.optional(),
  horesAvanc: z.array(hhmm).max(8).optional(),
  configEscalat: configEscalatSchema.optional(),
  configAlertes: configAlertesSchema.optional(),
  iaPermetExterna: z.boolean().optional(),
  purgaDadesAt: dataDia.nullable().optional(),
});

export const eleccioEditaSchema = eleccioCreaSchema.partial().extend({
  estat: zEstatEleccio.optional(),
  configMunicipis: configMunicipisSchema.optional(),
});

// ── Candidatures, col·legis i meses ─────────────────────────────────────────

export const candidaturaSchema = z.object({
  sigles: textCurt(40),
  nom: textCurt(200),
  color: color.nullable().optional(),
  propia: z.boolean().optional(),
  ambitIne: z.union([ine, z.literal("")]).optional(),
  circumscripcio: textLlarg(100).nullable().optional(),
  ordre: z.number().int().min(0).max(999).optional(),
  sinonims: z.array(textCurt(80)).max(20).optional(),
});
export const candidaturaEditaSchema = candidaturaSchema.partial();

export const colegiSchema = z.object({
  nom: textCurt(200),
  adreca: textLlarg(300).nullable().optional(),
  municipiIne: ine,
  municipiNom: textLlarg(120).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  notes: textLlarg(1000).nullable().optional(),
});
export const colegiEditaSchema = colegiSchema.partial();

export const mesaSchema = z.object({
  municipiIne: ine,
  districte: z.string().regex(/^\d{1,2}$/).transform((s) => s.padStart(2, "0")),
  seccio: z.string().regex(/^\d{1,3}$/).transform((s) => s.padStart(3, "0")),
  mesa: z.string().regex(/^[A-Za-z]$/).transform((s) => s.toUpperCase()),
  electors: enter.nullable().optional(),
  colegiId: id.nullable().optional(),
  prioritaria: z.boolean().optional(),
});
export const mesaEditaSchema = z.object({
  electors: enter.nullable().optional(),
  colegiId: id.nullable().optional(),
  prioritaria: z.boolean().optional(),
  constituidaAt: instant.nullable().optional(),
  tancadaAt: instant.nullable().optional(),
});

// ── Persones ────────────────────────────────────────────────────────────────

export const personaCreaSchema = z.object({
  nom: textCurt(160),
  rolPrincipal: zRol,
  dni: z.string().trim().max(20).nullable().optional(),
  telefon: z.string().trim().max(30).nullable().optional(),
  email: z.email().max(200).nullable().optional(),
  municipiIne: ine.nullable().optional(),
  userId: id.nullable().optional(),
  notes: textLlarg(1000).nullable().optional(),
  /** El consentiment explícit (art. 9.2 RGPD) s'ha recollit fora de l'app */
  consentimentRecollit: z.boolean().optional(),
});
export const personaEditaSchema = personaCreaSchema.partial().extend({ actiu: z.boolean().optional() });

// ── Assignacions i coordinacions ────────────────────────────────────────────

export const assignacioCreaSchema = z
  .object({
    personaId: id,
    rol: zRol,
    mesaId: id.nullable().optional(),
    colegiId: id.nullable().optional(),
    municipiIne: ine.nullable().optional(),
    torn: zTorn.optional(),
    estatAcreditacio: zEstatAcreditacio.optional(),
    /** Passa per sobre del termini de T-3 (requereix diad.configuracio; queda auditat) */
    forcar: z.boolean().optional(),
  })
  .refine((a) => !!(a.mesaId || a.colegiId || a.municipiIne), "Cal una mesa, un col·legi o un municipi");

export const assignacioEditaSchema = z.object({
  rol: zRol.optional(),
  mesaId: id.nullable().optional(),
  colegiId: id.nullable().optional(),
  municipiIne: ine.nullable().optional(),
  torn: zTorn.optional(),
  estatAcreditacio: zEstatAcreditacio.optional(),
  acreditacioRef: textLlarg(120).nullable().optional(),
  forcar: z.boolean().optional(),
});

export const coordinacioCreaSchema = z
  .object({
    personaId: id,
    nivell: zNivell,
    vegueriaCodi: z.string().regex(/^\d{2}$/).nullable().optional(),
    comarcaCodi: z.string().regex(/^\d{2}$/).nullable().optional(),
    municipiIne: ine.nullable().optional(),
    colegiId: id.nullable().optional(),
    principal: z.boolean().optional(),
    actiu: z.boolean().optional(),
    tornInici: instant.nullable().optional(),
    tornFi: instant.nullable().optional(),
  })
  .refine(
    (c) =>
      c.nivell === "NACIONAL" ||
      (c.nivell === "VEGUERIA" && !!c.vegueriaCodi) ||
      (c.nivell === "COMARCA" && !!c.comarcaCodi) ||
      (c.nivell === "MUNICIPI" && !!c.municipiIne) ||
      (c.nivell === "COLEGI" && !!c.colegiId),
    "Falta la referència de l'àmbit per al nivell escollit"
  );

export const coordinacioEditaSchema = z.object({
  principal: z.boolean().optional(),
  actiu: z.boolean().optional(),
  tornInici: instant.nullable().optional(),
  tornFi: instant.nullable().optional(),
});

// ── Accessos ────────────────────────────────────────────────────────────────

export const accessosCreaSchema = z.object({
  personaIds: z.array(id).min(1).max(500),
  /** Dies de validesa des d'ara (per defecte: fins 3 dies després de l'elecció) */
  caducaDies: z.number().int().min(1).max(120).optional(),
  /** Envia l'enllaç (mai el PIN) per WhatsApp al telèfon de la persona */
  enviaWhatsApp: z.boolean().optional(),
});

export const accessosRevocaSchema = z
  .object({ accesIds: z.array(id).max(500).optional(), personaIds: z.array(id).max(500).optional() })
  .refine((r) => (r.accesIds?.length ?? 0) + (r.personaIds?.length ?? 0) > 0, "Cal indicar quins accessos es revoquen");

export const sessioSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{30,64}$/, "Enllaç invàlid"),
  pin: z.string().regex(/^\d{6}$/, "El PIN té 6 xifres"),
  /** Acceptació explícita del tractament de dades (obligatòria el primer cop) */
  consentiment: z.boolean().optional(),
});

// ── Missatges, alertes ──────────────────────────────────────────────────────

export const missatgeDifusioSchema = z.object({
  tipus: zTipusMissatge,
  text: textCurt(1000),
  destiNivell: zNivell.nullable().optional(),
  destiRef: z.string().max(64).nullable().optional(),
  destiRol: zRol.nullable().optional(),
  requereixConfirmacio: z.boolean().optional(),
});

export const alertaAckSchema = z.object({ nota: textLlarg(500).nullable().optional() });

// ── Camp ────────────────────────────────────────────────────────────────────

export const checkinSchema = z
  .object({
    clientId: zClientId,
    tipus: zTipusCheckin,
    assignacioId: id.optional(),
    mesaId: id.optional(),
    clientAt: instant.optional(),
    /** Resultat de la comprovació de proximitat feta al client (mai coordenades) */
    dinsRadi: z.boolean().nullable().optional(),
  })
  .refine((c) => !!(c.assignacioId || c.mesaId), "Cal l'assignació o la mesa");

export const checklistSchema = z.object({
  mesaId: id,
  respostes: z
    .array(
      z.object({
        itemId: z.string().regex(/^[A-Z]{2,4}-\d{2}$/),
        valor: zValorChecklist,
        nota: textLlarg(500).nullable().optional(),
        clientId: zClientId.optional(),
        respostaAt: instant.optional(),
      })
    )
    .min(1)
    .max(200),
  /** Fita de la mesa: constituïda (8:30) o votació tancada (20:00) */
  fita: z.object({ tipus: z.enum(["CONSTITUIDA", "VOTACIO_TANCADA"]), at: instant }).optional(),
});

export const participacioSchema = z.object({
  mesaId: id,
  hora: hhmm,
  votants: enter,
  clientId: zClientId.optional(),
});

export const incidenciaCreaSchema = z.object({
  clientId: zClientId,
  codi: z.string().regex(/^INC-[A-Z]{2,4}-\d{2}$|^INC-ALTRES$|^INC-AUTO-\d{2}$/),
  mesaId: id.optional(),
  colegiId: id.optional(),
  municipiIne: ine.optional(),
  descripcio: textLlarg(4000).optional(),
  gravetat: zGravetat.optional(),
  fase: zFase.optional(),
  protestaFormulada: z.boolean().optional(),
  consignadaActa: z.boolean().optional(),
  reclamacioJE: z.boolean().optional(),
  ocorregudaAt: instant.optional(),
});

export const incidenciaEditaSchema = z.object({
  descripcio: textLlarg(4000).optional(),
  gravetat: zGravetat.optional(),
  protestaFormulada: z.boolean().optional(),
  consignadaActa: z.boolean().optional(),
  reclamacioJE: z.boolean().optional(),
});

export const sollicitudCreaSchema = z.object({
  clientId: zClientId,
  tipus: zTipusSollicitud,
  urgent: z.boolean().optional(),
  mesaId: id.optional(),
  colegiId: id.optional(),
  municipiIne: ine.optional(),
  descripcio: textLlarg(2000).optional(),
  /** Crea-la encara que ja n'hi hagi una d'oberta del mateix tipus (si no, 409 JA_OBERTA) */
  novaIgualment: z.boolean().optional(),
});

export const sollicitudEditaSchema = z.object({
  descripcio: textLlarg(2000).optional(),
  urgent: z.boolean().optional(),
});

export const missatgeFilSchema = z.object({
  text: textCurt(2000),
  intern: z.boolean().optional(),
  clientId: zClientId.optional(),
});

const liniaRecompte = z.object({ candidaturaId: id, vots: enter });

export const recompteSchema = z.object({
  mesaId: id,
  clientId: zClientId.optional(),
  electors: enter.nullable().optional(),
  certificacions: enter.nullable().optional(),
  votants: enter,
  nuls: enter,
  blanc: enter,
  valids: enter.nullable().optional(),
  linies: z.array(liniaRecompte).max(100),
  /** L'interventor s'ha perdut en algun moment: s'aplica tolerància */
  parcial: z.boolean().optional(),
});

/** Camps de text del multipart de POST /api/public/dia-d/actes */
export const actaPujadaSchema = z.object({
  clientId: zClientId,
  mesaId: id,
  capturatAt: instant.optional(),
  tipusDocument: zTipusDocument.optional(),
  /** SHA-256 (hex) de cada foto calculat al dispositiu, en el mateix ordre */
  sha256: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(6).optional(),
  /** Xifres que l'interventor ha verificat al mòbil (opcional) */
  valors: z
    .object({
      electors: enter.nullable().optional(),
      certificacions: enter.nullable().optional(),
      votants: enter.nullable(),
      nuls: enter.nullable(),
      blanc: enter.nullable(),
      valids: enter.nullable().optional(),
      linies: z.array(z.object({ candidaturaId: id, vots: enter.nullable() })).max(100),
    })
    .optional(),
});

export const avisLlegitSchema = z.object({ confirmat: z.boolean().optional() });

// ── Coordinació ─────────────────────────────────────────────────────────────

const versio = z.string().max(40).optional();

export const accioCuaSchema = z.discriminatedUnion("accio", [
  z.object({ accio: z.literal("prendre"), versio }),
  z.object({ accio: z.literal("assignar"), personaId: id, versio }),
  z.object({ accio: z.literal("estat"), estat: zEstatTriatge, nota: textLlarg(1000).optional(), versio }),
  z.object({ accio: z.literal("prioritat"), prioritat: zPrioritat, versio }),
  z.object({ accio: z.literal("gravetat"), gravetat: zGravetat, versio }),
  z.object({
    accio: z.literal("escalar"),
    motiu: z.enum(["DECISIO_SUPERIOR", "JURIDIC", "FORA_AMBIT", "ALTRES"]),
    nota: textLlarg(1000).optional(),
    versio,
  }),
  z.object({ accio: z.literal("retornar"), nota: textLlarg(1000).optional(), versio }),
  z.object({
    accio: z.literal("marques"),
    protestaFormulada: z.boolean().optional(),
    consignadaActa: z.boolean().optional(),
    reclamacioJE: z.boolean().optional(),
    versio,
  }),
  z.object({ accio: z.literal("convertir"), codi: z.string().regex(/^INC-[A-Z]{2,4}-\d{2}$|^INC-ALTRES$/), versio }),
]);
export type AccioCua = z.infer<typeof accioCuaSchema>;

export const coordMissatgeSchema = missatgeDifusioSchema;

// ── Actes (revisió a Clio) ──────────────────────────────────────────────────

export const validarActaSchema = z.object({
  valors: z.object({
    electors: enter.nullable().optional(),
    certificacions: enter.nullable().optional(),
    votants: enter,
    nuls: enter,
    blanc: enter,
    valids: enter.nullable().optional(),
    linies: z.array(liniaRecompte).max(100),
  }),
  decisio: z.enum(["VALIDA", "DISCREPANCIA", "REBUTJA"]),
  /** Motiu obligatori si es corregeixen valors o es rebutja (N-14: tota edició deixa rastre) */
  motiu: textLlarg(1000).optional(),
});

export const missatgeCurtSchema = z.object({
  text: textCurt(1000),
  /** Si no s'indica, només s'interpreta (no es desa) */
  confirma: z.boolean().optional(),
  /** Mesa explícita quan el missatge porta un codi curt ("3B") */
  mesaId: id.optional(),
});

export const importModeSchema = z.enum(["previsualitza", "confirma"]);
export const importResultatsFontSchema = z.enum(["PROVISIONAL", "OFICIAL"]);

export const exportTipusSchema = z.enum(E.exportacio);

export const simulacreSchema = z.object({ mesaId: id, prioritat: zPrioritat.optional() });
