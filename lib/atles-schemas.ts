/**
 * Atles — validació (zod) dels cossos de les peticions (app/api/atles/**).
 * Els tipus equivalents del contracte són a lib/atles-contracte.ts.
 */

import { z } from "zod";
import { esAmbitIdValid } from "./atles-ambits";

const text = (max: number) => z.string().trim().max(max);
const textNull = (max: number) => z.string().trim().max(max).nullable().optional();
/** Data "yyyy-mm-dd" o ISO completa */
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/, "Data no vàlida");
const dataNull = data.nullable().optional();
export const ambitId = z.string().refine((v) => esAmbitIdValid(v), "Àmbit no vàlid");
const id = z.string().min(1).max(64);
const clau = z.string().regex(/^[A-Z][A-Z0-9_]{1,59}$/, "Clau no vàlida (MAJÚSCULES_I_GUIONS_BAIXOS)");

export const PRIORITATS = ["ALTA", "MITJANA", "BAIXA"] as const;
export const NIVELLS = ["NACIONAL", "VEGUERIA", "COMARCA", "LOCAL", "DISTRICTE", "BARRI", "SECTORIAL", "EXTERIOR"] as const;
export const ESTATS_ORGAN = ["PROVISIONAL", "CONSTITUIT", "EN_RENOVACIO", "DISSOLT"] as const;
export const ESTATS_CARREC = ["VACANT", "OCUPAT", "EN_FUNCIONS", "PROPOSAT"] as const;
export const CATEGORIES_CARREC = ["ORGANIC", "ELECTORAL", "INSTITUCIONAL", "TERRITORIAL", "ALTRE"] as const;
export const TIPUS_ELECCIO = ["MUNICIPALS", "PARLAMENT", "GENERALS", "EUROPEES", "ALTRES"] as const;
export const ESTATS_CANDIDAT = ["PROPOSAT", "CONFIRMAT", "ACCEPTACIO_SIGNADA", "DOCUMENTACIO_OK", "RENUNCIA"] as const;
export const ESTATS_REGIDOR = ["ACTIU", "NO_ADSCRIT", "BAIXA", "EXPULSAT"] as const;
export const TIPUS_ACTIVITAT = ["NOTA", "REUNIO", "CONTACTE", "ACTE", "INCIDENCIA", "TASCA"] as const;
export const TIPUS_OBJECTIU = ["ESTAT_IMPLANTACIO", "CAP_DE_LLISTA", "LLISTA_COMPLETA", "ORGAN_CONSTITUIT", "AFILIATS", "MILITANTS_JOVES", "REGIDORS", "PERCENTATGE_VOT"] as const;
export const TIPUS_RECOMPTE = ["AFILIATS", "SIMPATITZANTS", "CONTACTES", "VOLUNTARIS"] as const;
export const SEVERITATS = ["CRITICA", "AVIS", "INFO"] as const;
export const SEXES = ["D", "H", "X"] as const;

export const implantacioPatch = z.object({
  revisio: z.number().int().min(0),
  estatManual: clau.nullable().optional(),
  motiu: text(500).optional(),
  prioritat: z.enum(PRIORITATS).nullable().optional(),
  etiquetes: z.array(text(40).min(1)).max(20).optional(),
  cobertPerAmbitId: ambitId.nullable().optional(),
  resum: textNull(2000),
  responsableUserId: textNull(64),
});

export const organCrea = z.object({
  tipusId: id,
  ambitId,
  nom: text(200).min(1).optional(),
  estat: z.enum(ESTATS_ORGAN).optional(),
  dataConstitucio: dataNull,
  dataEleccio: dataNull,
  dataFiMandat: dataNull,
  mandatNum: z.number().int().min(1).max(50).nullable().optional(),
  ambitsCoberts: z.array(ambitId).max(60).optional(),
  notes: textNull(4000),
  crearVacants: z.boolean().optional(),
});

export const organPatch = organCrea.omit({ tipusId: true, ambitId: true, crearVacants: true }).partial().extend({
  revisio: z.number().int().min(0),
  actaDriveNodeId: textNull(64),
});

export const carrecCrea = z.object({
  tipusCarrecId: id,
  ambitId: ambitId.optional(),
  personaId: id.nullable().optional(),
  estat: z.enum(ESTATS_CARREC).optional(),
  origen: textNull(40),
  dataInici: dataNull,
  mandatNum: z.number().int().min(1).max(50).nullable().optional(),
  ordre: z.number().int().min(0).max(1000).optional(),
  notes: textNull(2000),
});

export const carrecPatch = carrecCrea.omit({ tipusCarrecId: true, ambitId: true }).partial().extend({
  documentDriveNodeId: textNull(64),
});

export const carrecCessa = z.object({
  motiu: text(500).optional(),
  dataFi: data.optional(),
  deixarVacant: z.boolean().optional(),
});

export const personaCrea = z.object({
  nom: text(120).min(1),
  cognoms: textNull(160),
  sexe: z.enum(SEXES).nullable().optional(),
  telefon: z.string().trim().max(40).regex(/^[+\d\s().-]*$/, "Telèfon no vàlid").nullable().optional(),
  email: z.email().max(200).nullable().optional(),
  ambitId: ambitId.nullable().optional(),
  afiliat: z.boolean().optional(),
  dataAfiliacio: dataNull,
  quotaAlDia: z.boolean().nullable().optional(),
  visibilitat: z.enum(["PRIVADA", "PUBLICA"]).optional(),
  baseLegal: z.enum(["ART_9_2_D", "CONSENTIMENT"]).nullable().optional(),
  consentimentAt: dataNull,
  militantJoveId: id.nullable().optional(),
  userId: id.nullable().optional(),
  notes: textNull(4000),
});

export const personaPatch = personaCrea.partial().extend({ baixa: dataNull });

const reglaParitat = z.object({
  exempcioFinsA: z.number().int().min(0).optional(),
  bandaFinsA: z.number().int().min(0).optional(),
  bandaMinPct: z.number().min(0).max(50).optional(),
  bandaTram: z.number().int().min(2).max(20).nullable().optional(),
  cremallera: z.boolean().optional(),
  comptarSuplents: z.boolean().optional(),
});

const calendari = z.object({
  diesConvocatoria: z.number().int().min(1).max(120).optional(),
  fites: z.record(z.string().max(60), data).optional(),
  desactivades: z.array(z.string().max(60)).max(50).optional(),
  extra: z.array(z.object({ clau, nom: text(200).min(1), base: z.enum(["CONVOCATORIA", "ELECCIONS"]), dies: z.number().int().min(-400).max(400), diesFi: z.number().int().min(-400).max(400).optional(), refLegal: text(200).optional(), interna: z.boolean().optional(), destacada: z.boolean().optional() })).max(30).optional(),
});

export const eleccioCrea = z.object({
  tipus: z.enum(TIPUS_ELECCIO),
  nom: text(120).min(1),
  data,
  dataConvocatoria: dataNull,
  activa: z.boolean().optional(),
  reglaParitat: reglaParitat.nullable().optional(),
  calendari: calendari.nullable().optional(),
  diadEleccioId: textNull(64),
  notes: textNull(2000),
});

export const eleccioPatch = eleccioCrea.partial();

export const candidaturaCrea = z.object({
  eleccioId: id,
  ambitId,
  estat: clau.optional(),
  capDeLlistaId: id.nullable().optional(),
  marca: textNull(120),
  notes: textNull(4000),
});

export const candidaturaPatch = z.object({
  revisio: z.number().int().min(0),
  estat: clau.optional(),
  motiu: text(1000).optional(),
  capDeLlistaId: id.nullable().optional(),
  capConfirmat: z.boolean().optional(),
  dataDesignacio: dataNull,
  marca: textNull(120),
  primaries: z.boolean().nullable().optional(),
  notes: textNull(4000),
});

export const candidatsPut = z.object({
  revisio: z.number().int().min(0),
  candidats: z
    .array(
      z.object({
        personaId: id,
        ordre: z.number().int().min(1).max(100),
        suplent: z.boolean(),
        estat: z.enum(ESTATS_CANDIDAT).optional(),
        acceptacioSignada: z.boolean().optional(),
        elegibilitatVerificada: z.boolean().optional(),
        excepcioMilitancia: z.boolean().optional(),
        notes: textNull(1000),
      })
    )
    .max(120),
  permetreInvalida: z.boolean().optional(),
});

export const simulacio = z.object({
  poblacio: z.number().int().min(0).max(20_000_000).optional(),
  ambitId: ambitId.optional(),
  eleccioId: id.optional(),
  candidats: z
    .array(
      z.object({
        ordre: z.number().int().min(1).max(100),
        suplent: z.boolean(),
        sexe: z.enum(SEXES).nullable().optional(),
        personaId: id.optional(),
        acceptacioSignada: z.boolean().optional(),
        elegibilitatVerificada: z.boolean().optional(),
      })
    )
    .max(120),
  proposaOrdre: z.boolean().optional(),
});

export const regidorCrea = z.object({
  ambitId,
  nom: text(200).min(1),
  personaId: id.nullable().optional(),
  tipusCarrecId: id.nullable().optional(),
  eleccioId: id.nullable().optional(),
  govern: z.boolean().optional(),
  estat: z.enum(ESTATS_REGIDOR).optional(),
  dataAlta: dataNull,
  mandatNum: z.number().int().min(1).max(20).nullable().optional(),
  notes: textNull(2000),
});

export const regidorPatch = regidorCrea.partial().extend({ dataBaixa: dataNull, motiuBaixa: textNull(500) });

export const objectiuCrea = z.object({
  ambitId,
  tipus: z.enum(TIPUS_OBJECTIU),
  valorObjectiu: z.number().min(0).max(10_000_000),
  eleccioId: id.nullable().optional(),
  dataLimit: dataNull,
  responsableUserId: textNull(64),
  notes: textNull(2000),
});

export const objectiuPatch = objectiuCrea.omit({ ambitId: true }).partial().extend({ assolit: z.boolean().optional() });

export const activitatCrea = z.object({
  ambitId,
  organId: id.nullable().optional(),
  tipus: z.enum(TIPUS_ACTIVITAT).optional(),
  titol: textNull(200),
  text: text(8000).min(1),
  data: data.optional(),
  properaAccio: textNull(500),
  venciment: dataNull,
  privada: z.boolean().optional(),
});

export const activitatPatch = activitatCrea.omit({ ambitId: true }).partial().extend({ feta: z.boolean().optional() });

export const recompteCrea = z.object({
  ambitId,
  tipus: z.enum(TIPUS_RECOMPTE),
  data,
  valor: z.number().int().min(0).max(10_000_000),
  font: textNull(200),
});

export const alertaGestio = z
  .object({
    clau: z.string().min(3).max(200),
    accio: z.enum(["ASSIGNA", "AJORNA", "DESCARTA", "REOBRE"]),
    assignadaA: textNull(64),
    fins: data.optional(),
    dies: z.number().int().min(1).max(365).optional(),
    motiu: text(500).optional(),
  })
  .refine((v) => !(v.accio === "DESCARTA" || v.accio === "AJORNA") || !!v.motiu?.trim(), { message: "Cal indicar el motiu", path: ["motiu"] })
  .refine((v) => v.accio !== "AJORNA" || !!v.fins || !!v.dies, { message: "Cal indicar fins quan s'ajorna", path: ["fins"] });

export const escenari = z.object({
  pct: z.number().min(0).max(100),
  ambitId: ambitId.optional(),
  nomesAmbCandidatura: z.boolean().optional(),
  nPartits: z.number().int().min(1).max(20).optional(),
  perMunicipi: z.record(z.string().max(20), z.number().min(0).max(100)).optional(),
  municipi: z.object({ ambitId, rivals: z.array(z.object({ id: text(40).min(1), pct: z.number().min(0).max(100) })).max(20).optional() }).optional(),
});

export const abastCrea = z.object({ userId: id, ambitId, edicio: z.boolean().optional() });

export const conciliacioAplica = z.object({
  auto: z.boolean().optional(),
  assignacions: z
    .array(z.object({ origen: z.enum(["MILITANT_JOVE", "ESPAI_MUNICIPAL"]), text: z.string().min(1).max(200), ine: z.string().regex(/^\d{5}$/), desaSinonim: z.boolean().optional() }))
    .max(500)
    .optional(),
});

// ─── Catàlegs (configuració) ────────────────────────────────────────────────

export const tipusOrganCrea = z.object({
  clau,
  nom: text(160).min(1),
  nivell: z.enum(NIVELLS),
  descripcio: textNull(2000),
  composicio: textNull(2000),
  minMembres: z.number().int().min(0).max(500).nullable().optional(),
  maxMembres: z.number().int().min(0).max(500).nullable().optional(),
  membresImparell: z.boolean().optional(),
  mandatMesos: z.number().int().min(1).max(240).nullable().optional(),
  maxMandats: z.number().int().min(1).max(20).nullable().optional(),
  reunioCadaDies: z.number().int().min(1).max(3650).nullable().optional(),
  constitueixAgrupacio: z.boolean().optional(),
  minAfiliats: z.number().int().min(0).max(10000).nullable().optional(),
  refEstatuts: textNull(200),
  ordre: z.number().int().min(0).max(10000).optional(),
  actiu: z.boolean().optional(),
});

export const tipusCarrecCrea = z.object({
  clau,
  nom: text(160).min(1),
  categoria: z.enum(CATEGORIES_CARREC),
  descripcio: textNull(2000),
  nivells: z.array(z.enum(NIVELLS)).max(8).optional(),
  electe: z.boolean().optional(),
  public: z.boolean().optional(),
  multiple: z.boolean().optional(),
  refEstatuts: textNull(200),
  ordre: z.number().int().min(0).max(10000).optional(),
  actiu: z.boolean().optional(),
});

export const quadreCrea = z.object({
  tipusOrganId: id,
  tipusCarrecId: id,
  obligatori: z.boolean().optional(),
  minim: z.number().int().min(0).max(100).optional(),
  maxim: z.number().int().min(0).max(500).nullable().optional(),
  ordre: z.number().int().min(0).max(10000).optional(),
  actiu: z.boolean().optional(),
});

const criteri = z.object({ criteri: z.string().max(40), valor: z.number().min(0).max(1_000_000).optional() });

export const estatImplantacioCrea = z.object({
  clau,
  nom: text(120).min(1),
  descripcio: textNull(2000),
  ordre: z.number().int().min(0).max(1000),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color #rrggbb").optional(),
  criteris: z.array(criteri).max(10).optional(),
  presencia: z.boolean().optional(),
  refEstatuts: textNull(200),
  actiu: z.boolean().optional(),
});

export const estatCandidaturaCrea = z.object({
  clau,
  nom: text(120).min(1),
  descripcio: textNull(2000),
  ordre: z.number().int().min(0).max(1000),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color #rrggbb").optional(),
  transicions: z.array(clau).max(20).optional(),
  fase: z.enum(["PREVIA", "PREPARACIO", "APROVACIO", "PRESENTADA", "FINAL", "DESCARTADA"]).optional(),
  terminiDies: z.number().int().min(0).max(365).nullable().optional(),
  refEstatuts: textNull(200),
  actiu: z.boolean().optional(),
});

export const reglaAlertaCrea = z.object({
  clau,
  nom: text(200).min(1),
  descripcio: textNull(2000),
  severitat: z.enum(SEVERITATS),
  activa: z.boolean().optional(),
  notificar: z.boolean().optional(),
  parametres: z.record(z.string().max(60), z.unknown()).optional(),
  refEstatuts: textNull(200),
  ordre: z.number().int().min(0).max(10000).optional(),
});

export const parametreCrea = z.object({
  clau: z.string().regex(/^[a-z][a-zA-Z0-9.]{1,80}$/, "Clau de paràmetre no vàlida"),
  valor: z.unknown(),
  descripcio: textNull(1000),
});

export const CATALEGS = {
  "tipus-organ": { crea: tipusOrganCrea, patch: tipusOrganCrea.partial() },
  "tipus-carrec": { crea: tipusCarrecCrea, patch: tipusCarrecCrea.partial() },
  "quadre-minim": { crea: quadreCrea, patch: quadreCrea.omit({ tipusOrganId: true, tipusCarrecId: true }).partial() },
  "estats-implantacio": { crea: estatImplantacioCrea, patch: estatImplantacioCrea.partial() },
  "estats-candidatura": { crea: estatCandidaturaCrea, patch: estatCandidaturaCrea.partial() },
  "regles-alerta": { crea: reglaAlertaCrea, patch: reglaAlertaCrea.partial() },
  parametres: { crea: parametreCrea, patch: parametreCrea.omit({ clau: true }).partial() },
} as const;

export type CatalegNom = keyof typeof CATALEGS;
export const esCatalegNom = (v: string): v is CatalegNom => Object.prototype.hasOwnProperty.call(CATALEGS, v);
