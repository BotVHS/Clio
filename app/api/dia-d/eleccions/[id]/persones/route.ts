/**
 * GET  /api/dia-d/eleccions/[id]/persones — llistat minimitzat (diad.persones VIEW)
 *      (?rol, q, municipiIne, assignat=si|no, acreditacio=<estat>, senseDni=1, actiu=0, limit, cursor)
 * POST /api/dia-d/eleccions/[id]/persones — alta (diad.persones EDIT). DNI i telèfon es xifren.
 */
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { personaCreaSchema, zEstatAcreditacio, zRol } from "@/lib/diad-schemas";
import { DadaInvalida, carregaEleccio, cosInvalid, esUnic, json, llegeixJson, metaReq, minimitzaPersona, noTrobat, xifraDadesPersona } from "@/lib/diad";
import type { Pagina, PersonaMinima } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.persones", "VIEW");
  if (!perm.ok) return perm.response;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const sp = req.nextUrl.searchParams;
  const where: Prisma.DiaDPersonaWhereInput = { eleccioId: e.id, actiu: sp.get("actiu") === "0" ? false : true };
  const rol = zRol.safeParse(sp.get("rol"));
  if (rol.success) where.rolPrincipal = rol.data;
  const q = sp.get("q")?.trim();
  if (q) where.nom = { contains: q, mode: "insensitive" };
  if (sp.get("municipiIne")) where.municipiIne = sp.get("municipiIne")!;
  if (sp.get("senseDni") === "1") where.dniHash = null;
  if (sp.get("assignat") === "si") where.assignacions = { some: {} };
  if (sp.get("assignat") === "no") where.assignacions = { none: {} };
  const acr = zEstatAcreditacio.safeParse(sp.get("acreditacio"));
  if (acr.success) where.assignacions = { some: { estatAcreditacio: acr.data } };
  const limit = Math.min(Math.max(Number(sp.get("limit")) || 200, 1), 500);
  const cursor = sp.get("cursor");
  const [rows, total] = await Promise.all([
    prisma.diaDPersona.findMany({
      where,
      orderBy: [{ nom: "asc" }, { id: "asc" }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { _count: { select: { assignacions: true } } },
    }),
    prisma.diaDPersona.count({ where }),
  ]);
  const pagina = rows.slice(0, limit);
  return json<Pagina<PersonaMinima>>({ items: pagina.map(minimitzaPersona), seguent: rows.length > limit ? pagina[pagina.length - 1].id : null, total });
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.persones", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = personaCreaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  let xifrat;
  try {
    xifrat = xifraDadesPersona({ dni: d.dni ?? undefined, telefon: d.telefon ?? undefined, email: d.email ?? undefined });
  } catch (err) {
    if (err instanceof DadaInvalida) return errorResponse(err.message, "VALIDATION_ERROR", 400);
    throw err;
  }
  if (d.userId) {
    const u = await prisma.user.findUnique({ where: { id: d.userId }, select: { id: true } });
    if (!u) return errorResponse("Usuari no trobat", "NOT_FOUND", 404);
  }
  try {
    const p = await prisma.diaDPersona.create({
      data: {
        eleccioId: e.id,
        nom: d.nom,
        rolPrincipal: d.rolPrincipal,
        municipiIne: d.municipiIne ?? null,
        userId: d.userId ?? null,
        notes: d.notes ?? null,
        consentimentAt: d.consentimentRecollit ? new Date() : null,
        creatPerId: user.id,
        ...xifrat,
      },
      include: { _count: { select: { assignacions: true } } },
    });
    await audit({
      userId: user.id,
      userEmail: user.email,
      action: "DIAD_PERSONA_CREATE",
      resource: "DiaDPersona",
      resourceId: p.id,
      details: { eleccioId: e.id, rol: p.rolPrincipal, ambDni: !!p.dniHash, ambTelefon: !!p.telefonHash },
      ...metaReq(req),
    });
    return json<PersonaMinima>(minimitzaPersona(p), { status: 201 });
  } catch (err) {
    if (esUnic(err)) return errorResponse("Ja hi ha una persona amb aquest DNI o aquest usuari en aquesta elecció", "DUPLICAT", 409);
    throw err;
  }
}
