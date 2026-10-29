/**
 * Reunions — pujada de l'àudio per parts (REST). NOMÉS servidor.
 *
 * Sessions a `reunions/<espaiId>/.pujades/<pujadaId>/{meta.json, data, part-000123}`
 * (relatiu a DRIVE_ROOT_PATH). `data` es crea amb la mida final i cada part
 * (8 MB, MIDA_PART_AUDIO) s'escriu al seu offset (`writeStreamAtOffset`), en
 * qualsevol ordre i en paral·lel; el marcador `part-NNNNNN` indica que ha
 * arribat sencera. En completar: ffprobe, moviment a `audio/original-<uuid>.<ext>`
 * i fila MunicipiReunioAudio (adjuntarFitxerAudio). Sense quota del Drive.
 */

import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import {
  createExclusiveFile,
  deleteFile,
  listDir,
  moveFile,
  readFile,
  removeDir,
  resolvePhysicalPath,
  statPath,
  touchFile,
  writeFile,
  writeStreamAtOffset,
} from "./drive-storage";
import { checkFreeDiskSpace } from "./drive-upload-server";
import { DIR_REUNIONS, ReunioError } from "./municipi-reunions-server";
import { esExtensioAudio, MIDA_PART_AUDIO, type FitxerAudio } from "./municipi-reunions";
import { midaEsperadaPart, nombreParts, nomPart, partsQueFalten, partsRebudes } from "./municipi-reunions-audio";
import { adjuntarFitxerAudio, audioMaxBytes } from "./municipi-reunions-pipeline";

const MAX_PUJADES_USUARI = 3;
const CADUCITAT_MS = 24 * 3600_000;
const LOCK_STALE_MS = 15 * 60_000;
const ID_RE = /^[0-9a-f-]{36}$/;
const ESPAI_RE = /^[A-Za-z0-9_-]{1,64}$/;

export interface MetaPujadaAudio {
  versio: 1;
  pujadaId: string;
  espaiId: string;
  reunioId: string;
  userId: string;
  nom: string;
  mida: number;
  mime: string | null;
  sha256: string | null;
  midaPart: number;
  parts: number;
  creadaAt: string;
}

export interface PujadaIniciada {
  pujadaId: string;
  midaPart: number;
  parts: number;
}

export interface EstatPujada extends PujadaIniciada {
  nom: string;
  mida: number;
  rebudes: number[];
  falten: number[];
}

const dirPujades = (espaiId: string) => {
  if (!ESPAI_RE.test(espaiId)) throw new ReunioError("Espai no vàlid", 400, "BAD_REQUEST");
  return path.posix.join(DIR_REUNIONS, espaiId, ".pujades");
};
function dirPujada(espaiId: string, pujadaId: string): string {
  if (!ID_RE.test(pujadaId)) throw new ReunioError("Pujada no trobada", 404, "NOT_FOUND");
  return path.posix.join(dirPujades(espaiId), pujadaId);
}
const metaRel = (e: string, p: string) => path.posix.join(dirPujada(e, p), "meta.json");
const dataRel = (e: string, p: string) => path.posix.join(dirPujada(e, p), "data");
const lockRel = (e: string, p: string) => path.posix.join(dirPujada(e, p), ".lock");

async function llegirMeta(espaiId: string, pujadaId: string): Promise<MetaPujadaAudio | null> {
  if (!ID_RE.test(pujadaId)) return null;
  try {
    const m = JSON.parse((await readFile(metaRel(espaiId, pujadaId))).toString("utf8")) as MetaPujadaAudio;
    return m?.versio === 1 && m.pujadaId === pujadaId && m.espaiId === espaiId ? m : null;
  } catch {
    return null;
  }
}

/** Meta de la pujada si és de l'usuari i de la reunió; si no, 404. */
async function metaDe(espaiId: string, reunioId: string, pujadaId: string, userId: string): Promise<MetaPujadaAudio> {
  const m = await llegirMeta(espaiId, pujadaId);
  if (!m || m.userId !== userId || m.reunioId !== reunioId) throw new ReunioError("Pujada no trobada", 404, "NOT_FOUND");
  return m;
}

async function pujadesActivesUsuari(espaiId: string, userId: string): Promise<{ n: number; bytes: number }> {
  let n = 0;
  let bytes = 0;
  const ara = Date.now();
  for (const nom of await listDir(dirPujades(espaiId))) {
    const m = await llegirMeta(espaiId, nom);
    if (m && m.userId === userId && ara - new Date(m.creadaAt).getTime() < CADUCITAT_MS) {
      n++;
      bytes += m.mida;
    }
  }
  return { n, bytes };
}

/** Inicia una pujada: valida el fitxer anunciat i reserva el fitxer `data` amb la mida final. */
export async function iniciarPujadaAudio(p: {
  espaiId: string;
  reunioId: string;
  userId: string;
  nom: string;
  mida: number;
  mime?: string | null;
  sha256?: string | null;
}): Promise<PujadaIniciada> {
  const nom = path.basename(p.nom.trim()).slice(0, 200);
  if (!nom || !esExtensioAudio(nom)) {
    throw new ReunioError("Format no admès. Àudio (mp3, m4a, wav, ogg, opus, webm, flac, aac, wma, amr, 3gp) o vídeo (mp4, mov, mkv, webm)", 415, "TIPUS_NO_SUPORTAT");
  }
  if (!Number.isInteger(p.mida) || p.mida <= 0) throw new ReunioError("Fitxer buit", 400, "VALIDATION_ERROR");
  const max = audioMaxBytes();
  if (p.mida > max) throw new ReunioError(`El fitxer supera el màxim de ${Math.round(max / 1024 / 1024)} MB`, 413, "MASSA_GRAN");
  void netejarPujadesCaducades().catch(() => null);

  const act = await pujadesActivesUsuari(p.espaiId, p.userId);
  if (act.n >= MAX_PUJADES_USUARI) throw new ReunioError("Massa pujades alhora: espera que acabin les altres", 429, "TOO_MANY_UPLOADS");
  const disc = await checkFreeDiskSpace(p.mida + act.bytes);
  if (disc) throw new ReunioError(disc.error, disc.status, disc.code);

  const pujadaId = crypto.randomUUID();
  const meta: MetaPujadaAudio = {
    versio: 1,
    pujadaId,
    espaiId: p.espaiId,
    reunioId: p.reunioId,
    userId: p.userId,
    nom,
    mida: p.mida,
    mime: p.mime?.slice(0, 120) || null,
    sha256: p.sha256 && /^[0-9a-f]{64}$/i.test(p.sha256) ? p.sha256.toLowerCase() : null,
    midaPart: MIDA_PART_AUDIO,
    parts: nombreParts(p.mida, MIDA_PART_AUDIO),
    creadaAt: new Date().toISOString(),
  };
  const data = dataRel(p.espaiId, pujadaId);
  await touchFile(data);
  await fs.truncate(resolvePhysicalPath(data), p.mida);
  await writeFile(metaRel(p.espaiId, pujadaId), Buffer.from(JSON.stringify(meta)));
  return { pujadaId, midaPart: meta.midaPart, parts: meta.parts };
}

/** Escriu la part `index` (cos binari de mida exacta). Retorna quantes parts s'han rebut. */
export async function escriurePart(p: {
  espaiId: string;
  reunioId: string;
  pujadaId: string;
  userId: string;
  index: number;
  cos: ReadableStream<Uint8Array>;
}): Promise<{ rebudes: number; parts: number }> {
  const m = await metaDe(p.espaiId, p.reunioId, p.pujadaId, p.userId);
  const esperada = midaEsperadaPart(p.index, m.mida, m.midaPart);
  if (esperada === null) throw new ReunioError(`Índex de part no vàlid (0-${m.parts - 1})`, 400, "VALIDATION_ERROR");
  if (await statPath(lockRel(p.espaiId, p.pujadaId))) throw new ReunioError("La pujada s'està completant", 409, "UPLOAD_BUSY");
  let escrits: number;
  try {
    escrits = await writeStreamAtOffset(dataRel(p.espaiId, p.pujadaId), p.cos, p.index * m.midaPart, esperada);
  } catch (err) {
    if ((err as Error).name === "StreamTooLargeError") throw new ReunioError(`Part massa gran (màxim ${esperada} bytes)`, 413, "CHUNK_TOO_LARGE");
    if ((err as NodeJS.ErrnoException).code === "ENOSPC") throw new ReunioError("No queda espai al disc del servidor", 507, "INSUFFICIENT_STORAGE");
    if ((err as NodeJS.ErrnoException).code === "ENOENT") throw new ReunioError("Pujada no trobada", 404, "NOT_FOUND");
    throw new ReunioError("Error rebent la part: torna-la a enviar", 400, "CHUNK_WRITE_FAILED");
  }
  if (escrits !== esperada) throw new ReunioError(`Part incompleta (${escrits} de ${esperada} bytes): torna-la a enviar`, 400, "CHUNK_INCOMPLETE");
  await writeFile(path.posix.join(dirPujada(p.espaiId, p.pujadaId), nomPart(p.index)), Buffer.alloc(0));
  const rebudes = partsRebudes(await listDir(dirPujada(p.espaiId, p.pujadaId)), m.parts);
  return { rebudes: rebudes.length, parts: m.parts };
}

/** Estat d'una pujada (per reprendre-la): parts rebudes i les que falten. */
export async function estatPujadaAudio(espaiId: string, reunioId: string, pujadaId: string, userId: string): Promise<EstatPujada> {
  const m = await metaDe(espaiId, reunioId, pujadaId, userId);
  const rebudes = partsRebudes(await listDir(dirPujada(espaiId, pujadaId)), m.parts);
  return { pujadaId, midaPart: m.midaPart, parts: m.parts, nom: m.nom, mida: m.mida, rebudes, falten: partsQueFalten(rebudes, m.parts) };
}

/**
 * Completa la pujada: comprova que hi són totes les parts (i el sha256 si
 * s'havia anunciat), registra el fitxer (ffprobe + MunicipiReunioAudio, la
 * gravació passa a PUJAT) i marca el consentiment de gravació. Esborra la sessió.
 */
export async function completarPujadaAudio(p: {
  espaiId: string;
  reunioId: string;
  pujadaId: string;
  userId: string;
  consentiment: boolean;
}): Promise<FitxerAudio> {
  if (!p.consentiment) {
    throw new ReunioError("Cal confirmar que les persones assistents saben que la reunió s'enregistra i per a què", 400, "CONSENTIMENT_REQUERIT");
  }
  const m = await metaDe(p.espaiId, p.reunioId, p.pujadaId, p.userId);
  const lp = lockRel(p.espaiId, p.pujadaId);
  let ok = await createExclusiveFile(lp, String(Date.now()));
  if (!ok) {
    const st = await statPath(lp);
    if (st && Date.now() - st.mtimeMs > LOCK_STALE_MS) {
      await deleteFile(lp);
      ok = await createExclusiveFile(lp, String(Date.now()));
    }
  }
  if (!ok) throw new ReunioError("La pujada ja s'està completant", 409, "UPLOAD_BUSY");
  let completada = false;
  try {
    const rebudes = partsRebudes(await listDir(dirPujada(p.espaiId, p.pujadaId)), m.parts);
    const falten = partsQueFalten(rebudes, m.parts);
    if (falten.length) throw new ReunioError(`Falten ${falten.length} parts del fitxer`, 409, "INCOMPLETA");
    const data = dataRel(p.espaiId, p.pujadaId);
    const st = await statPath(data);
    if (!st || st.size !== m.mida) throw new ReunioError("La mida del fitxer rebut no coincideix", 409, "INCOMPLETA");
    if (m.sha256) {
      const { hashFile } = await import("./drive-storage");
      if ((await hashFile(data)) !== m.sha256) throw new ReunioError("El fitxer rebut no coincideix amb l'original (sha256): torna'l a pujar", 422, "HASH_MISMATCH");
    }
    // Es mou fora del directori de la sessió abans de registrar-lo (adjuntarFitxerAudio el mou al seu lloc)
    const tmp = path.posix.join(dirPujades(p.espaiId), `${p.pujadaId}${path.extname(m.nom).toLowerCase()}`);
    await moveFile(data, tmp);
    try {
      const fitxer = await adjuntarFitxerAudio(p.espaiId, p.reunioId, p.userId, { relPath: tmp, nom: m.nom, mida: m.mida, mime: m.mime }, { consentiment: true });
      completada = true;
      return fitxer;
    } catch (err) {
      if (err instanceof ReunioError && err.code === "CONFLICT") {
        // Transcripció en curs: es conserva la pujada per completar-la més tard
        await moveFile(tmp, data).catch(() => null);
        throw err;
      }
      // El fitxer no és vàlid (sense àudio, massa llarg...): la pujada no es pot reprendre
      await deleteFile(tmp);
      completada = true;
      throw err;
    }
  } finally {
    if (completada) await removeDir(dirPujada(p.espaiId, p.pujadaId)).catch(() => null);
    else await deleteFile(lp).catch(() => null);
  }
}

/** Avorta una pujada (idempotent). */
export async function avortarPujadaAudio(espaiId: string, reunioId: string, pujadaId: string, userId: string): Promise<void> {
  const m = await llegirMeta(espaiId, pujadaId);
  if (!m) return;
  if (m.userId !== userId || m.reunioId !== reunioId) throw new ReunioError("Pujada no trobada", 404, "NOT_FOUND");
  if (await statPath(lockRel(espaiId, pujadaId))) throw new ReunioError("La pujada s'està completant", 409, "UPLOAD_BUSY");
  await removeDir(dirPujada(espaiId, pujadaId));
}

/** Esborra les sessions de pujada de més de 24 h de tots els espais (cron i oportunista). */
export async function netejarPujadesCaducades(ara = Date.now()): Promise<number> {
  let n = 0;
  for (const espaiId of await listDir(DIR_REUNIONS)) {
    if (!ESPAI_RE.test(espaiId)) continue;
    const dir = dirPujades(espaiId);
    for (const nom of await listDir(dir)) {
      const rel = path.posix.join(dir, nom);
      const st = await statPath(rel);
      if (!st || ara - st.mtimeMs <= CADUCITAT_MS) continue;
      if (st.isDirectory()) {
        const m = await llegirMeta(espaiId, nom);
        if (m && ara - new Date(m.creadaAt).getTime() <= CADUCITAT_MS) continue;
        await removeDir(rel).catch(() => null);
      } else {
        await deleteFile(rel);
      }
      n++;
    }
  }
  return n;
}
