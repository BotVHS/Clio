/**
 * Servei del mòdul Investigació (NOMÉS servidor): operacions sobre la BD compartides
 * per les rutes API (/api/investigacio/*) i les eines MCP (lib/mcp-tools-investigacio.ts).
 * Els permisos es comproven a les capes de dalt.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { construeixGraf, type EnllacEntrada, type EntitatEntrada, type Graf } from "./graf";
import { clauNom, clauVariants, comparaNoms, normalitza, normalitzaCif } from "./noms";
import { cercaDatoscif, carrecs as carrecsDatoscif, actes as actesDatoscif, fitxa as fitxaDatoscif, urlFitxa } from "./datoscif";
import { asseguraEntitats, desaActes, desaFitxa, desaPaginaCarrecs, type Mandat } from "./desa";
import { iniciaRastreig } from "./rastreig";
import { llegeixParametres, zParametres, type ParametresInvestigacio } from "./parametres";
import { categoriaCarrec, dataIso } from "./carrecs";

export class ErrorInvestigacio extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export const TIPUS_MARCA = ["SOSPITOS", "CONTRINCANT", "ADJUDICATARI", "CARREC_PUBLIC", "INTERES", "DESCARTAT", "NOTA", "FIXAT"] as const;
export type TipusMarca = (typeof TIPUS_MARCA)[number];

// ─── Investigacions ────────────────────────────────────────────────────────────

export async function llistaInvestigacions(opts: { arxivades?: boolean } = {}) {
  const invs = await prisma.invInvestigacio.findMany({
    where: { arxivada: !!opts.arxivades },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true, nom: true, descripcio: true, origenId: true, parametres: true, arxivada: true, createdAt: true, updatedAt: true, creatPerId: true,
      _count: { select: { entitats: true, marques: true } },
      rastreigs: { orderBy: { iniciatAt: "desc" }, take: 1, select: { id: true, estat: true, nodesVisitats: true, motiuFi: true, ultimError: true, heartbeatAt: true } },
    },
  });
  const origens = await prisma.invEntitat.findMany({ where: { id: { in: invs.map((i) => i.origenId).filter((x): x is string => !!x) } }, select: { id: true, nom: true, tipus: true, slug: true } });
  const perId = new Map(origens.map((o) => [o.id, o]));
  return invs.map(({ _count, rastreigs, ...i }) => ({
    ...i,
    origen: i.origenId ? perId.get(i.origenId) ?? null : null,
    nodes: _count.entitats,
    marques: _count.marques,
    rastreig: rastreigs[0] ?? null,
  }));
}

export interface NovaInvestigacio {
  nom?: string | null;
  descripcio?: string | null;
  origen: { slug: string; nom: string; tipus: "EMPRESA" | "PERSONA" };
  parametres?: Partial<ParametresInvestigacio>;
  iniciar?: boolean;
  userId?: string | null;
}

export async function creaInvestigacio(d: NovaInvestigacio) {
  const params = zParametres.parse(d.parametres ?? {});
  const ids = await asseguraEntitats([{ slug: d.origen.slug, nom: d.origen.nom, tipus: d.origen.tipus }]);
  const origenId = ids.get(d.origen.slug)!;
  const inv = await prisma.invInvestigacio.create({
    data: {
      nom: d.nom?.trim() || d.origen.nom, descripcio: d.descripcio ?? null, origenId, parametres: params as Prisma.InputJsonValue, creatPerId: d.userId ?? null,
      entitats: { create: { entitatId: origenId, nivell: 0, restant: params.profunditat, estat: "PENDENT", afegidaPer: "MANUAL" } },
    },
    select: { id: true, nom: true },
  });
  let rastreigId: string | null = null;
  if (d.iniciar !== false) rastreigId = await iniciaRastreig(inv.id, { userId: d.userId });
  return { ...inv, rastreigId };
}

export async function obtenirInvestigacio(id: string) {
  const inv = await prisma.invInvestigacio.findUnique({ where: { id } });
  if (!inv) throw new ErrorInvestigacio("Investigació no trobada", 404);
  return { ...inv, parametres: llegeixParametres(inv.parametres), estat: await estatRastreig(id) };
}

export async function actualitzaInvestigacio(id: string, d: { nom?: string; descripcio?: string | null; parametres?: Partial<ParametresInvestigacio>; vista?: unknown; arxivada?: boolean }) {
  const inv = await prisma.invInvestigacio.findUnique({ where: { id }, select: { parametres: true } });
  if (!inv) throw new ErrorInvestigacio("Investigació no trobada", 404);
  return prisma.invInvestigacio.update({
    where: { id },
    data: {
      ...(d.nom !== undefined ? { nom: d.nom.trim() || "Investigació" } : {}),
      ...(d.descripcio !== undefined ? { descripcio: d.descripcio } : {}),
      ...(d.parametres ? { parametres: zParametres.parse({ ...llegeixParametres(inv.parametres), ...d.parametres }) as Prisma.InputJsonValue } : {}),
      ...(d.vista !== undefined ? { vista: d.vista as Prisma.InputJsonValue } : {}),
      ...(d.arxivada !== undefined ? { arxivada: d.arxivada } : {}),
    },
    select: { id: true, nom: true, descripcio: true, parametres: true, arxivada: true, updatedAt: true },
  });
}

export async function eliminaInvestigacio(id: string) {
  await prisma.invInvestigacio.delete({ where: { id } });
}

export async function estatRastreig(investigacioId: string) {
  const [r, perEstat] = await Promise.all([
    prisma.invRastreig.findFirst({ where: { investigacioId }, orderBy: { iniciatAt: "desc" } }),
    prisma.invInvestigacioEntitat.groupBy({ by: ["estat"], where: { investigacioId }, _count: true }),
  ]);
  const comptes = Object.fromEntries(perEstat.map((p) => [p.estat, p._count])) as Record<string, number>;
  const total = Object.values(comptes).reduce((a, b) => a + b, 0);
  return {
    rastreig: r && {
      id: r.id, estat: r.estat, parametres: r.parametres, nodesVisitats: r.nodesVisitats, peticions: r.peticions, errors: r.errors,
      ultimError: r.ultimError, motiuFi: r.motiuFi, iniciatAt: r.iniciatAt, acabatAt: r.acabatAt, heartbeatAt: r.heartbeatAt,
    },
    nodes: total,
    pendents: (comptes.PENDENT ?? 0) + (comptes.FENT ?? 0),
    fets: comptes.FET ?? 0,
    fulles: comptes.FULLA ?? 0,
    errors: comptes.ERROR ?? 0,
  };
}

// ─── Graf ──────────────────────────────────────────────────────────────────────

export async function obtenirGraf(investigacioId: string, opts: { fusionar?: boolean } = {}): Promise<Graf & { origenId: string | null }> {
  const inv = await prisma.invInvestigacio.findUnique({ where: { id: investigacioId }, select: { origenId: true } });
  if (!inv) throw new ErrorInvestigacio("Investigació no trobada", 404);
  const membres = await prisma.invInvestigacioEntitat.findMany({
    where: { investigacioId },
    select: {
      nivell: true, estat: true, ocult: true,
      entitat: {
        select: {
          id: true, slug: true, nom: true, tipus: true, identitatId: true, robinson: true, estatEmpresa: true, cif: true, municipi: true, provincia: true,
          adreca: true, codiPostal: true, dades: true, identitat: { select: { nomCanonic: true } },
          marques: { where: { OR: [{ investigacioId }, { investigacioId: null }] }, select: { tipus: true } },
        },
      },
    },
  });
  const ids = membres.map((m) => m.entitat.id);
  const enllacos = await prisma.invEnllac.findMany({
    where: { origenId: { in: ids }, destiId: { in: ids } },
    select: { id: true, origenId: true, destiId: true, carrec: true, actiu: true, desde: true, fins: true, mandats: true },
  });
  const entitats: EntitatEntrada[] = membres.map((m) => ({
    id: m.entitat.id, slug: m.entitat.slug, nom: m.entitat.nom, tipus: m.entitat.tipus, identitatId: m.entitat.identitatId, identitatNom: m.entitat.identitat?.nomCanonic,
    robinson: m.entitat.robinson, estatEmpresa: m.entitat.estatEmpresa, cif: m.entitat.cif, municipi: m.entitat.municipi, provincia: m.entitat.provincia,
    adreca: m.entitat.adreca, codiPostal: m.entitat.codiPostal,
    capitalEur: typeof (m.entitat.dades as { capitalEur?: unknown } | null)?.capitalEur === "number" ? (m.entitat.dades as { capitalEur: number }).capitalEur : null,
    nivell: m.nivell, estat: m.estat, ocult: m.ocult, marques: [...new Set(m.entitat.marques.map((x) => x.tipus))],
  }));
  const ent: EnllacEntrada[] = enllacos.map((e) => ({ ...e, mandats: Array.isArray(e.mandats) ? e.mandats.length : 1 }));
  return { ...construeixGraf(entitats, ent, inv.origenId, opts), origenId: inv.origenId };
}

// ─── Entitats ──────────────────────────────────────────────────────────────────

export async function resolEntitat(idOSlug: string) {
  const e = await prisma.invEntitat.findFirst({ where: { OR: [{ id: idOSlug }, { slug: idOSlug }] }, select: { id: true, slug: true, tipus: true, identitatId: true } });
  if (!e) throw new ErrorInvestigacio("Entitat no trobada", 404);
  return e;
}

/** Fitxa completa d'una entitat (i de tota la seva identitat): dades, càrrecs, actes, marques */
export async function detallEntitat(idOSlug: string, investigacioId?: string | null) {
  const base = await resolEntitat(idOSlug);
  const ids = base.identitatId
    ? (await prisma.invEntitat.findMany({ where: { identitatId: base.identitatId }, select: { id: true } })).map((x) => x.id)
    : [base.id];
  const [entitats, sortints, entrants, actes, marques, identitat, suggeriments] = await Promise.all([
    prisma.invEntitat.findMany({ where: { id: { in: ids } } }),
    prisma.invEnllac.findMany({ where: { origenId: { in: ids } }, include: { desti: { select: { id: true, slug: true, nom: true, tipus: true, identitatId: true, estatEmpresa: true } } } }),
    prisma.invEnllac.findMany({ where: { destiId: { in: ids } }, include: { origen: { select: { id: true, slug: true, nom: true, tipus: true, identitatId: true } } } }),
    prisma.invActe.findMany({ where: { entitatId: { in: ids } }, orderBy: { dataIso: "desc" }, take: 200 }),
    prisma.invMarca.findMany({ where: { entitatId: { in: ids }, ...(investigacioId ? { OR: [{ investigacioId }, { investigacioId: null }] } : {}) }, orderBy: { createdAt: "desc" } }),
    base.identitatId ? prisma.invIdentitat.findUnique({ where: { id: base.identitatId } }) : null,
    prisma.invSuggerimentFusio.findMany({ where: { estat: "PENDENT", OR: [{ entitatAId: { in: ids } }, { entitatBId: { in: ids } }] } }),
  ]);
  const principal = entitats.find((e) => e.id === base.id)!;
  const altresIds = suggeriments.map((s) => (ids.includes(s.entitatAId) ? s.entitatBId : s.entitatAId));
  const altres = altresIds.length ? await prisma.invEntitat.findMany({ where: { id: { in: altresIds } }, select: { id: true, nom: true, slug: true } }) : [];
  const mapCarrec = (l: { carrec: string; actiu: boolean; desde: string | null; fins: string | null; mandats: Prisma.JsonValue; font: string }) => ({
    carrec: l.carrec, categoria: categoriaCarrec(l.carrec), actiu: l.actiu, desde: l.desde, fins: l.fins, mandats: (l.mandats as Mandat[] | null) ?? [], font: l.font,
  });
  return {
    ...principal,
    url: urlFitxa(principal.slug, principal.tipus),
    identitat: identitat && { ...identitat, entitats: entitats.map((e) => ({ id: e.id, slug: e.slug, nom: e.nom, url: urlFitxa(e.slug, e.tipus) })) },
    /** Càrrecs que ocupa (a empreses) */
    carrecs: sortints.map((l) => ({ ...mapCarrec(l), entitat: l.desti })).sort(ordreCarrecs),
    /** Qui ocupa càrrecs en aquesta entitat (si és empresa) */
    titulars: entrants.map((l) => ({ ...mapCarrec(l), entitat: l.origen })).sort(ordreCarrecs),
    actes: actes.map((a) => ({ id: a.id, data: a.data, tipus: a.tipus, detall: a.detall, cve: a.cve, pdfUrl: a.pdfUrl, registre: a.registre, dadesRegistrals: a.dadesRegistrals })),
    marques,
    suggerimentsFusio: suggeriments.map((s) => {
      const altre = altres.find((a) => a.id === (ids.includes(s.entitatAId) ? s.entitatBId : s.entitatAId));
      return { id: s.id, puntuacio: s.puntuacio, motius: s.motius, amb: altre ?? null };
    }),
  };
}

function ordreCarrecs(a: { actiu: boolean; desde: string | null; fins: string | null }, b: { actiu: boolean; desde: string | null; fins: string | null }) {
  return Number(b.actiu) - Number(a.actiu) || (dataIso(b.fins) ?? dataIso(b.desde) ?? "").localeCompare(dataIso(a.fins) ?? dataIso(a.desde) ?? "");
}

/** Cronologia d'una entitat: inicis i finals de càrrecs i actes del BORME */
export async function cronologia(idOSlug: string) {
  const d = await detallEntitat(idOSlug);
  const fets: { data: string; tipus: string; text: string; entitat?: { id: string; nom: string } }[] = [];
  for (const c of [...d.carrecs, ...d.titulars]) {
    for (const m of c.mandats.length ? c.mandats : [{ desde: c.desde, fins: c.fins }]) {
      if (m.desde) fets.push({ data: dataIso(m.desde)!, tipus: "NOMENAMENT", text: `${c.carrec} · ${c.entitat.nom}`, entitat: c.entitat });
      if (m.fins) fets.push({ data: dataIso(m.fins)!, tipus: "CESSAMENT", text: `${c.carrec} · ${c.entitat.nom}`, entitat: c.entitat });
    }
  }
  for (const a of d.actes) if (a.data) fets.push({ data: dataIso(a.data)!, tipus: "ACTE", text: a.tipus });
  return { entitat: { id: d.id, nom: d.nom, tipus: d.tipus }, fets: fets.filter((f) => f.data).sort((a, b) => b.data.localeCompare(a.data)) };
}

/** Descarrega ara mateix la fitxa, l'historial de càrrecs i els actes d'una entitat */
export async function enriqueixEntitat(idOSlug: string, opts: { carrecs?: boolean; actes?: boolean; pagines?: number } = {}) {
  const e = await resolEntitat(idOSlug);
  const f = await fitxaDatoscif(e.slug, e.tipus, true);
  await desaFitxa(e, f);
  const pagines = Math.min(opts.pagines ?? 5, 20);
  let carrecs = 0;
  if (opts.carrecs !== false) {
    for (let p = 1; p <= pagines; p++) {
      const r = await carrecsDatoscif(e.slug, e.tipus, p, 2);
      await desaPaginaCarrecs(r);
      carrecs += r.carrecs.length;
      if (p >= r.pagines) break;
    }
    await prisma.invEntitat.update({ where: { id: e.id }, data: { carrecsAt: new Date() } });
  }
  let actes = f.actes.length;
  if (opts.actes !== false && f.tokenActes) {
    let token: string | null = f.tokenActes;
    for (let p = 2; p <= pagines && token; p++) {
      const r = await actesDatoscif(e.slug, p, token, 3);
      actes += await desaActes(e.id, r.actes);
      token = r.token;
      if (p >= r.pagines) break;
    }
  }
  return { carrecs, actes };
}

export async function cercaEntitats(text: string, opts: { investigacioId?: string | null; limit?: number } = {}) {
  const q = normalitza(text);
  const cif = normalitzaCif(text);
  if (q.length < 2 && !cif) return [];
  const paraules = q.split(" ").filter((p) => p.length >= 2);
  const r = await prisma.invEntitat.findMany({
    where: {
      ...(opts.investigacioId ? { investigacions: { some: { investigacioId: opts.investigacioId } } } : {}),
      OR: [
        ...(cif ? [{ cif }] : []),
        { AND: paraules.map((p) => ({ nomNormalitzat: { contains: p } })) },
        { slug: { contains: q.replace(/ /g, "-") } },
        { municipi: { contains: text, mode: "insensitive" as const } },
        { adreca: { contains: text, mode: "insensitive" as const } },
      ],
    },
    take: Math.min(opts.limit ?? 30, 200),
    select: { id: true, slug: true, nom: true, tipus: true, cif: true, municipi: true, provincia: true, identitatId: true, estatEmpresa: true },
  });
  return r.map((e) => ({ ...e, url: urlFitxa(e.slug, e.tipus) }));
}

export { cercaDatoscif };

/** Afegeix entitats de datoscif a una investigació i (opcionalment) les explora */
export async function afegeixEntitats(investigacioId: string, entitats: { slug: string; nom: string; tipus: "EMPRESA" | "PERSONA" }[], opts: { profunditat?: number | null; userId?: string | null; explorar?: boolean } = {}) {
  const ids = await asseguraEntitats(entitats);
  const arrels = [...ids.values()];
  if (opts.explorar === false) {
    await prisma.invInvestigacioEntitat.createMany({ data: arrels.map((entitatId) => ({ investigacioId, entitatId, nivell: 1, restant: 0, estat: "FULLA", afegidaPer: "MANUAL" })), skipDuplicates: true });
    return { entitatIds: arrels, rastreigId: null };
  }
  const rastreigId = await iniciaRastreig(investigacioId, { arrels, profunditat: opts.profunditat ?? 1, userId: opts.userId });
  return { entitatIds: arrels, rastreigId };
}

export async function ocultaEntitats(investigacioId: string, entitatIds: string[], ocult: boolean) {
  const r = await prisma.invInvestigacioEntitat.updateMany({ where: { investigacioId, entitatId: { in: entitatIds } }, data: { ocult } });
  return r.count;
}

// ─── Marques i notes ───────────────────────────────────────────────────────────

export async function afegeixMarca(d: { entitatId: string; investigacioId?: string | null; tipus: TipusMarca; nota?: string | null; userId?: string | null }) {
  if (d.tipus !== "NOTA") {
    const ex = await prisma.invMarca.findFirst({ where: { entitatId: d.entitatId, investigacioId: d.investigacioId ?? null, tipus: d.tipus } });
    if (ex) return prisma.invMarca.update({ where: { id: ex.id }, data: { nota: d.nota ?? ex.nota } });
  }
  return prisma.invMarca.create({ data: { entitatId: d.entitatId, investigacioId: d.investigacioId ?? null, tipus: d.tipus, nota: d.nota ?? null, creatPerId: d.userId ?? null } });
}

export async function treuMarca(d: { id?: string; entitatId?: string; investigacioId?: string | null; tipus?: TipusMarca }) {
  if (d.id) return (await prisma.invMarca.deleteMany({ where: { id: d.id } })).count;
  if (!d.entitatId || !d.tipus) return 0;
  return (await prisma.invMarca.deleteMany({ where: { entitatId: d.entitatId, investigacioId: d.investigacioId ?? null, tipus: d.tipus } })).count;
}

export async function llistaMarques(investigacioId: string, tipus?: TipusMarca) {
  return prisma.invMarca.findMany({
    where: { ...(tipus ? { tipus } : {}), OR: [{ investigacioId }, { investigacioId: null, entitat: { investigacions: { some: { investigacioId } } } }] },
    include: { entitat: { select: { id: true, slug: true, nom: true, tipus: true } } },
    orderBy: { createdAt: "desc" },
  });
}

// ─── Duplicats ─────────────────────────────────────────────────────────────────

export async function llistaSuggeriments(investigacioId?: string | null, limit = 200) {
  const ids = investigacioId ? (await prisma.invInvestigacioEntitat.findMany({ where: { investigacioId }, select: { entitatId: true } })).map((m) => m.entitatId) : null;
  const s = await prisma.invSuggerimentFusio.findMany({
    where: { estat: "PENDENT", ...(ids ? { entitatAId: { in: ids }, entitatBId: { in: ids } } : {}) },
    orderBy: { puntuacio: "desc" },
    take: limit,
  });
  const ents = await prisma.invEntitat.findMany({ where: { id: { in: s.flatMap((x) => [x.entitatAId, x.entitatBId]) } }, select: { id: true, slug: true, nom: true, tipus: true } });
  const perId = new Map(ents.map((e) => [e.id, e]));
  return s.map((x) => ({ id: x.id, puntuacio: x.puntuacio, motius: x.motius as string[], a: perId.get(x.entitatAId)!, b: perId.get(x.entitatBId)! })).filter((x) => x.a && x.b);
}

// ─── Llistes de referència (polítics, adjudicataris...) ────────────────────────

export interface ElementLlista {
  nom: string;
  cif?: string | null;
  detall?: string | null;
  organisme?: string | null;
  importEur?: number | null;
  desde?: string | null;
  fins?: string | null;
}

export async function importaLlista(d: { nom: string; tipus: "POLITICS" | "ADJUDICATARIS" | "ALTRES"; font?: string | null; elements: ElementLlista[]; userId?: string | null }) {
  if (!d.elements.length) throw new ErrorInvestigacio("La llista és buida");
  if (d.elements.length > 20000) throw new ErrorInvestigacio("Màxim 20.000 elements per llista");
  const l = await prisma.invLlistaReferencia.create({ data: { nom: d.nom, tipus: d.tipus, font: d.font ?? null, creatPerId: d.userId ?? null } });
  await prisma.invLlistaElement.createMany({
    data: d.elements.filter((e) => e.nom?.trim()).map((e) => ({
      llistaId: l.id, nom: e.nom.trim(), clauNom: d.tipus === "POLITICS" ? clauNom(e.nom) : clauNom(e.nom, "EMPRESA"),
      cif: normalitzaCif(e.cif), detall: e.detall ?? null, organisme: e.organisme ?? null, importEur: e.importEur ?? null, desde: e.desde ?? null, fins: e.fins ?? null,
    })),
  });
  return { id: l.id, elements: await prisma.invLlistaElement.count({ where: { llistaId: l.id } }) };
}

export async function llistaLlistes() {
  const ls = await prisma.invLlistaReferencia.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { elements: true } } } });
  return ls.map(({ _count, ...l }) => ({ ...l, elements: _count.elements }));
}

export async function eliminaLlista(id: string) {
  await prisma.invLlistaReferencia.delete({ where: { id } });
}

/**
 * Encreua les entitats d'una investigació amb les llistes de referència:
 *  - empreses: per CIF i, si no n'hi ha, per nom sense forma jurídica;
 *  - persones: mateixes paraules (qualsevol ordre), variants de nom o semblança ≥ 0,93.
 */
export async function encreuaLlistes(investigacioId: string, llistaIds?: string[]) {
  const membres = await prisma.invInvestigacioEntitat.findMany({
    where: { investigacioId },
    select: { entitat: { select: { id: true, nom: true, tipus: true, cif: true, clauNom: true, identitatId: true } } },
  });
  const elements = await prisma.invLlistaElement.findMany({
    where: llistaIds?.length ? { llistaId: { in: llistaIds } } : {},
    include: { llista: { select: { id: true, nom: true, tipus: true } } },
  });
  const perCif = new Map<string, typeof elements>();
  const perClau = new Map<string, typeof elements>();
  const perVariant = new Map<string, typeof elements>();
  for (const e of elements) {
    if (e.cif) (perCif.get(e.cif) ?? perCif.set(e.cif, []).get(e.cif)!).push(e);
    (perClau.get(e.clauNom) ?? perClau.set(e.clauNom, []).get(e.clauNom)!).push(e);
    if (e.llista.tipus === "POLITICS") {
      const v = clauVariants(e.nom);
      (perVariant.get(v) ?? perVariant.set(v, []).get(v)!).push(e);
    }
  }
  const coincidencies: { entitat: { id: string; nom: string; tipus: string }; element: (typeof elements)[number]; metode: string; puntuacio: number }[] = [];
  for (const { entitat: e } of membres) {
    const trobats = new Map<string, { metode: string; puntuacio: number }>();
    if (e.tipus === "EMPRESA") {
      const cif = normalitzaCif(e.cif);
      if (cif) for (const x of perCif.get(cif) ?? []) trobats.set(x.id, { metode: "CIF", puntuacio: 1 });
      for (const x of perClau.get(clauNom(e.nom, "EMPRESA")) ?? []) if (!trobats.has(x.id) && !(cif && x.cif && x.cif !== cif)) trobats.set(x.id, { metode: "NOM", puntuacio: 0.9 });
    } else {
      for (const x of perClau.get(e.clauNom) ?? []) if (x.llista.tipus === "POLITICS") trobats.set(x.id, { metode: "NOM_EXACTE", puntuacio: 1 });
      for (const x of perVariant.get(clauVariants(e.nom)) ?? []) if (!trobats.has(x.id)) trobats.set(x.id, { metode: "VARIANT", puntuacio: 0.95 });
    }
    for (const [id, m] of trobats) coincidencies.push({ entitat: e, element: elements.find((x) => x.id === id)!, ...m });
  }
  // Semblança difusa per a persones (cost acotat)
  const politics = elements.filter((x) => x.llista.tipus === "POLITICS");
  if (politics.length * membres.length <= 4_000_000) {
    const ja = new Set(coincidencies.map((c) => `${c.entitat.id}|${c.element.id}`));
    for (const { entitat: e } of membres) {
      if (e.tipus !== "PERSONA") continue;
      for (const x of politics) {
        if (ja.has(`${e.id}|${x.id}`)) continue;
        const c = comparaNoms(e.nom, x.nom);
        if (c && c.puntuacio >= 0.93 && c.exactes >= c.paraules - 1 && c.paraules >= 3) coincidencies.push({ entitat: e, element: x, metode: "SEMBLANT", puntuacio: c.puntuacio });
      }
    }
  }
  return coincidencies
    .sort((a, b) => b.puntuacio - a.puntuacio)
    .map((c) => ({
      entitat: { id: c.entitat.id, nom: c.entitat.nom, tipus: c.entitat.tipus },
      llista: c.element.llista,
      element: { id: c.element.id, nom: c.element.nom, cif: c.element.cif, detall: c.element.detall, organisme: c.element.organisme, importEur: c.element.importEur, desde: c.element.desde, fins: c.element.fins },
      metode: c.metode,
      puntuacio: c.puntuacio,
    }));
}

/** Marca automàticament les coincidències: ADJUDICATARI (empreses) i CARREC_PUBLIC (persones) */
export async function marcaCoincidencies(investigacioId: string, llistaIds?: string[], userId?: string | null) {
  const cs = await encreuaLlistes(investigacioId, llistaIds);
  let n = 0;
  for (const c of cs) {
    if (c.puntuacio < 0.95) continue;
    const tipus: TipusMarca = c.llista.tipus === "ADJUDICATARIS" ? "ADJUDICATARI" : c.llista.tipus === "POLITICS" ? "CARREC_PUBLIC" : "INTERES";
    await afegeixMarca({ entitatId: c.entitat.id, investigacioId: null, tipus, nota: `${c.llista.nom}: ${c.element.detall ?? c.element.organisme ?? c.element.nom}`.slice(0, 500), userId });
    n++;
  }
  return { coincidencies: cs.length, marcades: n };
}

// ─── Exportació ────────────────────────────────────────────────────────────────

const csvCel = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function grafACsv(g: Graf): { nodes: string; arestes: string } {
  const nodes = [
    ["id", "nom", "tipus", "nivell", "cif", "municipi", "provincia", "adreca", "estat_empresa", "grau", "variants", "slugs", "marques"].join(","),
    ...g.nodes.map((n) => [n.id, n.nom, n.tipus, n.nivell, n.cif, n.municipi, n.provincia, n.adreca, n.estatEmpresa, n.grau, n.variants.join(" | "), n.slugs.join(" | "), n.marques.join(" | ")].map(csvCel).join(",")),
  ].join("\n");
  const arestes = [
    ["origen", "desti", "carrecs", "vigent"].join(","),
    ...g.arestes.map((a) => [a.source, a.target, a.carrecs.map((c) => `${c.carrec}${c.actiu ? "" : ` (fins ${c.fins ?? "?"})`}`).join(" | "), a.actiu ? "si" : "no"].map(csvCel).join(",")),
  ].join("\n");
  return { nodes, arestes };
}

const xml = (s: unknown) => String(s ?? "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);

/** GEXF 1.3 (Gephi) */
export function grafAGexf(g: Graf, titol: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<gexf xmlns="http://gexf.net/1.3" version="1.3">
  <meta><creator>Clio · Investigació</creator><description>${xml(titol)}</description></meta>
  <graph defaultedgetype="directed">
    <attributes class="node"><attribute id="tipus" title="tipus" type="string"/><attribute id="nivell" title="nivell" type="integer"/><attribute id="cif" title="cif" type="string"/><attribute id="marques" title="marques" type="string"/></attributes>
    <attributes class="edge"><attribute id="carrecs" title="carrecs" type="string"/><attribute id="vigent" title="vigent" type="boolean"/></attributes>
    <nodes>
${g.nodes.map((n) => `      <node id="${xml(n.id)}" label="${xml(n.nom)}"><attvalues><attvalue for="tipus" value="${n.tipus}"/><attvalue for="nivell" value="${n.nivell}"/><attvalue for="cif" value="${xml(n.cif)}"/><attvalue for="marques" value="${xml(n.marques.join(","))}"/></attvalues></node>`).join("\n")}
    </nodes>
    <edges>
${g.arestes.map((a, i) => `      <edge id="${i}" source="${xml(a.source)}" target="${xml(a.target)}" weight="${a.pes}"><attvalues><attvalue for="carrecs" value="${xml(a.carrecs.map((c) => c.carrec).join(", "))}"/><attvalue for="vigent" value="${a.actiu}"/></attvalues></edge>`).join("\n")}
    </edges>
  </graph>
</gexf>
`;
}
