/**
 * Iniciatives parlamentàries — lectura i accions de l'equip. NOMÉS servidor.
 *
 * Radar (llistat amb filtres i facetes), fitxa (tràmits, terminis, publicacions i
 * elements relacionats de Clio), seguiment i notes. Els enllaços amb la resta de
 * Clio són de només lectura i respecten els permisos globals de l'usuari
 * (intervencions, propostes de resolució) i l'accés als documents del Drive.
 */

import type { Prisma, Role } from "@prisma/client";
import { prisma } from "./prisma";
import { hasPermission } from "./permissions";
import { getNodesAccess } from "./drive-access";
import {
  ESTATS_INICIATIVA,
  categoriaTipologia,
  nomTipologia,
  prefixExternalIniciativa,
  tipologiesDeCategoria,
  type EstatIniciativaKey,
  type FiltresRadar,
  type PublicacioIniciativa,
} from "./parlament-iniciatives-core";
import { normalitzaLegislatura } from "./parlament-composicio";
import { codisSiap, nomsPersones, personesDeText } from "./parlament-siap-api";
import { textosIniciativa, type TextIniciativaDTO } from "./parlament-contingut-server";

export interface IniciativaFilaDTO {
  id: string;
  numTram: string;
  tipologia: string;
  tipologiaNom: string;
  titol: string;
  dataObertura: string | null;
  proponents: string | null;
  proponentsGrups: string[];
  organ: string | null;
  estat: EstatIniciativaKey;
  propia: boolean;
  seguida: boolean;
  dataCloenda: string | null;
  tramitsAt: string | null;
  /** Extracte d'una línia del text presentat (BOPC), desat per la font «documents» */
  extracte?: string;
  /** Té resposta del Govern (tràmit de resposta o estat RESPOSTA) */
  teResposta?: boolean;
}

const selectFila = {
  id: true, numTram: true, tipologia: true, tipologiaNom: true, titol: true, dataObertura: true, proponents: true,
  proponentsGrups: true, organ: true, estat: true, propia: true, seguida: true, dataCloenda: true, tramitsAt: true,
  extracte: true, teResposta: true,
} satisfies Prisma.ParlamentIniciativaSelect;

type Fila = Prisma.ParlamentIniciativaGetPayload<{ select: typeof selectFila }>;

function aFila(r: Fila): IniciativaFilaDTO {
  const { extracte, teResposta, ...resta } = r;
  return {
    ...resta,
    ...(extracte && { extracte }),
    teResposta: teResposta || r.estat === "RESPOSTA",
    tipologiaNom: nomTipologia(r.tipologia, r.tipologiaNom),
    dataObertura: r.dataObertura?.toISOString() ?? null,
    dataCloenda: r.dataCloenda?.toISOString() ?? null,
    tramitsAt: r.tramitsAt?.toISOString() ?? null,
    estat: (r.estat in ESTATS_INICIATIVA ? r.estat : "SENSE_DETALL") as EstatIniciativaKey,
  };
}

const OBERTS = Object.entries(ESTATS_INICIATIVA).filter(([, v]) => v.obert).map(([k]) => k);

/** Legislatura de treball de l'espai ("15"); null si no n'hi ha de configurada. */
export function legislaturaEspai(espai: { legislatura: string | null }): string | null {
  return normalitzaLegislatura(espai.legislatura);
}

export function whereRadar(espaiId: string, legislatura: string, f: FiltresRadar): Prisma.ParlamentIniciativaWhereInput {
  const and: Prisma.ParlamentIniciativaWhereInput[] = [{ espaiId, legislatura }];
  if (f.tipologia.length) and.push({ tipologia: { in: f.tipologia } });
  if (f.categoria) and.push({ tipologia: { in: tipologiesDeCategoria(f.categoria) } });
  if (f.grup) and.push({ proponentsGrups: { has: f.grup } });
  if (f.organ) and.push({ OR: [{ organ: f.organ }, { organNom: f.organ }] });
  if (f.propies && f.seguides) and.push({ OR: [{ propia: true }, { seguida: true }] });
  else if (f.propies) and.push({ propia: true });
  else if (f.seguides) and.push({ seguida: true });
  if (f.estat === "OBERTES") and.push({ estat: { in: OBERTS } });
  else if (f.estat === "TANCADES") and.push({ estat: { notIn: OBERTS } });
  else if (f.estat) and.push({ estat: f.estat });
  if (f.q) {
    const q = f.q;
    const tram = q.match(/\d{3}-\d{1,5}(?:\/\d{2})?/)?.[0];
    and.push({
      OR: [
        { titol: { contains: q, mode: "insensitive" } },
        { titolDefinitiu: { contains: q, mode: "insensitive" } },
        { proponents: { contains: q, mode: "insensitive" } },
        { descriptors: { has: q.toLowerCase() } },
        ...(tram ? [{ numTram: { startsWith: tram } }] : [{ numTram: { contains: q } }]),
      ],
    });
  }
  return { AND: and };
}

function ordreRadar(f: FiltresRadar): Prisma.ParlamentIniciativaOrderByWithRelationInput[] {
  switch (f.ordre) {
    case "antigues":
      return [{ dataObertura: { sort: "asc", nulls: "last" } }, { numTram: "asc" }];
    case "tram":
      return [{ numTram: "asc" }];
    case "actualitzades":
      return [{ updatedAt: "desc" }];
    default:
      return [{ dataObertura: { sort: "desc", nulls: "last" } }, { numTram: "desc" }];
  }
}

export interface RadarDTO {
  legislatura: string | null;
  total: number;
  pagina: number;
  mida: number;
  files: IniciativaFilaDTO[];
  resum: { total: number; propies: number; seguides: number; obertes: number };
  facetes: {
    tipologies: Array<{ codi: string; nom: string; n: number; categoria: string }>;
    organs: Array<{ organ: string; n: number }>;
    grups: Array<{ codi: string; nom: string; sigles: string | null; color: string | null; propi: boolean }>;
  };
}

export async function llistaRadar(
  espai: { id: string; legislatura: string | null },
  f: FiltresRadar,
  /** Restricció d'àmbit dels permisos (lib/parlament-permisos-db.ts whereIniciativesAmbit) */
  opts: { restriccio?: Prisma.ParlamentIniciativaWhereInput | null } = {}
): Promise<RadarDTO> {
  const legislatura = legislaturaEspai(espai);
  const buit: RadarDTO = {
    legislatura,
    total: 0,
    pagina: f.pagina,
    mida: f.mida,
    files: [],
    resum: { total: 0, propies: 0, seguides: 0, obertes: 0 },
    facetes: { tipologies: [], organs: [], grups: [] },
  };
  if (!legislatura) return buit;
  const r = opts.restriccio ?? null;
  const where: Prisma.ParlamentIniciativaWhereInput = r ? { AND: [whereRadar(espai.id, legislatura, f), r] } : whereRadar(espai.id, legislatura, f);
  const base: Prisma.ParlamentIniciativaWhereInput = r ? { espaiId: espai.id, legislatura, AND: [r] } : { espaiId: espai.id, legislatura };
  const [total, files, tot, propies, seguides, obertes, tips, organs, grups] = await Promise.all([
    prisma.parlamentIniciativa.count({ where }),
    prisma.parlamentIniciativa.findMany({ where, orderBy: ordreRadar(f), skip: (f.pagina - 1) * f.mida, take: f.mida, select: selectFila }),
    prisma.parlamentIniciativa.count({ where: base }),
    prisma.parlamentIniciativa.count({ where: { ...base, propia: true } }),
    prisma.parlamentIniciativa.count({ where: { ...base, seguida: true } }),
    prisma.parlamentIniciativa.count({ where: { ...base, estat: { in: OBERTS } } }),
    prisma.parlamentIniciativa.groupBy({ by: ["tipologia"], where: base, _count: { _all: true } }),
    prisma.parlamentIniciativa.groupBy({ by: ["organ"], where: { ...base, organ: { not: null } }, _count: { _all: true } }),
    prisma.parlamentGrup.findMany({ where: { espaiId: espai.id, legislatura }, select: { codi: true, nom: true, sigles: true, color: true, propi: true }, orderBy: { nom: "asc" } }),
  ]);
  return {
    legislatura,
    total,
    pagina: f.pagina,
    mida: f.mida,
    files: files.map(aFila),
    resum: { total: tot, propies, seguides, obertes },
    facetes: {
      tipologies: tips
        .map((t) => ({ codi: t.tipologia, nom: nomTipologia(t.tipologia), n: t._count._all, categoria: categoriaTipologia(t.tipologia) }))
        .sort((a, b) => a.codi.localeCompare(b.codi)),
      organs: organs
        .filter((o) => o.organ)
        .map((o) => ({ organ: o.organ as string, n: o._count._all }))
        .sort((a, b) => b.n - a.n),
      grups,
    },
  };
}

// ─── Fitxa ────────────────────────────────────────────────────────────────────

export interface IniciativaDetallDTO extends IniciativaFilaDTO {
  legislatura: string;
  titolDefinitiu: string | null;
  numDefinitiu: string | null;
  proponentsDiputats: string[];
  organNom: string | null;
  situacio: string | null;
  cloenda: string | null;
  procediment: string | null;
  descriptors: string[];
  numEntrada: string | null;
  publicacions: PublicacioIniciativa[];
  url: string | null;
  notes: string | null;
  seguidaPer: { id: string; nom: string } | null;
  seguidaAt: string | null;
  detallAt: string | null;
  tramits: Array<{
    id: string;
    ordre: number;
    data: string | null;
    descripcio: string;
    observacions: string | null;
    terminiInici: string | null;
    terminiFi: string | null;
    terminiDies: number | null;
    organ: string | null;
    numSessio: string | null;
    publicacio: string | null;
    documentUrl: string | null;
  }>;
  terminis: Array<{ id: string; tipus: string; titol: string; data: string }>;
  /** Text de cada publicació BOPC (pàgina citada i la següent), per mostrar-ne el cos */
  textos?: TextIniciativaDTO[];
  proponentsResolts: {
    grups: Array<{ codi: string; nom: string; sigles: string | null; color: string | null }>;
    diputats: Array<{ codi: string; nomComplet: string }>;
  };
  relacionats: {
    documents: Array<{ id: string; nom: string; estat: string; tipus: string }>;
    documentsOcults: number;
    propostes: Array<{ id: string; titol: string; numero: string | null }> | null;
    intervencions: Array<{ id: string; politic: string; data: string; resum: string | null }> | null;
  };
}

export interface Viewer {
  id: string;
  role: Role;
}

export async function carregaIniciativa(espai: { id: string; legislatura: string | null }, numTram: string, viewer: Viewer): Promise<IniciativaDetallDTO | null> {
  const r = await prisma.parlamentIniciativa.findFirst({
    where: { espaiId: espai.id, numTram },
    orderBy: { legislatura: "desc" },
    include: { tramits: { orderBy: { ordre: "asc" } } },
  });
  if (!r) return null;

  const [terminis, grups, diputats, seguidaPer, docs, potProp, potInt, textos] = await Promise.all([
    prisma.terminiParlamentari.findMany({
      where: { OR: [{ externalId: { startsWith: prefixExternalIniciativa(espai.id, r.numTram) } }, { numTram: r.numTram, font: "MANUAL" }] },
      orderBy: { data: "asc" },
      select: { id: true, tipus: true, titol: true, data: true },
      take: 50,
    }),
    r.proponentsGrups.length
      ? prisma.parlamentGrup.findMany({ where: { espaiId: espai.id, legislatura: r.legislatura, codi: { in: r.proponentsGrups } }, select: { codi: true, nom: true, sigles: true, color: true } })
      : [],
    r.proponentsDiputats.length
      ? prisma.parlamentDiputat.findMany({ where: { espaiId: espai.id, legislatura: r.legislatura, codi: { in: r.proponentsDiputats } }, select: { codi: true, nomComplet: true } })
      : [],
    r.seguidaPerId ? prisma.user.findUnique({ where: { id: r.seguidaPerId }, select: { id: true, name: true } }) : null,
    prisma.driveTramit.findMany({
      where: { numTram: r.numTram, node: { eliminat: false } },
      select: { estat: true, tipus: true, node: { select: { id: true, nom: true } } },
      take: 20,
    }),
    hasPermission(viewer.id, viewer.role, "propostes-resolucio", "VIEW").catch(() => false),
    hasPermission(viewer.id, viewer.role, "intervencions", "VIEW").catch(() => false),
    textosIniciativa(espai.id, r).catch(() => [] as TextIniciativaDTO[]),
  ]);

  // Proponents d'altres legislatures (o que ja no són a la composició): catàleg històric de persones
  const trobats = new Set(diputats.map((d) => d.codi));
  const absents = r.proponentsDiputats.filter((c) => !trobats.has(c));
  const historics: Array<{ codi: string; nomComplet: string }> = [];
  if (absents.length) {
    for (const [codi, nomComplet] of Array.from(await nomsPersones(absents))) historics.push({ codi, nomComplet });
  } else if (!r.proponentsDiputats.length && r.proponents) {
    historics.push(...(await personesDeText(r.proponents)));
  }
  const apresos = r.situacio === r.situacioCodi || r.cloenda === r.cloendaCodi ? await codisSiap().catch(() => null) : null;
  const situacio = r.situacio && r.situacio === r.situacioCodi ? apresos?.SITUACIO?.[r.situacio] ?? r.situacio : r.situacio;
  const cloenda = r.cloenda && r.cloenda === r.cloendaCodi ? apresos?.CLOENDA?.[r.cloenda] ?? r.cloenda : r.cloenda;

  const access = docs.length ? await getNodesAccess(viewer, docs.map((d) => d.node.id)) : new Map();
  const visibles = docs.filter((d) => access.get(d.node.id)?.canView);
  const [propostes, intervencions] = await Promise.all([
    potProp
      ? prisma.propostaResolucio.findMany({ where: { numero: { contains: r.numTram } }, select: { id: true, titol: true, numero: true }, take: 10 })
      : null,
    potInt
      ? prisma.intervencio.findMany({ where: { tags: { has: r.numTram } }, orderBy: { data: "desc" }, select: { id: true, politic: true, data: true, resum: true }, take: 20 })
      : null,
  ]);

  return {
    ...aFila(r),
    legislatura: r.legislatura,
    titolDefinitiu: r.titolDefinitiu,
    numDefinitiu: r.numDefinitiu,
    proponentsDiputats: r.proponentsDiputats,
    organNom: r.organNom,
    situacio,
    cloenda,
    procediment: r.procediment,
    descriptors: r.descriptors,
    numEntrada: r.numEntrada,
    publicacions: Array.isArray(r.publicacions) ? (r.publicacions as unknown as PublicacioIniciativa[]) : [],
    url: r.url,
    notes: r.notes,
    seguidaPer: seguidaPer ? { id: seguidaPer.id, nom: seguidaPer.name } : null,
    seguidaAt: r.seguidaAt?.toISOString() ?? null,
    detallAt: r.detallAt?.toISOString() ?? null,
    tramits: r.tramits.map((t) => ({
      id: t.id,
      ordre: t.ordre,
      data: t.data?.toISOString() ?? null,
      descripcio: t.descripcio,
      observacions: t.observacions,
      terminiInici: t.terminiInici?.toISOString() ?? null,
      terminiFi: t.terminiFi?.toISOString() ?? null,
      terminiDies: t.terminiDies,
      organ: t.organ,
      numSessio: t.numSessio,
      publicacio: t.publicacio,
      documentUrl: t.documentUrl,
    })),
    terminis: terminis.map((t) => ({ ...t, data: t.data.toISOString() })),
    textos,
    proponentsResolts: { grups, diputats: [...diputats, ...historics.filter((h) => !trobats.has(h.codi))] },
    relacionats: {
      documents: visibles.map((d) => ({ id: d.node.id, nom: d.node.nom, estat: d.estat, tipus: d.tipus })),
      documentsOcults: docs.length - visibles.length,
      propostes,
      intervencions: intervencions?.map((i) => ({ id: i.id, politic: i.politic, data: i.data.toISOString(), resum: i.resum })) ?? null,
    },
  };
}

/** Darreres iniciatives seguides o pròpies amb moviment (per a l'Inici). */
export async function resumIniciatives(espai: { id: string; legislatura: string | null }) {
  const legislatura = legislaturaEspai(espai);
  if (!legislatura) return null;
  const base = { espaiId: espai.id, legislatura };
  const [total, propies, seguides, obertes, properTermini] = await Promise.all([
    prisma.parlamentIniciativa.count({ where: base }),
    prisma.parlamentIniciativa.count({ where: { ...base, propia: true } }),
    prisma.parlamentIniciativa.count({ where: { ...base, seguida: true } }),
    prisma.parlamentIniciativa.count({ where: { ...base, estat: { in: OBERTS }, OR: [{ propia: true }, { seguida: true }] } }),
    prisma.terminiParlamentari.findFirst({
      where: { font: "AUTO", externalId: { startsWith: `parl:${espai.id}:` }, data: { gte: new Date() } },
      orderBy: { data: "asc" },
      select: { titol: true, data: true, numTram: true },
    }),
  ]);
  return { total, propies, seguides, obertes, properTermini: properTermini ? { ...properTermini, data: properTermini.data.toISOString() } : null };
}
