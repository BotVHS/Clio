import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Email no vàlid"),
  password: z.string().min(1, "La contrasenya és obligatòria"),
});

const tipusIntervencioEnum = z.enum([
  "PREGUNTA_PRESIDENT",
  "RESPOSTA_PRESIDENT",
  "PREGUNTA_GOVERN",
  "RESPOSTA_GOVERN",
  "DEFENSA_PROPOSICIO",
  "DEFENSA_CRITICA",
  "POSICIONAMENT",
  "COMPAREIXENCA_EXPOSICIO",
  "DIPUTAT_PREGUNTA",
  "COMPAREIXENT_RESPOSTA",
  "SESSIO_INFORMATIVA",
  "PROPOSTA_RESOLUCIO",
  "SOL_LICITUD",
  "DEBAT_GENERAL",
]);

const tipusPuntEnum = z.enum([
  "PREGUNTA_PRESIDENT",
  "PREGUNTA_GOVERN",
  "DEBAT_PROPOSICIO_LLEI",
  "COMPAREIXENCA",
  "SESSIO_INFORMATIVA",
  "PROPOSTA_RESOLUCIO",
  "SOL_LICITUD",
  "DEBAT_GENERAL",
]);

export const intervencioCreateSchema = z.object({
  comissioId: z.string().min(1).optional().nullable(),
  data: z.string().datetime().or(z.string().min(1)),
  sessioId: z.string().optional().nullable(),
  puntOrdreId: z.string().optional().nullable(),

  // Qui intervé
  politic: z.string().min(1, "Cal indicar el polític"),
  grup: z.string().optional().nullable(),
  tramit: z.string().optional().nullable(),

  // Contingut textual
  textComplet: z.string().optional().nullable(),
  textResum: z.string().optional().nullable(),
  paginesPDF: z.string().optional().nullable(),

  // Per a preguntes al Govern
  conseilerRespon: z.string().optional().nullable(),
  textPregunta: z.string().optional().nullable(),
  textResposta: z.string().optional().nullable(),

  // Per a compareixences
  compareixent: z.string().optional().nullable(),
  entitat: z.string().optional().nullable(),
  textExposicio: z.string().optional().nullable(),
  textRespostaCompareixent: z.string().optional().nullable(),

  // Metadades
  tipusSessio: z.enum(["PLE", "COMISSIO"]).optional().nullable(),
  tipusIntervencio: tipusIntervencioEnum,
  momentIntervencio: z.enum(["MATI", "TARDA"]).optional().nullable(),
  ordre: z.number().int().min(1).optional().nullable(),
  votacio: z
    .enum(["APROVAT", "REBUTJAT", "ABSTENCIO", "SENSE_VOTACIO", "NO_HI_EREM"])
    .optional()
    .nullable(),

  // Generat per IA
  resum: z.string().optional().nullable(),
  temesPrincipals: z.array(z.string()).default([]),
  tonalitat: z
    .enum(["CRITICA", "PROPOSITIVA", "INFORMATIVA", "NEUTRAL"])
    .optional()
    .nullable(),

  // Intern
  linkVideo: z.string().url().optional().nullable().or(z.literal("")),
  tags: z.array(z.string()).default([]),
  valoracio: z.number().int().min(1).max(5).optional().nullable(),
  notesPrivades: z.string().optional().nullable(),
});

export const intervencioUpdateSchema = intervencioCreateSchema.partial();

export const sessioCreateSchema = z.object({
  comissioId: z.string().min(1).optional().nullable(),
  tipusSessio: z.enum(["PLE", "COMISSIO"]).default("PLE"),
  tipusPle: z.string().optional().nullable(),
  numero: z.string().optional().nullable(),
  data: z.string().min(1, "La data és obligatòria"),
  hora: z.string().optional().nullable(),
  descripcio: z.string().optional().nullable(),
});

export const sessioUpdateSchema = sessioCreateSchema.partial();

export const puntOrdreCreateSchema = z.object({
  sessioId: z.string().min(1, "La sessió és obligatòria"),
  tipusPunt: tipusPuntEnum,
  tramit: z.string().optional().nullable(),
  tema: z.string().optional().nullable(),
  ordre: z.number().int().min(1).optional().nullable(),
});

export const puntOrdreUpdateSchema = puntOrdreCreateSchema.partial();

export const comissioCreateSchema = z.object({
  nom: z.string().min(1, "El nom és obligatori"),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, "El color ha de ser un hex vàlid"),
});

export const cercaSchema = z.object({
  q: z.string().default(""),
  comissio: z.string().optional(),
  tipusIntervencio: z.string().optional(),
  tipusSessio: z.string().optional(),
  votacio: z.string().optional(),
  tonalitat: z.string().optional(),
  valoracio: z.string().optional(),
  sort: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type IntervencioCreateInput = z.infer<typeof intervencioCreateSchema>;
export type IntervencioUpdateInput = z.infer<typeof intervencioUpdateSchema>;
export type SessioCreateInput = z.infer<typeof sessioCreateSchema>;
export type PuntOrdreCreateInput = z.infer<typeof puntOrdreCreateSchema>;
export type CercaInput = z.infer<typeof cercaSchema>;
