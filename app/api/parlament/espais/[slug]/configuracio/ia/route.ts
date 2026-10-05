import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament, canvisConfig } from "@/lib/parlament-espai-audit";
import { preferenciesIaParlament, type UsIAParlament } from "@/lib/parlament-espai-db";
import { opcionsIA, PROVEIDORS_IA, resolProveidor, type OpcioIA, type PreferenciaIA, type ProveidorResolt, type UsIA } from "@/lib/runpod-llm";

/**
 * Configuració → Model d'IA de l'espai parlamentari, per a cada ús:
 *  - ANALISI: anàlisis massives (iniciatives, intervencions...). Es resol com l'ús "DECRETS" (barat).
 *  - PREPARACIO: preparació de plens i comissions. Es resol com l'ús "PREPARACIO" (qualitat).
 * GET (configuracio VIEW) → { opcions, usos }; PUT { us, preferit } (configuracio EDIT).
 */

type Params = { params: { slug: string } };

const US_GENERIC: Record<UsIAParlament, UsIA> = { ANALISI: "DECRETS", PREPARACIO: "PREPARACIO" };
const CAMP: Record<UsIAParlament, "iaProveidor" | "iaProveidorPreparacio"> = { ANALISI: "iaProveidor", PREPARACIO: "iaProveidorPreparacio" };

export interface ConfiguracioIaParlamentResponse {
  opcions: OpcioIA[];
  usos: Record<UsIAParlament, { preferit: PreferenciaIA; efectiu: ProveidorResolt | null }>;
}

function resposta(p: Record<UsIAParlament, PreferenciaIA>): ConfiguracioIaParlamentResponse {
  return {
    opcions: opcionsIA(),
    usos: {
      ANALISI: { preferit: p.ANALISI, efectiu: resolProveidor(p.ANALISI, US_GENERIC.ANALISI) },
      PREPARACIO: { preferit: p.PREPARACIO, efectiu: resolProveidor(p.PREPARACIO, US_GENERIC.PREPARACIO) },
    },
  };
}

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "configuracio", "VIEW");
  if (!perm.ok) return perm.response;
  return NextResponse.json(resposta(await preferenciesIaParlament(perm.access.espai.id)), { headers: { "Cache-Control": "private, no-store" } });
}

const schema = z.object({ us: z.enum(["ANALISI", "PREPARACIO"]), preferit: z.enum(PROVEIDORS_IA) });

export async function PUT(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "configuracio", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Model no vàlid", "VALIDATION_ERROR", 400);
  const { us, preferit } = parsed.data;
  if (preferit !== "AUTO" && !opcionsIA().find((o) => o.id === preferit)?.disponible) {
    return errorResponse("Aquest model no està configurat al servidor", "VALIDATION_ERROR", 400);
  }
  const espaiId = perm.access.espai.id;
  const abans = (await preferenciesIaParlament(espaiId))[us];
  const camp = CAMP[us];
  await prisma.espaiParlamentari.update({ where: { id: espaiId }, data: { [camp]: preferit } });
  await auditParlament(perm, req, {
    action: "PARLAMENT_CONFIG_IA_UPDATE", resource: "EspaiParlamentari", resourceId: espaiId,
    details: { us, camp, abans, despres: preferit, canvis: canvisConfig({ [camp]: abans }, { [camp]: preferit }, [camp]) },
  });
  return NextResponse.json(resposta(await preferenciesIaParlament(espaiId)));
}
