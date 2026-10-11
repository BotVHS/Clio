/**
 * GET|HEAD /api/public/altaveu/revisio/[token]/video — MP4 de l'exportació de
 * l'enllaç amb Range (reproducció). Revocació i caducitat es comproven a cada rang.
 */
import { NextRequest } from "next/server";
import { getClientIp } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { FileNotFoundError, serveFile } from "@/lib/drive-preview";
import { CAPCALERES_PUBLIQUES, resolEnllac } from "@/lib/altaveu/colaboracio/revisio-publica";

type Params = { params: { token: string } };

export const dynamic = "force-dynamic";

function noTrobat() {
  return new Response("Enllaç caducat o inexistent", { status: 404, headers: CAPCALERES_PUBLIQUES });
}

export async function GET(req: NextRequest, { params }: Params): Promise<Response> {
  const rl = checkRateLimit(`altaveu-revisio-video:${getClientIp(req) ?? "?"}`, 600, 60_000);
  if (!rl.allowed) return new Response("Massa peticions", { status: 429, headers: CAPCALERES_PUBLIQUES });
  const enllac = await resolEnllac(params.token);
  if (!enllac) return noTrobat();
  try {
    const res = await serveFile(req, { absPath: resolvePhysicalPath(enllac.export.path), filename: "video.mp4", mime: "video/mp4", disposition: "inline", etagSeed: `rev-${enllac.export.id}` });
    for (const [k, v] of Object.entries(CAPCALERES_PUBLIQUES)) res.headers.set(k, v);
    return res;
  } catch (err) {
    if (err instanceof FileNotFoundError) return noTrobat();
    throw err;
  }
}

export async function HEAD(req: NextRequest, ctx: Params): Promise<Response> {
  return GET(req, ctx);
}
