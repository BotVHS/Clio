import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { potCrear, potEliminarProjecte } from "@/lib/altaveu/acces";
import { auditAltaveuParams, esVisibleMarcaPlantilla } from "@/lib/altaveu/db";
import { MIDA_MAX_DOCUMENT_JSON, desaProjecteImatgeSchema, type DesaProjecteImatgeResponse, type ErrorConflicteImatge } from "@/lib/imatge/api";
import { comprovaReferencies, requireProjecteImatge } from "@/lib/imatge/acces";
import { PROJECTE_IMATGE_DETALL_INCLUDE, desnormalitza, hashDocument, projecteImatgeDetall, sincronitzaRecursosImatge, tessellesQueFalten } from "@/lib/imatge/db";
import { provaDocument } from "@/lib/imatge/model/validacio";
import { validaDocumentRegistres } from "@/lib/imatge/registre/valida";

export const dynamic = "force-dynamic";

/** GET /api/altaveu/imatge/projectes/[id] — detall amb el document (sense píxels) */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const r = await requireProjecteImatge(params.id, "VIEW");
  if (!r.ok) return r.response;
  const row = await prisma.imatgeProjecte.findUnique({ where: { id: params.id }, include: PROJECTE_IMATGE_DETALL_INCLUDE });
  if (!row) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);
  return NextResponse.json(projecteImatgeDetall(row, r.ctx));
}

/**
 * PATCH /api/altaveu/imatge/projectes/[id] — desa el document i/o metadades amb
 * concurrència optimista (`revisio`). Respon les tessel·les que falten al
 * servidor (el client les puja amb PUT …/tesselles/[hash], F1.18).
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await requireProjecteImatge(params.id, "EDIT");
  if (!r.ok) return r.response;
  const { ctx, session, projecte } = r;
  const text = await req.text();
  if (text.length > MIDA_MAX_DOCUMENT_JSON) return errorResponse("Document massa gran", "PAYLOAD_TOO_LARGE", 413);
  let cru: unknown;
  try {
    cru = JSON.parse(text);
  } catch {
    return errorResponse("JSON invàlid", "VALIDATION", 400);
  }
  const parsed = desaProjecteImatgeSchema.safeParse(cru);
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION", 400);
  const b = parsed.data;

  const data: Prisma.ImatgeProjecteUpdateInput = {};
  let avisos: string[] = [];
  let recursIds: string[] | null = null;
  let doc = null;
  if (b.document !== undefined) {
    const p = provaDocument(b.document);
    if (!p.ok) return NextResponse.json({ error: "Document invàlid", code: p.codi ?? "DOCUMENT", errors: p.errors }, { status: 422 });
    doc = p.document;
    const reg = validaDocumentRegistres(doc);
    if (reg.errors.length) return NextResponse.json({ error: "Document invàlid", code: "REGISTRE", errors: reg.errors }, { status: 422 });
    avisos = reg.avisos;
    const refs = await comprovaReferencies(ctx, doc, { id: projecte.id, espaiMunicipalId: projecte.espaiMunicipalId });
    if (!refs.ok) return NextResponse.json({ error: "Referències invàlides", code: refs.codi, detall: refs.detall }, { status: refs.status });
    if (refs.adopta) {
      // Un projecte sense àmbit que passa a fer servir recursos d'un espai l'adopta (com el vídeo)
      if (!potCrear(ctx, refs.espaiMunicipalId)) return errorResponse("No pots fer servir recursos d'aquest espai", "FORBIDDEN", 403);
      data.espaiMunicipal = { connect: { id: refs.espaiMunicipalId! } };
      data.visibilitat = "ESPAI";
    }
    recursIds = refs.recursIds;
    data.document = doc as unknown as Prisma.InputJsonValue;
    data.documentHash = hashDocument(doc);
    Object.assign(data, desnormalitza(doc));
  }
  if (b.titol !== undefined) data.titol = b.titol;
  if (b.descripcio !== undefined) data.descripcio = b.descripcio;
  if (b.marcaId) {
    // Antifiltració: la marca ha de ser visible i sense àmbit o del mateix espai que el projecte
    const m = await prisma.videoMarca.findUnique({ where: { id: b.marcaId }, select: { propietariId: true, espaiMunicipalId: true, global: true } });
    const espai = data.espaiMunicipal ? (data.espaiMunicipal as { connect: { id: string } }).connect.id : projecte.espaiMunicipalId;
    if (!m || !esVisibleMarcaPlantilla(ctx, m)) return errorResponse("Marca no trobada", "NOT_FOUND", 404);
    if (m.espaiMunicipalId && m.espaiMunicipalId !== espai) return NextResponse.json({ error: "La marca és d'un altre espai", code: "AMBIT_INCOMPATIBLE" }, { status: 422 });
    data.marca = { connect: { id: b.marcaId } };
  } else if (b.marcaId === null) data.marca = { disconnect: true };

  const ara = new Date();
  const res = await prisma.$transaction(async (tx) => {
    const n = await tx.imatgeProjecte.updateMany({ where: { id: projecte.id, revisio: b.revisio }, data: { revisio: { increment: 1 }, editorId: ctx.userId, editatAt: ara } });
    if (n.count === 0) return null;
    const p = await tx.imatgeProjecte.update({ where: { id: projecte.id }, data, select: { revisio: true, updatedAt: true, estat: true } });
    if (recursIds) await sincronitzaRecursosImatge(tx, projecte.id, recursIds);
    if (doc && b.versio) await tx.imatgeVersio.create({ data: { projecteId: projecte.id, revisio: p.revisio, document: doc as unknown as Prisma.InputJsonValue, documentHash: data.documentHash as string, nom: b.versio.nom ?? null, automatica: b.versio.automatica ?? false, autorId: ctx.userId } });
    // Un projecte aprovat que canvia torna a esborrany (com el vídeo, G2)
    if (doc && p.estat === "APROVAT") await tx.imatgeProjecte.update({ where: { id: projecte.id }, data: { estat: "ESBORRANY" } });
    return p;
  });
  if (!res) {
    const actual = await prisma.imatgeProjecte.findUnique({ where: { id: projecte.id }, select: { revisio: true, editorId: true, editatAt: true } });
    const cos: ErrorConflicteImatge = { codi: "CONFLICTE", revisio: actual?.revisio ?? 0, editorId: actual?.editorId ?? null, editatAt: actual?.editatAt?.toISOString() ?? null };
    return NextResponse.json({ error: "Algú altre ha desat aquest projecte", ...cos, code: "CONFLICT" }, { status: 409 });
  }
  const falten = doc ? await tessellesQueFalten(projecte.id, doc) : [];
  await audit(auditAltaveuParams(session, req, { action: "ALTAVEU_PROJECTE_UPDATE", resource: "altaveu-imatge", resourceId: projecte.id, espaiId: projecte.espaiMunicipalId })).catch(() => {});
  const body: DesaProjecteImatgeResponse = { revisio: res.revisio, updatedAt: res.updatedAt.toISOString(), falten, avisos };
  return NextResponse.json(body);
}

/** DELETE /api/altaveu/imatge/projectes/[id] — propietari amb edició o `altaveu.eliminar` (les tessel·les òrfenes les recull F1.18) */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await requireProjecteImatge(params.id, "VIEW");
  if (!r.ok) return r.response;
  if (!potEliminarProjecte(r.ctx, r.projecte)) return errorResponse("No pots eliminar aquest projecte", "FORBIDDEN", 403);
  await prisma.imatgeProjecte.delete({ where: { id: r.projecte.id } });
  await audit(auditAltaveuParams(r.session, req, { action: "ALTAVEU_PROJECTE_DELETE", resource: "altaveu-imatge", resourceId: r.projecte.id, espaiId: r.projecte.espaiMunicipalId })).catch(() => {});
  return NextResponse.json({ ok: true });
}
