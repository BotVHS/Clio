import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { afegirDesDeConeixement } from "@/lib/municipi-preparacio-server";

export const runtime = "nodejs";

const ids = z.array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)).max(100);
const schema = z
  .object({ textIds: ids.optional(), mocioArxiuIds: ids.optional() })
  .refine((d) => (d.textIds?.length ?? 0) + (d.mocioArxiuIds?.length ?? 0) > 0, "Cap element triat");

/** Afegeix com a documents del projecte textos i mocions de l'arxiu de la Base de Coneixement del municipi. */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  if (!canMunicipi(perm.access, "coneixement", "VIEW")) return errorResponse("No tens accés a la Base de Coneixement del municipi", "FORBIDDEN", 403);
  const espaiId = perm.access.espai.id;
  const p = await prisma.municipiPreparacio.findFirst({ where: { id: params.id, espaiId }, select: { id: true } });
  if (!p) return errorResponse("No trobat", "NOT_FOUND", 404);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);

  const r = await afegirDesDeConeixement({ espaiId, preparacioId: p.id, autorId: perm.session.user.id, ...parsed.data });
  for (const d of r.documents) {
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_PREPARACIO_DOCUMENT_UPLOAD", resource: "MunicipiPreparacioDocument", resourceId: d.id,
      details: { preparacioId: p.id, tipus: d.tipus, origen: "CONEIXEMENT", caracters: d.caracters },
    });
  }
  return NextResponse.json(r, { status: 201 });
}
