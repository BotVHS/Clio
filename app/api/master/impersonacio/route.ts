import { NextRequest, NextResponse } from "next/server";
import { auth, unstable_update, oblidaRevalidacio } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { iniciaImpersonacio, tancaImpersonacio } from "@/lib/impersonacio-server";
import { MISSATGES_REBUIG } from "@/lib/impersonacio";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/master/impersonacio  { userId }  → inicia la impersonació (només MASTER)
 * DELETE /api/master/impersonacio            → en surt i torna a ser el MASTER
 *
 * CSRF: el middleware rebutja peticions d'un altre origen (Origin / Sec-Fetch-Site)
 * i, a més, el POST exigeix JSON (un formulari d'un altre lloc no en pot enviar
 * sense preflight CORS). L'estat es desa a la BD (UserSession) i el JWT es
 * refresca al servidor amb unstable_update — vegeu lib/impersonacio.ts.
 */

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) {
    return errorResponse("Cal JSON", "VALIDATION_ERROR", 415);
  }
  const sid = session.user.sessionId;
  if (session.user.impersonador) {
    return errorResponse("Ja estàs impersonant un usuari: surt-ne abans", "FORBIDDEN", 403);
  }
  if (!session.user.master || !sid) {
    await audit({
      userId: session.user.id, userEmail: session.user.email, sessionId: sid ?? null,
      action: "MASTER_IMPERSONACIO_INICI", resource: "User", details: { motiu: "NO_MASTER" },
      outcome: "FAILURE", severity: "CRITICAL", ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return errorResponse("Només un usuari MASTER pot impersonar", "FORBIDDEN", 403);
  }

  const body = await req.json().catch(() => ({}));
  const targetId = typeof body?.userId === "string" ? body.userId.trim() : "";
  if (!targetId || targetId.length > 64) return errorResponse("Falta l'usuari", "VALIDATION_ERROR", 400);

  const r = await iniciaImpersonacio({
    sid,
    realUserId: session.user.id,
    targetId,
    meta: { ipAddress: getClientIp(req), userAgent: getUserAgent(req) },
  });
  if (!r.ok) {
    const status = r.motiu === "DESTI_NO_TROBAT" ? 404 : r.motiu === "NO_MASTER" ? 403 : 400;
    return errorResponse(MISSATGES_REBUIG[r.motiu], r.motiu, status);
  }

  // El JWT adopta la impersonació (trigger "update" → llegeix la BD i reescriu la cookie)
  oblidaRevalidacio(sid);
  await unstable_update({});

  const target = await prisma.user.findUnique({ where: { id: r.target.id }, select: { mcpOnly: true, municipiOnly: true } });
  const redirect = target?.mcpOnly ? "/compte" : target?.municipiOnly ? "/municipi" : "/";
  return NextResponse.json({ ok: true, expiraAt: r.expiraAt, target: r.target, redirect });
}

export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const sid = session.user.sessionId;
  if (!sid) return errorResponse("Sessió no vàlida", "UNAUTHORIZED", 401);

  // L'usuari real és l'impersonador (si n'hi ha) o el de la sessió
  const realUserId = session.user.impersonador?.id ?? session.user.id;
  const realEmail = session.user.impersonador?.email ?? session.user.email;
  const tancada = await tancaImpersonacio({
    sid,
    realUserId,
    realEmail,
    motiu: "SORTIDA",
    meta: { ipAddress: getClientIp(req), userAgent: getUserAgent(req) },
  });

  oblidaRevalidacio(sid);
  await unstable_update({});

  return NextResponse.json({ ok: true, tancada, redirect: "/master" });
}
