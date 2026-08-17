import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { decryptField } from "@/lib/database-encryption";
import { verifyTelegramToken } from "@/lib/telegram";
import type { NextRequest } from "next/server";

// ─── POST /api/admin/xarxes-socials/credencials/telegram/verificar ──────────
export async function POST(req: NextRequest) {
  const perm = await checkPermission("admin.xarxes-socials", "EDIT");
  if (!perm.ok) return perm.response;

  const cred = await prisma.xarxaSocialCredencial.findUnique({ where: { plataforma: "TELEGRAM" } });
  if (!cred?.tokenEnc) {
    return errorResponse("No hi ha token desat per a Telegram", "NOT_FOUND", 404);
  }

  const token = decryptField(cred.tokenEnc, "telegram.token");
  const result = await verifyTelegramToken(token);

  await prisma.xarxaSocialCredencial.update({
    where: { plataforma: "TELEGRAM" },
    data: {
      verificatOk: result.ok,
      verificatError: result.ok ? null : result.error.slice(0, 500),
      verificatAt: new Date(),
    },
  });

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "XARXES_SOCIALS_CREDENCIAL_VERIFY",
    resource: "XarxaSocialCredencial",
    resourceId: "TELEGRAM",
    details: { ok: result.ok },
    outcome: result.ok ? "SUCCESS" : "FAILURE",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  if (!result.ok) return Response.json({ ok: false, error: result.error }, { status: 200 });
  return Response.json({ ok: true, username: result.username });
}
