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
 * Bon veí: totes les peticions passen per siapFetch (pool concurrent per canal
 * amb control adaptatiu, reintents amb backoff i circuit per família d'URL).
 * Les cues per sessió/vídeo es reparteixen entre tants treballadors com
 * peticions simultànies admet el canal (perCadaConcurrent) i cada execució
 * té límits de temps (les dades històriques s'omplen en diverses execucions).
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { CircuitObertError, cercaDocuments, cercaDocumentsTots, cercaSessionsHtml, concurrenciaCanal, concurrenciaPdf, siapFetch, textResposta } from "./parlament-siap";
import { paginesConcurrents, perCadaConcurrent } from "./parlament-pool-core";
import { rawDeUrl } from "./parlament-raw";
import { apexItemValue, apexRegionHtml, parseApexPage } from "./parlament-siap-core";
import { legislaturaRomana } from "./parlament-composicio";
import { extractPdfPageTexts } from "./pdf-extract";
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
  sumaDies,
  tipusDeNomOrgan,
  tipusSessio,
  trobaGrup,
  trobaPerNom,
  treuTractament,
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
import {
  afegeixError,
  llegeixConfigSync,
  registraFallada,
  resultatBuit,
  tempsEsgotat,
  type ContextSync,
  type FontSync,
  type ModeSync,
  type ResultatSync,
  type SalutDades,
} from "./parlament-sync-tipus";
import {
  ambFont,
  anotaFase,
  calIntentar,
  dspcDeDocument,
  encaixaSessio,
  esPrimeraPart,
  faseEsgotada,
  llegeixSyncInfo,
  ordenaDspc,
  esFitxaTranscripcio,
  parseSessionsSiap,
  pdfDeFitxaTranscripcio,
  percentatge,
  assignaAcordsSiap,
  docAcordSiap,
  esperaIndexCanal,
  estratsPendents,
  horaLocal,
  ordenaCua,
  sessioDeVideoPerData,
  presidentEnData,
  resolPresidencia,
  reutilitzaIdsTorns,
  urlAcordsSessio,
  type CandidataSessio,
  type PresidenciaOrgan,
  type DocAcordSiap,
  type DspcSessions,
  type SessioSiap,
} from "./parlament-sessions-historic-core";
import { cursorsFont, desaCursor, errorCursor, llegeixCursor } from "./parlament-sync-cursor";
import { composicioOrgansDesDeApi } from "./parlament-siap-api";
import { decodeWindows1252 } from "./cp1252";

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
    registraFallada(r, "Llista de comissions (web)", e, "WEB");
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
    registraFallada(r, "Òrgans de la legislatura (web)", e, "WEB");
  }
  // Alternativa / complement: catàleg d'entitats de l'API JSON (font «composicio»): comissions,
  // Ple, Mesa, Junta i Diputació Permanent amb membres a la legislatura
  if (llista.size <= ORGANS_FIXOS.length + 5) {
    const TIPUS_API: Record<string, OrganTipus> = { PLE: "PLE", MEP: "MESA", JUP: "JUNTA_PORTAVEUS", DIP: "DIPUTACIO_PERMANENT" };
    const ents = await prisma.parlamentEntitat.findMany({
      where: { legislatures: { has: parseInt(legislatura, 10) }, tipus: { in: ["COM", "PLE", "MEP", "JUP", "DIP"] } },
      select: { codi: true, descripcio: true, descCurta: true, tipus: true, raw: true },
    });
    for (const e of ents) {
      if (llista.has(e.codi)) continue;
      const tipus = TIPUS_API[e.tipus ?? ""] ?? tipusDeNomOrgan(e.descripcio);
      llista.set(e.codi, { nom: e.descripcio, sigla: e.descCurta && /^[A-Z][A-Za-z-]{1,12}$/.test(e.descCurta) ? e.descCurta : null, tipus, url: tipus === "PLE" ? null : urlComissio(e.codi, legislatura), font: { api: e.raw } });
    }
    if (ents.length) log(`Òrgans des de l'API (${ents.length} entitats)`);
  }
  if (llista.size <= ORGANS_FIXOS.length) throw new Error("No s'ha pogut llegir cap llista d'òrgans (web i API)");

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
    take: MAX_COMPOSICIONS * 4,
  });
  const pendents = pendentsTots
    .filter((o) => !coberts.has(o.codi) || !o.composicioAt || o.composicioAt.getTime() < ara.getTime() - 5 * REFRESC_COMPOSICIO)
    .slice(0, ctx.mode === "BACKFILL" ? MAX_COMPOSICIONS * 2 : MAX_COMPOSICIONS);
  let membres = membresApi;
  let circuitObert = false;
  // Les pàgines dels òrgans es llegeixen en paral·lel (pool de lib/parlament-siap.ts)
  await perCadaConcurrent(pendents, concurrenciaCanal("web"), async (organ) => {
    comprovaAbort(signal);
    try {
      log(`Composició: ${organ.sigla ?? organ.nom}…`);
      const comp = parseComposicioOrgan(await getHtml(organ.url!, signal));
      const perApi = coberts.has(organ.codi);
      if (comp.membres.length === 0 && !perApi) {
        afegeixError(r, `${organ.nom}: la pàgina no té membres (format canviat?)`);
        return;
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
      registraFallada(r, `Composició de ${organ.nom}`, e, "WEB");
      if (e instanceof CircuitObertError) circuitObert = true;
    }
  }, () => circuitObert);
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
  const select = { id: true, numSessio: true, pOd0: true, raw: true, fonts: true } as const;
  let existent: { id: string; numSessio: string | null; pOd0: string | null; raw: Prisma.JsonValue; fonts: string[] } | null = null;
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
    ...(d.raw?.font === "agenda" && { fonts: ambFont(existent?.fonts, "AGENDA") }),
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
      registraFallada(r, `Agenda de la setmana del ${dia}`, e, "WEB");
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
    select: { id: true, pOd0: true, organNom: true, raw: true, syncInfo: true },
  });
  let punts = 0;
  for (const s of perLlegir) {
    comprovaAbort(signal);
    try {
      log(`Ordre del dia: ${s.organNom}…`);
      const od = parseOrdreDia(await getHtml(urlOrdreDia(s.pOd0!), signal));
      await desaOrdreDia(s, od, ara);
      punts += od.punts.length;
    } catch (e) {
      if (signal?.aborted) throw e;
      registraFallada(r, `Ordre del dia ${s.pOd0} (${s.organNom})`, e, "WEB");
    }
  }
  r.detalls = { entrades: entrades.length, sessions: vistes.length, suspeses, ordresDelDia: perLlegir.length, punts };
  return r;
}

// ─── Sessions: històric complet (SIAP + web + DSPC), acords, ordres del dia, ─
// ─── transcripcions i torns de paraula ───────────────────────────────────────
//
// Fonts de la llista de sessions (per a cada sessió es desa a `fonts` d'on surt
// i a raw[font] el registre complet):
//  1. SIAP «Consulta de sessions» (www.parlament.cat/ext, APEX): la llista
//     COMPLETA de sessions tingudes de la legislatura (totes les pàgines fins
//     que el cursor és complet; després, la primera pàgina cada dia).
//  2. Web «Sessions tingudes» (/web, que redirigeix a www3): número oficial i
//     enllaç als acords, totes les pàgines de cada òrgan (cursor per òrgan).
//  3. DSPC (cercador de documents del SIAP): número oficial i parts de cada
//     sessió; omple els buits si les altres fonts no la tenen.
// Si una font falla, les altres continuen; cada element fallit es registra
// (estat PARCIAL) i es reintenta en execucions posteriors amb espera creixent
// (ParlamentSessio.syncInfo).

const TIPUS_AMB_SESSIONS: OrganTipus[] = [
  "PLE", "MESA", "JUNTA_PORTAVEUS", "DIPUTACIO_PERMANENT", "COMISSIO_LEGISLATIVA", "COMISSIO_REGLAMENT",
  "CONTROL", "SEGUIMENT", "ESTUDI", "INVESTIGACIO",
];
const MAX_PAGINES_ACORDS = 5;
const FONT_CLAU_SESSIONS = "sessions";

interface Pressupost {
  /** Pàgines web de «Sessions tingudes» per execució */
  webPagines: number;
  /** Sessions amb acords (una pàgina web per sessió, ~6 s de servidor) */
  acords: number;
  /** Ordres del dia de sessions passades (una pàgina web per sessió, ~1 s) */
  ordresDia: number;
  /** Pàgines d'índexs de transcripcions */
  transcripcionsPagines: number;
  /** Sessions amb text (DSPC/transcripció) a partir en torns */
  torns: number;
}

/**
 * Límits per execució. Les cues per sessió (acords, ordres del dia) no tenen
 * sostre fix en mode històric: les limita el temps (quota de l'execució) i la
 * cua global de peticions; en incremental (diària) tenen un sostre ample.
 */
function pressupostSessions(mode: ModeSync | undefined): Pressupost {
  const sense = Number.POSITIVE_INFINITY;
  if (mode === "HISTORIC") return { webPagines: 600, acords: sense, ordresDia: sense, transcripcionsPagines: 80, torns: 800 };
  // BACKFILL: càrrega completa i represa automàtica; com l'HISTORIC però sense reiniciar cursors (la limita el temps)
  if (mode === "BACKFILL") return { webPagines: 600, acords: sense, ordresDia: sense, transcripcionsPagines: 80, torns: sense };
  return { webPagines: 40, acords: 200, ordresDia: 300, transcripcionsPagines: 6, torns: 12 };
}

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

/** Sessió en memòria (índex per òrgan) per encaixar-hi les files de cada font sense una consulta per fila. */
interface FilaSessio extends CandidataSessio {
  organCodi: string;
  fonts: string[];
  tipus: string | null;
  raw: Prisma.JsonValue;
  /** Camps «si buit» (evita una consulta per fila en encaixar) */
  urlAcords?: string | null;
  urlOrdreDia?: string | null;
  caracter?: string | null;
  organId?: string | null;
}

class IndexSessions {
  perOrgan = new Map<string, FilaSessio[]>();
  perPOd0 = new Map<string, FilaSessio>();
  constructor(public espaiId: string, public legislatura: string) {}

  static async carrega(espaiId: string, legislatura: string): Promise<IndexSessions> {
    const idx = new IndexSessions(espaiId, legislatura);
    const rows = await prisma.parlamentSessio.findMany({
      where: { espaiId, legislatura },
      select: {
        id: true, organCodi: true, pOd0: true, siapNum: true, numSessio: true, hora: true, data: true, fonts: true, tipus: true, raw: true,
        urlAcords: true, urlOrdreDia: true, caracter: true, organId: true,
      },
    });
    for (const r of rows) idx.afegeix({ ...r, dataIso: dataLocalIso(r.data) });
    return idx;
  }

  afegeix(f: FilaSessio) {
    const l = this.perOrgan.get(f.organCodi) ?? [];
    l.push(f);
    this.perOrgan.set(f.organCodi, l);
    if (f.pOd0) this.perPOd0.set(f.pOd0, f);
  }

  organ(codi: string): FilaSessio[] {
    return this.perOrgan.get(codi) ?? [];
  }

  get total(): number {
    let n = 0;
    for (const l of Array.from(this.perOrgan.values())) n += l.length;
    return n;
  }
}

interface DadesFont {
  organ: OrganMin | null;
  organCodi: string;
  organNom: string;
  dataIso: string;
  hora: string | null;
  font: "SIAP" | "WEB" | "DSPC" | "TRANSCRIPCIO";
  pOd0?: string | null;
  siapNum?: string | null;
  numSessio?: string | null;
  /** Per triar entre sessions del mateix dia (DSPC: «específica») */
  tipus?: string | null;
  /** Camps addicionals (sempre s'escriuen) */
  extra?: Omit<Prisma.ParlamentSessioUncheckedUpdateInput, "id" | "espaiId">;
  /** Camps que només s'escriuen si la sessió és nova o no en tenia */
  siBuit?: { urlAcords?: string | null; urlOrdreDia?: string | null; caracter?: string | null; tipus?: string | null };
  raw: { clau: string; dades: unknown };
  /** Si no hi ha cap sessió que encaixi, crear-la */
  crea: boolean;
}

/**
 * Crea o actualitza la sessió d'una font a partir de l'índex en memòria.
 * Retorna null si no encaixa i no s'ha de crear.
 */
async function desaSessioFont(idx: IndexSessions, d: DadesFont, avisos: string[]): Promise<{ id: string; creada: boolean } | null> {
  const cands = idx.organ(d.organCodi);
  let e = encaixaSessio(cands, { pOd0: d.pOd0, siapNum: d.siapNum, numSessio: d.numSessio, hora: d.hora, dataIso: d.dataIso });
  if (!e && d.tipus && !d.hora) {
    // DSPC: diverses sessions el mateix dia → la del mateix caràcter
    const lliures = cands.filter((c) => c.dataIso === d.dataIso && !c.numSessio && c.tipus === d.tipus);
    if (lliures.length === 1) e = lliures[0];
  }
  if (!e && !d.crea) return null;
  // p_od0 únic per espai: si un altre ja el té, no s'hi posa
  let pOd0 = d.pOd0 ?? null;
  if (pOd0) {
    const altre = idx.perPOd0.get(pOd0);
    if (altre && altre.id !== e?.id) {
      if (avisos.length < 30) avisos.push(`p_od0 ${pOd0} ja és d'una altra sessió (${altre.organCodi} ${altre.dataIso}); no s'assigna a ${d.organCodi} ${d.dataIso}`);
      pOd0 = null;
    }
    if (e?.pOd0 && e.pOd0 !== pOd0) pOd0 = null; // no se sobreescriu el de l'agenda
  }
  const siBuit = d.siBuit ?? {};
  if (e) {
    // Camps «si buit» de l'índex en memòria (carregat amb la sessió i mantingut en desar)
    const fila = e as FilaSessio;
    const data: Prisma.ParlamentSessioUncheckedUpdateInput = {
      ...d.extra,
      fonts: ambFont(e.fonts, d.font),
      raw: rawAmb(e.raw, d.raw.clau, d.raw.dades),
      ...(pOd0 && !e.pOd0 && { pOd0 }),
      ...(d.siapNum && !e.siapNum && { siapNum: d.siapNum }),
      ...(d.numSessio && !e.numSessio && { numSessio: d.numSessio }),
      ...(siBuit.urlAcords && !fila?.urlAcords && { urlAcords: siBuit.urlAcords }),
      ...(siBuit.urlOrdreDia && !fila?.urlOrdreDia && { urlOrdreDia: siBuit.urlOrdreDia }),
      ...(siBuit.caracter && !fila?.caracter && { caracter: siBuit.caracter }),
      ...(siBuit.tipus && !fila?.tipus && { tipus: siBuit.tipus }),
      ...(d.hora && !fila?.hora && { hora: d.hora, data: instantMadrid(d.dataIso, d.hora) }),
      ...(d.organ && !fila?.organId && { organId: d.organ.id }),
    };
    await prisma.parlamentSessio.update({ where: { id: e.id }, data });
    e.fonts = ambFont(e.fonts, d.font);
    e.raw = data.raw as Prisma.JsonValue;
    if (pOd0 && !e.pOd0) {
      e.pOd0 = pOd0;
      idx.perPOd0.set(pOd0, e as FilaSessio);
    }
    if (d.siapNum && !e.siapNum) e.siapNum = d.siapNum;
    if (d.numSessio && !e.numSessio) e.numSessio = d.numSessio;
    if (d.hora && !e.hora) e.hora = d.hora;
    if (siBuit.urlAcords && !fila.urlAcords) fila.urlAcords = siBuit.urlAcords;
    if (siBuit.urlOrdreDia && !fila.urlOrdreDia) fila.urlOrdreDia = siBuit.urlOrdreDia;
    if (siBuit.caracter && !fila.caracter) fila.caracter = siBuit.caracter;
    if (siBuit.tipus && !fila.tipus) fila.tipus = siBuit.tipus;
    if (d.organ && !fila.organId) fila.organId = d.organ.id;
    if (d.extra && typeof d.extra.urlAcords === "string") fila.urlAcords = d.extra.urlAcords;
    return { id: e.id, creada: false };
  }
  const raw = rawAmb(null, d.raw.clau, d.raw.dades);
  const nova = await prisma.parlamentSessio.create({
    data: {
      espaiId: idx.espaiId,
      legislatura: idx.legislatura,
      organId: d.organ?.id ?? null,
      organCodi: d.organCodi,
      organNom: d.organ?.nom ?? d.organNom,
      data: instantMadrid(d.dataIso, d.hora),
      hora: d.hora,
      pOd0,
      siapNum: d.siapNum ?? null,
      numSessio: d.numSessio ?? null,
      fonts: [d.font],
      urlAcords: siBuit.urlAcords ?? null,
      urlOrdreDia: siBuit.urlOrdreDia ?? null,
      caracter: siBuit.caracter ?? null,
      tipus: siBuit.tipus ?? null,
      ...(d.extra as Prisma.ParlamentSessioUncheckedCreateInput | undefined),
      raw,
    } as Prisma.ParlamentSessioUncheckedCreateInput,
    select: { id: true, tipus: true },
  });
  idx.afegeix({
    id: nova.id, organCodi: d.organCodi, pOd0, siapNum: d.siapNum ?? null, numSessio: d.numSessio ?? null, hora: d.hora,
    dataIso: d.dataIso, fonts: [d.font], tipus: nova.tipus, raw: raw as Prisma.JsonValue,
    urlAcords: siBuit.urlAcords ?? (typeof d.extra?.urlAcords === "string" ? d.extra.urlAcords : null),
    urlOrdreDia: siBuit.urlOrdreDia ?? null, caracter: siBuit.caracter ?? null, organId: d.organ?.id ?? null,
  });
  return { id: nova.id, creada: true };
}

/** Òrgan d'una fila del SIAP: pel codi de l'enllaç o pel nom; el crea si cal (amb codi). */
async function organDeSiap(espaiId: string, legislatura: string, organs: OrganMin[], s: SessioSiap): Promise<OrganMin | null> {
  const o = await resolOrgan(espaiId, legislatura, organs, { codi: s.organCodi, nom: s.organNom });
  if (o) return o;
  // Sense enllaç (sessions secretes): codi des del catàleg d'entitats de l'API
  const ent = await prisma.parlamentEntitat.findFirst({ where: { descripcio: s.organNom }, select: { codi: true } });
  return ent ? resolOrgan(espaiId, legislatura, organs, { codi: ent.codi, nom: s.organNom }) : null;
}

/** Fase 1: llista de sessions del SIAP (totes les pàgines fins que el cursor és complet). */
async function faseSiap(ctx: ContextSync, leg: string, idx: IndexSessions, organs: OrganMin[], r: ResultatSync, det: Record<string, number>, avisos: string[]) {
  const k = { espaiId: ctx.espaiId, font: FONT_CLAU_SESSIONS, clau: "siap-sessions", legislatura: leg };
  const c = await llegeixCursor(k, {});
  const ara = new Date();
  const avui = dataLocalIso(ara);
  const totes: SessioSiap[] = [];
  let complet = false;
  try {
    // Complet: només les més recents (DATA_DESC, 1 pàgina). Si no: tota la llista (DATA_ASC,
    // estable), amb les pàgines demanades en paral·lel per tandes.
    const ordenacio = c.complet ? "DATA_DESC" : "DATA_ASC";
    const maxPag = c.complet ? 1 : 200;
    const res = await paginesConcurrents(
      async (offset) => {
        comprovaAbort(ctx.signal);
        ctx.log(`SIAP: sessions de la legislatura ${leg} (offset ${offset})…`);
        return parseSessionsSiap(await cercaSessionsHtml({ legislatura: leg, offset, ordenacio, signal: ctx.signal }));
      },
      { mida: 100, n: c.complet ? 1 : concurrenciaCanal("ext"), maxPagines: maxPag }
    );
    totes.push(...res.files);
    complet = res.complet;
  } catch (e) {
    if (ctx.signal?.aborted) throw e;
    registraFallada(r, `SIAP (llista de sessions, legislatura ${leg})`, e, "SIAP");
    await errorCursor(k, e);
  }
  let senseOrgan = 0;
  for (const s of totes) {
    const organ = await organDeSiap(ctx.espaiId, leg, organs, s);
    if (!organ) {
      senseOrgan++;
      continue;
    }
    try {
      const res = await desaSessioFont(
        idx,
        {
          organ, organCodi: organ.codi, organNom: organ.nom, dataIso: s.dataIso, hora: s.hora, font: "SIAP",
          pOd0: s.pOd0, siapNum: s.siapNum, crea: true,
          extra: s.dataIso < avui ? { estat: "CELEBRADA" } : {},
          siBuit: { caracter: s.caracter ? `Sessió ${s.caracter.toLowerCase()}` : null, tipus: tipusSessio(s.caracter), urlOrdreDia: s.pOd0 ? urlOrdreDia(s.pOd0) : null },
          raw: { clau: "siap", dades: s },
        },
        avisos
      );
      if (res?.creada) r.creats++;
      else if (res) r.actualitzats++;
    } catch (e) {
      registraFallada(r, `Sessió SIAP ${s.organNom} ${s.dataIso} (núm. SIAP ${s.siapNum})`, e, "SIAP");
    }
  }
  det.siapSessions = totes.length;
  if (senseOrgan) avisos.push(`${senseOrgan} sessions del SIAP sense òrgan identificable`);
  if (totes.length || complet) {
    await desaCursor(k, { complet: c.complet || complet, total: c.complet ? c.total : complet ? totes.length : c.total, pendents: c.complet || complet ? 0 : null });
  }
}

/** Fase 2: «Sessions tingudes» de la web (número oficial i acords), totes les pàgines per òrgan. */
async function faseWeb(ctx: ContextSync, leg: string, idx: IndexSessions, organs: OrganMin[], pres: Pressupost, r: ResultatSync, det: Record<string, number>, avisos: string[]) {
  const k = { espaiId: ctx.espaiId, font: FONT_CLAU_SESSIONS, clau: "web-sessions", legislatura: leg };
  type EstatOrgan = { pagina: number; complet: boolean; total?: number };
  const c = await llegeixCursor<{ organs: Record<string, EstatOrgan> }>(k, { organs: {} });
  const estat = c.cursor.organs ?? {};
  const ara = new Date();
  const llista = organs.filter((o) => TIPUS_AMB_SESSIONS.includes(o.tipus)).sort((a, b) => a.codi.localeCompare(b.codi, "ca", { numeric: true }));
  let pagines = 0;
  let llegides = 0;
  let organsFallits = 0;
  let circuitObert = false;
  // El cursor es desa en sèrie (els òrgans es llegeixen en paral·lel)
  let desant: Promise<unknown> = Promise.resolve();
  const desaEstat = () => (desant = desant.then(() => desaCursor(k, { cursor: { organs: estat } })).catch(() => null));
  // Primer els òrgans pendents (els complets només miren la primera pàgina)
  const ordre = [...llista].sort((a, b) => Number(!!estat[a.codi]?.complet) - Number(!!estat[b.codi]?.complet));
  await perCadaConcurrent(ordre, concurrenciaCanal("web"), async (organ) => {
    comprovaAbort(ctx.signal);
    const e = estat[organ.codi] ?? { pagina: 1, complet: false };
    // Complet: només la primera pàgina (novetats). Si no, continua on es va deixar.
    let pag = e.complet ? 1 : Math.max(1, e.pagina);
    try {
      while (pagines < pres.webPagines) {
        ctx.log(`Web: sessions de ${organ.sigla ?? organ.nom} (pàg. ${pag})…`);
        const st = parseSessionsTingudes(await getHtml(urlSessionsTingudes(organ.codi, leg, pag), ctx.signal));
        pagines++;
        for (const s of st.sessions) {
          const res = await desaSessioFont(
            idx,
            {
              organ, organCodi: organ.codi, organNom: organ.nom, dataIso: s.dataIso, hora: s.hora, font: "WEB", numSessio: s.num, crea: true,
              extra: {
                estat: "CELEBRADA",
                urlAcords: s.urlAcords ?? urlAcords(organ.codi, leg, s.num),
                ...(s.caracter && { caracter: `Sessió ${s.caracter}`, tipus: tipusSessio(s.caracter) }),
              },
              raw: { clau: "sessionsTingudes", dades: s },
            },
            avisos
          );
          llegides++;
          if (res?.creada) r.creats++;
          else if (res) r.actualitzats++;
        }
        e.total = st.pagines.total;
        if (e.complet || st.pagines.actual >= st.pagines.total || st.sessions.length === 0) {
          e.complet = true;
          e.pagina = 1;
          break;
        }
        pag++;
        e.pagina = pag;
      }
      if (e.complet) await prisma.parlamentOrgan.update({ where: { id: organ.id }, data: { sessionsAt: ara } }).catch(() => null);
    } catch (err) {
      if (ctx.signal?.aborted) throw err;
      organsFallits++;
      registraFallada(r, `Sessions tingudes de ${organ.nom} (pàg. ${pag})`, err, "WEB");
      // Si la web no respon (circuit obert), no cal provar la resta d'òrgans
      if (err instanceof CircuitObertError) circuitObert = true;
    }
    estat[organ.codi] = e;
    await desaEstat();
  }, () => circuitObert || pagines >= pres.webPagines || tempsEsgotat(ctx));
  await desant;
  const pendents = llista.filter((o) => !estat[o.codi]?.complet).length;
  await desaCursor(k, { cursor: { organs: estat }, complet: pendents === 0, pendents, total: llista.length });
  det.webPagines = pagines;
  det.webSessions = llegides;
  det.webOrgansPendents = pendents;
  if (organsFallits) avisos.push(`La web «Sessions tingudes» ha fallat per a ${organsFallits} òrgans (es completa amb el SIAP i els DSPC)`);
}

/** Troba (o crea, si és la primera part) la sessió d'un número oficial (DSPC, transcripcions). */
async function sessioOficial(
  idx: IndexSessions,
  organ: OrganMin,
  p: { sessio: string; part: string | null; caracter?: string | null; dataIso: string | null },
  font: "DSPC" | "TRANSCRIPCIO",
  raw: { clau: string; dades: unknown },
  avisos: string[]
): Promise<{ id: string; creada: boolean } | null> {
  const perNum = idx.organ(organ.codi).find((s) => s.numSessio === p.sessio);
  if (perNum) return { id: perNum.id, creada: false };
  if (!p.dataIso || !esPrimeraPart(p.part)) return null;
  return desaSessioFont(
    idx,
    {
      organ, organCodi: organ.codi, organNom: organ.nom, dataIso: p.dataIso, hora: null, font, numSessio: p.sessio,
      tipus: tipusSessio(p.caracter ?? null), crea: true,
      extra: { estat: "CELEBRADA" },
      siBuit: { caracter: p.caracter ? `Sessió ${p.caracter}` : null, tipus: tipusSessio(p.caracter ?? null) },
      raw,
    },
    avisos
  );
}

function organPerNom(organs: OrganMin[], nom: string | null): OrganMin | null {
  if (!nom) return null;
  const k = clauNomOrgan(nom);
  return organs.find((o) => clauNomOrgan(o.nom) === k) ?? null;
}

/** Fase 3: DSPC (P, C i D): número oficial, documents de cada sessió i sessions que faltaven. */
async function faseDspc(ctx: ContextSync, leg: string, idx: IndexSessions, organs: OrganMin[], r: ResultatSync, det: Record<string, number>, avisos: string[]) {
  let enllacats = 0;
  let orfes = 0;
  let creades = 0;
  let total = 0;
  for (const [tipus, serie] of [["PUB_DSPCP", "P"], ["PUB_DSPCC", "C"], ["PUB_DSPCD", "D"]] as const) {
    comprovaAbort(ctx.signal);
    const k = { espaiId: ctx.espaiId, font: FONT_CLAU_SESSIONS, clau: `dspc-${serie}`, legislatura: leg };
    const c = await llegeixCursor(k, {});
    let docs: DspcSessions[] = [];
    try {
      ctx.log(`DSPC-${serie} de la legislatura ${leg}…`);
      const res = await cercaDocumentsTots({ tipus, legislatura: leg, maxPagines: c.complet ? 1 : 200, signal: ctx.signal });
      docs = ordenaDspc(res.docs.map(dspcDeDocument).filter((x): x is DspcSessions => !!x));
      await desaCursor(k, { complet: c.complet || res.complet, ...(res.complet && !c.complet ? { total: res.docs.length } : {}), pendents: c.complet || res.complet ? 0 : null });
    } catch (e) {
      if (ctx.signal?.aborted) throw e;
      registraFallada(r, `DSPC-${serie} (legislatura ${leg})`, e, "SIAP");
      await errorCursor(k, e);
      continue;
    }
    total += docs.length;
    for (const d of docs) {
      const organ = serie === "P" ? organs.find((o) => o.codi === "46") : serie === "D" ? organs.find((o) => o.codi === "147") : organPerNom(organs, d.organNom);
      if (!organ) {
        orfes++;
        continue;
      }
      for (const p of d.parts) {
        try {
          const s = await sessioOficial(idx, organ, { ...p, dataIso: d.dataIso }, "DSPC", { clau: "dspc", dades: { ...d, part: p } }, avisos);
          if (!s) {
            orfes++;
            continue;
          }
          if (s.creada) creades++;
          const doc: DocSessio = {
            serie: d.serie,
            numero: d.numero,
            parts: d.parts.filter((x) => x.sessio === p.sessio).map((x) => (x.part ? `${x.sessio}.${x.part}` : x.sessio)),
            data: d.dataIso,
            url: d.url,
          };
          const fila = await prisma.parlamentSessio.findUnique({ where: { id: s.id }, select: { dspc: true, fonts: true } });
          const res = afegeixDoc(fila?.dspc, doc, (x) => `${x.serie}-${x.numero}`);
          if (res.nou) {
            await prisma.parlamentSessio.update({ where: { id: s.id }, data: { dspc: res.llista as unknown as Prisma.InputJsonValue, votacionsAt: null, fonts: ambFont(fila?.fonts, "DSPC") } });
            enllacats++;
          }
        } catch (e) {
          registraFallada(r, `DSPC-${d.serie} ${d.numero} (sessió ${p.sessio}${p.part ? `.${p.part}` : ""})`, e, "SIAP");
        }
      }
    }
  }
  det.dspc = total;
  det.dspcEnllacats = enllacats;
  det.dspcSessionsCreades = creades;
  if (orfes) {
    det.dspcSenseSessio = orfes;
    avisos.push(`${orfes} parts de DSPC sense sessió identificable (òrgan o número desconegut)`);
  }
}

/** Text HTML d'una pàgina /web (ISO-8859-1). */
function textLatin1(buf: Buffer): string {
  return decodeWindows1252(buf);
}

/**
 * Pàgina /web d'una sessió antiga: si l'arxiu en brut ja en té una còpia
 * descarregada quan la sessió ja era estable (`estableDesDe`), es reaprofita
 * sense cap petició (p. ex. després de «Recarrega l'històric»). El servidor
 * /web no envia ETag ni Last-Modified: no hi ha GET condicional possible.
 */
async function htmlWebArxivat(url: string, estableDesDe: Date | null, signal?: AbortSignal): Promise<{ html: string; arxiu: boolean }> {
  if (estableDesDe) {
    const r = await rawDeUrl(url).catch(() => null);
    if (r && r.vistAt.getTime() >= estableDesDe.getTime()) return { html: textLatin1(r.cos), arxiu: true };
  }
  return { html: await getHtml(url, signal), arxiu: false };
}

type AcordNou = Omit<Prisma.ParlamentAcordSessioCreateManyInput, "sessioId">;

function filesAcords(sessioId: string, acords: AcordNou[]): Prisma.ParlamentAcordSessioCreateManyInput[] {
  return acords.map((a) => ({ ...a, sessioId }));
}

/** Sessions celebrades amb acords pendents de llegir de la web (amb URL deduïble i reintents vençuts). */
async function cuaAcords(espaiId: string, leg: string, ara: Date) {
  const files = await prisma.parlamentSessio.findMany({
    where: {
      espaiId,
      legislatura: leg,
      estat: "CELEBRADA",
      data: { lt: new Date(ara.getTime() - 12 * HORA) },
      // Número SIAP només als òrgans que publiquen acords (no ponències ni meses de comissió)
      OR: [{ numSessio: { not: null } }, { urlAcords: { not: null } }, { siapNum: { not: null }, organCodi: { not: "46" }, organ: { tipus: { in: TIPUS_AMB_SESSIONS } } }],
      AND: [{ OR: [{ acordsAt: null }, { data: { gte: new Date(ara.getTime() - 21 * DIA) }, acordsAt: { lt: new Date(ara.getTime() - 3 * DIA) } }] }],
    },
    select: { id: true, organCodi: true, numSessio: true, siapNum: true, organNom: true, urlAcords: true, data: true, syncInfo: true, acordsAt: true, acordsFont: true },
  });
  return files.filter((s) => calIntentar(llegeixSyncInfo(s.syncInfo).acords, ara));
}

/**
 * Fase 4a (ràpida): resolucions i mocions aprovades del cercador de documents
 * del SIAP (100 per petició; 12 peticions per a tota la legislatura XV) →
 * acords provisionals de les sessions que encara no en tenen de la web
 * (acordsFont = "SIAP"). La pàgina web d'acords (completa) els substitueix.
 */
async function faseAcordsSiap(ctx: ContextSync, leg: string, r: ResultatSync, det: Record<string, number>) {
  const docs: DocAcordSiap[] = [];
  for (const tipus of ["RESL", "MOC"] as const) {
    comprovaAbort(ctx.signal);
    const k = { espaiId: ctx.espaiId, font: FONT_CLAU_SESSIONS, clau: `siap-${tipus.toLowerCase()}`, legislatura: leg };
    const c = await llegeixCursor(k, {});
    try {
      log(ctx, `SIAP: ${tipus === "RESL" ? "resolucions" : "mocions"} aprovades de la legislatura ${leg}…`);
      // Complet: només la primera pàgina (les més noves)
      const res = c.complet
        ? { docs: await cercaDocuments({ tipus, legislatura: leg, limit: 100, signal: ctx.signal }), complet: true }
        : await cercaDocumentsTots({ tipus, legislatura: leg, maxPagines: 50, signal: ctx.signal });
      for (const d of res.docs) {
        const x = docAcordSiap(tipus, d);
        if (x) docs.push(x);
      }
      await desaCursor(k, { complet: c.complet || res.complet, ...(res.complet && !c.complet ? { total: res.docs.length } : {}), pendents: c.complet || res.complet ? 0 : null });
    } catch (e) {
      if (ctx.signal?.aborted) throw e;
      registraFallada(r, `SIAP (${tipus}, legislatura ${leg})`, e, "SIAP");
      await errorCursor(k, e);
    }
  }
  det.siapDocsAcords = docs.length;
  if (!docs.length) return;
  const dies = Array.from(new Set(docs.map((d) => d.dataIso!)));
  const min = dies.reduce((m, d) => (d < m ? d : m), dies[0]);
  const sessions = await prisma.parlamentSessio.findMany({
    where: { espaiId: ctx.espaiId, legislatura: leg, estat: "CELEBRADA", data: { gte: instantMadrid(sumaDies(min, -4)) } },
    select: { id: true, organCodi: true, data: true, acordsFont: true, punts: { select: { numTrams: true } }, videos: { select: { puntsVideo: true } } },
  });
  const perSessio = assignaAcordsSiap(
    docs,
    sessions.map((s) => {
      const trams = new Set<string>(s.punts.flatMap((p) => p.numTrams));
      for (const v of s.videos) for (const p of Array.isArray(v.puntsVideo) ? (v.puntsVideo as Array<{ numTram?: string | null }>) : []) if (p.numTram) trams.add(p.numTram);
      return { id: s.id, organCodi: s.organCodi, dataIso: dataLocalIso(s.data), trams };
    })
  );
  let sessionsAmb = 0;
  let acords = 0;
  for (const s of sessions) {
    const l = perSessio.get(s.id);
    // Les que ja tenen els acords complets de la web no es toquen
    if (!l?.length || s.acordsFont === "WEB") continue;
    try {
      await prisma.$transaction([
        prisma.parlamentAcordSessio.deleteMany({ where: { sessioId: s.id } }),
        prisma.parlamentAcordSessio.createMany({
          data: filesAcords(
            s.id,
            l.map((a) => ({ ordre: a.ordre, titol: a.titol.slice(0, 2000), numTram: a.numTram, text: a.text, resultat: a.resultat, raw: a as unknown as Prisma.InputJsonValue }))
          ),
          skipDuplicates: true,
        }),
        prisma.parlamentSessio.update({ where: { id: s.id }, data: { acordsFont: "SIAP" } }),
      ]);
      sessionsAmb++;
      acords += l.length;
    } catch (e) {
      registraFallada(r, `Acords SIAP de la sessió ${s.id}`, e, "SIAP");
    }
  }
  det.sessionsAmbAcordsSiap = sessionsAmb;
  det.acordsSiap = acords;
}

/** Fase 4b: acords complets de les sessions celebrades (pàgina web), amb prioritat i reintents per sessió. */
async function faseAcords(ctx: ContextSync, leg: string, pres: Pressupost, r: ResultatSync, det: Record<string, number>) {
  const ara = new Date();
  const prioritaris = await organsRellevants(ctx.espaiId, leg);
  const pendents = ordenaCua(
    (await cuaAcords(ctx.espaiId, leg, ara)).map((s) => ({ ...s, provat: !!s.acordsAt || !!llegeixSyncInfo(s.syncInfo).acords })),
    prioritaris
  );
  det.acordsPendents = pendents.length;
  let fets = 0;
  let acords = 0;
  let arxiu = 0;
  let siapNum = 0;
  let circuitObert = false;
  const t0 = Date.now();
  const cua = pendents
    .map((s) => ({ s, cand: urlAcordsSessio(s, leg, (codi, l, num) => urlAcords(codi, l, num)) }))
    .filter((x): x is { s: (typeof pendents)[number]; cand: NonNullable<typeof x.cand> } => !!x.cand);
  await perCadaConcurrent(cua, concurrenciaCanal("web"), async ({ s, cand }) => {
    comprovaAbort(ctx.signal);
    fets++;
    try {
      const totes: ReturnType<typeof parseAcordsSessio>["acords"] = [];
      let dataPagina: string | null = null;
      // Una sessió de fa més de 60 dies ja és estable: si l'arxiu en brut en té una còpia posterior, es reaprofita
      const estable = ara.getTime() - s.data.getTime() > 60 * DIA ? new Date(s.data.getTime() + 60 * DIA) : null;
      for (let pag = 1; pag <= MAX_PAGINES_ACORDS; pag++) {
        log(ctx, `Acords: ${s.organNom}, sessió ${s.numSessio ?? `${s.siapNum} (SIAP)`} (pàg. ${pag})…`);
        const url = pag > 1 ? `${cand.url}&p_pagina=${pag}` : cand.url;
        const w = await htmlWebArxivat(url, estable, ctx.signal);
        if (w.arxiu) arxiu++;
        const ac = parseAcordsSessio(w.html);
        dataPagina ??= ac.dataIso;
        totes.push(...ac.acords);
        if (ac.pagines.actual >= ac.pagines.total) break;
      }
      // Validació: la pàgina ha de ser de la mateixa sessió (el número del SIAP no sempre és l'oficial)
      if (dataPagina && dataPagina !== dataLocalIso(s.data)) {
        throw new Error(`la pàgina d'acords és d'una altra sessió (${dataPagina} ≠ ${dataLocalIso(s.data)}${cand.siap ? ", número SIAP" : ""})`);
      }
      // Número del SIAP sense pàgina d'acords: pot ser que no coincideixi amb l'oficial; es
      // reintenta (amb espera creixent) per si mentrestant arriba el número oficial
      if (cand.siap && !dataPagina) throw new Error(`sense acords publicats amb el número SIAP ${s.siapNum}`);
      if (cand.siap) siapNum++;
      const webBuida = totes.length === 0;
      await prisma.$transaction([
        // Si la web encara no publica res, es conserven els acords provisionals del SIAP
        ...(webBuida && s.acordsFont === "SIAP"
          ? []
          : [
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
            ]),
        prisma.parlamentSessio.update({
          where: { id: s.id },
          data: {
            acordsAt: ara,
            acordsFont: webBuida ? (s.acordsFont === "SIAP" ? "SIAP" : null) : "WEB",
            // La URL que ha funcionat (número del SIAP validat per la data) queda desada
            ...(cand.siap && !s.urlAcords && { urlAcords: cand.url }),
            syncInfo: anotaFase(s.syncInfo, "acords", { ok: true, font: "WEB" }, ara) as Prisma.InputJsonValue,
          },
        }),
      ]);
      acords += totes.length;
    } catch (e) {
      if (ctx.signal?.aborted) throw e;
      await prisma.parlamentSessio.update({ where: { id: s.id }, data: { syncInfo: anotaFase(s.syncInfo, "acords", { ok: false, error: missatge(e) }, ara) as Prisma.InputJsonValue } });
      registraFallada(r, `Acords de ${s.organNom} ${s.numSessio ?? dataLocalIso(s.data)}`, e, "WEB");
      if (e instanceof CircuitObertError) circuitObert = true;
    }
  }, () => circuitObert || fets >= pres.acords || tempsEsgotat(ctx));
  const minuts = (Date.now() - t0) / 60_000;
  det.sessionsAmbAcords = fets;
  det.acords = acords;
  det.acordsDeLArxiu = arxiu;
  det.acordsAmbNumeroSiap = siapNum;
  if (minuts > 0.05) det.acordsPerMinut = Math.round((fets / minuts) * 10) / 10;
}

/** Fase 5: ordre del dia de les sessions passades (p_od0 de l'agenda o deduït del SIAP), amb prioritat. */
async function faseOrdresDia(ctx: ContextSync, leg: string, pres: Pressupost, r: ResultatSync, det: Record<string, number>) {
  const ara = new Date();
  const files = await prisma.parlamentSessio.findMany({
    where: { espaiId: ctx.espaiId, legislatura: leg, pOd0: { not: null }, ordreDiaAt: null, data: { lt: new Date(ara.getTime() - DIA) } },
    select: { id: true, pOd0: true, organCodi: true, organNom: true, raw: true, data: true, syncInfo: true },
  });
  const prioritaris = await organsRellevants(ctx.espaiId, leg);
  const pendents = ordenaCua(
    files.filter((s) => calIntentar(llegeixSyncInfo(s.syncInfo).ordreDia, ara)).map((s) => ({ ...s, provat: !!llegeixSyncInfo(s.syncInfo).ordreDia })),
    prioritaris
  );
  det.ordresDiaPendents = pendents.length;
  let fets = 0;
  let punts = 0;
  let circuitObert = false;
  const t0 = Date.now();
  await perCadaConcurrent(pendents, concurrenciaCanal("web"), async (s) => {
    comprovaAbort(ctx.signal);
    fets++;
    try {
      log(ctx, `Ordre del dia (històric): ${s.organNom} ${dataLocalIso(s.data)}…`);
      const estable = ara.getTime() - s.data.getTime() > 30 * DIA ? new Date(s.data.getTime() + DIA) : null;
      const od = parseOrdreDia((await htmlWebArxivat(urlOrdreDia(s.pOd0!), estable, ctx.signal)).html);
      if (od.dataIso && od.dataIso !== dataLocalIso(s.data)) throw new Error(`l'ordre del dia ${s.pOd0} és d'una altra data (${od.dataIso})`);
      if (!od.punts.length && !od.organNom) throw new Error(`l'ordre del dia ${s.pOd0} és buit (format canviat o inexistent)`);
      await desaOrdreDia(s, od, ara);
      punts += od.punts.length;
    } catch (e) {
      if (ctx.signal?.aborted) throw e;
      await prisma.parlamentSessio.update({ where: { id: s.id }, data: { syncInfo: anotaFase(s.syncInfo, "ordreDia", { ok: false, error: missatge(e) }, ara) as Prisma.InputJsonValue } });
      registraFallada(r, `Ordre del dia de ${s.organNom} ${dataLocalIso(s.data)}`, e, "WEB");
      if (e instanceof CircuitObertError) circuitObert = true;
    }
  }, () => circuitObert || fets >= pres.ordresDia || tempsEsgotat(ctx));
  const minuts = (Date.now() - t0) / 60_000;
  det.ordresDiaHistoric = fets;
  det.puntsHistoric = punts;
  if (minuts > 0.05) det.ordresDiaPerMinut = Math.round((fets / minuts) * 10) / 10;
}

/** Fase 6: índexs de transcripcions en brut (Ple i comissions), totes les pàgines amb cursor. */
async function faseTranscripcions(ctx: ContextSync, leg: string, idx: IndexSessions, organs: OrganMin[], pres: Pressupost, r: ResultatSync, det: Record<string, number>, avisos: string[]) {
  // Les pàgines d'índex només llisten la legislatura en curs
  let enllacades = 0;
  let pagines = 0;
  const desaDoc = async (sessioId: string, doc: DocSessio) => {
    const fila = await prisma.parlamentSessio.findUnique({ where: { id: sessioId }, select: { transcripcions: true, fonts: true, organCodi: true } });
    const res = afegeixDoc(fila?.transcripcions, doc, (x) => x.url);
    if (res.nou) {
      await prisma.parlamentSessio.update({
        where: { id: sessioId },
        data: { transcripcions: res.llista as unknown as Prisma.InputJsonValue, fonts: ambFont(fila?.fonts, "TRANSCRIPCIO"), ...(fila?.organCodi === "46" && { votacionsAt: null }) },
      });
      enllacades++;
    }
  };
  for (const [clau, base] of [["transcripcions-ple", URL_TRANSCRIPCIONS_PLE], ["transcripcions-comissions", URL_TRANSCRIPCIONS_COMISSIONS]] as const) {
    const k = { espaiId: ctx.espaiId, font: FONT_CLAU_SESSIONS, clau, legislatura: leg };
    const c = await llegeixCursor<{ pagina: number }>(k, { pagina: 1 });
    let pag = c.complet ? 1 : Math.max(1, c.cursor.pagina);
    const maxPag = c.complet ? 2 : pres.transcripcionsPagines;
    let complet = c.complet;
    try {
      for (let n = 0; n < maxPag && !tempsEsgotat(ctx); n++) {
        comprovaAbort(ctx.signal);
        log(ctx, `Transcripcions (${clau}, pàg. ${pag})…`);
        const html = await getHtml(`${base}${pag > 1 ? `?p_pagina=${pag}` : ""}`, ctx.signal);
        pagines++;
        if (clau === "transcripcions-ple") {
          const items = parseTranscripcionsPle(html);
          const ple = organs.find((o) => o.codi === "46");
          for (const t of items) {
            if (!ple) break;
            const s = await sessioOficial(idx, ple, { sessio: t.sessio, part: t.part, dataIso: t.dataIso }, "TRANSCRIPCIO", { clau: "transcripcio", dades: t }, avisos);
            if (!s) continue;
            for (const d of t.documents) await desaDoc(s.id, { part: t.num, data: t.dataIso, titol: d.titol, url: d.url });
          }
          const pagines = paginacioHtml(html);
          if (!items.length || pagines.actual >= pagines.total) {
            complet = true;
            break;
          }
        } else {
          const t = parseTranscripcionsComissions(html);
          for (const it of t.items) {
            const organ = organPerNom(organs, it.organNom);
            if (!organ) continue;
            const [sessio, part] = it.num.split(".");
            const s = await sessioOficial(idx, organ, { sessio, part: part ?? null, dataIso: it.dataIso }, "TRANSCRIPCIO", { clau: "transcripcio", dades: it }, avisos);
            if (!s) continue;
            await desaDoc(s.id, { part: it.num, data: it.dataIso, titol: "Transcripció de la sessió", url: it.url });
          }
          if (!t.items.length || t.pagines.actual >= t.pagines.total) {
            complet = true;
            break;
          }
        }
        pag++;
      }
      await desaCursor(k, { cursor: { pagina: complet ? 1 : pag }, complet, pendents: complet ? 0 : null });
    } catch (e) {
      if (ctx.signal?.aborted) throw e;
      registraFallada(r, `Índex de transcripcions (${clau}, pàg. ${pag})`, e, "WEB");
      await errorCursor(k, e);
    }
  }
  det.transcripcionsPagines = pagines;
  det.transcripcions = enllacades;
}

/**
 * Text d'un document (DSPC, transcripció): del registre ja extret o descarregant-lo
 * (i desant-lo). Les fitxes HTML de transcripcions de comissions es resolen al PDF.
 * Retorna també l'URL definitiva del PDF.
 */
async function textDocument(espaiId: string, legislatura: string, url: string, tipus: "DSPC" | "TRANSCRIPCIO", signal?: AbortSignal): Promise<{ text: string; url: string }> {
  let urlNet = url.split("#")[0];
  if (esFitxaTranscripcio(urlNet)) {
    const pdf = pdfDeFitxaTranscripcio(await getHtml(urlNet, signal));
    if (!pdf) throw new Error("la fitxa de la transcripció no enllaça cap PDF (encara no publicada?)");
    urlNet = pdf;
  }
  const desat = await prisma.parlamentDocument.findUnique({ where: { espaiId_url: { espaiId, url: urlNet } }, select: { id: true, estat: true, textPagines: true } });
  if (desat?.estat === "OK" && Array.isArray(desat.textPagines)) return { text: (desat.textPagines as string[]).join("\n\n---\n\n"), url: urlNet };
  const res = await siapFetch(urlNet, { signal, timeout: 120_000, headers: { Accept: "application/pdf,*/*" } });
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error(`${urlNet.replace(PARLAMENT_BASE, "")} no és un PDF (${res.headers.get("content-type") ?? "?"})`);
  const pagines = await extractPdfPageTexts(buf, { timeoutMs: 120_000, maxPages: 600 });
  const caracters = pagines.reduce((n, p) => n + p.length, 0);
  const data = {
    estat: caracters > 20 ? "OK" : "SENSE_TEXT",
    textPagines: pagines as unknown as Prisma.InputJsonValue,
    pagines: pagines.length,
    caracters,
    mida: buf.length,
    extretAt: new Date(),
    error: null,
  };
  await prisma.parlamentDocument.upsert({
    where: { espaiId_url: { espaiId, url: urlNet } },
    create: { espaiId, legislatura, url: urlNet, tipus, idDocument: urlNet.match(/id_document=(\d+)/)?.[1] ?? null, intents: 1, ...data },
    update: data,
  });
  return { text: pagines.join("\n\n---\n\n"), url: urlNet };
}

/** Presidents (amb dates) de cada òrgan de la legislatura, per codi d'òrgan. */
async function presidenciesOrgans(espaiId: string, leg: string): Promise<Map<string, PresidenciaOrgan[]>> {
  const ms = await prisma.parlamentOrganMembre.findMany({
    where: { carrec: "PRESIDENT", organ: { espaiId, legislatura: leg } },
    select: { nom: true, diputatCodi: true, desde: true, fins: true, organ: { select: { codi: true } } },
  });
  const m = new Map<string, PresidenciaOrgan[]>();
  for (const x of ms) m.set(x.organ.codi, [...(m.get(x.organ.codi) ?? []), { nom: treuTractament(x.nom), diputatCodi: x.diputatCodi || null, desde: x.desde, fins: x.fins }]);
  return m;
}

/**
 * Fase 7: text de les sessions partit per torns de paraula (Ple i comissions)
 * i resultats de votació. DSPC (versió definitiva) si n'hi ha; si no, la
 * transcripció en brut. Quan arriba un DSPC nou es torna a fer.
 */
export async function faseTorns(ctx: ContextSync, leg: string, pres: Pressupost, r: ResultatSync, det: Record<string, number>) {
  const ara = new Date();
  const files = await prisma.parlamentSessio.findMany({
    where: {
      espaiId: ctx.espaiId,
      legislatura: leg,
      OR: [
        { votacionsAt: null, OR: [{ dspc: { not: Prisma.AnyNull } }, { transcripcions: { not: Prisma.AnyNull } }] },
        // Text provisional (transcripció en brut) d'una sessió que ja té el DSPC: es refà des del DSPC
        { tornsFont: "TRANSCRIPCIO_BRUT", dspc: { not: Prisma.AnyNull } },
      ],
    },
    orderBy: { data: "desc" },
    select: { id: true, numSessio: true, organId: true, organCodi: true, organNom: true, data: true, dspc: true, transcripcions: true, syncInfo: true },
  });
  const pendents = files.filter((s) => calIntentar(llegeixSyncInfo(s.syncInfo).torns, ara));
  det.tornsPendents = pendents.length;
  if (!pendents.length) return;
  // Noms coneguts: diputats de la legislatura, catàleg de parlamentaris i membres del Govern
  const [dips, cataleg, govern] = await Promise.all([
    prisma.parlamentDiputat.findMany({ where: { espaiId: ctx.espaiId, legislatura: leg }, select: { codi: true, nomComplet: true } }),
    prisma.parlamentParlamentari.findMany({ where: { legislatures: { has: parseInt(leg, 10) } }, select: { codi: true, nomComplet: true } }).catch(() => [] as Array<{ codi: string; nomComplet: string }>),
    prisma.parlamentIntervencioGovern.findMany({ where: { espaiId: ctx.espaiId, legislatura: leg }, select: { nom: true }, distinct: ["nom"] }),
  ]);
  const perCodi = [...dips, ...cataleg.filter((c) => !dips.some((d) => d.codi === c.codi))];
  // Presidència de cada òrgan («El president» / «La presidenta»): al Ple, la del Parlament (Mesa, 53)
  const presidencies = await presidenciesOrgans(ctx.espaiId, leg);
  let fets = 0;
  let torns = 0;
  let votacions = 0;
  await perCadaConcurrent(pendents, concurrenciaPdf(), async (s) => {
    comprovaAbort(ctx.signal);
    fets++;
    const dspcs = (Array.isArray(s.dspc) ? (s.dspc as DocSessio[]) : []).filter((d) => d.url);
    const font = dspcs.length ? "DSPC" : "TRANSCRIPCIO";
    const docs = (dspcs.length ? dspcs : Array.isArray(s.transcripcions) ? (s.transcripcions as DocSessio[]) : []).filter((d) => d.url);
    try {
      const oradors = await prisma.parlamentIntervencioVideo.findMany({ where: { video: { sessioId: s.id } }, select: { orador: true }, distinct: ["orador"] });
      const noms = [...perCodi.map((x) => x.nomComplet), ...oradors.map((x) => x.orador), ...govern.map((x) => x.nom)];
      const president = presidentEnData(presidencies.get(s.organCodi === "46" || s.organCodi === "147" ? "53" : s.organCodi) ?? [], s.data);
      const nous: Prisma.ParlamentTornTranscripcioCreateManyInput[] = [];
      const vots: Array<VotacioText & { font: string; document: string }> = [];
      let urlsCanviades = false;
      for (const d of docs.slice(0, 8)) {
        log(ctx, `Torns: ${s.organNom} ${s.numSessio ?? dataLocalIso(s.data)} (${font})…`);
        const doc = await textDocument(ctx.espaiId, leg, d.url, font, ctx.signal);
        if (doc.url !== d.url) {
          d.url = doc.url;
          urlsCanviades = true;
        }
        const text = doc.text;
        vots.push(...extreuVotacions(text).map((v) => ({ ...v, font, document: d.url })));
        for (const t0 of segmentaTranscripcio(text, noms)) {
          const t = resolPresidencia(t0, president);
          nous.push({
            sessioId: s.id,
            font,
            document: d.url,
            ordre: t.ordre,
            orador: t.orador.slice(0, 300),
            nom: t.nom,
            carrec: t.carrec,
            diputatCodi: t.diputatCodi ?? (t.nom ? trobaPerNom(t.nom, perCodi)?.codi ?? null : null),
            text: t.text,
            pagina: t.pagina,
            raw: { orador: t.orador, nom: t.nom, carrec: t.carrec, pagina: t.pagina, ordre: t.ordre, ...(t !== t0 && { presidencia: true }) },
          });
        }
      }
      if (!nous.length) throw new Error(`no s'ha reconegut cap torn de paraula a ${docs.length} documents (${font})`);
      // Substitució conservant els id dels torns que es corresponen (enllaços del visor i fragments del cercador)
      const vells = await prisma.parlamentTornTranscripcio.findMany({ where: { sessioId: s.id }, orderBy: [{ document: "asc" }, { ordre: "asc" }], select: { id: true, orador: true, nom: true, carrec: true } });
      const ids = reutilitzaIdsTorns(vells, nous.map((t) => ({ orador: t.orador, nom: t.nom ?? null, carrec: t.carrec ?? null })));
      const reusats = ids.filter((x): x is string => !!x);
      await prisma.$transaction([
        prisma.parlamentTornTranscripcio.deleteMany({ where: { sessioId: s.id, id: { notIn: reusats } } }),
        // Ordres temporals negatius per no topar amb l'índex únic (sessioId, document, ordre) en reordenar
        ...(reusats.length ? [prisma.$executeRaw`UPDATE "ParlamentTornTranscripcio" SET "ordre" = -1 - "ordre" WHERE "id" IN (${Prisma.join(reusats)})`] : []),
        ...nous.flatMap((t, i) => {
          const id = ids[i];
          if (!id) return [];
          const { sessioId: _s, ...dades } = t;
          void _s;
          return [prisma.parlamentTornTranscripcio.update({ where: { id }, data: dades })];
        }),
        prisma.parlamentTornTranscripcio.createMany({ data: nous.filter((_, i) => !ids[i]), skipDuplicates: true }),
        prisma.parlamentSessio.update({
          where: { id: s.id },
          data: {
            votacions: vots as unknown as Prisma.InputJsonValue,
            votacionsAt: ara,
            tornsFont: font === "DSPC" ? "DSPC" : "TRANSCRIPCIO_BRUT",
            syncInfo: anotaFase(s.syncInfo, "torns", { ok: true, font }, ara) as Prisma.InputJsonValue,
            // La fitxa HTML de la transcripció es substitueix per l'URL del PDF
            ...(urlsCanviades && font === "TRANSCRIPCIO" && { transcripcions: docs as unknown as Prisma.InputJsonValue }),
          },
        }),
      ]);
      torns += nous.length;
      votacions += vots.length;
    } catch (e) {
      if (ctx.signal?.aborted) throw e;
      await prisma.parlamentSessio.update({ where: { id: s.id }, data: { syncInfo: anotaFase(s.syncInfo, "torns", { ok: false, error: missatge(e) }, ara) as Prisma.InputJsonValue } });
      registraFallada(r, `Text de ${s.organNom} ${s.numSessio ?? dataLocalIso(s.data)}`, e, font);
    }
  }, () => fets >= pres.torns || tempsEsgotat(ctx));
  det.sessionsAmbTorns = fets;
  det.torns = torns;
  det.votacions = votacions;
}

/** Context amb un límit de temps que és una fracció del que queda a l'execució. */
function ambQuotaTemps(ctx: ContextSync, fraccio: number): ContextSync {
  if (!ctx.limitAt) return ctx;
  const ara = Date.now();
  return { ...ctx, limitAt: ara + Math.max(0, (ctx.limitAt - ara) * fraccio) };
}

function log(ctx: ContextSync, m: string) {
  ctx.log(m);
}

/** Paginació «1 de 3» d'una pàgina /web. */
function paginacioHtml(html: string): { actual: number; total: number } {
  const m = html.match(/class="pagines_num"[^>]*>[\s\S]*?(\d+)\s+de\s+(\d+)/);
  return m ? { actual: parseInt(m[1], 10), total: parseInt(m[2], 10) } : { actual: 1, total: 1 };
}

async function desaOrdreDia(s: { id: string; raw: Prisma.JsonValue; syncInfo?: Prisma.JsonValue }, od: ReturnType<typeof parseOrdreDia>, ara: Date) {
  const ordreUnic = new Set(od.punts.map((p) => p.ordre)).size === od.punts.length;
  await prisma.$transaction([
    prisma.parlamentPuntOrdre.deleteMany({ where: { sessioId: s.id } }),
    prisma.parlamentPuntOrdre.createMany({
      data: od.punts.map((p, i) => ({
        sessioId: s.id,
        // (sessioId, ordre) és únic: si l'ordre del dia repeteix números (subpunts, punts sense número), es renumera
        ordre: ordreUnic ? p.ordre : i + 1,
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
      data: {
        ordreDiaAt: ara,
        ...(od.lloc && { lloc: od.lloc }),
        raw: rawAmb(s.raw, "ordreDia", { organNom: od.organNom, dataIso: od.dataIso, hora: od.hora, lloc: od.lloc, caracter: od.caracter, nPunts: od.punts.length }),
        syncInfo: anotaFase(s.syncInfo ?? null, "ordreDia", { ok: true, font: "WEB" }, ara) as Prisma.InputJsonValue,
      },
    }),
  ]);
}

/** Legislatures a recórrer: la de l'espai i les anteriors configurades. */
async function legislaturesDe(ctx: ContextSync): Promise<string[]> {
  const e = await prisma.espaiParlamentari.findUnique({ where: { id: ctx.espaiId }, select: { syncConfig: true } });
  return Array.from(new Set([ctx.legislatura, ...llegeixConfigSync(e?.syncConfig).legislaturesHistoric]));
}

export async function executaSessions(ctx: ContextSync): Promise<ResultatSync> {
  const r = resultatBuit();
  const pres = pressupostSessions(ctx.mode);
  const detalls: Record<string, unknown> = { mode: ctx.mode ?? "INCREMENTAL" };
  const avisos: string[] = [];
  for (const leg of await legislaturesDe(ctx)) {
    comprovaAbort(ctx.signal);
    const principal = leg === ctx.legislatura;
    const det: Record<string, number> = {};
    const organs = await organsEspai(ctx.espaiId, leg);
    // Sempre hi ha d'haver el Ple, la Mesa, la Junta i la Diputació Permanent
    for (const f of ORGANS_FIXOS) if (!organs.some((o) => o.codi === f.codi)) await resolOrgan(ctx.espaiId, leg, organs, { codi: f.codi, nom: f.nom });
    const idx = await IndexSessions.carrega(ctx.espaiId, leg);
    const abans = idx.total;

    await faseSiap(ctx, leg, idx, organs, r, det, avisos);
    if (!tempsEsgotat(ctx)) await faseWeb(ctx, leg, idx, organs, pres, r, det, avisos);
    if (!tempsEsgotat(ctx)) await faseDspc(ctx, leg, idx, organs, r, det, avisos);
    if (principal && !tempsEsgotat(ctx)) await faseTranscripcions(ctx, leg, idx, organs, pres, r, det, avisos);

    // Les convocades de dies passats que ja tenen número es consideren celebrades
    await prisma.parlamentSessio.updateMany({
      where: { espaiId: ctx.espaiId, legislatura: leg, estat: "CONVOCADA", OR: [{ numSessio: { not: null } }, { siapNum: { not: null } }], data: { lt: new Date(Date.now() - 12 * HORA) } },
      data: { estat: "CELEBRADA" },
    });

    // Les cues per sessió es reparteixen el temps que queda perquè cap no deixi les altres
    // sense torn (i les de canals diferents van en paral·lel): primer els ordres del dia (pàgina web ràpida, ~1 s; en surten els trams
    // per encaixar-hi els acords del SIAP), després els acords provisionals del SIAP
    // (12 peticions per a tota la legislatura), els acords complets de la web (~6 s de
    // servidor per sessió) i, al final, el text partit per torns (un PDF per sessió).
    // El text per torns (PDF de l'API + CPU) va en paral·lel amb les pàgines web (ordres i acords).
    await Promise.all([
      (async () => {
        if (!tempsEsgotat(ctx)) await faseOrdresDia(ambQuotaTemps(ctx, 0.3), leg, pres, r, det);
        if (!tempsEsgotat(ctx)) await faseAcordsSiap(ctx, leg, r, det);
        if (!tempsEsgotat(ctx)) await faseAcords(ctx, leg, pres, r, det);
      })(),
      (async () => {
        if (!tempsEsgotat(ctx)) await faseTorns(ctx, leg, pres, r, det);
      })(),
    ]);
    det.sessionsAbans = abans;
    det.sessions = idx.total;
    detalls[`legislatura${leg}`] = det;
  }
  // Pendents de l'històric (per a la salut i el cron horari)
  const salut = await salutSessions(ctx.espaiId, ctx.legislatura);
  r.pendents = salut.pendents ?? 0;
  if (tempsEsgotat(ctx)) avisos.push("S'ha aturat per temps; la propera execució continua on s'ha deixat");
  r.detalls = { ...detalls, pendents: r.pendents, ...(avisos.length && { avisos: avisos.slice(0, 30) }) };
  return r;
}

/** Diagnòstic de la font «sessions»: cursors, cues pendents i cobertura. */
export async function salutSessions(espaiId: string, legislatura: string): Promise<SalutDades> {
  const ara = new Date();
  const base = { espaiId, legislatura };
  const [total, celebrades, ambDspc, ambTranscripcio, ambTorns, ambVideo, ambAcords, ambAcordsWeb, ambAcordsSiap, ambOrdre, perFont, cues, cursors] = await Promise.all([
    prisma.parlamentSessio.count({ where: base }),
    prisma.parlamentSessio.count({ where: { ...base, estat: "CELEBRADA" } }),
    prisma.parlamentSessio.count({ where: { ...base, estat: "CELEBRADA", dspc: { not: Prisma.AnyNull } } }),
    prisma.parlamentSessio.count({ where: { ...base, estat: "CELEBRADA", transcripcions: { not: Prisma.AnyNull } } }),
    prisma.parlamentSessio.count({ where: { ...base, estat: "CELEBRADA", torns: { some: {} } } }),
    prisma.parlamentSessio.count({ where: { ...base, estat: "CELEBRADA", videos: { some: {} } } }),
    prisma.parlamentSessio.count({ where: { ...base, estat: "CELEBRADA", acords: { some: {} } } }),
    prisma.parlamentSessio.count({ where: { ...base, estat: "CELEBRADA", acordsAt: { not: null } } }),
    prisma.parlamentSessio.count({ where: { ...base, estat: "CELEBRADA", acordsFont: "SIAP" } }),
    prisma.parlamentSessio.count({ where: { ...base, estat: "CELEBRADA", ordreDiaAt: { not: null } } }),
    prisma.$queryRaw<Array<{ font: string; n: bigint }>>`
      SELECT f AS font, COUNT(*)::bigint AS n FROM "ParlamentSessio", unnest("fonts") AS f
      WHERE "espaiId" = ${espaiId} AND "legislatura" = ${legislatura} GROUP BY f`,
    prisma.parlamentSessio.findMany({
      where: { ...base, estat: "CELEBRADA" },
      select: { acordsAt: true, numSessio: true, urlAcords: true, siapNum: true, organCodi: true, organ: { select: { tipus: true } }, ordreDiaAt: true, pOd0: true, votacionsAt: true, dspc: true, transcripcions: true, syncInfo: true, data: true },
    }),
    cursorsFont(espaiId, FONT_CLAU_SESSIONS),
  ]);
  let pendAcords = 0;
  let senseUrlAcords = 0;
  let pendOrdres = 0;
  let pendTorns = 0;
  let esgotades = 0;
  const passada = (d: Date) => d.getTime() < ara.getTime() - 12 * HORA;
  for (const s of cues) {
    const info = llegeixSyncInfo(s.syncInfo);
    const ambAcordsPublicats = !!s.numSessio || !!s.urlAcords || (!!s.organ && TIPUS_AMB_SESSIONS.includes(s.organ.tipus as OrganTipus));
    if (!s.acordsAt && passada(s.data) && ambAcordsPublicats) {
      if (!urlAcordsSessio(s, legislatura, (c, l, n) => urlAcords(c, l, n))) senseUrlAcords++;
      else if (faseEsgotada(info.acords)) esgotades++;
      else if (calIntentar(info.acords, ara)) pendAcords++;
    }
    if (!s.ordreDiaAt && s.pOd0 && s.data.getTime() < ara.getTime() - DIA) {
      if (faseEsgotada(info.ordreDia)) esgotades++;
      else if (calIntentar(info.ordreDia, ara)) pendOrdres++;
    }
    if (!s.votacionsAt && (Array.isArray(s.dspc) || Array.isArray(s.transcripcions))) {
      if (faseEsgotada(info.torns)) esgotades++;
      else if (calIntentar(info.torns, ara)) pendTorns++;
    }
  }
  const cursorsPendents = cursors.filter((c) => c.legislatura === legislatura && !c.complet);
  const fonts = Object.fromEntries(perFont.map((f) => [f.font, Number(f.n)]));
  const avisos: string[] = [];
  if (esgotades) avisos.push(`${esgotades} elements han esgotat els reintents (es tornaran a provar amb «Recarrega l'històric»)`);
  if (senseUrlAcords) avisos.push(`${senseUrlAcords} sessions celebrades sense número per llegir-ne els acords (esperen el número oficial de la web o del DSPC)`);
  for (const c of cursors) if (c.error) avisos.push(`${c.clau} (${c.legislatura}): ${c.error.slice(0, 160)}`);
  if (!cursors.some((c) => c.clau === "siap-sessions" && c.complet)) avisos.push("Encara no s'ha llegit la llista completa de sessions del SIAP");
  const cob = (clau: string, etiqueta: string, n: number, t = celebrades) => ({ clau, etiqueta, n, total: t, percent: percentatge(n, t) });
  return {
    historic: true,
    historicComplet: cursorsPendents.length === 0 && cursors.length > 0 && pendAcords + pendOrdres + pendTorns === 0,
    pendents: pendAcords + pendOrdres + pendTorns + cursorsPendents.length,
    cursors,
    cobertura: [
      cob("sessions", "Sessions (totes / celebrades)", celebrades, total),
      cob("sessionsSiap", "Sessions a la llista del SIAP", fonts.SIAP ?? 0, total),
      cob("sessionsWeb", "Sessions amb número oficial de la web", fonts.WEB ?? 0, total),
      cob("ambDspc", "Celebrades amb DSPC", ambDspc),
      cob("ambTranscripcio", "Celebrades amb transcripció en brut", ambTranscripcio),
      cob("ambText", "Celebrades amb el text partit per torns", ambTorns),
      cob("ambVideo", "Celebrades amb vídeo del Canal", ambVideo),
      cob("ambAcords", "Celebrades amb algun acord", ambAcords),
      cob("acordsLlegits", "Celebrades amb la pàgina d'acords llegida (web)", ambAcordsWeb),
      cob("acordsSiap", "Celebrades amb acords provisionals del SIAP (resolucions i mocions)", ambAcordsSiap),
      cob("sessionsSenseAcords", "Celebrades sense acords pendents de llegir", pendAcords),
      cob("ambOrdreDia", "Celebrades amb ordre del dia", ambOrdre),
      cob("ordresDiaPendents", "Celebrades amb l'ordre del dia pendent", pendOrdres),
    ],
    avisos,
  };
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
const MIDA_LLISTA_VIDEOS = 100;
const FONT_CLAU_CANAL = "canal";

/**
 * Límits per execució del Canal. Les intervencions (3 peticions per vídeo:
 * pàgina, estrats i punts; els vídeos es llegeixen en paral·lel) no tenen un
 * sostre fix en mode històric: les limita el temps de l'execució; en
 * incremental se'n fan com a molt 200.
 */
function pressupostCanal(mode: ModeSync | undefined): { paginesLlista: number; estrats: number } {
  if (mode === "HISTORIC") return { paginesLlista: 40, estrats: Number.POSITIVE_INFINITY };
  if (mode === "BACKFILL") return { paginesLlista: 40, estrats: Number.POSITIVE_INFINITY };
  return { paginesLlista: 3, estrats: 200 };
}

type SessioMin = { id: string; dataIso: string; hora: string | null };

/** Sessions per òrgan (en memòria) per encaixar-hi els vídeos sense una consulta per vídeo. */
async function sessionsPerOrgan(espaiId: string, legislatura: string): Promise<Map<string, SessioMin[]>> {
  const rows = await prisma.parlamentSessio.findMany({
    where: { espaiId, legislatura, estat: { not: "SUSPESA" } },
    select: { id: true, organCodi: true, data: true, hora: true },
  });
  const m = new Map<string, SessioMin[]>();
  for (const r of rows) m.set(r.organCodi, [...(m.get(r.organCodi) ?? []), { id: r.id, dataIso: dataLocalIso(r.data), hora: r.hora }]);
  return m;
}

/** Sessió a la qual pertany un vídeo: mateix òrgan, data (el Ple dura diversos dies) i hora més propera. */
function sessioDeVideo(perOrgan: Map<string, SessioMin[]>, organ: OrganMin, dataIso: string, hora: string | null): string | null {
  return sessioDeVideoPerData(perOrgan.get(organ.codi) ?? [], dataIso, hora, organ.codi === "46" ? 4 : 0)?.id ?? null;
}

/** Codis dels òrgans on l'espai té iniciatives pròpies o seguides (van primer a les cues). */
async function organsRellevants(espaiId: string, legislatura: string): Promise<Set<string>> {
  const [inis, organs] = await Promise.all([
    prisma.parlamentIniciativa
      .findMany({ where: { espaiId, OR: [{ propia: true }, { seguida: true }], organ: { not: null } }, select: { organ: true }, distinct: ["organ"] })
      .catch(() => [] as Array<{ organ: string | null }>),
    prisma.parlamentOrgan.findMany({ where: { espaiId, legislatura }, select: { codi: true, sigla: true, nom: true } }),
  ]);
  const claus = new Set(inis.map((i) => clauNomOrgan(i.organ ?? "")).filter(Boolean));
  return new Set(organs.filter((o) => (o.sigla && claus.has(clauNomOrgan(o.sigla))) || claus.has(clauNomOrgan(o.nom))).map((o) => o.codi));
}

/** Persones per encaixar els oradors: diputats de la legislatura i catàleg de parlamentaris. */
async function personesLegislatura(espaiId: string, legislatura: string): Promise<Array<{ codi: string; nomComplet: string }>> {
  const [dips, cataleg] = await Promise.all([
    prisma.parlamentDiputat.findMany({ where: { espaiId, legislatura }, select: { codi: true, nomComplet: true } }),
    prisma.parlamentParlamentari
      .findMany({ where: { legislatures: { has: parseInt(legislatura, 10) } }, select: { codi: true, nomComplet: true } })
      .catch(() => [] as Array<{ codi: string; nomComplet: string }>),
  ]);
  const codis = new Set(dips.map((d) => d.codi));
  return [...dips, ...cataleg.filter((c) => !codis.has(c.codi))];
}

export async function executaCanal(ctx: ContextSync): Promise<ResultatSync> {
  const r = resultatBuit();
  const { espaiId, legislatura, signal, log } = ctx;
  const ara = new Date();
  const organs = await organsEspai(espaiId, legislatura);
  const pres = pressupostCanal(ctx.mode);
  const perOrgan = await sessionsPerOrgan(espaiId, legislatura);
  // Inici de la legislatura: la primera sessió coneguda (si no, sense límit: s'atura quan la llista s'acaba)
  const primera = await prisma.parlamentSessio.findFirst({ where: { espaiId, legislatura }, orderBy: { data: "asc" }, select: { data: true } });
  const iniciLeg = primera ? sumaDies(dataLocalIso(primera.data), -1) : null;

  // 1. Llista de vídeos de Plens i Comissions (paginada; cursor fins a l'inici de la legislatura)
  let llegits = 0;
  let pagines = 0;
  for (const agr of [CANAL_AGRUPACIO_PLENS, CANAL_AGRUPACIO_COMISSIONS]) {
    comprovaAbort(signal);
    const k = { espaiId, font: FONT_CLAU_CANAL, clau: `canal-${agr}`, legislatura };
    const c = await llegeixCursor<{ offset: number }>(k, { offset: 0 });
    // Complet: només la primera pàgina. Si no: des d'on es va deixar (amb solapament: la llista creix pel davant)
    let offset = c.complet ? 0 : Math.max(0, c.cursor.offset - 20);
    const maxPag = c.complet ? 1 : pres.paginesLlista;
    let complet = c.complet;
    try {
      const s = await obreCanal(`f?p=700:15:0:::15:P15_ID_AGRUPACIO:${agr}`, signal);
      for (let p = 0; p < maxPag && !tempsEsgotat(ctx); p++) {
        log(`Canal: vídeos de l'agrupació ${agr} (offset ${offset})…`);
        const html = await regioCanal(s, REGIO_LLISTA_VIDEOS, { P15_ID_AGRUPACIO: agr, P15_VIDEO_LIMIT: String(MIDA_LLISTA_VIDEOS), P15_VIDEO_OFFSET: String(offset) }, signal);
        const videos = parseLlistaVideosCanal(html);
        pagines++;
        if (videos.length === 0 && offset === 0) afegeixError(r, `Canal: l'agrupació ${agr} no ha retornat cap vídeo (format canviat?)`);
        let anteriors = 0;
        const previs = new Map(
          (await prisma.parlamentSessioVideo.findMany({ where: { espaiId, videoId: { in: videos.map((v) => v.videoId) } }, select: { videoId: true, raw: true, sessioId: true } })).map((x) => [x.videoId, x])
        );
        for (const v of videos) {
          if (!v.dataIso) continue;
          if (iniciLeg && v.dataIso < iniciLeg) {
            anteriors++;
            continue;
          }
          llegits++;
          try {
            const organ = await resolOrgan(espaiId, legislatura, organs, { nom: v.organNom });
            const sessioId = organ ? sessioDeVideo(perOrgan, organ, v.dataIso, v.hora) : null;
            const prev = previs.get(v.videoId);
            const data = {
              agrupacio: v.agrupacio,
              titol: v.titol,
              descripcio: v.descripcio,
              organNom: organ?.nom ?? v.organNom,
              data: instantMadrid(v.dataIso, v.hora),
              duradaSeg: v.duradaSeg,
              signes: v.signes,
              ...(sessioId && { sessioId }),
              raw: rawAmb(prev?.raw, "llista", v),
            };
            await prisma.parlamentSessioVideo.upsert({
              where: { espaiId_videoId: { espaiId, videoId: v.videoId } },
              create: { espaiId, videoId: v.videoId, ...data },
              update: data,
            });
            if (prev) r.actualitzats++;
            else r.creats++;
          } catch (e) {
            registraFallada(r, `Vídeo ${v.videoId}`, e, "CANAL");
          }
        }
        offset += videos.length;
        if (videos.length < MIDA_LLISTA_VIDEOS || anteriors > 0) {
          complet = true;
          break;
        }
      }
      await desaCursor(k, { cursor: { offset: complet ? 0 : offset }, complet, pendents: complet ? 0 : null });
    } catch (e) {
      if (signal?.aborted) throw e;
      registraFallada(r, `Canal (agrupació ${agr}, offset ${offset})`, e, "CANAL");
      await errorCursor(k, e);
    }
  }

  // 1b. Vídeos sense sessió: es tornen a encaixar (les sessions de l'històric poden haver arribat després)
  let reencaixats = 0;
  const orfes = await prisma.parlamentSessioVideo.findMany({ where: { espaiId, sessioId: null }, select: { id: true, organNom: true, data: true } });
  for (const v of orfes) {
    const organ = v.organNom ? await resolOrgan(espaiId, legislatura, organs, { nom: v.organNom }) : null;
    const sessioId = organ ? sessioDeVideo(perOrgan, organ, dataLocalIso(v.data), horaLocal(v.data)) : null;
    if (sessioId) {
      await prisma.parlamentSessioVideo.update({ where: { id: v.id }, data: { sessioId } });
      reencaixats++;
    }
  }

  // 2. Intervencions amb marques de temps. Cua sense sostre fix (en històric la limita el temps):
  //    primer els vídeos mai llegits, del Ple i dels òrgans rellevants per a l'espai, del més nou
  //    al més antic; després els que el Canal encara no havia indexat (es tornen a mirar cada
  //    2-7 dies) i els fallits (amb espera creixent). Les emissions en llengua de signes només
  //    es llegeixen si no hi ha l'emissió principal (no costen cap petició).
  const candidats = await prisma.parlamentSessioVideo.findMany({
    where: { espaiId },
    select: { id: true, videoId: true, agrupacio: true, sessioId: true, data: true, estratsAt: true, numEstrats: true, signes: true, syncInfo: true, raw: true, organNom: true },
  });
  const organDeNom = new Map<string, string | null>();
  const codiOrgan = (nom: string | null) => {
    if (!nom) return null;
    if (!organDeNom.has(nom)) {
      const k = clauNomOrgan(nom);
      organDeNom.set(nom, organs.find((o) => clauNomOrgan(o.nom) === k)?.codi ?? (k.startsWith("ple ") ? "46" : null));
    }
    return organDeNom.get(nom) ?? null;
  };
  const prioritaris = await organsRellevants(espaiId, legislatura);
  const principals = new Set(candidats.filter((v) => !v.signes).map((v) => `${v.sessioId ?? v.organNom}|${dataLocalIso(v.data)}`));
  const cua = ordenaCua(
    candidats
      .filter((v) => estratsPendents(v, ara))
      .map((v) => ({ ...v, organCodi: codiOrgan(v.organNom), provat: !!v.estratsAt || !!llegeixSyncInfo(v.syncInfo).estrats })),
    prioritaris
  ).sort((a, b) => Number(a.sessioId === null) - Number(b.sessioId === null));
  const diputats = await personesLegislatura(espaiId, legislatura);
  const grups = await prisma.parlamentGrup.findMany({ where: { espaiId, legislatura }, select: { codi: true, nom: true, sigles: true } });
  let processats = 0;
  let ambIntervencions = 0;
  let senseIndexar = 0;
  let intervencions = 0;
  let fallits = 0;
  let circuitObert = false;
  const t0 = Date.now();
  // Emissions en llengua de signes amb l'emissió principal desada: res a llegir (sense peticions)
  const signesAmbPrincipal = cua.filter((v) => v.signes && principals.has(`${v.sessioId ?? v.organNom}|${dataLocalIso(v.data)}`));
  if (signesAmbPrincipal.length) {
    await prisma.parlamentSessioVideo.updateMany({ where: { id: { in: signesAmbPrincipal.map((v) => v.id) } }, data: { estratsAt: ara } });
  }
  const perLlegir = cua.filter((v) => !signesAmbPrincipal.includes(v));
  await perCadaConcurrent(perLlegir, concurrenciaCanal("ext"), async (v) => {
    comprovaAbort(signal);
    processats++;
    try {
      log(`Canal: intervencions del vídeo ${v.videoId} (${v.organNom ?? "?"} ${dataLocalIso(v.data)})…`);
      const s = await obreCanal(`f?p=700:15:0:::15:P15_ID_VIDEO,P15_ID_AGRUPACIO:${v.videoId},${v.agrupacio}`, signal);
      const pag = parsePaginaVideoCanal(s.html);
      let items: ReturnType<typeof parseIntervencionsCanal> = [];
      if (pag.estratificat && (pag.numEstrats ?? 0) > 0 && s.regions.some((x) => x.staticId === "regio_estrats")) {
        items = parseIntervencionsCanal(await regioCanal(s, "regio_estrats", { P15_ESTRAT_LIMIT: "1000", P15_ESTRAT_OFFSET: "0", P15_ID_VIDEO: v.videoId }, signal));
        if (!items.length) throw new Error(`el Canal anuncia ${pag.numEstrats} intervencions però la llista és buida (format canviat?)`);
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
          data: {
            estratsAt: ara,
            urlHls: pag.urlVideo,
            urlAudio: pag.urlAudio,
            numEstrats: items.length || pag.numEstrats,
            puntsVideo: puntsVideo as unknown as Prisma.InputJsonValue,
            raw: rawAmb(v.raw, "pagina", pag),
            syncInfo: anotaFase(v.syncInfo, "estrats", { ok: true, font: items.length ? "CANAL" : "SENSE_INDEXAR" }, ara) as Prisma.InputJsonValue,
          },
        }),
      ]);
      intervencions += items.length;
      if (items.length) ambIntervencions++;
      else senseIndexar++;
    } catch (e) {
      if (signal?.aborted) throw e;
      fallits++;
      await prisma.parlamentSessioVideo
        .update({ where: { id: v.id }, data: { syncInfo: anotaFase(v.syncInfo, "estrats", { ok: false, error: missatge(e) }, ara) as Prisma.InputJsonValue } })
        .catch(() => null);
      registraFallada(r, `Canal (vídeo ${v.videoId})`, e, "CANAL");
      // El Canal no respon: la resta de la cua, a la propera execució
      if (e instanceof CircuitObertError) circuitObert = true;
    }
  }, () => circuitObert || processats >= pres.estrats || tempsEsgotat(ctx));
  const minuts = (Date.now() - t0) / 60_000;
  const salut = await salutCanal(espaiId, legislatura);
  r.pendents = salut.pendents ?? 0;
  r.detalls = {
    mode: ctx.mode ?? "INCREMENTAL",
    pagines,
    videos: llegits,
    reencaixats,
    cuaEstrats: cua.length,
    videosLlegits: processats,
    videosAmbIntervencions: ambIntervencions,
    videosSenseIndexar: senseIndexar,
    videosFallits: fallits,
    intervencions,
    videosPerMinut: minuts > 0 ? Math.round((processats / minuts) * 10) / 10 : null,
    pendents: r.pendents,
  };
  return r;
}

/** Diagnòstic de la font «canal»: cursors, vídeos sense torns pendents i cobertura. */
export async function salutCanal(espaiId: string, legislatura: string): Promise<SalutDades> {
  const ara = new Date();
  const [videos, cursors] = await Promise.all([
    prisma.parlamentSessioVideo.findMany({
      where: { espaiId },
      select: { sessioId: true, data: true, estratsAt: true, numEstrats: true, signes: true, syncInfo: true, _count: { select: { intervencions: true } } },
    }),
    cursorsFont(espaiId, FONT_CLAU_CANAL),
  ]);
  let ambSessio = 0;
  let ambTorns = 0;
  let principals = 0;
  let pendents = 0;
  let senseLlegir = 0;
  let senseIndexar = 0;
  let esgotats = 0;
  for (const v of videos) {
    if (v.sessioId) ambSessio++;
    if (v.signes) continue;
    principals++;
    if (v._count.intervencions > 0) ambTorns++;
    else if (esperaIndexCanal(v)) senseIndexar++;
    if (!v.estratsAt) senseLlegir++;
    if (faseEsgotada(llegeixSyncInfo(v.syncInfo).estrats)) esgotats++;
    else if (estratsPendents(v, ara)) pendents++;
  }
  const cursorsPendents = cursors.filter((c) => c.legislatura === legislatura && !c.complet).length;
  const avisos = cursors.filter((c) => c.error).map((c) => `${c.clau}: ${c.error!.slice(0, 160)}`);
  if (videos.length - ambSessio > 0) avisos.push(`${videos.length - ambSessio} vídeos sense sessió (òrgan o data sense sessió coneguda)`);
  if (senseIndexar) avisos.push(`${senseIndexar} vídeos que el Canal encara no ha partit en intervencions (es tornen a mirar cada 2-7 dies)`);
  if (esgotats) avisos.push(`${esgotats} vídeos han esgotat els reintents (es tornaran a provar amb «Recarrega l'històric»)`);
  return {
    historic: true,
    historicComplet: cursors.length > 0 && cursorsPendents === 0 && pendents === 0,
    pendents: cursorsPendents + pendents,
    cursors,
    cobertura: [
      { clau: "videosAmbSessio", etiqueta: "Vídeos enllaçats a una sessió", n: ambSessio, total: videos.length, percent: percentatge(ambSessio, videos.length) },
      { clau: "videosAmbIntervencions", etiqueta: "Vídeos (emissió principal) amb torns de paraula", n: ambTorns, total: principals, percent: percentatge(ambTorns, principals) },
      { clau: "videosSenseTorns", etiqueta: "Vídeos sense torns pendents de llegir", n: pendents, total: principals, percent: percentatge(pendents, principals) },
      { clau: "videosSenseLlegir", etiqueta: "Vídeos mai llegits", n: senseLlegir, total: principals, percent: percentatge(senseLlegir, principals) },
      { clau: "videosSenseIndexar", etiqueta: "Vídeos que el Canal encara no ha indexat", n: senseIndexar, total: principals, percent: percentatge(senseIndexar, principals) },
    ],
    avisos,
  };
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
  descripcio:
    "Històric complet de sessions de tots els òrgans (llista del SIAP, «Sessions tingudes» de la web i DSPC), acords, ordres del dia, transcripcions en brut, DSPC i el text de cada sessió partit per torns de paraula (Ple i comissions) amb els resultats de votació.",
  cadencia: "DIARIA",
  tempsMaxim: 40 * 60_000,
  tempsMaximHistoric: 3 * 3_600_000,
  historic: true,
  executa: executaSessions,
  salut: salutSessions,
};

export const FONT_CANAL: FontSync = {
  clau: "canal",
  titol: "Canal Parlament",
  descripcio: "Vídeos dels plens i les comissions de tota la legislatura enllaçats a cada sessió, amb les intervencions i el minut on comencen.",
  cadencia: "DIARIA",
  tempsMaxim: 25 * 60_000,
  tempsMaximHistoric: 2 * 3_600_000,
  historic: true,
  executa: executaCanal,
  salut: salutCanal,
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
