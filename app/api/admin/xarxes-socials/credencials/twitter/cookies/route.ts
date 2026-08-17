import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { encryptField } from "@/lib/database-encryption";
import { twitterCookiesSchema } from "@/lib/validations";
import { verifyTwitterCookies } from "@/lib/twitter-scraper";

// ─── POST /api/admin/xarxes-socials/credencials/twitter/cookies ─────────────
// Alternativa al login automàtic: desa i verifica una sessió a partir de
// cookies exportades manualment d'un navegador (evita el flux de login de X,
// que és el punt més vigilat contra bots per Cloudflare).
export async function POST(req: NextRequest) {
  const perm = await checkPermission("admin.xarxes-socials", "EDIT");
  if (!perm.ok) return perm.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const parsed = twitterCookiesSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  const result = await verifyTwitterCookies(parsed.data.cookies);

  await prisma.xarxaSocialCredencial.upsert({
    where: { plataforma: "TWITTER" },
    create: {
      plataforma: "TWITTER",
      usernameEnc: encryptField("(cookies manuals)", "twitter.username"),
      actiu: true,
      actualitzatPer: perm.session.user.id,
      verificatOk: result.ok,
      verificatError: result.ok ? null : result.error,
      verificatAt: new Date(),
    },
    update: {
      actiu: true,
      actualitzatPer: perm.session.user.id,
      verificatOk: result.ok,
      verificatError: result.ok ? null : result.error,
      verificatAt: new Date(),
    },
  });

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "XARXES_SOCIALS_CREDENCIAL_SAVE",
    resource: "XarxaSocialCredencial",
    resourceId: "TWITTER",
    details: { metode: "cookies", ok: result.ok },
    outcome: result.ok ? "SUCCESS" : "FAILURE",
    severity: "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  if (!result.ok) return Response.json({ ok: false, error: result.error }, { status: 200 });
  return Response.json({ ok: true });
}
