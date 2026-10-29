/**
 * Transcripció d'una reunió:
 *   GET   → TranscripcioReunio (transcripció, assignacions, estadístiques, versio; sense paraules)
 *   POST  → transcriu (o torna a transcriure) l'àudio pujat:
 *           { idioma?, parlantsMin?, parlantsMax?, exacte?, retallInici?, retallFi?, gravacioIniciAt? }
 *   PATCH → { versio, correccions?, parlants?, segments?, motiu? } amb bloqueig optimista (409 CONFLICT)
 */
import { NextRequest } from "next/server";
import { z } from "zod";
import { auditMunicipi } from "@/lib/municipi-audit";
import { requireReunioApi } from "@/lib/municipi-reunions-access";
import { iniciarTranscripcio } from "@/lib/municipi-reunions-pipeline";
import { carregarTranscripcioReunio, corregirTranscripcio, patchTranscripcioSchema } from "@/lib/municipi-reunions-transcripcio";
import type { TranscripcioReunio } from "@/lib/municipi-reunions";
import { errorNoStore, jsonNoStore, respostaError } from "@/lib/municipi-reunions-audio-api";

export const dynamic = "force-dynamic";

type Params = { params: { slug: string; id: string } };

const BUIDA: TranscripcioReunio = { versio: 0, transcripcio: null, parlantsParticipants: {}, segmentsParticipants: {}, estadistiques: null, gravacioIniciAt: null };

export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "VIEW");
  if (!r.ok) return r.response;
  try {
    return jsonNoStore((await carregarTranscripcioReunio(params.id)) ?? BUIDA);
  } catch (e) {
    return respostaError(e, "Error llegint la transcripció");
  }
}

const segons = z.number().min(0).max(24 * 3600);
const postSchema = z.object({
  idioma: z.enum(["ca", "es", "auto"]).nullable().optional(),
  parlantsMin: z.number().int().min(1).max(30).nullable().optional(),
  parlantsMax: z.number().int().min(1).max(30).nullable().optional(),
  exacte: z.boolean().optional(),
  retallInici: segons.nullable().optional(),
  retallFi: segons.nullable().optional(),
  gravacioIniciAt: z.string().datetime({ offset: true }).nullable().optional(),
});

export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = postSchema.safeParse((await req.json().catch(() => null)) ?? {});
  if (!parsed.success) return errorNoStore(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  try {
    const res = await iniciarTranscripcio(params.id, parsed.data);
    await auditMunicipi(r, req, {
      action: "MUNICIPI_REUNIO_TRANSCRIPCIO", resource: "MunicipiReunio", resourceId: params.id,
      details: {
        reunioId: params.id, origen: "APP", intent: res.intent, idioma: parsed.data.idioma ?? null,
        parlantsMin: res.parlantsMin, parlantsMax: res.parlantsMax, retall: !!(parsed.data.retallInici || parsed.data.retallFi),
      },
    });
    return jsonNoStore({ estat: "PENDENT", parlantsMin: res.parlantsMin, parlantsMax: res.parlantsMax }, 202);
  } catch (e) {
    return respostaError(e, "Error iniciant la transcripció");
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = patchTranscripcioSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorNoStore(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  if (!d.correccions?.length && !d.parlants && !d.segments) return errorNoStore("No hi ha cap canvi", "VALIDATION_ERROR", 400);
  try {
    const res = await corregirTranscripcio(params.id, r.session.user.id, d);
    const nomesAssignacions = !res.correccions;
    await auditMunicipi(r, req, {
      action: nomesAssignacions ? "MUNICIPI_REUNIO_PARLANTS_UPDATE" : "MUNICIPI_REUNIO_TRANSCRIPCIO_CORRECCIO",
      resource: "MunicipiReunio", resourceId: params.id,
      details: { reunioId: params.id, origen: "APP", versio: res.versio, correccions: res.correccions, ...res.perTipus, parlants: res.parlants, segments: res.segments, arxivat: res.arxivat },
    });
    const t = (await carregarTranscripcioReunio(params.id)) ?? BUIDA;
    return jsonNoStore({ ok: true, ...t, arxivat: res.arxivat, avisos: res.avisos });
  } catch (e) {
    return respostaError(e, "Error corregint la transcripció");
  }
}
