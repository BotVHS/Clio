/**
 * Altaveu v2 — pujades per trossos (paquet D; docs/altaveu/v2-pla.md §8 i §12).
 * Sessions a `altaveu/pujades/<uploadId>/{meta.json, data, .lock}` (relatiu a
 * DRIVE_ROOT_PATH), amb el mateix patró que lib/drive-upload-server.ts:
 * escriptura en streaming a l'offset (`writeStreamAtOffset`), bloqueig amb
 * fitxer exclusiu i metadades atòmiques. Els trossos s'envien en ordre
 * (`PUT ?offset=`); un tros repetit (reintent) se sobreescriu. NOMÉS servidor.
 */

import crypto from "crypto";
import path from "path";
import {
  createExclusiveFile,
  deleteFile,
  hashFile,
  listDir,
  moveFile,
  readFile,
  removeDir,
  statPath,
  touchFile,
  writeFile,
  writeStreamAtOffset,
} from "../../drive-storage";
import { checkFreeDiskSpace } from "../../drive-upload-server";
import { ErrorFont, configRecursos, tipusDeFitxer, EXTENSIONS_PERMESES, extensio } from "../fonts/comu";

export const MIDA_TROS = 8 * 1024 * 1024;
const MAX_SESSIONS_USUARI = 6;
const CADUCITAT_MS = 24 * 3600_000;
const LOCK_STALE_MS = 10 * 60_000;
const UPLOAD_RE = /^[0-9a-f-]{36}$/;

export interface MetaPujada {
  versio: 1;
  uploadId: string;
  userId: string;
  nom: string;
  mime: string;
  mida: number;
  sha256: string | null;
  rol: "GRAVACIO" | null;
  espaiId: string | null;
  rebut: number;
  createdAt: string;
  /** Recurs creat en completar (completa idempotent) */
  recursId?: string;
}

function dirSessio(uploadId: string): string {
  if (!UPLOAD_RE.test(uploadId)) throw new ErrorFont("Pujada no trobada", 404, "NOT_FOUND");
  return path.posix.join("altaveu", "pujades", uploadId);
}
const metaRel = (id: string) => path.posix.join(dirSessio(id), "meta.json");
export const dadesRel = (id: string) => path.posix.join(dirSessio(id), "data");
const lockRel = (id: string) => path.posix.join(dirSessio(id), ".lock");

async function desaMeta(m: MetaPujada): Promise<void> {
  const tmp = path.posix.join(dirSessio(m.uploadId), `meta.${crypto.randomUUID()}.tmp`);
  await writeFile(tmp, Buffer.from(JSON.stringify(m)));
  await moveFile(tmp, metaRel(m.uploadId));
}

export async function llegeixPujada(uploadId: string, userId: string): Promise<MetaPujada | null> {
  if (!UPLOAD_RE.test(uploadId)) return null;
  try {
    const m = JSON.parse((await readFile(metaRel(uploadId))).toString("utf8")) as MetaPujada;
    return m?.versio === 1 && m.uploadId === uploadId && m.userId === userId ? m : null;
  } catch {
    return null;
  }
}

async function ambBloqueig<T>(uploadId: string, fn: () => Promise<T>): Promise<T> {
  const lp = lockRel(uploadId);
  let ok = await createExclusiveFile(lp, String(Date.now()));
  if (!ok) {
    const st = await statPath(lp);
    if (st && Date.now() - st.mtimeMs > LOCK_STALE_MS) {
      await deleteFile(lp).catch(() => null);
      ok = await createExclusiveFile(lp, String(Date.now()));
    }
  }
  if (!ok) throw new ErrorFont("Ja s'està rebent un altre tros d'aquesta pujada", 409, "OCUPAT");
  try {
    return await fn();
  } finally {
    await deleteFile(lp).catch(() => null);
  }
}

/** Esborra les sessions caducades (oportunista). */
export async function netejaPujades(ara = Date.now()): Promise<number> {
  let n = 0;
  for (const nom of await listDir(path.posix.join("altaveu", "pujades"))) {
    if (!UPLOAD_RE.test(nom)) continue;
    const st = await statPath(path.posix.join("altaveu", "pujades", nom));
    if (st && ara - st.mtimeMs > CADUCITAT_MS) {
      await removeDir(path.posix.join("altaveu", "pujades", nom)).catch(() => null);
      n++;
    }
  }
  return n;
}

async function sessionsActives(userId: string): Promise<{ n: number; bytes: number }> {
  let n = 0;
  let bytes = 0;
  for (const nom of await listDir(path.posix.join("altaveu", "pujades"))) {
    const m = await llegeixPujada(nom, userId);
    if (m && !m.recursId) {
      n++;
      bytes += m.mida;
    }
  }
  return { n, bytes };
}

export interface IniciarPujada {
  userId: string;
  nom: string;
  mime: string;
  mida: number;
  sha256?: string | null;
  rol?: "GRAVACIO" | null;
  espaiId?: string | null;
}

/** Valida el fitxer anunciat (tipus, mida). Llança ErrorFont. Pur. */
export function validaPujada(p: Pick<IniciarPujada, "nom" | "mime" | "mida" | "rol">, maxBytes = configRecursos().maxPujadaBytes): void {
  if (!Number.isFinite(p.mida) || p.mida <= 0) throw new ErrorFont("Fitxer buit", 400, "VALIDATION_ERROR");
  if (p.mida > maxBytes) throw new ErrorFont(`El fitxer supera el màxim de ${Math.round(maxBytes / 1024 ** 3)} GB`, 413, "MASSA_GRAN");
  const ext = extensio(p.nom);
  const tipus = tipusDeFitxer(p.mime, p.nom);
  // Seguretat (S3): una extensió no admesa es rebutja sempre, encara que el MIME declarat sigui webm
  if (!tipus || (ext && !EXTENSIONS_PERMESES.includes(ext))) {
    throw new ErrorFont("Format no admès. Vídeo (mp4, mov, webm, mkv), àudio (mp3, m4a, wav, ogg, flac) o imatge (jpg, png, webp, gif, heic)", 415, "TIPUS_NO_SUPORTAT");
  }
  if (p.rol === "GRAVACIO" && tipus !== "AUDIO") throw new ErrorFont("Una gravació ha de ser d'àudio", 415, "TIPUS_NO_SUPORTAT");
}

export async function iniciarPujada(p: IniciarPujada): Promise<{ uploadId: string; midaTros: number }> {
  validaPujada(p);
  void netejaPujades().catch(() => null);
  const act = await sessionsActives(p.userId);
  if (act.n >= MAX_SESSIONS_USUARI) throw new ErrorFont("Massa pujades alhora. Espera que acabin", 429, "TOO_MANY_UPLOADS");
  const disc = await checkFreeDiskSpace(p.mida + act.bytes);
  if (disc) throw new ErrorFont(disc.error, disc.status, disc.code);
  const uploadId = crypto.randomUUID();
  const meta: MetaPujada = {
    versio: 1,
    uploadId,
    userId: p.userId,
    nom: p.nom.slice(0, 200),
    mime: p.mime.slice(0, 120),
    mida: p.mida,
    sha256: p.sha256 && /^[0-9a-f]{64}$/i.test(p.sha256) ? p.sha256.toLowerCase() : null,
    rol: p.rol ?? null,
    espaiId: p.espaiId ?? null,
    rebut: 0,
    createdAt: new Date().toISOString(),
  };
  await touchFile(dadesRel(uploadId));
  await desaMeta(meta);
  return { uploadId, midaTros: MIDA_TROS };
}

/** Escriu un tros a `offset` (≤ el que ja s'ha rebut). Retorna els bytes rebuts. */
export async function escriuTros(uploadId: string, userId: string, offset: number, cos: ReadableStream<Uint8Array>): Promise<number> {
  const m0 = await llegeixPujada(uploadId, userId);
  if (!m0 || m0.recursId) throw new ErrorFont("Pujada no trobada", 404, "NOT_FOUND");
  return ambBloqueig(uploadId, async () => {
    const m = (await llegeixPujada(uploadId, userId))!;
    if (!Number.isInteger(offset) || offset < 0 || offset > m.rebut) throw new ErrorFont("Offset fora d'ordre", 409, "OFFSET", { rebut: m.rebut });
    if (offset >= m.mida) return m.rebut;
    const max = Math.min(MIDA_TROS, m.mida - offset);
    let escrits: number;
    try {
      escrits = await writeStreamAtOffset(dadesRel(uploadId), cos, offset, max);
    } catch (err) {
      if ((err as Error).name === "StreamTooLargeError") throw new ErrorFont(`Tros massa gran (màxim ${max} bytes)`, 413, "CHUNK_TOO_LARGE");
      if ((err as NodeJS.ErrnoException).code === "ENOSPC") throw new ErrorFont("No queda espai al disc del servidor", 507, "INSUFFICIENT_STORAGE");
      throw new ErrorFont("Error rebent el tros", 400, "CHUNK_WRITE_FAILED", { rebut: m.rebut });
    }
    m.rebut = Math.max(m.rebut, offset + escrits);
    await desaMeta(m);
    return m.rebut;
  });
}

/**
 * Tanca la pujada: comprova la mida i el sha256 (si s'havia anunciat) i retorna
 * el camí del fitxer complet perquè la font PUJADA el mogui al recurs.
 */
export async function tancaPujada(uploadId: string, userId: string): Promise<{ meta: MetaPujada; fitxerRel: string; sha256: string }> {
  const m = await llegeixPujada(uploadId, userId);
  if (!m) throw new ErrorFont("Pujada no trobada", 404, "NOT_FOUND");
  if (m.recursId) throw new ErrorFont("Pujada ja completada", 409, "COMPLETADA", { recursId: m.recursId });
  if (m.rebut < m.mida) throw new ErrorFont("Encara falten trossos", 409, "INCOMPLETA", { rebut: m.rebut });
  const st = await statPath(dadesRel(uploadId));
  if (!st || st.size !== m.mida) throw new ErrorFont("La mida del fitxer no coincideix", 400, "MIDA");
  const sha256 = await hashFile(dadesRel(uploadId));
  if (m.sha256 && m.sha256 !== sha256) throw new ErrorFont("El fitxer s'ha corromput en pujar-lo (sha256)", 400, "SHA256");
  return { meta: m, fitxerRel: dadesRel(uploadId), sha256 };
}

export async function marcaCompletada(m: MetaPujada, recursId: string): Promise<void> {
  await desaMeta({ ...m, recursId }).catch(() => null);
  await removeDir(dirSessio(m.uploadId)).catch(() => null);
}

export async function avortaPujada(uploadId: string, userId: string): Promise<boolean> {
  const m = await llegeixPujada(uploadId, userId);
  if (!m) return false;
  await removeDir(dirSessio(uploadId)).catch(() => null);
  return true;
}
