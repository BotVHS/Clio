/**
 * Altaveu v2 — font DRIVE (paquet D; docs/altaveu/v2-pla.md §8 i §3.5).
 * Es llegeix el camí físic del DriveNode sense copiar l'original; el recurs és
 * una còpia independent (com una descàrrega). Permisos: `getNodeAccess` (veure)
 * + global `drive.exportar ≥ VIEW` + crear a Altaveu. NOMÉS servidor.
 */

import fs from "fs/promises";
import path from "path";
import type { Prisma, VideoRecurs } from "@prisma/client";
import { prisma } from "../../prisma";
import { resolvePhysicalPath } from "../../drive-storage";
import { getNodeAccess } from "../../drive-access";
import { isEncrypted, readDecrypted } from "../../drive-preview";
import { potImportar, type ContextAltaveu } from "../acces";
import type { OrigenRecursInput } from "../api";
import { ErrorFont, dirRecurs, hashOrigen, nomNet, tipusDeFitxer } from "./comu";
import type { EntradaPreparacio, FontRecursos } from "./index";

export type InputDrive = Extract<OrigenRecursInput, { tipus: "DRIVE" }> & { espaiId?: string | null; nom?: string };

/** Mida màxima d'un fitxer xifrat (es desxifra en memòria). */
const MAX_XIFRAT = 512 * 1024 * 1024;

export async function nodeDriveImportable(ctx: ContextAltaveu, nodeId: string) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(nodeId)) return null;
  const acc = await getNodeAccess({ id: ctx.userId, role: ctx.role }, nodeId);
  if (!acc.canView) return null;
  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { id: true, nom: true, tipus: true, mimetype: true, mida: true, rutaFisica: true, eliminat: true, sha256: true, updatedAt: true, encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true },
  });
  if (!node || node.eliminat || node.tipus !== "FITXER" || !node.rutaFisica) return null;
  return node;
}

export const fontDrive: FontRecursos<InputDrive> = {
  origen: "DRIVE",

  async resol(ctx, input) {
    const espaiId = input.espaiId ?? null;
    if (!ctx.globalDriveExportar) throw new ErrorFont("No tens permís per exportar fitxers del Drive", 403, "FORBIDDEN");
    if (!potImportar(ctx, "DRIVE", espaiId)) throw new ErrorFont("No tens permís per importar a Altaveu", 403, "FORBIDDEN");
    const node = await nodeDriveImportable(ctx, input.nodeId);
    if (!node) throw new ErrorFont("Fitxer no trobat", 404, "NOT_FOUND");
    const tipus = tipusDeFitxer(node.mimetype, node.nom);
    if (!tipus) throw new ErrorFont("Aquest tipus de fitxer no es pot fer servir a Altaveu (vídeo, àudio o imatge)", 415, "TIPUS_NO_SUPORTAT");
    if (isEncrypted(node) && Number(node.mida ?? 0) > MAX_XIFRAT) throw new ErrorFont("El fitxer xifrat és massa gran per importar-lo (màxim 512 MB)", 413, "MASSA_GRAN");
    const versio = node.sha256 ?? `${node.updatedAt.getTime()}:${node.rutaFisica}`;
    const hash = hashOrigen("DRIVE", `${node.id}:${versio}`);

    // Mateix fitxer, mateixa versió i mateix propietari i àmbit: es reutilitza
    const existent = await prisma.videoRecurs.findFirst({
      where: { origenTipus: "DRIVE", origenRef: node.id, hashOrigen: hash, propietariId: ctx.userId, espaiMunicipalId: espaiId, estat: { notIn: ["ERROR", "CANCELLAT", "ARXIVAT"] } },
      select: { id: true },
    });
    if (existent) return { reutilitza: existent.id };

    const crear: Prisma.VideoRecursCreateInput = {
      tipus,
      nom: nomNet(input.nom || node.nom),
      propietari: { connect: { id: ctx.userId } },
      ...(espaiId ? { espaiMunicipal: { connect: { id: espaiId } } } : {}),
      visibilitat: "PRIVAT",
      origenTipus: "DRIVE",
      origenRef: node.id,
      hashOrigen: hash,
      origenMeta: { driveVersionId: versio, nomOriginal: node.nom, mime: node.mimetype, mida: node.mida != null ? Number(node.mida) : null } as Prisma.InputJsonValue,
      estat: "PENDENT",
      fase: "A la cua",
    };
    return { crear };
  },

  async entrada(recurs: VideoRecurs): Promise<EntradaPreparacio> {
    const node = recurs.origenRef
      ? await prisma.driveNode.findUnique({ where: { id: recurs.origenRef }, select: { nom: true, rutaFisica: true, eliminat: true, encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true } })
      : null;
    if (!node?.rutaFisica || node.eliminat) throw new Error("El fitxer del Drive ja no existeix");
    const abs = resolvePhysicalPath(node.rutaFisica);
    // v3 (P5, E8): pàgina d'un PDF (capa «document») → imatge rasteritzada
    if ((recurs.origenMeta as { pdfPagina?: unknown } | null)?.pdfPagina) {
      const { entradaPaginaPdf, paginaDeRecurs } = await import("../preparacio/pdf");
      const pagina = paginaDeRecurs(recurs);
      if (pagina) return entradaPaginaPdf(recurs, isEncrypted(node) ? await readDecrypted(abs, node, node.nom) : await fs.readFile(abs), pagina);
    }
    if (!isEncrypted(node)) return { tipus: "fitxer", path: abs };
    // Xifrat en repòs: es desxifra a un temporal del recurs (s'esborra en acabar)
    const tmp = resolvePhysicalPath(path.posix.join(dirRecurs(recurs.id), "tmp", `drive-${Date.now()}`));
    await fs.mkdir(path.dirname(tmp), { recursive: true });
    await fs.writeFile(tmp, await readDecrypted(abs, node, node.nom));
    return { tipus: "fitxer", path: tmp, temporal: true };
  },
};
