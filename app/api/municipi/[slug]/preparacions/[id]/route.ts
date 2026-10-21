import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { esborrarPreparacio, obtenirPreparacio } from "@/lib/municipi-preparacio-server";
import { accesCorpusSessio } from "@/lib/municipi-preparacio-access";
import { ESTATS_PREPARACIO, TIPUS_SESSIO } from "@/lib/municipi-preparacio-api";

type Params = { params: { slug: string; id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  const acces = await accesCorpusSessio(perm.session);
  const p = await obtenirPreparacio(perm.access.espai.id, params.id, { potCorpus: acces.intervencions || acces.coneixement, informeId: req.nextUrl.searchParams.get("informe") });
  if (!p) return errorResponse("No trobat", "NOT_FOUND", 404);
  return NextResponse.json(p, { headers: { "Cache-Control": "private, no-store" } });
}

const ids = z.array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)).max(5000);
const schema = z.object({
  titol: z.string().trim().min(1).max(200).optional(),
  tipusSessio: z.enum(TIPUS_SESSIO).optional(),
  organNom: z.string().trim().max(200).nullable().optional(),
  organMembresIds: ids.optional(),
  votPonderat: z.boolean().optional(),
  dataPle: z.string().nullable().optional(),
  estat: z.enum(ESTATS_PREPARACIO).optional(),
  ordreDia: z.string().max(50_000).nullable().optional(),
  notes: z.string().max(20_000).nullable().optional(),
  decretIds: ids.optional(),
  juntaIds: ids.optional(),
  acordIds: ids.optional(),
  pleId: z.string().max(64).nullable().optional(),
});

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  const existent = await prisma.municipiPreparacio.findFirst({ where: { id: params.id, espaiId }, select: { id: true } });
  if (!existent) return errorResponse("No trobat", "NOT_FOUND", 404);
  const { dataPle, ...resta } = parsed.data;
  let data: Date | null | undefined = undefined;
  if (dataPle !== undefined) {
    data = dataPle ? new Date(dataPle) : null;
    if (data && isNaN(data.getTime())) return errorResponse("Data no vàlida", "VALIDATION_ERROR", 400);
  }
  // Només ids d'aquest espai
  if (resta.decretIds) resta.decretIds = (await prisma.municipiDecret.findMany({ where: { espaiId, id: { in: resta.decretIds } }, select: { id: true } })).map((x) => x.id);
  if (resta.acordIds) resta.acordIds = (await prisma.municipiJuntaAcord.findMany({ where: { espaiId, id: { in: resta.acordIds } }, select: { id: true } })).map((x) => x.id);
  if (resta.organMembresIds) resta.organMembresIds = (await prisma.municipiRegidor.findMany({ where: { espaiId, id: { in: resta.organMembresIds } }, select: { id: true } })).map((x) => x.id);
  if (resta.organNom !== undefined) resta.organNom = resta.organNom || null;
  if (resta.juntaIds) resta.juntaIds = (await prisma.municipiJunta.findMany({ where: { espaiId, id: { in: resta.juntaIds } }, select: { id: true } })).map((x) => x.id);
  await prisma.municipiPreparacio.update({ where: { id: params.id }, data: { ...resta, ...(data !== undefined ? { dataPle: data } : {}) } });
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_PREPARACIO_UPDATE", resource: "MunicipiPreparacio", resourceId: params.id,
    details: { espaiId, camps: Object.keys(parsed.data) }, outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  const acces = await accesCorpusSessio(perm.session);
  return NextResponse.json(await obtenirPreparacio(espaiId, params.id, { potCorpus: acces.intervencions || acces.coneixement }));
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  if (!(await esborrarPreparacio(perm.access.espai.id, params.id))) return errorResponse("No trobat", "NOT_FOUND", 404);
  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_PREPARACIO_DELETE", resource: "MunicipiPreparacio", resourceId: params.id,
    details: { espaiId: perm.access.espai.id }, outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
