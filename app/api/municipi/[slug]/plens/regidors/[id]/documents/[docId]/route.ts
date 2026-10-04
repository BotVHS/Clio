import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { esborrarFitxerDocument, llegirFitxerDocument } from "@/lib/municipi-plens-documents";
import { esAdminFitxa } from "@/lib/municipi-regidor-fitxa-server";

export const runtime = "nodejs";

type Params = { params: { slug: string; id: string; docId: string } };

function nomDescarrega(nom: string): string {
  const ascii = nom.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "_") || "document";
  return `filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nom)}`;
}

/** Descarrega el fitxer original (?inline=1 per obrir un PDF al navegador). */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  const doc = await prisma.municipiRegidorDocument.findFirst({
    where: { id: params.docId, regidorId: params.id, espaiId: perm.access.espai.id },
    select: { nom: true, mimeType: true, path: true },
  });
  if (!doc) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!doc.path) return errorResponse("Aquest document és un enllaç, no té fitxer", "NOT_FOUND", 404);
  let buffer: Buffer;
  try {
    buffer = await llegirFitxerDocument(doc.path);
  } catch {
    return errorResponse("El fitxer ja no és disponible", "NOT_FOUND", 404);
  }
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_REGIDOR_DOCUMENT_DOWNLOAD", resource: "MunicipiRegidorDocument", resourceId: params.docId,
    details: { regidorId: params.id, mida: buffer.length, mimeType: doc.mimeType },
  });
  const mime = doc.mimeType ?? "application/octet-stream";
  const inline = req.nextUrl.searchParams.get("inline") === "1" && mime === "application/pdf";
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": mime,
      "Content-Length": String(buffer.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; ${nomDescarrega(doc.nom)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

/** Esborra el document i el fitxer (només administradors). */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  if (!esAdminFitxa(perm.access)) return errorResponse("Només els administradors poden esborrar documents", "FORBIDDEN", 403);
  const doc = await prisma.municipiRegidorDocument.findFirst({
    where: { id: params.docId, regidorId: params.id, espaiId: perm.access.espai.id },
    select: { id: true, path: true, nom: true, tipus: true },
  });
  if (!doc) return errorResponse("No trobat", "NOT_FOUND", 404);
  await prisma.municipiRegidorDocument.delete({ where: { id: doc.id } });
  if (doc.path) await esborrarFitxerDocument(doc.path);
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_REGIDOR_DOCUMENT_DELETE", resource: "MunicipiRegidorDocument", resourceId: doc.id,
    details: { espaiId: perm.access.espai.id, regidorId: params.id, nom: doc.nom, tipus: doc.tipus },
    outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
