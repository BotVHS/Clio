import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { SHARE_MAX_DAYS, newShareToken } from "@/lib/organigrama/share";

type Ctx = { params: { id: string } };

const createSchema = z.object({
  dies: z.number().int().min(1).max(SHARE_MAX_DAYS),
  ocultaDades: z.boolean().default(true),
});

// ─── GET /api/organigrama/[id]/share ───────────────────────────────────────────
export async function GET(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const org = await prisma.organigrama.findUnique({
    where: { id: params.id },
    select: { shareToken: true, shareExpiresAt: true, shareOcultaDades: true },
  });
  if (!org) return errorResponse("Organigrama no trobat", "NOT_FOUND", 404);
  const actiu = !!org.shareToken && !!org.shareExpiresAt && org.shareExpiresAt > new Date();
  return NextResponse.json({
    actiu,
    token: actiu ? org.shareToken : null,
    caduca: actiu ? org.shareExpiresAt : null,
    ocultaDades: org.shareOcultaDades,
  });
}

// ─── POST /api/organigrama/[id]/share ──────────────────────────────────────────
// Crea (o renova) l'enllaç públic. Sempre genera un token nou: renovar invalida l'anterior.
export async function POST(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos de la petició invàlid", "VALIDATION_ERROR", 400);
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  const exists = await prisma.organigrama.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!exists) return errorResponse("Organigrama no trobat", "NOT_FOUND", 404);

  const token = newShareToken();
  const caduca = new Date(Date.now() + parsed.data.dies * 24 * 3600 * 1000);
  await prisma.organigrama.update({
    where: { id: params.id },
    data: { shareToken: token, shareExpiresAt: caduca, shareOcultaDades: parsed.data.ocultaDades },
  });

  await audit({
    userId: user.id, userEmail: user.email,
    action: "ORGANIGRAMA_SHARE_CREATE", resource: "Organigrama", resourceId: params.id,
    details: { dies: parsed.data.dies, ocultaDades: parsed.data.ocultaDades },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ actiu: true, token, caduca, ocultaDades: parsed.data.ocultaDades });
}

// ─── DELETE /api/organigrama/[id]/share ────────────────────────────────────────
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;

  const res = await prisma.organigrama.updateMany({
    where: { id: params.id },
    data: { shareToken: null, shareExpiresAt: null },
  });
  if (res.count === 0) return errorResponse("Organigrama no trobat", "NOT_FOUND", 404);

  await audit({
    userId: user.id, userEmail: user.email,
    action: "ORGANIGRAMA_SHARE_REVOKE", resource: "Organigrama", resourceId: params.id,
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ actiu: false });
}
