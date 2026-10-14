/**
 * Altaveu Imatge — utilitats de servidor per a les rutes (files Prisma → DTO,
 * sincronització de recursos i tessel·les). NOMÉS servidor.
 */

import { createHash } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import type { ContextAltaveu, ProjecteAcces } from "../altaveu/acces";
import { nivellProjecte } from "../altaveu/acces";
import type { VisibilitatAltaveu } from "../altaveu/base";
import { artboards, tessellesDocument } from "./model/consultes";
import type { DocumentImatge } from "./model/document";
import { parseDocument } from "./model/validacio";
import { urlMiniatura, type EstatProjecteImatge, type OrigenProjecteImatge, type ProjecteImatgeDetall, type ProjecteImatgeResum } from "./api";

export const PROJECTE_IMATGE_RESUM_INCLUDE = {
  propietari: { select: { id: true, name: true } },
  espaiMunicipal: { select: { id: true, slug: true, nom: true } },
  membres: { select: { userId: true, rol: true } },
} satisfies Prisma.ImatgeProjecteInclude;

export const PROJECTE_IMATGE_DETALL_INCLUDE = {
  propietari: { select: { id: true, name: true } },
  espaiMunicipal: { select: { id: true, slug: true, nom: true } },
  membres: { select: { userId: true, rol: true, user: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.ImatgeProjecteInclude;

export type ProjecteImatgeResumRow = Prisma.ImatgeProjecteGetPayload<{ include: typeof PROJECTE_IMATGE_RESUM_INCLUDE }>;
export type ProjecteImatgeDetallRow = Prisma.ImatgeProjecteGetPayload<{ include: typeof PROJECTE_IMATGE_DETALL_INCLUDE }>;

function rol(ctx: ContextAltaveu, p: ProjecteAcces): ProjecteImatgeResum["rol"] {
  if (p.propietariId === ctx.userId) return "PROPIETARI";
  const m = p.membres.find((x) => x.userId === ctx.userId);
  if (m) return m.rol === "LECTOR" ? "LECTOR" : "EDITOR";
  return p.espaiMunicipalId ? "ESPAI" : "ORGANITZACIO";
}

export function projecteImatgeResum(row: ProjecteImatgeResumRow | ProjecteImatgeDetallRow, ctx: ContextAltaveu): ProjecteImatgeResum {
  return {
    id: row.id,
    titol: row.titol,
    descripcio: row.descripcio,
    estat: row.estat as EstatProjecteImatge,
    visibilitat: row.visibilitat as VisibilitatAltaveu,
    origenTipus: row.origenTipus as OrigenProjecteImatge,
    amplada: row.amplada,
    alcada: row.alcada,
    capes: row.capes,
    artboards: row.artboards,
    miniaturaUrl: row.miniaturaPath ? urlMiniatura(row.id, row.revisio) : null,
    ambit: row.espaiMunicipal ? { espaiId: row.espaiMunicipal.id, slug: row.espaiMunicipal.slug, nom: row.espaiMunicipal.nom } : null,
    propietari: row.propietari ? { id: row.propietari.id, name: row.propietari.name } : null,
    rol: rol(ctx, row),
    revisio: row.revisio,
    editatAt: row.editatAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function projecteImatgeDetall(row: ProjecteImatgeDetallRow, ctx: ContextAltaveu, avisos: string[] = []): ProjecteImatgeDetall {
  const n = nivellProjecte(ctx, row);
  return {
    ...projecteImatgeResum(row, ctx),
    document: parseDocument(row.document),
    nivell: n === "EDIT" ? "EDIT" : "VIEW",
    marcaId: row.marcaId,
    plantillaId: row.plantillaId,
    membres: row.membres.map((m) => ({ id: m.user.id, name: m.user.name, rol: m.rol === "LECTOR" ? "LECTOR" : "EDITOR" })),
    avisos,
  };
}

/** sha256 del document canònic (JSON tal com el retorna `parseDocument`) */
export function hashDocument(doc: DocumentImatge): string {
  return createHash("sha256").update(JSON.stringify(doc)).digest("hex");
}

/** Camps desnormalitzats d'un document */
export function desnormalitza(doc: DocumentImatge): { amplada: number; alcada: number; capes: number; artboards: number; versioModel: number } {
  return { amplada: doc.amplada, alcada: doc.alcada, capes: Object.keys(doc.capes).length, artboards: artboards(doc).length, versioModel: doc.versio };
}

/** Recalcula ImatgeProjecteRecurs (recursos que el document referencia) */
export async function sincronitzaRecursosImatge(tx: Prisma.TransactionClient, projecteId: string, recursIds: string[]): Promise<void> {
  await tx.imatgeProjecteRecurs.deleteMany({ where: { projecteId, recursId: { notIn: recursIds } } });
  if (recursIds.length) await tx.imatgeProjecteRecurs.createMany({ data: recursIds.map((recursId) => ({ projecteId, recursId })), skipDuplicates: true });
}

/**
 * Tessel·les del document que el servidor encara no té. Les que ja existeixen
 * (ImatgeTessella) però no són del projecte NO s'hi enllacen aquí: el client les
 * ha de pujar igualment (PUT), així el servidor no revela si un altre projecte
 * ja té aquell contingut (antifiltració, §6.2).
 */
export async function tessellesQueFalten(projecteId: string, doc: DocumentImatge): Promise<string[]> {
  const hs = Array.from(tessellesDocument(doc));
  if (!hs.length) return [];
  const ja = await prisma.imatgeProjecteTessella.findMany({ where: { projecteId, hash: { in: hs } }, select: { hash: true } });
  const s = new Set(ja.map((x) => x.hash));
  return hs.filter((h) => !s.has(h)).sort();
}
