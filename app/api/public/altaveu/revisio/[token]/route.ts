/**
 * GET /api/public/altaveu/revisio/[token] — dades de la pàgina de revisió
 * pública (G3): NOMÉS l'exportació de l'enllaç i els comentaris fets amb ell.
 * Sense sessió (prefix /api/public/ del middleware); el token és l'única credencial.
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit, ipClientLimit } from "@/lib/rate-limit";
import { CAPCALERES_PUBLIQUES, resolEnllac, revisioPublica } from "@/lib/altaveu/colaboracio/revisio-publica";

type Params = { params: { token: string } };

export const dynamic = "force-dynamic";

function noDisponible(status = 404) {
  return NextResponse.json({ error: "Enllaç caducat o inexistent", code: "NOT_FOUND" }, { status, headers: CAPCALERES_PUBLIQUES });
}

export async function GET(req: NextRequest, { params }: Params) {
  const rl = checkRateLimit(`altaveu-revisio:${ipClientLimit(req) ?? "?"}`, 120, 60_000);
  if (!rl.allowed) return NextResponse.json({ error: "Massa peticions", code: "RATE_LIMITED" }, { status: 429, headers: CAPCALERES_PUBLIQUES });
  const enllac = await resolEnllac(params.token);
  if (!enllac) return noDisponible();
  // Comptador d'accessos (no a cada recàrrega del sondeig: només amb ?visita=1)
  if (req.nextUrl.searchParams.get("visita") === "1") {
    await prisma.videoEnllacRevisio.update({ where: { id: enllac.id }, data: { accessos: { increment: 1 }, darrerAccesAt: new Date() } }).catch(() => null);
    await audit({
      userId: null,
      action: "ALTAVEU_ENLLAC_REVISIO_ACCES",
      resource: "VideoEnllacRevisio",
      resourceId: enllac.id,
      details: { exportId: enllac.export.id, projecteId: enllac.projecteId },
      espaiId: enllac.espaiMunicipalId,
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
      outcome: "SUCCESS",
    });
  }
  return NextResponse.json(await revisioPublica(params.token, enllac), { headers: CAPCALERES_PUBLIQUES });
}
