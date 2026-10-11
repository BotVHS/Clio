import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { requireAltaveuApi, requireRecurs } from "@/lib/altaveu/acces";
import type { CorreccioResum } from "@/lib/altaveu/api";
import { auditAltaveuParams } from "@/lib/altaveu/db";

export const dynamic = "force-dynamic";

type Params = { params: { id: string } };

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const correccio = z.object({
  id,
  recursId: id,
  inici: z.number().finite().min(0),
  fi: z.number().finite().min(0),
  original: z.string().max(2000),
  corregit: z.string().trim().min(1).max(2000),
  estat: z.enum(["local", "proposada", "acceptada", "rebutjada"]),
  propostaId: id.nullable().optional(),
});
const schema = z.object({ projecteId: id.nullable().optional(), correccions: z.array(correccio).min(1).max(500) });

type Fila = { id: string; recursId: string; estat: string; correccions: unknown; createdAt: Date };

function resum(f: Fila): CorreccioResum {
  return { id: f.id, recursId: f.recursId, estat: (["PROPOSADA", "ACCEPTADA", "REBUTJADA"].includes(f.estat) ? f.estat : "PROPOSADA") as CorreccioResum["estat"], n: Array.isArray(f.correccions) ? f.correccions.length : 0, createdAt: f.createdAt.toISOString() };
}

/** GET /api/altaveu/recursos/[id]/correccions[?projecte=] — A4: propostes de correcció d'aquest recurs. */
export async function GET(req: NextRequest, { params }: Params) {
  const g = await requireRecurs(params.id, "VIEW", { projecteId: req.nextUrl.searchParams.get("projecte") });
  if (!g.ok) return g.response;
  const files = await prisma.videoCorreccioTranscripcio.findMany({ where: { recursId: params.id }, orderBy: { createdAt: "desc" }, take: 100 });
  return NextResponse.json({ propostes: files.map(resum) });
}

/**
 * POST /api/altaveu/recursos/[id]/correccions — A4: proposa al ple les
 * correccions fetes als subtítols. Les revisa qui té permís d'edició de plens
 * de l'espai (PATCH /api/altaveu/correccions/[id]).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const e = await requireAltaveuApi("EDIT");
  if (!e.ok) return e.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const g = await requireRecurs(params.id, "VIEW", { projecteId: parsed.data.projecteId ?? null });
  if (!g.ok) return g.response;
  const correccions = parsed.data.correccions.filter((c) => c.recursId === params.id && c.corregit.trim() !== c.original.trim());
  if (!correccions.length) return errorResponse("No hi ha cap correcció per proposar", "VALIDATION_ERROR", 400);
  const r = await prisma.videoRecurs.findUniqueOrThrow({ where: { id: params.id }, select: { origenTipus: true, origenRef: true, pleId: true, sessioVideoId: true, espaiMunicipalId: true } });
  if (r.origenTipus !== "PLE_MUNICIPAL" && r.origenTipus !== "PLE_PARLAMENT") return errorResponse("Només es poden proposar correccions de plens", "CONFLICT", 409);
  const projecteId = parsed.data.projecteId && (await prisma.videoProjecte.findUnique({ where: { id: parsed.data.projecteId }, select: { id: true } })) ? parsed.data.projecteId : null;
  const fila = await prisma.videoCorreccioTranscripcio.create({
    data: {
      recursId: params.id,
      projecteId,
      origenTipus: r.origenTipus,
      origenRef: r.pleId ?? r.sessioVideoId ?? r.origenRef,
      correccions: correccions.map((c) => ({ ...c, estat: "proposada" })),
      estat: "PROPOSADA",
      autorId: g.ctx.userId,
    },
  });
  await audit(
    auditAltaveuParams(g.session, req, { action: "ALTAVEU_RECURS_ACCIO", resource: "VideoRecurs", resourceId: params.id, espaiId: r.espaiMunicipalId, details: { accio: "proposa-correccions", propostaId: fila.id, n: correccions.length } }),
  ).catch(() => null);
  return NextResponse.json({ proposta: resum(fila) }, { status: 201 });
}
