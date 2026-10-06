/**
 * Lectura d'òrgans, agenda i sessions d'un espai parlamentari. NOMÉS servidor.
 * Les rutes /api/parlament/espais/[slug]/{agenda,sessions,comissions} en fan
 * servir aquestes funcions; els tipus de resposta són a
 * components/parlament/sessions/tipus.ts.
 */

import type { EspaiParlamentari, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { normalitzaLegislatura } from "./parlament-composicio";
import { ORGAN_CARREC_ORDRE, TIPUS_COMISSIO, dataLocalIso, instantMadrid, sumaDies, trobaGrup, type OrganCarrec, type OrganTipus } from "./parlament-sessions-core";

export function legislaturaEspai(espai: Pick<EspaiParlamentari, "legislatura">, override?: string | null): string {
  return normalitzaLegislatura(override ?? espai.legislatura) ?? "15";
}

interface Context {
  legislatura: string;
  /** Codis dels diputats del grup propi */
  propis: Set<string>;
  grups: Array<{ codi: string; nom: string; sigles: string | null; color: string | null; propi: boolean }>;
  /** Òrgans on hi ha algun diputat propi (actiu) */
  organsNostres: Set<string>;
}

async function context(espai: EspaiParlamentari, legOverride?: string | null): Promise<Context> {
  const legislatura = legislaturaEspai(espai, legOverride);
  const [diputats, grups] = await Promise.all([
    prisma.parlamentDiputat.findMany({ where: { espaiId: espai.id, legislatura, propi: true }, select: { codi: true } }),
    prisma.parlamentGrup.findMany({ where: { espaiId: espai.id, legislatura }, select: { codi: true, nom: true, sigles: true, color: true, propi: true } }),
  ]);
  const propis = new Set(diputats.map((d) => d.codi));
  const organsNostres = new Set(
    propis.size
      ? (
          await prisma.parlamentOrganMembre.findMany({
            where: { actiu: true, diputatCodi: { in: Array.from(propis) }, organ: { espaiId: espai.id, legislatura } },
            select: { organId: true },
            distinct: ["organId"],
          })
        ).map((m) => m.organId)
      : []
  );
  return { legislatura, propis, grups, organsNostres };
}

/** Grup propi per als components de visualització ({ label, color }). */
function grupPropiRef(ctx: Context) {
  const g = ctx.grups.find((x) => x.propi);
  return g ? { label: g.sigles ?? g.nom, color: g.color ?? "#94a3b8", nom: g.nom, propi: true } : null;
}

function grupInfo(ctx: Context, nom: string | null | undefined) {
  const g = trobaGrup(nom, ctx.grups);
  return g ? { codi: g.codi, sigles: g.sigles ?? g.nom, color: g.color, propi: g.propi } : null;
}

const SESSIO_LLISTA_SELECT = {
  id: true, organId: true, organCodi: true, organNom: true, numSessio: true, data: true, hora: true, horaText: true, condicio: true,
  caracter: true, tipus: true, lloc: true, estat: true, directe: true, urlOrdreDia: true, urlPrevisio: true, ordreDiaAt: true,
  organ: { select: { sigla: true, tipus: true } },
  _count: { select: { punts: true, acords: true, videos: true } },
} satisfies Prisma.ParlamentSessioSelect;

type SessioLlistaRow = Prisma.ParlamentSessioGetPayload<{ select: typeof SESSIO_LLISTA_SELECT }>;

function sessioLlista(s: SessioLlistaRow, ctx: Context) {
  return {
    id: s.id,
    organCodi: s.organCodi,
    organNom: s.organNom,
    organSigla: s.organ?.sigla ?? null,
    organTipus: (s.organ?.tipus ?? (s.organCodi === "46" ? "PLE" : "ALTRE")) as OrganTipus,
    numSessio: s.numSessio,
    data: s.data.toISOString(),
    dataLocal: dataLocalIso(s.data),
    hora: s.hora,
    horaText: s.horaText,
    condicio: s.condicio,
    caracter: s.caracter,
    tipus: s.tipus,
    lloc: s.lloc,
    estat: s.estat,
    directe: s.directe,
    urlOrdreDia: s.urlOrdreDia,
    urlPrevisio: s.urlPrevisio,
    nPunts: s._count.punts,
    nAcords: s._count.acords,
    nVideos: s._count.videos,
    nostre: !!s.organId && ctx.organsNostres.has(s.organId),
  };
}

/**
 * Codis d'òrgan que passen el filtre d'àmbit (null = sense filtre). Inclou el
 * Ple (46) i els òrgans creats a partir de l'agenda.
 */
async function organsPermesos(espaiId: string, legislatura: string, permet?: (codi: string, sigla: string | null) => boolean): Promise<string[] | null> {
  if (!permet) return null;
  const organs = await prisma.parlamentOrgan.findMany({ where: { espaiId, legislatura }, select: { codi: true, sigla: true } });
  const codis = new Set(organs.filter((o) => permet(o.codi, o.sigla)).map((o) => o.codi));
  if (permet("46", null)) codis.add("46");
  return Array.from(codis);
}

// ─── Agenda ───────────────────────────────────────────────────────────────────

export type AgendaDTO = Awaited<ReturnType<typeof carregaAgenda>>;
export type SessionsDTO = Awaited<ReturnType<typeof carregaSessions>>;
export type SessioDTO = NonNullable<Awaited<ReturnType<typeof carregaSessio>>>;
export type ComissionsDTO = Awaited<ReturnType<typeof carregaComissions>>;
export type OrganDTO = NonNullable<Awaited<ReturnType<typeof carregaOrgan>>>;
export type SessioFilaDTO = ReturnType<typeof sessioLlista>;

export async function carregaAgenda(
  espai: EspaiParlamentari,
  o: { desde?: string | null; dies?: number; nostres?: boolean; legislatura?: string | null; permetOrgan?: (codi: string, sigla: string | null) => boolean }
) {
  const ctx = await context(espai, o.legislatura);
  const permesos = await organsPermesos(espai.id, ctx.legislatura, o.permetOrgan);
  const avui = dataLocalIso(new Date());
  const desde = o.desde && /^\d{4}-\d{2}-\d{2}$/.test(o.desde) ? o.desde : avui;
  const dies = Math.max(1, Math.min(62, o.dies ?? 14));
  const fins = sumaDies(desde, dies);
  const files = await prisma.parlamentSessio.findMany({
    where: {
      espaiId: espai.id,
      legislatura: ctx.legislatura,
      data: { gte: instantMadrid(desde), lt: instantMadrid(fins) },
      ...(o.nostres && { organId: { in: Array.from(ctx.organsNostres) } }),
      ...(permesos && { organCodi: { in: permesos } }),
    },
    orderBy: [{ data: "asc" }, { organNom: "asc" }],
    take: 500,
    select: SESSIO_LLISTA_SELECT,
  });
  // Primers punts de l'ordre del dia (per a la vista de llista)
  const punts = await prisma.parlamentPuntOrdre.findMany({
    where: { sessioId: { in: files.map((f) => f.id) } },
    orderBy: { ordre: "asc" },
    select: { sessioId: true, ordre: true, titol: true, numTrams: true },
  });
  const perSessio = new Map<string, Array<{ ordre: number; titol: string; numTrams: string[] }>>();
  for (const p of punts) {
    const l = perSessio.get(p.sessioId) ?? [];
    if (l.length < 4) l.push({ ordre: p.ordre, titol: p.titol, numTrams: p.numTrams });
    perSessio.set(p.sessioId, l);
  }
  const darreraSync = await prisma.parlamentSincronitzacio
    .findFirst({ where: { espaiId: espai.id, font: "agenda", estat: { in: ["OK", "AMB_ERRORS", "PARCIAL"] } }, orderBy: { inici: "desc" }, select: { fi: true } })
    .catch(() => null);
  return {
    legislatura: ctx.legislatura,
    desde,
    fins,
    teNostres: ctx.organsNostres.size > 0,
    grupPropi: grupPropiRef(ctx),
    darreraSync: darreraSync?.fi?.toISOString() ?? null,
    sessions: files.map((s) => ({ ...sessioLlista(s, ctx), punts: perSessio.get(s.id) ?? [] })),
  };
}

// ─── Llista de sessions (Plens o Comissions) ──────────────────────────────────

export async function carregaSessions(
  espai: EspaiParlamentari,
  o: {
    ambit: "ple" | "comissions";
    organCodi?: string | null;
    estat?: string | null;
    pagina?: number;
    perPagina?: number;
    nostres?: boolean;
    legislatura?: string | null;
    /** Àmbit de permisos: òrgans (codi, sigla) que l'usuari pot veure. S'aplica abans de paginar. */
    permetOrgan?: (codi: string, sigla: string | null) => boolean;
  }
) {
  const ctx = await context(espai, o.legislatura);
  const permesos = await organsPermesos(espai.id, ctx.legislatura, o.permetOrgan);
  const perPagina = Math.max(5, Math.min(100, o.perPagina ?? 30));
  const pagina = Math.max(1, o.pagina ?? 1);
  const where: Prisma.ParlamentSessioWhereInput = {
    espaiId: espai.id,
    legislatura: ctx.legislatura,
    ...(o.ambit === "ple"
      ? { organCodi: "46" }
      : o.organCodi
        ? { organCodi: o.organCodi }
        : { organ: { tipus: { in: TIPUS_COMISSIO } } }),
    ...(o.estat === "CONVOCADA" || o.estat === "CELEBRADA" || o.estat === "SUSPESA" ? { estat: o.estat } : {}),
    ...(o.nostres && { organId: { in: Array.from(ctx.organsNostres) } }),
    ...(permesos && { AND: [{ organCodi: { in: permesos } }] }),
  };
  const [total, files, properes] = await Promise.all([
    prisma.parlamentSessio.count({ where }),
    prisma.parlamentSessio.findMany({ where, orderBy: { data: "desc" }, skip: (pagina - 1) * perPagina, take: perPagina, select: SESSIO_LLISTA_SELECT }),
    prisma.parlamentSessio.findMany({
      where: { ...where, data: { gte: instantMadrid(dataLocalIso(new Date())) }, estat: "CONVOCADA" },
      orderBy: { data: "asc" },
      take: 5,
      select: SESSIO_LLISTA_SELECT,
    }),
  ]);
  return {
    legislatura: ctx.legislatura,
    total,
    pagina,
    perPagina,
    grupPropi: grupPropiRef(ctx),
    properes: properes.map((s) => sessioLlista(s, ctx)),
    sessions: files.map((s) => sessioLlista(s, ctx)),
  };
}

// ─── Detall d'una sessió ──────────────────────────────────────────────────────

export async function carregaSessio(espai: EspaiParlamentari, id: string) {
  const s = await prisma.parlamentSessio.findFirst({
    where: { id, espaiId: espai.id },
    include: {
      organ: { select: { id: true, codi: true, nom: true, sigla: true, tipus: true } },
      punts: { orderBy: { ordre: "asc" } },
      acords: { orderBy: { ordre: "asc" } },
      videos: {
        orderBy: { data: "asc" },
        include: { intervencions: { orderBy: [{ ordre: "asc" }] } },
      },
    },
  });
  if (!s) return null;
  const ctx = await context(espai, s.legislatura);

  // Iniciatives del radar (si existeixen) per enllaçar els trams
  const trams = Array.from(new Set([...s.punts.flatMap((p) => p.numTrams), ...s.acords.map((a) => a.numTram).filter((t): t is string => !!t)]));
  const iniciatives = trams.length
    ? await prisma.parlamentIniciativa
        .findMany({ where: { espaiId: espai.id, numTram: { in: trams } }, select: { numTram: true, titol: true, propia: true, seguida: true, extracte: true } })
        .then((rows) => rows.map(({ extracte, ...r }) => ({ ...r, ...(extracte ? { extracte } : {}) }) as { numTram: string; titol: string; propia: boolean; seguida: boolean; extracte?: string }))
        .catch(() => [])
    : [];
  // Intervencions del Govern (dades obertes) del mateix dia i trams
  const dia = dataLocalIso(s.data);
  const govern = await prisma.parlamentIntervencioGovern.findMany({
    where: {
      espaiId: espai.id,
      OR: [
        ...(trams.length ? [{ numTram: { in: trams } }] : []),
        ...(s.organCodi === "46" && s.numSessio ? [{ sessioPlenaria: s.numSessio }] : []),
        ...(s.videos.length ? [{ videoId: { in: s.videos.map((v) => v.videoId) } }] : []),
      ],
      data: { gte: new Date(`${sumaDies(dia, -1)}T00:00:00Z`), lt: new Date(`${sumaDies(dia, 6)}T00:00:00Z`) },
    },
    orderBy: { data: "asc" },
    take: 200,
  });
  // Membres de l'òrgan propis (per ressaltar)
  const diputatsPropis = Array.from(ctx.propis);

  // Vídeos: amaga la versió en llengua de signes si n'hi ha una de principal del mateix moment
  const videos = s.videos.filter((v) => !v.signes || !s.videos.some((x) => !x.signes && Math.abs(x.data.getTime() - v.data.getTime()) < 3_600_000));

  return {
    sessio: {
      id: s.id,
      legislatura: s.legislatura,
      organCodi: s.organCodi,
      organNom: s.organNom,
      organSigla: s.organ?.sigla ?? null,
      organTipus: (s.organ?.tipus ?? (s.organCodi === "46" ? "PLE" : "ALTRE")) as OrganTipus,
      numSessio: s.numSessio,
      data: s.data.toISOString(),
      dataLocal: dia,
      hora: s.hora,
      horaText: s.horaText,
      condicio: s.condicio,
      caracter: s.caracter,
      tipus: s.tipus,
      lloc: s.lloc,
      estat: s.estat,
      directe: s.directe,
      urlOrdreDia: s.urlOrdreDia,
      urlPrevisio: s.urlPrevisio,
      urlAcords: s.urlAcords,
      dspc: (Array.isArray(s.dspc) ? s.dspc : []) as Array<{ serie?: string; numero?: string; parts?: string[]; data?: string | null; url: string }>,
      transcripcions: (Array.isArray(s.transcripcions) ? s.transcripcions : []) as Array<{ part?: string; data?: string | null; titol?: string; url: string }>,
      votacions: (Array.isArray(s.votacions) ? s.votacions : []) as Array<{ context: string | null; numTram: string | null; resultat: string; favor: number | null; contra: number | null; abstencio: number | null; unanimitat: boolean; font: string; document?: string }>,
      ordreDiaAt: s.ordreDiaAt?.toISOString() ?? null,
      acordsAt: s.acordsAt?.toISOString() ?? null,
      nostre: !!s.organId && ctx.organsNostres.has(s.organId),
    },
    punts: s.punts.map((p) => ({
      ordre: p.ordre,
      titol: p.titol,
      numTrams: p.numTrams,
      proponents: p.proponents,
      tramit: p.tramit,
      nota: p.nota,
      refs: (Array.isArray(p.refs) ? p.refs : []) as Array<{ etiqueta: string; text: string; url: string | null }>,
    })),
    acords: s.acords.map((a) => ({
      ordre: a.ordre,
      titol: a.titol,
      numTram: a.numTram,
      text: a.text,
      resultat: a.resultat,
      organSigla: a.organSigla,
      votsFavor: a.votsFavor,
      votsContra: a.votsContra,
      votsAbstencio: a.votsAbstencio,
      votsGrups: (a.votsGrups ?? null) as { favor?: string[]; contra?: string[]; abstencio?: string[] } | null,
    })),
    videos: videos.map((v) => ({
      id: v.id,
      videoId: v.videoId,
      agrupacio: v.agrupacio,
      titol: v.titol,
      descripcio: v.descripcio,
      data: v.data.toISOString(),
      duradaSeg: v.duradaSeg,
      signes: v.signes,
      urlHls: v.urlHls,
      intervencions: v.intervencions.map((i) => ({
        id: i.id,
        estratId: i.estratId,
        inici: i.inici,
        offsetSeg: i.offsetSeg,
        duradaSeg: i.duradaSeg,
        tipus: i.tipus,
        orador: i.orador,
        grup: i.grup,
        diputatCodi: i.diputatCodi,
        grupCodi: i.grupCodi,
        urlHls: i.urlHls,
        propi: !!i.diputatCodi && ctx.propis.has(i.diputatCodi),
      })),
    })),
    iniciatives,
    govern: govern.map((g) => ({
      id: g.id,
      nom: g.nom,
      carrec: g.carrec,
      departament: g.departament,
      data: g.data?.toISOString() ?? null,
      tipus: g.tipus,
      descripcio: g.descripcio,
      numTram: g.numTram,
      urlTranscripcio: g.urlTranscripcio,
      urlVideo: g.urlVideo,
    })),
    grups: ctx.grups,
    grupPropi: grupPropiRef(ctx),
    diputatsPropis,
  };
}

// ─── Comissions i òrgans ──────────────────────────────────────────────────────

const TIPUS_LLISTA_ORGANS: OrganTipus[] = [...TIPUS_COMISSIO, "MESA", "JUNTA_PORTAVEUS", "DIPUTACIO_PERMANENT"];

export async function carregaComissions(espai: EspaiParlamentari, o: { legislatura?: string | null } = {}) {
  const ctx = await context(espai, o.legislatura);
  const ara = new Date();
  const organs = await prisma.parlamentOrgan.findMany({
    where: { espaiId: espai.id, legislatura: ctx.legislatura, tipus: { in: TIPUS_LLISTA_ORGANS } },
    orderBy: [{ tipus: "asc" }, { nom: "asc" }],
    include: { membres: { where: { actiu: true }, select: { diputatCodi: true, nom: true, carrec: true, grupNom: true } } },
  });
  const ids = organs.map((o) => o.id);
  const [properes, darreres] = await Promise.all([
    prisma.parlamentSessio.findMany({
      where: { organId: { in: ids }, data: { gte: instantMadrid(dataLocalIso(ara)) }, estat: "CONVOCADA" },
      orderBy: { data: "asc" },
      select: { id: true, organId: true, data: true, hora: true },
    }),
    prisma.parlamentSessio.groupBy({ by: ["organId"], where: { organId: { in: ids }, estat: "CELEBRADA" }, _max: { data: true }, _count: { _all: true } }),
  ]);
  return {
    legislatura: ctx.legislatura,
    teComposicio: organs.some((o) => o.membres.length > 0),
    teNostres: ctx.propis.size > 0,
    grupPropi: grupPropiRef(ctx),
    organs: organs.map((o) => {
      const persones = new Set(o.membres.map((m) => m.diputatCodi));
      const nostres = o.membres.filter((m) => ctx.propis.has(m.diputatCodi));
      const unics = new Map<string, { codi: string; nom: string; carrec: OrganCarrec }>();
      for (const m of nostres.sort((a, b) => ORGAN_CARREC_ORDRE[a.carrec as OrganCarrec] - ORGAN_CARREC_ORDRE[b.carrec as OrganCarrec])) {
        if (!unics.has(m.diputatCodi)) unics.set(m.diputatCodi, { codi: m.diputatCodi, nom: m.nom, carrec: m.carrec as OrganCarrec });
      }
      const presidencia = o.membres.find((m) => m.carrec === "PRESIDENT");
      const propera = properes.find((p) => p.organId === o.id);
      const d = darreres.find((x) => x.organId === o.id);
      return {
        id: o.id,
        codi: o.codi,
        nom: o.nom,
        sigla: o.sigla,
        tipus: o.tipus as OrganTipus,
        finalitzada: o.finalitzada,
        nMembres: persones.size,
        nostres: Array.from(unics.values()),
        presidencia: presidencia ? { nom: presidencia.nom, grup: grupInfo(ctx, presidencia.grupNom) } : null,
        propera: propera ? { id: propera.id, data: propera.data.toISOString(), hora: propera.hora } : null,
        darrera: d?._max.data?.toISOString() ?? null,
        nSessions: d?._count._all ?? 0,
        composicioAt: o.composicioAt?.toISOString() ?? null,
      };
    }),
  };
}

export async function carregaOrgan(espai: EspaiParlamentari, codi: string, o: { legislatura?: string | null } = {}) {
  const ctx = await context(espai, o.legislatura);
  const organ = await prisma.parlamentOrgan.findUnique({
    where: { espaiId_legislatura_codi: { espaiId: espai.id, legislatura: ctx.legislatura, codi } },
    include: { membres: { orderBy: [{ actiu: "desc" }, { nom: "asc" }] } },
  });
  if (!organ) return null;
  const diputats = await prisma.parlamentDiputat.findMany({
    where: { espaiId: espai.id, legislatura: ctx.legislatura, codi: { in: organ.membres.map((m) => m.diputatCodi) } },
    select: { id: true, codi: true, foto: true, grup: { select: { codi: true, sigles: true, nom: true, color: true, propi: true } } },
  });
  const perCodi = new Map(diputats.map((d) => [d.codi, d]));
  const sessions = await prisma.parlamentSessio.findMany({
    where: { espaiId: espai.id, organId: organ.id },
    orderBy: { data: "desc" },
    take: 60,
    select: SESSIO_LLISTA_SELECT,
  });
  return {
    legislatura: ctx.legislatura,
    grupPropi: grupPropiRef(ctx),
    organ: {
      id: organ.id,
      codi: organ.codi,
      nom: organ.nom,
      sigla: organ.sigla,
      tipus: organ.tipus as OrganTipus,
      url: organ.url,
      ambits: organ.ambits,
      dataConstitucio: organ.dataConstitucio?.toISOString() ?? null,
      finalitzada: organ.finalitzada,
      ponencies: (Array.isArray(organ.ponencies) ? organ.ponencies : []) as Array<{ codi: string; nom: string }>,
      composicioAt: organ.composicioAt?.toISOString() ?? null,
      nostre: ctx.organsNostres.has(organ.id),
    },
    membres: organ.membres.map((m) => {
      const d = perCodi.get(m.diputatCodi);
      const g = d?.grup ?? null;
      const gi = g ? { codi: g.codi, sigles: g.sigles ?? g.nom, color: g.color, propi: g.propi } : grupInfo(ctx, m.grupNom);
      return {
        id: m.id,
        diputatCodi: m.diputatCodi,
        diputatId: d?.id ?? null,
        foto: d?.foto ?? null,
        nom: m.nom,
        grupNom: m.grupNom,
        grup: gi,
        carrec: m.carrec as OrganCarrec,
        carrecText: m.carrecText,
        actiu: m.actiu,
        desde: m.desde?.toISOString() ?? null,
        fins: m.fins?.toISOString() ?? null,
        propi: ctx.propis.has(m.diputatCodi),
      };
    }),
    sessions: sessions.map((s) => sessioLlista(s, ctx)),
  };
}
