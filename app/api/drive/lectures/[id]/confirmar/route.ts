// POST /api/drive/lectures/[id]/confirmar → { confirmadaAt, completa }
// El destinatari confirma "He llegit i entès" (ha de poder veure el document).
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";
import { LecturaError, confirmLectura } from "@/lib/drive-lectures";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive:lectures:confirm:${session.user.id}`, 60, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  try {
    const res = await confirmLectura(session.user, id);
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_LECTURA_CONFIRM",
      resource: "LecturaObligatoria",
      resourceId: id,
      details: { nodeId: res.nodeId },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    return Response.json({ confirmadaAt: res.confirmadaAt, completa: res.completa });
  } catch (err) {
    if (err instanceof LecturaError) return errorResponse(err.message, err.code, err.status);
    logger.error({ err: String(err) }, "[drive-lectures] Error confirmant la lectura");
    return errorResponse("Error confirmant la lectura", "CONFIRM_ERROR", 500);
  }
}
