/**
 * Generació de ZIPs del Drive en streaming (sense carregar els fitxers en memòria).
 *
 * JSZip (l'única llibreria de zip disponible) accepta streams de Node com a
 * entrada i `generateNodeStream({ streamFiles: true })` els va llegint a mesura
 * que el client consumeix la resposta. JSZip NO suporta ZIP64, per això es
 * limita la mida total per sota de 4 GiB (més enllà el fitxer quedaria corrupte).
 */

import fs from "fs/promises";
import { Readable } from "stream";
import { resolvePhysicalPath } from "./drive-storage";
import { errorResponse } from "./api-utils";

export interface ZipEntry {
  /** Ruta dins del ZIP (segments separats per "/"; es sanititza) */
  path: string;
  rutaFisica: string;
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
        if (!fh) fh = await fs.open(abs, "r");
        const buf = Buffer.allocUnsafe(Math.max(size, 64 * 1024));
        const { bytesRead } = await fh.read(buf, 0, buf.length, null);
        if (bytesRead === 0) {
          await fh.close();
          fh = null;
          this.push(null);
          return;
        }
        this.push(buf.subarray(0, bytesRead));
      } catch (err) {
        this.destroy(err as Error);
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
  const valid: { path: string; abs: string }[] = [];
  let total = 0;
  for (const e of entries) {
    try {
      const abs = resolvePhysicalPath(e.rutaFisica);
      const st = await fs.stat(abs);
      if (!st.isFile()) continue;
      total += st.size;
      valid.push({ path: e.path, abs });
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

  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const used = new Set<string>();
  for (const f of valid) {
    // Els streams s'obren de manera mandrosa quan JSZip hi arriba
    zip.file(uniquePath(f.path, used), lazyFileStream(f.abs), { binary: true });
  }

  const nodeStream = zip.generateNodeStream({
    type: "nodebuffer",
    streamFiles: true,
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  }) as unknown as Readable;

  const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>;

  return new Response(webStream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(zipName)}`,
      "Cache-Control": "no-store",
    },
  });
}
