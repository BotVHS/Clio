/**
 * Validació (zod) de les peticions de l'API d'Organigrama.
 *
 * El contingut del diagrama es valida només estructuralment (ids, posicions,
 * límits de mida): els camps de `data` de cada node són lliures perquè l'editor
 * n'afegeix de nous sense haver de migrar res. Vegeu types.ts per a l'esquema.
 */

import { z } from "zod";

export const MAX_NODES = 2000;
export const MAX_EDGES = 4000;
/** Mida màxima del JSON serialitzat d'un diagrama */
export const MAX_DADES_BYTES = 3 * 1024 * 1024;
/** Mida màxima de la miniatura (data URL) */
export const MAX_MINIATURA_BYTES = 400 * 1024;
/** Versions guardades per diagrama (les automàtiques més antigues es purguen) */
export const MAX_VERSIONS = 100;
/** Interval mínim entre instantànies automàtiques de l'autodesat */
export const AUTO_SNAPSHOT_MS = 30 * 60 * 1000;

export const AMBITS = ["NACIONAL", "VEGUERIA", "COMARCAL", "LOCAL", "SECTORIAL", "ALTRE"] as const;

const finite = z.number().refine(Number.isFinite, "Nombre no vàlid");

const nodeSchema = z.looseObject({
  id: z.string().min(1).max(100),
  type: z.string().min(1).max(40),
  position: z.object({ x: finite, y: finite }),
  data: z.record(z.string(), z.unknown()),
  parentId: z.string().max(100).optional(),
});

const edgeSchema = z.looseObject({
  id: z.string().min(1).max(100),
  source: z.string().min(1).max(100),
  target: z.string().min(1).max(100),
});

export const dadesSchema = z.looseObject({
  versio: z.number().int().min(1),
  nodes: z.array(nodeSchema).max(MAX_NODES, `Com a màxim ${MAX_NODES} elements`),
  edges: z.array(edgeSchema).max(MAX_EDGES, `Com a màxim ${MAX_EDGES} connexions`),
  viewport: z.object({ x: finite, y: finite, zoom: finite }).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
});

const miniaturaSchema = z
  .string()
  .max(MAX_MINIATURA_BYTES, "Miniatura massa gran")
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, "Miniatura no vàlida");

const nomSchema = z.string().trim().min(1, "El nom és obligatori").max(160, "Nom massa llarg");

export const createSchema = z.object({
  nom: nomSchema,
  descripcio: z.string().trim().max(2000).optional().nullable(),
  ambit: z.enum(AMBITS).default("NACIONAL"),
  territori: z.string().trim().max(120).optional().nullable(),
  dades: dadesSchema.optional(),
  /** Duplicar un organigrama existent (ignora `dades`) */
  duplicarDe: z.string().min(1).optional(),
});

export const updateSchema = z.object({
  nom: nomSchema.optional(),
  descripcio: z.string().trim().max(2000).optional().nullable(),
  ambit: z.enum(AMBITS).optional(),
  territori: z.string().trim().max(120).optional().nullable(),
  dades: dadesSchema.optional(),
  miniatura: miniaturaSchema.optional().nullable(),
  arxivat: z.boolean().optional(),
  /** Només ADMIN: restringeix l'edició als responsables del territori (vegeu route.ts) */
  restringitTerritori: z.boolean().optional(),
  /** Revisió sobre la qual s'ha fet l'edició; si no coincideix → 409 */
  revisio: z.number().int().min(1).optional(),
});

export const versionCreateSchema = z.object({
  nom: z.string().trim().min(1).max(120),
});

/** Comprova la mida serialitzada de `dades`. */
export function dadesTooLarge(dades: unknown): boolean {
  return Buffer.byteLength(JSON.stringify(dades), "utf8") > MAX_DADES_BYTES;
}
