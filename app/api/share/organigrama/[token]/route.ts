import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { sanitizeForPublic } from "@/lib/organigrama/share";
import { redactaPublic } from "@/lib/atles-organigrama-servei";

type Ctx = { params: { token: string } };

// ─── GET /api/share/organigrama/[token] ────────────────────────────────────────
// Accés públic (sense sessió) a un organigrama compartit. Només lectura.
export async function GET(req: NextRequest, { params }: Ctx) {
  const ip = getClientIp(req) ?? "unknown";
  if (!checkRateLimit(`org-share:${ip}`, 60, 60_000).allowed) {
    return errorResponse("Massa peticions, torna-ho a provar d'aquí a un minut", "RATE_LIMITED", 429);
  }
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(params.token)) {
    return errorResponse("Enllaç no vàlid", "NOT_FOUND", 404);
  }

  const org = await prisma.organigrama.findUnique({
    where: { shareToken: params.token },
    select: {
      id: true, nom: true, descripcio: true, ambit: true, territori: true, dades: true,
      updatedAt: true, arxivat: true, shareExpiresAt: true, shareOcultaDades: true,
    },
  });
  if (!org || org.arxivat || !org.shareExpiresAt || org.shareExpiresAt < new Date()) {
    return errorResponse("Aquest enllaç no existeix o ha caducat", "NOT_FOUND", 404);
  }

  await audit({
    action: "ORGANIGRAMA_PUBLIC_VIEW", resource: "Organigrama", resourceId: org.id,
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: ip, userAgent: getUserAgent(req),
  });

  return NextResponse.json(
    {
      id: "public",
      nom: org.nom,
      descripcio: org.descripcio,
      ambit: org.ambit,
      territori: org.territori,
      revisio: 0,
      updatedAt: org.updatedAt,
      caduca: org.shareExpiresAt,
      dades: sanitizeForPublic(redactaPublic(org.dades), org.shareOcultaDades),
      permisos: { editar: false, eliminar: false, compartir: false },
    },
    { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } },
  );
}
