import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { autoseleccionar, obtenirPreparacio } from "@/lib/municipi-preparacio-server";
import { accesCorpusSessio } from "@/lib/municipi-preparacio-access";

const schema = z.object({ dies: z.number().int().min(1).max(365).default(31), decrets: z.boolean().default(true), juntes: z.boolean().default(true) });

/** Afegeix els decrets i les juntes dels darrers N dies abans del ple (o d'avui). */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  const ok = await autoseleccionar(espaiId, params.id, {
    dies: parsed.data.dies,
    decrets: parsed.data.decrets && canMunicipi(perm.access, "decrets", "VIEW"),
    juntes: parsed.data.juntes && canMunicipi(perm.access, "juntes", "VIEW"),
  });
  if (!ok) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_PREPARACIO_AUTOSELECCIO", resource: "MunicipiPreparacio", resourceId: params.id,
    details: { dies: parsed.data.dies, decrets: parsed.data.decrets, juntes: parsed.data.juntes },
  });
  const acces = await accesCorpusSessio(perm.session);
  return NextResponse.json(await obtenirPreparacio(espaiId, params.id, { potCorpus: acces.intervencions || acces.coneixement }));
}
