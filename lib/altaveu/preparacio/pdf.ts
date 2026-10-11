/**
 * Altaveu v3 (P5, E8) — DOCUMENTS PDF del Drive com a imatges (una pàgina =
 * un VideoRecurs IMATGE) per a la capa «document». NOMÉS servidor.
 *
 * La pàgina es rasteritza al servidor amb pdf-to-img (pdfjs + @napi-rs/canvas,
 * per CPU, ja és al projecte). El recurs és d'origen DRIVE (mateixos permisos
 * que importar un fitxer del Drive: `drive.exportar` i veure el node) amb
 * `origenMeta.pdfPagina`; la preparació (fontDrive.entrada) en demana la
 * imatge a `entradaPaginaPdf`.
 */

import fs from "fs/promises";
import path from "path";
import type { Prisma, VideoRecurs } from "@prisma/client";
import { prisma } from "../../prisma";
import { resolvePhysicalPath } from "../../drive-storage";
import { isEncrypted, readDecrypted } from "../../drive-preview";
import { potImportar, nivellProjecte, type ContextAltaveu } from "../acces";
import { comprovaAmbit } from "../edicio";
import { ErrorFont, dirRecurs, hashOrigen, nomNet } from "../fonts/comu";
import { nodeDriveImportable } from "../fonts/drive";
import type { EntradaPreparacio } from "../fonts";

/** Escala de rasterització (A4 → ~1790×2530 px) */
export const ESCALA_PDF = 3;
export const MAX_PDF = 200 * 1024 * 1024;

function ensurePdfCanvasSupport(): void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (typeof (process as any).getBuiltinModule === "function") return;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createRequire } = require("module") as typeof import("module");
  const req = createRequire(__filename);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (process as any).getBuiltinModule = (id: string) => req(id);
}

async function obre(buf: Buffer, escala = ESCALA_PDF) {
  ensurePdfCanvasSupport();
  const { pdf } = await import("pdf-to-img");
  try {
    return await pdf(buf, { scale: escala });
  } catch {
    throw new ErrorFont("El PDF no es pot llegir (malmès o amb contrasenya)", 422, "PDF_INVALID");
  }
}

export async function nombrePagines(buf: Buffer): Promise<number> {
  const d = await obre(buf, 0.2);
  try {
    return d.length;
  } finally {
    await d.destroy();
  }
}

/** PNG d'una pàgina (1..n) */
export async function paginaPng(buf: Buffer, pagina: number, escala = ESCALA_PDF): Promise<Buffer> {
  const d = await obre(buf, escala);
  try {
    if (pagina < 1 || pagina > d.length) throw new ErrorFont(`El document té ${d.length} pàgines`, 422, "PAGINA");
    return await d.getPage(pagina);
  } finally {
    await d.destroy();
  }
}

async function llegeixPdf(node: { rutaFisica: string | null; nom: string; encryptedFileKey: string | null; encryptionIV: string | null; encryptionAuthTag: string | null }): Promise<Buffer> {
  if (!node.rutaFisica) throw new ErrorFont("Fitxer no trobat", 404, "NOT_FOUND");
  const abs = resolvePhysicalPath(node.rutaFisica);
  return isEncrypted(node) ? await readDecrypted(abs, node, node.nom) : await fs.readFile(abs);
}

function esPdf(node: { mimetype: string | null; nom: string }): boolean {
  return node.mimetype === "application/pdf" || /\.pdf$/i.test(node.nom);
}

/** Nombre de pàgines d'un PDF del Drive que l'usuari pot importar */
export async function infoPdfDrive(ctx: ContextAltaveu, nodeId: string): Promise<{ nom: string; pagines: number }> {
  if (!ctx.globalDriveExportar) throw new ErrorFont("No tens permís per exportar fitxers del Drive", 403, "FORBIDDEN");
  const node = await nodeDriveImportable(ctx, nodeId);
  if (!node || !esPdf(node)) throw new ErrorFont("Document no trobat", 404, "NOT_FOUND");
  if (Number(node.mida ?? 0) > MAX_PDF) throw new ErrorFont("El PDF és massa gran", 413, "MASSA_GRAN");
  return { nom: node.nom, pagines: await nombrePagines(await llegeixPdf(node)) };
}

/** Crea (o reutilitza) el recurs IMATGE d'una pàgina d'un PDF del Drive i l'encua */
export async function crearRecursPaginaPdf(
  ctx: ContextAltaveu,
  input: { nodeId: string; pagina: number; espaiId: string | null; projecteId?: string | null },
): Promise<{ recurs: VideoRecurs; reutilitzat: boolean }> {
  let espaiId = input.espaiId;
  let projecte: { id: string; espaiMunicipalId: string | null; visibilitat: string } | null = null;
  if (input.projecteId) {
    const p = await prisma.videoProjecte.findUnique({ where: { id: input.projecteId }, select: { id: true, propietariId: true, espaiMunicipalId: true, visibilitat: true, membres: { select: { userId: true, rol: true } } } });
    if (!p || nivellProjecte(ctx, p) === "NONE") throw new ErrorFont("Projecte no trobat", 404, "NOT_FOUND");
    if (nivellProjecte(ctx, p) !== "EDIT") throw new ErrorFont("No pots editar aquest projecte", 403, "FORBIDDEN");
    projecte = p;
    if (!espaiId && p.espaiMunicipalId) espaiId = p.espaiMunicipalId;
  }
  if (!ctx.globalDriveExportar) throw new ErrorFont("No tens permís per exportar fitxers del Drive", 403, "FORBIDDEN");
  if (!potImportar(ctx, "DRIVE", espaiId)) throw new ErrorFont("No tens permís per importar a Altaveu", 403, "FORBIDDEN");
  const node = await nodeDriveImportable(ctx, input.nodeId);
  if (!node || !esPdf(node)) throw new ErrorFont("Document no trobat", 404, "NOT_FOUND");
  if (projecte) {
    const a = comprovaAmbit(projecte.espaiMunicipalId, [espaiId]);
    if (!a.ok) throw new ErrorFont("No es poden barrejar mitjans de dos municipis en un mateix projecte", 422, "AMBIT_INCOMPATIBLE");
  }
  const versio = node.sha256 ?? `${node.updatedAt.getTime()}:${node.rutaFisica}`;
  const hash = hashOrigen("DRIVE", `${node.id}:${versio}:p${input.pagina}`);
  const existent = await prisma.videoRecurs.findFirst({ where: { origenTipus: "DRIVE", origenRef: node.id, hashOrigen: hash, propietariId: ctx.userId, espaiMunicipalId: espaiId, estat: { notIn: ["ERROR", "CANCELLAT", "ARXIVAT"] } } });
  let recurs: VideoRecurs;
  let reutilitzat = false;
  if (existent) {
    recurs = existent;
    reutilitzat = true;
  } else {
    // Comprova ara que la pàgina existeix (error clar en lloc d'una preparació fallida)
    const pagines = await nombrePagines(await llegeixPdf(node));
    if (input.pagina < 1 || input.pagina > pagines) throw new ErrorFont(`El document té ${pagines} pàgines`, 422, "PAGINA");
    const { comprovaQuota } = await import("../fonts");
    await comprovaQuota(ctx.userId, espaiId);
    const data: Prisma.VideoRecursCreateInput = {
      tipus: "IMATGE",
      nom: nomNet(`${node.nom.replace(/\.pdf$/i, "")} · p. ${input.pagina}`),
      propietari: { connect: { id: ctx.userId } },
      ...(espaiId ? { espaiMunicipal: { connect: { id: espaiId } } } : {}),
      visibilitat: "PRIVAT",
      origenTipus: "DRIVE",
      origenRef: node.id,
      hashOrigen: hash,
      origenMeta: { driveVersionId: versio, nomOriginal: node.nom, mime: "application/pdf", pdfPagina: input.pagina, pdfPagines: pagines } as Prisma.InputJsonValue,
      etiquetes: ["document"],
      estat: "PENDENT",
      fase: "A la cua",
    };
    recurs = await prisma.videoRecurs.create({ data });
    const { encuarPreparacio } = await import("../cua");
    await encuarPreparacio(recurs.id, 0);
  }
  if (projecte) {
    const { afegeixAProjecte } = await import("../fonts");
    await afegeixAProjecte(projecte, recurs);
  }
  return { recurs, reutilitzat };
}

/** Pàgina demanada per un recurs (origenMeta.pdfPagina) o null */
export function paginaDeRecurs(recurs: Pick<VideoRecurs, "origenMeta">): number | null {
  const p = (recurs.origenMeta as { pdfPagina?: unknown } | null)?.pdfPagina;
  return typeof p === "number" && Number.isInteger(p) && p >= 1 ? p : null;
}

/** Entrada de la preparació d'una pàgina de PDF: PNG temporal (fontDrive.entrada hi delega) */
export async function entradaPaginaPdf(recurs: VideoRecurs, pdf: Buffer, pagina: number): Promise<EntradaPreparacio> {
  const png = await paginaPng(pdf, pagina);
  const tmp = resolvePhysicalPath(path.posix.join(dirRecurs(recurs.id), "tmp", `pdf-p${pagina}-${Date.now()}.png`));
  await fs.mkdir(path.dirname(tmp), { recursive: true });
  await fs.writeFile(tmp, png);
  return { tipus: "fitxer", path: tmp, temporal: true };
}
