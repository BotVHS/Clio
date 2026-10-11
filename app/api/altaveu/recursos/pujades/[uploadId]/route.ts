import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import type { PujadaTrosResponse } from "@/lib/altaveu/api";
import { respostaErrorFont } from "@/lib/altaveu/fonts";
import { avortaPujada, escriuTros } from "@/lib/altaveu/preparacio/pujades";

export const dynamic = "force-dynamic";

type Params = { params: { uploadId: string } };

/** PUT /api/altaveu/recursos/pujades/[uploadId]?offset= — tros binari (≤ midaTros) → { rebut }. */
export async function PUT(req: NextRequest, { params }: Params) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const offset = Number(req.nextUrl.searchParams.get("offset"));
  if (!Number.isInteger(offset) || offset < 0) return errorResponse("Offset no vàlid", "VALIDATION_ERROR", 400);
  if (!req.body) return errorResponse("Tros buit", "VALIDATION_ERROR", 400);
  try {
    const rebut = await escriuTros(params.uploadId, r.ctx.userId, offset, req.body);
    return NextResponse.json({ rebut } satisfies PujadaTrosResponse);
  } catch (err) {
    const resp = respostaErrorFont(err);
    if (resp) return resp;
    throw err;
  }
}

/** DELETE /api/altaveu/recursos/pujades/[uploadId] — avorta la pujada. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const ok = await avortaPujada(params.uploadId, r.ctx.userId).catch(() => false);
  return ok ? new Response(null, { status: 204 }) : errorResponse("Pujada no trobada", "NOT_FOUND", 404);
}
