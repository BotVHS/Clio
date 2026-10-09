import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi, campsCanviats } from "@/lib/municipi-audit";
import { accesCorpusSessio } from "@/lib/municipi-preparacio-access";
import { MocioError, actualitzarMocio, esborrarMocio, obtenirMocio } from "@/lib/municipi-mocions-server";
import { NO_STORE } from "@/lib/municipi-mocions-access";
import { zMocioPatch } from "@/lib/municipi-mocions-schemas";

type Params = { params: { slug: string; id: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  const acces = await accesCorpusSessio(perm.session);
  const m = await obtenirMocio(perm.access.espai.id, params.id, { potCorpus: acces.intervencions || acces.coneixement });
  if (!m) return errorResponse("No trobat", "NOT_FOUND", 404);
  return NextResponse.json(m, { headers: NO_STORE });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = zMocioPatch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  try {
    const r = await actualitzarMocio(espaiId, params.id, parsed.data, { autorId: perm.session.user.id, origen: "MANUAL" });
    if (!r) return errorResponse("No trobat", "NOT_FOUND", 404);
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_MOCIO_UPDATE", resource: "MunicipiMocio", resourceId: params.id,
      details: { camps: campsCanviats(parsed.data), novaVersio: r.novaVersio, ...(parsed.data.estat ? { estat: parsed.data.estat } : {}) },
    });
    const acces = await accesCorpusSessio(perm.session);
    return NextResponse.json(await obtenirMocio(espaiId, params.id, { potCorpus: acces.intervencions || acces.coneixement }));
  } catch (e) {
    if (e instanceof MocioError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    throw e;
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  if (!(await esborrarMocio(perm.access.espai.id, params.id))) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, { action: "MUNICIPI_MOCIO_DELETE", resource: "MunicipiMocio", resourceId: params.id, severity: "WARN" });
  return NextResponse.json({ ok: true });
}
