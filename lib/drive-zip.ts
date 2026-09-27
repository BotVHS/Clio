/**
 * Generació de ZIPs del Drive en streaming (sense carregar els fitxers en memòria).
 *
 * JSZip (l'única llibreria de zip disponible) accepta streams de Node com a
 * entrada i `generateInternalStream({ streamFiles: true })` els va llegint a
 * mesura que el client consumeix la resposta (vegeu `createZipStream`). JSZip NO suporta ZIP64, per això es
 * limita la mida total per sota de 4 GiB (més enllà el fitxer quedaria corrupte).
 */

import fs from "fs/promises";
import { Readable } from "stream";
import { resolvePhysicalPath } from "./drive-storage";
import { errorResponse } from "./api-utils";
import { isEncrypted, readDecrypted, MAX_ENCRYPTED_IN_MEMORY, type EncryptionMeta } from "./drive-preview";

/**
 * Stream mandrós d'un fitxer xifrat: es desxifra sencer (GCM) quan JSZip hi
 * arriba, de manera que com a molt un fitxer desxifrat és en memòria alhora.
 */
function lazyDecryptedStream(abs: string, meta: EncryptionMeta): Readable {
  let started = false;
  return new Readable({
    highWaterMark: 256 * 1024,
    read() {
      if (started) return;
      started = true;
      readDecrypted(abs, meta, "zip")
        .then((buf) => {
          if (this.destroyed) return;
          for (let i = 0; i < buf.length; i += 256 * 1024) this.push(buf.subarray(i, i + 256 * 1024));
          this.push(null);
        })
        .catch((err) => {
          if (!this.destroyed) this.destroy(err as Error);
        });
    },
  });
}

export interface ZipEntry {
  /** Ruta dins del ZIP (segments separats per "/"; es sanititza) */
  path: string;
  rutaFisica: string;
  /** Xifratge en repòs (lib/drive-encryption-at-rest): el fitxer es desxifra en afegir-lo */
  encryption?: EncryptionMeta | null;
  /** Contingut transformat (p. ex. marca d'aigua): es crida quan JSZip hi arriba */
  transform?: (abs: string) => Promise<Buffer>;
}

const MAX_ZIP_BYTES = Math.min(
  (Number(process.env.DRIVE_ZIP_MAX_MB) || 3584) * 1024 * 1024,
  3.9 * 1024 * 1024 * 1024
);
const MAX_ZIP_FILES = 5000;

/**
 * Stream de lectura que NO obre el fitxer fins que JSZip hi arriba
 * (createReadStream obre el descriptor de seguida → EMFILE amb milers de fitxers).
 */
function lazyFileStream(abs: string): Readable {
  let fh: fs.FileHandle | null = null;
  return new Readable({
    highWaterMark: 256 * 1024,
    async read(size) {
      try {
        if (!fh) {
          const opened = await fs.open(abs, "r");
          // Si el stream s'ha destruït mentre s'obria (cancel·lació), tanquem de seguida
          if (this.destroyed) {
            await opened.close().catch(() => {});
            return;
          }
          fh = opened;
        }
        const h = fh;
        const buf = Buffer.allocUnsafe(Math.max(size, 64 * 1024));
        const { bytesRead } = await h.read(buf, 0, buf.length, null);
        if (this.destroyed) return;
        if (bytesRead === 0) {
          fh = null;
          await h.close();
          this.push(null);
          return;
        }
        this.push(buf.subarray(0, bytesRead));
      } catch (err) {
        if (!this.destroyed) this.destroy(err as Error);
      }
    },
    destroy(err, cb) {
      const h = fh;
      fh = null;
      if (h) h.close().then(() => cb(err), () => cb(err));
      else cb(err);
    },
  });
}

/** Fitxer validat per al ZIP (ruta dins del ZIP + ruta absoluta al disc) */
export type ZipFile = {
  path: string;
  abs: string;
  /** Xifratge en repòs: el fitxer es desxifra en afegir-lo */
  encryption?: EncryptionMeta | null;
  /** Contingut transformat (p. ex. marca d'aigua; ja desxifra si cal) */
  transform?: (abs: string) => Promise<Buffer>;
};

/** Stream que genera el contingut (transformat) només quan JSZip hi arriba */
function lazyBufferStream(abs: string, transform: (abs: string) => Promise<Buffer>): Readable {
  let started = false;
  return new Readable({
    highWaterMark: 256 * 1024,
    read() {
      if (started) return;
      started = true;
      transform(abs).then(
        (buf) => {
          if (this.destroyed) return;
          this.push(buf);
          this.push(null);
        },
        (err) => {
          if (!this.destroyed) this.destroy(err as Error);
        }
      );
    },
  });
}

/** Neteja un segment de nom: sense separadors, ni "."/"..", ni caràcters de control. */
function sanitizeSegment(seg: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = seg.replace(/[\u0000-\u001f\\/:*?"<>|]/g, "_").trim();
  if (!clean || clean === "." || clean === "..") return "_";
  return clean;
}

/** Evita zip-slip (rutes absolutes / "..") i col·lisions de noms dins del ZIP. */
function uniquePath(rawPath: string, used: Set<string>): string {
  const segments = rawPath.split("/").filter((s) => s.length > 0).map(sanitizeSegment);
  const base = segments.length ? segments.join("/") : "fitxer";
  let candidate = base;
  const dot = base.lastIndexOf(".");
  const slash = base.lastIndexOf("/");
  const hasExt = dot > slash + 1;
  for (let i = 2; used.has(candidate.toLowerCase()); i++) {
    candidate = hasExt
      ? `${base.slice(0, dot)} (${i})${base.slice(dot)}`
      : `${base} (${i})`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Construeix una resposta HTTP amb el ZIP en streaming.
 * Omet els fitxers que no existeixen al disc. Retorna 404 si no en queda cap
 * i 413 si se supera la mida màxima.
 */
export async function buildZipResponse(entries: ZipEntry[], zipName: string): Promise<Response> {
  if (entries.length > MAX_ZIP_FILES) {
    return errorResponse(`Massa fitxers per a un ZIP (màxim ${MAX_ZIP_FILES})`, "PAYLOAD_TOO_LARGE", 413);
  }

  // Comprovar existència i mida real abans de començar a enviar
  const valid: ZipFile[] = [];
  let total = 0;
  for (const e of entries) {
    try {
      const abs = resolvePhysicalPath(e.rutaFisica);
      const st = await fs.stat(abs);
      if (!st.isFile()) continue;
      // Els xifrats es desxifren en memòria: se salten els que superen el límit
      if (isEncrypted(e.encryption) && st.size > MAX_ENCRYPTED_IN_MEMORY) continue;
      total += st.size;
      valid.push({ path: e.path, abs, encryption: isEncrypted(e.encryption) ? e.encryption : null, transform: e.transform });
    } catch {
      // Salta fitxers no disponibles
    }
  }

  if (!valid.length) return errorResponse("Cap fitxer per descarregar", "NOT_FOUND", 404);
  if (total > MAX_ZIP_BYTES) {
    const maxGb = (MAX_ZIP_BYTES / 1024 ** 3).toFixed(1);
    return errorResponse(
      `La selecció és massa gran per a un ZIP (màxim ${maxGb} GB). Descarrega-la en parts.`,
      "PAYLOAD_TOO_LARGE",
      413
    );
  }

  const webStream = await createZipStream(valid);

  return new Response(webStream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(zipName)}`,
      "Cache-Control": "no-store",
    },
  });
}

/**
 * Crea el ReadableStream web del ZIP a partir de fitxers ja validats.
 *
 * No s'usa `Readable.toWeb(zip.generateNodeStream())`: JSZip empra
 * readable-stream@2 i, quan el client cancel·la la descàrrega, l'adaptador
 * continua fent `controller.enqueue()` sobre un controller tancat
 * (ERR_INVALID_STATE no capturat), `reader.cancel()` no es resol mai i els
 * FileHandle dels streams mandrosos queden oberts. Aquí es construeix el
 * ReadableStream a mà sobre `generateInternalStream`, amb contrapressió
 * (pause/resume) i destrucció explícita dels streams d'entrada.
 */
export async function createZipStream(
  files: (ZipFile | { path: string; data: Uint8Array })[]
): Promise<ReadableStream<Uint8Array>> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const used = new Set<string>();
  const inputs: Readable[] = [];
  for (const f of files) {
    // Contingut ja en memòria (fitxers desxifrats o generats, p. ex. el dossier de sessió)
    if ("data" in f) {
      zip.file(uniquePath(f.path, used), f.data, { binary: true });
      continue;
    }
    // Els streams s'obren de manera mandrosa quan JSZip hi arriba
    const rs = f.transform
      ? lazyBufferStream(f.abs, f.transform)
      : f.encryption ? lazyDecryptedStream(f.abs, f.encryption) : lazyFileStream(f.abs);
    inputs.push(rs);
    zip.file(uniquePath(f.path, used), rs, { binary: true });
  }

  const destroyInputs = () => {
    for (const rs of inputs) {
      if (!rs.destroyed) rs.destroy();
    }
  };

  const helper = zip.generateInternalStream({
    type: "uint8array",
    streamFiles: true,
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  let done = false;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      helper
        .on("data", (chunk: Uint8Array) => {
          if (done) return;
          controller.enqueue(chunk);
          // Contrapressió: parar JSZip fins que el consumidor demani més (pull)
          if ((controller.desiredSize ?? 1) <= 0) helper.pause();
        })
        .on("end", () => {
          if (done) return;
          done = true;
          controller.close();
        })
        .on("error", (err: Error) => {
          if (done) return;
          done = true;
          destroyInputs();
          controller.error(err);
        });
      helper.resume();
    },
    pull() {
      if (!done) helper.resume();
    },
    cancel() {
      done = true;
      helper.pause();
      destroyInputs();
    },
  });
}
