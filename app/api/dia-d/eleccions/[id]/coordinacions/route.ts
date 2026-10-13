/**
 * GET  /api/dia-d/eleccions/[id]/coordinacions — coordinadors i àmbits (diad.coordinacio VIEW).
 *      ?mesaId= afegeix la cadena d'escalada d'aquella mesa; ?nivell= filtra.
 * POST /api/dia-d/eleccions/[id]/coordinacions — nou coordinador d'un àmbit (diad.coordinacio EDIT).
 *      Un àmbit només pot tenir un titular (`principal`).
 */
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { coordinacioCreaSchema, zNivell } from "@/lib/diad-schemas";
import { carregaEleccio, coordinacionsActives, cosInvalid, json, llegeixJson, metaReq, noTrobat, ubicacioMesa } from "@/lib/diad";
import { coordinacioDTO } from "@/lib/diad-assignacions";
import { cadenaEscalada, refAmbit } from "@/lib/diad-core";
import { etiquetaAmbit } from "@/lib/diad-territori";
import type { Coordinacio, CoordinacionsResposta, GraoCadena } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.coordinacio", "VIEW");
  if (!perm.ok) return perm.response;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const sp = req.nextUrl.searchParams;
  const where: Prisma.DiaDCoordinacioWhereInput = { eleccioId: e.id };
  const nivell = zNivell.safeParse(sp.get("nivell"));
  if (nivell.success) where.nivell = nivell.data;
  const rows = await prisma.diaDCoordinacio.findMany({ where, include: { persona: { select: { nom: true, telefonXifrat: true } } }, orderBy: [{ nivell: "asc" }, { principal: "desc" }] });
  const colegis = new Map((await prisma.diaDColegi.findMany({ where: { eleccioId: e.id }, select: { id: true, nom: true } })).map((c) => [c.id, c.nom]));
  const oberts = { estat: { in: ["OBERTA", "PRESA", "EN_CURS"] as ("OBERTA" | "PRESA" | "EN_CURS")[] }, eleccioId: e.id, assignadaAId: { in: rows.map((r) => r.personaId) } };
  const [ci, cs] = await Promise.all([
    prisma.diaDIncidencia.groupBy({ by: ["assignadaAId"], where: oberts, _count: { _all: true } }),
    prisma.diaDSollicitud.groupBy({ by: ["assignadaAId"], where: oberts, _count: { _all: true } }),
  ]);
  const carrega = new Map<string, number>();
  for (const g of [...ci, ...cs]) if (g.assignadaAId) carrega.set(g.assignadaAId, (carrega.get(g.assignadaAId) ?? 0) + g._count._all);
  const items = await Promise.all(rows.map((r) => coordinacioDTO(r, colegis, carrega)));

  let cadena: GraoCadena[] | null = null;
  const mesaId = sp.get("mesaId");
  if (mesaId) {
    const m = await prisma.diaDMesa.findFirst({ where: { id: mesaId, eleccioId: e.id } });
    if (!m) return noTrobat("Mesa");
    const coords = await coordinacionsActives(e.id);
    const noms = new Map(rows.map((r) => [r.personaId, r.persona.nom]));
    cadena = cadenaEscalada(ubicacioMesa(m), coords, new Date()).map((g) => ({
      ambit: { ...g.ambit, etiqueta: etiquetaAmbit(g.ambit, g.ambit.colegiId ? colegis.get(g.ambit.colegiId) : null) },
      coordinadors: g.coordinadors.map((p) => ({ personaId: p, nom: noms.get(p) ?? "—" })),
    }));
  }
  const [municipis, colegisTots] = await Promise.all([
    prisma.diaDMesa.findMany({ where: { eleccioId: e.id }, distinct: ["municipiIne"], select: { municipiIne: true } }),
    prisma.diaDColegi.findMany({ where: { eleccioId: e.id }, select: { id: true } }),
  ]);
  const ambCoord = new Set(rows.filter((r) => r.actiu && r.nivell === "MUNICIPI").map((r) => r.municipiIne));
  const colegisAmb = new Set(rows.filter((r) => r.actiu && r.nivell === "COLEGI").map((r) => r.colegiId));
  return json<CoordinacionsResposta>({
    items,
    cadena,
    cobertura: {
      municipisAmbMeses: municipis.length,
      municipisAmbCoordinador: municipis.filter((m) => ambCoord.has(m.municipiIne)).length,
      colegisSenseCoordinador: colegisTots.filter((c) => !colegisAmb.has(c.id)).length,
    },
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.coordinacio", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = coordinacioCreaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const persona = await prisma.diaDPersona.findFirst({ where: { id: d.personaId, eleccioId: e.id, actiu: true }, select: { id: true } });
  if (!persona) return errorResponse("Persona no trobada", "NOT_FOUND", 404);
  // Només la referència del nivell
  const ref = {
    vegueriaCodi: d.nivell === "VEGUERIA" ? d.vegueriaCodi ?? null : null,
    comarcaCodi: d.nivell === "COMARCA" ? d.comarcaCodi ?? null : null,
    municipiIne: d.nivell === "MUNICIPI" ? d.municipiIne ?? null : null,
    colegiId: d.nivell === "COLEGI" ? d.colegiId ?? null : null,
  };
  if (ref.colegiId && !(await prisma.diaDColegi.findFirst({ where: { id: ref.colegiId, eleccioId: e.id }, select: { id: true } }))) {
    return errorResponse("Col·legi no trobat", "NOT_FOUND", 404);
  }
  const mateixAmbit = { eleccioId: e.id, nivell: d.nivell, ...ref, actiu: true };
  if (await prisma.diaDCoordinacio.findFirst({ where: { ...mateixAmbit, personaId: d.personaId }, select: { id: true } })) {
    return errorResponse("Aquesta persona ja coordina aquest àmbit", "DUPLICAT", 409);
  }
  if (d.principal) {
    const titular = await prisma.diaDCoordinacio.findFirst({ where: { ...mateixAmbit, principal: true }, include: { persona: { select: { nom: true } } } });
    if (titular) return errorResponse(`Aquest àmbit ja té titular: ${titular.persona.nom}`, "TITULAR_EXISTENT", 409);
  }
  const c = await prisma.diaDCoordinacio.create({
    data: {
      eleccioId: e.id,
      personaId: d.personaId,
      nivell: d.nivell,
      ...ref,
      principal: d.principal ?? false,
      actiu: d.actiu ?? true,
      tornInici: d.tornInici ? new Date(d.tornInici) : null,
      tornFi: d.tornFi ? new Date(d.tornFi) : null,
    },
    include: { persona: { select: { nom: true, telefonXifrat: true } } },
  });
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_COORDINACIO_CREATE", resource: "DiaDCoordinacio", resourceId: c.id, details: { eleccioId: e.id, personaId: c.personaId, nivell: c.nivell, ref: refAmbit(c) }, ...metaReq(req) });
  const colegis = new Map<string, string>();
  if (c.colegiId) {
    const col = await prisma.diaDColegi.findUnique({ where: { id: c.colegiId }, select: { nom: true } });
    if (col) colegis.set(c.colegiId, col.nom);
  }
  return json<Coordinacio>(await coordinacioDTO(c, colegis, new Map()), { status: 201 });
}
