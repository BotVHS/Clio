import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { potCrear, requireAltaveuApi } from "@/lib/altaveu/acces";
import type { IniciarPujadaResponse } from "@/lib/altaveu/api";
import { espaiPerSlug } from "@/lib/altaveu/db";
import { comprovaQuota, respostaErrorFont } from "@/lib/altaveu/fonts";
import { iniciarPujada } from "@/lib/altaveu/preparacio/pujades";

export const dynamic = "force-dynamic";

const schema = z.object({
  nom: z.string().trim().min(1).max(200),
  mida: z.number().int().positive(),
  mime: z.string().trim().max(120).default(""),
  sha256: z.string().regex(/^[0-9a-f]{64}$/i).optional(),
  rol: z.literal("GRAVACIO").optional(),
  espaiSlug: z.string().regex(/^[a-z0-9-]{1,80}$/).optional(),
});

/** POST /api/altaveu/recursos/pujades — inicia una pujada per trossos → { uploadId, midaTros }. */
export async function POST(req: NextRequest) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const espaiId = d.espaiSlug ? espaiPerSlug(r.ctx, d.espaiSlug) : null;
  if (d.espaiSlug && !espaiId) return errorResponse("Espai no trobat", "NOT_FOUND", 404);
  if (!potCrear(r.ctx, espaiId)) return errorResponse("No tens permís per pujar fitxers a Altaveu", "FORBIDDEN", 403);
  try {
    await comprovaQuota(r.ctx.userId, espaiId);
    const res = await iniciarPujada({ userId: r.ctx.userId, nom: d.nom, mime: d.mime, mida: d.mida, sha256: d.sha256, rol: d.rol ?? null, espaiId });
    return NextResponse.json(res satisfies IniciarPujadaResponse, { status: 201 });
  } catch (err) {
    const resp = respostaErrorFont(err);
    if (resp) return resp;
    throw err;
  }
}
