import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { preferenciesEditorSchema } from "@/lib/altaveu/api";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import { preferenciesBibliotecaSchema } from "@/lib/altaveu/biblioteca/preferencies";

export const dynamic = "force-dynamic";

const schema = preferenciesEditorSchema.extend({ biblioteca: preferenciesBibliotecaSchema.default({ favorits: [], recents: [] }) });

function llegeix(raw: unknown) {
  const r = schema.safeParse(raw ?? {});
  return r.success ? r.data : schema.parse({});
}

/**
 * GET /api/altaveu/preferencies (F4, F13, biblioteca) — preferències de l'editor
 * de l'usuari: dreceres personalitzades, espais de treball, mode rendiment i
 * favorits/recents de la biblioteca.
 */
export async function GET() {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const row = await prisma.videoPreferencies.findUnique({ where: { userId: r.ctx.userId } });
  return NextResponse.json({ preferencies: llegeix(row?.dades) });
}

/** PUT /api/altaveu/preferencies — desa (parcial: les claus absents es conserven) */
export async function PUT(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  if (JSON.stringify(body).length > 64_000) return errorResponse("Preferències massa grans", "VALIDATION_ERROR", 400);
  const row = await prisma.videoPreferencies.findUnique({ where: { userId: r.ctx.userId } });
  const parsed = schema.safeParse({ ...llegeix(row?.dades), ...body });
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const dades = parsed.data as unknown as Prisma.InputJsonValue;
  await prisma.videoPreferencies.upsert({ where: { userId: r.ctx.userId }, create: { userId: r.ctx.userId, dades }, update: { dades } });
  return NextResponse.json({ preferencies: parsed.data });
}
