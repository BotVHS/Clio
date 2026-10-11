/**
 * Altaveu v2 — fonts PUJADA i GRAVACIO (paquet D; docs/altaveu/v2-pla.md §8).
 * El fitxer pujat per trossos (lib/altaveu/preparacio/pujades.ts) es mou a
 * `altaveu/recursos/<id>/original.<ext>` i es prepara com qualsevol altre
 * recurs. Deduplicació per sha256 (mateix propietari i àmbit). Les pujades i les
 * gravacions no es purguen mentre algun projecte les referenciï. NOMÉS servidor.
 */

import path from "path";
import type { Prisma, VideoRecurs } from "@prisma/client";
import { prisma } from "../../prisma";
import { moveFile, removeDir, resolvePhysicalPath } from "../../drive-storage";
import { potCrear, type ContextAltaveu } from "../acces";
import { marcaCompletada, tancaPujada } from "../preparacio/pujades";
import { EXTENSIONS_PERMESES, ErrorFont, dirRecurs, extensio, nomNet, tipusDeFitxer } from "./comu";
import type { EntradaPreparacio, FontRecursos } from "./index";

/** Nom del fitxer original dins del directori del recurs. */
export function nomOriginal(nom: string, mime: string): string {
  // Seguretat (S3): només extensions admeses (una «.m3u8» faria que ffmpeg la llegís com a llista HLS)
  const candidats = [extensio(nom), (mime.split("/")[1] ?? "").split(";")[0].replace(/[^a-z0-9]/gi, "").slice(0, 5).toLowerCase()];
  const ext = candidats.find((x) => x && EXTENSIONS_PERMESES.includes(x)) || "bin";
  return `original.${ext}`;
}

/**
 * Completa una pujada: crea el recurs (o reutilitza el que tingui el mateix
 * sha256) i l'encua. `encua` s'injecta per evitar el cicle amb la cua.
 */
export async function crearRecursDePujada(
  ctx: ContextAltaveu,
  uploadId: string,
  encua: (recursId: string) => Promise<void>,
): Promise<{ recurs: VideoRecurs; reutilitzat: boolean }> {
  const { meta, fitxerRel, sha256 } = await tancaPujada(uploadId, ctx.userId);
  if (!potCrear(ctx, meta.espaiId)) throw new ErrorFont("No tens permís per pujar fitxers a Altaveu", 403, "FORBIDDEN");
  const tipus = tipusDeFitxer(meta.mime, meta.nom);
  if (!tipus) throw new ErrorFont("Format no admès", 415, "TIPUS_NO_SUPORTAT");
  const origen = meta.rol === "GRAVACIO" ? "GRAVACIO" : "PUJADA";

  const existent = await prisma.videoRecurs.findFirst({
    where: { origenTipus: origen, hashOrigen: sha256, propietariId: ctx.userId, espaiMunicipalId: meta.espaiId, estat: { notIn: ["ERROR", "CANCELLAT"] } },
  });
  if (existent) {
    await marcaCompletada(meta, existent.id);
    return { recurs: existent, reutilitzat: true };
  }

  const data: Prisma.VideoRecursCreateInput = {
    tipus,
    nom: nomNet(meta.nom.replace(/\.[A-Za-z0-9]{1,5}$/, ""), origen === "GRAVACIO" ? "Gravació" : "Pujada"),
    propietari: { connect: { id: ctx.userId } },
    ...(meta.espaiId ? { espaiMunicipal: { connect: { id: meta.espaiId } } } : {}),
    visibilitat: meta.espaiId ? "ESPAI" : "PRIVAT",
    origenTipus: origen,
    hashOrigen: sha256,
    origenMeta: { nomOriginal: meta.nom, mime: meta.mime, mida: meta.mida, original: nomOriginal(meta.nom, meta.mime) } as Prisma.InputJsonValue,
    teAudio: tipus !== "IMATGE",
    teVideo: tipus === "VIDEO",
    mida: BigInt(meta.mida),
    estat: "PENDENT",
    fase: "A la cua",
  };
  const recurs = await prisma.videoRecurs.create({ data });
  try {
    await moveFile(fitxerRel, path.posix.join(dirRecurs(recurs.id), nomOriginal(meta.nom, meta.mime)));
  } catch (err) {
    await prisma.videoRecurs.delete({ where: { id: recurs.id } }).catch(() => null);
    await removeDir(dirRecurs(recurs.id)).catch(() => null);
    throw err;
  }
  await marcaCompletada(meta, recurs.id);
  await encua(recurs.id);
  return { recurs, reutilitzat: false };
}

function entradaOriginal(recurs: VideoRecurs): EntradaPreparacio {
  const meta = (recurs.origenMeta ?? {}) as { original?: string };
  const nom = meta.original && /^original\.[a-z0-9]{1,5}$/i.test(meta.original) ? meta.original : null;
  if (!nom) throw new Error("No es troba el fitxer pujat");
  return { tipus: "fitxer", path: resolvePhysicalPath(path.posix.join(dirRecurs(recurs.id), nom)) };
}

/** Les pujades no es resolen amb `crearRecurs` (van per /recursos/pujades). */
async function senseResol(): Promise<never> {
  throw new ErrorFont("Les pujades es fan amb /api/altaveu/recursos/pujades", 400, "VALIDATION_ERROR");
}

export const fontPujada: FontRecursos<never> = {
  origen: "PUJADA",
  resol: senseResol,
  async entrada(recurs) {
    return entradaOriginal(recurs);
  },
};

export const fontGravacio: FontRecursos<never> = {
  origen: "GRAVACIO",
  resol: senseResol,
  async entrada(recurs) {
    return entradaOriginal(recurs);
  },
};
