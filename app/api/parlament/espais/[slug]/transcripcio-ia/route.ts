import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { encuaLot, resumEspai } from "@/lib/parlament-transcripcio-ia";

type Params = { params: { slug: string } };

/**
 * Transcripció amb IA dels vídeos sense torns del Canal — accions en bloc
 * (Configuració → Sincronització). GET: resum (pendents, en curs, fets, errors,
 * hores d'àudio, candidats). POST { max? }: encua els millors candidats (Ple,
 * òrgans prioritaris, del més nou al més antic) dins del límit d'hores diàries.
 */
export async function GET(_req: Request, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "sincronitzacio.veure");
  if (!perm.ok) return perm.response;
  return NextResponse.json(await resumEspai(perm.access.espai.id));
}

const postSchema = z.object({ max: z.number().int().min(1).max(100).optional() });

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "sincronitzacio.executar");
  if (!perm.ok) return perm.response;
  const parsed = postSchema.safeParse((await req.json().catch(() => ({}))) ?? {});
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const estat = await resumEspai(perm.access.espai.id);
  if (!estat.disponible) return errorResponse(estat.motiu ?? "La transcripció amb IA no està configurada", "VALIDATION_ERROR", 409);
  const r = await encuaLot(perm.access.espai.id, { max: parsed.data.max ?? 20, disparadaPer: perm.session.user.id, diesEspera: 1, origen: "MANUAL" });
  await auditParlament(perm, req, { action: "PARLAMENT_TRANSCRIPCIO_IA_RUN", resource: "ParlamentTranscripcioIa", details: { font: "transcripcio-ia", lot: true, ...r } });
  return NextResponse.json({ ok: true, ...r }, { status: 202 });
}
