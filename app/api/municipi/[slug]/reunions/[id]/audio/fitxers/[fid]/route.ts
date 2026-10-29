/**
 * Fitxers originals de l'àudio d'una reunió:
 *   PATCH  { ordre } → nova posició (0..n-1); retorna la llista { fitxers }
 *   DELETE → esborra un original que encara no forma part d'una transcripció
 */
import { NextRequest } from "next/server";
import { z } from "zod";
import { auditMunicipi } from "@/lib/municipi-audit";
import { requireReunioApi } from "@/lib/municipi-reunions-access";
import { esborrarFitxerAudio, moureFitxerAudio } from "@/lib/municipi-reunions-pipeline";
import { errorNoStore, jsonNoStore, respostaError } from "@/lib/municipi-reunions-audio-api";

export const dynamic = "force-dynamic";

type Params = { params: { slug: string; id: string; fid: string } };

const schema = z.object({ ordre: z.number().int().min(0).max(1000) });

export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorNoStore("Dades no vàlides", "VALIDATION_ERROR", 400);
  try {
    const fitxers = await moureFitxerAudio(params.id, params.fid, parsed.data.ordre);
    await auditMunicipi(r, req, { action: "MUNICIPI_REUNIO_UPDATE", resource: "MunicipiReunio", resourceId: params.id, details: { reunioId: params.id, origen: "APP", accio: "ordenar-audio", fitxerId: params.fid } });
    return jsonNoStore({ fitxers });
  } catch (e) {
    return respostaError(e, "Error reordenant l'àudio");
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  try {
    await esborrarFitxerAudio(params.id, params.fid);
    await auditMunicipi(r, req, { action: "MUNICIPI_REUNIO_AUDIO_DELETE", resource: "MunicipiReunio", resourceId: params.id, details: { reunioId: params.id, origen: "APP", fitxers: 1 } });
    return jsonNoStore({ ok: true });
  } catch (e) {
    return respostaError(e, "Error esborrant un fitxer d'àudio");
  }
}
