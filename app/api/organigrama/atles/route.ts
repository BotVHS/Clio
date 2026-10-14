import { NextRequest, NextResponse } from "next/server";
import type { Prisma, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { esAmbitIdValid } from "@/lib/atles-ambits";
import { accesAtlesUsuari, empremtaTotal, ErrorVincle, generaPerVincle } from "@/lib/atles-organigrama-servei";
import { ABASTOS_ORGANIGRAMA, NIVELLS_ARBRE, ambitOrganigramaDeNivell, empremta, nomOrganigramaAtles, type OrganigramaAtlesLlista } from "@/lib/atles-organigrama";

export const dynamic = "force-dynamic";

/**
 * GET /api/organigrama/atles?ambit=&organ= — organigrames vinculats a un àmbit o a un
 * òrgan de l'Atles (botó «Veure a l'Organigrama» de les fitxes).
 */
export async function GET(req: NextRequest) {
  const perm = await checkPermission("organigrama", "VIEW");
  if (!perm.ok) return perm.response;
  const u = perm.session.user;
  const ambit = req.nextUrl.searchParams.get("ambit")?.slice(0, 64) || null;
  const organ = req.nextUrl.searchParams.get("organ")?.slice(0, 64) || null;
  if (!ambit && !organ) return errorResponse("Cal indicar l'àmbit o l'òrgan", "VALIDATION_ERROR", 400);
  const files = await prisma.organigrama.findMany({
    where: { arxivat: false, atlesAbast: { not: null }, OR: [...(ambit ? [{ atlesAmbitId: ambit }] : []), ...(organ ? [{ atlesOrganId: organ }] : [])] },
    select: { id: true, nom: true, atlesAbast: true, atlesAmbitId: true, atlesOrganId: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
    take: 20,
  });
  const [potEditar, acces] = await Promise.all([hasPermission(u.id, u.role, "organigrama", "EDIT"), accesAtlesUsuari(u.id, u.role as Role)]);
  const resposta: OrganigramaAtlesLlista = {
    organigrames: files.map((f) => ({ id: f.id, nom: f.nom, abast: f.atlesAbast as "ORGAN" | "AMBIT" | "ARBRE", ambitId: f.atlesAmbitId, organId: f.atlesOrganId, updatedAt: f.updatedAt.toISOString() })),
    potCrear: potEditar && acces.organs,
  };
  return NextResponse.json(resposta);
}

const creaSchema = z
  .object({
    abast: z.enum(ABASTOS_ORGANIGRAMA as unknown as ["ORGAN", "AMBIT", "ARBRE"]),
    ambitId: z.string().max(64).optional(),
    organId: z.string().max(64).optional(),
    nivell: z.enum(NIVELLS_ARBRE).optional(),
    nom: z.string().trim().min(1).max(160).optional(),
  })
  .refine((v) => (v.abast === "ORGAN" ? !!v.organId : !!v.ambitId && esAmbitIdValid(v.ambitId)), { message: "Falta l'òrgan o l'àmbit de l'Atles" });

/**
 * POST /api/organigrama/atles — crea un organigrama VINCULAT a l'Atles (un òrgan, els
 * òrgans d'un àmbit o l'estructura d'un àmbit i els seus descendents). Requereix
 * organigrama EDIT i atles.organs VIEW; només hi entra el que és dins l'abast de l'usuari.
 * Per a un òrgan, si ja n'hi ha un de vinculat, el retorna.
 */
export async function POST(req: NextRequest) {
  const perm = await checkPermission("organigrama", "EDIT");
  if (!perm.ok) return perm.response;
  const u = perm.session.user;
  const acces = await accesAtlesUsuari(u.id, u.role as Role);
  if (!acces.organs) return errorResponse("Cal el permís de veure els òrgans de l'Atles per crear-ne un organigrama", "FORBIDDEN", 403);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos de la petició invàlid", "VALIDATION_ERROR", 400);
  }
  const p = creaSchema.safeParse(body);
  if (!p.success) return zodErrorResponse(p.error);
  const v = p.data;

  if (v.abast === "ORGAN") {
    const ja = await prisma.organigrama.findFirst({ where: { atlesOrganId: v.organId, atlesAbast: "ORGAN", arxivat: false }, select: { id: true, nom: true } });
    if (ja) return NextResponse.json({ ...ja, existent: true });
  }
  const vincle = { atlesAbast: v.abast, atlesAmbitId: v.abast === "ORGAN" ? null : v.ambitId!, atlesOrganId: v.abast === "ORGAN" ? v.organId! : null, atlesNivell: v.abast === "ARBRE" ? v.nivell ?? "LOCAL" : null };
  let gen: Awaited<ReturnType<typeof generaPerVincle>>;
  try {
    gen = await generaPerVincle(vincle, acces.abast);
  } catch (e) {
    if (e instanceof ErrorVincle) return errorResponse(e.message, e.code, e.status);
    throw e;
  }
  let ambitId = vincle.atlesAmbitId;
  if (v.abast === "ORGAN") ambitId = (await prisma.atlesOrgan.findUnique({ where: { id: v.organId! }, select: { ambitId: true } }))?.ambitId ?? null;
  const doc = gen.doc;
  const creat = await prisma.organigrama.create({
    data: {
      nom: v.nom ?? nomOrganigramaAtles(v.abast, gen.nom, vincle.atlesNivell),
      descripcio: "Generat des de l'Atles: els òrgans, càrrecs i persones es mantenen a l'Atles; aquí se'n mostra una vista que es pot sincronitzar.",
      ambit: v.abast === "ARBRE" ? "NACIONAL" : ambitOrganigramaDeNivell(gen.nivell),
      territori: gen.ambitNom,
      dades: doc as unknown as Prisma.InputJsonValue,
      creatPerId: u.id,
      editatPerId: u.id,
      ...vincle,
      atlesAmbitId: ambitId,
      atlesHash: acces.abast.total ? empremta(gen.doc) : await empremtaTotal(vincle),
      atlesSincronitzatAt: new Date(),
    },
    select: { id: true, nom: true },
  });
  if (v.abast === "ORGAN") await prisma.atlesOrgan.updateMany({ where: { id: v.organId!, organigramaId: null }, data: { organigramaId: creat.id } });
  await audit({
    userId: u.id,
    userEmail: u.email,
    action: "ORGANIGRAMA_ATLES_CREATE",
    resource: "Organigrama",
    resourceId: creat.id,
    details: { abast: v.abast, ambitId, organId: vincle.atlesOrganId, nivell: vincle.atlesNivell, nodes: gen.doc.nodes.length },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  }).catch(() => null);
  return NextResponse.json({ ...creat, existent: false }, { status: 201 });
}
