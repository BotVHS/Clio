/**
 * Col·leccions intel·ligents del Drive (cerques desades dinàmiques) — part pura.
 *
 * Una col·lecció és un conjunt de regles (validades amb zod) que es tradueix a
 * un `Prisma.DriveNodeWhereInput`. Les parts que necessiten la BD o l'índex de
 * cerca (subarbre d'una carpeta, ids de la cerca full-text/semàntica, ids
 * compartits amb l'usuari) les resol lib/drive-colleccions.ts i arriben aquí ja
 * calculades via `ColleccioWhereContext`. El resultat final SEMPRE s'intersecta
 * amb els nodes visibles (getNodesAccess) al servidor: el filtre de visibilitat
 * d'aquí és només una pre-selecció barata.
 */

import { z } from "zod";
import type { Prisma } from "@prisma/client";
import type { PreviewCategory } from "./drive-file-types";

// ─── Categories de tipus de fitxer ──────────────────────────────────────────
// Mateixes categories que lib/drive-file-types.ts (getPreviewCategory) + "carpeta".

export type ColleccioMimeCat = Exclude<PreviewCategory, "unknown"> | "carpeta";

export const MIME_CATS = [
  "carpeta", "pdf", "docx", "legacy-doc", "xlsx", "pptx", "csv", "markdown", "text",
  "code", "image", "video", "audio", "zip",
] as const satisfies readonly ColleccioMimeCat[];

export const MIME_CAT_LABELS: Record<ColleccioMimeCat, string> = {
  carpeta: "Carpetes",
  pdf: "PDF",
  docx: "Word / ODT",
  "legacy-doc": "Word antic (.doc)",
  xlsx: "Fulls de càlcul",
  pptx: "Presentacions",
  csv: "CSV",
  markdown: "Markdown",
  text: "Text",
  code: "Codi",
  image: "Imatges",
  video: "Vídeo",
  audio: "Àudio",
  zip: "Arxius comprimits",
};

interface MimeRule { prefixes?: string[]; equals?: string[]; contains?: string[]; exts?: string[] }

const MIME_RULES: Record<Exclude<ColleccioMimeCat, "carpeta">, MimeRule> = {
  image: { prefixes: ["image/"], exts: ["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp", "avif", "heic", "heif", "tif", "tiff"] },
  pdf: { equals: ["application/pdf"], exts: ["pdf"] },
  video: { prefixes: ["video/"], exts: ["mp4", "m4v", "webm", "mov", "mkv", "avi", "wmv"] },
  audio: { prefixes: ["audio/"], exts: ["mp3", "wav", "ogg", "oga", "opus", "flac", "aac", "m4a"] },
  docx: { contains: ["wordprocessingml", "opendocument.text"], exts: ["docx", "odt"] },
  "legacy-doc": { equals: ["application/msword"], exts: ["doc"] },
  xlsx: { contains: ["spreadsheetml", "opendocument.spreadsheet"], equals: ["application/vnd.ms-excel"], exts: ["xlsx", "xls", "ods"] },
  pptx: { contains: ["presentationml", "opendocument.presentation"], exts: ["pptx", "odp"] },
  csv: { equals: ["text/csv", "text/tab-separated-values"], exts: ["csv", "tsv"] },
  markdown: { equals: ["text/markdown", "text/x-markdown"], exts: ["md", "markdown"] },
  text: { equals: ["text/plain"], exts: ["txt", "log", "rtf"] },
  code: {
    equals: ["application/json", "application/xml", "text/html", "text/css", "text/javascript", "text/typescript", "text/yaml"],
    exts: ["js", "ts", "tsx", "jsx", "py", "json", "xml", "html", "htm", "css", "sql", "yml", "yaml", "sh", "java", "go", "rs", "php"],
  },
  zip: { equals: ["application/zip", "application/x-zip-compressed", "application/x-7z-compressed", "application/vnd.rar"], exts: ["zip", "7z", "rar"] },
};

/** Condició Prisma d'una categoria de tipus (aproximació per mimetype i extensió). */
export function mimeCatWhere(cat: ColleccioMimeCat): Prisma.DriveNodeWhereInput {
  if (cat === "carpeta") return { tipus: "CARPETA" };
  const r = MIME_RULES[cat];
  const or: Prisma.DriveNodeWhereInput[] = [];
  for (const p of r.prefixes ?? []) or.push({ mimetype: { startsWith: p, mode: "insensitive" } });
  if (r.equals?.length) or.push({ mimetype: { in: r.equals } });
  for (const c of r.contains ?? []) or.push({ mimetype: { contains: c, mode: "insensitive" } });
  for (const e of r.exts ?? []) or.push({ nom: { endsWith: `.${e}`, mode: "insensitive" } });
  return { tipus: "FITXER", OR: or };
}

// ─── Regles ─────────────────────────────────────────────────────────────────

export const ENTITAT_TIPUS = [
  "INTERVENCIO", "PROPOSTA_RESOLUCIO", "MUNICIPI_DECRET", "CONEIXEMENT", "POST_SOCIAL", "MUNICIPI",
] as const;
export const ESTATS = ["ESBORRANY", "REVISIO", "APROVAT", "ARXIVAT"] as const;

const idSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/, "Identificador invàlid");
const dateSchema = z
  .string()
  .trim()
  .refine((s) => !isNaN(new Date(s).getTime()), "Data invàlida");

export const colleccioReglesSchema = z
  .object({
    q: z.string().trim().max(200).optional(),
    semantic: z.boolean().optional(),
    tags: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
    /** "any" (per defecte): alguna de les etiquetes; "all": totes */
    tagsMode: z.enum(["any", "all"]).optional(),
    mimeCats: z.array(z.enum(MIME_CATS)).max(MIME_CATS.length).default([]),
    dataDes: dateSchema.optional(),
    dataFins: dateSchema.optional(),
    /** Camp de data per a dataDes/dataFins (per defecte, darrera modificació) */
    dataCamp: z.enum(["updatedAt", "createdAt"]).optional(),
    entitatTipus: z.enum(ENTITAT_TIPUS).optional(),
    entitatId: idSchema.optional(),
    /** Id d'usuari o "me" (qui consulta la col·lecció) */
    ownerId: z.union([z.literal("me"), idSchema]).optional(),
    carpetaId: idSchema.optional(),
    estelat: z.boolean().optional(),
    estat: z.enum(ESTATS).optional(),
  })
  .strict()
  .refine((r) => !r.entitatId || !!r.entitatTipus, { message: "Cal el tipus d'entitat", path: ["entitatId"] })
  .refine(
    (r) => !r.dataDes || !r.dataFins || new Date(r.dataDes).getTime() <= new Date(r.dataFins).getTime(),
    { message: "L'interval de dates és invàlid", path: ["dataFins"] }
  );

export type ColleccioRegles = z.output<typeof colleccioReglesSchema>;
export type ColleccioReglesInput = z.input<typeof colleccioReglesSchema>;

/** Valida regles (p.ex. llegides de la BD); `null` si no són vàlides. */
export function parseRegles(v: unknown): ColleccioRegles | null {
  const r = colleccioReglesSchema.safeParse(v ?? {});
  return r.success ? r.data : null;
}

/** Cert si les regles no filtren res (la col·lecció seria "tot el Drive"). */
export function reglesBuides(r: ColleccioRegles): boolean {
  return !r.q && !r.tags.length && !r.mimeCats.length && !r.dataDes && !r.dataFins && !r.entitatTipus &&
    !r.ownerId && !r.carpetaId && r.estelat === undefined && !r.estat;
}

// ─── Metadades de la col·lecció ─────────────────────────────────────────────

export const COLLECCIO_ICONES = ["folder", "star", "file-text", "briefcase", "landmark", "megaphone", "calendar", "tag", "search", "flag"] as const;

export const colleccioInputSchema = z.object({
  nom: z.string().trim().min(1, "El nom és obligatori").max(80),
  icona: z.enum(COLLECCIO_ICONES).nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color invàlid").nullable().optional(),
  regles: colleccioReglesSchema,
  compartida: z.boolean().optional(),
  ordre: z.number().int().min(0).max(10_000).optional(),
});
export const colleccioPatchSchema = colleccioInputSchema.partial();

// ─── Regles → where ─────────────────────────────────────────────────────────

export interface ColleccioWhereContext {
  viewerId: string;
  isAdmin: boolean;
  /** Ids compartits amb l'usuari (USER/GRUP); pre-filtre de visibilitat per a no-admins */
  sharedIds?: readonly string[];
  /** Descendents vius de `carpetaId` (sense la carpeta); obligatori si hi ha carpetaId */
  subtreeIds?: readonly string[] | null;
  /** Ids trobats per la cerca (full-text o semàntica); null = no s'ha fet cerca a l'índex */
  textIds?: readonly string[] | null;
}

/** Construeix el where de Prisma a partir de regles ja validades. */
export function buildColleccioWhere(r: ColleccioRegles, ctx: ColleccioWhereContext): Prisma.DriveNodeWhereInput {
  const and: Prisma.DriveNodeWhereInput[] = [{ eliminat: false }];

  // Pre-filtre de visibilitat (la font de veritat és getNodesAccess, a posteriori)
  if (!ctx.isAdmin) {
    and.push({
      OR: [
        { ownerId: ctx.viewerId },
        { esCompartit: true },
        ...(ctx.sharedIds?.length ? [{ id: { in: [...ctx.sharedIds] } }] : []),
      ],
    });
  }

  if (r.q) {
    if (r.semantic) {
      // Semàntica: només els ids retornats per l'índex vectorial
      and.push({ id: { in: [...(ctx.textIds ?? [])] } });
    } else {
      // Full-text (Meilisearch) + coincidència de nom/etiqueta a la BD (robust si l'índex no hi és)
      and.push({
        OR: [
          ...(ctx.textIds?.length ? [{ id: { in: [...ctx.textIds] } }] : []),
          { nom: { contains: r.q, mode: "insensitive" } },
          { tags: { has: r.q } },
        ],
      });
    }
  }

  if (r.tags.length) {
    and.push(r.tagsMode === "all" ? { tags: { hasEvery: r.tags } } : { tags: { hasSome: r.tags } });
  }

  if (r.mimeCats.length) {
    and.push({ OR: r.mimeCats.map(mimeCatWhere) });
  }

  if (r.dataDes || r.dataFins) {
    const camp = r.dataCamp ?? "updatedAt";
    const range: Prisma.DateTimeFilter = {};
    if (r.dataDes) range.gte = new Date(r.dataDes);
    if (r.dataFins) {
      // Una data sense hora inclou tot el dia
      const fi = new Date(r.dataFins);
      if (/^\d{4}-\d{2}-\d{2}$/.test(r.dataFins)) fi.setUTCHours(23, 59, 59, 999);
      range.lte = fi;
    }
    and.push({ [camp]: range });
  }

  if (r.entitatTipus) {
    and.push({
      enllacos: {
        some: {
          entitatTipus: r.entitatTipus,
          suggerit: false,
          ...(r.entitatId ? { entitatId: r.entitatId } : {}),
        },
      },
    });
  }

  if (r.ownerId) and.push({ ownerId: r.ownerId === "me" ? ctx.viewerId : r.ownerId });

  if (r.carpetaId) and.push({ id: { in: [...(ctx.subtreeIds ?? [])] } });

  if (r.estelat === true) and.push({ stars: { some: { userId: ctx.viewerId } } });
  else if (r.estelat === false) and.push({ stars: { none: { userId: ctx.viewerId } } });

  if (r.estat) and.push({ estat: r.estat });

  return { AND: and };
}

// ─── Paginació ──────────────────────────────────────────────────────────────

export const COLLECCIO_PAGE_MAX = 200;
export const COLLECCIO_PAGE_DEFAULT = 50;
/** Màxim de candidats que s'avaluen (es marca `truncat` si se supera) */
export const COLLECCIO_MAX_CANDIDATS = 2000;

export function parsePagina(sp: URLSearchParams): { page: number; pageSize: number } {
  const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(COLLECCIO_PAGE_MAX, Math.max(1, parseInt(sp.get("pageSize") ?? String(COLLECCIO_PAGE_DEFAULT), 10) || COLLECCIO_PAGE_DEFAULT));
  return { page, pageSize };
}
