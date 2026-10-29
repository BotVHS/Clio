import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { CONEIXEMENT_MAX_BYTES, ConeixementError, adjuntarFitxerText, fitxerText } from "@/lib/municipi-coneixement-server";
import { respostaFitxer } from "@/lib/municipi-mocions-access";

export const runtime = "nodejs";

/** Descarrega el fitxer original (Content-Disposition a respostaFitxer). */
export async function GET(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "coneixement", "VIEW");
  if (!perm.ok) return perm.response;
  const f = await fitxerText(perm.access.espai.id, params.id).catch(() => null);
  if (!f) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_CONEIXEMENT_TEXT_DOWNLOAD", resource: "MunicipiConeixementText", resourceId: params.id,
    details: { mida: f.buffer.length, mimeType: f.mimeType },
  });
  return respostaFitxer(req, f);
}

/**
 * Adjunta (o substitueix) el fitxer original d'un text existent. multipart:
 * `fitxer` i, opcionalment, `substituirText=1` (torna a extreure el text del fitxer).
 */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "coneixement", "EDIT");
  if (!perm.ok) return perm.response;
  const form = await req.formData().catch(() => null);
  const f = form?.get("fitxer");
  if (!f || typeof f === "string") return errorResponse("Cal adjuntar un fitxer", "VALIDATION_ERROR", 400);
  if (f.size > CONEIXEMENT_MAX_BYTES) return errorResponse("El fitxer supera 25 MB", "VALIDATION_ERROR", 400);
  try {
    const r = await adjuntarFitxerText(perm.access.espai.id, params.id, { nom: f.name, buffer: Buffer.from(await f.arrayBuffer()) }, { substituirText: form?.get("substituirText") === "1" });
    if (!r) return errorResponse("No trobat", "NOT_FOUND", 404);
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_CONEIXEMENT_TEXT_UPDATE", resource: "MunicipiConeixementText", resourceId: params.id,
      details: { accio: "adjuntar-original", mida: r.mida, substituit: r.substituit, textSubstituit: r.textSubstituit },
    });
    return NextResponse.json(r, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ConeixementError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    throw e;
  }
}
