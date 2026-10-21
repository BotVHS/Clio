import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { checkPermission } from "@/lib/api-permissions";
import { fragmentVideoIntervencio } from "@/lib/intervencio-video";

export const dynamic = "force-dynamic";

/**
 * GET /api/intervencions/[id]/video — fragment del vídeo del ple (o de la
 * comissió) de la intervenció: { clips: ClipVideoIntervencio[] }
 * (lib/intervencio-video-core.ts). Separat de la fitxa perquè no la retardi.
 */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const perm = await checkPermission("intervencions", "VIEW");
  if (!perm.ok) return perm.response;

  const intervencio = await prisma.intervencio.findUnique({
    where: { id: params.id },
    select: { id: true, updatedAt: true, data: true, politic: true, tipusSessio: true, comissio: { select: { nom: true } } },
  });
  if (!intervencio) return errorResponse("Intervenció no trobada", "NOT_FOUND", 404);

  try {
    return NextResponse.json(await fragmentVideoIntervencio(intervencio, perm.session));
  } catch (err) {
    logger.warn({ err, intervencioId: params.id }, "[intervencio] Fragment de vídeo no disponible");
    return NextResponse.json({ clips: [] });
  }
}
