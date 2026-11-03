import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { asseguraConfiguracioSistema, CLAUS_SISTEMA, desaValorSistema } from "@/lib/configuracio-sistema";
import { runpodPlensConfig, runpodPlensConfigRunpod } from "@/lib/runpod";
import { runpodLlmConfig } from "@/lib/runpod-llm";
import { endpointRevisio } from "@/lib/parlament-transcripcio-revisio";
import { ENDPOINTS_REVISIO } from "@/lib/parlament-transcripcio-revisio-core";
import {
  estatServeiLocal,
  motiuSenseServeiLocal,
  proveidorTranscripcioPreferit,
  PROVEIDORS_TRANSCRIPCIO,
  serveiLocalConfig,
  transcripcioLocalConfig,
  type ServeiLocalResponse,
} from "@/lib/servei-local";

/**
 * Admin → Sistema → Servidor local de GPU.
 * GET → ServeiLocalResponse (configuració, estat en viu del servei i tries actuals).
 * PUT { transcripcio?, revisio? } (admin.sistema EDIT): qui transcriu i quin model corregeix.
 */

async function permis(nivell: "VIEW" | "EDIT") {
  const session = await auth();
  if (!session?.user) return { ok: false as const, response: errorResponse("No autenticat", "UNAUTHORIZED", 401) };
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", nivell))) {
    return { ok: false as const, response: errorResponse("Accés denegat", "FORBIDDEN", 403) };
  }
  return { ok: true as const, user: session.user };
}

async function resposta(): Promise<ServeiLocalResponse> {
  await asseguraConfiguracioSistema();
  const cfg = serveiLocalConfig();
  const efectiu = runpodPlensConfig();
  const revisio = endpointRevisio();
  return {
    configurat: !!cfg,
    motiu: motiuSenseServeiLocal(),
    // Només l'origen: la clau mai no surt del servidor
    url: cfg ? new URL(cfg.url).origin : null,
    model: cfg?.model ?? null,
    estat: cfg ? await estatServeiLocal() : null,
    transcripcio: {
      preferit: proveidorTranscripcioPreferit(),
      efectiu: efectiu ? (efectiu.local ? "LOCAL" : "RUNPOD") : null,
      runpodDisponible: !!runpodPlensConfigRunpod(),
      localDisponible: !!transcripcioLocalConfig(),
    },
    revisio: {
      preferit: revisio,
      disponibles: ENDPOINTS_REVISIO.filter((e) => !!runpodLlmConfig(e)),
    },
  };
}

export async function GET() {
  const p = await permis("VIEW");
  if (!p.ok) return p.response;
  return NextResponse.json(await resposta(), { headers: { "Cache-Control": "private, no-store" } });
}

const schema = z
  .object({ transcripcio: z.enum(PROVEIDORS_TRANSCRIPCIO).optional(), revisio: z.enum(ENDPOINTS_REVISIO).optional() })
  .refine((v) => v.transcripcio || v.revisio);

export async function PUT(req: NextRequest) {
  const p = await permis("EDIT");
  if (!p.ok) return p.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Valor no vàlid", "VALIDATION_ERROR", 400);
  const { transcripcio, revisio } = parsed.data;

  if (transcripcio === "LOCAL" && !transcripcioLocalConfig()) return errorResponse(motiuSenseServeiLocal() ?? "El servidor local no està configurat", "VALIDATION_ERROR", 400);
  if (transcripcio === "RUNPOD" && !runpodPlensConfigRunpod()) return errorResponse("RunPod no està configurat (RUNPOD_API_KEY i RUNPOD_PLENS_ENDPOINT_ID)", "VALIDATION_ERROR", 400);
  if (revisio && !runpodLlmConfig(revisio)) return errorResponse("Aquest model no està configurat al servidor", "VALIDATION_ERROR", 400);

  await asseguraConfiguracioSistema();
  const abans = { transcripcio: proveidorTranscripcioPreferit(), revisio: endpointRevisio() };
  if (transcripcio) await desaValorSistema(CLAUS_SISTEMA.TRANSCRIPCIO, transcripcio, p.user.id);
  if (revisio) await desaValorSistema(CLAUS_SISTEMA.REVISIO, revisio, p.user.id);

  await audit({
    userId: p.user.id, userEmail: p.user.email, action: "SISTEMA_SERVEI_LOCAL_CONFIG", resource: "ConfiguracioSistema",
    details: { abans, despres: { transcripcio: transcripcio ?? abans.transcripcio, revisio: revisio ?? abans.revisio } },
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  }).catch(() => null);

  return NextResponse.json(await resposta());
}
