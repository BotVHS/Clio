import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { desarPreferenciaIaEspai, preferenciesIaEspai } from "@/lib/municipi-ia-config";
import { opcionsIA, PROVEIDORS_IA, resolProveidor, type ConfiguracioIaResponse, type PreferenciaIA, type UsIA } from "@/lib/runpod-llm";

/**
 * Configuració → Model d'IA de l'espai, per a cada ús (decrets, fitxes dels regidors i preparació del ple).
 * GET → ConfiguracioIaResponse; PUT { us, preferit } (permisos EDIT).
 */

type Params = { params: { slug: string } };

function resposta(p: Record<UsIA, PreferenciaIA>): ConfiguracioIaResponse {
  return {
    opcions: opcionsIA(),
    usos: {
      DECRETS: { preferit: p.DECRETS, efectiu: resolProveidor(p.DECRETS, "DECRETS") },
      PERFILS: { preferit: p.PERFILS, efectiu: resolProveidor(p.PERFILS, "PERFILS") },
      PREPARACIO: { preferit: p.PREPARACIO, efectiu: resolProveidor(p.PREPARACIO, "PREPARACIO") },
    },
  };
}

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "permisos", "EDIT");
  if (!perm.ok) return perm.response;
  return NextResponse.json(resposta(await preferenciesIaEspai(perm.access.espai.id)), { headers: { "Cache-Control": "private, no-store" } });
}

const schema = z.object({ us: z.enum(["DECRETS", "PERFILS", "PREPARACIO"]).default("DECRETS"), preferit: z.enum(PROVEIDORS_IA) });

export async function PUT(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "permisos", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Model no vàlid", "VALIDATION_ERROR", 400);
  const { us, preferit } = parsed.data;
  if (preferit !== "AUTO" && !opcionsIA().find((o) => o.id === preferit)?.disponible) {
    return errorResponse("Aquest model no està configurat al servidor", "VALIDATION_ERROR", 400);
  }
  const espaiId = perm.access.espai.id;
  const abans = (await preferenciesIaEspai(espaiId))[us];
  await desarPreferenciaIaEspai(espaiId, us, preferit);
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "ESPAI_MUNICIPAL_UPDATE", resource: "EspaiMunicipal", resourceId: espaiId,
    details: { camp: us === "PERFILS" ? "iaProveidorPerfils" : us === "PREPARACIO" ? "iaProveidorPreparacio" : "iaProveidor", abans, despres: preferit }, outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json(resposta(await preferenciesIaEspai(espaiId)));
}
