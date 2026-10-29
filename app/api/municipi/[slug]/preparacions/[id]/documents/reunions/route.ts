import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { afegirReunionsAPreparacio } from "@/lib/municipi-preparacio-reunions";

export const runtime = "nodejs";

const schema = z.object({
  reunioIds: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)).min(1).max(30),
  /** Incloure les contradiccions i els perfils (cal «reunions.confidencial») */
  confidencial: z.boolean().optional(),
});

/** Afegeix reunions (resum de la fitxa i de les conclusions o l'anàlisi prèvia) com a documents del projecte. */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  if (!canMunicipi(perm.access, "reunions", "VIEW")) return errorResponse("No tens accés a les reunions del municipi", "FORBIDDEN", 403);
  const espaiId = perm.access.espai.id;
  const p = await prisma.municipiPreparacio.findFirst({ where: { id: params.id, espaiId }, select: { id: true } });
  if (!p) return errorResponse("No trobat", "NOT_FOUND", 404);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  if (parsed.data.confidencial && !canMunicipi(perm.access, "reunions.confidencial", "VIEW")) {
    return errorResponse("No tens permís per veure les contradiccions i els perfils de les reunions", "FORBIDDEN", 403);
  }

  const r = await afegirReunionsAPreparacio({ access: perm.access, userId: perm.session.user.id, preparacioId: p.id, reunioIds: parsed.data.reunioIds, confidencial: parsed.data.confidencial });
  for (const d of r.documents) {
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_PREPARACIO_DOCUMENT_UPLOAD", resource: "MunicipiPreparacioDocument", resourceId: d.id,
      details: { preparacioId: p.id, tipus: d.tipus, origen: "REUNIO", caracters: d.caracters },
    });
  }
  if (r.documents.length) {
    await auditMunicipi(perm, req, {
      action: "MUNICIPI_REUNIO_EXPORT", resource: "MunicipiPreparacio", resourceId: p.id,
      details: { preparacioId: p.id, reunions: r.documents.length, confidencials: r.confidencials, origen: "APP" },
      severity: r.confidencials ? "WARN" : "INFO",
    });
  }
  return NextResponse.json(r, { status: 201 });
}
