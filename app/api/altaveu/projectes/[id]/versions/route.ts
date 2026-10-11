import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireProjecte } from "@/lib/altaveu/acces";
import { SELECT_VERSIO, creaVersio, resumsVersions } from "@/lib/altaveu/versions";

export const dynamic = "force-dynamic";

type Params = { params: { id: string } };

/** GET /api/altaveu/projectes/[id]/versions (F3) — versions, la més nova primer */
export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const files = await prisma.videoProjecteVersio.findMany({ where: { projecteId: params.id }, select: SELECT_VERSIO, orderBy: { createdAt: "desc" }, take: 200 });
  return NextResponse.json({ versions: await resumsVersions(files) });
}

const schema = z.object({
  nom: z.string().trim().max(120).nullable().optional(),
  automatica: z.boolean().default(false),
  /** revisió que el client creu desada: si no coincideix, 409 (desa abans) */
  revisio: z.number().int().min(0).optional(),
});

/** POST /api/altaveu/projectes/[id]/versions — desa una versió (manual amb nom o automàtica) de l'edició desada */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  if (parsed.data.revisio != null) {
    const p = await prisma.videoProjecte.findUnique({ where: { id: params.id }, select: { revisio: true } });
    if (p && p.revisio !== parsed.data.revisio) return errorResponse("L'edició ha canviat: desa-la abans", "CONFLICT", 409);
  }
  const f = await creaVersio(params.id, r.ctx.userId, { nom: parsed.data.nom, automatica: parsed.data.automatica });
  if (!f) return NextResponse.json({ versio: null }, { status: 200 });
  const [versio] = await resumsVersions([f]);
  return NextResponse.json({ versio }, { status: 201 });
}
