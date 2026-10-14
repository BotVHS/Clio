/**
 * Altaveu Imatge — DTO de l'API `/api/altaveu/imatge/**` (docs/imatge/contracte.md §6.4).
 * CONTRACTE: tipus, zod i utilitats pures (importable al client).
 *
 * Totes les rutes: `requireAltaveuApi` / `requireProjecteImatge` (lib/imatge/acces.ts),
 * zod, `dynamic = "force-dynamic"`, ids validats amb ID_RE, 404 si no es pot veure
 * (mai 403), 403 si es veu però no s'hi arriba al nivell. Dates ISO 8601.
 *
 * RUTES (★ = fetes a la Fase 0.1; la resta, propietari entre claudàtors):
 *   ★ GET    /api/altaveu/imatge/projectes?ambit=&q=&estat=&cursor=&limit=      → LlistaProjectesImatgeResponse
 *   ★ POST   /api/altaveu/imatge/projectes                                       CrearProjecteImatge → ProjecteImatgeDetall
 *   ★ GET    /api/altaveu/imatge/projectes/[id]                                  → ProjecteImatgeDetall
 *   ★ PATCH  /api/altaveu/imatge/projectes/[id]                                  DesaProjecteImatge → DesaProjecteImatgeResponse (409 si `revisio` no és la vigent)
 *   ★ DELETE /api/altaveu/imatge/projectes/[id]
 *     POST   /api/altaveu/imatge/projectes/[id]/tesselles/consulta               { hashes } → { falten }               [F1.18]
 *     PUT    /api/altaveu/imatge/projectes/[id]/tesselles/[hash]                 cos .ctl (gzip opcional) → 201          [F1.18]
 *     GET    /api/altaveu/imatge/projectes/[id]/tesselles/[hash]                 → .ctl (immutable, cache 1 any)        [F1.18]
 *     GET    /api/altaveu/imatge/projectes/[id]/miniatura                        → PNG/WebP                              [F1.18]
 *     GET    /api/altaveu/imatge/projectes/[id]/fitxer                           → .clio-img                            [F1.15]
 *     POST   /api/altaveu/imatge/importa                                         multipart (PSD, PNG, .clio-img…)       [F1.14]
 *     GET|POST /api/altaveu/imatge/projectes/[id]/exportacions                  CrearExportImatge → ExportImatgeResum   [F1.15/F1.18]
 *     GET    /api/altaveu/imatge/exportacions/[id]/fitxer                        → binari                                [F1.15]
 *     GET|POST /api/altaveu/imatge/projectes/[id]/versions, …/versions/[vid]    → VersioImatgeResum                     [F1.16]
 *     POST   /api/altaveu/imatge/projectes/[id]/duplica                                                                  [F1.17]
 *     PUT    /api/altaveu/imatge/projectes/[id]/membres                                                                  [F1.17]
 *     POST   /api/altaveu/imatge/projectes/[id]/a-video                          exporta a VideoRecurs (DERIVAT)         [F5.7]
 *     GET|POST /api/altaveu/imatge/projectes/[id]/comentaris(/[cid])                                                    [F5.1]
 *     POST   /api/altaveu/imatge/projectes/[id]/aprovacio                                                                [F5.2]
 *     POST|DELETE /api/altaveu/imatge/projectes/[id]/bloqueig                                                            [F5.3]
 *     GET|POST /api/altaveu/imatge/plantilles(/[id])                             (sistema + ImatgePlantilla)             [F4.10/F4.12]
 *     POST   /api/altaveu/imatge/plantilles/[id]/lot                             CSV → N projectes                       [F4.15]
 *     GET    /api/altaveu/imatge/marques/[id]  · PATCH (columna `imatge`)                                                [F4.11]
 *     GET|POST /api/altaveu/imatge/actius?tipus=PINZELL|PATRO|ESTIL_CAPA|…      (VideoActiu)                            [F2.8/F4.8/F4.9]
 *     GET    /api/altaveu/imatge/cerca?q=                                                                                [F5.16]
 *     /api/public/altaveu/imatge/revisio/[token]/**                              revisió pública                         [F5.2]
 */

import { z } from "zod";
import type { AmbitResum, UsuariResum } from "@/lib/altaveu/api";
import type { VisibilitatAltaveu } from "@/lib/altaveu/base";
import type { DocumentImatge } from "./model/document";

export { ID_RE, parseAmbit, type AmbitLlista, type AmbitResum, type UsuariResum } from "@/lib/altaveu/api";

export const ESTATS_PROJECTE_IMATGE = ["ESBORRANY", "EN_REVISIO", "CANVIS_DEMANATS", "APROVAT", "ARXIVAT"] as const;
export type EstatProjecteImatge = (typeof ESTATS_PROJECTE_IMATGE)[number];
export const ORIGENS_PROJECTE_IMATGE = ["MANUAL", "PLANTILLA", "RECURS", "IMPORTACIO", "DUPLICAT", "MCP", "LOT", "VIDEO", "PREMSA", "PLE", "PARLAMENT"] as const;
export type OrigenProjecteImatge = (typeof ORIGENS_PROJECTE_IMATGE)[number];

/** Tipus nous de VideoActiu que fa servir l'editor d'imatges (columna `tipus`, text lliure a la BD) */
export const TIPUS_ACTIU_IMATGE = ["PINZELL", "PATRO", "ESTIL_CAPA", "DEGRADAT", "MOSTRES", "FORMA", "ACCIO", "PERFIL_ICC", "FONT", "LUT"] as const;
export type TipusActiuImatge = (typeof TIPUS_ACTIU_IMATGE)[number];

/** Mida màxima d'un document desat per PATCH (JSON, sense píxels) */
export const MIDA_MAX_DOCUMENT_JSON = 16 * 1024 * 1024;

// ─── Projectes ────────────────────────────────────────────────────────────────

export interface ProjecteImatgeResum {
  id: string;
  titol: string;
  descripcio: string | null;
  estat: EstatProjecteImatge;
  visibilitat: VisibilitatAltaveu;
  origenTipus: OrigenProjecteImatge;
  amplada: number;
  alcada: number;
  capes: number;
  artboards: number;
  miniaturaUrl: string | null;
  ambit: AmbitResum | null;
  propietari: UsuariResum | null;
  rol: "PROPIETARI" | "EDITOR" | "LECTOR" | "ESPAI" | "ORGANITZACIO";
  revisio: number;
  editatAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjecteImatgeDetall extends ProjecteImatgeResum {
  /** document vigent (tessel·les per hash: es baixen de …/tesselles/[hash]) */
  document: DocumentImatge;
  nivell: "VIEW" | "EDIT";
  marcaId: string | null;
  plantillaId: string | null;
  membres: Array<UsuariResum & { rol: "EDITOR" | "LECTOR" }>;
  /** avisos de validació contra els registres (modes sense implementació…) */
  avisos: string[];
}

export interface LlistaProjectesImatgeResponse {
  projectes: ProjecteImatgeResum[];
  seguent: string | null;
}

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const slug = z.string().regex(/^[a-z0-9-]{1,80}$/);

export const crearProjecteImatgeSchema = z.object({
  titol: z.string().trim().max(200).optional(),
  espaiSlug: slug.optional(),
  visibilitat: z.enum(["PRIVAT", "ESPAI", "ORGANITZACIO"]).optional(),
  marcaId: id.optional(),
  /** document nou buit… */
  nou: z
    .object({
      amplada: z.number().int().min(1).max(30000),
      alcada: z.number().int().min(1).max(30000),
      resolucio: z.number().min(1).max(10000).optional(),
      espaiColor: z.enum(["srgb", "display-p3"]).optional(),
      profunditat: z.union([z.literal(8), z.literal(16)]).optional(),
      fons: z.enum(["blanc", "negre", "transparent"]).optional(),
    })
    .optional(),
  /** …o des d'una plantilla del sistema (id) amb valors */
  plantilla: z.object({ id: z.string().max(80), mida: z.string().max(40), valors: z.record(z.string().max(64), z.string().max(5000)) }).optional(),
  /** …o un document ja fet (MCP, importadors al navegador). Les tessel·les es pugen després (PUT …/tesselles/[hash]). */
  document: z.unknown().optional(),
});
export type CrearProjecteImatge = z.infer<typeof crearProjecteImatgeSchema>;

export const desaProjecteImatgeSchema = z.object({
  /** revisió sobre la qual s'ha editat (concurrència optimista) */
  revisio: z.number().int().min(0),
  document: z.unknown().optional(),
  titol: z.string().trim().min(1).max(200).optional(),
  descripcio: z.string().max(5000).nullable().optional(),
  marcaId: id.nullable().optional(),
  /** desa també una versió (F1.16) amb aquest nom */
  versio: z.object({ nom: z.string().max(200).optional(), automatica: z.boolean().optional() }).optional(),
});
export type DesaProjecteImatge = z.infer<typeof desaProjecteImatgeSchema>;

export interface DesaProjecteImatgeResponse {
  revisio: number;
  updatedAt: string;
  /** tessel·les que el document referencia i el servidor encara no té: cal pujar-les (PUT) */
  falten: string[];
  avisos: string[];
}

/** 409: algú altre ha desat (F1.16 resol el conflicte) */
export interface ErrorConflicteImatge {
  codi: "CONFLICTE";
  revisio: number;
  editorId: string | null;
  editatAt: string | null;
}

// ─── Exportacions, versions (F1.15, F1.16) ────────────────────────────────────

export const crearExportImatgeSchema = z.object({
  format: z.string().regex(/^[a-z0-9-]{1,40}$/),
  opcions: z.record(z.string().max(64), z.unknown()).optional(),
  artboardId: id.nullable().optional(),
  preset: z.string().max(60).optional(),
  /** el navegador ja l'ha renderitzat: el cos es puja a continuació */
  origen: z.enum(["NAVEGADOR", "SERVIDOR"]).default("SERVIDOR"),
  lotId: id.optional(),
});
export type CrearExportImatge = z.infer<typeof crearExportImatgeSchema>;

export interface ExportImatgeResum {
  id: string;
  projecteId: string;
  format: string;
  artboardId: string | null;
  preset: string | null;
  estat: "PENDENT" | "RENDERITZANT" | "COMPLETAT" | "ERROR" | "CANCELLAT";
  progres: number;
  error: string | null;
  mida: number | null;
  amplada: number | null;
  alcada: number | null;
  desactualitzada: boolean;
  url: string | null;
  createdAt: string;
}

export interface VersioImatgeResum {
  id: string;
  revisio: number;
  nom: string | null;
  automatica: boolean;
  miniaturaUrl: string | null;
  autor: UsuariResum | null;
  createdAt: string;
}

// ─── Tessel·les (F1.18) ───────────────────────────────────────────────────────

export const consultaTessellesSchema = z.object({ hashes: z.array(z.string().regex(/^[0-9a-f]{64}$/)).max(20_000) });
/** Mida màxima del cos d'un PUT de tessel·la (binari .ctl sense comprimir de 16 bits + capçalera) */
export const MIDA_MAX_TESSELLA = 16 + 256 * 256 * 4 * 2;

export function urlTessella(projecteId: string, hash: string): string {
  return `/api/altaveu/imatge/projectes/${encodeURIComponent(projecteId)}/tesselles/${hash}`;
}
export function urlMiniatura(projecteId: string, revisio?: number): string {
  return `/api/altaveu/imatge/projectes/${encodeURIComponent(projecteId)}/miniatura${revisio != null ? `?r=${revisio}` : ""}`;
}
