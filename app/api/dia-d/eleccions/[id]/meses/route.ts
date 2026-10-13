/**
 * GET  /api/dia-d/eleccions/[id]/meses — meses amb filtres i paginació per cursor
 *      (?municipiIne, colegiId, comarcaCodi, vegueriaCodi, q=codi o secció, senseCobrir=1,
 *       prioritaria=1, ambCobertura=1, limit≤500, cursor)
 * POST /api/dia-d/eleccions/[id]/meses — nova mesa (diad EDIT)
 */
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { mesaSchema } from "@/lib/diad-schemas";
import { carregaEleccio, cosInvalid, esUnic, json, llegeixJson, mesaDTO, metaReq, noTrobat } from "@/lib/diad";
import { estatCoberturaMeses, normalitzaCodiMesa } from "@/lib/diad-core";
import { resolAmbitMunicipi } from "@/lib/diad-territori";
import type { Mesa, Pagina } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad", "VIEW");
  if (!perm.ok) return perm.response;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const sp = req.nextUrl.searchParams;
  const where: Prisma.DiaDMesaWhereInput = { eleccioId: e.id };
  for (const k of ["municipiIne", "colegiId", "comarcaCodi", "vegueriaCodi"] as const) {
    const v = sp.get(k);
    if (v) where[k] = v;
  }
  if (sp.get("prioritaria") === "1") where.prioritaria = true;
  if (sp.get("senseCobrir") === "1") where.assignacions = { none: { rol: { in: ["INTERVENTOR", "INTERVENTOR_SUPLENT"] } } };
  const q = sp.get("q")?.trim();
  if (q) {
    const codi = normalitzaCodiMesa(q);
    if (codi) Object.assign(where, { municipiIne: codi.municipiIne, districte: codi.districte, seccio: codi.seccio, mesa: codi.mesa });
    else if (/^\d{1,3}$/.test(q)) where.seccio = q.padStart(3, "0");
    else where.colegi = { nom: { contains: q, mode: "insensitive" } };
  }
  const limit = Math.min(Math.max(Number(sp.get("limit")) || 200, 1), 500);
  const cursor = sp.get("cursor");
  const [rows, total] = await Promise.all([
    prisma.diaDMesa.findMany({
      where,
      orderBy: [{ municipiIne: "asc" }, { districte: "asc" }, { seccio: "asc" }, { mesa: "asc" }, { id: "asc" }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { colegi: { select: { nom: true, municipiNom: true } } },
    }),
    prisma.diaDMesa.count({ where }),
  ]);
  const pagina = rows.slice(0, limit);
  const items: Mesa[] = pagina.map(mesaDTO);
  if (sp.get("ambCobertura") === "1" && pagina.length) {
    const ids = pagina.map((m) => m.id);
    const assignacions = await prisma.diaDAssignacio.findMany({ where: { mesaId: { in: ids } }, select: { id: true, personaId: true, rol: true, mesaId: true, colegiId: true, torn: true } });
    const checkins = assignacions.length ? await prisma.diaDCheckin.findMany({ where: { assignacioId: { in: assignacions.map((a) => a.id) } }, select: { assignacioId: true, tipus: true, at: true } }) : [];
    const cob = estatCoberturaMeses(pagina, assignacions, checkins);
    for (const m of items) {
      const c = cob.get(m.id);
      if (c) m.cobertura = { estat: c.estat, interventors: c.interventors, presents: c.presents, darrerCheckinAt: c.darrerCheckinAt };
    }
  }
  return json<Pagina<Mesa>>({ items, seguent: rows.length > limit ? pagina[pagina.length - 1].id : null, total });
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = mesaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  if (d.colegiId) {
    const c = await prisma.diaDColegi.findFirst({ where: { id: d.colegiId, eleccioId: e.id }, select: { municipiIne: true } });
    if (!c) return errorResponse("Col·legi no trobat", "NOT_FOUND", 404);
    if (c.municipiIne !== d.municipiIne) return errorResponse("El col·legi és d'un altre municipi", "VALIDATION_ERROR", 400);
  }
  const amb = resolAmbitMunicipi(d.municipiIne);
  try {
    const m = await prisma.diaDMesa.create({
      data: {
        eleccioId: e.id,
        provincia: d.municipiIne.slice(0, 2),
        municipiIne: d.municipiIne,
        districte: d.districte,
        seccio: d.seccio,
        mesa: d.mesa,
        electors: d.electors ?? null,
        colegiId: d.colegiId ?? null,
        comarcaCodi: amb.comarcaCodi,
        vegueriaCodi: amb.vegueriaCodi,
        prioritaria: d.prioritaria ?? false,
      },
      include: { colegi: { select: { nom: true, municipiNom: true } } },
    });
    await audit({ userId: user.id, userEmail: user.email, action: "DIAD_MESA_CREATE", resource: "DiaDMesa", resourceId: m.id, details: { eleccioId: e.id, codi: mesaDTO(m).codi }, ...metaReq(req) });
    return json<Mesa>(mesaDTO(m), { status: 201 });
  } catch (err) {
    if (esUnic(err)) return errorResponse("Aquesta mesa ja existeix", "DUPLICAT", 409);
    throw err;
  }
}
