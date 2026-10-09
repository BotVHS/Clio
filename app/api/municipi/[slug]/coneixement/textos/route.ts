import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { CONEIXEMENT_MAX_BYTES, ConeixementError, crearText, llistarTextos } from "@/lib/municipi-coneixement-server";
import { TIPUS_TEXT_CONEIXEMENT, normalitzaEtiquetes, type TipusTextConeixement } from "@/lib/municipi-coneixement-api";
import { NO_STORE } from "@/lib/municipi-mocions-access";
import { zTextConeixement } from "@/lib/municipi-mocions-schemas";

export const runtime = "nodejs";

type Params = { params: { slug: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "coneixement", "VIEW");
  if (!perm.ok) return perm.response;
  const sp = req.nextUrl.searchParams;
  const r = await llistarTextos(perm.access.espai.id, { q: sp.get("q"), tipus: sp.get("tipus"), tema: sp.get("tema"), etiqueta: sp.get("etiqueta") });
  return NextResponse.json(r, { headers: NO_STORE });
}


/** Afegeix un text: fitxer (multipart) o text enganxat (JSON). */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "coneixement", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  try {
    if ((req.headers.get("content-type") ?? "").includes("application/json")) {
      const parsed = zTextConeixement.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
      const t = await crearText({ espaiId, autorId: perm.session.user.id, origen: "APP", input: parsed.data });
      await auditMunicipi(perm, req, {
        action: "MUNICIPI_CONEIXEMENT_TEXT_CREATE", resource: "MunicipiConeixementText", resourceId: t.id,
        details: { tipus: t.tipus, origen: "TEXT", caracters: t.caracters },
      });
      return NextResponse.json(t, { status: 201 });
    }
    if (Number(req.headers.get("content-length") ?? "0") > CONEIXEMENT_MAX_BYTES + 100_000) return errorResponse("El fitxer supera 25 MB", "PAYLOAD_TOO_LARGE", 413);
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);
    const camp = (k: string) => {
      const v = form?.get(k);
      return typeof v === "string" && v.trim() ? v.trim() : null;
    };
    const tipusRaw = camp("tipus") ?? "ALTRE";
    const t = await crearText({
      espaiId,
      autorId: perm.session.user.id,
      origen: "APP",
      input: {
        titol: camp("titol") ?? "",
        tipus: ((TIPUS_TEXT_CONEIXEMENT as readonly string[]).includes(tipusRaw) ? tipusRaw : "ALTRE") as TipusTextConeixement,
        tema: camp("tema"),
        etiquetes: normalitzaEtiquetes(camp("etiquetes") ?? ""),
        descripcio: camp("descripcio"),
        font: camp("font"),
        data: camp("data"),
      },
      fitxer: { nom: file.name, buffer: Buffer.from(await file.arrayBuffer()) },
    });
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_CONEIXEMENT_TEXT_CREATE", resource: "MunicipiConeixementText", resourceId: t.id,
      details: { tipus: t.tipus, origen: "FITXER", mida: file.size, mimeType: file.type || null },
    });
    return NextResponse.json(t, { status: 201 });
  } catch (e) {
    if (e instanceof ConeixementError) {
      await auditMunicipi(perm, req, { action: "MUNICIPI_CONEIXEMENT_TEXT_CREATE", resource: "MunicipiConeixementText", details: { motiu: e.message.slice(0, 120) }, outcome: "FAILURE" });
      return errorResponse(e.message, "VALIDATION_ERROR", 400);
    }
    throw e;
  }
}
