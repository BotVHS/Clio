/**
 * GET  /api/public/dia-d/fils/[tipus]/[id]/missatges — fil d'una incidència o sol·licitud.
 *      Les notes internes només les reben els coordinadors (separació a l'API, no només a la UI).
 * POST /api/public/dia-d/fils/[tipus]/[id]/missatges — respon (o nota interna). Una resposta
 *      d'un coordinador compta com a primera resposta i atura l'escalada automàtica.
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { missatgeFilSchema } from "@/lib/diad-schemas";
import { cosInvalid, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import { autorAudit, requireActorDiaD, type ActorDiaD } from "@/lib/diad-acces";
import { carregaElement } from "@/lib/diad-triatge";
import type { ElementCua, FilResposta, KindElement, MissatgeFil } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { tipus: string; id: string } };

function kindDe(t: string): KindElement | null {
  return t === "incidencia" ? "INCIDENCIA" : t === "sollicitud" ? "SOLLICITUD" : null;
}

/**
 * Coordinador que gestiona l'element (o war room): pot veure i escriure notes internes.
 * Si l'element és visible per a algú que no l'ha creat, és perquè és dins el seu àmbit o
 * li han assignat. El creador mai veu les notes internes del seu propi element.
 */
function veuIntern(a: ActorDiaD, el: ElementCua): boolean {
  if (a.warroom) return true;
  const esCreador = !!a.personaId && el.creadaPer?.id === a.personaId;
  if (esCreador) return false;
  return a.ambits.length > 0 || (!!a.clauAssignacio && el.assignadaA?.id === a.clauAssignacio);
}

async function llegeix(kind: KindElement, id: string, a: ActorDiaD, intern: boolean): Promise<MissatgeFil[]> {
  const rows = await prisma.diaDMissatgeFil.findMany({
    where: { ...(kind === "INCIDENCIA" ? { incidenciaId: id } : { sollicitudId: id }), ...(intern ? {} : { intern: false }) },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
  return rows.map((m) => ({
    id: m.id,
    text: m.text,
    intern: m.intern,
    autor: m.autorNom,
    propi: (!!a.personaId && m.autorPersonaId === a.personaId) || (!a.personaId && !!a.userId && m.autorUserId === a.userId),
    createdAt: m.createdAt.toISOString(),
  }));
}

export async function GET(req: NextRequest, { params }: Params) {
  const kind = kindDe(params.tipus);
  if (!kind) return noTrobat("Fil");
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const el = await carregaElement(r.actor, kind, params.id);
  if (!el) return noTrobat("Element");
  return json<FilResposta>({ items: await llegeix(kind, el.id, r.actor, veuIntern(r.actor, el)) });
}

export async function POST(req: NextRequest, { params }: Params) {
  const kind = kindDe(params.tipus);
  if (!kind) return noTrobat("Fil");
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  if (!checkRateLimit(`diad-fil:${a.personaId ?? a.userId}`, 60, 60_000).allowed) return errorResponse("Massa peticions", "RATE_LIMITED", 429);
  const el = await carregaElement(a, kind, params.id);
  if (!el) return noTrobat("Element");
  if (!el.permisos.respondre) return errorResponse("No pots respondre aquest element", "FORBIDDEN", 403);
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = missatgeFilSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const coordinador = veuIntern(a, el);
  if (d.intern && !coordinador) return errorResponse("Només els coordinadors poden escriure notes internes", "FORBIDDEN", 403);
  const vincle = kind === "INCIDENCIA" ? { incidenciaId: el.id } : { sollicitudId: el.id };
  // Idempotència per clientId: comprovació i inserció sota un bloqueig transaccional per clau, perquè
  // dos enviaments simultanis del mateix missatge (cua sense connexió + reintent) no el dupliquin
  const creat = await prisma.$transaction(async (tx) => {
    if (d.clientId) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`diad-fil:${el.id}:${d.clientId}`}))`;
      const ja = await tx.diaDMissatgeFil.findFirst({ where: { ...vincle, clientId: d.clientId }, select: { id: true } });
      if (ja) return false;
    }
    await tx.diaDMissatgeFil.create({
      data: { ...vincle, autorPersonaId: a.personaId, autorUserId: a.personaId ? null : a.userId, autorNom: a.nomAutor, text: d.text, intern: !!d.intern, clientId: d.clientId ?? null },
    });
    return true;
  });
  if (!creat) return json<FilResposta>({ items: await llegeix(kind, el.id, a, coordinador) });
  const esCreador = !!a.personaId && el.creadaPer?.id === a.personaId;
  if (coordinador && !esCreador && !d.intern) {
    const data = { primeraRespostaAt: el.primeraRespostaAt ? undefined : new Date(), escalaAt: null };
    if (kind === "INCIDENCIA") await prisma.diaDIncidencia.update({ where: { id: el.id }, data });
    else await prisma.diaDSollicitud.update({ where: { id: el.id }, data });
  } else {
    // Toca l'element perquè aparegui als deltes de la cua
    if (kind === "INCIDENCIA") await prisma.diaDIncidencia.update({ where: { id: el.id }, data: { updatedAt: new Date() } });
    else await prisma.diaDSollicitud.update({ where: { id: el.id }, data: { updatedAt: new Date() } });
  }
  await audit({ ...autorAudit(a), action: "DIAD_FIL_MISSATGE", resource: kind === "INCIDENCIA" ? "DiaDIncidencia" : "DiaDSollicitud", resourceId: el.id, details: { eleccioId: a.eleccioId, intern: !!d.intern, coordinador, llargada: d.text.length }, ...metaReq(req) });
  return json<FilResposta>({ items: await llegeix(kind, el.id, a, coordinador) }, { status: 201 });
}
