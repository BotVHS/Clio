/**
 * Plantilles de documents del Drive — part amb BD (NOMÉS servidor).
 * Substitució de marcadors a lib/drive-plantilles-core.ts.
 *
 *  - seguentNumero: comptador atòmic per (tipus, legislatura) → {{num}}.
 *  - llistarPlantilles: plantilles (esPlantilla = true) que l'usuari pot veure.
 *  - generarContingut: llegeix la plantilla i hi substitueix els marcadors.
 */

import { prisma } from "./prisma";
import { resolvePhysicalPath } from "./drive-storage";
import { readFileContent } from "./drive-preview";
import { assertSafeZip } from "./zip-guard";
import { getNodesAccess, type DriveAccessUser } from "./drive-access";
import {
  docxPlainText,
  findPlaceholders,
  plantillaKind,
  replacePlaceholdersDocx,
  replacePlaceholdersText,
  type PlaceholderValues,
  type PlantillaKind,
} from "./drive-plantilles-core";

/** Mida màxima d'una plantilla (es processa en memòria) */
export const MAX_PLANTILLA_BYTES = 20 * 1024 * 1024;

/**
 * Incrementa i retorna el comptador de (tipus, legislatura). Atòmic: un sol
 * INSERT ... ON CONFLICT DO UPDATE ... RETURNING (dues peticions concurrents
 * mai no obtenen el mateix número).
 */
export async function seguentNumero(tipus: string, legislatura: string): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ ultim: number }>>`
    INSERT INTO "ComptadorDocument" (tipus, legislatura, ultim)
    VALUES (${tipus}, ${legislatura}, 1)
    ON CONFLICT (tipus, legislatura)
    DO UPDATE SET ultim = "ComptadorDocument".ultim + 1
    RETURNING ultim
  `;
  return Number(rows[0].ultim);
}

export interface PlantillaResum {
  id: string;
  nom: string;
  mimetype: string | null;
  esCompartit: boolean;
  updatedAt: Date;
  tipusTramit: string | null;
}

/** Plantilles vives que l'usuari pot veure (propis, Espai Comú, compartits). */
export async function llistarPlantilles(user: DriveAccessUser, limit = 200): Promise<PlantillaResum[]> {
  const rows = await prisma.driveNode.findMany({
    where: { esPlantilla: true, eliminat: false, tipus: "FITXER" },
    orderBy: { nom: "asc" },
    take: 1000,
    select: { id: true, nom: true, mimetype: true, esCompartit: true, updatedAt: true, tramit: { select: { tipus: true } } },
  });
  const plantilles = rows.filter((r) => plantillaKind(r.nom) !== null);
  if (!plantilles.length) return [];
  const acc = await getNodesAccess(user, plantilles.map((r) => r.id));
  return plantilles
    .filter((r) => { const a = acc.get(r.id); return !!a?.canView && !a.trashed; })
    .slice(0, limit)
    .map((r) => ({ id: r.id, nom: r.nom, mimetype: r.mimetype, esCompartit: r.esCompartit, updatedAt: r.updatedAt, tipusTramit: r.tramit?.tipus ?? null }));
}

const zipLoader = async (b: Buffer) => (await assertSafeZip(b)).zip;

export interface PlantillaFont {
  kind: PlantillaKind;
  buffer: Buffer;
}

/** Llegeix el contingut d'una plantilla (desxifrant-lo si cal). */
export async function llegirPlantilla(nodeId: string): Promise<PlantillaFont | { error: string; status: number }> {
  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: {
      nom: true, tipus: true, eliminat: true, esPlantilla: true, rutaFisica: true, mida: true,
      encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
    },
  });
  if (!node || node.eliminat || node.tipus !== "FITXER" || !node.esPlantilla) return { error: "Plantilla no trobada", status: 404 };
  const kind = plantillaKind(node.nom);
  if (!kind) return { error: "Només es poden usar plantilles .docx, .txt o .md", status: 415 };
  if (!node.rutaFisica) return { error: "Fitxer físic no disponible", status: 404 };
  if (node.mida && node.mida > BigInt(MAX_PLANTILLA_BYTES)) return { error: "Plantilla massa gran", status: 413 };
  const buffer = await readFileContent(resolvePhysicalPath(node.rutaFisica), node, "plantilla");
  return { kind, buffer };
}

/** Marcadors presents a la plantilla (per saber si cal numerar). */
export async function marcadorsPlantilla(font: PlantillaFont) {
  const text = font.kind === "docx" ? await docxPlainText(font.buffer, zipLoader) : decodeUtf8(font.buffer).text;
  return findPlaceholders(text);
}

function decodeUtf8(buf: Buffer): { text: string; bom: boolean } {
  const bom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
  return { text: buf.subarray(bom ? 3 : 0).toString("utf8"), bom };
}

/** Genera el contingut del document nou substituint els marcadors. */
export async function generarContingut(font: PlantillaFont, values: PlaceholderValues): Promise<Buffer> {
  if (font.kind === "docx") return replacePlaceholdersDocx(font.buffer, values, zipLoader);
  const { text, bom } = decodeUtf8(font.buffer);
  const out = Buffer.from(replacePlaceholdersText(text, values), "utf8");
  return bom ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), out]) : out;
}
