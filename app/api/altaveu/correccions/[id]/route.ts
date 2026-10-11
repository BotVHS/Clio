import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { requireMunicipiApi } from "@/lib/municipi-access";
import type { SegmentContext } from "@/lib/altaveu/base";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import type { CorreccioTranscripcio } from "@/lib/altaveu/edicio";
import { aplicaCorreccioASegments } from "@/lib/altaveu/text/correccions";

export const dynamic = "force-dynamic";

type Params = { params: { id: string } };

const schema = z.object({ estat: z.enum(["ACCEPTADA", "REBUTJADA"]) });

/**
 * PATCH /api/altaveu/correccions/[id] { estat } — A4: revisió d'una proposta
 * per qui té permís d'edició de plens de l'espai del recurs. Si s'accepta,
 * s'aplica a la transcripció del recurs d'Altaveu (VideoRecurs.transcripcio);
 * la transcripció del ple d'origen no es toca des d'aquí.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Estat no vàlid", "VALIDATION_ERROR", 400);
  const fila = /^[A-Za-z0-9_-]{1,64}$/.test(params.id) ? await prisma.videoCorreccioTranscripcio.findUnique({ where: { id: params.id } }) : null;
  if (!fila) return errorResponse("No trobat", "NOT_FOUND", 404);
  const recurs = await prisma.videoRecurs.findUnique({ where: { id: fila.recursId }, select: { id: true, transcripcio: true, espaiMunicipal: { select: { id: true, slug: true } } } });
  if (!recurs?.espaiMunicipal) return errorResponse("No trobat", "NOT_FOUND", 404);
  const g = await requireMunicipiApi(recurs.espaiMunicipal.slug, "plens", "EDIT");
  if (!g.ok) return g.response;
  if (fila.estat !== "PROPOSADA") return errorResponse("Aquesta proposta ja s'ha revisat", "CONFLICT", 409);
  const estat = parsed.data.estat;
  let aplicades = 0;
  await prisma.$transaction(async (tx) => {
    if (estat === "ACCEPTADA" && recurs.transcripcio) {
      const raw = recurs.transcripcio as unknown;
      let segments = (Array.isArray(raw) ? raw : ((raw as { segments?: unknown[] }).segments ?? [])) as SegmentContext[];
      for (const c of (Array.isArray(fila.correccions) ? fila.correccions : []) as unknown as CorreccioTranscripcio[]) {
        const r = aplicaCorreccioASegments(segments, c);
        if (r.aplicada) aplicades++;
        segments = r.segments;
      }
      if (aplicades) await tx.videoRecurs.update({ where: { id: recurs.id }, data: { transcripcio: (Array.isArray(raw) ? segments : { ...(raw as object), segments }) as unknown as Prisma.InputJsonValue } });
    }
    await tx.videoCorreccioTranscripcio.update({ where: { id: fila.id }, data: { estat, revisatPer: g.session.user.id, revisatAt: new Date() } });
  });
  await audit(
    auditAltaveuParams(g.session, req, { action: "ALTAVEU_RECURS_ACCIO", resource: "VideoRecurs", resourceId: recurs.id, espaiId: recurs.espaiMunicipal.id, details: { accio: "revisa-correccions", propostaId: fila.id, estat, aplicades } }),
  ).catch(() => null);
  return NextResponse.json({ id: fila.id, estat, aplicades });
}
