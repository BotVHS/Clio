// GET  /api/drive/espais — espais de treball visibles (canView sobre l'arrel)
// POST /api/drive/espais — crea un espai (només ADMIN)
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { createEspai, EspaiError, espaiCreateSchema, listEspais, serializeEspai } from "@/lib/drive-espais";

export const dynamic = "force-dynamic";

export async function GET() {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const espais = await listEspais(perm.session.user);
  return Response.json({ espais: espais.map(serializeEspai), canCreate: perm.session.user.role === "ADMIN" });
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  if (session.user.role !== "ADMIN") return errorResponse("Només els administradors poden crear espais", "FORBIDDEN", 403);

  const rl = checkRateLimit(`drive:espais:write:${session.user.id}`, 20, 60_000);
  if (!rl.allowed) return errorResponse("Massa peticions. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const parsed = espaiCreateSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  const meta = { ipAddress: getClientIp(req), userAgent: getUserAgent(req) };
  try {
    const { espai, carpetaCreada, shareId } = await createEspai(session.user, parsed.data, meta);
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_ESPAI_CREATE",
      resource: "DriveEspai",
      resourceId: espai.id,
      details: { arrelId: espai.arrelId, mode: parsed.data.mode, carpetaCreada, shareId, comissioId: espai.comissioId, grupId: espai.grupId },
      outcome: "SUCCESS",
      severity: "INFO",
      ...meta,
    });
    return Response.json(serializeEspai(espai), { status: 201 });
  } catch (err) {
    if (err instanceof EspaiError) return errorResponse(err.message, err.code, err.status);
    throw err;
  }
}
