/**
 * GET  /api/dia-d/eleccions/[id]/assignacions — assignacions, conflictes (art. 78.1, 79.5) i
 *      elegibilitat del vot de cada interventor (art. 79.1). Filtres: mesaId, colegiId,
 *      municipiIne, personaId, rol, acreditacio. (diad.persones VIEW)
 * POST /api/dia-d/eleccions/[id]/assignacions — nova assignació (diad.persones EDIT).
 *      Interventors: bloqueig a partir de T-3 (art. 78.1) excepte `forcar` amb diad.configuracio.
 */
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { hasPermission } from "@/lib/permissions";
import { audit } from "@/lib/audit-logger";
import { assignacioCreaSchema, zEstatAcreditacio, zRol } from "@/lib/diad-schemas";
import { carregaEleccio, cosInvalid, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import { assignacioDTO, includeAssignacio, validaDestiAssignacio } from "@/lib/diad-assignacions";
import { conflictesAssignacions, terminiInterventorsTancat } from "@/lib/diad-core";
import type { Assignacio, AssignacionsResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.persones", "VIEW");
  if (!perm.ok) return perm.response;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const sp = req.nextUrl.searchParams;
  const where: Prisma.DiaDAssignacioWhereInput = { eleccioId: e.id };
  for (const k of ["mesaId", "colegiId", "municipiIne", "personaId"] as const) {
    const v = sp.get(k);
    if (v) where[k] = v;
  }
  const rol = zRol.safeParse(sp.get("rol"));
  if (rol.success) where.rol = rol.data;
  const acr = zEstatAcreditacio.safeParse(sp.get("acreditacio"));
  if (acr.success) where.estatAcreditacio = acr.data;
  const [rows, totes, meses, mesesAmbInterventor] = await Promise.all([
    prisma.diaDAssignacio.findMany({ where, include: includeAssignacio, orderBy: [{ createdAt: "asc" }], take: 20000 }),
    prisma.diaDAssignacio.findMany({ where: { eleccioId: e.id }, select: { id: true, personaId: true, rol: true, mesaId: true, colegiId: true, municipiIne: true, torn: true } }),
    prisma.diaDMesa.count({ where: { eleccioId: e.id } }),
    prisma.diaDMesa.count({ where: { eleccioId: e.id, assignacions: { some: { rol: { in: ["INTERVENTOR", "INTERVENTOR_SUPLENT"] } } } } }),
  ]);
  const ids = new Set(rows.map((r) => r.id));
  const conflictes = conflictesAssignacions(totes).filter((c) => c.assignacioIds.some((a) => ids.has(a)));
  return json<AssignacionsResposta>({
    items: rows.map((a) => assignacioDTO(a, e.tipus)),
    conflictes,
    terminiInterventorsTancat: terminiInterventorsTancat(e.data, new Date()),
    resum: { meses, mesesAmbInterventor, senseInterventor: meses - mesesAmbInterventor },
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.persones", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = assignacioCreaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const persona = await prisma.diaDPersona.findFirst({ where: { id: d.personaId, eleccioId: e.id, actiu: true }, select: { id: true } });
  if (!persona) return errorResponse("Persona no trobada", "NOT_FOUND", 404);
  const esInterventor = d.rol === "INTERVENTOR" || d.rol === "INTERVENTOR_SUPLENT";
  const meta = metaReq(req);
  if (esInterventor && terminiInterventorsTancat(e.data, new Date())) {
    const potForcar = d.forcar && (await hasPermission(user.id, user.role, "diad.configuracio", "EDIT"));
    if (!potForcar) {
      return errorResponse("Ha passat el termini de nomenament d'interventors (3 dies abans, art. 78.1 LOREG): només es poden afegir apoderats", "TERMINI_INTERVENTORS", 409);
    }
    await audit({ userId: user.id, userEmail: user.email, action: "DIAD_TERMINI_FORCAT", resource: "DiaDAssignacio", resourceId: null, details: { eleccioId: e.id, personaId: d.personaId, rol: d.rol }, severity: "WARN", ...meta });
  }
  const desti = await validaDestiAssignacio(e.id, d);
  if (!desti.ok) return errorResponse(desti.error, desti.code, desti.status);
  const a = await prisma.diaDAssignacio.create({
    data: {
      eleccioId: e.id,
      personaId: d.personaId,
      rol: d.rol,
      mesaId: d.mesaId ?? null,
      colegiId: desti.colegiId,
      municipiIne: desti.municipiIne,
      torn: d.torn ?? "COMPLET",
      estatAcreditacio: d.estatAcreditacio ?? "PENDENT_DADES",
    },
    include: includeAssignacio,
  });
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_ASSIGNACIO_CREATE", resource: "DiaDAssignacio", resourceId: a.id, details: { eleccioId: e.id, personaId: a.personaId, rol: a.rol, mesaId: a.mesaId, colegiId: a.colegiId }, ...meta });
  return json<Assignacio>(assignacioDTO(a, e.tipus), { status: 201 });
}
