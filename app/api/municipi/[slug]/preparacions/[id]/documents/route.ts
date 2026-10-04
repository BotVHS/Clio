import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { afegirDocument, DOC_MAX_BYTES, PreparacioError } from "@/lib/municipi-preparacio-server";
import { TIPUS_DOCUMENT_PREPARACIO, type TipusDocumentPreparacio } from "@/lib/municipi-preparacio-api";

export const runtime = "nodejs";

const jsonSchema = z.object({
  tipus: z.enum(TIPUS_DOCUMENT_PREPARACIO),
  nom: z.string().trim().min(1).max(200),
  text: z.string().min(1).max(400_000),
  grupId: z.string().max(64).nullable().optional(),
});

/** Adjunta un document (multipart: file, tipus, grupId?) o un text enganxat (JSON). */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const p = await prisma.municipiPreparacio.findFirst({ where: { id: params.id, espaiId }, select: { id: true } });
  if (!p) return errorResponse("No trobat", "NOT_FOUND", 404);

  const grupValid = async (g: string | null | undefined) =>
    g ? ((await prisma.municipiGrup.findFirst({ where: { id: g, espaiId }, select: { id: true } }))?.id ?? null) : null;

  try {
    if ((req.headers.get("content-type") ?? "").includes("application/json")) {
      const parsed = jsonSchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
      const d = await afegirDocument({ espaiId, preparacioId: p.id, autorId: perm.session.user.id, tipus: parsed.data.tipus, grupId: await grupValid(parsed.data.grupId), nom: parsed.data.nom, text: parsed.data.text });
      await auditMunicipi(perm, req, {
        action: "MUNICIPI_PREPARACIO_DOCUMENT_UPLOAD", resource: "MunicipiPreparacioDocument", resourceId: d.id,
        details: { preparacioId: p.id, tipus: parsed.data.tipus, origen: "TEXT", caracters: parsed.data.text.length },
      });
      return NextResponse.json(d, { status: 201 });
    }
    if (Number(req.headers.get("content-length") ?? "0") > DOC_MAX_BYTES + 100_000) return errorResponse("El fitxer supera 25 MB", "PAYLOAD_TOO_LARGE", 413);
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);
    const tipusRaw = String(form?.get("tipus") ?? "MOCIO");
    const tipus = ((TIPUS_DOCUMENT_PREPARACIO as readonly string[]).includes(tipusRaw) ? tipusRaw : "ALTRE") as TipusDocumentPreparacio;
    const d = await afegirDocument({
      espaiId, preparacioId: p.id, autorId: perm.session.user.id, tipus, grupId: await grupValid(String(form?.get("grupId") ?? "") || null),
      nom: String(form?.get("nom") ?? "") || file.name, buffer: Buffer.from(await file.arrayBuffer()),
    });
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_PREPARACIO_DOCUMENT_UPLOAD", resource: "MunicipiPreparacioDocument", resourceId: d.id,
      details: { preparacioId: p.id, tipus, origen: "FITXER", mida: file.size, mimeType: file.type || null },
    });
    return NextResponse.json(d, { status: 201 });
  } catch (e) {
    if (e instanceof PreparacioError) {
      await auditMunicipi(perm, req, {
        action: "MUNICIPI_PREPARACIO_DOCUMENT_UPLOAD", resource: "MunicipiPreparacioDocument",
        details: { preparacioId: p.id, motiu: e.message.slice(0, 120) }, outcome: "FAILURE",
      });
      return errorResponse(e.message, "VALIDATION_ERROR", 400);
    }
    throw e;
  }
}
