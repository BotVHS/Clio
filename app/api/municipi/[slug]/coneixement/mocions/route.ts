import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { CONEIXEMENT_MAX_BYTES, ConeixementError, crearMocioArxiu, llistarMocionsArxiu } from "@/lib/municipi-coneixement-server";
import { NO_STORE } from "@/lib/municipi-mocions-access";
import { zMocioArxiu } from "@/lib/municipi-mocions-schemas";

export const runtime = "nodejs";

type Params = { params: { slug: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "coneixement", "VIEW");
  if (!perm.ok) return perm.response;
  const sp = req.nextUrl.searchParams;
  try {
    const r = await llistarMocionsArxiu(perm.access.espai.id, {
      q: sp.get("q"), grupId: sp.get("grupId"), presentant: sp.get("presentant"), tema: sp.get("tema"), tipus: sp.get("tipus"),
      resultat: sp.get("resultat"), origen: sp.get("origen"), desde: sp.get("desde"), fins: sp.get("fins"),
    });
    return NextResponse.json(r, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof ConeixementError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    throw e;
  }
}

/** Camps del formulari multipart: text pla, i `acords`, `votacio`, `esmenes`, `posicionsGrups`, `adherits`, `etiquetes` en JSON. */
function campsFormulari(form: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const JSON_CAMPS = new Set(["acords", "votacio", "esmenes", "posicionsGrups", "adherits", "etiquetes"]);
  form.forEach((v, k) => {
    if (k === "file" || typeof v !== "string") return;
    if (JSON_CAMPS.has(k)) {
      try {
        out[k] = JSON.parse(v);
      } catch {
        out[k] = k === "etiquetes" || k === "adherits" ? v.split(",").map((x) => x.trim()).filter(Boolean) : undefined;
      }
    } else if (k === "votacioPerPunts") out[k] = v === "true" || v === "1";
    else out[k] = v.trim() === "" ? null : v;
  });
  return out;
}

/** Afegeix una moció a l'arxiu: fitxer (multipart amb les metadades) o text (JSON). */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "coneixement", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  try {
    if ((req.headers.get("content-type") ?? "").includes("application/json")) {
      const parsed = zMocioArxiu.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return errorResponse("Dades no vàlides: cal com a mínim títol, presentant i text", "VALIDATION_ERROR", 400);
      const m = await crearMocioArxiu({ espaiId, autorId: perm.session.user.id, origen: "APP", input: parsed.data });
      await auditMunicipi(perm, req, {
        action: "MUNICIPI_CONEIXEMENT_MOCIO_CREATE", resource: "MunicipiMocioArxiu", resourceId: m.id,
        details: { origen: "TEXT", resultat: m.resultat, caracters: m.caracters },
      });
      return NextResponse.json(m, { status: 201 });
    }
    if (Number(req.headers.get("content-length") ?? "0") > CONEIXEMENT_MAX_BYTES + 200_000) return errorResponse("El fitxer supera 25 MB", "PAYLOAD_TOO_LARGE", 413);
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!form || !(file instanceof File)) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);
    const camps = campsFormulari(form);
    if (!camps.titol) camps.titol = file.name.replace(/\.(pdf|docx|txt|md)$/i, "").slice(0, 400) || "Moció";
    const parsed = zMocioArxiu.safeParse(camps);
    if (!parsed.success) return errorResponse("Dades no vàlides: cal com a mínim qui presenta la moció", "VALIDATION_ERROR", 400);
    const m = await crearMocioArxiu({ espaiId, autorId: perm.session.user.id, origen: "APP", input: parsed.data, fitxer: { nom: file.name, buffer: Buffer.from(await file.arrayBuffer()) } });
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_CONEIXEMENT_MOCIO_CREATE", resource: "MunicipiMocioArxiu", resourceId: m.id,
      details: { origen: "FITXER", resultat: m.resultat, mida: file.size, mimeType: file.type || null },
    });
    return NextResponse.json(m, { status: 201 });
  } catch (e) {
    if (e instanceof ConeixementError) {
      await auditMunicipi(perm, req, { action: "MUNICIPI_CONEIXEMENT_MOCIO_CREATE", resource: "MunicipiMocioArxiu", details: { motiu: e.message.slice(0, 120) }, outcome: "FAILURE" });
      return errorResponse(e.message, "VALIDATION_ERROR", 400);
    }
    throw e;
  }
}
