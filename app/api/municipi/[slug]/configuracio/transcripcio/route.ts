import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi, canvisConfig } from "@/lib/municipi-audit";
import { runpodPlensConfig } from "@/lib/runpod";
import {
  desarPreferenciaTranscriptor,
  estatServidorLocal,
  localPlensConfig,
  preferenciaTranscriptor,
  resolTranscriptor,
} from "@/lib/municipi-plens-transcriptor-server";
import {
  NOM_TRANSCRIPTOR,
  PREFERENCIES_TRANSCRIPTOR,
  type ConfiguracioTranscripcioResponse,
  type PreferenciaTranscriptor,
} from "@/lib/municipi-plens-transcriptor";

/**
 * Configuració → Transcripció dels plens: qui transcriu (servidor propi amb GPU,
 * RunPod o automàtic). GET → ConfiguracioTranscripcioResponse (comprova en viu
 * si el servidor propi respon); PUT { preferit } (permisos EDIT).
 */

type Params = { params: { slug: string } };

async function resposta(espaiId: string, preferit: PreferenciaTranscriptor): Promise<ConfiguracioTranscripcioResponse> {
  const local = await estatServidorLocal(true);
  const tria = await resolTranscriptor(espaiId, preferit);
  return {
    preferit,
    efectiu: tria.transcriptor,
    motiu: tria.motiu,
    opcions: [
      {
        id: "LOCAL",
        label: NOM_TRANSCRIPTOR.LOCAL,
        disponible: !!localPlensConfig(),
        motiu: localPlensConfig() ? null : "Cal PLENS_LOCAL_URL i PLENS_LOCAL_TOKEN a l'entorn del servidor (runpod/plens-worker/README.md)",
      },
      {
        id: "RUNPOD",
        label: NOM_TRANSCRIPTOR.RUNPOD,
        disponible: !!runpodPlensConfig(),
        motiu: runpodPlensConfig() ? null : "Cal RUNPOD_API_KEY i RUNPOD_PLENS_ENDPOINT_ID a l'entorn del servidor",
      },
    ],
    local,
  };
}

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "permisos", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  return NextResponse.json(await resposta(espaiId, await preferenciaTranscriptor(espaiId)), { headers: { "Cache-Control": "private, no-store" } });
}

const schema = z.object({ preferit: z.enum(PREFERENCIES_TRANSCRIPTOR) });

export async function PUT(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "permisos", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Transcriptor no vàlid", "VALIDATION_ERROR", 400);
  const { preferit } = parsed.data;
  if ((preferit === "LOCAL" && !localPlensConfig()) || (preferit === "RUNPOD" && !runpodPlensConfig())) {
    return errorResponse("Aquest transcriptor no està configurat al servidor", "VALIDATION_ERROR", 400);
  }
  const espaiId = perm.access.espai.id;
  const abans = await preferenciaTranscriptor(espaiId);
  await desarPreferenciaTranscriptor(espaiId, preferit);
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_CONFIG_TRANSCRIPCIO_UPDATE", resource: "EspaiMunicipal", resourceId: espaiId,
    details: { abans, despres: preferit, canvis: canvisConfig({ transcriptorPlens: abans }, { transcriptorPlens: preferit }, ["transcriptorPlens"]) },
  });
  return NextResponse.json(await resposta(espaiId, preferit));
}
