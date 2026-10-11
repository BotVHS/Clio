import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { filtreRecursosVisibles, requireAltaveuApi } from "@/lib/altaveu/acces";
import { carpetaResum, filtreCarpetesVisibles, potEditarCarpeta } from "@/lib/altaveu/mitjans/carpetes";

export const dynamic = "force-dynamic";

type Params = { params: { id: string } };

async function carpeta(id: string, ctx: Parameters<typeof filtreCarpetesVisibles>[0]) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  return prisma.videoCarpeta.findFirst({ where: { AND: [filtreCarpetesVisibles(ctx), { id }] }, include: { _count: { select: { recursos: true } } } });
}

const schema = z.object({
  nom: z.string().trim().min(1).max(80).optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable().optional(),
  pareId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).nullable().optional(),
  /** afegeix o treu mitjans (ids de VideoRecurs visibles) */
  afegeix: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)).max(200).optional(),
  treu: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)).max(200).optional(),
});

/** PATCH /api/altaveu/carpetes/[id] — reanomena, mou, canvia el color o afegeix/treu mitjans (F7) */
export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const c = await carpeta(params.id, r.ctx);
  if (!c) return errorResponse("Carpeta no trobada", "NOT_FOUND", 404);
  if (!potEditarCarpeta(r.ctx, c)) return errorResponse("No pots editar aquesta carpeta", "FORBIDDEN", 403);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  if (d.pareId) {
    if (d.pareId === c.id) return errorResponse("Una carpeta no pot ser dins d'ella mateixa", "VALIDATION_ERROR", 400);
    // Evita cicles: el pare nou no pot ser un descendent
    let actual: string | null = d.pareId;
    for (let i = 0; actual && i < 50; i++) {
      if (actual === c.id) return errorResponse("No es pot moure dins d'una subcarpeta seva", "VALIDATION_ERROR", 400);
      actual = (await prisma.videoCarpeta.findUnique({ where: { id: actual }, select: { pareId: true } }))?.pareId ?? null;
    }
  }
  if (d.afegeix?.length) {
    const vis = await prisma.videoRecurs.findMany({ where: { AND: [filtreRecursosVisibles(r.ctx), { id: { in: d.afegeix } }] }, select: { id: true } });
    await prisma.videoCarpetaRecurs.createMany({ data: vis.map((x) => ({ carpetaId: c.id, recursId: x.id })), skipDuplicates: true });
  }
  if (d.treu?.length) await prisma.videoCarpetaRecurs.deleteMany({ where: { carpetaId: c.id, recursId: { in: d.treu } } });
  const row = await prisma.videoCarpeta.update({
    where: { id: c.id },
    data: { ...(d.nom ? { nom: d.nom } : {}), ...(d.color !== undefined ? { color: d.color } : {}), ...(d.pareId !== undefined && c.tipus === "CARPETA" ? { pareId: d.pareId } : {}) },
    include: { _count: { select: { recursos: true } } },
  });
  return NextResponse.json({ carpeta: carpetaResum(row, r.ctx) });
}

/** DELETE /api/altaveu/carpetes/[id] — elimina la carpeta (no els mitjans); les subcarpetes pugen un nivell */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const c = await carpeta(params.id, r.ctx);
  if (!c) return errorResponse("Carpeta no trobada", "NOT_FOUND", 404);
  if (!potEditarCarpeta(r.ctx, c)) return errorResponse("No pots eliminar aquesta carpeta", "FORBIDDEN", 403);
  await prisma.$transaction([prisma.videoCarpeta.updateMany({ where: { pareId: c.id }, data: { pareId: c.pareId } }), prisma.videoCarpeta.delete({ where: { id: c.id } })]);
  return new Response(null, { status: 204 });
}
