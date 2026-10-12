/**
 * Protecció contra "zip bombs" per a formats basats en ZIP (OOXML: docx/xlsx/pptx;
 * ODF: odt/ods/odp; i zip genèrics).
 *
 * mammoth, xlsx i JSZip descomprimeixen les entrades senceres a memòria sense cap
 * límit: un fitxer de pocs MB pot inflar-se fins a desenes de GB i tombar el procés.
 * Abans de passar un buffer a qualsevol d'aquests parsers cal cridar `assertSafeZip`.
 *
 * Comprovacions:
 *  1. Mides DECLARADES a la central directory (barat, sense descomprimir).
 *  2. Descompressió real en streaming de cada entrada, comptant bytes i avortant
 *     en superar el pressupost (les mides declarades les controla l'atacant i
 *     poden mentir). Els bytes descomprimits es descarten: memòria acotada.
 */

import zlib from "zlib";
import type JSZipType from "jszip";

/** Límit per defecte de bytes descomprimits totals (200 MB). */
export const ZIP_MAX_TOTAL_UNCOMPRESSED = 200 * 1024 * 1024;
/** Ràtio màxima descomprimit / mida del fitxer comprimit. */
export const ZIP_MAX_RATIO = 100;
/** Per sota d'aquesta mida descomprimida no s'aplica la ràtio (fitxers petits legítims). */
export const ZIP_RATIO_MIN_BYTES = 10 * 1024 * 1024;
/** Nombre màxim d'entrades dins l'arxiu. */
export const ZIP_MAX_ENTRIES = 10_000;

export interface ZipGuardOptions {
  /** Bytes descomprimits totals màxims (per defecte 200 MB). */
  maxTotalUncompressed?: number;
  /** Ràtio màxima descomprimit/comprimit (per defecte 100). */
  maxRatio?: number;
  /** Mida descomprimida mínima a partir de la qual s'aplica la ràtio (per defecte 10 MB). */
  ratioMinBytes?: number;
  /** Nombre màxim d'entrades (per defecte 10.000). */
  maxEntries?: number;
  /**
   * Verificar descomprimint realment cada entrada (per defecte true). Si és false
   * només es confia en les mides declarades (més ràpid però falsejable).
   */
  verifyInflate?: boolean;
}

export interface ZipStats {
  entries: number;
  /** Mida del buffer comprimit (fitxer sencer). */
  compressedBytes: number;
  /** Suma de mides descomprimides (declarades, o reals si verifyInflate). */
  uncompressedBytes: number;
}

export class ZipBombError extends Error {
  constructor(message: string, public readonly stats?: Partial<ZipStats>) {
    super(message);
    this.name = "ZipBombError";
  }
}

/** Cert si el buffer comença amb una capçalera ZIP (local file header "PK\x03\x04" o arxiu buit "PK\x05\x06"). */
export function isZipBuffer(buffer: Buffer | Uint8Array): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 && buffer[1] === 0x4b &&
    ((buffer[2] === 0x03 && buffer[3] === 0x04) || (buffer[2] === 0x05 && buffer[3] === 0x06))
  );
}

// Estructura interna de JSZip 3.x per a fitxers carregats amb loadAsync
// (`file._data` és un CompressedObject). No forma part de l'API pública.
interface JSZipCompressedObject {
  compressedSize: number;
  uncompressedSize: number;
  compression: { magic: string } | null;
  compressedContent: Uint8Array;
}

const MAGIC_STORE = "\x00\x00";
const MAGIC_DEFLATE = "\x08\x00";

/** Descomprimeix `data` (raw deflate) descartant la sortida; avorta si supera `budget`. Retorna els bytes produïts. */
function countInflatedBytes(data: Uint8Array, budget: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const inflater = zlib.createInflateRaw({ chunkSize: 64 * 1024 });
    let total = 0;
    let done = false;
    const finish = (err: Error | null, n?: number) => {
      if (done) return;
      done = true;
      if (err) reject(err);
      else resolve(n ?? total);
    };
    inflater.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > budget) {
        inflater.destroy();
        finish(new ZipBombError("Contingut descomprimit massa gran"));
      }
    });
    inflater.on("end", () => finish(null, total));
    inflater.on("error", (err) => finish(err));
    inflater.end(data);
  });
}

/**
 * Obre el buffer amb JSZip i comprova que no sigui una zip bomb.
 * Llança `ZipBombError` si se superen els límits (o Error si el zip és invàlid).
 * Retorna el JSZip carregat (reutilitzable: les entrades ja són segures de llegir)
 * i les estadístiques.
 */
export async function assertSafeZip(
  buffer: Buffer,
  opts: ZipGuardOptions = {}
): Promise<{ zip: JSZipType; stats: ZipStats }> {
  const maxTotal = opts.maxTotalUncompressed ?? ZIP_MAX_TOTAL_UNCOMPRESSED;
  const maxRatio = opts.maxRatio ?? ZIP_MAX_RATIO;
  const ratioMin = opts.ratioMinBytes ?? ZIP_RATIO_MIN_BYTES;
  const maxEntries = opts.maxEntries ?? ZIP_MAX_ENTRIES;
  const verify = opts.verifyInflate ?? true;
  const compressedBytes = buffer.length;
  // Límit efectiu: el mínim entre el total absolut i el permès per la ràtio
  const ratioLimit = Math.max(ratioMin, compressedBytes * maxRatio);
  const budget = Math.min(maxTotal, ratioLimit);

  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buffer);

  const files = Object.values(zip.files).filter((f) => !f.dir);
  if (files.length > maxEntries) {
    throw new ZipBombError(`Massa entrades a l'arxiu (${files.length})`, { entries: files.length, compressedBytes });
  }

  const check = (total: number) => {
    if (total > maxTotal) {
      throw new ZipBombError(
        `Contingut descomprimit massa gran (${total} bytes > ${maxTotal})`,
        { entries: files.length, compressedBytes, uncompressedBytes: total }
      );
    }
    if (total > ratioMin && total > compressedBytes * maxRatio) {
      throw new ZipBombError(
        `Ràtio de compressió sospitosa (${Math.round(total / Math.max(1, compressedBytes))}x > ${maxRatio}x)`,
        { entries: files.length, compressedBytes, uncompressedBytes: total }
      );
    }
  };

  // 1. Mides declarades (central directory)
  let declared = 0;
  const objects: JSZipCompressedObject[] = [];
  for (const f of files) {
    const raw = (f as unknown as { _data?: unknown })._data;
    // Entrades buides (p.ex. Configurations2/accelerator/current.xml dels ODT de
    // LibreOffice): JSZip hi desa una Promise ja resolta en lloc d'un CompressedObject.
    // El contingut ja és a memòria: es compta la seva mida real.
    if (raw instanceof Promise) {
      const v = (await raw.catch(() => null)) as unknown;
      const len = typeof v === "string" ? v.length : v && typeof (v as { length?: unknown }).length === "number" ? (v as { length: number }).length : 0;
      declared += len;
      continue;
    }
    const data = raw as JSZipCompressedObject | undefined;
    if (!data || typeof data.uncompressedSize !== "number") {
      // Estructura inesperada (versió de JSZip diferent?) → no es pot garantir res
      throw new ZipBombError("No s'ha pogut inspeccionar l'arxiu ZIP");
    }
    if (data.uncompressedSize < 0) throw new ZipBombError("Mida d'entrada ZIP invàlida");
    declared += data.uncompressedSize;
    objects.push(data);
  }
  check(declared);

  if (!verify) {
    return { zip, stats: { entries: files.length, compressedBytes, uncompressedBytes: declared } };
  }

  // 2. Descompressió real (les mides declarades poden mentir)
  let real = 0;
  for (const data of objects) {
    const magic = data.compression?.magic;
    const content = data.compressedContent;
    if (magic === MAGIC_STORE) {
      real += content?.length ?? 0;
    } else if (magic === MAGIC_DEFLATE) {
      if (!content || content.length === 0) continue;
      try {
        real += await countInflatedBytes(content, budget - real);
      } catch (err) {
        if (err instanceof ZipBombError) {
          throw new ZipBombError(err.message, { entries: files.length, compressedBytes, uncompressedBytes: real });
        }
        throw err;
      }
    } else {
      throw new ZipBombError("Mètode de compressió ZIP no suportat");
    }
    check(real);
  }
  // L'usuari podria declarar mides petites i inflar-ne més: s'usa el màxim
  check(Math.max(real, declared));

  return { zip, stats: { entries: files.length, compressedBytes, uncompressedBytes: Math.max(real, declared) } };
}

/** Variant que no llança: retorna `{ ok: false, reason }` si el zip és perillós o invàlid. */
export async function checkZipSafety(
  buffer: Buffer,
  opts: ZipGuardOptions = {}
): Promise<{ ok: true; stats: ZipStats } | { ok: false; reason: string }> {
  try {
    const { stats } = await assertSafeZip(buffer, opts);
    return { ok: true, stats };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
}
