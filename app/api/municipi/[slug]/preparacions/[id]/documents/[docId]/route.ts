import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi, campsCanviats } from "@/lib/municipi-audit";
import { actualitzarDocument, esborrarDocument, fitxerDocument } from "@/lib/municipi-preparacio-server";
import { TIPUS_DOCUMENT_PREPARACIO } from "@/lib/municipi-preparacio-api";

export const runtime = "nodejs";

type Params = { params: { slug: string; id: string; docId: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  const f = await fitxerDocument(perm.access.espai.id, params.id, params.docId).catch(() => null);
  if (!f) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_PREPARACIO_DOCUMENT_DOWNLOAD", resource: "MunicipiPreparacioDocument", resourceId: params.docId,
    details: { preparacioId: params.id, mida: f.buffer.length, mimeType: f.mimeType },
  });
  const ascii = f.nom.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "_") || "document";
  const inline = req.nextUrl.searchParams.get("inline") === "1" && f.mimeType === "application/pdf";
  return new NextResponse(new Uint8Array(f.buffer), {
    headers: {
      "Content-Type": f.mimeType,
      "Content-Length": String(f.buffer.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.nom)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

const schema = z.object({ tipus: z.enum(TIPUS_DOCUMENT_PREPARACIO).optional(), grupId: z.string().max(64).nullable().optional(), nom: z.string().trim().min(1).max(200).optional() });

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  const data = { ...parsed.data };
  if (data.grupId) data.grupId = (await prisma.municipiGrup.findFirst({ where: { id: data.grupId, espaiId }, select: { id: true } }))?.id ?? null;
  const d = await actualitzarDocument(espaiId, params.id, params.docId, data);
  if (!d) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_PREPARACIO_DOCUMENT_UPDATE", resource: "MunicipiPreparacioDocument", resourceId: params.docId,
    details: { preparacioId: params.id, camps: campsCanviats(parsed.data), ...(parsed.data.tipus && { tipus: parsed.data.tipus }) },
  });
  return NextResponse.json(d);
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  if (!(await esborrarDocument(perm.access.espai.id, params.id, params.docId))) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_PREPARACIO_DOCUMENT_DELETE", resource: "MunicipiPreparacioDocument", resourceId: params.docId,
    details: { preparacioId: params.id }, severity: "WARN",
  });
  return NextResponse.json({ ok: true });
}
