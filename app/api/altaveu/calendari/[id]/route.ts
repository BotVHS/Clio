import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { ID_RE } from "@/lib/altaveu/api";
import { publicacioInputSchema } from "@/lib/altaveu/api-v3";
import { requireAltaveuApi, requireProjecte } from "@/lib/altaveu/acces";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { SELECT_PUBLICACIO, publicacionsResum } from "@/lib/altaveu/colaboracio/calendari";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

const patchSchema = publicacioInputSchema.omit({ projecteId: true }).partial();

/** Entrada + accés d'edició al seu projecte (404 si no el veu). */
async function carrega(id: string) {
  const r0 = await requireAltaveuApi("VIEW");
  if (!r0.ok) return { ok: false as const, response: r0.response };
  const noTrobat = { ok: false as const, response: errorResponse("Entrada no trobada", "NOT_FOUND", 404) };
  if (!ID_RE.test(id)) return noTrobat;
  const p = await prisma.videoPublicacio.findUnique({ where: { id }, select: { id: true, projecteId: true } });
  if (!p) return noTrobat;
  const r = await requireProjecte(p.projecteId, "EDIT");
  if (!r.ok) return { ok: false as const, response: r.response.status === 404 ? noTrobat.response : r.response };
  return { ok: true as const, r, p };
}

/** PATCH /api/altaveu/calendari/[id] — data, xarxa, estat, notes, URL o exportació. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const c = await carrega(params.id);
  if (!c.ok) return c.response;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  if (d.exportId) {
    const ex = await prisma.videoExport.findFirst({ where: { id: d.exportId, projecteId: c.p.projecteId, tipus: "FINAL" }, select: { id: true } });
    if (!ex) return errorResponse("Exportació no trobada", "NOT_FOUND", 404);
  }
  const row = await prisma.videoPublicacio.update({
    where: { id: c.p.id },
    data: {
      ...(d.exportId !== undefined ? { exportId: d.exportId ?? null } : {}),
      ...(d.xarxa !== undefined ? { xarxa: d.xarxa.trim().toLowerCase() } : {}),
      ...(d.dataHora !== undefined ? { dataHora: new Date(d.dataHora) } : {}),
      ...(d.estat !== undefined ? { estat: d.estat } : {}),
      ...(d.notes !== undefined ? { notes: d.notes ?? null } : {}),
      ...(d.url !== undefined ? { url: d.url ?? null } : {}),
    },
    select: SELECT_PUBLICACIO,
  });
  await audit(
    auditAltaveuParams(c.r.session, req, {
      action: "ALTAVEU_PUBLICACIO_UPDATE",
      resource: "VideoPublicacio",
      resourceId: row.id,
      espaiId: c.r.projecte.espaiMunicipalId,
      details: { projecteId: c.p.projecteId, camps: Object.keys(d).join(",") },
    }),
  );
  const [resum] = await publicacionsResum([row]);
  return NextResponse.json({ publicacio: resum });
}

/** DELETE /api/altaveu/calendari/[id] */
export async function DELETE(req: NextRequest, { params }: Params) {
  const c = await carrega(params.id);
  if (!c.ok) return c.response;
  await prisma.videoPublicacio.delete({ where: { id: c.p.id } });
  await audit(
    auditAltaveuParams(c.r.session, req, {
      action: "ALTAVEU_PUBLICACIO_DELETE",
      resource: "VideoPublicacio",
      resourceId: c.p.id,
      espaiId: c.r.projecte.espaiMunicipalId,
      details: { projecteId: c.p.projecteId },
    }),
  );
  return new NextResponse(null, { status: 204 });
}
