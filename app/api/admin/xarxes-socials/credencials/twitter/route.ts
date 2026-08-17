import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { encryptField } from "@/lib/database-encryption";
import { twitterCredencialSchema } from "@/lib/validations";

// ─── PUT /api/admin/xarxes-socials/credencials/twitter — desar credencials ───
export async function PUT(req: NextRequest) {
  const perm = await checkPermission("admin.xarxes-socials", "EDIT");
  if (!perm.ok) return perm.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const parsed = twitterCredencialSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const { username, password, email } = parsed.data;

  await prisma.xarxaSocialCredencial.upsert({
    where: { plataforma: "TWITTER" },
    create: {
      plataforma: "TWITTER",
      usernameEnc: encryptField(username, "twitter.username"),
      passwordEnc: encryptField(password, "twitter.password"),
      emailEnc: email ? encryptField(email, "twitter.email") : null,
      actiu: true,
      actualitzatPer: perm.session.user.id,
      verificatOk: null,
      verificatError: null,
      verificatAt: null,
    },
    update: {
      usernameEnc: encryptField(username, "twitter.username"),
      passwordEnc: encryptField(password, "twitter.password"),
      emailEnc: email ? encryptField(email, "twitter.email") : null,
      actiu: true,
      actualitzatPer: perm.session.user.id,
      verificatOk: null,
      verificatError: null,
      verificatAt: null,
    },
  });

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "XARXES_SOCIALS_CREDENCIAL_SAVE",
    resource: "XarxaSocialCredencial",
    resourceId: "TWITTER",
    outcome: "SUCCESS",
    severity: "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true });
}

// ─── DELETE /api/admin/xarxes-socials/credencials/twitter — desactivar ───────
export async function DELETE(req: NextRequest) {
  const perm = await checkPermission("admin.xarxes-socials", "EDIT");
  if (!perm.ok) return perm.response;

  await prisma.xarxaSocialCredencial.updateMany({
    where: { plataforma: "TWITTER" },
    data: { actiu: false },
  });

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "XARXES_SOCIALS_CREDENCIAL_SAVE",
    resource: "XarxaSocialCredencial",
    resourceId: "TWITTER",
    details: { desactivat: true },
    outcome: "SUCCESS",
    severity: "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true });
}
