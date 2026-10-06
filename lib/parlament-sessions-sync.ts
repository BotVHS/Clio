/**
 * Fonts de sincronització d'òrgans, agenda, sessions i Canal Parlament. NOMÉS servidor.
 *
 *  - «organs»    (diària): comissions i òrgans de la legislatura + composició
 *                (Mesa de l'òrgan, portaveus i membres per grup), per torns.
 *  - «agenda»    (horària): agenda de sessions d'aquesta setmana i la següent,
 *                ordre del dia de cada sessió convocada i detecció de suspensions.
 *  - «sessions»  (diària): sessions tingudes per òrgan, acords (amb totals de
 *                vots quan es publiquen), transcripcions en brut, DSPC (SIAP) i
 *                resultats de votació extrets de la transcripció del Ple.
 *  - «canal»     (diària): vídeos del Canal Parlament (Plens i Comissions)
 *                enllaçats a les sessions i intervencions amb marques de temps.
 *  - «govern-intervencions» (diària): dataset obert de la Generalitat
 *                «Intervencions del Govern al Parlament» (Socrata 7chp-hkce).
 *
 * Bon veí: totes les peticions passen per siapFetch (una alhora, pausa mínima,
 * reintents amb backoff) i cada execució té límits de peticions (les dades
 * històriques s'omplen en diverses execucions).
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { cercaDocuments, siapFetch, textResposta } from "./parlament-siap";
import { apexItemValue, apexRegionHtml, parseApexPage } from "./parlament-siap-core";
import { legislaturaRomana } from "./parlament-composicio";
import { extractAllPdfText } from "./pdf-extract";
import {
  CANAL_AGRUPACIO_COMISSIONS,
  CANAL_AGRUPACIO_PLENS,
  ORGANS_FIXOS,
  PARLAMENT_BASE,
  URL_COMISSIONS,
  URL_SOCRATA_INTERVENCIONS_GOVERN,
  URL_TRANSCRIPCIONS_COMISSIONS,
  URL_TRANSCRIPCIONS_PLE,
  clauNomOrgan,
  dataLocalIso,
  extreuVotacions,
  instantMadrid,
  parseAcordsSessio,
  parseAgenda,
  parseComposicioOrgan,
  parseIntervencionsCanal,
  parseIntervencionsGovern,
  parseLlistaComissions,
  parseLlistaVideosCanal,
  parseOrdreDia,
  parseOrgansLegislatura,
  parsePaginaVideoCanal,
  parsePuntsVideoCanal,
  segmentaTranscripcio,
  parseSessionsTingudes,
  parseTranscripcionsComissions,
  parseTranscripcionsPle,
  refDspc,
  sessioPerData,
  sessionsDeDspc,
  sumaDies,
  tipusDeNomOrgan,
  tipusSessio,
  trobaGrup,
  trobaPerNom,
  urlAcords,
  urlAgendaSessions,
  urlComissio,
  urlOrdreDia,
  urlOrgansLegislatura,
  urlSessionsTingudes,
  type AgendaEntrada,
  type OrganTipus,
  type VotacioText,
} from "./parlament-sessions-core";
import { afegeixError, resultatBuit, type ContextSync, type FontSync, type ResultatSync } from "./parlament-sync-tipus";
import { composicioOrgansDesDeApi } from "./parlament-siap-api";

const HORA = 3_600_000;
const DIA = 24 * HORA;

async function getHtml(url: string, signal?: AbortSignal): Promise<string> {
  const res = await siapFetch(url, { signal, headers: { Accept: "text/html,application/xhtml+xml" } });
  return textResposta(res, "iso-8859-1");
}

function missatge(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function comprovaAbort(signal?: AbortSignal) {
  if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new Error("Sincronització cancel·lada");
}

const dataUtc = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00.000Z`) : null);

/** Afegeix (o substitueix) la clau `font` al registre font acumulat d'una fila. */
function rawAmb(previ: unknown, font: string, dades: unknown): Prisma.InputJsonValue {
  const base = previ && typeof previ === "object" && !Array.isArray(previ) ? (previ as Record<string, unknown>) : {};
  return JSON.parse(JSON.stringify({ ...base, [font]: dades })) as Prisma.InputJsonValue;
}

// ─── Òrgans ───────────────────────────────────────────────────────────────────

type OrganMin = { id: string; codi: string; nom: string; sigla: string | null; tipus: OrganTipus };

async function organsEspai(espaiId: string, legislatura: string): Promise<OrganMin[]> {
  return prisma.parlamentOrgan.findMany({
    where: { espaiId, legislatura },
    select: { id: true, codi: true, nom: true, sigla: true, tipus: true },
  }) as Promise<OrganMin[]>;
}

/** Troba (o crea) l'òrgan pel codi o, si no n'hi ha, pel nom. */
async function resolOrgan(
  espaiId: string,
  legislatura: string,
  organs: OrganMin[],
  o: { codi?: string | null; nom: string }
): Promise<OrganMin | null> {
  const k = clauNomOrgan(o.nom);
  let organ = (o.codi && organs.find((x) => x.codi === o.codi)) || organs.find((x) => clauNomOrgan(x.nom) === k) || null;
  if (!organ && k.startsWith("ple ")) organ = organs.find((x) => x.codi === "46") ?? null;
  if (organ || !o.codi) return organ;
  const nou = (await prisma.parlamentOrgan.upsert({
    where: { espaiId_legislatura_codi: { espaiId, legislatura, codi: o.codi } },
    create: { espaiId, legislatura, codi: o.codi, nom: o.nom, tipus: tipusDeNomOrgan(o.nom), raw: { referencia: { codi: o.codi, nom: o.nom } } },
    update: {},
    select: { id: true, codi: true, nom: true, sigla: true, tipus: true },
  })) as OrganMin;
  organs.push(nou);
  return nou;
}

/** Màxim de composicions que es llegeixen per execució (la resta, a la següent). */
const MAX_COMPOSICIONS = 25;
const REFRESC_COMPOSICIO = 6 * DIA;

export async function executaOrgans(ctx: ContextSync): Promise<ResultatSync> {
  const r = resultatBuit();
  const { espaiId, legislatura, signal, log } = ctx;
  const ara = new Date();

  // 1. Òrgans fixos, comissions per tipus i tots els òrgans amb sessions
  const llista = new Map<string, { nom: string; sigla: string | null; tipus: OrganTipus; ambits?: string | null; finalitzada?: boolean; url: string | null; font: Record<string, unknown> }>();
  for (const f of ORGANS_FIXOS) llista.set(f.codi, { nom: f.nom, sigla: null, tipus: f.tipus, url: f.url, font: { fix: f } });
  try {
    log("Llista de comissions…");
    for (const c of parseLlistaComissions(await getHtml(URL_COMISSIONS, signal))) {
      llista.set(c.codi, { nom: c.nom, sigla: c.sigla, tipus: c.tipus, ambits: c.ambits, finalitzada: c.finalitzada, url: urlComissio(c.codi, legislatura), font: { comissions: c } });
    }
  } catch (e) {
    afegeixError(r, `Llista de comissions: ${missatge(e)}`);
  }
  try {
    log("Òrgans de la legislatura…");
    for (const o of parseOrgansLegislatura(await getHtml(urlOrgansLegislatura(legislaturaRomana(legislatura)), signal))) {
      const prev = llista.get(o.codi);
      if (prev) {
        if (!prev.sigla && o.sigla) prev.sigla = o.sigla;
        prev.font.organsLegislatura = o;
        continue;
      }
      llista.set(o.codi, { nom: o.nom, sigla: o.sigla, tipus: o.tipus, url: null, font: { organsLegislatura: o } });
    }
  } catch (e) {
    afegeixError(r, `Òrgans de la legislatura: ${missatge(e)}`);
  }
  if (llista.size <= ORGANS_FIXOS.length) throw new Error("No s'ha pogut llegir cap llista d'òrgans de parlament.cat");

  const existents = new Map(
    (await prisma.parlamentOrgan.findMany({ where: { espaiId, legislatura }, select: { codi: true, raw: true } })).map((o) => [o.codi, o])
  );
  for (const [codi, o] of Array.from(llista.entries())) {
    const data = {
      nom: o.nom,
      sigla: o.sigla,
      tipus: o.tipus,
      ...(o.url && { url: o.url }),
      ...(o.ambits !== undefined && { ambits: o.ambits }),
      ...(o.finalitzada !== undefined && { finalitzada: o.finalitzada }),
      raw: rawAmb(existents.get(codi)?.raw, "llistes", o.font),
    };
    await prisma.parlamentOrgan.upsert({
      where: { espaiId_legislatura_codi: { espaiId, legislatura, codi } },
      create: { espaiId, legislatura, codi, ...data },
      update: data,
    });
    if (existents.has(codi)) r.actualitzats++;
    else r.creats++;
  }

  // 2a. Composició des de l'historial de l'API JSON (font «composicio»): dates reals
  // d'alta i baixa i Mesa de la comissió, sense cap petició. L'HTML queda com a
  // alternativa per als òrgans que l'API no cobreix i per a àmbits i ponències.
  let coberts = new Set<string>();
  let membresApi = 0;
  try {
    const tots = await prisma.parlamentOrgan.findMany({ where: { espaiId, legislatura }, select: { id: true, codi: true, nom: true } });
    ({ coberts, membres: membresApi } = await composicioOrgansDesDeApi(espaiId, legislatura, tots, ara));
    if (coberts.size) log(`Composició de ${coberts.size} òrgans des de l'API (${membresApi} membres)`);
  } catch (e) {
    afegeixError(r, `Composició des de l'API: ${missatge(e)}`);
  }

  // 2b. Pàgina HTML de l'òrgan (per torns): composició si l'API no el cobreix; àmbits i ponències
  const pendentsTots = await prisma.parlamentOrgan.findMany({
    where: {
      espaiId,
      legislatura,
      url: { not: null },
      finalitzada: false,
      OR: [{ composicioAt: null }, { composicioAt: { lt: new Date(ara.getTime() - REFRESC_COMPOSICIO) } }],
    },
    orderBy: [{ composicioAt: { sort: "asc", nulls: "first" } }, { codi: "asc" }],
    take: MAX_COMPOSICIONS * 2,
  });
  const pendents = pendentsTots
    .filter((o) => !coberts.has(o.codi) || !o.composicioAt || o.composicioAt.getTime() < ara.getTime() - 5 * REFRESC_COMPOSICIO)
    .slice(0, MAX_COMPOSICIONS);
  let membres = membresApi;
  for (const organ of pendents) {
    comprovaAbort(signal);
    try {
      log(`Composició: ${organ.sigla ?? organ.nom}…`);
      const comp = parseComposicioOrgan(await getHtml(organ.url!, signal));
      const perApi = coberts.has(organ.codi);
      if (comp.membres.length === 0 && !perApi) {
        afegeixError(r, `${organ.nom}: la pàgina no té membres (format canviat?)`);
        continue;
      }
      const vistos: string[] = [];
      for (const m of perApi ? [] : comp.membres) {
        await prisma.parlamentOrganMembre.upsert({
          where: { organId_diputatCodi_carrec: { organId: organ.id, diputatCodi: m.codi, carrec: m.carrec } },
          create: { organId: organ.id, diputatCodi: m.codi, nom: m.nom, grupNom: m.grupNom, carrec: m.carrec, carrecText: m.carrecText, desde: ara, raw: m as unknown as Prisma.InputJsonValue },
          update: { nom: m.nom, grupNom: m.grupNom, carrecText: m.carrecText, actiu: true, fins: null, raw: m as unknown as Prisma.InputJsonValue },
        });
        vistos.push(`${m.codi}|${m.carrec}`);
      }
      const actius = await prisma.parlamentOrganMembre.findMany({ where: { organId: organ.id, actiu: true }, select: { id: true, diputatCodi: true, carrec: true } });
      const baixes = perApi ? [] : actius.filter((a) => !vistos.includes(`${a.diputatCodi}|${a.carrec}`)).map((a) => a.id);
      if (baixes.length) await prisma.parlamentOrganMembre.updateMany({ where: { id: { in: baixes } }, data: { actiu: false, fins: ara } });
      await prisma.parlamentOrgan.update({
        where: { id: organ.id },
        data: {
          composicioAt: ara,
          raw: rawAmb(organ.raw, "composicio", { titol: comp.titol, sigla: comp.sigla, ambits: comp.ambits, dataConstitucio: comp.dataConstitucio, ponencies: comp.ponencies, nMembres: comp.membres.length }),
          ...(comp.ambits && { ambits: comp.ambits }),
          ...(comp.dataConstitucio && { dataConstitucio: dataUtc(comp.dataConstitucio) }),
          ...(comp.ponencies.length && { ponencies: comp.ponencies as unknown as Prisma.InputJsonValue }),
          ...(comp.sigla && !organ.sigla && { sigla: comp.sigla }),
        },
      });
      if (!perApi) membres += comp.membres.length;
    } catch (e) {
      if (signal?.aborted) throw e;
      afegeixError(r, `Composició de ${organ.nom}: ${missatge(e)}`);
    }
  }
  r.detalls = { organs: llista.size, composicions: pendents.length, composicionsApi: coberts.size, membres };
  return r;
}

// ─── Sessions: alta i encaix ──────────────────────────────────────────────────

interface DadesSessio {
  organ: OrganMin | null;
  organCodi: string;
  organNom: string;
  numSessio?: string | null;
  pOd0?: string | null;
  dataIso: string;
  hora?: string | null;
  extra?: Omit<Prisma.ParlamentSessioUncheckedUpdateInput, "id" | "espaiId">;
  /** Registre font (es desa a raw[font]) */
  raw?: { font: string; dades: unknown };
}

/**
 * Crea o actualitza una sessió. Encaix: per p_od0, després per (òrgan, número)
 * i, si no, per (òrgan, mateix dia) sense número (sessions de l'agenda que encara
 * no surten a «Sessions tingudes»).
 */
async function desaSessio(espaiId: string, legislatura: string, d: DadesSessio): Promise<{ id: string; creada: boolean }> {
  const select = { id: true, numSessio: true, pOd0: true, raw: true } as const;
  let existent: { id: string; numSessio: string | null; pOd0: string | null; raw: Prisma.JsonValue } | null = null;
  if (d.pOd0) existent = await prisma.parlamentSessio.findUnique({ where: { espaiId_pOd0: { espaiId, pOd0: d.pOd0 } }, select });
  if (!existent && d.numSessio) {
    existent = await prisma.parlamentSessio.findFirst({ where: { espaiId, legislatura, organCodi: d.organCodi, numSessio: d.numSessio }, select });
  }
  if (!existent) {
    const inici = instantMadrid(d.dataIso, "00:00");
    const fi = instantMadrid(sumaDies(d.dataIso, 1), "00:00");
    existent = await prisma.parlamentSessio.findFirst({
      where: {
        espaiId,
        legislatura,
        organCodi: d.organCodi,
        data: { gte: inici, lt: fi },
        // Des de «Sessions tingudes»: la convocada del dia sense número. Des de l'agenda
        // sense p_od0 (Mesa, JP): la del mateix dia i hora (n'hi pot haver dues el mateix dia).
        ...(d.numSessio ? { numSessio: null } : d.pOd0 ? { pOd0: null } : { pOd0: null, hora: d.hora ?? null, ...(d.hora ? {} : { condicio: d.extra?.condicio as string | null | undefined }) }),
      },
      orderBy: { data: "asc" },
      select,
    });
  }
  const base = {
    organId: d.organ?.id ?? null,
    organCodi: d.organCodi,
    organNom: d.organ?.nom ?? d.organNom,
    data: instantMadrid(d.dataIso, d.hora ?? null),
    hora: d.hora ?? null,
    ...(d.numSessio && { numSessio: d.numSessio }),
    ...(d.pOd0 && { pOd0: d.pOd0 }),
    ...d.extra,
    ...(d.raw && { raw: rawAmb(existent?.raw, d.raw.font, d.raw.dades) }),
  };
  if (existent) {
    await prisma.parlamentSessio.update({ where: { id: existent.id }, data: base });
    return { id: existent.id, creada: false };
  }
  const nova = await prisma.parlamentSessio.create({
    data: { ...(base as Prisma.ParlamentSessioUncheckedCreateInput), espaiId, legislatura },
    select: { id: true },
  });
  return { id: nova.id, creada: true };
}

// ─── Agenda ───────────────────────────────────────────────────────────────────

const MAX_ORDRES_DIA = 20;

export async function executaAgenda(ctx: ContextSync): Promise<ResultatSync> {
  const r = resultatBuit();
  const { espaiId, legislatura, signal, log } = ctx;
  const ara = new Date();
  const avui = dataLocalIso(ara);
  const organs = await organsEspai(espaiId, legislatura);

  const entrades: AgendaEntrada[] = [];
  let setmanesOk = 0;
  for (const dia of [avui, sumaDies(avui, 7)]) {
    try {
      log(`Agenda de la setmana del ${dia}…`);
      entrades.push(...parseAgenda(await getHtml(urlAgendaSessions(dia), signal)));
      setmanesOk++;
    } catch (e) {
      if (signal?.aborted) throw e;
      afegeixError(r, `Agenda (${dia}): ${missatge(e)}`);
    }
  }
  if (setmanesOk === 0) throw new Error("No s'ha pogut llegir l'agenda de parlament.cat");

  const vistes: string[] = [];
  for (const e of entrades) {
    // Només sessions d'òrgans (amb ordre del dia o d'un òrgan conegut)
    const organ = await resolOrgan(espaiId, legislatura, organs, { codi: e.organCodi, nom: e.titol.replace(/^Ponència:\s*/i, "Ponència: ") });
    if (!organ && !e.pOd0) continue;
    const futur = e.dataIso >= avui;
    const { id, creada } = await desaSessio(espaiId, legislatura, {
      organ,
      organCodi: organ?.codi ?? e.organCodi ?? "0",
      organNom: organ?.nom ?? e.titol,
      pOd0: e.pOd0,
      dataIso: e.dataIso,
      hora: e.hora,
      extra: {
        horaText: e.hora ? null : e.horaText,
        condicio: e.condicio,
        caracter: e.caracter,
        tipus: tipusSessio(e.caracter),
        lloc: e.lloc,
        directe: e.directe,
        aparicio: dataUtc(e.aparicio),
        urlOrdreDia: e.urlOrdreDia,
        urlPrevisio: e.urlPrevisio,
        agendaVistaAt: ara,
        ...(futur && { estat: "CONVOCADA" as const }),
      },
      raw: { font: "agenda", dades: e },
    });
    vistes.push(id);
    if (creada) r.creats++;
    else r.actualitzats++;
  }

  // Suspeses: convocades dins del rang llegit que ja no hi surten
  let suspeses = 0;
  if (setmanesOk === 2) {
    const res = await prisma.parlamentSessio.updateMany({
      where: {
        espaiId,
        legislatura,
        estat: "CONVOCADA",
        id: { notIn: vistes },
        agendaVistaAt: { not: null },
        data: { gte: instantMadrid(avui, "00:00"), lt: instantMadrid(sumaDies(avui, 14), "00:00") },
      },
      data: { estat: "SUSPESA" },
    });
    suspeses = res.count;
  }

  // Ordre del dia de les sessions convocades (nou o refrescat cada 6 h)
  const perLlegir = await prisma.parlamentSessio.findMany({
    where: {
      espaiId,
      legislatura,
      pOd0: { not: null },
      data: { gte: new Date(ara.getTime() - DIA) },
      OR: [{ ordreDiaAt: null }, { ordreDiaAt: { lt: new Date(ara.getTime() - 6 * HORA) } }],
    },
    orderBy: { data: "asc" },
    take: MAX_ORDRES_DIA,
    select: { id: true, pOd0: true, organNom: true, raw: true },
  });
  let punts = 0;
  for (const s of perLlegir) {
    comprovaAbort(signal);
    try {
      log(`Ordre del dia: ${s.organNom}…`);
      const od = parseOrdreDia(await getHtml(urlOrdreDia(s.pOd0!), signal));
      await prisma.$transaction([
        prisma.parlamentPuntOrdre.deleteMany({ where: { sessioId: s.id } }),
        prisma.parlamentPuntOrdre.createMany({
          data: od.punts.map((p) => ({
            sessioId: s.id,
            ordre: p.ordre,
            titol: p.titol.slice(0, 2000),
            numTrams: p.numTrams,
            proponents: p.proponents,
            tramit: p.tramit,
            nota: p.nota,
            refs: p.refs.length ? (p.refs as unknown as Prisma.InputJsonValue) : undefined,
            raw: p as unknown as Prisma.InputJsonValue,
          })),
        }),
        prisma.parlamentSessio.update({
          where: { id: s.id },
          data: { ordreDiaAt: ara, ...(od.lloc && { lloc: od.lloc }), raw: rawAmb(s.raw, "ordreDia", { organNom: od.organNom, dataIso: od.dataIso, hora: od.hora, lloc: od.lloc, caracter: od.caracter, nPunts: od.punts.length }) },
        }),
      ]);
      punts += od.punts.length;
    } catch (e) {
      if (signal?.aborted) throw e;
      afegeixError(r, `Ordre del dia ${s.pOd0}: ${missatge(e)}`);
    }
  }
  r.detalls = { entrades: entrades.length, sessions: vistes.length, suspeses, ordresDelDia: perLlegir.length, punts };
  return r;
}

// ─── Sessions tingudes, acords, transcripcions, DSPC i votacions ─────────────

const TIPUS_AMB_SESSIONS: OrganTipus[] = [
  "PLE", "MESA", "JUNTA_PORTAVEUS", "DIPUTACIO_PERMANENT", "COMISSIO_LEGISLATIVA", "COMISSIO_REGLAMENT",
  "CONTROL", "SEGUIMENT", "ESTUDI", "INVESTIGACIO",
];
const MAX_PAGINES_INICIALS = 8;
const MAX_ACORDS = 25;
const MAX_PAGINES_ACORDS = 5;
const MAX_VOTACIONS = 2;

type DocSessio = { serie?: string; numero?: string; parts?: string[]; part?: string | null; data: string | null; titol?: string; url: string };

function afegeixDoc(llista: unknown, doc: DocSessio, clau: (d: DocSessio) => string): { llista: DocSessio[]; nou: boolean } {
  const arr = Array.isArray(llista) ? (llista as DocSessio[]) : [];
  const k = clau(doc);
  const i = arr.findIndex((d) => clau(d) === k);
  if (i >= 0) {
    const fusionat = { ...arr[i], ...doc, parts: Array.from(new Set([...(arr[i].parts ?? []), ...(doc.parts ?? [])])) };
    const canvi = JSON.stringify(fusionat) !== JSON.stringify(arr[i]);
    arr[i] = fusionat;
    return { llista: arr, nou: canvi };
  }
  return { llista: [...arr, doc], nou: true };
}

export async function executaSessions(ctx: ContextSync): Promise<ResultatSync> {
  const r = resultatBuit();
  const { espaiId, legislatura, signal, log } = ctx;
  const ara = new Date();
  const organs = await prisma.parlamentOrgan.findMany({
    where: { espaiId, legislatura, tipus: { in: TIPUS_AMB_SESSIONS } },
    orderBy: { codi: "asc" },
  });
  if (organs.length === 0) throw new Error("Encara no hi ha òrgans: executa abans la font «Òrgans i composició»");

  // 1. Sessions tingudes de cada òrgan
  let tingudes = 0;
  for (const organ of organs) {
    comprovaAbort(signal);
    const maxPag = organ.sessionsAt ? 1 : MAX_PAGINES_INICIALS;
    try {
      for (let pag = 1; pag <= maxPag; pag++) {
        log(`Sessions de ${organ.sigla ?? organ.nom} (pàg. ${pag})…`);
        const st = parseSessionsTingudes(await getHtml(urlSessionsTingudes(organ.codi, legislatura, pag), signal));
        for (const s of st.sessions) {
          const { creada } = await desaSessio(espaiId, legislatura, {
            organ: organ as OrganMin,
            organCodi: organ.codi,
            organNom: organ.nom,
            numSessio: s.num,
            dataIso: s.dataIso,
            hora: s.hora,
            extra: {
              estat: "CELEBRADA",
              urlAcords: s.urlAcords ?? urlAcords(organ.codi, legislatura, s.num),
              ...(s.caracter && { caracter: `Sessió ${s.caracter}`, tipus: tipusSessio(s.caracter) }),
            },
            raw: { font: "sessionsTingudes", dades: s },
          });
          tingudes++;
          if (creada) r.creats++;
          else r.actualitzats++;
        }
        if (st.pagines.actual >= st.pagines.total) break;
      }
      await prisma.parlamentOrgan.update({ where: { id: organ.id }, data: { sessionsAt: ara } });
    } catch (e) {
      if (signal?.aborted) throw e;
      afegeixError(r, `Sessions de ${organ.nom}: ${missatge(e)}`);
    }
  }

  // Les convocades de dies passats que ja tenen número es consideren celebrades
  await prisma.parlamentSessio.updateMany({
    where: { espaiId, legislatura, estat: "CONVOCADA", numSessio: { not: null }, data: { lt: new Date(ara.getTime() - 12 * HORA) } },
    data: { estat: "CELEBRADA" },
  });

  // 2. Acords (nous i refresc de les recents, que es publiquen amb retard)
  const perAcords = await prisma.parlamentSessio.findMany({
    where: {
      espaiId,
      legislatura,
      estat: "CELEBRADA",
      numSessio: { not: null },
      OR: [
        { acordsAt: null },
        { data: { gte: new Date(ara.getTime() - 21 * DIA) }, acordsAt: { lt: new Date(ara.getTime() - 3 * DIA) } },
      ],
    },
    orderBy: [{ acordsAt: { sort: "asc", nulls: "first" } }, { data: "desc" }],
    take: MAX_ACORDS,
    select: { id: true, organCodi: true, numSessio: true, organNom: true },
  });
  let acords = 0;
  for (const s of perAcords) {
    comprovaAbort(signal);
    try {
      const totes: ReturnType<typeof parseAcordsSessio>["acords"] = [];
      for (let pag = 1; pag <= MAX_PAGINES_ACORDS; pag++) {
        log(`Acords: ${s.organNom}, sessió ${s.numSessio} (pàg. ${pag})…`);
        const ac = parseAcordsSessio(await getHtml(urlAcords(s.organCodi, legislatura, s.numSessio!, pag), signal));
        totes.push(...ac.acords);
        if (ac.pagines.actual >= ac.pagines.total) break;
      }
      await prisma.$transaction([
        prisma.parlamentAcordSessio.deleteMany({ where: { sessioId: s.id } }),
        prisma.parlamentAcordSessio.createMany({
          data: totes.map((a) => ({
            sessioId: s.id,
            ordre: a.ordre,
            titol: a.titol.slice(0, 2000),
            numTram: a.numTram,
            text: a.text.slice(0, 4000),
            resultat: a.resultat,
            organSigla: a.organSigla,
            votsFavor: a.vots?.favor ?? null,
            votsContra: a.vots?.contra ?? null,
            votsAbstencio: a.vots?.abstencio ?? null,
            votsGrups: a.vots?.grups ? (a.vots.grups as unknown as Prisma.InputJsonValue) : undefined,
            raw: a as unknown as Prisma.InputJsonValue,
          })),
          skipDuplicates: true,
        }),
        prisma.parlamentSessio.update({ where: { id: s.id }, data: { acordsAt: ara } }),
      ]);
      acords += totes.length;
    } catch (e) {
      if (signal?.aborted) throw e;
      afegeixError(r, `Acords de ${s.organNom} ${s.numSessio}: ${missatge(e)}`);
    }
  }

  // 3. Transcripcions en brut (Ple i comissions, primera pàgina)
  const organsTots = await organsEspai(espaiId, legislatura);
  const sessioPerNum = (organCodi: string, num: string) =>
    prisma.parlamentSessio.findFirst({ where: { espaiId, legislatura, organCodi, numSessio: num }, select: { id: true, transcripcions: true } });
  let transcripcions = 0;
  try {
    log("Transcripcions del Ple…");
    for (const t of parseTranscripcionsPle(await getHtml(URL_TRANSCRIPCIONS_PLE, signal))) {
      const s = await sessioPerNum("46", t.sessio);
      if (!s) continue;
      let llista: unknown = s.transcripcions;
      let canvi = false;
      for (const d of t.documents) {
        const res = afegeixDoc(llista, { part: t.num, data: t.dataIso, titol: d.titol, url: d.url }, (x) => x.url);
        llista = res.llista;
        canvi ||= res.nou;
      }
      if (canvi) {
        await prisma.parlamentSessio.update({ where: { id: s.id }, data: { transcripcions: llista as Prisma.InputJsonValue, votacionsAt: null } });
        transcripcions++;
      }
    }
  } catch (e) {
    if (signal?.aborted) throw e;
    afegeixError(r, `Transcripcions del Ple: ${missatge(e)}`);
  }
  try {
    log("Transcripcions de comissions…");
    for (const t of parseTranscripcionsComissions(await getHtml(URL_TRANSCRIPCIONS_COMISSIONS, signal)).items) {
      const organ = organsTots.find((o) => clauNomOrgan(o.nom) === clauNomOrgan(t.organNom));
      if (!organ) continue;
      const s = await sessioPerNum(organ.codi, t.num);
      if (!s) continue;
      const res = afegeixDoc(s.transcripcions, { part: t.num, data: t.dataIso, titol: "Transcripció de la sessió", url: t.url }, (x) => x.url);
      if (res.nou) {
        await prisma.parlamentSessio.update({ where: { id: s.id }, data: { transcripcions: res.llista as unknown as Prisma.InputJsonValue } });
        transcripcions++;
      }
    }
  } catch (e) {
    if (signal?.aborted) throw e;
    afegeixError(r, `Transcripcions de comissions: ${missatge(e)}`);
  }

  // 4. DSPC publicats (cercador de documents del SIAP, primera pàgina de Ple i de comissions)
  let dspc = 0;
  for (const tipus of ["PUB_DSPCP", "PUB_DSPCC"] as const) {
    comprovaAbort(signal);
    try {
      log(`DSPC (${tipus})…`);
      const docs = await cercaDocuments({ tipus, legislatura, limit: 50, signal });
      for (const d of docs) {
        const ref = refDspc(d.titol);
        if (!ref || !d.url) continue;
        const organ = tipus === "PUB_DSPCP" ? organsTots.find((o) => o.codi === "46") : organsTots.find((o) => d.organ && clauNomOrgan(o.nom) === clauNomOrgan(d.organ));
        if (!organ) continue;
        const parts = sessionsDeDspc(d.sessions);
        for (const p of Array.from(new Set(parts.map((x) => x.sessio)))) {
          const s = await prisma.parlamentSessio.findFirst({ where: { espaiId, legislatura, organCodi: organ.codi, numSessio: p }, select: { id: true, dspc: true } });
          if (!s) continue;
          const doc: DocSessio = {
            serie: ref.serie,
            numero: ref.numero,
            parts: parts.filter((x) => x.sessio === p).map((x) => (x.part ? `${x.sessio}.${x.part}` : x.sessio)),
            data: d.data,
            url: d.url,
          };
          const res = afegeixDoc(s.dspc, doc, (x) => `${x.serie}-${x.numero}`);
          if (res.nou) {
            await prisma.parlamentSessio.update({ where: { id: s.id }, data: { dspc: res.llista as unknown as Prisma.InputJsonValue, votacionsAt: null } });
            dspc++;
          }
        }
      }
    } catch (e) {
      if (signal?.aborted) throw e;
      afegeixError(r, `DSPC (${tipus}): ${missatge(e)}`);
    }
  }

  // 5. Resultats de votació del Ple (DSPC si n'hi ha; si no, transcripció en brut)
  const perVotacions = await prisma.parlamentSessio.findMany({
    where: { espaiId, legislatura, organCodi: "46", votacionsAt: null, OR: [{ dspc: { not: Prisma.AnyNull } }, { transcripcions: { not: Prisma.AnyNull } }] },
    orderBy: { data: "desc" },
    take: MAX_VOTACIONS,
    select: { id: true, numSessio: true, dspc: true, transcripcions: true },
  });
  let votacions = 0;
  let tornsDesats = 0;
  for (const s of perVotacions) {
    comprovaAbort(signal);
    const dspcs = (Array.isArray(s.dspc) ? (s.dspc as DocSessio[]) : []).filter((d) => d.serie === "P");
    const font = dspcs.length ? "DSPC" : "TRANSCRIPCIO";
    const docs = dspcs.length ? dspcs : Array.isArray(s.transcripcions) ? (s.transcripcions as DocSessio[]) : [];
    const totes: Array<VotacioText & { font: string; document: string }> = [];
    try {
      // Noms coneguts per reconèixer els oradors: diputats, oradors del vídeo i membres del Govern
      const [dips, oradors, govern] = await Promise.all([
        prisma.parlamentDiputat.findMany({ where: { espaiId, legislatura }, select: { codi: true, nomComplet: true } }),
        prisma.parlamentIntervencioVideo.findMany({ where: { video: { sessioId: s.id } }, select: { orador: true }, distinct: ["orador"] }),
        prisma.parlamentIntervencioGovern.findMany({ where: { espaiId, legislatura }, select: { nom: true }, distinct: ["nom"] }),
      ]);
      const noms = [...dips.map((x) => x.nomComplet), ...oradors.map((x) => x.orador), ...govern.map((x) => x.nom)];
      const torns: Prisma.ParlamentTornTranscripcioCreateManyInput[] = [];
      for (const d of docs.slice(0, 6)) {
        log(`Votacions i torns: sessió ${s.numSessio} (${font})…`);
        const res = await siapFetch(d.url, { signal, timeout: 120_000 });
        const text = await extractAllPdfText(Buffer.from(await res.arrayBuffer()), { timeoutMs: 90_000, maxPages: 400 });
        totes.push(...extreuVotacions(text).map((v) => ({ ...v, font, document: d.url })));
        for (const t of segmentaTranscripcio(text, noms)) {
          torns.push({
            sessioId: s.id,
            font,
            document: d.url,
            ordre: t.ordre,
            orador: t.orador.slice(0, 300),
            nom: t.nom,
            carrec: t.carrec,
            diputatCodi: t.nom ? trobaPerNom(t.nom, dips)?.codi ?? null : null,
            text: t.text,
            pagina: t.pagina,
            raw: { orador: t.orador, nom: t.nom, carrec: t.carrec, pagina: t.pagina, ordre: t.ordre },
          });
        }
      }
      await prisma.$transaction([
        prisma.parlamentTornTranscripcio.deleteMany({ where: { sessioId: s.id } }),
        prisma.parlamentTornTranscripcio.createMany({ data: torns, skipDuplicates: true }),
        prisma.parlamentSessio.update({ where: { id: s.id }, data: { votacions: totes as unknown as Prisma.InputJsonValue, votacionsAt: ara } }),
      ]);
      tornsDesats += torns.length;
      votacions += totes.length;
    } catch (e) {
      if (signal?.aborted) throw e;
      afegeixError(r, `Votacions de la sessió ${s.numSessio}: ${missatge(e)}`);
    }
  }

  r.detalls = { organs: organs.length, sessionsTingudes: tingudes, sessionsAmbAcords: perAcords.length, acords, transcripcions, dspc, votacions, torns: tornsDesats };
  return r;
}

// ─── Canal Parlament ──────────────────────────────────────────────────────────

interface SessioCanal {
  instance: string;
  salt: string;
  protectedValue: string;
  regions: ReturnType<typeof parseApexPage>["regions"];
  html: string;
  cookie: string;
  url: string;
}

function cookieDe(res: Response): string {
  const h = res.headers as Headers & { getSetCookie?: () => string[] };
  const all = typeof h.getSetCookie === "function" ? h.getSetCookie() : (res.headers.get("set-cookie") ?? "").split(/,(?=\s*\w+=)/);
  return all.map((c) => c.split(";")[0].trim()).filter((c) => c.startsWith("ORA_WWV")).join("; ");
}

async function obreCanal(path: string, signal?: AbortSignal): Promise<SessioCanal> {
  const url = `${PARLAMENT_BASE}/ext/${path}`;
  const res = await siapFetch(url, { signal, headers: { Accept: "text/html" } });
  const html = await textResposta(res);
  const info = parseApexPage(html);
  if (!info.instance || !info.salt) throw new Error("Sessió APEX del Canal invàlida");
  return { ...info, html, cookie: cookieDe(res), url: res.url || url };
}

async function regioCanal(s: SessioCanal, staticId: string, valors: Record<string, string>, signal?: AbortSignal): Promise<string> {
  const regio = s.regions.find((x) => x.staticId === staticId);
  if (!regio) throw new Error(`El Canal no té la regió ${staticId}`);
  const itemsToSubmit = regio.items.map((n) => ({ n, v: valors[n] ?? apexItemValue(s.html, n) }));
  const body = new URLSearchParams({
    p_flow_id: "700",
    p_flow_step_id: "15",
    p_instance: s.instance,
    p_debug: "",
    p_request: `PLUGIN=${regio.ajaxId}`,
    p_widget_action: "reset",
    x01: regio.regionId,
    p_json: JSON.stringify({ pageItems: { itemsToSubmit, protected: s.protectedValue, rowVersion: "", formRegionChecksums: [] }, salt: s.salt }),
  });
  const res = await siapFetch(`${PARLAMENT_BASE}/ext/wwv_flow.ajax?p_context=700:15:${s.instance}`, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      Cookie: s.cookie,
      Origin: PARLAMENT_BASE,
      Referer: s.url,
      "X-Requested-With": "XMLHttpRequest",
    },
    body: body.toString(),
  });
  const { html, error } = apexRegionHtml(await textResposta(res), staticId);
  if (error) throw new Error(`Canal: ${error}`);
  return html;
}

const REGIO_LLISTA_VIDEOS = "R1304160574422187443";
const MAX_VIDEOS_LLISTA = 30;
const MAX_ESTRATS = 10;

export async function executaCanal(ctx: ContextSync): Promise<ResultatSync> {
  const r = resultatBuit();
  const { espaiId, legislatura, signal, log } = ctx;
  const ara = new Date();
  const organs = await organsEspai(espaiId, legislatura);

  // 1. Vídeos recents de Plens i Comissions
  let llegits = 0;
  for (const agr of [CANAL_AGRUPACIO_PLENS, CANAL_AGRUPACIO_COMISSIONS]) {
    comprovaAbort(signal);
    try {
      log(`Canal: vídeos de l'agrupació ${agr}…`);
      const s = await obreCanal(`f?p=700:15:0:::15:P15_ID_AGRUPACIO:${agr}`, signal);
      const html = await regioCanal(s, REGIO_LLISTA_VIDEOS, { P15_ID_AGRUPACIO: agr, P15_VIDEO_LIMIT: String(MAX_VIDEOS_LLISTA), P15_VIDEO_OFFSET: "0" }, signal);
      const videos = parseLlistaVideosCanal(html);
      if (videos.length === 0) afegeixError(r, `Canal: l'agrupació ${agr} no ha retornat cap vídeo (format canviat?)`);
      for (const v of videos) {
        if (!v.dataIso) continue;
        llegits++;
        const organ = await resolOrgan(espaiId, legislatura, organs, { nom: v.organNom });
        let sessioId: string | null = null;
        if (organ) {
          const candidates = await prisma.parlamentSessio.findMany({
            where: { espaiId, legislatura, organCodi: organ.codi, data: { gte: instantMadrid(sumaDies(v.dataIso, -5)), lt: instantMadrid(sumaDies(v.dataIso, 1)) }, estat: { not: "SUSPESA" } },
            select: { id: true, data: true },
          });
          sessioId = sessioPerData(candidates.map((c) => ({ id: c.id, dataIso: dataLocalIso(c.data) })), v.dataIso, organ.codi === "46" ? 4 : 0)?.id ?? null;
        }
        const data = {
          agrupacio: v.agrupacio,
          titol: v.titol,
          descripcio: v.descripcio,
          organNom: organ?.nom ?? v.organNom,
          data: instantMadrid(v.dataIso, v.hora),
          duradaSeg: v.duradaSeg,
          signes: v.signes,
          ...(sessioId && { sessioId }),
        };
        const prev = await prisma.parlamentSessioVideo.findUnique({ where: { espaiId_videoId: { espaiId, videoId: v.videoId } }, select: { id: true, raw: true } });
        Object.assign(data, { raw: rawAmb(prev?.raw, "llista", v) });
        await prisma.parlamentSessioVideo.upsert({
          where: { espaiId_videoId: { espaiId, videoId: v.videoId } },
          create: { espaiId, videoId: v.videoId, ...data },
          update: data,
        });
        if (prev) r.actualitzats++;
        else r.creats++;
      }
    } catch (e) {
      if (signal?.aborted) throw e;
      afegeixError(r, `Canal (agrupació ${agr}): ${missatge(e)}`);
    }
  }

  // 2. Intervencions amb marques de temps (emissió principal; la de signes només si no n'hi ha cap altra)
  const pendents = await prisma.parlamentSessioVideo.findMany({
    where: {
      espaiId,
      sessioId: { not: null },
      OR: [{ estratsAt: null }, { data: { gte: new Date(ara.getTime() - 3 * DIA) }, estratsAt: { lt: new Date(ara.getTime() - 12 * HORA) } }],
    },
    orderBy: [{ signes: "asc" }, { data: "desc" }],
    take: MAX_ESTRATS * 2,
  });
  const diputats = await prisma.parlamentDiputat.findMany({ where: { espaiId, legislatura }, select: { codi: true, nomComplet: true } });
  const grups = await prisma.parlamentGrup.findMany({ where: { espaiId, legislatura }, select: { codi: true, nom: true, sigles: true } });
  let processats = 0;
  let intervencions = 0;
  for (const v of pendents) {
    if (processats >= MAX_ESTRATS) break;
    comprovaAbort(signal);
    if (v.signes) {
      const germa = await prisma.parlamentSessioVideo.findFirst({ where: { espaiId, sessioId: v.sessioId, signes: false, data: v.data }, select: { id: true } });
      if (germa) {
        await prisma.parlamentSessioVideo.update({ where: { id: v.id }, data: { estratsAt: ara } });
        continue;
      }
    }
    processats++;
    try {
      log(`Canal: intervencions del vídeo ${v.videoId}…`);
      const s = await obreCanal(`f?p=700:15:0:::15:P15_ID_VIDEO,P15_ID_AGRUPACIO:${v.videoId},${v.agrupacio}`, signal);
      const pag = parsePaginaVideoCanal(s.html);
      let items: ReturnType<typeof parseIntervencionsCanal> = [];
      if (pag.estratificat && (pag.numEstrats ?? 0) > 0) {
        items = parseIntervencionsCanal(await regioCanal(s, "regio_estrats", { P15_ESTRAT_LIMIT: "1000", P15_ESTRAT_OFFSET: "0", P15_ID_VIDEO: v.videoId }, signal));
      }
      // Punts de l'ordre del dia amb el rang de temps (si el Canal els ha indexat)
      let puntsVideo: ReturnType<typeof parsePuntsVideoCanal> = [];
      if (s.regions.some((x) => x.staticId === "regio_pods")) {
        try {
          puntsVideo = parsePuntsVideoCanal(await regioCanal(s, "regio_pods", { P15_ID_VIDEO: v.videoId }, signal));
        } catch (e) {
          if (signal?.aborted) throw e;
          afegeixError(r, `Canal (punts del vídeo ${v.videoId}): ${missatge(e)}`);
        }
      }
      await prisma.$transaction([
        prisma.parlamentIntervencioVideo.deleteMany({ where: { videoId: v.id } }),
        prisma.parlamentIntervencioVideo.createMany({
          data: items.map((it) => ({
            videoId: v.id,
            estratId: it.estratId,
            fragmentId: it.fragmentId,
            ordre: it.ordre,
            inici: it.inici,
            offsetSeg: it.offsetSeg,
            fiSeg: it.fiSeg,
            duradaSeg: it.duradaSeg,
            tipus: it.tipus,
            orador: it.orador,
            grup: it.grup,
            diputatCodi: trobaPerNom(it.orador, diputats)?.codi ?? null,
            grupCodi: trobaGrup(it.grup, grups)?.codi ?? null,
            urlHls: it.urlHls,
            keyframe: it.keyframe,
            raw: it as unknown as Prisma.InputJsonValue,
          })),
          skipDuplicates: true,
        }),
        prisma.parlamentSessioVideo.update({
          where: { id: v.id },
          data: { estratsAt: ara, urlHls: pag.urlVideo, urlAudio: pag.urlAudio, numEstrats: pag.numEstrats, puntsVideo: puntsVideo as unknown as Prisma.InputJsonValue, raw: rawAmb(v.raw, "pagina", pag) },
        }),
      ]);
      intervencions += items.length;
    } catch (e) {
      if (signal?.aborted) throw e;
      afegeixError(r, `Canal (vídeo ${v.videoId}): ${missatge(e)}`);
    }
  }
  r.detalls = { videos: llegits, videosAmbIntervencions: processats, intervencions };
  return r;
}

// ─── Intervencions del Govern (dades obertes) ─────────────────────────────────

export async function executaIntervencionsGovern(ctx: ContextSync): Promise<ResultatSync> {
  const r = resultatBuit();
  const { espaiId, legislatura, signal, log } = ctx;
  const qs = new URLSearchParams({ legislatura: legislaturaRomana(legislatura), $order: "data DESC", $limit: "2000" });
  log("Dades obertes: intervencions del Govern al Parlament…");
  const headers: Record<string, string> = { Accept: "application/json" };
  if (process.env.SOCRATA_APP_TOKEN) headers["X-App-Token"] = process.env.SOCRATA_APP_TOKEN;
  const res = await siapFetch(`${URL_SOCRATA_INTERVENCIONS_GOVERN}?${qs.toString()}`, { signal, headers });
  const files = parseIntervencionsGovern(await res.json());
  const existents = new Set(
    (await prisma.parlamentIntervencioGovern.findMany({ where: { espaiId }, select: { clau: true } })).map((x) => x.clau)
  );
  for (const f of files) {
    comprovaAbort(signal);
    const data = {
      legislatura,
      nom: f.nom,
      carrec: f.carrec,
      departament: f.departament,
      data: dataUtc(f.dataIso),
      sessioPlenaria: f.sessioPlenaria,
      tipus: f.tipus,
      descripcio: f.descripcio,
      numTram: f.numTram,
      urlTranscripcio: f.urlTranscripcio,
      urlVideo: f.urlVideo,
      videoId: f.videoId,
      raw: f.font as Prisma.InputJsonValue,
    };
    try {
      await prisma.parlamentIntervencioGovern.upsert({
        where: { espaiId_clau: { espaiId, clau: f.clau } },
        create: { espaiId, clau: f.clau, ...data },
        update: data,
      });
      if (existents.has(f.clau)) r.actualitzats++;
      else r.creats++;
    } catch (e) {
      afegeixError(r, `Intervenció ${f.clau}: ${missatge(e)}`);
    }
  }
  r.detalls = { files: files.length };
  return r;
}

// ─── Fonts (registre a lib/parlament-sync-fonts.ts) ──────────────────────────

export const FONT_ORGANS: FontSync = {
  clau: "organs",
  titol: "Òrgans i composició",
  descripcio: "Comissions, Mesa, Junta de Portaveus i Diputació Permanent amb la composició (càrrecs i membres per grup, amb dates d'alta i baixa de l'API del Parlament). Àmbits i ponències de les pàgines web, per torns.",
  cadencia: "DIARIA",
  tempsMaxim: 20 * 60_000,
  executa: executaOrgans,
};

export const FONT_AGENDA: FontSync = {
  clau: "agenda",
  titol: "Agenda i ordres del dia",
  descripcio: "Sessions convocades aquesta setmana i la següent (Ple, comissions, ponències...), amb l'ordre del dia de cadascuna i les suspensions.",
  cadencia: "HORARIA",
  tempsMaxim: 10 * 60_000,
  executa: executaAgenda,
};

export const FONT_SESSIONS: FontSync = {
  clau: "sessions",
  titol: "Sessions celebrades",
  descripcio: "Sessions tingudes de cada òrgan, acords i resultats publicats, transcripcions en brut, DSPC i resultats de votació del Ple.",
  cadencia: "DIARIA",
  tempsMaxim: 30 * 60_000,
  executa: executaSessions,
};

export const FONT_CANAL: FontSync = {
  clau: "canal",
  titol: "Canal Parlament",
  descripcio: "Vídeos dels plens i les comissions enllaçats a cada sessió, amb les intervencions i el minut on comencen.",
  cadencia: "DIARIA",
  tempsMaxim: 20 * 60_000,
  executa: executaCanal,
};

export const FONT_GOVERN_INTERVENCIONS: FontSync = {
  clau: "govern-intervencions",
  titol: "Intervencions del Govern",
  descripcio: "Dades obertes de la Generalitat: intervencions del president i dels consellers al Parlament (tram, sessió, transcripció i vídeo).",
  cadencia: "DIARIA",
  tempsMaxim: 5 * 60_000,
  executa: executaIntervencionsGovern,
};

/** Fonts d'aquest mòdul, en ordre d'execució (els òrgans abans que les sessions). */
export const FONTS_SESSIONS: FontSync[] = [FONT_ORGANS, FONT_AGENDA, FONT_SESSIONS, FONT_CANAL, FONT_GOVERN_INTERVENCIONS];
