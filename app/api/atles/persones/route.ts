import { NextResponse, type NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { xifraContacte } from "@/lib/atles-contacte";
import { errorResponse } from "@/lib/api-utils";
import { aData, ambitNode, ambitRef, auditAtles, cos, despresDeCanvi, filtreAbastPersones, foraAbast, guarda, potEditarAmbit } from "@/lib/atles-api";
import { personaCrea } from "@/lib/atles-schemas";
import { nomComplet, potEditarNivell, potVeure } from "@/lib/atles-privacitat";
import { normalitza } from "@/lib/atles-noms";
import { arbreAtles } from "@/lib/atles-access";
import type { AtlesPersonaResum, AtlesPersonesLlista } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * GET /api/atles/persones?q=&ambit=&limit=&cursor=
 *  - amb atles.persones ≥ VIEW: llista completa (mode COMPLET), sense contactes;
 *  - amb atles.organs o atles.candidatures EDIT: cerca mínima per assignar (mode CERCA,
 *    cal `q` de 2 lletres o més, màxim 20 resultats);
 *  - altrament, 403. Mai no s'envien telèfons ni correus (vegeu /persones/[id]/contacte).
 */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const { perm } = g.ctx;
  const complet = potVeure(perm.persones);
  const cerca = !complet && (potEditarNivell(perm.organs) || potEditarNivell(perm.candidatures));
  if (!complet && !cerca) return errorResponse("No tens accés a les persones de l'Atles", "FORBIDDEN", 403);
  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  if (cerca && q.length < 2) return errorResponse("Escriu almenys dues lletres per cercar", "VALIDATION_ERROR", 400);
  const ambit = sp.get("ambit");
  const limit = Math.min(cerca ? 20 : 200, Math.max(1, Number(sp.get("limit")) || 50));
  const cursor = sp.get("cursor");
  const where: Prisma.AtlesPersonaWhereInput = { AND: [filtreAbastPersones(g.ctx), { anonimitzada: false }] };
  if (ambit) {
    const { arbre } = await arbreAtles();
    (where.AND as Prisma.AtlesPersonaWhereInput[]).push({ ambitId: { in: arbre.descendents(ambit) } });
  }
  if (q) {
    const paraules = q.split(/\s+/).filter(Boolean).slice(0, 4);
    for (const p of paraules) (where.AND as Prisma.AtlesPersonaWhereInput[]).push({ OR: [{ nom: { contains: p, mode: "insensitive" } }, { cognoms: { contains: p, mode: "insensitive" } }] });
  }
  if (!sp.get("baixes")) (where.AND as Prisma.AtlesPersonaWhereInput[]).push({ baixa: null });
  const files = await prisma.atlesPersona.findMany({
    where,
    select: {
      id: true, nom: true, cognoms: true, sexe: true, afiliat: true, baixa: true, anonimitzada: true,
      ambit: { select: { id: true, tipus: true, codi: true, nom: true } },
      carrecs: { where: { dataFi: null }, select: { tipusCarrec: { select: { nom: true } }, organ: { select: { nom: true } }, ambit: { select: { nom: true } } }, take: 5 },
    },
    orderBy: [{ cognoms: "asc" }, { nom: "asc" }, { id: "asc" }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const mesQ = normalitza(q);
  const persones: AtlesPersonaResum[] = files.slice(0, limit).map((p) => ({
    id: p.id,
    nom: nomComplet(p),
    sexe: complet || potVeure(perm.candidatures) ? ((p.sexe as "D" | "H" | "X" | null) ?? null) : null,
    ambit: p.ambit ? ambitRef(p.ambit) : null,
    afiliat: complet ? p.afiliat : false,
    baixa: p.baixa ? p.baixa.toISOString() : null,
    carrecs: complet || potVeure(perm.organs) ? p.carrecs.map((c) => [c.tipusCarrec.nom, c.organ?.nom ?? c.ambit?.nom].filter(Boolean).join(" · ")) : [],
  }));
  if (cerca && mesQ) persones.sort((a, b) => Number(!normalitza(a.nom ?? "").startsWith(mesQ)) - Number(!normalitza(b.nom ?? "").startsWith(mesQ)));
  if (complet && !q && persones.length) {
    await auditAtles(g.ctx, "ATLES_PERSONES_LIST", "AtlesPersona", null, { ambit, n: persones.length });
  }
  const resposta: AtlesPersonesLlista = { persones, mode: complet ? "COMPLET" : "CERCA", seguent: files.length > limit ? files[limit - 1].id : null };
  return NextResponse.json(resposta);
}

/**
 * POST /api/atles/persones — crea una persona. Amb atles.persones EDIT, totes les dades;
 * amb atles.organs/candidatures EDIT, només les mínimes (sense contacte ni notes) per
 * poder-la assignar a un càrrec o llista.
 */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const { perm } = g.ctx;
  const completa = potEditarNivell(perm.persones);
  if (!completa && !potEditarNivell(perm.organs) && !potEditarNivell(perm.candidatures)) return errorResponse("No tens permís per crear persones", "FORBIDDEN", 403);
  const b = await cos(req, personaCrea);
  if (!b.ok) return b.response;
  const v = b.data;
  if (!completa && (v.telefon || v.email || v.notes)) return errorResponse("Les dades de contacte requereixen el permís atles.persones", "FORBIDDEN", 403);
  // L'afiliació (art. 9 RGPD) i els vincles amb comptes o militants també requereixen atles.persones
  if (!completa && (v.afiliat || v.dataAfiliacio || v.quotaAlDia != null || v.baseLegal || v.consentimentAt || v.militantJoveId || v.userId)) {
    return errorResponse("L'afiliació i els vincles de la persona requereixen el permís atles.persones", "FORBIDDEN", 403);
  }
  if (v.ambitId) {
    if (!(await ambitNode(v.ambitId))) return errorResponse("Àmbit desconegut", "VALIDATION_ERROR", 400);
    if (!potEditarAmbit(g.ctx, v.ambitId)) return foraAbast();
  } else if (!g.ctx.abast.total) return errorResponse("Cal indicar l'àmbit de la persona", "VALIDATION_ERROR", 400);
  if (v.militantJoveId && (await prisma.atlesPersona.findUnique({ where: { militantJoveId: v.militantJoveId }, select: { id: true } }))) return errorResponse("Aquest militant jove ja està enllaçat amb una altra persona", "VALIDATION_ERROR", 400);
  if (v.userId && (await prisma.atlesPersona.findUnique({ where: { userId: v.userId }, select: { id: true } }))) return errorResponse("Aquest usuari ja està enllaçat amb una altra persona", "VALIDATION_ERROR", 400);
  const p = await prisma.atlesPersona.create({
    data: {
      nom: v.nom,
      cognoms: v.cognoms ?? null,
      sexe: v.sexe ?? null,
      telefon: completa ? xifraContacte(v.telefon, "telefon") ?? null : null,
      email: completa ? xifraContacte(v.email, "email") ?? null : null,
      ambitId: v.ambitId ?? null,
      afiliat: v.afiliat ?? false,
      dataAfiliacio: aData(v.dataAfiliacio) ?? null,
      quotaAlDia: v.quotaAlDia ?? null,
      visibilitat: v.visibilitat ?? "PRIVADA",
      baseLegal: v.baseLegal ?? (v.afiliat ? "ART_9_2_D" : null),
      consentimentAt: aData(v.consentimentAt) ?? null,
      militantJoveId: v.militantJoveId ?? null,
      userId: v.userId ?? null,
      notes: completa ? v.notes ?? null : null,
      creatPerId: g.ctx.userId,
    },
    select: { id: true, nom: true, cognoms: true, sexe: true, afiliat: true, baixa: true, anonimitzada: true, ambit: { select: { id: true, tipus: true, codi: true, nom: true } } },
  });
  await auditAtles(g.ctx, "ATLES_PERSONA_CREATE", "AtlesPersona", p.id, { ambitId: v.ambitId ?? null, afiliat: v.afiliat ?? false, ambContacte: !!(v.telefon || v.email) });
  await despresDeCanvi(g.ctx, [v.ambitId]);
  const resum: AtlesPersonaResum = { id: p.id, nom: nomComplet(p), sexe: (p.sexe as "D" | "H" | "X" | null) ?? null, ambit: p.ambit ? ambitRef(p.ambit) : null, afiliat: p.afiliat, baixa: null, carrecs: [] };
  return NextResponse.json(resum, { status: 201 });
}

