/**
 * GET  /api/dia-d/eleccions — llista d'eleccions (permís diad VIEW)
 * POST /api/dia-d/eleccions — crea una elecció (diad.configuracio EDIT)
 */
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { eleccioCreaSchema } from "@/lib/diad-schemas";
import { cosInvalid, eleccioDetall, eleccioResum, json, llegeixJson, metaReq, purgaPerDefecte } from "@/lib/diad";
import type { EleccionsResposta, EleccioDetall } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";

export async function GET() {
  const perm = await checkPermission("diad", "VIEW");
  if (!perm.ok) return perm.response;
  const rows = await prisma.diaDEleccio.findMany({ orderBy: [{ data: "desc" }, { createdAt: "desc" }] });
  return json<EleccionsResposta>({ items: rows.map(eleccioResum) });
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("diad.configuracio", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = eleccioCreaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const data = new Date(`${d.data}T00:00:00Z`);
  const creada = await prisma.diaDEleccio.create({
    data: {
      nom: d.nom,
      tipus: d.tipus,
      data,
      ambitDescripcio: d.ambitDescripcio ?? null,
      horaObertura: d.horaObertura ?? "09:00",
      horaTancament: d.horaTancament ?? "20:00",
      horesAvanc: d.horesAvanc ?? [],
      configEscalat: (d.configEscalat ?? undefined) as Prisma.InputJsonValue | undefined,
      configAlertes: (d.configAlertes ?? undefined) as Prisma.InputJsonValue | undefined,
      iaPermetExterna: d.iaPermetExterna ?? false,
      purgaDadesAt: d.purgaDadesAt ? new Date(`${d.purgaDadesAt}T00:00:00Z`) : purgaPerDefecte(data),
      creatPerId: user.id,
    },
  });
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DIAD_ELECCIO_CREATE",
    resource: "DiaDEleccio",
    resourceId: creada.id,
    details: { tipus: creada.tipus, data: d.data, iaPermetExterna: creada.iaPermetExterna },
    ...metaReq(req),
  });
  return json<EleccioDetall>(await eleccioDetall(creada), { status: 201 });
}
