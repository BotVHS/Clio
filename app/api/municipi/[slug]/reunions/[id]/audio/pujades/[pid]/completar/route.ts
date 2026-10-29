/**
 * POST /api/municipi/[slug]/reunions/[id]/audio/pujades/[pid]/completar
 * { consentiment: true } → { fitxer: FitxerAudio, estat }
 * Comprova les parts, sondeja el fitxer (ffprobe), el registra com a original
 * de la gravació (estat PUJAT) i marca el consentiment de gravació.
 */
import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auditMunicipi } from "@/lib/municipi-audit";
import { requireReunioApi } from "@/lib/municipi-reunions-access";
import { completarPujadaAudio } from "@/lib/municipi-reunions-pujades";
import { errorNoStore, jsonNoStore, respostaError } from "@/lib/municipi-reunions-audio-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Params = { params: { slug: string; id: string; pid: string } };

const schema = z.object({ consentiment: z.literal(true, { errorMap: () => ({ message: "Cal confirmar el consentiment de gravació" }) }) });

export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return errorNoStore("Cal confirmar que les persones assistents saben que la reunió s'enregistra i per a què", "CONSENTIMENT_REQUERIT", 400);
  }
  try {
    const fitxer = await completarPujadaAudio({ espaiId: r.access.espai.id, reunioId: params.id, pujadaId: params.pid, userId: r.session.user.id, consentiment: true });
    const g = await prisma.municipiReunioGravacio.findUnique({ where: { reunioId: params.id }, select: { estat: true } });
    await auditMunicipi(r, req, {
      action: "MUNICIPI_REUNIO_AUDIO_UPLOAD", resource: "MunicipiReunio", resourceId: params.id,
      details: { reunioId: params.id, origen: "APP", mida: fitxer.mida, duradaSegons: fitxer.duradaSegons ? Math.round(fitxer.duradaSegons) : null, teVideo: fitxer.teVideo, consentiment: true },
    });
    return jsonNoStore({ fitxer, estat: g?.estat ?? "PUJAT" }, 201);
  } catch (e) {
    return respostaError(e, "Error completant la pujada d'àudio");
  }
}
