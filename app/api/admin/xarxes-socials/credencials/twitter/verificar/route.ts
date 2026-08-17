import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { decryptField } from "@/lib/database-encryption";
import { verifyTwitterLogin } from "@/lib/twitter-scraper";
import type { NextRequest } from "next/server";

// ─── POST /api/admin/xarxes-socials/credencials/twitter/verificar ───────────
export async function POST(req: NextRequest) {
  const perm = await checkPermission("admin.xarxes-socials", "EDIT");
  if (!perm.ok) return perm.response;

  const cred = await prisma.xarxaSocialCredencial.findUnique({ where: { plataforma: "TWITTER" } });
  if (!cred?.usernameEnc || !cred?.passwordEnc) {
    return errorResponse("No hi ha credencials desades per a X/Twitter", "NOT_FOUND", 404);
  }

  const username = decryptField(cred.usernameEnc, "twitter.username");
  const password = decryptField(cred.passwordEnc, "twitter.password");
  const email = cred.emailEnc ? decryptField(cred.emailEnc, "twitter.email") : undefined;

  const result = await verifyTwitterLogin(username, password, email);

  await prisma.xarxaSocialCredencial.update({
    where: { plataforma: "TWITTER" },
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
    resourceId: "TWITTER",
    details: { ok: result.ok },
    outcome: result.ok ? "SUCCESS" : "FAILURE",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  if (!result.ok) return Response.json({ ok: false, error: result.error }, { status: 200 });
  return Response.json({ ok: true });
}
