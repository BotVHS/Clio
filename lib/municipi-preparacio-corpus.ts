/**
 * Preparació del ple — posicionament del partit (NOMÉS servidor).
 *
 * Cerca semàntica al corpus intern de Clio (intervencions parlamentàries,
 * propostes de resolució i Base de Coneixement: programa electoral, programa
 * marc, notes de premsa...) per saber què n'ha dit el partit d'un tema.
 *
 * Accés: el corpus intern NO és visible per a comptes exclusius de municipi
 * (potVeureCorpusClio) i la Base de Coneixement requereix el permís
 * "coneixement" de Clio. Qui no hi té accés rep un dossier sense posicionament.
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { hasPermission } from "./permissions";
import { generateEmbedding } from "./embeddings";
import { cosineSimilarity } from "./vector-math";
import { potVeureCorpusClio, type MunicipiUserLike } from "./municipi-access";

export interface AccesCorpus {
  intervencions: boolean;
  coneixement: boolean;
}

export async function accesCorpus(user: MunicipiUserLike): Promise<AccesCorpus> {
  if (user.municipiOnly) return { intervencions: false, coneixement: false };
  const [intervencions, coneixement] = await Promise.all([
    potVeureCorpusClio(user),
    hasPermission(user.id, user.role, "coneixement", "VIEW"),
  ]);
  return { intervencions, coneixement };
}

export interface HitCorpus {
  tipus: "INTERVENCIO" | "PROPOSTA_RESOLUCIO" | "CONEIXEMENT";
  id: string;
  titol: string;
  data: string | null;
  extracte: string;
  score: number;
}

interface Vec {
  tipus: HitCorpus["tipus"];
  id: string;
  v: number[];
}

/** Vectors del corpus en memòria (es refresquen cada 10 min). */
let memoria: { fins: number; acces: string; vecs: Vec[] } | null = null;

async function vectors(acces: AccesCorpus): Promise<Vec[]> {
  const clau = `${acces.intervencions}:${acces.coneixement}`;
  if (memoria && memoria.fins > Date.now() && memoria.acces === clau) return memoria.vecs;
  const [interv, prs, kb] = await Promise.all([
    acces.intervencions ? prisma.intervencio.findMany({ where: { embeddingAt: { not: null } }, select: { id: true, embedding: true } }) : [],
    acces.intervencions ? prisma.propostaResolucio.findMany({ where: { embeddingAt: { not: null } }, select: { id: true, embedding: true } }) : [],
    acces.coneixement ? prisma.documentConeixement.findMany({ where: { embeddingAt: { not: null } }, select: { id: true, embedding: true } }) : [],
  ]);
  const vecs: Vec[] = [];
  const add = (tipus: Vec["tipus"], rows: Array<{ id: string; embedding: unknown }>) => {
    for (const r of rows) if (Array.isArray(r.embedding) && r.embedding.length) vecs.push({ tipus, id: r.id, v: r.embedding as number[] });
  };
  add("INTERVENCIO", interv);
  add("PROPOSTA_RESOLUCIO", prs);
  add("CONEIXEMENT", kb);
  memoria = { fins: Date.now() + 10 * 60_000, acces: clau, vecs };
  return vecs;
}

function retalla(t: string | null | undefined, n = 700): string {
  const s = (t ?? "").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

/** Cerca el posicionament del partit sobre un tema. */
export async function cercaCorpusPartit(query: string, acces: AccesCorpus, limit = 6): Promise<HitCorpus[]> {
  if (!acces.intervencions && !acces.coneixement) return [];
  const q = query.trim().slice(0, 1000);
  if (!q) return [];
  let emb: number[];
  try {
    emb = await generateEmbedding(q);
  } catch (err) {
    logger.warn({ err: String(err) }, "[preparacio] no s'ha pogut generar l'embedding de la consulta del corpus");
    return [];
  }
  const vecs = await vectors(acces);
  const top = vecs
    .map((x) => ({ x, s: cosineSimilarity(emb, x.v) }))
    .filter((r) => r.s >= 0.4)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit);
  const ids = (t: Vec["tipus"]) => top.filter((r) => r.x.tipus === t).map((r) => r.x.id);
  const [interv, prs, kb] = await Promise.all([
    prisma.intervencio.findMany({ where: { id: { in: ids("INTERVENCIO") } }, select: { id: true, politic: true, data: true, resum: true, textComplet: true, tipusIntervencio: true } }),
    prisma.propostaResolucio.findMany({ where: { id: { in: ids("PROPOSTA_RESOLUCIO") } }, select: { id: true, titol: true, data: true, resum: true, contingut: true } }),
    prisma.documentConeixement.findMany({ where: { id: { in: ids("CONEIXEMENT") } }, select: { id: true, nom: true, tipus: true, contingut: true, createdAt: true } }),
  ]);
  const perId = new Map<string, Omit<HitCorpus, "score">>();
  for (const r of interv) perId.set(r.id, { tipus: "INTERVENCIO", id: r.id, titol: `Intervenció de ${r.politic}${r.tipusIntervencio ? ` (${r.tipusIntervencio})` : ""}`, data: r.data.toISOString(), extracte: retalla(r.resum || r.textComplet) });
  for (const r of prs) perId.set(r.id, { tipus: "PROPOSTA_RESOLUCIO", id: r.id, titol: r.titol, data: r.data.toISOString(), extracte: retalla(r.resum || r.contingut) });
  for (const r of kb) perId.set(r.id, { tipus: "CONEIXEMENT", id: r.id, titol: `${r.nom} (${r.tipus})`, data: r.createdAt.toISOString(), extracte: retalla(r.contingut, 900) });
  return top.flatMap((r) => {
    const h = perId.get(r.x.id);
    return h ? [{ ...h, score: Math.round(r.s * 100) / 100 }] : [];
  });
}
