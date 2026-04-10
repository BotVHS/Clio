import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Email no vàlid"),
  password: z.string().min(1, "La contrasenya és obligatòria"),
});

const tipusIntervencioEnum = z.enum([
  "PREGUNTA_GOVERN",
  "RESPOSTA_GOVERN",
  "DEFENSA_PROPOSICIO",
  "POSICIONAMENT",
  "COMPAREIXENCA_EXPOSICIO",
  "SESSIO_INFORMATIVA",
  "PROPOSTA_RESOLUCIO",
  "DEBAT_GENERAL",
]);

export const intervencioCreateSchema = z.object({
  comissioId: z.string().min(1).optional().nullable(),
  data: z.string().datetime().or(z.string().min(1)),
  politic: z.string().min(1, "Cal indicar el polític"),
  tipusSessio: z.enum(["PLE", "COMISSIO"]).optional().nullable(),
  tipusIntervencio: tipusIntervencioEnum,
  resum: z.string().optional().nullable(),
  textComplet: z.string().optional().nullable(),
  paginesPDF: z.string().optional().nullable(),
  tags: z.array(z.string()).default([]),
  temesPrincipals: z.array(z.string()).default([]),
  linkVideo: z.string().url().optional().nullable().or(z.literal("")),
  valoracio: z.number().int().min(1).max(5).optional().nullable(),
  notesPrivades: z.string().optional().nullable(),
});

export const intervencioUpdateSchema = intervencioCreateSchema.partial();

export const comissioCreateSchema = z.object({
  nom: z.string().min(1, "El nom és obligatori"),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "El color ha de ser un hex vàlid"),
});

export const cercaSchema = z.object({
  q: z.string().default(""),
  comissio: z.string().optional(),
  tipusIntervencio: z.string().optional(),
  tipusSessio: z.string().optional(),
  valoracio: z.string().optional(),
  sort: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type IntervencioCreateInput = z.infer<typeof intervencioCreateSchema>;
export type IntervencioUpdateInput = z.infer<typeof intervencioUpdateSchema>;
export type CercaInput = z.infer<typeof cercaSchema>;

// ─── Xarxes Socials ───────────────────────────────────────────────────────────

const plataformaSocialEnum = z.enum(["TIKTOK", "TWITTER", "INSTAGRAM"]);

export const compteSocialCreateSchema = z.object({
  nom: z.string().min(1, "El nom és obligatori").max(120),
  plataforma: plataformaSocialEnum,
  handle: z
    .string()
    .min(1, "El handle és obligatori")
    .max(100)
    .regex(/^[a-zA-Z0-9._\-]+$/, "Handle invàlid (només lletres, números, punts, guions i guions baixos)"),
  urlPerfil: z.string().url("URL de perfil invàlida").optional().nullable().or(z.literal("")),
});

export const postSocialCreateSchema = z.object({
  compteId: z.string().cuid("ID de compte invàlid"),
  dataPublicacio: z.string().min(1, "La data és obligatòria"),
  textPost: z.string().max(5000).optional().nullable(),
  imatgesUrl: z.array(z.string().url("URL d'imatge invàlida")).max(10).default([]),
  videoUrl: z.string().url("URL de vídeo invàlida").optional().nullable().or(z.literal("")),
  metadades: z.record(z.string(), z.unknown()).optional().nullable(),
});

export type CompteSocialCreateInput = z.infer<typeof compteSocialCreateSchema>;
export type PostSocialCreateInput = z.infer<typeof postSocialCreateSchema>;
