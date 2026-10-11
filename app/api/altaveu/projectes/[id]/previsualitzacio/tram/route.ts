import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { FileNotFoundError, serveFile } from "@/lib/drive-preview";
import { requireProjecte } from "@/lib/altaveu/acces";
import { ambSemaforFotograma } from "@/lib/altaveu/cua";
import { camiTram, renderitzaTram } from "@/lib/altaveu/render/especials";
import { ErrorRender } from "@/lib/altaveu/render/planificador";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

const schema = z.object({
  revisio: z.number().int().min(0),
  format: z.enum(["9:16", "1:1", "4:5", "16:9"]),
  de: z.number().finite().min(0).max(24 * 3600),
  a: z.number().finite().min(0).max(24 * 3600),
  sequenciaId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).nullable().optional(),
});

/**
 * POST /api/altaveu/projectes/[id]/previsualitzacio/tram (F14) — renderitza el
 * tram [de, a) (≤ 30 s) de l'edició DESADA a la resolució del proxy i en
 * retorna la clau i l'URL. La clau depèn de clauRender: si l'edició del tram
 * canvia, és una altra (la UI la invalida en editar).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  if (d.a <= d.de) return errorResponse("El tram és buit", "VALIDATION_ERROR", 400);
  const p = await prisma.videoProjecte.findUnique({ where: { id: params.id }, select: { revisio: true } });
  if (!p) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);
  if (p.revisio !== d.revisio) return errorResponse("L'edició ha canviat: desa-la abans de renderitzar el tram", "CONFLICT", 409);
  try {
    const res = await ambSemaforFotograma((signal) => renderitzaTram({ projecteId: params.id, format: d.format, de: d.de, a: d.a, sequenciaId: d.sequenciaId, signal }), 240_000);
    if (!res) return errorResponse("El servidor està ocupat: torna-ho a provar en uns segons", "RATE_LIMITED", 429);
    return NextResponse.json({ ...res, url: `/api/altaveu/projectes/${params.id}/previsualitzacio/tram?clau=${res.clau}` });
  } catch (err) {
    if (err instanceof ErrorRender) return errorResponse(err.message, "RENDER_ERROR", 422);
    logger.warn({ err: String(err), projecteId: params.id }, "[altaveu] Error renderitzant el tram");
    return errorResponse("No s'ha pogut renderitzar el tram", "RENDER_ERROR", 500);
  }
}

/** GET …/previsualitzacio/tram?clau= — el fitxer (Range) */
export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const abs = camiTram(params.id, req.nextUrl.searchParams.get("clau") ?? "");
  if (!abs) return errorResponse("Clau no vàlida", "VALIDATION_ERROR", 400);
  try {
    return await serveFile(req, { absPath: abs, filename: "tram.mp4", mime: "video/mp4", disposition: "inline", cacheControl: "private, max-age=3600, immutable" });
  } catch (err) {
    if (err instanceof FileNotFoundError) return errorResponse("El tram ja no és a la memòria cau", "NOT_FOUND", 404);
    throw err;
  }
}
