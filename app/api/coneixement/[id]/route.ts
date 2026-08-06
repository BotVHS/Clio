import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { deleteFile } from "@/lib/drive-storage";
import type { TipusDocumentConeixement } from "@prisma/client";

const TIPUS_VALIDS: TipusDocumentConeixement[] = ["PROGRAMA_ELECTORAL", "PROGRAMA_MARC", "NOTA_PREMSA", "ALTRE"];

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkPermission("coneixement", "VIEW");
  if (!perm.ok) return perm.response;

  const doc = await prisma.documentConeixement.findUnique({
    where: { id: params.id },
    select: {
      id: true, nom: true, fitxerNom: true, tipus: true, mimetype: true, mida: true,
      contingut: true, tags: true, temesPrincipals: true,
      processatEstat: true, processatAt: true, processatError: true, embeddingAt: true,
      createdAt: true, updatedAt: true,
      autor: { select: { id: true, name: true } },
    },
  });
  if (!doc) return errorResponse("No trobat", "NOT_FOUND", 404);

  return NextResponse.json({ ...doc, mida: doc.mida.toString() });
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkPermission("coneixement", "EDIT");
  if (!perm.ok) return perm.response;

  const doc = await prisma.documentConeixement.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!doc) return errorResponse("No trobat", "NOT_FOUND", 404);

  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if (typeof body.nom === "string" && body.nom.trim()) data.nom = body.nom.trim().slice(0, 200);
  if (TIPUS_VALIDS.includes(body.tipus)) data.tipus = body.tipus;
  if (Array.isArray(body.tags)) data.tags = body.tags.map(String);
  if (Array.isArray(body.temesPrincipals)) data.temesPrincipals = body.temesPrincipals.map(String);

  const updated = await prisma.documentConeixement.update({ where: { id: params.id }, data });

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "CONEIXEMENT_DOCUMENT_UPDATE",
    resource: "DocumentConeixement",
    resourceId: params.id,
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  return NextResponse.json({ ...updated, mida: updated.mida.toString() });
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const perm = await checkPermission("coneixement.eliminar", "EDIT");
  if (!perm.ok) return perm.response;

  const doc = await prisma.documentConeixement.findUnique({ where: { id: params.id }, select: { rutaFisica: true } });
  if (!doc) return errorResponse("No trobat", "NOT_FOUND", 404);

  await prisma.documentConeixement.delete({ where: { id: params.id } });
  await deleteFile(doc.rutaFisica);

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "CONEIXEMENT_DOCUMENT_DELETE",
    resource: "DocumentConeixement",
    resourceId: params.id,
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
    outcome: "SUCCESS",
    severity: "WARN",
  }).catch(() => null);

  return NextResponse.json({ ok: true });
}
