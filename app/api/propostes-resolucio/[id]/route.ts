import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { indexPropostaResolucio, removePropostaResolucio } from "@/lib/meilisearch";
import { logger } from "@/lib/logger";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkPermission("propostes-resolucio", "VIEW");
  if (!perm.ok) return perm.response;

  const pr = await prisma.propostaResolucio.findUnique({
    where: { id: params.id },
    include: { autor: { select: { id: true, name: true } } },
  });

  if (!pr) return errorResponse("No trobada", "NOT_FOUND", 404);

  // Germans del mateix grup (si en té), per mostrar l'agrupació al detall
  let grup: { titol: string | null; total: number; membres: Array<{ id: string; titol: string; grupOrdre: number | null; estat: string }> } | null = null;
  if (pr.grupId) {
    const membres = await prisma.propostaResolucio.findMany({
      where: { grupId: pr.grupId },
      orderBy: { grupOrdre: "asc" },
      select: { id: true, titol: true, grupOrdre: true, estat: true },
    });
    grup = { titol: pr.grupTitol, total: membres.length, membres };
  }

  return NextResponse.json({ ...pr, grup });
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkPermission("propostes-resolucio", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const pr = await prisma.propostaResolucio.findUnique({ where: { id: params.id } });
  if (!pr) return errorResponse("No trobada", "NOT_FOUND", 404);

  if (session.user.role !== "ADMIN" && pr.autorId !== session.user.id) {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  try {
    const body = await req.json();
    const updated = await prisma.propostaResolucio.update({
      where: { id: params.id },
      data: {
        ...(body.titol !== undefined && { titol: String(body.titol) }),
        ...(body.numero !== undefined && { numero: body.numero ? String(body.numero) : null }),
        ...(body.data !== undefined && { data: new Date(body.data) }),
        ...(body.legislatura !== undefined && { legislatura: body.legislatura ? String(body.legislatura) : null }),
        ...(body.resum !== undefined && { resum: body.resum ? String(body.resum) : null }),
        ...(body.contingut !== undefined && { contingut: body.contingut ? String(body.contingut) : null }),
        ...(body.tags !== undefined && { tags: Array.isArray(body.tags) ? body.tags : [] }),
        ...(body.temesPrincipals !== undefined && { temesPrincipals: Array.isArray(body.temesPrincipals) ? body.temesPrincipals : [] }),
        ...(body.estat !== undefined && { estat: body.estat }),
      },
    });

    try { await indexPropostaResolucio(updated); } catch (e) { logger.warn({ err: String(e) }, "Meilisearch index failed"); }

    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "PROPOSTA_UPDATE", resource: "PropostaResolucio", resourceId: params.id,
      details: { fields: Object.keys(body) }, outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });

    return NextResponse.json(updated);
  } catch (err) {
    logger.error({ err }, "Error actualitzant proposta");
    return errorResponse("Error actualitzant", "UPDATE_ERROR", 500);
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkPermission("propostes-resolucio.eliminar", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const pr = await prisma.propostaResolucio.findUnique({ where: { id: params.id } });
  if (!pr) return errorResponse("No trobada", "NOT_FOUND", 404);

  if (session.user.role !== "ADMIN" && pr.autorId !== session.user.id) {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  await prisma.propostaResolucio.delete({ where: { id: params.id } });
  try { await removePropostaResolucio(params.id); } catch { /* ignore */ }

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "PROPOSTA_DELETE", resource: "PropostaResolucio", resourceId: params.id,
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return NextResponse.json({ ok: true });
}
