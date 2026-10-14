/**
 * Atles → Organigrama — servei (NOMÉS servidor): llegeix els òrgans de l'Atles dins
 * l'abast de l'usuari, genera el document i sincronitza els organigrames vinculats.
 */

import type { Prisma, Role } from "@prisma/client";
import { prisma } from "./prisma";
import { abastAtles, arbreAtles, permisosAtles } from "./atles-access";
import { potVeure as potVeureAbast, type AbastAtles } from "./atles-ambits";
import { potVeure as potVeureNivell } from "./atles-privacitat";
import {
  ambitOrganigramaDeNivell,
  empremta,
  fusionaDocument,
  generaDocument,
  nivellInclos,
  nomOrganigramaAtles,
  redactaNodesAtles,
  type AbastOrganigramaAtles,
  type AmbitFont,
  type DocOrganigrama,
  type OrganFont,
  type OrganigramaAtlesVincle,
  type ResumFusio,
} from "./atles-organigrama";
import { MAX_VERSIONS } from "./organigrama/schema";
import { invalidaAtles } from "./atles-dades";

export interface VincleBd {
  atlesAbast: string | null;
  atlesAmbitId: string | null;
  atlesOrganId: string | null;
  atlesNivell: string | null;
}

export const selectVincle = { atlesAbast: true, atlesAmbitId: true, atlesOrganId: true, atlesNivell: true, atlesHash: true, atlesSincronitzatAt: true } as const;

export function esVinculat(o: Partial<VincleBd> | null | undefined): o is VincleBd & { atlesAbast: AbastOrganigramaAtles } {
  return !!o?.atlesAbast && (o.atlesAbast === "ORGAN" || o.atlesAbast === "AMBIT" || o.atlesAbast === "ARBRE");
}

/** Accés de l'usuari a l'Atles per a l'organigrama: pot veure noms d'òrgans i amb quin abast. */
export async function accesAtlesUsuari(userId: string, role: Role): Promise<{ organs: boolean; atles: boolean; abast: AbastAtles }> {
  const [p, abast] = await Promise.all([permisosAtles(userId, role), abastAtles(userId, role)]);
  return { organs: potVeureNivell(p.organs), atles: potVeureNivell(p.atles), abast };
}

const includeOrganFont = {
  tipus: { select: { nom: true, nivell: true, ordre: true, constitueixAgrupacio: true } },
  ambit: { select: { nom: true } },
  carrecs: {
    where: { dataFi: null },
    orderBy: [{ ordre: "asc" }, { createdAt: "asc" }],
    include: { tipusCarrec: { select: { nom: true, clau: true, public: true, ordre: true } }, persona: { select: { nom: true, cognoms: true, anonimitzada: true } } },
  },
} satisfies Prisma.AtlesOrganInclude;

type OrganBd = Prisma.AtlesOrganGetPayload<{ include: typeof includeOrganFont }>;

function organFont(o: OrganBd): OrganFont {
  return {
    id: o.id,
    nom: o.nom,
    ambitId: o.ambitId,
    ambitNom: o.ambit.nom,
    tipusNom: o.tipus.nom,
    nivell: o.tipus.nivell,
    estat: o.estat,
    carrecs: o.carrecs.map((c) => ({
      id: c.id,
      carrec: c.tipusCarrec.nom,
      persona: c.persona,
      lider: c.tipusCarrec.clau.startsWith("PRESIDENT") || c.tipusCarrec.clau.startsWith("COORDINADOR") || c.tipusCarrec.clau.startsWith("SECRETARI_GENERAL"),
      public: c.tipusCarrec.public,
      estat: c.estat,
    })),
  };
}

/** Ordre: tipus amb `constitueixAgrupacio` (executius) primer, després per l'ordre del catàleg. */
function ordenaOrgans(a: OrganBd, b: OrganBd): number {
  return Number(b.tipus.constitueixAgrupacio) - Number(a.tipus.constitueixAgrupacio) || a.tipus.ordre - b.tipus.ordre || a.nom.localeCompare(b.nom, "ca");
}

/** Abast total (només per calcular l'empremta: no surt cap dada cap a l'usuari). */
const ABAST_TOTAL: AbastAtles = { total: true, edicioTotal: false };

export class ErrorVincle extends Error {
  constructor(message: string, public status = 400, public code = "VALIDATION_ERROR") {
    super(message);
  }
}

/**
 * Genera el document de l'Atles d'un vincle, limitat a l'abast (els òrgans de fora no
 * hi surten). Llança ErrorVincle si l'àmbit o l'òrgan no existeixen o són fora d'abast.
 */
export async function generaPerVincle(v: VincleBd & { atlesAbast: AbastOrganigramaAtles }, abast: AbastAtles): Promise<{ doc: DocOrganigrama; nom: string; nivell: string | null; ambitNom: string | null; organNom: string | null }> {
  const { arbre } = await arbreAtles();
  if (v.atlesAbast === "ORGAN") {
    if (!v.atlesOrganId) throw new ErrorVincle("Falta l'òrgan");
    const o = await prisma.atlesOrgan.findUnique({ where: { id: v.atlesOrganId }, include: includeOrganFont });
    if (!o) throw new ErrorVincle("L'òrgan vinculat ja no existeix a l'Atles", 404, "NOT_FOUND");
    if (!potVeureAbast(abast, o.ambitId)) throw new ErrorVincle("Aquest òrgan és fora del teu abast territorial", 403, "FORA_ABAST");
    return { doc: generaDocument({ abast: "ORGAN", organs: [{ ...organFont(o), principal: true }] }), nom: o.nom, nivell: o.tipus.nivell, ambitNom: o.ambit.nom, organNom: o.nom };
  }
  const arrel = v.atlesAmbitId;
  const node = arrel ? arbre.nodes.get(arrel) : null;
  if (!arrel || !node) throw new ErrorVincle("L'àmbit vinculat no existeix a l'Atles", 404, "NOT_FOUND");
  const ambitIds = v.atlesAbast === "AMBIT" ? [arrel] : arbre.descendents(arrel);
  const visibles = ambitIds.filter((id) => potVeureAbast(abast, id));
  if (!visibles.length) throw new ErrorVincle("Aquest àmbit és fora del teu abast territorial", 403, "FORA_ABAST");
  const files = await prisma.atlesOrgan.findMany({ where: { ambitId: { in: visibles }, estat: { not: "DISSOLT" } }, include: includeOrganFont });
  const organs = files
    .filter((o) => v.atlesAbast === "AMBIT" || nivellInclos(o.tipus.nivell, v.atlesNivell))
    .sort(ordenaOrgans)
    .map((o, i, arr) => ({ ...organFont(o), principal: arr.findIndex((x) => x.ambitId === o.ambitId) === i }));
  const ambits: AmbitFont[] = ambitIds.map((id) => {
    const n = arbre.nodes.get(id)!;
    return { id, nom: n.nom, parentId: n.parentId };
  });
  return { doc: generaDocument({ abast: v.atlesAbast, organs, ambits }), nom: node.nom, nivell: v.atlesNivell, ambitNom: node.nom, organNom: null };
}

export async function vincleResposta(o: VincleBd & { atlesSincronitzatAt?: Date | null }): Promise<OrganigramaAtlesVincle | null> {
  const sincronitzatAt = o.atlesSincronitzatAt ?? null;
  if (!esVinculat(o)) return null;
  const { arbre } = await arbreAtles();
  const organ = o.atlesOrganId ? await prisma.atlesOrgan.findUnique({ where: { id: o.atlesOrganId }, select: { nom: true } }) : null;
  return {
    abast: o.atlesAbast,
    ambitId: o.atlesAmbitId,
    ambitNom: o.atlesAmbitId ? arbre.nodes.get(o.atlesAmbitId)?.nom ?? null : null,
    organId: o.atlesOrganId,
    organNom: organ?.nom ?? null,
    nivell: o.atlesNivell,
    sincronitzatAt: sincronitzatAt ? sincronitzatAt.toISOString() : null,
  };
}

/** Emmascara els noms per a un lector sense `atles.organs` VIEW sobre l'àmbit. */
export function redactaPerUsuari<T extends DocOrganigrama>(doc: T, acces: { organs: boolean; abast: AbastAtles }): T {
  return redactaNodesAtles(doc, (ambitId) => acces.organs && potVeureAbast(acces.abast, ambitId));
}

/**
 * Sincronitza un organigrama vinculat: versió de l'estat anterior a l'historial, fusió
 * (es conserven els nodes propis) i nova revisió. Retorna null si no està vinculat.
 */
export async function sincronitzaOrganigrama(id: string, userId: string, abast: AbastAtles, opts: { revisio?: number } = {}): Promise<{ revisio: number; resum: ResumFusio } | null> {
  const org = await prisma.organigrama.findUnique({ where: { id }, select: { id: true, dades: true, revisio: true, ...selectVincle } });
  if (!org || !esVinculat(org)) return null;
  if (opts.revisio !== undefined && opts.revisio !== org.revisio) throw new ErrorVincle("Algú altre ha desat l'organigrama mentrestant. Torna-ho a carregar.", 409, "CONFLICT");
  const { doc: generat } = await generaPerVincle(org, abast);
  // Amb abast parcial, els nodes de l'Atles de fora de l'abast es conserven (no s'eliminen)
  const { doc, resum } = fusionaDocument(org.dades as unknown as DocOrganigrama, generat, abast.total ? {} : { conserva: (m) => !potVeureAbast(abast, m.ambitId) });
  // L'empremta es calcula sempre sobre tot l'Atles (independent de l'abast de qui sincronitza)
  const hash = abast.total ? empremta(generat) : empremta((await generaPerVincle(org, ABAST_TOTAL)).doc);
  await prisma.organigramaVersio.create({
    data: { organigramaId: id, nom: "Abans de sincronitzar amb l'Atles", revisio: org.revisio, dades: org.dades as Prisma.InputJsonValue, creatPerId: userId },
  });
  const res = await prisma.organigrama.updateMany({
    where: { id, revisio: org.revisio },
    data: { dades: doc as unknown as Prisma.InputJsonValue, revisio: { increment: 1 }, editatPerId: userId, atlesHash: hash, atlesSincronitzatAt: new Date() },
  });
  if (res.count === 0) throw new ErrorVincle("Algú altre ha desat l'organigrama mentrestant. Torna-ho a provar.", 409, "CONFLICT");
  await purgaVersions(id);
  return { revisio: org.revisio + 1, resum };
}

/** Manté el límit de versions (purga les automàtiques més antigues). */
async function purgaVersions(id: string): Promise<void> {
  const n = await prisma.organigramaVersio.count({ where: { organigramaId: id } });
  if (n <= MAX_VERSIONS) return;
  const velles = await prisma.organigramaVersio.findMany({ where: { organigramaId: id, nom: null }, orderBy: { createdAt: "asc" }, take: n - MAX_VERSIONS, select: { id: true } });
  if (velles.length) await prisma.organigramaVersio.deleteMany({ where: { id: { in: velles.map((v) => v.id) } } });
}

/** Desactualitzat: el contingut de l'Atles (dins l'abast de qui ho consulta) ha canviat. */
export async function estaDesactualitzat(org: VincleBd & { atlesHash: string | null }): Promise<boolean> {
  if (!esVinculat(org)) return false;
  try {
    const { doc } = await generaPerVincle(org, ABAST_TOTAL);
    return empremta(doc) !== org.atlesHash;
  } catch {
    return false;
  }
}

/** Cert si el document conté nodes generats des de l'Atles. */
export function teNodesAtles(dades: unknown): dades is DocOrganigrama {
  const nodes = (dades as { nodes?: unknown } | null)?.nodes;
  return Array.isArray(nodes) && nodes.some((n) => !!n && typeof n === "object" && !!(n as { data?: { atles?: unknown } }).data?.atles);
}

/**
 * Redactor per a una petició: amaga els noms dels nodes de l'Atles que l'usuari no pot
 * veure. Només consulta els permisos de l'Atles si algun document en té.
 */
export function creaRedactor(userId: string, role: Role): <T>(dades: T) => Promise<T> {
  let acces: Promise<{ organs: boolean; abast: AbastAtles }> | null = null;
  return async <T,>(dades: T): Promise<T> => {
    if (!teNodesAtles(dades)) return dades;
    acces ??= accesAtlesUsuari(userId, role).catch(() => ({ organs: false, atles: false, abast: ABAST_TOTAL }));
    return redactaPerUsuari(dades, await acces) as T;
  };
}

/** Enllaç públic: sempre sense els noms dels nodes de l'Atles (llevat dels càrrecs públics). */
export function redactaPublic<T>(dades: T): T {
  return teNodesAtles(dades) ? (redactaNodesAtles(dades, () => false) as T) : dades;
}

/** Empremta del vincle calculada sobre tot l'Atles. */
export async function empremtaTotal(v: VincleBd & { atlesAbast: AbastOrganigramaAtles }): Promise<string> {
  return empremta((await generaPerVincle(v, ABAST_TOTAL)).doc);
}

/**
 * Crea un organigrama vinculat (contingut limitat a l'abast de qui el crea; l'empremta,
 * sobre tot l'Atles). Per a un òrgan, també el desa a AtlesOrgan.organigramaId.
 */
export async function creaOrganigramaVinculat(
  v: VincleBd & { atlesAbast: AbastOrganigramaAtles },
  opts: { userId: string; abast: AbastAtles; nom?: string | null }
): Promise<{ id: string; nom: string; nodes: number; ambitId: string | null }> {
  const gen = await generaPerVincle(v, opts.abast);
  let ambitId = v.atlesAmbitId;
  if (v.atlesAbast === "ORGAN" && v.atlesOrganId) ambitId = (await prisma.atlesOrgan.findUnique({ where: { id: v.atlesOrganId }, select: { ambitId: true } }))?.ambitId ?? null;
  const creat = await prisma.organigrama.create({
    data: {
      nom: opts.nom ?? nomOrganigramaAtles(v.atlesAbast, gen.nom, v.atlesNivell),
      descripcio: "Generat des de l'Atles: els òrgans, càrrecs i persones es mantenen a l'Atles; aquí se'n mostra una vista que es pot sincronitzar.",
      ambit: v.atlesAbast === "ARBRE" ? "NACIONAL" : ambitOrganigramaDeNivell(gen.nivell),
      territori: gen.ambitNom,
      dades: gen.doc as unknown as Prisma.InputJsonValue,
      creatPerId: opts.userId,
      editatPerId: opts.userId,
      atlesAbast: v.atlesAbast,
      atlesAmbitId: ambitId,
      atlesOrganId: v.atlesOrganId,
      atlesNivell: v.atlesNivell,
      atlesHash: opts.abast.total ? empremta(gen.doc) : await empremtaTotal(v),
      atlesSincronitzatAt: new Date(),
    },
    select: { id: true, nom: true },
  });
  if (v.atlesAbast === "ORGAN" && v.atlesOrganId) await prisma.atlesOrgan.updateMany({ where: { id: v.atlesOrganId, organigramaId: null }, data: { organigramaId: creat.id } });
  return { ...creat, nodes: gen.doc.nodes.length, ambitId };
}

/**
 * Organigrama d'un òrgan (botó de la fitxa de l'òrgan): si ja en té un, el vincula (si
 * era antic) i el sincronitza; si no, en crea un de vinculat.
 */
export async function organigramaDeOrgan(organ: { id: string; ambitId: string; organigramaId: string | null }, userId: string, abast: AbastAtles): Promise<{ organigramaId: string; actualitzat: boolean }> {
  const existent = organ.organigramaId ? await prisma.organigrama.findUnique({ where: { id: organ.organigramaId }, select: { id: true, atlesAbast: true } }) : null;
  if (existent) {
    if (!existent.atlesAbast) await prisma.organigrama.update({ where: { id: existent.id }, data: { atlesAbast: "ORGAN", atlesOrganId: organ.id, atlesAmbitId: organ.ambitId } });
    await sincronitzaOrganigrama(existent.id, userId, abast);
    return { organigramaId: existent.id, actualitzat: true };
  }
  const creat = await creaOrganigramaVinculat({ atlesAbast: "ORGAN", atlesOrganId: organ.id, atlesAmbitId: null, atlesNivell: null }, { userId, abast });
  await prisma.atlesOrgan.update({ where: { id: organ.id }, data: { organigramaId: creat.id } });
  invalidaAtles();
  return { organigramaId: creat.id, actualitzat: false };
}
