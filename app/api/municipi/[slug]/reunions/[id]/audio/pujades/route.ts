/**
 * POST /api/municipi/[slug]/reunions/[id]/audio/pujades — inicia una pujada
 * d'àudio per parts: { nom, mida, mime?, sha256? } → { pujadaId, midaPart, parts }.
 * Després: PUT …/pujades/[pid]?index=n (cos binari de cada part) i
 * POST …/pujades/[pid]/completar { consentiment: true }.
 */
import { NextRequest } from "next/server";
import { z } from "zod";
import { requireReunioApi } from "@/lib/municipi-reunions-access";
import { iniciarPujadaAudio } from "@/lib/municipi-reunions-pujades";
import { errorNoStore, jsonNoStore, respostaError } from "@/lib/municipi-reunions-audio-api";

export const dynamic = "force-dynamic";

type Params = { params: { slug: string; id: string } };

const schema = z.object({
  nom: z.string().trim().min(1).max(255),
  mida: z.number().int().positive(),
  mime: z.string().max(120).nullable().optional(),
  sha256: z.string().regex(/^[0-9a-fA-F]{64}$/).nullable().optional(),
});

export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorNoStore("Dades no vàlides", "VALIDATION_ERROR", 400);
  try {
    const p = await iniciarPujadaAudio({ espaiId: r.access.espai.id, reunioId: params.id, userId: r.session.user.id, ...parsed.data });
    return jsonNoStore(p, 201);
  } catch (e) {
    return respostaError(e, "Error iniciant la pujada d'àudio");
  }
}
