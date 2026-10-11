import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireAltaveuApi, requireRecurs } from "@/lib/altaveu/acces";
import { estatPlans, llancaDeteccioPlans } from "@/lib/altaveu/preparacio/plans";

export const dynamic = "force-dynamic";

type Params = { params: { id: string } };

/** GET /api/altaveu/recursos/[id]/plans[?projecte=] — C12: canvis de pla (temps del recurs) i si n'hi ha una detecció en curs. */
export async function GET(req: NextRequest, { params }: Params) {
  const g = await requireRecurs(params.id, "VIEW", { projecteId: req.nextUrl.searchParams.get("projecte") });
  if (!g.ok) return g.response;
  const r = await prisma.videoRecurs.findUniqueOrThrow({ where: { id: params.id }, select: { plans: true } });
  return NextResponse.json({ plans: Array.isArray(r.plans) ? (r.plans as number[]).filter((x) => typeof x === "number") : [], ...estatPlans(params.id) });
}

const schema = z.object({ sensibilitat: z.number().finite().min(0).max(1).default(0.5), separacioMin: z.number().finite().min(0.2).max(10).default(1) });

/**
 * POST /api/altaveu/recursos/[id]/plans[?projecte=] { sensibilitat } — C12:
 * torna a detectar els canvis de pla (ffmpeg scdet/select, CPU, en segon pla).
 * Respon 202; el client consulta GET fins que `enCurs` és fals.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const e = await requireAltaveuApi("EDIT");
  if (!e.ok) return e.response;
  const g = await requireRecurs(params.id, "VIEW", { projecteId: req.nextUrl.searchParams.get("projecte") });
  if (!g.ok) return g.response;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const ok = await llancaDeteccioPlans(params.id, parsed.data.sensibilitat, parsed.data.separacioMin);
  if (!ok) return errorResponse("Aquest mitjà no té vídeo preparat", "CONFLICT", 409);
  return NextResponse.json({ enCurs: true }, { status: 202 });
}
