import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { desarPreferenciaIaEspai, preferenciaIaEspai } from "@/lib/municipi-ia-config";
import { opcionsIA, PROVEIDORS_IA, resolProveidor, type ConfiguracioIaResponse, type PreferenciaIA } from "@/lib/runpod-llm";

/**
 * Configuració → Model d'IA de l'espai (decrets i fitxes dels regidors).
 * GET → ConfiguracioIaResponse; PUT { preferit } (permisos EDIT).
 */

type Params = { params: { slug: string } };

function resposta(preferit: PreferenciaIA): ConfiguracioIaResponse {
  return { preferit, opcions: opcionsIA(), efectiu: resolProveidor(preferit) };
}

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "permisos", "EDIT");
  if (!perm.ok) return perm.response;
  return NextResponse.json(resposta(await preferenciaIaEspai(perm.access.espai.id)), { headers: { "Cache-Control": "private, no-store" } });
}

const schema = z.object({ preferit: z.enum(PROVEIDORS_IA) });

export async function PUT(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "permisos", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Model no vàlid", "VALIDATION_ERROR", 400);
  const { preferit } = parsed.data;
  if (preferit !== "AUTO" && !opcionsIA().find((o) => o.id === preferit)?.disponible) {
    return errorResponse("Aquest model no està configurat al servidor", "VALIDATION_ERROR", 400);
  }
  const espaiId = perm.access.espai.id;
  const abans = await preferenciaIaEspai(espaiId);
  await desarPreferenciaIaEspai(espaiId, preferit);
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "ESPAI_MUNICIPAL_UPDATE", resource: "EspaiMunicipal", resourceId: espaiId,
    details: { camp: "iaProveidor", abans, despres: preferit }, outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(resposta(preferit));
}
