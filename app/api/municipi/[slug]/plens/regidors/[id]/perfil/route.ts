import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import type { PerfilsResponse } from "@/lib/municipi-regidor-perfil";
import { potAnalitzarPerfil, potVeurePerfil } from "@/lib/municipi-regidor-fitxa-server";
import { preferenciaIaEspai } from "@/lib/municipi-ia-config";
import { llancarPerfil, llistarPerfils, perfilDisponible, perfilEnCurs, serialitzarPerfil } from "@/lib/municipi-regidor-perfil-server";

export const runtime = "nodejs";

type Params = { params: { slug: string; id: string } };

/** Anàlisis llançades per usuari i hora */
const MAX_PER_HORA = 6;

/**
 * Historial d'anàlisis de personalitat (més recent primer). Requereix el
 * permís `plens.personalitat` (VIEW) o ser administrador.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  if (!potVeurePerfil(perm.access)) {
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_REGIDOR_PERFIL_VIEW", resource: "MunicipiRegidor", resourceId: params.id,
      details: { reason: "PERMISSION" }, outcome: "FAILURE",
    });
    return errorResponse("El teu rol no permet veure l'anàlisi de personalitat", "FORBIDDEN", 403);
  }
  const espaiId = perm.access.espai.id;
  if (!(await prisma.municipiRegidor.count({ where: { id: params.id, espaiId } }))) return errorResponse("No trobat", "NOT_FOUND", 404);
  const { disponible, model } = perfilDisponible(await preferenciaIaEspai(espaiId, "PERFILS"));
  const body: PerfilsResponse = { perfils: await llistarPerfils(espaiId, params.id), potAnalitzar: potAnalitzarPerfil(perm.access), disponible, model };
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_REGIDOR_PERFIL_VIEW", resource: "MunicipiRegidor", resourceId: params.id,
    details: { perfils: body.perfils.length },
  });
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}

/** Llança una anàlisi nova en segon pla (només administradors). */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  if (!potAnalitzarPerfil(perm.access)) {
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_REGIDOR_PERFIL_IA", resource: "MunicipiRegidor", resourceId: params.id,
      details: { reason: "PERMISSION" }, outcome: "FAILURE",
    });
    return errorResponse("Només els administradors poden llançar l'anàlisi de personalitat", "FORBIDDEN", 403);
  }
  const espaiId = perm.access.espai.id;
  const regidor = await prisma.municipiRegidor.findFirst({ where: { id: params.id, espaiId }, select: { id: true, nom: true } });
  if (!regidor) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!perfilDisponible(await preferenciaIaEspai(espaiId, "PERFILS")).disponible) return errorResponse("No hi ha cap model d'IA configurat", "SERVICE_UNAVAILABLE", 503);
  if (await perfilEnCurs(regidor.id)) return errorResponse("Ja hi ha una anàlisi en curs per a aquest regidor", "CONFLICT", 409);
  const rl = checkRateLimit(`regidor-perfil:${perm.session.user.id}`, MAX_PER_HORA, 60 * 60_000);
  if (!rl.allowed) {
    const min = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 60_000));
    return errorResponse(`Has arribat al límit d'anàlisis per hora. Torna-ho a provar d'aquí a ${min} min.`, "RATE_LIMITED", 429);
  }
  const row = await llancarPerfil({ espaiId, regidorId: regidor.id, autorId: perm.session.user.id });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_REGIDOR_PERFIL_IA", resource: "MunicipiRegidorPerfil", resourceId: row.id,
    details: { espaiId, regidorId: regidor.id, nom: regidor.nom }, outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(serialitzarPerfil(row, new Map([[perm.session.user.id, perm.session.user.name ?? ""]])), { status: 202 });
}
