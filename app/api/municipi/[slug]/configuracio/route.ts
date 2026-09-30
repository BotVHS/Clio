import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { IA_MODELS, IA_MODEL_DEFECTE, iaModelDisponible, iaModelId, isIaModelId, resolIaModel } from "@/lib/ia-models";

type Params = { params: { slug: string } };

/** Opcions per al desplegable: catàleg + disponibilitat (clau configurada), sense exposar cap clau. */
function opcions() {
  return IA_MODELS.map((m) => ({
    id: m.id,
    label: m.label,
    proveidor: m.proveidor,
    descripcio: m.descripcio,
    model: iaModelId(m, process.env),
    limits: m.limits,
    context: m.context,
    urlClau: m.urlClau,
    envKey: m.envKey,
    avisDades: m.avisDades ?? null,
    disponible: iaModelDisponible(m, process.env),
  }));
}

/** GET — configuració d'IA de l'espai i models disponibles. */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "permisos", "EDIT");
  if (!perm.ok) return perm.response;
  const { espai } = perm.access;
  const efectiu = resolIaModel(espai.iaModel, process.env);
  return NextResponse.json({
    iaModel: espai.iaModel ?? IA_MODEL_DEFECTE,
    iaAnalista: espai.iaAnalista,
    efectiu: efectiu ? { id: efectiu.id, label: efectiu.label } : null,
    opcions: opcions(),
  });
}

const patchSchema = z.object({
  iaModel: z.string().max(64).refine(isIaModelId, "Model desconegut").optional(),
  iaAnalista: z.boolean().optional(),
});

/** PATCH — tria el model dels decrets i si l'Analista també l'usa. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "permisos", "EDIT");
  if (!perm.ok) return perm.response;
  const { espai } = perm.access;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const b = parsed.data;

  const updated = await prisma.espaiMunicipal.update({
    where: { id: espai.id },
    data: {
      ...(b.iaModel !== undefined && { iaModel: b.iaModel === IA_MODEL_DEFECTE ? null : b.iaModel }),
      ...(b.iaAnalista !== undefined && { iaAnalista: b.iaAnalista }),
    },
    select: { iaModel: true, iaAnalista: true },
  });

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_CONFIG_UPDATE", resource: "EspaiMunicipal", resourceId: espai.id,
    details: { abans: { iaModel: espai.iaModel, iaAnalista: espai.iaAnalista }, despres: updated },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  const efectiu = resolIaModel(updated.iaModel, process.env);
  return NextResponse.json({
    iaModel: updated.iaModel ?? IA_MODEL_DEFECTE,
    iaAnalista: updated.iaAnalista,
    efectiu: efectiu ? { id: efectiu.id, label: efectiu.label } : null,
    opcions: opcions(),
  });
}
