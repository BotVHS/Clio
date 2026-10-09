import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { accesCorpusSessio } from "@/lib/municipi-preparacio-access";
import { MocioError, crearMocio, llistarMocions, obtenirConfig, obtenirMocio } from "@/lib/municipi-mocions-server";
import { NO_STORE } from "@/lib/municipi-mocions-access";
import { zMocioCrear } from "@/lib/municipi-mocions-schemas";

type Params = { params: { slug: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  const sp = req.nextUrl.searchParams;
  const espaiId = perm.access.espai.id;
  const [items, config] = await Promise.all([llistarMocions(espaiId, { preparacioId: sp.get("preparacioId"), estat: sp.get("estat") }), obtenirConfig(espaiId)]);
  return NextResponse.json({ items, config }, { headers: NO_STORE });
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = zMocioCrear.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  try {
    const id = await crearMocio({ espaiId, autorId: perm.session.user.id, origen: "APP", input: parsed.data });
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_MOCIO_CREATE", resource: "MunicipiMocio", resourceId: id,
      details: { tipus: parsed.data.tipus ?? "ORDINARIA", preparacioId: parsed.data.preparacioId ?? null, desDeArxiu: !!parsed.data.desDeMocioArxiuId },
    });
    const acces = await accesCorpusSessio(perm.session);
    return NextResponse.json(await obtenirMocio(espaiId, id, { potCorpus: acces.intervencions || acces.coneixement }), { status: 201 });
  } catch (e) {
    if (e instanceof MocioError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    throw e;
  }
}
