/**
 * GET  /api/dia-d/eleccions/[id]/colegis — col·legis (filtres: municipiIne, comarcaCodi, vegueriaCodi, q)
 * POST /api/dia-d/eleccions/[id]/colegis — nou col·legi (diad EDIT)
 */
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { colegiSchema } from "@/lib/diad-schemas";
import { carregaEleccio, colegiDTO, cosInvalid, esUnic, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import { resolAmbitMunicipi } from "@/lib/diad-territori";
import type { Colegi } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad", "VIEW");
  if (!perm.ok) return perm.response;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const sp = req.nextUrl.searchParams;
  const where: Prisma.DiaDColegiWhereInput = { eleccioId: e.id };
  if (sp.get("municipiIne")) where.municipiIne = sp.get("municipiIne")!;
  if (sp.get("comarcaCodi")) where.comarcaCodi = sp.get("comarcaCodi")!;
  if (sp.get("vegueriaCodi")) where.vegueriaCodi = sp.get("vegueriaCodi")!;
  const q = sp.get("q")?.trim();
  if (q) where.OR = [{ nom: { contains: q, mode: "insensitive" } }, { adreca: { contains: q, mode: "insensitive" } }, { municipiNom: { contains: q, mode: "insensitive" } }];
  const rows = await prisma.diaDColegi.findMany({ where, orderBy: [{ municipiIne: "asc" }, { nom: "asc" }], take: 5000, include: { _count: { select: { meses: true } } } });
  return json<{ items: Colegi[] }>({ items: rows.map(colegiDTO) });
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = colegiSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const amb = resolAmbitMunicipi(d.municipiIne);
  try {
    const c = await prisma.diaDColegi.create({
      data: {
        eleccioId: e.id,
        nom: d.nom,
        adreca: d.adreca ?? null,
        municipiIne: d.municipiIne,
        municipiNom: d.municipiNom ?? amb.nom,
        comarcaCodi: amb.comarcaCodi,
        vegueriaCodi: amb.vegueriaCodi,
        lat: d.lat ?? null,
        lng: d.lng ?? null,
        notes: d.notes ?? null,
      },
      include: { _count: { select: { meses: true } } },
    });
    await audit({ userId: user.id, userEmail: user.email, action: "DIAD_COLEGI_CREATE", resource: "DiaDColegi", resourceId: c.id, details: { eleccioId: e.id, municipiIne: c.municipiIne }, ...metaReq(req) });
    return json<Colegi>(colegiDTO(c), { status: 201 });
  } catch (err) {
    if (esUnic(err)) return errorResponse("Ja hi ha un col·legi amb aquest nom al municipi", "DUPLICAT", 409);
    throw err;
  }
}
