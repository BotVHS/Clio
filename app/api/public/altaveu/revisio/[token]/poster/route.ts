/** GET /api/public/altaveu/revisio/[token]/poster — pòster JPEG de l'exportació de l'enllaç. */
import { NextRequest } from "next/server";
import { getClientIp } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { FileNotFoundError, serveFile } from "@/lib/drive-preview";
import { CAPCALERES_PUBLIQUES, resolEnllac } from "@/lib/altaveu/colaboracio/revisio-publica";

type Params = { params: { token: string } };

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: Params): Promise<Response> {
  const rl = checkRateLimit(`altaveu-revisio-poster:${getClientIp(req) ?? "?"}`, 120, 60_000);
  if (!rl.allowed) return new Response("Massa peticions", { status: 429, headers: CAPCALERES_PUBLIQUES });
  const enllac = await resolEnllac(params.token);
  if (!enllac?.export.posterPath) return new Response("No trobat", { status: 404, headers: CAPCALERES_PUBLIQUES });
  try {
    const res = await serveFile(req, { absPath: resolvePhysicalPath(enllac.export.posterPath), filename: "poster.jpg", mime: "image/jpeg", disposition: "inline", etagSeed: `rev-p-${enllac.export.id}` });
    for (const [k, v] of Object.entries(CAPCALERES_PUBLIQUES)) res.headers.set(k, v);
    return res;
  } catch (err) {
    if (err instanceof FileNotFoundError) return new Response("No trobat", { status: 404, headers: CAPCALERES_PUBLIQUES });
    throw err;
  }
}
