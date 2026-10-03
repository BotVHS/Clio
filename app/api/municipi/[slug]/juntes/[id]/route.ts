import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { encuarJuntes, esborrarJunta, obtenirJunta } from "@/lib/municipi-juntes-server";

type Params = { params: { slug: string; id: string } };

/** GET → JuntaDetall */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "juntes", "VIEW");
  if (!perm.ok) return perm.response;
  const j = await obtenirJunta(perm.access.espai.id, params.id);
  if (!j) return errorResponse("No trobada", "NOT_FOUND", 404);
  return NextResponse.json(j, { headers: { "Cache-Control": "private, no-store" } });
}

/** POST { accio: "analitzar" } → torna a encuar l'anàlisi IA de la sessió */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "juntes", "EDIT");
  if (!perm.ok) return perm.response;
  const body = (await req.json().catch(() => null)) as { accio?: string } | null;
  if (body?.accio !== "analitzar") return errorResponse("Acció no vàlida", "VALIDATION_ERROR", 400);
  const j = await obtenirJunta(perm.access.espai.id, params.id);
  if (!j) return errorResponse("No trobada", "NOT_FOUND", 404);
  const encuats = await encuarJuntes(perm.access.espai.id, [j.id]);
  if (!encuats) return errorResponse("No hi ha cap model d'IA configurat per a aquest municipi", "VALIDATION_ERROR", 400);
  return NextResponse.json({ encuats });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "juntes.eliminar", "EDIT");
  if (!perm.ok) return perm.response;
  const ok = await esborrarJunta(perm.access.espai.id, params.id);
  if (!ok) return errorResponse("No trobada", "NOT_FOUND", 404);
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_JUNTA_DELETE", resource: "MunicipiJunta", resourceId: params.id,
    details: { espaiId: perm.access.espai.id }, outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
