import { NextRequest, NextResponse } from "next/server";
import type { Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { potEditarPerTerritori } from "@/lib/organigrama/territori";
import { accesAtlesUsuari, ErrorVincle, esVinculat, estaDesactualitzat, redactaPerUsuari, selectVincle, sincronitzaOrganigrama, vincleResposta } from "@/lib/atles-organigrama-servei";
import { marcaAtles, type DocOrganigrama, type OrganigramaAtlesEstat, type OrganigramaAtlesSincronitzacio } from "@/lib/atles-organigrama";

export const dynamic = "force-dynamic";

type Ctx = { params: { id: string } };

/** GET /api/organigrama/[id]/atles — vincle amb l'Atles i si està desactualitzat. */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama", "VIEW");
  if (!perm.ok) return perm.response;
  const u = perm.session.user;
  const org = await prisma.organigrama.findUnique({ where: { id: params.id }, select: { id: true, territori: true, restringitTerritori: true, ...selectVincle } });
  if (!org) return errorResponse("Organigrama no trobat", "NOT_FOUND", 404);
  const vincle = await vincleResposta(org);
  if (!vincle) return errorResponse("Aquest organigrama no està vinculat a l'Atles", "NOT_FOUND", 404);
  const [acces, editar, territori, desactualitzat] = await Promise.all([
    accesAtlesUsuari(u.id, u.role as Role),
    hasPermission(u.id, u.role, "organigrama", "EDIT"),
    potEditarPerTerritori(u.id, u.role, org),
    estaDesactualitzat(org),
  ]);
  const resposta: OrganigramaAtlesEstat = { ...vincle, desactualitzat, potSincronitzar: editar && territori && acces.organs, potVeureAtles: acces.atles };
  return NextResponse.json(resposta);
}

/**
 * POST /api/organigrama/[id]/atles — «Sincronitza amb l'Atles»: desa l'estat anterior a
 * l'historial de versions, actualitza els nodes de l'Atles i conserva els propis.
 * Body opcional { revisio } (409 si l'organigrama ha canviat).
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama", "EDIT");
  if (!perm.ok) return perm.response;
  const u = perm.session.user;
  const org = await prisma.organigrama.findUnique({ where: { id: params.id }, select: { territori: true, restringitTerritori: true, ...selectVincle } });
  if (!org) return errorResponse("Organigrama no trobat", "NOT_FOUND", 404);
  if (!esVinculat(org)) return errorResponse("Aquest organigrama no està vinculat a l'Atles", "VALIDATION_ERROR", 400);
  if (!(await potEditarPerTerritori(u.id, u.role, org))) return errorResponse("Aquest organigrama només el poden editar els responsables del seu territori", "FORBIDDEN", 403);
  const acces = await accesAtlesUsuari(u.id, u.role as Role);
  if (!acces.organs) return errorResponse("Cal el permís de veure els òrgans de l'Atles per sincronitzar", "FORBIDDEN", 403);
  let revisio: number | undefined;
  try {
    const b = (await req.json().catch(() => ({}))) as { revisio?: unknown };
    if (typeof b.revisio === "number" && Number.isInteger(b.revisio)) revisio = b.revisio;
  } catch {
    /* sense cos */
  }
  try {
    const r = await sincronitzaOrganigrama(params.id, u.id, acces.abast, { revisio });
    if (!r) return errorResponse("Aquest organigrama no està vinculat a l'Atles", "VALIDATION_ERROR", 400);
    await audit({
      userId: u.id,
      userEmail: u.email,
      action: "ORGANIGRAMA_ATLES_SYNC",
      resource: "Organigrama",
      resourceId: params.id,
      details: { abast: org.atlesAbast, ambitId: org.atlesAmbitId, organId: org.atlesOrganId, ...r.resum },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    }).catch(() => null);
    const resposta: OrganigramaAtlesSincronitzacio = { id: params.id, revisio: r.revisio, resum: r.resum };
    return NextResponse.json(resposta);
  } catch (e) {
    if (e instanceof ErrorVincle) return errorResponse(e.message, e.code, e.status);
    throw e;
  }
}

/**
 * DELETE /api/organigrama/[id]/atles — desvincula: l'organigrama es queda els nodes, que
 * passen a ser propis (deixen de sincronitzar-se). Els noms que l'usuari no pot veure
 * s'esborren abans (no es pot "alliberar" una dada emmascarada).
 */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama", "EDIT");
  if (!perm.ok) return perm.response;
  const u = perm.session.user;
  const org = await prisma.organigrama.findUnique({ where: { id: params.id }, select: { dades: true, revisio: true, territori: true, restringitTerritori: true, ...selectVincle } });
  if (!org) return errorResponse("Organigrama no trobat", "NOT_FOUND", 404);
  if (!esVinculat(org)) return NextResponse.json({ ok: true, revisio: org.revisio });
  if (!(await potEditarPerTerritori(u.id, u.role, org))) return errorResponse("Aquest organigrama només el poden editar els responsables del seu territori", "FORBIDDEN", 403);
  const acces = await accesAtlesUsuari(u.id, u.role as Role);
  if (!acces.organs) return errorResponse("Cal el permís de veure els òrgans de l'Atles per desvincular", "FORBIDDEN", 403);
  const doc = redactaPerUsuari(org.dades as unknown as DocOrganigrama, acces);
  const nodes = (doc.nodes ?? []).map((n) => {
    if (!marcaAtles(n)) return n;
    const data = { ...n.data };
    delete data.atles;
    return { ...n, data };
  });
  const edges = (doc.edges ?? []).map((e) => {
    if (!e.data || !("atles" in e.data)) return e;
    const data = { ...e.data };
    delete data.atles;
    return { ...e, data };
  });
  await prisma.organigramaVersio.create({ data: { organigramaId: params.id, nom: "Abans de desvincular de l'Atles", revisio: org.revisio, dades: org.dades as Prisma.InputJsonValue, creatPerId: u.id } });
  const res = await prisma.organigrama.updateMany({
    where: { id: params.id, revisio: org.revisio },
    data: { dades: { ...doc, nodes, edges } as unknown as Prisma.InputJsonValue, revisio: { increment: 1 }, editatPerId: u.id, atlesAbast: null, atlesAmbitId: null, atlesOrganId: null, atlesNivell: null, atlesHash: null, atlesSincronitzatAt: null },
  });
  if (res.count === 0) return errorResponse("Algú altre ha desat l'organigrama mentrestant. Torna-ho a provar.", "CONFLICT", 409);
  await prisma.atlesOrgan.updateMany({ where: { organigramaId: params.id }, data: { organigramaId: null } });
  await audit({
    userId: u.id,
    userEmail: u.email,
    action: "ORGANIGRAMA_ATLES_DESVINCLE",
    resource: "Organigrama",
    resourceId: params.id,
    details: { abast: org.atlesAbast, ambitId: org.atlesAmbitId, organId: org.atlesOrganId },
    outcome: "SUCCESS",
    severity: "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  }).catch(() => null);
  return NextResponse.json({ ok: true, revisio: org.revisio + 1 });
}
