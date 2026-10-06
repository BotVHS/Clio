/**
 * Indexació del cercador del Parlament (fragments + embeddings + Meilisearch). NOMÉS servidor.
 *
 * Flux per espai (font de sincronització "cerca-index", lib/parlament-sync.ts:
 * bloqueig, historial, cancel·lació i programació horària després de la resta de fonts):
 *  1. Per a cada tipus d'origen (iniciatives, documents, sessions, vídeos,
 *     intervencions del Govern, diputats, grups, òrgans) es llegeixen els ids i
 *     la data de darrer canvi; només es reconstrueixen els fragments dels
 *     objectes canviats des de la darrera indexació correcta (o tots amb
 *     «Reindexar tot») i s'esborren els dels objectes desapareguts.
 *  2. Pla incremental (lib/parlament-cerca-pla.ts): fragments iguals no es
 *     toquen; si només canvien les metadades, es reutilitza l'embedding; si
 *     canvia el text (o el model), es torna a calcular (lib/embeddings.ts).
 *  3. Els fragments desats es pugen a Meilisearch (`parlament_chunks`, amb
 *     `_vectors` userProvided) i es marquen com a indexats (`hashIndexat`).
 *  4. Repesca: fragments sense embedding (proveïdor caigut) o sense pujar
 *     (Meilisearch caigut) es completen a la propera execució.
 * Progrés en memòria per a la barra de Configuració (`progresIndex`).
 */

import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { generateEmbedding, getEmbeddingProvider } from "./embeddings";
import { tipologiaDeTram } from "./parlament-siap-core";
import { aDocumentIndex, textEmbedding, type ChunkNou } from "./parlament-cerca-core";
import { planificaChunks, type ChunkExistent } from "./parlament-cerca-pla";
import {
  chunksDiputat,
  chunksDocument,
  chunksGrup,
  chunksIniciativa,
  chunksIntervencioGovern,
  chunksOrgan,
  chunksSessio,
  chunksTorns,
  chunksTranscripcioIa,
  chunksVideo,
  chunksAnalisi,
  type ContextDocument,
} from "./parlament-cerca-construccio";
import { validarContingut, type AnalisiSessio } from "./parlament-plens-ia";
import { llegeixAtribucio, llegeixCorreccions, nomParlantIa, tornsPerVisor } from "./parlament-transcripcio-ia-core";
import { entradaTranscripcio } from "./parlament-transcripcio-revisio-core";
import { configuraIndex, esborraDocuments, esborraEspai, meiliDisponible, oblidaConfiguracio, pujaDocuments } from "./parlament-cerca-meili";
import { resultatBuit, afegeixError, type ContextSync, type FontSync, type ResultatSync } from "./parlament-sync-tipus";

export const CLAU_FONT_INDEX = "cerca-index";

// ─── Progrés (en memòria) ────────────────────────────────────────────────────

export interface ProgresIndex {
  enCurs: boolean;
  fase: string;
  fet: number;
  total: number;
  fragmentsDesats: number;
  embeddingsNous: number;
  embeddingsReutilitzats: number;
  esborrats: number;
  pujats: number;
  errorsEmbedding: number;
  inici: string;
  fi: string | null;
  missatge: string | null;
  model: string;
  totalment: boolean;
}

const progressos = new Map<string, ProgresIndex>();
const reindexacioTotal = new Set<string>();

export function progresIndex(espaiId: string): ProgresIndex | null {
  return progressos.get(espaiId) ?? null;
}

/** La propera execució de l'índex d'aquest espai ho refarà tot (embeddings inclosos). */
export function demanaReindexacioTotal(espaiId: string): void {
  reindexacioTotal.add(espaiId);
}

// ─── Embeddings ──────────────────────────────────────────────────────────────

class Embedder {
  model = getEmbeddingProvider().model;
  fallades = 0;
  desactivat = process.env.PARLAMENT_CERCA_SENSE_EMBEDDINGS === "1";
  dimensions: number | null = null;

  async vector(titol: string, text: string): Promise<number[] | null> {
    if (this.desactivat) return null;
    try {
      const v = await generateEmbedding(textEmbedding(titol, text));
      if (!Array.isArray(v) || !v.length) throw new Error("Embedding buit");
      this.fallades = 0;
      this.dimensions ??= v.length;
      return v;
    } catch (err) {
      // Proveïdor caigut: no insistim fragment rere fragment
      if (++this.fallades >= 3) {
        this.desactivat = true;
        logger.warn({ err: String(err) }, "[parlament-cerca] Embeddings desactivats per a aquesta execució");
      }
      return null;
    }
  }
}

// ─── Fonts d'origen ──────────────────────────────────────────────────────────

interface FontOrigen {
  prefix: string;
  /** Ids i data de darrer canvi dels objectes actuals de l'espai */
  ids(espaiId: string): Promise<Array<{ id: string; at: Date }>>;
  /** Fragments dels objectes indicats (per id d'objecte) */
  construeix(espaiId: string, ids: string[]): Promise<Map<string, ChunkNou[]>>;
}

function agrupa(ids: string[], llista: Array<[string, ChunkNou[]]>): Map<string, ChunkNou[]> {
  const m = new Map<string, ChunkNou[]>(ids.map((id) => [id, []]));
  for (const [id, cs] of llista) m.set(id, [...(m.get(id) ?? []), ...cs]);
  return m;
}

const tip = (t: string) => tipologiaDeTram(t) || null;

async function maxPerSessio(rows: Array<{ sessioId: string; _max: { updatedAt?: Date | null; createdAt?: Date | null } }>): Promise<Map<string, Date>> {
  const m = new Map<string, Date>();
  for (const r of rows) {
    const d = r._max.updatedAt ?? r._max.createdAt;
    if (d) m.set(r.sessioId, d);
  }
  return m;
}

const FONTS_ORIGEN: FontOrigen[] = [
  {
    prefix: "iniciativa",
    async ids(espaiId) {
      const rows = await prisma.parlamentIniciativa.findMany({ where: { espaiId }, select: { id: true, updatedAt: true } });
      return rows.map((r) => ({ id: r.id, at: r.updatedAt }));
    },
    async construeix(espaiId, ids) {
      const rows = await prisma.parlamentIniciativa.findMany({
        where: { espaiId, id: { in: ids } },
        select: {
          id: true, legislatura: true, numTram: true, tipologia: true, tipologiaNom: true, titol: true, titolDefinitiu: true, numDefinitiu: true,
          dataObertura: true, proponents: true, proponentsGrups: true, proponentsDiputats: true, organ: true, organNom: true, situacio: true,
          cloenda: true, procediment: true, estat: true, descriptors: true, url: true,
          tramits: { select: { id: true, ordre: true, data: true, descripcio: true, observacions: true, organ: true, publicacio: true } },
        },
      });
      // Vídeos del Canal per iniciativa (si el model existeix en aquesta versió)
      const videos = new Map<string, Array<{ titol: string; descripcio: string | null; data: Date | null; iniciSeg: number | null; urlHls: string | null; videoId: string }>>();
      const model = (prisma as unknown as Record<string, { findMany?: (a: unknown) => Promise<unknown[]> }>).parlamentIniciativaVideo;
      if (model?.findMany) {
        const vs = (await model.findMany({ where: { iniciativaId: { in: ids } }, select: { iniciativaId: true, titol: true, descripcio: true, data: true, iniciSeg: true, urlHls: true, videoId: true } }).catch(() => [])) as Array<{ iniciativaId: string; titol: string; descripcio: string | null; data: Date | null; iniciSeg: number | null; urlHls: string | null; videoId: string }>;
        for (const v of vs) videos.set(v.iniciativaId, [...(videos.get(v.iniciativaId) ?? []), v]);
      }
      return agrupa(
        ids,
        rows.map((r) => {
          const cs = chunksIniciativa(r);
          const b = cs[0];
          for (const v of videos.get(r.id) ?? []) {
            if (!b) break;
            cs.push({ ...b, tipus: "VIDEO", titol: `Vídeo · ${v.titol}`.slice(0, 500), text: [v.titol, v.descripcio].filter(Boolean).join("\n"), data: v.data ?? b.data, url: v.urlHls, meta: { ...(b.meta ?? {}), videoId: v.videoId, segons: v.iniciSeg } });
          }
          return [r.id, cs];
        })
      );
    },
  },
  {
    prefix: "document",
    async ids(espaiId) {
      const rows = await prisma.parlamentDocument.findMany({ where: { espaiId, estat: "OK" }, select: { id: true, updatedAt: true } });
      return rows.map((r) => ({ id: r.id, at: r.updatedAt }));
    },
    async construeix(espaiId, ids) {
      const docs = await prisma.parlamentDocument.findMany({
        where: { espaiId, id: { in: ids } },
        select: { id: true, tipus: true, serie: true, numero: true, titol: true, data: true, url: true, legislatura: true, textPagines: true, refs: true },
      });
      const refs = docs.flatMap((d) => (Array.isArray(d.refs) ? (d.refs as Array<{ tipus?: string; id?: string; numTram?: string }>) : []));
      const iniIds = refs.filter((r) => r.tipus === "iniciativa" && r.id).map((r) => r.id!);
      const trams = refs.filter((r) => r.numTram).map((r) => r.numTram!);
      const puntIds = refs.filter((r) => r.tipus === "punt" && r.id).map((r) => r.id!);
      const [inis, punts] = await Promise.all([
        prisma.parlamentIniciativa.findMany({ where: { espaiId, OR: [{ id: { in: iniIds } }, { numTram: { in: trams } }] }, select: { id: true, numTram: true, organ: true, tipologia: true } }),
        prisma.parlamentPuntOrdre.findMany({ where: { id: { in: puntIds } }, select: { id: true, sessioId: true } }),
      ]);
      const sesIds = [...refs.filter((r) => r.tipus === "sessio" && r.id).map((r) => r.id!), ...punts.map((p) => p.sessioId)];
      const sessions = await prisma.parlamentSessio.findMany({ where: { espaiId, id: { in: sesIds } }, select: { id: true, organCodi: true, organ: { select: { tipus: true } } } });
      const ctx: ContextDocument = {
        iniciatives: new Map(inis.map((i) => [i.id, i])),
        perTram: new Map(inis.map((i) => [i.numTram, i])),
        sessions: new Map(sessions.map((s) => [s.id, { id: s.id, organCodi: s.organCodi, organTipus: s.organ?.tipus ?? null }])),
        puntSessio: new Map(punts.map((p) => [p.id, p.sessioId])),
      };
      return agrupa(ids, docs.map((d) => [d.id, chunksDocument(d, ctx)]));
    },
  },
  {
    prefix: "sessio",
    async ids(espaiId) {
      const [ses, punts, acords, torns] = await Promise.all([
        prisma.parlamentSessio.findMany({ where: { espaiId }, select: { id: true, updatedAt: true } }),
        prisma.parlamentPuntOrdre.groupBy({ by: ["sessioId"], where: { sessio: { espaiId } }, _max: { updatedAt: true } }),
        prisma.parlamentAcordSessio.groupBy({ by: ["sessioId"], where: { sessio: { espaiId } }, _max: { updatedAt: true } }),
        prisma.parlamentTornTranscripcio.groupBy({ by: ["sessioId"], where: { sessio: { espaiId } }, _max: { createdAt: true } }),
      ]);
      const maps = await Promise.all([maxPerSessio(punts), maxPerSessio(acords), maxPerSessio(torns)]);
      return ses.map((s) => {
        let at = s.updatedAt;
        for (const m of maps) {
          const d = m.get(s.id);
          if (d && d > at) at = d;
        }
        return { id: s.id, at };
      });
    },
    async construeix(espaiId, ids) {
      const rows = await prisma.parlamentSessio.findMany({
        where: { espaiId, id: { in: ids } },
        select: {
          id: true, legislatura: true, organCodi: true, organNom: true, numSessio: true, data: true, hora: true, caracter: true, lloc: true, estat: true,
          organ: { select: { tipus: true } },
          punts: { select: { id: true, ordre: true, titol: true, numTrams: true, proponents: true, tramit: true, nota: true } },
          acords: { select: { id: true, ordre: true, titol: true, numTram: true, text: true, resultat: true } },
          torns: { select: { id: true, ordre: true, orador: true, nom: true, carrec: true, diputatCodi: true, text: true, pagina: true, font: true, document: true }, orderBy: { ordre: "asc" } },
        },
      });
      const codis = Array.from(new Set(rows.flatMap((r) => r.torns.map((t) => t.diputatCodi).filter((x): x is string => !!x))));
      const dips = codis.length
        ? await prisma.parlamentDiputat.findMany({ where: { espaiId, codi: { in: codis } }, select: { codi: true, legislatura: true, grup: { select: { codi: true, sigles: true, nom: true } } } })
        : [];
      const grupDe = (leg: string) => (codi: string) => {
        const d = dips.find((x) => x.codi === codi && x.legislatura === leg) ?? dips.find((x) => x.codi === codi);
        return d?.grup ? { codi: d.grup.codi, nom: d.grup.sigles ?? d.grup.nom } : null;
      };
      return agrupa(
        ids,
        rows.map((r) => {
          const s = { ...r, organTipus: r.organ?.tipus ?? null, estat: String(r.estat) };
          return [r.id, [...chunksSessio(s, tip), ...chunksTorns(s, r.torns, grupDe(r.legislatura))]];
        })
      );
    },
  },
  {
    prefix: "video",
    async ids(espaiId) {
      const [vs, ints] = await Promise.all([
        prisma.parlamentSessioVideo.findMany({ where: { espaiId }, select: { id: true, updatedAt: true } }),
        prisma.parlamentIntervencioVideo.groupBy({ by: ["videoId"], where: { video: { espaiId } }, _max: { createdAt: true } }),
      ]);
      const m = new Map(ints.map((i) => [i.videoId, i._max.createdAt]));
      return vs.map((v) => {
        const d = m.get(v.id);
        return { id: v.id, at: d && d > v.updatedAt ? d : v.updatedAt };
      });
    },
    async construeix(espaiId, ids) {
      const rows = await prisma.parlamentSessioVideo.findMany({
        where: { espaiId, id: { in: ids } },
        select: {
          id: true, videoId: true, titol: true, descripcio: true, organNom: true, data: true, duradaSeg: true, urlHls: true, puntsVideo: true,
          sessio: { select: { id: true, legislatura: true, organCodi: true, organ: { select: { tipus: true } } } },
          intervencions: { select: { id: true, ordre: true, offsetSeg: true, tipus: true, orador: true, grup: true, diputatCodi: true, grupCodi: true, inici: true } },
        },
      });
      return agrupa(
        ids,
        rows.map((v) => [v.id, chunksVideo({ ...v, sessio: v.sessio ? { id: v.sessio.id, legislatura: v.sessio.legislatura, organCodi: v.sessio.organCodi, organTipus: v.sessio.organ?.tipus ?? null } : null })])
      );
    },
  },
  {
    // Transcripció pròpia (WhisperX i, si s'ha aplicat, la revisió amb Qwen) de tots els vídeos que en tenen:
    // font principal del cercador (lib/parlament-transcripcio-ia.ts, lib/parlament-transcripcio-revisio.ts).
    // Incremental: es reconstrueix quan canvia la fila (transcripció, atribució, correccions o revisió).
    prefix: "videoia",
    async ids(espaiId) {
      const rows = await prisma.parlamentTranscripcioIa.findMany({ where: { espaiId, estat: "COMPLETAT" }, select: { id: true, updatedAt: true } });
      return rows.map((r) => ({ id: r.id, at: r.updatedAt }));
    },
    async construeix(espaiId, ids) {
      const rows = await prisma.parlamentTranscripcioIa.findMany({
        where: { espaiId, id: { in: ids }, estat: "COMPLETAT" },
        select: {
          id: true, transcripcio: true, atribucio: true, parlantsManual: true, revisio: true,
          video: { select: { videoId: true, titol: true, organNom: true, data: true, urlHls: true, sessio: { select: { id: true, legislatura: true, organCodi: true, organ: { select: { tipus: true } } } } } },
        },
      });
      const noms = new Map(
        (await prisma.parlamentDiputat.findMany({ where: { espaiId }, select: { codi: true, nomComplet: true } })).map((d) => [d.codi, d.nomComplet])
      );
      return agrupa(
        ids,
        rows.map((r) => {
          const e = entradaTranscripcio({ transcripcio: r.transcripcio, atribucio: llegeixAtribucio(r.atribucio), revisio: r.revisio });
          const t = e.transcripcio;
          const ints = t
            ? tornsPerVisor(t, e.atribucio, llegeixCorreccions(r.parlantsManual), new Map(), 4, e.segmentsParlant).map((x) => ({
                iniciSeg: x.iniciSeg,
                orador: x.nom ?? (x.codi ? noms.get(x.codi) : null) ?? nomParlantIa(x.speaker),
                diputatCodi: x.codi,
                confianca: x.confianca,
                text: x.text,
              }))
            : [];
          const s = r.video.sessio;
          return [r.id, chunksTranscripcioIa({ id: r.id, font: e.font, video: { ...r.video, sessio: s ? { id: s.id, legislatura: s.legislatura, organCodi: s.organCodi, organTipus: s.organ?.tipus ?? null } : null } }, ints)];
        })
      );
    },
  },
  {
    // Anàlisi IA acceptada de cada sessió (lib/parlament-plens-ia-server.ts) i els seus compromisos del Govern.
    // Objecte = sessió; es reconstrueix quan s'accepta una anàlisi nova o canvia algun compromís.
    prefix: "analisi",
    async ids(espaiId) {
      const [ps, ks] = await Promise.all([
        prisma.parlamentAnalisiProposta.findMany({ where: { espaiId, fase: "SESSIO", estat: "ACCEPTADA", sessioId: { not: null } }, select: { sessioId: true, revisatAt: true, updatedAt: true } }),
        prisma.parlamentCompromis.groupBy({ by: ["sessioId"], where: { espaiId }, _max: { updatedAt: true } }),
      ]);
      const kAt = new Map(ks.map((k) => [k.sessioId, k._max.updatedAt]));
      return ps.map((p) => {
        const a = p.revisatAt ?? p.updatedAt;
        const k = kAt.get(p.sessioId!);
        return { id: p.sessioId!, at: k && k > a ? k : a };
      });
    },
    async construeix(espaiId, ids) {
      const ps = await prisma.parlamentAnalisiProposta.findMany({
        where: { espaiId, fase: "SESSIO", estat: "ACCEPTADA", sessioId: { in: ids } },
        orderBy: { revisatAt: "desc" },
        select: {
          id: true, sessioId: true, contingut: true,
          sessio: { select: { id: true, legislatura: true, organCodi: true, organNom: true, numSessio: true, data: true, organ: { select: { tipus: true } } } },
        },
      });
      const ks = await prisma.parlamentCompromis.findMany({
        where: { espaiId, sessioId: { in: ids } },
        select: { id: true, sessioId: true, numero: true, text: true, autorNom: true, carrec: true, estat: true, inici: true, fontId: true, cita: true },
      });
      const vistes = new Set<string>();
      const llista: Array<[string, ChunkNou[]]> = [];
      for (const p of ps) {
        if (!p.sessioId || !p.sessio || vistes.has(p.sessioId)) continue;
        vistes.add(p.sessioId);
        const v = validarContingut("SESSIO", p.contingut);
        if (!v.success) continue;
        const s = p.sessio;
        llista.push([
          p.sessioId,
          chunksAnalisi({
            sessio: { ...s, organTipus: s.organ?.tipus ? String(s.organ.tipus) : null },
            propostaId: p.id,
            analisi: v.data as AnalisiSessio,
            compromisos: ks.filter((k) => k.sessioId === p.sessioId),
          }),
        ]);
      }
      return agrupa(ids, llista);
    },
  },
  {
    prefix: "govern",
    async ids(espaiId) {
      const rows = await prisma.parlamentIntervencioGovern.findMany({ where: { espaiId }, select: { id: true, updatedAt: true } });
      return rows.map((r) => ({ id: r.id, at: r.updatedAt }));
    },
    async construeix(espaiId, ids) {
      const rows = await prisma.parlamentIntervencioGovern.findMany({ where: { espaiId, id: { in: ids } } });
      return agrupa(ids, rows.map((g) => [g.id, chunksIntervencioGovern(g, tip)]));
    },
  },
  {
    prefix: "diputat",
    async ids(espaiId) {
      const rows = await prisma.parlamentDiputat.findMany({ where: { espaiId }, select: { id: true, updatedAt: true } });
      return rows.map((r) => ({ id: r.id, at: r.updatedAt }));
    },
    async construeix(espaiId, ids) {
      const rows = await prisma.parlamentDiputat.findMany({
        where: { espaiId, id: { in: ids } },
        select: { id: true, legislatura: true, codi: true, nomComplet: true, circumscripcio: true, partit: true, carrecGrup: true, carrecs: true, actiu: true, biografia: true, url: true, grup: { select: { codi: true, nom: true, sigles: true } } },
      });
      return agrupa(ids, rows.map((d) => [d.id, chunksDiputat(d)]));
    },
  },
  {
    prefix: "grup",
    async ids(espaiId) {
      const rows = await prisma.parlamentGrup.findMany({ where: { espaiId }, select: { id: true, updatedAt: true } });
      return rows.map((r) => ({ id: r.id, at: r.updatedAt }));
    },
    async construeix(espaiId, ids) {
      const rows = await prisma.parlamentGrup.findMany({
        where: { espaiId, id: { in: ids } },
        select: { id: true, legislatura: true, codi: true, nom: true, sigles: true, tipus: true, govern: true, nDiputats: true, url: true, diputats: { where: { actiu: true }, select: { nomComplet: true } } },
      });
      return agrupa(ids, rows.map((g) => [g.id, chunksGrup({ ...g, tipus: String(g.tipus), diputats: g.diputats.map((d) => d.nomComplet) })]));
    },
  },
  {
    prefix: "organ",
    async ids(espaiId) {
      const rows = await prisma.parlamentOrgan.findMany({ where: { espaiId }, select: { id: true, updatedAt: true } });
      return rows.map((r) => ({ id: r.id, at: r.updatedAt }));
    },
    async construeix(espaiId, ids) {
      const rows = await prisma.parlamentOrgan.findMany({
        where: { espaiId, id: { in: ids } },
        select: { id: true, legislatura: true, codi: true, nom: true, sigla: true, tipus: true, ambits: true, url: true, membres: { select: { nom: true, grupNom: true, carrecText: true, carrec: true, actiu: true } } },
      });
      return agrupa(ids, rows.map((o) => [o.id, chunksOrgan({ ...o, tipus: String(o.tipus), membres: o.membres.map((m) => ({ ...m, carrec: String(m.carrec) })) })]));
    },
  },
];

// ─── Aplicació del pla ───────────────────────────────────────────────────────

interface Estat {
  espaiId: string;
  embedder: Embedder;
  meili: boolean;
  vectors: boolean;
  progres: ProgresIndex;
  signal?: AbortSignal;
}

function comprovaCancel(signal?: AbortSignal): void {
  if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new Error("Indexació cancel·lada");
}

const CHUNK_SELECT = {
  id: true, espaiId: true, origen: true, ordre: true, tipus: true, area: true, titol: true, text: true, legislatura: true, data: true,
  organ: true, tipologia: true, numTram: true, grupCodi: true, diputatCodi: true, ruta: true, url: true, meta: true, hash: true, embedding: true,
} as const;
type FilaChunk = Prisma.ParlamentChunkGetPayload<{ select: typeof CHUNK_SELECT }>;

function filaANou(r: FilaChunk): ChunkNou & { id: string; espaiId: string } {
  return { ...r, tipus: r.tipus as ChunkNou["tipus"], area: r.area as ChunkNou["area"], meta: (r.meta as Record<string, unknown> | null) ?? null };
}

/** Puja a Meilisearch els fragments indicats i en marca el hash com a indexat. */
async function pujaFragments(e: Estat, ids: string[]): Promise<void> {
  if (!e.meili || !ids.length) return;
  for (let i = 0; i < ids.length; i += 200) {
    comprovaCancel(e.signal);
    const rows = await prisma.parlamentChunk.findMany({ where: { id: { in: ids.slice(i, i + 200) } }, select: CHUNK_SELECT });
    if (!e.vectors) {
      const dim = rows.find((r) => Array.isArray(r.embedding))?.embedding as number[] | undefined;
      if (dim?.length) e.vectors = (await configuraIndex(dim.length)).vectors;
    }
    const docs = rows.map((r) => aDocumentIndex(filaANou(r), Array.isArray(r.embedding) ? (r.embedding as number[]) : null, e.vectors));
    try {
      await pujaDocuments(docs);
    } catch (err) {
      logger.warn({ err: String(err) }, "[parlament-cerca] No s'han pogut pujar els fragments a Meilisearch");
      e.meili = false;
      return;
    }
    // Un update per hash (normalment tots diferents): en lot amb SQL
    await prisma.$executeRaw`UPDATE "ParlamentChunk" SET "hashIndexat" = "hash" WHERE "id" IN (${Prisma.join(rows.map((r) => r.id))})`;
    e.progres.pujats += rows.length;
  }
}

/** Reconstrueix els fragments d'un lot d'objectes d'una font. */
async function processaLot(e: Estat, font: FontOrigen, ids: string[]): Promise<void> {
  const construits = await font.construeix(e.espaiId, ids);
  const origens = ids.map((id) => `${font.prefix}:${id}`);
  const nous: ChunkNou[] = [];
  for (const id of ids) {
    const origen = `${font.prefix}:${id}`;
    (construits.get(id) ?? []).forEach((c, i) => nous.push({ ...c, origen, ordre: i }));
  }
  const existents = await prisma.parlamentChunk.findMany({
    where: { espaiId: e.espaiId, origen: { in: origens } },
    select: { id: true, origen: true, ordre: true, hashText: true, hash: true, embeddingModel: true },
  });
  const ex: ChunkExistent[] = existents.map((x) => ({ ...x, teEmbedding: x.embeddingModel !== null }));
  const pla = planificaChunks(ex, nous, e.embedder.model);

  // Embeddings reutilitzables
  const reus = Array.from(new Set(pla.desar.map((d) => d.reutilitzaDe).filter((x): x is string => !!x)));
  const vectorsReus = new Map<string, Prisma.JsonValue>();
  if (reus.length) {
    const rs = await prisma.parlamentChunk.findMany({ where: { id: { in: reus } }, select: { id: true, embedding: true } });
    for (const r of rs) if (r.embedding !== null) vectorsReus.set(r.id, r.embedding);
  }

  const desats: string[] = [];
  for (const d of pla.desar) {
    comprovaCancel(e.signal);
    let embedding: Prisma.JsonValue | null = d.reutilitzaDe ? vectorsReus.get(d.reutilitzaDe) ?? null : null;
    if (embedding !== null) e.progres.embeddingsReutilitzats++;
    else {
      const v = await e.embedder.vector(d.chunk.titol, d.chunk.text);
      if (v) {
        embedding = v;
        e.progres.embeddingsNous++;
      } else e.progres.errorsEmbedding++;
    }
    const dades = {
      tipus: d.chunk.tipus, area: d.chunk.area, titol: d.chunk.titol, text: d.chunk.text, legislatura: d.chunk.legislatura, data: d.chunk.data,
      organ: d.chunk.organ, tipologia: d.chunk.tipologia, numTram: d.chunk.numTram, grupCodi: d.chunk.grupCodi, diputatCodi: d.chunk.diputatCodi,
      ruta: d.chunk.ruta, url: d.chunk.url, meta: (d.chunk.meta ?? Prisma.DbNull) as Prisma.InputJsonValue | typeof Prisma.DbNull,
      hashText: d.hashText, hash: d.hash, hashIndexat: null,
      embedding: embedding === null ? Prisma.DbNull : (embedding as Prisma.InputJsonValue),
      embeddingModel: embedding === null ? null : e.embedder.model,
      embeddedAt: embedding === null ? null : new Date(),
    };
    if (d.idExistent) {
      await prisma.parlamentChunk.update({ where: { id: d.idExistent }, data: dades });
      desats.push(d.idExistent);
    } else {
      const id = randomUUID();
      await prisma.parlamentChunk.create({ data: { id, espaiId: e.espaiId, origen: d.chunk.origen, ordre: d.chunk.ordre, ...dades } });
      desats.push(id);
    }
    e.progres.fragmentsDesats++;
  }
  if (pla.esborrar.length) {
    await prisma.parlamentChunk.deleteMany({ where: { id: { in: pla.esborrar } } });
    if (e.meili) await esborraDocuments(pla.esborrar).catch(() => (e.meili = false));
    e.progres.esborrats += pla.esborrar.length;
  }
  await pujaFragments(e, desats);
}

/** Data d'inici de la darrera indexació correcta (per a l'incremental). */
async function darreraIndexacio(espaiId: string): Promise<Date | null> {
  const r = await prisma.parlamentSincronitzacio.findFirst({
    where: { espaiId, font: CLAU_FONT_INDEX, estat: { in: ["OK", "AMB_ERRORS", "PARCIAL"] } },
    orderBy: { inici: "desc" },
    select: { inici: true },
  });
  return r?.inici ?? null;
}

export interface OpcionsIndex {
  signal?: AbortSignal;
  log?: (m: string) => void;
  /** Ho refà tot: esborra els fragments i l'índex de l'espai i torna a calcular els embeddings */
  totalment?: boolean;
}

/** Indexa (incrementalment) tot el contingut d'un espai. */
export async function indexaEspai(espaiId: string, o: OpcionsIndex = {}): Promise<ResultatSync> {
  const r = resultatBuit();
  const log = o.log ?? (() => undefined);
  const embedder = new Embedder();
  const progres: ProgresIndex = {
    enCurs: true, fase: "Preparant", fet: 0, total: 0, fragmentsDesats: 0, embeddingsNous: 0, embeddingsReutilitzats: 0,
    esborrats: 0, pujats: 0, errorsEmbedding: 0, inici: new Date().toISOString(), fi: null, missatge: null, model: embedder.model, totalment: !!o.totalment,
  };
  progressos.set(espaiId, progres);
  const e: Estat = { espaiId, embedder, meili: await meiliDisponible(), vectors: false, progres, signal: o.signal };
  if (!e.meili) {
    log("Meilisearch no disponible: es desen els fragments i es pujaran a la propera execució");
    afegeixError(r, "Meilisearch no disponible (la cerca farà servir PostgreSQL)");
  }
  try {
    if (o.totalment) {
      progres.fase = "Esborrant l'índex anterior";
      await prisma.parlamentChunk.deleteMany({ where: { espaiId } });
      if (e.meili) {
        await esborraEspai(espaiId).catch((err) => log(`No s'ha pogut buidar Meilisearch: ${String(err)}`));
        oblidaConfiguracio();
      }
    }
    if (e.meili) {
      const mostra = await prisma.parlamentChunk.findFirst({ where: { espaiId, embeddingModel: embedder.model }, select: { embedding: true } });
      const dim = Array.isArray(mostra?.embedding) ? (mostra!.embedding as unknown[]).length : null;
      e.vectors = (await configuraIndex(dim).catch(() => ({ vectors: false }))).vectors;
    }
    const des = o.totalment ? null : await darreraIndexacio(espaiId);

    // 1) Què ha canviat a cada font
    const feines: Array<{ font: FontOrigen; canviats: string[]; desapareguts: string[] }> = [];
    for (const font of FONTS_ORIGEN) {
      comprovaCancel(o.signal);
      const actuals = await font.ids(espaiId);
      const indexats = await prisma.parlamentChunk.findMany({
        where: { espaiId, origen: { startsWith: `${font.prefix}:` } },
        select: { origen: true },
        distinct: ["origen"],
      });
      const jaIndexats = new Set(indexats.map((x) => x.origen.slice(font.prefix.length + 1)));
      const actualsSet = new Set(actuals.map((a) => a.id));
      const canviats = actuals.filter((a) => !des || a.at > des || !jaIndexats.has(a.id)).map((a) => a.id);
      const desapareguts = Array.from(jaIndexats).filter((id) => !actualsSet.has(id));
      feines.push({ font, canviats, desapareguts });
    }
    progres.total = feines.reduce((n, f) => n + f.canviats.length + (f.desapareguts.length ? 1 : 0), 0);
    log(`Objectes a indexar: ${feines.map((f) => `${f.font.prefix} ${f.canviats.length}`).join(", ")}`);

    // 2) Reconstrucció per lots
    for (const f of feines) {
      progres.fase = `Indexant ${f.font.prefix}`;
      if (f.desapareguts.length) {
        const ids = (await prisma.parlamentChunk.findMany({ where: { espaiId, origen: { in: f.desapareguts.map((id) => `${f.font.prefix}:${id}`) } }, select: { id: true } })).map((x) => x.id);
        await prisma.parlamentChunk.deleteMany({ where: { id: { in: ids } } });
        if (e.meili && ids.length) await esborraDocuments(ids).catch(() => (e.meili = false));
        progres.esborrats += ids.length;
        progres.fet++;
      }
      const lot = f.font.prefix === "document" || f.font.prefix === "sessio" ? 5 : 50;
      for (let i = 0; i < f.canviats.length; i += lot) {
        comprovaCancel(o.signal);
        const ids = f.canviats.slice(i, i + lot);
        try {
          await processaLot(e, f.font, ids);
        } catch (err) {
          if (o.signal?.aborted) throw err;
          afegeixError(r, `${f.font.prefix}: ${err instanceof Error ? err.message : String(err)}`);
        }
        progres.fet += ids.length;
      }
    }

    // 3) Repesca: embeddings que falten i fragments sense pujar
    progres.fase = "Completant embeddings";
    if (!embedder.desactivat) {
      let cursor: string | undefined;
      for (;;) {
        comprovaCancel(o.signal);
        const pendents = await prisma.parlamentChunk.findMany({
          where: { espaiId, OR: [{ embeddingModel: null }, { embeddingModel: { not: embedder.model } }] },
          select: { id: true, titol: true, text: true },
          orderBy: { id: "asc" },
          take: 100,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        });
        if (!pendents.length || embedder.desactivat) break;
        for (const p of pendents) {
          const v = await embedder.vector(p.titol, p.text);
          if (!v) continue;
          await prisma.parlamentChunk.update({ where: { id: p.id }, data: { embedding: v as unknown as Prisma.InputJsonValue, embeddingModel: embedder.model, embeddedAt: new Date(), hashIndexat: null } });
          progres.embeddingsNous++;
        }
        cursor = pendents[pendents.length - 1].id;
      }
    }
    if (e.meili) {
      progres.fase = "Pujant a Meilisearch";
      for (;;) {
        comprovaCancel(o.signal);
        const ids = await prisma.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "ParlamentChunk" WHERE "espaiId" = ${espaiId} AND "hashIndexat" IS DISTINCT FROM "hash" ORDER BY "id" LIMIT 1000`;
        if (!ids.length || !e.meili) break;
        await pujaFragments(e, ids.map((x) => x.id));
      }
    }

    r.creats = progres.fragmentsDesats;
    r.actualitzats = progres.embeddingsNous;
    const total = await prisma.parlamentChunk.count({ where: { espaiId } });
    const ambEmb = await prisma.parlamentChunk.count({ where: { espaiId, embeddingModel: embedder.model } });
    r.detalls = {
      fragments: total, ambEmbedding: ambEmb, desats: progres.fragmentsDesats, embeddingsNous: progres.embeddingsNous,
      reutilitzats: progres.embeddingsReutilitzats, esborrats: progres.esborrats, pujats: progres.pujats, model: embedder.model,
      vectorsMeili: e.vectors, meilisearch: e.meili, totalment: !!o.totalment,
    };
    if (embedder.desactivat && progres.errorsEmbedding) afegeixError(r, `Proveïdor d'embeddings no disponible (${embedder.model}): ${progres.errorsEmbedding} fragments sense vector`);
    log(`Fragments: ${total} (${ambEmb} amb embedding) · desats ${progres.fragmentsDesats} · nous embeddings ${progres.embeddingsNous} · reutilitzats ${progres.embeddingsReutilitzats} · esborrats ${progres.esborrats} · pujats ${progres.pujats}`);
    progres.fase = "Acabat";
    return r;
  } catch (err) {
    progres.missatge = err instanceof Error ? err.message : String(err);
    progres.fase = o.signal?.aborted ? "Cancel·lat" : "Error";
    throw err;
  } finally {
    progres.enCurs = false;
    progres.fi = new Date().toISOString();
  }
}

export const FONT_CERCA_INDEX: FontSync = {
  clau: CLAU_FONT_INDEX,
  titol: "Índex de cerca (embeddings)",
  descripcio: "Fragmenta tot el contingut de l'espai, en calcula els embeddings (només el que ha canviat) i l'indexa a Meilisearch per al Cercador.",
  cadencia: "HORARIA",
  tempsMaxim: 3 * 60 * 60_000,
  async executa(ctx: ContextSync) {
    const totalment = reindexacioTotal.delete(ctx.espaiId);
    return indexaEspai(ctx.espaiId, { signal: ctx.signal, log: ctx.log, totalment });
  },
};

/** Estadístiques de l'índex d'un espai (Configuració). */
export async function estadistiquesIndex(espaiId: string) {
  const { model } = getEmbeddingProvider();
  const [perTipus, total, ambEmbedding, pendentsPujar] = await Promise.all([
    prisma.parlamentChunk.groupBy({ by: ["tipus"], where: { espaiId }, _count: { _all: true } }),
    prisma.parlamentChunk.count({ where: { espaiId } }),
    prisma.parlamentChunk.count({ where: { espaiId, embeddingModel: model } }),
    prisma.$queryRaw<Array<{ n: bigint }>>`SELECT COUNT(*)::bigint AS n FROM "ParlamentChunk" WHERE "espaiId" = ${espaiId} AND "hashIndexat" IS DISTINCT FROM "hash"`,
  ]);
  return {
    model,
    total,
    ambEmbedding,
    pendentsPujar: Number(pendentsPujar[0]?.n ?? 0),
    perTipus: Object.fromEntries(perTipus.map((t) => [t.tipus, t._count._all])),
  };
}
