/**
 * Metadades de tràmit parlamentari d'un document del Drive (NOMÉS servidor).
 * Regles pures a lib/drive-tramit-core.ts.
 *
 *  - getTramitDetall: tràmit + noms de la comissió i del diputat.
 *  - guardaContingutRegistrat: guarda per a les rutes que reescriuen el
 *    contingut (PUT content, restaurar versió) → 423 si el document està
 *    registrat/tramitat i l'usuari no és admin.
 *  - snapshotRegistre: còpia del fitxer actual com a DriveVersion en registrar.
 */

import path from "path";
import { prisma } from "./prisma";
import { errorResponse } from "./api-utils";
import { copyFile, deleteFile, generatePhysicalPath, getFileSize } from "./drive-storage";
import { isDriveAdmin, type DriveAccessUser } from "./drive-access-core";
import { esNomesLectura } from "./drive-tramit-core";

export const TRAMIT_SELECT = {
  nodeId: true, tipus: true, estat: true, numRegistre: true, dataRegistre: true, numTram: true,
  bopc: true, legislatura: true, comissioId: true, diputatCodi: true, createdAt: true, updatedAt: true,
} as const;

export async function getTramitDetall(nodeId: string) {
  const t = await prisma.driveTramit.findUnique({ where: { nodeId }, select: TRAMIT_SELECT });
  if (!t) return null;
  const [comissio, diputat] = await Promise.all([
    t.comissioId ? prisma.comissio.findUnique({ where: { id: t.comissioId }, select: { id: true, nom: true } }) : null,
    t.diputatCodi ? prisma.parlamentPerson.findUnique({ where: { codiPersona: t.diputatCodi }, select: { codiPersona: true, nom: true } }) : null,
  ]);
  return {
    ...t,
    comissio: comissio ? { id: comissio.id, nom: comissio.nom } : null,
    diputat: diputat ? { codi: diputat.codiPersona, nom: diputat.nom } : null,
  };
}

/** Cert si el contingut del node està congelat per un tràmit registrat. */
export async function esContingutRegistrat(nodeId: string): Promise<boolean> {
  const t = await prisma.driveTramit.findUnique({ where: { nodeId }, select: { estat: true } });
  return esNomesLectura(t?.estat);
}

/** Resposta 423 si el document està registrat i l'usuari no és admin; null si es pot desar. */
export async function guardaContingutRegistrat(user: DriveAccessUser, nodeId: string): Promise<Response | null> {
  if (isDriveAdmin(user)) return null;
  if (!(await esContingutRegistrat(nodeId))) return null;
  return errorResponse("Document registrat: el contingut és només de lectura", "DOCUMENT_REGISTRAT", 423);
}

/**
 * Desa una còpia del contingut actual com a nova DriveVersion (instantània del
 * document registrat). Retorna el número de versió o null si no s'ha pogut.
 */
export async function snapshotRegistre(nodeId: string, userId: string): Promise<number | null> {
  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { nom: true, rutaFisica: true, ownerId: true, esCompartit: true },
  });
  if (!node?.rutaFisica) return null;
  const last = await prisma.driveVersion.findFirst({ where: { nodeId }, orderBy: { versio: "desc" }, select: { versio: true } });
  const versio = (last?.versio ?? 0) + 1;
  const versionPath = generatePhysicalPath(
    `v${versio}_${node.nom}`,
    node.esCompartit ? null : node.ownerId,
    node.esCompartit,
    path.dirname(node.rutaFisica)
  );
  try {
    await copyFile(node.rutaFisica, versionPath);
    const mida = await getFileSize(versionPath);
    await prisma.driveVersion.create({ data: { nodeId, versio, rutaFisica: versionPath, mida, creatPer: userId } });
    return versio;
  } catch (err) {
    console.warn("[drive-tramit] No s'ha pogut crear la instantània del registre", nodeId, err);
    await deleteFile(versionPath).catch(() => null);
    return null;
  }
}
