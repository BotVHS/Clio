/**
 * Enllaç públic temporal de descàrrega de l'àudio d'un ple (24 h, regenerable).
 * És el que llegeix el worker de RunPod; no requereix sessió. Accepta peticions
 * Range (descàrregues represes) i força la descàrrega (Content-Disposition).
 */
import fs from "fs";
import { Readable } from "stream";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/audit-logger";

export const dynamic = "force-dynamic";

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

function noTrobat() {
  return new Response("Enllaç caducat o inexistent", { status: 404, headers: { "Cache-Control": "no-store" } });
}

async function servir(req: NextRequest, token: string, head: boolean): Promise<Response> {
  if (!TOKEN_RE.test(token)) return noTrobat();
  const rl = checkRateLimit(`plens-audio:${getClientIp(req) ?? "?"}`, 120, 60_000);
  if (!rl.allowed) return new Response("Massa peticions", { status: 429 });

  const ple = await prisma.municipiPle.findUnique({
    where: { audioToken: token },
    select: { id: true, youtubeId: true, audioPath: true, audioFormat: true, audioTokenExpira: true },
  });
  if (!ple?.audioPath || !ple.audioTokenExpira || ple.audioTokenExpira < new Date()) return noTrobat();

  let abs: string;
  let size: number;
  try {
    abs = resolvePhysicalPath(ple.audioPath);
    size = (await fs.promises.stat(abs)).size;
  } catch {
    return noTrobat();
  }

  const ext = ple.audioFormat === "wav" ? "wav" : "mp3";
  const headers: Record<string, string> = {
    "Content-Type": ext === "wav" ? "audio/wav" : "audio/mpeg",
    "Content-Disposition": `attachment; filename="ple-${ple.youtubeId}.${ext}"`,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
  };

  let start = 0;
  let end = size - 1;
  let status = 200;
  const range = req.headers.get("range");
  if (range) {
    const m = range.match(/^bytes=(\d*)-(\d*)$/);
    if (!m || (!m[1] && !m[2])) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    if (m[1]) {
      start = parseInt(m[1], 10);
      end = m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
    } else {
      start = Math.max(0, size - parseInt(m[2], 10));
    }
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }
  headers["Content-Length"] = String(end - start + 1);

  if (head) return new Response(null, { status, headers });
  const stream = Readable.toWeb(fs.createReadStream(abs, { start, end })) as unknown as ReadableStream;
  return new Response(stream, { status, headers });
}

export function GET(req: NextRequest, { params }: { params: { token: string } }) {
  return servir(req, params.token, false);
}

export function HEAD(req: NextRequest, { params }: { params: { token: string } }) {
  return servir(req, params.token, true);
}
