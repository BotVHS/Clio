import { NextResponse, type NextRequest } from "next/server";
import type { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ambitRef, calcul, dia, foraAbast, guarda, iso, noTrobat, permisosResposta, potEditarAmbit, potVeureAmbit } from "@/lib/atles-api";
import { agregatDeAmbit, estatRef } from "@/lib/atles-agregats";
import { midaLlista, modeParitat } from "@/lib/atles-candidatura";
import { reglaDeEleccio } from "@/lib/atles-estats";
import { carrecsTerritorialsDeNivell, nivellDeAmbit } from "@/lib/atles-organs";
import { estatDe } from "@/lib/atles-resum";
import { includeCandidatura, includeCarrec, includeRegidor, vistaActivitat, vistaAlerta, vistaCandidaturaResum, vistaCarrec, vistaObjectiu, vistaOrganResum, vistaRegidor, vistaImplantacio } from "@/lib/atles-vistes";
import { radarDe } from "@/lib/atles-api";
import { resolMunicipi, comarcaPerCodi } from "@/lib/territori-catalunya";
import { getMunicipiAccess, canEnterMunicipi } from "@/lib/municipi-access";
import type { AtlesFitxaAmbit, AtlesRadarFila } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/** GET /api/atles/ambits/[id]?eleccio= — fitxa completa d'un àmbit. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const id = decodeURIComponent(params.id);
  const { inst, ctx, alertes } = await calcul(req.nextUrl.searchParams.get("eleccio")?.slice(0, 64) || null);
  const a = ctx.ambits.get(id);
  if (!a) return noTrobat("Àmbit");
  // Els ancestres de l'abast (p. ex. Catalunya per a un coordinador comarcal) es poden
  // consultar només com a agregat del que l'usuari veu.
  const visible = potVeureAmbit(g.ctx, id);
  const esAncestre = !visible && !g.ctx.abast.total && g.ctx.abast.arrels.some((r) => ctx.arbre.ancestres(r).includes(id));
  if (!visible && !esAncestre) return foraAbast();
  const perm = g.ctx.perm;
  const d = inst.dades;

  const cami: AtlesFitxaAmbit["cami"] = [];
  for (let cur: string | null | undefined = a.parentId; cur; cur = ctx.ambits.get(cur)?.parentId) {
    const n = ctx.ambits.get(cur);
    if (!n) break;
    cami.unshift(ambitRef(n));
  }

  const m = a.tipus === "MUNICIPI" && a.municipiIne ? resolMunicipi(a.municipiIne) : null;
  const territori: AtlesFitxaAmbit["territori"] = m
    ? {
        ine: m.ine,
        idescat: m.idescat,
        comarca: { codi: m.comarcaCodi, nom: m.comarcaNom },
        vegueria: { codi: m.vegueriaCodi, nom: m.vegueriaNom },
        demarcacio: { codi: m.demarcacioCodi, nom: m.demarcacioNom },
        poblacio: m.poblacio,
        superficieKm2: m.superficieKm2,
        densitat: m.poblacio && m.superficieKm2 ? Math.round(m.poblacio / m.superficieKm2) : null,
      }
    : null;
  const pobLegal = ctx.ix.poblacio.get(id) ?? null;
  const mida = a.tipus === "MUNICIPI" ? midaLlista(pobLegal, d.parametres.suplentsRecomanats) : null;
  const marcLegal: AtlesFitxaAmbit["marcLegal"] = mida
    ? { ple: mida.ple, majoria: mida.majoria, llistesObertes: mida.llistesObertes, titularsMinimLegal: mida.titularsMinimLegal, suplentsMax: mida.suplentsMax, suplentsRecomanats: mida.suplentsRecomanats, paritat: modeParitat(pobLegal, reglaDeEleccio(d)) }
    : null;

  if (!visible) {
    // Ancestre: només capçalera i agregat del que és dins l'abast
    const resposta: AtlesFitxaAmbit = {
      ambit: { ...ambitRef(a), parentId: a.parentId, municipiIne: a.municipiIne ?? null, comarcaCodi: a.comarcaCodi ?? null, vegueriaCodi: a.vegueriaCodi ?? null, poblacio: a.poblacio ?? null, fora: true },
      cami, territori, marcLegal, implantacio: null, organs: [], carrecsTerritorials: [], candidatura: null, regidors: [], espaiMunicipal: null, resultats: [], objectius: [], activitat: [], alertes: [],
      agregat: agregatDeAmbit(ctx, id, { perm, abast: g.ctx.abast, alertes }), radar: null, potEditar: false, permisos: await permisosResposta(g.ctx),
    };
    return NextResponse.json(resposta);
  }

  const [implRow, carrecsAmbit, candidatura, regidors, resultats, objectius, activitats, espai] = await Promise.all([
    prisma.atlesImplantacio.findUnique({ where: { ambitId: id }, select: { resum: true, motiuManual: true, responsableUserId: true, revisio: true, updatedAt: true } }),
    prisma.atlesCarrec.findMany({ where: { ambitId: id, organId: null, dataFi: null }, include: includeCarrec, orderBy: { ordre: "asc" } }),
    d.eleccio ? prisma.atlesCandidatura.findUnique({ where: { eleccioId_ambitId: { eleccioId: d.eleccio.id, ambitId: id } }, include: includeCandidatura }) : Promise.resolve(null),
    prisma.atlesRegidor.findMany({ where: { ambitId: id, estat: { not: "BAIXA" }, dataBaixa: null }, include: includeRegidor, orderBy: [{ govern: "desc" }, { nom: "asc" }] }),
    prisma.atlesResultat.findMany({ where: { ambitId: id }, include: { eleccio: { select: { id: true, tipus: true, nom: true, data: true } } }, orderBy: { eleccio: { data: "desc" } } }),
    prisma.atlesObjectiu.findMany({ where: { ambitId: id }, orderBy: [{ dataLimit: "asc" }] }),
    prisma.atlesActivitat.findMany({ where: { ambitId: id }, orderBy: { data: "desc" }, take: 20 }),
    a.municipiIne && a.tipus === "MUNICIPI" ? prisma.espaiMunicipal.findUnique({ where: { municipiIne: a.municipiIne }, select: { slug: true, nom: true } }) : Promise.resolve(null),
  ]);

  let espaiMunicipal: AtlesFitxaAmbit["espaiMunicipal"] = null;
  if (espai) {
    const acces = await getMunicipiAccess({ id: g.ctx.userId, role: g.ctx.role as Role }, espai.slug).catch(() => null);
    if (acces && canEnterMunicipi(acces)) espaiMunicipal = espai;
  }

  const est = estatDe(ctx, id);

  const organsIds = (ctx.ix.organsPerAmbit.get(id) ?? []).map((o) => o.id);
  const tipusCarrecCataleg = d.cataleg.tipusCarrec;
  const territorials = carrecsTerritorialsDeNivell(
    nivellDeAmbit(a.tipus),
    tipusCarrecCataleg,
    carrecsAmbit.map((c) => ({ id: c.id, tipusCarrecId: c.tipusCarrecId, organId: null, ambitId: c.ambitId, personaId: c.personaId, estat: c.estat, dataInici: c.dataInici, dataFi: c.dataFi, vacantDes: c.vacantDes, mandatNum: c.mandatNum }))
  ).map((t) => ({
    tipus: { id: t.tipus.id, clau: t.tipus.clau, nom: t.tipus.nom, categoria: t.tipus.categoria },
    carrecs: carrecsAmbit.filter((c) => c.tipusCarrecId === t.tipus.id).map((c) => vistaCarrec(c, perm)),
    vacant: t.vacant,
  }));
  // Càrrecs territorials assignats d'un tipus no previst per al nivell (es mostren igualment)
  for (const c of carrecsAmbit) {
    if (!territorials.some((t) => t.tipus.id === c.tipusCarrecId)) {
      territorials.push({ tipus: { id: c.tipusCarrec.id, clau: c.tipusCarrec.clau, nom: c.tipusCarrec.nom, categoria: c.tipusCarrec.categoria }, carrecs: [vistaCarrec(c, perm)], vacant: !c.personaId });
    }
  }

  const unitat = a.tipus === "MUNICIPI" || a.tipus === "BARRI" || a.tipus === "DISTRICTE" || a.tipus === "ALTRE";
  const subarbre = new Set(ctx.arbre.descendents(id));
  const alertesAmbit = alertes.filter((x) => (unitat ? x.ambitId === id : x.ambitId !== null && subarbre.has(x.ambitId))).slice(0, 100);

  let radar: AtlesRadarFila | null = null;
  if (a.tipus === "MUNICIPI") {
    const r = radarDe(ctx).find((x) => x.ambitId === id);
    if (r) radar = { ambitId: id, nom: a.nom, comarcaNom: a.comarcaCodi ? comarcaPerCodi(a.comarcaCodi)?.nom ?? null : null, poblacio: a.poblacio ?? null, estat: estatRef(est.estat), puntuacio: r.puntuacio, factors: r.factors, veinsForts: r.veinsForts };
  }

  const resposta: AtlesFitxaAmbit = {
    ambit: { ...ambitRef(a), parentId: a.parentId, municipiIne: a.municipiIne ?? null, comarcaCodi: a.comarcaCodi ?? null, vegueriaCodi: a.vegueriaCodi ?? null, poblacio: a.poblacio ?? null, fora: false },
    cami,
    territori,
    marcLegal,
    implantacio: vistaImplantacio(ctx, id, implRow, perm),
    organs: organsIds.map((oid) => vistaOrganResum(ctx, oid)).filter((x): x is NonNullable<typeof x> => !!x),
    carrecsTerritorials: territorials,
    candidatura: candidatura ? vistaCandidaturaResum(candidatura, ctx, perm, alertes) : null,
    regidors: regidors.map((r) => vistaRegidor(r, perm)),
    espaiMunicipal,
    resultats: resultats.map((r) => ({ eleccio: { id: r.eleccio.id, tipus: r.eleccio.tipus, nom: r.eleccio.nom, data: dia(r.eleccio.data)! }, vots: r.vots, percentatge: r.percentatge, regidors: r.regidors, posicio: r.posicio })),
    objectius: objectius.map((o) => vistaObjectiu(o, ctx)),
    activitat: activitats.map((x) => vistaActivitat(x, ctx.ambits, perm, g.ctx.userId)),
    alertes: alertesAmbit.map((x) => vistaAlerta(x, ctx.ambits)),
    agregat: agregatDeAmbit(ctx, id, { perm, abast: g.ctx.abast, alertes }),
    radar,
    potEditar: perm.atles === "EDIT" && potEditarAmbit(g.ctx, id),
    permisos: await permisosResposta(g.ctx),
  };
  return NextResponse.json(resposta);
}
