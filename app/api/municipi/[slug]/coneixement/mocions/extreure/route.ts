import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { CONEIXEMENT_MAX_BYTES, ConeixementError, extreureMetadadesMocio, textDeFitxer } from "@/lib/municipi-coneixement-server";

export const runtime = "nodejs";
export const maxDuration = 300;

const schema = z.object({ text: z.string().trim().min(20).max(600_000) });

/** Proposa les metadades d'una moció (fitxer o text) amb IA. No desa res. */
export async function POST(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "coneixement", "EDIT");
  if (!perm.ok) return perm.response;
  let text: string;
  try {
    if ((req.headers.get("content-type") ?? "").includes("application/json")) {
      const parsed = schema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return errorResponse("Cal el text de la moció", "VALIDATION_ERROR", 400);
      text = parsed.data.text;
    } else {
      if (Number(req.headers.get("content-length") ?? "0") > CONEIXEMENT_MAX_BYTES + 100_000) return errorResponse("El fitxer supera 25 MB", "PAYLOAD_TOO_LARGE", 413);
      const form = await req.formData().catch(() => null);
      const file = form?.get("file");
      if (!(file instanceof File)) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);
      text = await textDeFitxer({ nom: file.name, buffer: Buffer.from(await file.arrayBuffer()) });
    }
  } catch (e) {
    if (e instanceof ConeixementError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    logger.warn({ err: e instanceof Error ? e.message : String(e) }, "[coneixement] no s'ha pogut llegir el fitxer");
    return errorResponse("No s'ha pogut llegir el fitxer", "VALIDATION_ERROR", 400);
  }
  if (!text.trim()) return errorResponse("El fitxer no té text extraïble (potser és un PDF escanejat)", "VALIDATION_ERROR", 400);
  const r = await extreureMetadadesMocio(perm.access.espai.id, text);
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_CONEIXEMENT_MOCIO_EXTRACT", resource: "MunicipiMocioArxiu",
    details: { metode: r.metode, caracters: text.length },
  });
  return NextResponse.json(r);
}
