import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { xifraContacte } from "@/lib/atles-contacte";
import { errorResponse } from "@/lib/api-utils";
import { aData, ambitNode, ambitRef, auditAtles, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit, potVeurePersona } from "@/lib/atles-api";
import { personaPatch } from "@/lib/atles-schemas";
import { contextFitxaMinima, dadesAnonimitzacio, nomComplet, potEditarNivell, potVeure } from "@/lib/atles-privacitat";
import { includeCarrec, vistaCarrec } from "@/lib/atles-vistes";
import type { AtlesPersonaDetall } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

async function detall(id: string, g: Parameters<typeof vistaCarrec>[1], complet: boolean): Promise<AtlesPersonaDetall | null> {
  const p = await prisma.atlesPersona.findUnique({
    where: { id },
    include: {
      ambit: { select: { id: true, tipus: true, codi: true, nom: true } },
      carrecs: { include: { ...includeCarrec, organ: { select: { nom: true } } }, orderBy: [{ dataFi: "asc" }, { dataInici: "desc" }] },
      candidatures: { include: { candidatura: { select: { id: true, eleccio: { select: { nom: true } }, ambit: { select: { id: true, tipus: true, codi: true, nom: true } } } } } },
    },
  });
  if (!p) return null;
  // Sense atles.persones: només el context visible (òrgans/candidatures), mai l'afiliació ni el contacte
  const vis = contextFitxaMinima({ visibilitat: p.visibilitat, teCarrecs: p.carrecs.length > 0, teCandidatures: p.candidatures.length > 0 }, g);
  if (!complet && !vis.visible) return null;
  const carrecsVisibles = complet || vis.carrecs ? p.carrecs : [];
  return {
    id: p.id,
    nom: nomComplet(p),
    sexe: complet || vis.sexe ? ((p.sexe as "D" | "H" | "X" | null) ?? null) : null,
    ambit: p.ambit ? ambitRef(p.ambit) : null,
    afiliat: complet ? p.afiliat : false,
    baixa: p.baixa ? p.baixa.toISOString() : null,
    carrecs: carrecsVisibles.filter((c) => !c.dataFi).map((c) => [c.tipusCarrec.nom, c.organ?.nom].filter(Boolean).join(" · ")),
    cognoms: p.anonimitzada ? null : p.cognoms,
    militantJoveId: complet ? p.militantJoveId : null,
    userId: complet ? p.userId : null,
    dataAfiliacio: complet && p.dataAfiliacio ? p.dataAfiliacio.toISOString().slice(0, 10) : null,
    quotaAlDia: complet ? p.quotaAlDia : null,
    visibilitat: p.visibilitat === "PUBLICA" ? "PUBLICA" : "PRIVADA",
    baseLegal: complet ? p.baseLegal : null,
    consentimentAt: complet && p.consentimentAt ? p.consentimentAt.toISOString() : null,
    notes: complet ? p.notes : null,
    teTelefon: complet && !!p.telefon,
    teEmail: complet && !!p.email,
    historialCarrecs: carrecsVisibles.map((c) => vistaCarrec(c, g)),
    candidatures: (complet || vis.candidatures ? p.candidatures : []).map((c) => ({ candidaturaId: c.candidatura.id, eleccio: c.candidatura.eleccio.nom, ambit: ambitRef(c.candidatura.ambit), ordre: c.ordre, suplent: c.suplent, estat: c.estat })),
  };
}

/**
 * GET /api/atles/persones/[id] — fitxa de persona. Amb atles.persones VIEW, completa (i
 * auditada); amb atles.organs/candidatures, la mínima. Mai inclou telèfon ni correu.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const { perm } = g.ctx;
  const complet = potVeure(perm.persones);
  if (!complet && !potVeure(perm.organs) && !potVeure(perm.candidatures)) return errorResponse("No tens accés a les persones de l'Atles", "FORBIDDEN", 403);
  const p = await prisma.atlesPersona.findUnique({ where: { id: params.id }, select: { ambitId: true } });
  if (!p) return noTrobat("Persona");
  if (!potVeurePersona(g.ctx, p.ambitId)) return foraAbast();
  const d = await detall(params.id, perm, complet);
  if (!d) return errorResponse("No tens accés a aquesta persona", "FORBIDDEN", 403);
  if (complet) await auditAtles(g.ctx, "ATLES_PERSONA_VIEW", "AtlesPersona", params.id);
  return NextResponse.json(d);
}

/** PATCH /api/atles/persones/[id] — requereix atles.persones EDIT. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.persones", "EDIT");
  if (!g.ok) return g.response;
  const p = await prisma.atlesPersona.findUnique({ where: { id: params.id }, select: { ambitId: true, anonimitzada: true } });
  if (!p) return noTrobat("Persona");
  if (p.anonimitzada) return errorResponse("Persona anonimitzada: no es pot modificar", "VALIDATION_ERROR", 400);
  if (!(p.ambitId ? potEditarAmbit(g.ctx, p.ambitId) : g.ctx.abast.total)) return foraAbast();
  const b = await cos(req, personaPatch);
  if (!b.ok) return b.response;
  const v = b.data;
  if (v.ambitId) {
    if (!(await ambitNode(v.ambitId))) return errorResponse("Àmbit desconegut", "VALIDATION_ERROR", 400);
    if (!potEditarAmbit(g.ctx, v.ambitId)) return foraAbast();
  }
  if (v.militantJoveId && (await prisma.atlesPersona.findFirst({ where: { militantJoveId: v.militantJoveId, id: { not: params.id } }, select: { id: true } }))) return errorResponse("Aquest militant jove ja està enllaçat amb una altra persona", "VALIDATION_ERROR", 400);
  if (v.userId && (await prisma.atlesPersona.findFirst({ where: { userId: v.userId, id: { not: params.id } }, select: { id: true } }))) return errorResponse("Aquest usuari ja està enllaçat amb una altra persona", "VALIDATION_ERROR", 400);
  const { dataAfiliacio, consentimentAt, baixa, telefon, email, ...resta } = v;
  await prisma.atlesPersona.update({
    where: { id: params.id },
    data: {
      ...resta,
      ...(telefon !== undefined ? { telefon: xifraContacte(telefon, "telefon") } : {}),
      ...(email !== undefined ? { email: xifraContacte(email, "email") } : {}),
      ...(dataAfiliacio !== undefined ? { dataAfiliacio: aData(dataAfiliacio) } : {}),
      ...(consentimentAt !== undefined ? { consentimentAt: aData(consentimentAt) } : {}),
      ...(baixa !== undefined ? { baixa: aData(baixa) } : {}),
    },
  });
  await auditAtles(g.ctx, "ATLES_PERSONA_UPDATE", "AtlesPersona", params.id, { camps: Object.keys(v) });
  await despresDeCanvi(g.ctx, [p.ambitId, v.ambitId]);
  return NextResponse.json(await detall(params.id, g.ctx.perm, true));
}

/**
 * DELETE /api/atles/persones/[id] — dret de supressió (RGPD): anonimitza la persona.
 * Els càrrecs i les candidatures històriques es conserven sense identitat, de manera
 * que els agregats no canvien. Els càrrecs vigents es cessen.
 */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.persones", "EDIT");
  if (!g.ok) return g.response;
  if (!potEditarNivell(g.ctx.perm.persones)) return errorResponse("Cal el permís atles.persones EDIT", "FORBIDDEN", 403);
  const p = await prisma.atlesPersona.findUnique({ where: { id: params.id }, select: { ambitId: true, anonimitzada: true } });
  if (!p) return noTrobat("Persona");
  if (!(p.ambitId ? potEditarAmbit(g.ctx, p.ambitId) : g.ctx.abast.total)) return foraAbast();
  if (p.anonimitzada) return NextResponse.json({ ok: true });
  const ara = new Date();
  await prisma.$transaction([
    prisma.atlesCarrec.updateMany({ where: { personaId: params.id, dataFi: null }, data: { dataFi: ara, motiuFi: "Supressió de dades (RGPD)" } }),
    prisma.atlesPersona.update({ where: { id: params.id }, data: { ...dadesAnonimitzacio(), baixa: ara } }),
  ]);
  await auditAtles(g.ctx, "ATLES_PERSONA_DELETE", "AtlesPersona", params.id, { motiu: "anonimitzacio" }, { severity: "WARN" });
  await despresDeCanvi(g.ctx, [p.ambitId]);
  return NextResponse.json({ ok: true });
}
