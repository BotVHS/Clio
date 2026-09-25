// GET  /api/share/[id]/upload/verify — { requiresPassword, verified } (galeta vigent?)
// POST /api/share/[id]/upload/verify — { password } → galeta HttpOnly signada (2 h)
//
// Sol·licitud de fitxers amb contrasenya: la galeta es limita al camí
// /api/share/<token>/upload (només s'envia a les rutes de pujada d'aquest enllaç),
// és SameSite=Strict i queda invalidada si el propietari canvia la contrasenya.
import { NextRequest, NextResponse } from "next/server";
import { compare } from "bcryptjs";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { PASSWORD_MAX_LENGTH, UPLOAD_GRANT_TTL_MS } from "@/lib/drive-file-request";
import {
  UPLOAD_GRANT_COOKIE,
  getFileRequestSecret,
  passwordFingerprint,
  signUploadGrant,
} from "@/lib/drive-file-request-crypto";
import { guardRequest, hasValidGrant, loadUploadShare, reqInfo } from "@/lib/drive-file-request-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const blocked = guardRequest(req, id, "control");
  if (blocked) return blocked;
  const res = await loadUploadShare(req, id, "verify-status");
  if (!res.ok) return res.response;
  return Response.json(
    { requiresPassword: !!res.value.passwordHash, verified: hasValidGrant(req, res.value) },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const blocked = guardRequest(req, id, "verify");
  if (blocked) return blocked;

  const res = await loadUploadShare(req, id, "verify");
  if (!res.ok) return res.response;
  const share = res.value;

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const password = (body as { password?: unknown } | null)?.password;
  if (typeof password !== "string" || !password || password.length > PASSWORD_MAX_LENGTH) {
    return errorResponse("Contrasenya no vàlida", "VALIDATION_ERROR", 400);
  }

  if (!share.passwordHash) {
    // Sense contrasenya: no cal galeta
    return Response.json({ verified: true });
  }

  const ok = await compare(password, share.passwordHash);
  await audit({
    action: ok ? "DRIVE_SHARE_ACCESS" : "DRIVE_SHARE_ACCESS_FAILED",
    resource: "DriveNode", resourceId: share.nodeId,
    details: {
      shareId: share.id, anonymous: true, via: "file-request", step: "verify",
      ...(ok ? {} : { reason: "CONTRASENYA_INCORRECTA" }),
    },
    outcome: ok ? "SUCCESS" : "FAILURE", severity: ok ? "INFO" : "WARN",
    ...reqInfo(req),
  }).catch(() => null);
  if (!ok) return errorResponse("Contrasenya incorrecta", "INVALID_PASSWORD", 401);

  const exp = Date.now() + UPLOAD_GRANT_TTL_MS;
  const grant = signUploadGrant(share.id, passwordFingerprint(share.passwordHash), exp, getFileRequestSecret());
  const out = NextResponse.json({ verified: true, expiresAt: new Date(exp).toISOString() });
  out.cookies.set(UPLOAD_GRANT_COOKIE, grant, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: `/api/share/${encodeURIComponent(share.token)}/upload`,
    maxAge: Math.floor(UPLOAD_GRANT_TTL_MS / 1000),
  });
  out.headers.set("Cache-Control", "no-store");
  return out;
}
