/**
 * Font de sincronització «composicio»: grups parlamentaris i diputats des de
 * parlament.cat. NOMÉS servidor.
 *
 * Mateix recorregut que scripts/parlament-composicio.py (port a
 * lib/parlament-composicio-web.ts) i mateix desament que la importació manual
 * (parseComposicioJson + importarComposicio, upsert per codi extern).
 *
 * Per no fer ~150 peticions cada dia, les fitxes individuals (filiació, càrrecs,
 * contacte, biografia) es descarreguen per torns: cada dia la setena part dels
 * diputats (per codi) més els nous; la resta conserva les dades desades i
 * s'actualitza amb el que diuen les pàgines de grup (grup i càrrec al grup).
 */

import { prisma } from "./prisma";
import { siapFetch } from "./parlament-siap";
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

export async function executaComposicio(ctx: ContextSync, opts: { totesLesFitxes?: boolean } = {}): Promise<ResultatSync> {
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
  for (const g of index) {
    log(`Grup ${g.sigles ?? g.codi}…`);
    const info = parseGrup(await getHtml(urlGrup(g.codi, legislatura), signal));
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

export const FONT_COMPOSICIO: FontSync = {
  clau: "composicio",
  titol: "Composició",
  descripcio: "Grups parlamentaris i diputats (pàgines de composició de parlament.cat). Les fitxes individuals s'actualitzen per torns setmanals.",
  cadencia: "DIARIA",
  tempsMaxim: 20 * 60_000,
  executa: (ctx) => executaComposicio(ctx),
};
