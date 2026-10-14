import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { canMunicipi, currentMunicipiUser, requireMunicipiApi, type MunicipiAccess } from "@/lib/municipi-access";
import { hasPermission } from "@/lib/permissions";
import { cercaMunicipis, resolMunicipi, resolMunicipiPerNom, type MunicipiResolt } from "@/lib/territori-catalunya";
import { idMunicipi } from "@/lib/atles-ambits";
import { invalidaAtles } from "@/lib/atles-dades";
import { potVincularEspai, textMunicipiDeEspai, type AtlesMunicipiOpcio, type AtlesVincleEstat } from "@/lib/atles-espai";

export const dynamic = "force-dynamic";

type Ctx = { params: { slug: string } };

const potVincular = (a: MunicipiAccess) => a.clioAdmin || canMunicipi(a, "atles.vincle", "EDIT");

async function opcions(ms: MunicipiResolt[], espaiId: string): Promise<AtlesMunicipiOpcio[]> {
  if (!ms.length) return [];
  const ocupats = new Set(
    (await prisma.espaiMunicipal.findMany({ where: { municipiIne: { in: ms.map((m) => m.ine) }, id: { not: espaiId } }, select: { municipiIne: true } })).map((e) => e.municipiIne)
  );
  return ms.map((m) => ({ ine: m.ine, nom: m.nom, comarca: m.comarcaNom, poblacio: m.poblacio, ocupat: ocupats.has(m.ine) }));
}

/**
 * GET /api/municipi/[slug]/atles/vincle?q= — estat del vincle de l'espai amb l'Atles,
 * propostes a partir del nom de l'espai i cerca de municipis oficials (nom o INE).
 */
export async function GET(req: NextRequest, { params }: Ctx) {
  const r = await requireMunicipiApi(params.slug, [["atles", "VIEW"], ["atles.vincle", "EDIT"], ["permisos", "EDIT"]]);
  if (!r.ok) return r.response;
  const { access, session } = r;
  const espai = access.espai;
  const m = espai.municipiIne ? resolMunicipi(espai.municipiIne) : null;
  const user = await currentMunicipiUser(session);
  const [atlesGlobal, adminAtlesGlobal] = user.municipiOnly
    ? [false, false]
    : await Promise.all([
        hasPermission(user.id, user.role, "atles", "VIEW").catch(() => false),
        hasPermission(user.id, user.role, "atles.configuracio", "EDIT").catch(() => false),
      ]);
  // Mateixa regla que el PUT (potVincularEspai): el que s'ofereix aquí no acaba en 403
  const permisVincle = canMunicipi(access, "atles.vincle", "EDIT");
  const vincleLliure = access.clioAdmin || adminAtlesGlobal;
  const resolucioNom = resolMunicipiPerNom(textMunicipiDeEspai(espai.nom));
  const proposta = resolucioNom.municipi?.ine ?? null;
  const regla = { clioAdmin: access.clioAdmin, adminAtlesGlobal, permisVincle, actual: espai.municipiIne ?? null, proposta };
  let propostes: AtlesMunicipiOpcio[] = [];
  if (!m && potVincular(access)) {
    const ms = vincleLliure
      ? resolucioNom.municipi
        ? [resolucioNom.municipi]
        : resolucioNom.resolucio.candidats.slice(0, 5).map((c) => resolMunicipi(c.ine)).filter((x): x is MunicipiResolt => !!x)
      : resolucioNom.municipi && potVincularEspai(regla, resolucioNom.municipi.ine)
        ? [resolucioNom.municipi]
        : [];
    propostes = await opcions(ms, espai.id);
  }
  const q = req.nextUrl.searchParams.get("q")?.trim().slice(0, 80);
  const resposta: AtlesVincleEstat = {
    vinculat: m ? { ine: m.ine, nom: m.nom, comarca: m.comarcaNom, vegueria: m.vegueriaNom, poblacio: m.poblacio, ambitId: idMunicipi(m.ine) } : null,
    potVincular: !m && potVincular(access) && (vincleLliure || propostes.length > 0),
    permisVincle: potVincular(access),
    potDesvincular: !!m && potVincular(access),
    vincleLliure: potVincular(access) && vincleLliure,
    potRevincular: vincleLliure || (permisVincle && !!proposta),
    potVeure: canMunicipi(access, "atles", "VIEW"),
    potEditar: canMunicipi(access, "atles", "EDIT"),
    atlesGlobal,
    propostes,
    ...(q && potVincular(access) && vincleLliure ? { resultats: await opcions(cercaMunicipis(q, 12), espai.id) } : {}),
  };
  return NextResponse.json(resposta);
}

const putSchema = z.object({ ine: z.string().regex(/^\d{5}$/, "Codi INE no vàlid") });

/** PUT /api/municipi/[slug]/atles/vincle — vincula l'espai amb un municipi oficial (per INE). */
export async function PUT(req: NextRequest, { params }: Ctx) {
  const r = await requireMunicipiApi(params.slug, [["atles.vincle", "EDIT"], ["permisos", "EDIT"]], "EDIT");
  if (!r.ok) return r.response;
  const { access, session } = r;
  if (!potVincular(access)) return errorResponse("No tens permís per vincular l'espai amb l'Atles", "FORBIDDEN", 403);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos de la petició invàlid", "VALIDATION_ERROR", 400);
  }
  const p = putSchema.safeParse(body);
  if (!p.success) return zodErrorResponse(p.error);
  const m = resolMunicipi(p.data.ine);
  if (!m || m.ine !== p.data.ine) return errorResponse("Aquest codi INE no correspon a cap municipi de Catalunya", "VALIDATION_ERROR", 400);
  const anterior = access.espai.municipiIne;
  if (anterior === m.ine) return NextResponse.json({ ok: true, ine: m.ine });
  // El vincle dona accés a les dades del partit del municipi: un membre de l'espai no pot triar-ne un altre
  const user = await currentMunicipiUser(session);
  const adminAtlesGlobal = !user.municipiOnly && (await hasPermission(user.id, user.role, "atles.configuracio", "EDIT").catch(() => false));
  const proposta = resolMunicipiPerNom(textMunicipiDeEspai(access.espai.nom)).municipi?.ine ?? null;
  if (!potVincularEspai({ clioAdmin: access.clioAdmin, adminAtlesGlobal, permisVincle: canMunicipi(access, "atles.vincle", "EDIT"), actual: anterior, proposta }, m.ine)) {
    return errorResponse("Només un administrador de Clio o de l'Atles pot vincular aquest espai amb un altre municipi", "FORBIDDEN", 403);
  }
  const ocupat = await prisma.espaiMunicipal.findFirst({ where: { municipiIne: m.ine, id: { not: access.espai.id } }, select: { id: true } });
  if (ocupat) return errorResponse(`${m.nom} ja està vinculat a un altre espai municipal. Un municipi de l'Atles només es pot vincular a un espai.`, "JA_VINCULAT", 409);
  try {
    await prisma.espaiMunicipal.update({ where: { id: access.espai.id }, data: { municipiIne: m.ine } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return errorResponse(`${m.nom} ja està vinculat a un altre espai municipal.`, "JA_VINCULAT", 409);
    }
    throw e;
  }
  invalidaAtles();
  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "MUNICIPI_ATLES_VINCLE",
    resource: "EspaiMunicipal",
    resourceId: access.espai.id,
    espaiId: access.espai.id,
    details: { espaiId: access.espai.id, ine: m.ine, municipi: m.nom, anterior: anterior ?? null },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  }).catch(() => null);
  return NextResponse.json({ ok: true, ine: m.ine });
}

/** DELETE /api/municipi/[slug]/atles/vincle — desvincula l'espai de l'Atles (no esborra cap dada de l'Atles). */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const r = await requireMunicipiApi(params.slug, [["atles.vincle", "EDIT"], ["permisos", "EDIT"]], "EDIT");
  if (!r.ok) return r.response;
  const { access, session } = r;
  if (!potVincular(access)) return errorResponse("No tens permís per desvincular l'espai de l'Atles", "FORBIDDEN", 403);
  const anterior = access.espai.municipiIne;
  if (!anterior) return NextResponse.json({ ok: true });
  await prisma.espaiMunicipal.update({ where: { id: access.espai.id }, data: { municipiIne: null } });
  invalidaAtles();
  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "MUNICIPI_ATLES_DESVINCLE",
    resource: "EspaiMunicipal",
    resourceId: access.espai.id,
    espaiId: access.espai.id,
    details: { espaiId: access.espai.id, ine: anterior, municipi: resolMunicipi(anterior)?.nom ?? null },
    outcome: "SUCCESS",
    severity: "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  }).catch(() => null);
  return NextResponse.json({ ok: true });
}
