/**
 * Enllaç públic temporal de l'àudio d'una reunió (24 h, token de 256 bits).
 * El llegeix el worker de RunPod; no requereix sessió. Serveix NOMÉS el fitxer
 * d'enviament (retallat) o l'àudio de treball, amb Range, i sense cap dada de
 * la reunió al nom del fitxer.
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/audit-logger";
import { servirFitxerAmbRange } from "@/lib/http-range";

export const dynamic = "force-dynamic";

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

function noTrobat() {
  return new Response("Enllaç caducat o inexistent", { status: 404, headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" } });
}

async function servir(req: NextRequest, token: string, head: boolean): Promise<Response> {
  if (!TOKEN_RE.test(token)) return noTrobat();
  const rl = checkRateLimit(`reunions-audio:${getClientIp(req) ?? "?"}`, 120, 60_000);
  if (!rl.allowed) return new Response("Massa peticions", { status: 429, headers: { "Cache-Control": "private, no-store" } });

  const g = await prisma.municipiReunioGravacio.findUnique({
    where: { audioToken: token },
    select: { audioPath: true, enviamentPath: true, audioTokenExpira: true },
  });
  const rel = g?.enviamentPath ?? g?.audioPath;
  if (!g || !rel || !g.audioTokenExpira || g.audioTokenExpira < new Date()) return noTrobat();

  let abs: string;
  try {
    abs = resolvePhysicalPath(rel);
  } catch {
    return noTrobat();
  }
  return servirFitxerAmbRange(
    req,
    abs,
    {
      "Content-Type": "audio/mpeg",
      "Content-Disposition": `attachment; filename="reunio.mp3"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
    { head }
  );
}

export function GET(req: NextRequest, { params }: { params: { token: string } }) {
  return servir(req, params.token, false);
}

export function HEAD(req: NextRequest, { params }: { params: { token: string } }) {
  return servir(req, params.token, true);
}
