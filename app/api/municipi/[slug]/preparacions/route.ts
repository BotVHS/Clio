import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { llistarPreparacions, obtenirPreparacio } from "@/lib/municipi-preparacio-server";
import { accesCorpusSessio } from "@/lib/municipi-preparacio-access";
import { TIPUS_SESSIO } from "@/lib/municipi-preparacio-api";

type Params = { params: { slug: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  return NextResponse.json({ items: await llistarPreparacions(perm.access.espai.id) }, { headers: { "Cache-Control": "private, no-store" } });
}

const schema = z.object({
  titol: z.string().trim().min(1).max(200),
  dataPle: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).nullable().optional(),
  tipusSessio: z.enum(TIPUS_SESSIO).optional(),
  organNom: z.string().trim().max(200).nullable().optional(),
});

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  const p = await prisma.municipiPreparacio.create({
    data: {
      espaiId,
      titol: parsed.data.titol,
      tipusSessio: parsed.data.tipusSessio ?? "PLE",
      organNom: parsed.data.tipusSessio === "COMISSIO_INFORMATIVA" ? parsed.data.organNom || null : null,
      dataPle: parsed.data.dataPle ? new Date(parsed.data.dataPle) : null,
      decretIds: [], juntaIds: [], acordIds: [], compromisIds: [],
      autorId: perm.session.user.id,
    },
    select: { id: true },
  });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_PREPARACIO_CREATE", resource: "MunicipiPreparacio", resourceId: p.id,
    details: { espaiId, titol: parsed.data.titol, tipusSessio: parsed.data.tipusSessio ?? "PLE" }, outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  const acces = await accesCorpusSessio(perm.session);
  return NextResponse.json(await obtenirPreparacio(espaiId, p.id, { potCorpus: acces.intervencions || acces.coneixement }), { status: 201 });
}
