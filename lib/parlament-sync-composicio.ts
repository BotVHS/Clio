/**
 * Font de sincronització «composicio»: grups parlamentaris i diputats. NOMÉS servidor.
 *
 * Font principal: l'API JSON del Parlament (`/api/siap/v1`: parlamentaris,
 * entitats, càrrecs, composicions i tipus d'expedient; 5 peticions). Desa els
 * catàlegs globals i l'historial complet de pertinences (lib/parlament-siap-api.ts)
 * i en munta els grups i diputats de la legislatura (grup de cada diputat amb
 * dates i càrrecs, altes i baixes, substitucions) amb el mateix desament que la
 * importació manual (parseComposicioJson + importarComposicio).
 *
 * L'API no porta foto, contacte, xarxes, partit ni biografia: es continuen
 * llegint de les fitxes HTML individuals, per torns (cada dia la setena part
 * dels diputats per codi, més els nous); la resta conserva les dades desades.
 *
 * Si l'API falla o retorna dades incompletes, es fa el recorregut antic per les
 * pàgines HTML (executaComposicioWeb, port de scripts/parlament-composicio.py).
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { concurrenciaCanal, siapFetch } from "./parlament-siap";
import { perCadaConcurrent } from "./parlament-pool-core";
import { parseComposicioJson } from "./parlament-composicio";
import { importarComposicio } from "./parlament-composicio-server";
import {
  URL_GRUPS,
  URL_PLE,
  decodeHtml,
  diputatV1,
  grupV1,
  parseFitxa,
  parseGrup,
  parseGrupsIndex,
  parsePle,
  splitNom,
  splitTractament,
  urlFitxa,
  urlGrup,
  type DiputatV1,
  type GrupV1,
  type MembreGrup,
} from "./parlament-composicio-web";
import { afegeixError, resultatBuit, type ContextSync, type FontSync, type ResultatSync } from "./parlament-sync-tipus";
import { aprenCodisSiap, sincronitzaCatalegs } from "./parlament-siap-api";
import { composicioDesDeApi } from "./parlament-siap-api-core";

async function getHtml(url: string, signal?: AbortSignal): Promise<string> {
  const res = await siapFetch(url, { signal, headers: { Accept: "text/html" } });
  return decodeHtml(new Uint8Array(await res.arrayBuffer()), res.headers.get("content-type"));
}

/** Torn diari d'un diputat (0-6) segons el codi. */
export function tornFitxa(codi: string): number {
  let h = 0;
  for (const c of codi) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 7;
}

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

type CarrecJson = { organ?: string | null; carrec?: string; desde?: string | null; fins?: string | null };

/**
 * Recorregut antic per les pàgines HTML (grups, Ple i fitxes). Només com a
 * alternativa si l'API JSON del Parlament no respon o retorna dades incompletes.
 */
export async function executaComposicioWeb(ctx: ContextSync, opts: { totesLesFitxes?: boolean } = {}): Promise<ResultatSync> {
  const r = resultatBuit();
  const { signal, log, legislatura } = ctx;
  const espai = await prisma.espaiParlamentari.findUniqueOrThrow({
    where: { id: ctx.espaiId },
    select: { id: true, legislatura: true, grupPropi: true },
  });

  log("Llista de grups…");
  const index = parseGrupsIndex(await getHtml(URL_GRUPS, signal), legislatura);
  if (index.length === 0) throw new Error(`No s'ha trobat cap grup de la legislatura ${legislatura} a parlament.cat (format canviat?)`);

  const grups: GrupV1[] = [];
  const membres = new Map<string, { grupCodi: string; membre: MembreGrup }>();
  /** Registre font (raw.web) de grups i diputats */
  const rawWeb = new Map<string, unknown>();
  const rawGrups = new Map<string, unknown>();
  for (const g of index) {
    log(`Grup ${g.sigles ?? g.codi}…`);
    const info = parseGrup(await getHtml(urlGrup(g.codi, legislatura), signal));
    rawGrups.set(g.codi, { index: g, pagina: info });
    grups.push(grupV1(g, info, legislatura));
    for (const m of info.membres) {
      if (membres.has(m.codi)) {
        afegeixError(r, `El diputat ${m.codi} apareix a més d'un grup (${membres.get(m.codi)!.grupCodi} i ${g.codi})`);
        continue;
      }
      membres.set(m.codi, { grupCodi: g.codi, membre: m });
    }
  }

  log("Composició del Ple (contrast)…");
  const ple = parsePle(await getHtml(URL_PLE, signal));
  for (const [codi, nomTractament] of Array.from(ple)) {
    if (!membres.has(codi)) {
      const { tractament, nom } = splitTractament(nomTractament);
      membres.set(codi, { grupCodi: "", membre: { codi, nomComplet: nom, tractament, carrecGrup: null, foto: null } });
    }
  }

  const desats = new Map(
    (
      await prisma.parlamentDiputat.findMany({
        where: { espaiId: espai.id, legislatura },
        select: {
          codi: true, nom: true, cognoms: true, nomComplet: true, circumscripcio: true, partit: true, carrecs: true,
          dataAlta: true, email: true, web: true, xarxes: true, foto: true, biografia: true,
        },
      })
    ).map((d) => [d.codi, d])
  );

  const torn = new Date().getUTCDay();
  const diputats: DiputatV1[] = [];
  let fitxes = 0;
  for (const [codi, { grupCodi, membre }] of Array.from(membres)) {
    const desat = desats.get(codi);
    const cal = opts.totesLesFitxes || !desat || tornFitxa(codi) === torn % 7;
    if (cal) {
      try {
        const fx = parseFitxa(await getHtml(urlFitxa(codi), signal), codi);
        rawWeb.set(codi, { fitxa: fx, membreGrup: membre });
        fitxes++;
        if (fitxes % 20 === 0) log(`  ${fitxes} fitxes…`);
        diputats.push(diputatV1(codi, grupCodi || null, membre, fx));
        continue;
      } catch (e) {
        if (signal?.aborted) throw e;
        afegeixError(r, `Fitxa del diputat ${codi}: ${e instanceof Error ? e.message : String(e)}`);
        if (!desat) {
          const { nom, cognoms } = splitNom(membre.nomComplet);
          diputats.push({
            codi, nom, cognoms, nomComplet: membre.nomComplet, grupCodi: grupCodi || null, circumscripcio: null, partit: null,
            carrecGrup: membre.carrecGrup, carrecs: [], dataAlta: null, dataBaixa: null, email: null, web: null, xarxes: {},
            foto: membre.foto, biografia: null, url: urlFitxa(codi),
          });
          continue;
        }
      }
    }
    // Dades desades + el que diu la pàgina del grup
    const d = desat!;
    diputats.push({
      codi,
      nom: d.nom ?? splitNom(d.nomComplet).nom,
      cognoms: d.cognoms ?? splitNom(d.nomComplet).cognoms,
      nomComplet: d.nomComplet,
      grupCodi: grupCodi || null,
      circumscripcio: d.circumscripcio,
      partit: d.partit,
      carrecGrup: membre.carrecGrup,
      carrecs: Array.isArray(d.carrecs)
        ? (d.carrecs as CarrecJson[]).filter((c) => c && c.carrec).map((c) => ({ organ: c.organ ?? "", carrec: c.carrec as string, desde: c.desde ?? null, fins: c.fins ?? null }))
        : [],
      dataAlta: dia(d.dataAlta),
      dataBaixa: null,
      email: d.email,
      web: d.web,
      xarxes: (d.xarxes && typeof d.xarxes === "object" && !Array.isArray(d.xarxes) ? d.xarxes : {}) as Record<string, string>,
      foto: membre.foto ?? d.foto,
      biografia: d.biografia,
      url: urlFitxa(codi),
    });
  }

  const parsed = parseComposicioJson({ versio: 1, legislatura: Number(legislatura), font: "parlament.cat", generatAt: new Date().toISOString(), grups, diputats });
  for (const e of parsed.errors) afegeixError(r, e);
  // Només es donen de baixa els que falten si la llista és completa (evita baixes massives per un error de lectura)
  const completa = diputats.length >= 100 && index.length >= 2;
  const resum = await importarComposicio(espai, parsed, { marcarBaixes: completa });
  try {
    const ara = new Date().toISOString();
    for (const g of await prisma.parlamentGrup.findMany({ where: { espaiId: espai.id, legislatura, codi: { in: Array.from(rawGrups.keys()) } }, select: { id: true, codi: true, raw: true } })) {
      await prisma.parlamentGrup.update({ where: { id: g.id }, data: { raw: JSON.parse(JSON.stringify({ ...objecte(g.raw), web: { ...objecte(rawGrups.get(g.codi)), llegitAt: ara } })) } });
    }
    for (const d of await prisma.parlamentDiputat.findMany({ where: { espaiId: espai.id, legislatura, codi: { in: Array.from(rawWeb.keys()) } }, select: { id: true, codi: true, raw: true } })) {
      const w = objecte(rawWeb.get(d.codi));
      await prisma.parlamentDiputat.update({ where: { id: d.id }, data: { raw: JSON.parse(JSON.stringify({ ...objecte(d.raw), fitxa: { ...objecte(w.fitxa), llegitAt: ara }, web: { membreGrup: w.membreGrup ?? null } })) } });
    }
  } catch (e) {
    afegeixError(r, `Registre font (raw): ${e instanceof Error ? e.message : String(e)}`);
  }
  for (const e of resum.errors.filter((x) => !parsed.errors.includes(x))) afegeixError(r, e);
  r.creats = resum.grupsCreats + resum.diputatsCreats;
  r.actualitzats = resum.grupsActualitzats + resum.diputatsActualitzats;
  r.detalls = {
    grups: grups.length,
    diputats: diputats.length,
    fitxesDescarregades: fitxes,
    baixes: resum.diputatsDonatsDeBaixa,
    avisos: resum.avisos.slice(0, 10),
  };
  log(`Composició: ${grups.length} grups, ${diputats.length} diputats (${fitxes} fitxes descarregades, ${resum.diputatsDonatsDeBaixa} baixes)`);
  return r;
}

const objecte = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/**
 * Registre font complet (raw) dels grups i diputats: el registre de l'API
 * (persona o entitat i totes les pertinences de la legislatura) i, per als
 * diputats, la darrera fitxa HTML llegida (es conserva la de l'execució anterior
 * si aquest cop no s'ha consultat).
 */
async function desaRawComposicio(
  espaiId: string,
  legislatura: string,
  api: Awaited<ReturnType<typeof sincronitzaCatalegs>>,
  fitxesRaw: Map<string, unknown>
): Promise<void> {
  const leg = Number(legislatura);
  const perPersona = new Map<string, unknown[]>();
  const perEntitat = new Map<string, number>();
  for (const c of api.composicions) {
    if (c.legislatura !== leg) continue;
    const l = perPersona.get(c.personaCodi) ?? [];
    l.push(c.raw);
    perPersona.set(c.personaCodi, l);
    perEntitat.set(c.entitatCodi, (perEntitat.get(c.entitatCodi) ?? 0) + 1);
  }
  const ara = new Date().toISOString();
  const [grups, diputats] = await Promise.all([
    prisma.parlamentGrup.findMany({ where: { espaiId, legislatura }, select: { id: true, codi: true, raw: true } }),
    prisma.parlamentDiputat.findMany({ where: { espaiId, legislatura }, select: { id: true, codi: true, raw: true } }),
  ]);
  for (const g of grups) {
    const e = api.cat.entitats.get(g.codi);
    if (!e) continue;
    const raw = { ...objecte(g.raw), api: { entitat: e.raw ?? e, pertinences: perEntitat.get(g.codi) ?? 0, llegitAt: ara } };
    await prisma.parlamentGrup.update({ where: { id: g.id }, data: { raw: raw as Prisma.InputJsonValue } });
  }
  for (const d of diputats) {
    const p = api.cat.parlamentaris.get(d.codi);
    const prev = objecte(d.raw);
    const fitxa = fitxesRaw.get(d.codi);
    const raw = {
      ...prev,
      ...(p && { api: { parlamentari: p.raw ?? p, pertinences: perPersona.get(d.codi) ?? [], llegitAt: ara } }),
      ...(fitxa !== undefined && { fitxa: { ...objecte(fitxa), llegitAt: ara } }),
    };
    await prisma.parlamentDiputat.update({ where: { id: d.id }, data: { raw: JSON.parse(JSON.stringify(raw)) as Prisma.InputJsonValue } });
  }
}

/** Composició des de l'API JSON (principal) amb les dades personals de les fitxes HTML. */
export async function executaComposicio(ctx: ContextSync, opts: { totesLesFitxes?: boolean } = {}): Promise<ResultatSync> {
  const r = resultatBuit();
  const { signal, log, legislatura } = ctx;
  let api: Awaited<ReturnType<typeof sincronitzaCatalegs>>;
  let comp: ReturnType<typeof composicioDesDeApi>;
  try {
    api = await sincronitzaCatalegs(ctx, r);
    comp = composicioDesDeApi(api.composicions, api.cat, Number(legislatura));
    if (comp.diputats.filter((d) => !d.dataBaixa).length < 100 || comp.grups.length < 2) {
      throw new Error(`l'API només dona ${comp.diputats.length} diputats i ${comp.grups.length} grups per a la legislatura ${legislatura}`);
    }
  } catch (e) {
    if (signal?.aborted) throw e;
    afegeixError(r, `API del Parlament no disponible (${e instanceof Error ? e.message : String(e)}): es llegeixen les pàgines HTML`);
    log("API no disponible: recorregut per les pàgines HTML…");
    const web = await executaComposicioWeb(ctx, opts);
    return { ...web, errors: [...r.errors, ...web.errors].slice(0, 50), detalls: { ...web.detalls, font: "html" } };
  }

  const espai = await prisma.espaiParlamentari.findUniqueOrThrow({ where: { id: ctx.espaiId }, select: { id: true, legislatura: true, grupPropi: true } });
  const desats = new Map(
    (
      await prisma.parlamentDiputat.findMany({
        where: { espaiId: espai.id, legislatura },
        select: { codi: true, partit: true, dataAlta: true, email: true, web: true, xarxes: true, foto: true, biografia: true, circumscripcio: true },
      })
    ).map((d) => [d.codi, d])
  );

  const torn = new Date().getUTCDay();
  let fitxes = 0;
  const diputats: Array<Record<string, unknown>> = [];
  /** Fitxa HTML completa de cada diputat llegit en aquesta execució (es desa a raw.fitxa) */
  const fitxesRaw = new Map<string, unknown>();
  // Els que ja han plegat no es tornen a consultar (la fitxa no canvia)
  const calFitxa = (d: (typeof comp.diputats)[number]) => opts.totesLesFitxes || !desats.get(d.codi) || (!d.dataBaixa && tornFitxa(d.codi) === torn % 7);
  // Les fitxes es descarreguen en paral·lel (pool de lib/parlament-siap.ts); després es processen en ordre
  const fitxesLlegides = new Map<string, ReturnType<typeof parseFitxa> | Error>();
  await perCadaConcurrent(comp.diputats.filter(calFitxa), concurrenciaCanal("web"), async (d) => {
    try {
      fitxesLlegides.set(d.codi, parseFitxa(await getHtml(urlFitxa(d.codi), signal), d.codi));
    } catch (e) {
      if (signal?.aborted) throw e;
      fitxesLlegides.set(d.codi, e instanceof Error ? e : new Error(String(e)));
    }
  });
  for (const d of comp.diputats) {
    const desat = desats.get(d.codi);
    const cal = calFitxa(d);
    let extra: { partit: string | null; email: string | null; web: string | null; xarxes: Record<string, string>; foto: string | null; biografia: string | null; circumscripcio: string | null } | null = null;
    if (cal) {
      try {
        const fx = fitxesLlegides.get(d.codi);
        if (!fx) throw new Error("fitxa no llegida");
        if (fx instanceof Error) throw fx;
        fitxes++;
        fitxesRaw.set(d.codi, fx);
        if (fitxes % 20 === 0) log(`  ${fitxes} fitxes…`);
        extra = { partit: fx.partit ?? fx.llistaElectoral, email: fx.email, web: fx.web, xarxes: fx.xarxes, foto: fx.foto, biografia: fx.biografia, circumscripcio: fx.circumscripcio };
      } catch (e) {
        if (signal?.aborted) throw e;
        afegeixError(r, `Fitxa del diputat ${d.codi}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (!extra && desat) {
      extra = {
        partit: desat.partit, email: desat.email, web: desat.web, foto: desat.foto, biografia: desat.biografia, circumscripcio: desat.circumscripcio,
        xarxes: (desat.xarxes && typeof desat.xarxes === "object" && !Array.isArray(desat.xarxes) ? desat.xarxes : {}) as Record<string, string>,
      };
    }
    diputats.push({
      codi: d.codi,
      nom: d.nom ?? splitNom(d.nomComplet).nom,
      cognoms: d.cognoms ?? splitNom(d.nomComplet).cognoms,
      nomComplet: d.nomComplet,
      grupCodi: d.grupCodi,
      circumscripcio: d.circumscripcio ?? extra?.circumscripcio ?? null,
      partit: extra?.partit ?? null,
      carrecGrup: d.carrecGrup,
      carrecs: d.carrecs,
      dataAlta: d.dataAlta ?? dia(desat?.dataAlta ?? null),
      dataBaixa: d.dataBaixa,
      email: extra?.email ?? null,
      web: extra?.web ?? null,
      xarxes: extra?.xarxes ?? {},
      foto: extra?.foto ?? null,
      biografia: extra?.biografia ?? null,
      url: d.url,
    });
  }

  const parsed = parseComposicioJson({ versio: 1, legislatura: Number(legislatura), font: "parlament.cat/api/siap", generatAt: new Date().toISOString(), grups: comp.grups, diputats });
  for (const e of parsed.errors) afegeixError(r, e);
  // L'API ja porta les baixes amb data; els que no hi surten (cas estrany) també es donen de baixa
  const resum = await importarComposicio(espai, parsed, { marcarBaixes: true });
  for (const e of resum.errors.filter((x) => !parsed.errors.includes(x))) afegeixError(r, e);
  try {
    await desaRawComposicio(espai.id, legislatura, api, fitxesRaw);
  } catch (e) {
    afegeixError(r, `Registre font (raw) de grups i diputats: ${e instanceof Error ? e.message : String(e)}`);
  }
  try {
    const codis = await aprenCodisSiap();
    api.detalls.codisApresos = codis;
  } catch (e) {
    afegeixError(r, `Diccionari de codis: ${e instanceof Error ? e.message : String(e)}`);
  }
  r.creats = resum.grupsCreats + resum.diputatsCreats;
  r.actualitzats = resum.grupsActualitzats + resum.diputatsActualitzats;
  const actius = comp.diputats.filter((d) => !d.dataBaixa).length;
  r.detalls = {
    font: "api",
    grups: comp.grups.length,
    diputats: comp.diputats.length,
    diputatsActius: actius,
    fitxesDescarregades: fitxes,
    baixes: resum.diputatsDonatsDeBaixa,
    ...api.detalls,
    avisos: resum.avisos.slice(0, 10),
  };
  log(`Composició (API): ${comp.grups.length} grups, ${actius} diputats actius de ${comp.diputats.length} (${fitxes} fitxes descarregades)`);
  return r;
}

export const FONT_COMPOSICIO: FontSync = {
  clau: "composicio",
  titol: "Composició",
  descripcio:
    "Grups parlamentaris, diputats i historial complet de pertinences (grups, comissions, ponències, Mesa…) amb dates i càrrecs, des de l'API JSON del Parlament, més els catàlegs de persones, òrgans, càrrecs i tipologies. Foto, contacte i biografia de les fitxes web, per torns setmanals.",
  cadencia: "DIARIA",
  tempsMaxim: 25 * 60_000,
  executa: (ctx) => executaComposicio(ctx),
};
