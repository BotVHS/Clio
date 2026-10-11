import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireProjecte } from "@/lib/altaveu/acces";
import { detallVersio } from "@/lib/altaveu/versions";

export const dynamic = "force-dynamic";

type Params = { params: { id: string; vid: string } };

/** GET /api/altaveu/projectes/[id]/versions/[vid] (F3) — versió amb l'edició */
export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const v = /^[A-Za-z0-9_-]{1,64}$/.test(params.vid) ? await detallVersio(params.id, params.vid) : null;
  if (!v) return errorResponse("Versió no trobada", "NOT_FOUND", 404);
  return NextResponse.json({ versio: v });
}

/** DELETE /api/altaveu/projectes/[id]/versions/[vid] — elimina una versió */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "EDIT");
  if (!r.ok) return r.response;
  const n = await prisma.videoProjecteVersio.deleteMany({ where: { id: params.vid, projecteId: params.id } });
  if (!n.count) return errorResponse("Versió no trobada", "NOT_FOUND", 404);
  return new Response(null, { status: 204 });
}
