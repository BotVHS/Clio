import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { DOCUMENT_MAX_BYTES, esTipusDocument } from "@/lib/municipi-plens";
import { serialitzarDocument } from "@/lib/municipi-plens-db";
import { DocumentError, desarDocument } from "@/lib/municipi-plens-documents";

export const runtime = "nodejs";
export const maxDuration = 180;

type Params = { params: { slug: string; id: string } };

/** Màxim de documents per ple */
const MAX_DOCUMENTS = 20;

/** Adjunta un document (acta, ordre del dia...) a un ple. multipart: fitxer + tipus. */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const ple = await prisma.municipiPle.findFirst({
    where: { id: params.id, espaiId },
    select: { id: true, _count: { select: { documents: true } } },
  });
  if (!ple) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (ple._count.documents >= MAX_DOCUMENTS) return errorResponse(`Màxim ${MAX_DOCUMENTS} documents per ple`, "VALIDATION_ERROR", 400);

  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > DOCUMENT_MAX_BYTES + 1024 * 1024) return errorResponse("El fitxer és massa gran", "VALIDATION_ERROR", 413);

  const form = await req.formData().catch(() => null);
  const fitxer = form?.get("fitxer");
  if (!form || !(fitxer instanceof File)) return errorResponse("Falta el fitxer", "VALIDATION_ERROR", 400);
  const tipus = form.get("tipus") ?? "ACTA";
  if (!esTipusDocument(tipus)) return errorResponse("Tipus de document no vàlid", "VALIDATION_ERROR", 400);

  try {
    const doc = await desarDocument({
      espaiId,
      pleId: ple.id,
      autorId: perm.session.user.id,
      tipus,
      nom: fitxer.name,
      buffer: Buffer.from(await fitxer.arrayBuffer()),
    });
    await audit({
      userId: perm.session.user.id, userEmail: perm.session.user.email,
      action: "MUNICIPI_PLE_DOCUMENT_UPLOAD", resource: "MunicipiPleDocument", resourceId: doc.id,
      details: { espaiId, pleId: ple.id, tipus, nom: doc.nom, mida: doc.mida, caracters: doc.caracters },
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return NextResponse.json(serialitzarDocument(doc), { status: 201 });
  } catch (e) {
    if (e instanceof DocumentError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    logger.error({ err: e, pleId: ple.id }, "[plens] error desant document");
    return errorResponse("No s'ha pogut desar el document", "INTERNAL_ERROR", 500);
  }
}
