import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi, canvisConfig } from "@/lib/municipi-audit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { esTipusDocument } from "@/lib/municipi-plens";
import { DOCUMENT_SELECT, serialitzarDocument } from "@/lib/municipi-plens-db";
import { esborrarFitxerDocument, llegirFitxerDocument } from "@/lib/municipi-plens-documents";

export const runtime = "nodejs";

type Params = { params: { slug: string; id: string; docId: string } };

function nomDescarrega(nom: string): string {
  const ascii = nom.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "_") || "document";
  return `filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nom)}`;
}

/** Descarrega el fitxer original (?inline=1 per obrir-lo al navegador). */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;

  const doc = await prisma.municipiPleDocument.findFirst({
    where: { id: params.docId, pleId: params.id, espaiId: perm.access.espai.id },
    select: { nom: true, mimeType: true, path: true },
  });
  if (!doc) return errorResponse("No trobat", "NOT_FOUND", 404);

  let buffer: Buffer;
  try {
    buffer = await llegirFitxerDocument(doc.path);
  } catch {
    return errorResponse("El fitxer ja no és disponible", "NOT_FOUND", 404);
  }
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_PLE_DOCUMENT_DOWNLOAD", resource: "MunicipiPleDocument", resourceId: params.docId,
    details: { pleId: params.id, mida: buffer.length, mimeType: doc.mimeType },
  });
  const inline = req.nextUrl.searchParams.get("inline") === "1" && doc.mimeType === "application/pdf";
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Length": String(buffer.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; ${nomDescarrega(doc.nom)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

/** Canvia el tipus del document ({ tipus }). */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;
  const body = (await req.json().catch(() => null)) as { tipus?: unknown } | null;
  if (!esTipusDocument(body?.tipus)) return errorResponse("Tipus de document no vàlid", "VALIDATION_ERROR", 400);

  const doc = await prisma.municipiPleDocument.findFirst({
    where: { id: params.docId, pleId: params.id, espaiId: perm.access.espai.id },
    select: { id: true },
  });
  if (!doc) return errorResponse("No trobat", "NOT_FOUND", 404);
  const abans = await prisma.municipiPleDocument.findUnique({ where: { id: doc.id }, select: { tipus: true } });
  const updated = await prisma.municipiPleDocument.update({ where: { id: doc.id }, data: { tipus: body.tipus }, select: DOCUMENT_SELECT });
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_PLE_DOCUMENT_UPDATE", resource: "MunicipiPleDocument", resourceId: doc.id,
    details: { pleId: params.id, canvis: canvisConfig(abans, { tipus: body.tipus }, ["tipus"]) },
  });
  return NextResponse.json(serialitzarDocument(updated));
}

/** Esborra el document (només amb permís d'esborrar plens). */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens.eliminar", "EDIT");
  if (!perm.ok) return perm.response;

  const doc = await prisma.municipiPleDocument.findFirst({
    where: { id: params.docId, pleId: params.id, espaiId: perm.access.espai.id },
    select: { id: true, path: true, nom: true, tipus: true },
  });
  if (!doc) return errorResponse("No trobat", "NOT_FOUND", 404);
  await prisma.municipiPleDocument.delete({ where: { id: doc.id } });
  await esborrarFitxerDocument(doc.path);

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_PLE_DOCUMENT_DELETE", resource: "MunicipiPleDocument", resourceId: doc.id,
    details: { espaiId: perm.access.espai.id, pleId: params.id, nom: doc.nom, tipus: doc.tipus },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
