import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { requireProjecte } from "@/lib/altaveu/acces";
import { ambSemaforFotograma } from "@/lib/altaveu/cua";
import { renderitzaFotograma } from "@/lib/altaveu/render/fotograma";
import { ErrorRender } from "@/lib/altaveu/render/planificador";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

const schema = z.object({
  revisio: z.number().int().min(0),
  format: z.enum(["9:16", "1:1", "4:5", "16:9"]),
  t: z.number().finite().min(0).max(24 * 3600),
});

/**
 * POST /api/altaveu/projectes/[id]/fotograma — «fotograma de comprovació»:
 * PNG renderitzat amb ffmpeg (mateix planificador que l'exportació) de
 * l'edició DESADA a l'instant t (segons de la línia de temps). 540 px al
 * costat curt. ≤ 10 s; 429 si n'hi ha un altre en curs; 409 si la revisió no
 * és la desada.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const p = await prisma.videoProjecte.findUnique({ where: { id: params.id }, select: { revisio: true } });
  if (!p) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);
  if (p.revisio !== parsed.data.revisio) return errorResponse("L'edició ha canviat: desa-la abans de comprovar el fotograma", "CONFLICT", 409);
  try {
    const png = await ambSemaforFotograma((signal) => renderitzaFotograma({ projecteId: params.id, format: parsed.data.format, t: parsed.data.t, signal }));
    if (!png) return errorResponse("El servidor està ocupat amb un altre fotograma", "RATE_LIMITED", 429);
    return new NextResponse(new Uint8Array(png), { status: 200, headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "Content-Length": String(png.length) } });
  } catch (err) {
    if (err instanceof ErrorRender) return errorResponse(err.message, "RENDER_ERROR", 422);
    logger.warn({ err: String(err), projecteId: params.id }, "[altaveu] Error al fotograma de comprovació");
    return errorResponse("No s'ha pogut renderitzar el fotograma", "RENDER_ERROR", 500);
  }
}
