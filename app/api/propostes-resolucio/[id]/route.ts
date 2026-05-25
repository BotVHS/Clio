import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { indexPropostaResolucio, removePropostaResolucio } from "@/lib/meilisearch";
import { logger } from "@/lib/logger";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const pr = await prisma.propostaResolucio.findUnique({
    where: { id: params.id },
    include: { autor: { select: { id: true, name: true } } },
  });

  if (!pr) return errorResponse("No trobada", "NOT_FOUND", 404);
  return NextResponse.json(pr);
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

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

    return NextResponse.json(updated);
  } catch (err) {
    logger.error({ err }, "Error actualitzant proposta");
    return errorResponse("Error actualitzant", "UPDATE_ERROR", 500);
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const pr = await prisma.propostaResolucio.findUnique({ where: { id: params.id } });
  if (!pr) return errorResponse("No trobada", "NOT_FOUND", 404);

  if (session.user.role !== "ADMIN" && pr.autorId !== session.user.id) {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  await prisma.propostaResolucio.delete({ where: { id: params.id } });
  try { await removePropostaResolucio(params.id); } catch { /* ignore */ }

  return NextResponse.json({ ok: true });
}
