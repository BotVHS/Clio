import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { requireProjecte } from "@/lib/altaveu/acces";
import { auditAltaveuParams, propostaResum } from "@/lib/altaveu/db";
import { transicioProposta } from "@/lib/altaveu/mcp/propostes";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

const schema = z.object({ accio: z.enum(["accepta", "descarta"]), motiu: z.string().trim().max(1000).optional() });

/**
 * POST /api/altaveu/projectes/[id]/proposta { accio: "accepta" | "descarta", motiu? }
 * Revisió humana d'una proposta de vídeo feta via MCP (lib/altaveu/mcp/propostes.ts):
 * acceptar-la la converteix en un esborrany normal (ja es pot exportar);
 * descartar-la l'arxiva. Cal poder editar el projecte.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const { accio, motiu } = parsed.data;

  const p = await prisma.videoProjecte.findUnique({ where: { id: params.id }, select: { id: true, estat: true, propostaEstat: true, proposta: true, espaiMunicipalId: true } });
  if (!p) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);
  const t = transicioProposta(p.propostaEstat, accio);
  if (!t.ok) return errorResponse(t.error, "CONFLICT", 409);

  const dades = { ...((p.proposta ?? {}) as Record<string, unknown>), resoltaPerId: r.session.user.id, resoltaAt: new Date().toISOString(), ...(motiu ? { motiu } : {}) };
  const u = await prisma.videoProjecte.updateMany({
    where: { id: p.id, propostaEstat: "PENDENT" },
    data: { propostaEstat: t.estat, proposta: dades as Prisma.InputJsonValue, ...(t.estatProjecte ? { estat: t.estatProjecte } : {}) },
  });
  if (!u.count) return errorResponse("Aquesta proposta ja s'ha resolt", "CONFLICT", 409);

  await audit(
    auditAltaveuParams(r.session, req, {
      action: accio === "accepta" ? "ALTAVEU_PROPOSTA_ACCEPT" : "ALTAVEU_PROPOSTA_DISCARD",
      resource: "VideoProjecte",
      resourceId: p.id,
      espaiId: p.espaiMunicipalId,
      details: { ...(motiu ? { ambMotiu: true } : {}) },
    }),
  );
  return NextResponse.json({ id: p.id, estat: t.estatProjecte ?? p.estat, proposta: propostaResum(t.estat, dades) });
}
