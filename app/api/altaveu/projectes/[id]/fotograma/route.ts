import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { requireProjecte } from "@/lib/altaveu/acces";
import { ambSemaforFotograma } from "@/lib/altaveu/cua";
import { renderitzaFotograma } from "@/lib/altaveu/render/fotograma";
import { ErrorRender } from "@/lib/altaveu/render/planificador";
import { exportacioEspecialSchema } from "@/lib/altaveu/api";
import { renderitzaEspecial } from "@/lib/altaveu/render/especials";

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
  const cos = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  // v3 (F11, P6): exportacions especials (PNG a resolució completa, GIF, clip mut)
  if (cos && typeof cos.tipus === "string") return exportacioEspecial(params.id, cos);
  const parsed = schema.safeParse(cos);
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

/**
 * F11 (P6): `{ tipus: "png" | "gif" | "mp4-mut", format, de, a?, sequenciaId? }` de
 * l'edició DESADA → fitxer per descarregar (GIF ≤ 15 s, clip mut ≤ 120 s).
 * Comparteix el semàfor del fotograma (un alhora): 429 si n'hi ha un en curs.
 */
async function exportacioEspecial(projecteId: string, cos: Record<string, unknown>) {
  const parsed = exportacioEspecialSchema.safeParse(cos);
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  try {
    const res = await ambSemaforFotograma((signal) => renderitzaEspecial({ projecteId, tipus: d.tipus, format: d.format, de: d.de, a: d.a, sequenciaId: d.sequenciaId, signal }), d.tipus === "png" ? 60_000 : 300_000);
    if (!res) return errorResponse("El servidor està ocupat amb un altre fotograma", "RATE_LIMITED", 429);
    const nom = `altaveu-${projecteId.slice(-6)}-${Math.round(d.de * 1000)}.${res.extensio}`;
    return new NextResponse(new Uint8Array(res.buffer), { status: 200, headers: { "Content-Type": res.mime, "Content-Disposition": `attachment; filename="${nom}"`, "Cache-Control": "private, no-store", "Content-Length": String(res.buffer.length) } });
  } catch (err) {
    if (err instanceof ErrorRender) return errorResponse(err.message, "RENDER_ERROR", 422);
    logger.warn({ err: String(err), projecteId }, "[altaveu] Error a l'exportació especial");
    return errorResponse("No s'ha pogut exportar", "RENDER_ERROR", 500);
  }
}
