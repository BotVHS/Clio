import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { ADJUNT_MAX_BYTES, MocioError, afegirAdjunt } from "@/lib/municipi-mocions-server";
import { TIPUS_ADJUNT_MOCIO } from "@/lib/municipi-mocions-api";

export const runtime = "nodejs";

const schema = z.object({ nom: z.string().trim().min(1).max(200), text: z.string().min(1).max(400_000), tipus: z.enum(TIPUS_ADJUNT_MOCIO).optional() });

/** Adjunta context a la moció: fitxer (multipart: file, nom?, tipus?) o text enganxat (JSON). */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  try {
    if ((req.headers.get("content-type") ?? "").includes("application/json")) {
      const parsed = schema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
      const a = await afegirAdjunt({ espaiId, mocioId: params.id, autorId: perm.session.user.id, ...parsed.data });
      await auditMunicipi(perm, req, { action: "MUNICIPI_MOCIO_ADJUNT_UPLOAD", resource: "MunicipiMocioAdjunt", resourceId: a.id, details: { mocioId: params.id, origen: "TEXT", caracters: a.caracters } });
      return NextResponse.json(a, { status: 201 });
    }
    if (Number(req.headers.get("content-length") ?? "0") > ADJUNT_MAX_BYTES + 100_000) return errorResponse("El fitxer supera 25 MB", "PAYLOAD_TOO_LARGE", 413);
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);
    const a = await afegirAdjunt({
      espaiId, mocioId: params.id, autorId: perm.session.user.id,
      nom: String(form?.get("nom") ?? "") || file.name, tipus: String(form?.get("tipus") ?? "") || null, buffer: Buffer.from(await file.arrayBuffer()),
    });
    await auditMunicipi(perm, req, { action: "MUNICIPI_MOCIO_ADJUNT_UPLOAD", resource: "MunicipiMocioAdjunt", resourceId: a.id, details: { mocioId: params.id, origen: "FITXER", mida: file.size, mimeType: file.type || null } });
    return NextResponse.json(a, { status: 201 });
  } catch (e) {
    if (e instanceof MocioError) {
      await auditMunicipi(perm, req, { action: "MUNICIPI_MOCIO_ADJUNT_UPLOAD", resource: "MunicipiMocioAdjunt", details: { mocioId: params.id, motiu: e.message.slice(0, 120) }, outcome: "FAILURE" });
      return errorResponse(e.message, "VALIDATION_ERROR", 400);
    }
    throw e;
  }
}
