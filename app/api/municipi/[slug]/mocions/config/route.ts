import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi, campsCanviats } from "@/lib/municipi-audit";
import { desarConfig, obtenirConfig } from "@/lib/municipi-mocions-server";
import { NO_STORE } from "@/lib/municipi-mocions-access";
import { zConfigMocions } from "@/lib/municipi-mocions-schemas";

type Params = { params: { slug: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  return NextResponse.json(await obtenirConfig(perm.access.espai.id), { headers: NO_STORE });
}

export async function PUT(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = zConfigMocions.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  const c = await desarConfig(perm.access.espai.id, parsed.data);
  await auditMunicipi(perm, req, { action: "MUNICIPI_MOCIO_CONFIG_UPDATE", resource: "MunicipiMocioConfig", resourceId: perm.access.espai.id, details: { camps: campsCanviats(parsed.data) } });
  return NextResponse.json(c);
}
