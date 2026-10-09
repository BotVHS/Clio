import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi, campsCanviats } from "@/lib/municipi-audit";
import { ConeixementError, actualitzarText, esborrarText, obtenirText } from "@/lib/municipi-coneixement-server";
import { NO_STORE } from "@/lib/municipi-mocions-access";
import { zTextConeixement } from "@/lib/municipi-mocions-schemas";

type Params = { params: { slug: string; id: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "coneixement", "VIEW");
  if (!perm.ok) return perm.response;
  const t = await obtenirText(perm.access.espai.id, params.id);
  if (!t) return errorResponse("No trobat", "NOT_FOUND", 404);
  return NextResponse.json(t, { headers: NO_STORE });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "coneixement", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = zTextConeixement.partial().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  try {
    const t = await actualitzarText(perm.access.espai.id, params.id, parsed.data);
    if (!t) return errorResponse("No trobat", "NOT_FOUND", 404);
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_CONEIXEMENT_TEXT_UPDATE", resource: "MunicipiConeixementText", resourceId: t.id,
      details: { camps: campsCanviats(parsed.data) },
    });
    return NextResponse.json(t);
  } catch (e) {
    if (e instanceof ConeixementError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    throw e;
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "coneixement", "EDIT");
  if (!perm.ok) return perm.response;
  if (!(await esborrarText(perm.access.espai.id, params.id))) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, { action: "MUNICIPI_CONEIXEMENT_TEXT_DELETE", resource: "MunicipiConeixementText", resourceId: params.id, severity: "WARN" });
  return NextResponse.json({ ok: true });
}
