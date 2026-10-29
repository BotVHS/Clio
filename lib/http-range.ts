/**
 * Servei d'un fitxer del disc amb suport de peticions Range (reproductors
 * d'àudio, descàrregues represes de RunPod). NOMÉS servidor.
 *
 * Mateixa lògica que app/api/public/plens/audio/[token]/route.ts: Range
 * `bytes=a-b`, `bytes=a-` i `bytes=-n` (sufix); 206 amb Content-Range, 416 si
 * el rang no és satisfactori; múltiples rangs no s'admeten (416).
 */

import fs from "fs";
import { Readable } from "stream";

export type RangResultat =
  | { tipus: "SENCER"; start: number; end: number }
  | { tipus: "PARCIAL"; start: number; end: number }
  | { tipus: "INVALID" };

/** Interpreta la capçalera Range sobre un fitxer de `size` bytes. Pur. */
export function parseRange(range: string | null | undefined, size: number): RangResultat {
  if (!range) return { tipus: "SENCER", start: 0, end: size - 1 };
  const m = range.trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return { tipus: "INVALID" };
  let start: number;
  let end: number;
  if (m[1]) {
    start = parseInt(m[1], 10);
    end = m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
  } else {
    const n = parseInt(m[2], 10);
    if (n <= 0) return { tipus: "INVALID" };
    start = Math.max(0, size - n);
    end = size - 1;
  }
  if (start > end || start >= size) return { tipus: "INVALID" };
  return { tipus: "PARCIAL", start, end };
}

/**
 * Respon amb el fitxer `absPath` (200 o 206). `headers` hi afegeix
 * Content-Type, Content-Disposition, Cache-Control... Retorna 404 si el fitxer
 * no existeix.
 */
export async function servirFitxerAmbRange(
  req: Pick<Request, "headers">,
  absPath: string,
  headers: Record<string, string>,
  opts: { head?: boolean } = {}
): Promise<Response> {
  let size: number;
  try {
    const st = await fs.promises.stat(absPath);
    if (!st.isFile()) throw new Error("no és un fitxer");
    size = st.size;
  } catch {
    return new Response("Fitxer no disponible", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  const h: Record<string, string> = { "Accept-Ranges": "bytes", ...headers };
  const r = parseRange(req.headers.get("range"), size);
  if (r.tipus === "INVALID") {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}`, "Cache-Control": h["Cache-Control"] ?? "private, no-store" } });
  }
  let status = 200;
  if (r.tipus === "PARCIAL") {
    status = 206;
    h["Content-Range"] = `bytes ${r.start}-${r.end}/${size}`;
  }
  h["Content-Length"] = String(size === 0 ? 0 : r.end - r.start + 1);

  if (opts.head || size === 0) return new Response(null, { status, headers: h });
  const stream = Readable.toWeb(fs.createReadStream(absPath, { start: r.start, end: r.end })) as unknown as ReadableStream;
  return new Response(stream, { status, headers: h });
}
