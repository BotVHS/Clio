import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { DOC_MAX_BYTES, PreparacioError } from "@/lib/municipi-preparacio-server";
import { afegirDocumentConclusions } from "@/lib/municipi-conclusions-server";
import { TIPUS_DOCUMENT_CONCLUSIONS, type TipusDocumentConclusions } from "@/lib/municipi-conclusions-api";

export const runtime = "nodejs";

const jsonSchema = z.object({
  tipus: z.enum(TIPUS_DOCUMENT_CONCLUSIONS),
  nom: z.string().trim().min(1).max(200),
  text: z.string().min(1).max(400_000),
});

/** Adjunta material del ple celebrat (multipart: file, tipus, nom?) o un text enganxat (JSON). */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const p = await prisma.municipiPreparacio.findFirst({ where: { id: params.id, espaiId }, select: { id: true } });
  if (!p) return errorResponse("No trobat", "NOT_FOUND", 404);

  try {
    if ((req.headers.get("content-type") ?? "").includes("application/json")) {
      const parsed = jsonSchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
      const d = await afegirDocumentConclusions({ espaiId, preparacioId: p.id, autorId: perm.session.user.id, tipus: parsed.data.tipus, nom: parsed.data.nom, text: parsed.data.text });
      await auditMunicipi(perm, req, {
        action: "MUNICIPI_PREPARACIO_DOCUMENT_UPLOAD", resource: "MunicipiPreparacioDocument", resourceId: d.id,
        details: { preparacioId: p.id, fase: "CONCLUSIONS", tipus: parsed.data.tipus, origen: "TEXT", caracters: parsed.data.text.length },
      });
      return NextResponse.json(d, { status: 201 });
    }
    if (Number(req.headers.get("content-length") ?? "0") > DOC_MAX_BYTES + 100_000) return errorResponse("El fitxer supera 25 MB", "PAYLOAD_TOO_LARGE", 413);
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);
    const tipusRaw = String(form?.get("tipus") ?? "ACTA");
    const tipus = ((TIPUS_DOCUMENT_CONCLUSIONS as readonly string[]).includes(tipusRaw) ? tipusRaw : "ALTRE") as TipusDocumentConclusions;
    const d = await afegirDocumentConclusions({
      espaiId, preparacioId: p.id, autorId: perm.session.user.id, tipus,
      nom: String(form?.get("nom") ?? "") || file.name, buffer: Buffer.from(await file.arrayBuffer()),
    });
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_PREPARACIO_DOCUMENT_UPLOAD", resource: "MunicipiPreparacioDocument", resourceId: d.id,
      details: { preparacioId: p.id, fase: "CONCLUSIONS", tipus, origen: "FITXER", mida: file.size, mimeType: file.type || null },
    });
    return NextResponse.json(d, { status: 201 });
  } catch (e) {
    if (e instanceof PreparacioError) {
      await auditMunicipi(perm, req, {
        action: "MUNICIPI_PREPARACIO_DOCUMENT_UPLOAD", resource: "MunicipiPreparacioDocument",
        details: { preparacioId: p.id, fase: "CONCLUSIONS", motiu: e.message.slice(0, 120) }, outcome: "FAILURE",
      });
      return errorResponse(e.message, "VALIDATION_ERROR", 400);
    }
    throw e;
  }
}
