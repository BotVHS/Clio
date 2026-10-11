import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { ID_RE } from "@/lib/altaveu/api";
import { comentariPatchSchema } from "@/lib/altaveu/api-v3";
import { requireProjecte } from "@/lib/altaveu/acces";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { potEditarComentari, potEliminarComentari, potResoldreComentari } from "@/lib/altaveu/colaboracio/regles";
import { SELECT_COMENTARI, comentarisResum } from "@/lib/altaveu/colaboracio/servidor";

type Params = { params: { id: string; cid: string } };

export const dynamic = "force-dynamic";

async function carrega(projecteId: string, cid: string) {
  if (!ID_RE.test(cid)) return null;
  return prisma.videoComentari.findFirst({ where: { id: cid, projecteId }, select: SELECT_COMENTARI });
}

/** PATCH …/comentaris/[cid] { text?, resolt? } — editar (autor) i resoldre/reobrir (editors o autor). */
export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const { ctx, session, projecte, nivell } = r;
  const c = await carrega(projecte.id, params.cid);
  if (!c) return errorResponse("Comentari no trobat", "NOT_FOUND", 404);
  const parsed = comentariPatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const data: { text?: string; resolt?: boolean; resoltPerId?: string | null; resoltAt?: Date | null } = {};
  if (d.text !== undefined && d.text !== c.text) {
    if (!potEditarComentari(ctx.userId, c)) return errorResponse("Només l'autor pot editar el comentari", "FORBIDDEN", 403);
    data.text = d.text;
  }
  if (d.resolt !== undefined && d.resolt !== c.resolt) {
    if (!potResoldreComentari(ctx.userId, nivell, c)) return errorResponse("No pots resoldre aquest comentari", "FORBIDDEN", 403);
    data.resolt = d.resolt;
    data.resoltPerId = d.resolt ? ctx.userId : null;
    data.resoltAt = d.resolt ? new Date() : null;
  }
  if (!Object.keys(data).length) {
    const [resum] = await comentarisResum([c], ctx.userId, nivell);
    return NextResponse.json({ comentari: resum });
  }
  const row = await prisma.videoComentari.update({ where: { id: c.id }, data, select: SELECT_COMENTARI });
  await audit(
    auditAltaveuParams(session, req, {
      action: "ALTAVEU_COMENTARI_UPDATE",
      resource: "VideoComentari",
      resourceId: c.id,
      espaiId: projecte.espaiMunicipalId,
      details: { projecteId: projecte.id, text: data.text !== undefined, ...(data.resolt !== undefined ? { resolt: data.resolt } : {}) },
    }),
  );
  const [resum] = await comentarisResum([row], ctx.userId, nivell);
  return NextResponse.json({ comentari: resum });
}

/** DELETE …/comentaris/[cid] — l'autor o un editor del projecte (amb les respostes). */
export async function DELETE(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const { ctx, session, projecte, nivell } = r;
  const c = await carrega(projecte.id, params.cid);
  if (!c) return errorResponse("Comentari no trobat", "NOT_FOUND", 404);
  if (!potEliminarComentari(ctx.userId, nivell, c)) return errorResponse("No pots eliminar aquest comentari", "FORBIDDEN", 403);
  const n = await prisma.videoComentari.deleteMany({ where: { projecteId: projecte.id, OR: [{ id: c.id }, { pareId: c.id }] } });
  await audit(
    auditAltaveuParams(session, req, {
      action: "ALTAVEU_COMENTARI_DELETE",
      resource: "VideoComentari",
      resourceId: c.id,
      espaiId: projecte.espaiMunicipalId,
      details: { projecteId: projecte.id, eliminats: n.count, extern: !c.autorId },
    }),
  );
  return new NextResponse(null, { status: 204 });
}
