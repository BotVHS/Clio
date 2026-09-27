/**
 * Compromisos i coherència d'un fitxer del Drive (NOMÉS servidor).
 *
 * Pipeline en dos passos (patró de lib/municipi-analista.ts):
 *  1. Extracció (model ràpid, JSON): per a cada fragment del fitxer, afirmacions
 *     {tipus, text, cita literal, chunkIdx}; es descarten les cites que no són
 *     literals, es dedupliquen i es limiten a MAX_AFIRMACIONS.
 *  2. Contrast (model bo): per a cada afirmació es calcula l'embedding i es
 *     recuperen les fonts més semblants de:
 *       - Intervencio (tot el corpus és del nostre grup — vegeu lib/cerca-ia-core.ts),
 *       - DocumentConeixement (base de coneixement),
 *       - altres fitxers del Drive que el SOL·LICITANT pot veure (DriveChunk),
 *     i unes poques crides classifiquen cada afirmació (CONSISTENT, CONTRADICCIO,
 *     MATISACIO, NOVA, NO_VERIFICABLE). Cap veredicte sense cita literal d'una
 *     font (lib/drive-compromisos-core.ts). Tot queda marcat per a revisió humana.
 *
 * Confidencialitat: amb DRIVE_IA_LOCAL_ONLY=1 només s'usa Ollama (text i embeddings).
 * Les dependències (LLM i embeddings) es poden injectar per als tests.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { generateEmbedding, getEmbeddingProvider } from "./embeddings";
import { cosineSimilarity } from "./vector-math";
import { chunkText } from "./drive-chunks";
import { getNodeAccess, getNodesAccess, getSharedSubtreeIds, type DriveAccessUser } from "./drive-access";
import { isDriveAdmin } from "./drive-access-core";
import { hasPermission } from "./permissions";
import { notify } from "./notificacions";
import {
  MAX_AFIRMACIONS,
  CLASSIFICACIO_SYSTEM,
  EXTRACCIO_SYSTEM,
  aplicaClassificacio,
  buildClassificacioPrompt,
  buildExtraccioPrompt,
  comptaVeredictes,
  dedupeAfirmacions,
  driveIdsCitats,
  filtraPerLector,
  millorFragment,
  parseExtraccio,
  type Afirmacio,
  type AfirmacioAvaluada,
  type CompromisosProgres,
  type CompromisosResultat,
  type FontCandidata,
} from "./drive-compromisos-core";
import type { Role } from "@prisma/client";

// ─── Paràmetres ───────────────────────────────────────────────────────────────

/** Fragments màxims del document que passen per l'extracció. */
const MAX_CHUNKS_EXTRACCIO = 40;
const EXTRACCIO_CONCURRENCIA = 3;
/** Afirmacions per crida de classificació. */
const CLASSIFICACIO_LOT = 6;
const TOP_INTERVENCIONS = 3;
const TOP_CONEIXEMENT = 2;
const TOP_DRIVE = 3;
/** Similitud mínima per considerar una font candidata. */
const MIN_SCORE = 0.3;
/** Fitxers Drive màxims considerats com a fonts. */
const MAX_DRIVE_NODES = 3000;
const DRIVE_PAGE = 1000;
const DRIVE_MAX_SCANNED = 60_000;
/** Una anàlisi PENDENT més antiga es considera morta (es pot tornar a llançar). */
export const PENDENT_CADUCA_MS = 30 * 60 * 1000;

// ─── LLM ──────────────────────────────────────────────────────────────────────

export type LlmTier = "rapid" | "bo";
export interface CompromisosDeps {
  llm: (system: string, user: string, opts: { tier: LlmTier; maxTokens: number }) => Promise<string>;
  embed: (text: string) => Promise<number[]>;
  models: { extraccio: string; classificacio: string };
}

export function isLocalOnly(): boolean {
  return process.env.DRIVE_IA_LOCAL_ONLY === "1";
}

function ollamaModel(tier: LlmTier): string {
  const rapid = process.env.OLLAMA_CHAT_MODEL || process.env.OLLAMA_MODEL || "llama3.2:3b";
  return tier === "rapid" ? rapid : process.env.OLLAMA_SMART_MODEL || process.env.OLLAMA_MODEL || rapid;
}
function anthropicModel(tier: LlmTier): string {
  return tier === "rapid"
    ? process.env.ANTHROPIC_FAST_MODEL || "claude-haiku-4-5"
    : process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6";
}

async function callOllamaJson(system: string, user: string, model: string): Promise<string> {
  const host = process.env.OLLAMA_HOST || "http://localhost:11434";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) headers["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  const res = await fetch(`${host}/api/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      format: "json",
      stream: false,
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}`);
  const data = (await res.json()) as { message?: { content?: string } };
  return data?.message?.content ?? "";
}

async function callAnthropicJson(system: string, user: string, model: string, maxTokens: number): Promise<string> {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const msg = await client.messages.create({
    model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: user }],
  });
  return msg.content.map((c) => (c.type === "text" ? c.text : "")).join("");
}

/** Dependències per defecte segons la configuració (i DRIVE_IA_LOCAL_ONLY). */
export function defaultDeps(forceLocal = false): CompromisosDeps {
  // Etiquetes de confidencialitat: CONFIDENCIAL/SECRET mai surten a IA externa
  const local = forceLocal || isLocalOnly();
  if (!local && process.env.ANTHROPIC_API_KEY) {
    return {
      llm: (s, u, o) => callAnthropicJson(s, u, anthropicModel(o.tier), o.maxTokens),
      embed: generateEmbedding,
      models: { extraccio: anthropicModel("rapid"), classificacio: anthropicModel("bo") },
    };
  }
  if (!local && process.env.DEEPSEEK_API_KEY) {
    return {
      llm: async (s, u, o) => (await import("./cerca-ia-core")).callLLM(s, u, o.maxTokens),
      embed: generateEmbedding,
      models: { extraccio: process.env.DEEPSEEK_MODEL || "deepseek-chat", classificacio: process.env.DEEPSEEK_MODEL || "deepseek-chat" },
    };
  }
  return {
    llm: (s, u, o) => callOllamaJson(s, u, ollamaModel(o.tier)),
    embed: async (text) => {
      // Mode local: els embeddings tampoc no poden sortir a un proveïdor extern
      if (local && getEmbeddingProvider().provider !== "ollama") {
        throw new Error("DRIVE_IA_LOCAL_ONLY actiu però els embeddings són externs");
      }
      return generateEmbedding(text);
    },
    models: { extraccio: ollamaModel("rapid"), classificacio: ollamaModel("bo") },
  };
}

// ─── Utilitats ────────────────────────────────────────────────────────────────

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

function topK<T extends { score: number }>(arr: T[], k: number): T[] {
  return arr.filter((x) => x.score >= MIN_SCORE).sort((a, b) => b.score - a.score).slice(0, k);
}

async function desaProgres(id: string, p: CompromisosProgres["progres"]): Promise<void> {
  await prisma.driveAnalisiCompromisos
    .update({ where: { id }, data: { resultat: { progres: p } as unknown as Prisma.InputJsonValue } })
    .catch(() => null);
}

// ─── Fonts ────────────────────────────────────────────────────────────────────

/** Ids dels fitxers del Drive amb fragments que l'usuari pot veure (menys `excloure`). */
export async function driveNodesVisiblesAmbChunks(user: DriveAccessUser, excloure: string): Promise<string[]> {
  let visible: Prisma.Sql;
  if (isDriveAdmin(user)) {
    visible = Prisma.sql`TRUE`;
  } else {
    const shared = await getSharedSubtreeIds(user).catch(() => [] as string[]);
    visible = shared.length
      ? Prisma.sql`(n."ownerId" = ${user.id} OR n."esCompartit" = true OR n.id IN (${Prisma.join(shared)}))`
      : Prisma.sql`(n."ownerId" = ${user.id} OR n."esCompartit" = true)`;
  }
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT n.id FROM "DriveNode" n
    WHERE n.eliminat = false AND n.tipus = 'FITXER' AND n.id <> ${excloure} AND ${visible}
      AND EXISTS (SELECT 1 FROM "DriveChunk" c WHERE c."nodeId" = n.id)
    ORDER BY n."updatedAt" DESC
    LIMIT ${MAX_DRIVE_NODES}
  `;
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  // Regla única d'accés (avantpassats a la paperera, comparticions caducades…)
  const acc = await getNodesAccess(user, ids);
  return ids.filter((id) => acc.get(id)?.canView);
}

type Scored = { id: string; score: number };

/** Top-k per consulta sobre files amb embedding (una sola passada per a totes les consultes). */
function puntuaTotes(vecs: number[][], rows: Array<{ id: string; embedding: unknown }>, k: number): Scored[][] {
  const tops: Scored[][] = vecs.map(() => []);
  for (const r of rows) {
    if (!Array.isArray(r.embedding)) continue;
    const e = r.embedding as number[];
    vecs.forEach((v, i) => {
      const score = cosineSimilarity(v, e);
      if (score < MIN_SCORE) return;
      const t = tops[i];
      if (t.length < k || score > t[t.length - 1].score) {
        t.push({ id: r.id, score });
        t.sort((a, b) => b.score - a.score);
        if (t.length > k) t.pop();
      }
    });
  }
  return tops;
}

async function fontsIntervencions(afs: Afirmacio[], vecs: number[][]): Promise<FontCandidata[][]> {
  const rows = await prisma.intervencio.findMany({
    where: { embeddingAt: { not: null } },
    select: { id: true, embedding: true },
  });
  const tops = puntuaTotes(vecs, rows, TOP_INTERVENCIONS);
  const ids = Array.from(new Set(tops.flat().map((t) => t.id)));
  if (!ids.length) return afs.map(() => []);
  const det = await prisma.intervencio.findMany({
    where: { id: { in: ids } },
    select: {
      id: true, politic: true, data: true, tipusIntervencio: true, resum: true, textComplet: true,
      comissio: { select: { nom: true } },
    },
  });
  const byId = new Map(det.map((d) => [d.id, d]));
  return tops.map((t, i) =>
    t.flatMap((s) => {
      const d = byId.get(s.id);
      if (!d) return [];
      const text = millorFragment(d.textComplet || d.resum || "", afs[i].text);
      if (!text) return [];
      return [{
        clau: "", tipus: "intervencio" as const, id: d.id, score: s.score,
        titol: `${d.politic} — ${d.tipusIntervencio.replace(/_/g, " ").toLowerCase()}${d.comissio?.nom ? ` (${d.comissio.nom})` : ""}`,
        data: d.data.toISOString(), text,
      }];
    })
  );
}

async function fontsConeixement(afs: Afirmacio[], vecs: number[][]): Promise<FontCandidata[][]> {
  const rows = await prisma.documentConeixement.findMany({
    where: { embeddingAt: { not: null } },
    select: { id: true, embedding: true },
  });
  const tops = puntuaTotes(vecs, rows, TOP_CONEIXEMENT);
  const ids = Array.from(new Set(tops.flat().map((t) => t.id)));
  if (!ids.length) return afs.map(() => []);
  const det = await prisma.documentConeixement.findMany({
    where: { id: { in: ids } },
    select: { id: true, nom: true, tipus: true, contingut: true, createdAt: true },
  });
  const byId = new Map(det.map((d) => [d.id, d]));
  return tops.map((t, i) =>
    t.flatMap((s) => {
      const d = byId.get(s.id);
      if (!d?.contingut) return [];
      return [{
        clau: "", tipus: "coneixement" as const, id: d.id, score: s.score,
        titol: `${d.nom} (${d.tipus.replace(/_/g, " ").toLowerCase()})`,
        data: d.createdAt.toISOString(), text: millorFragment(d.contingut, afs[i].text),
      }];
    })
  );
}

async function fontsDrive(nodeIds: string[], vecs: number[][]): Promise<FontCandidata[][]> {
  if (!nodeIds.length) return vecs.map(() => []);
  // Una passada paginada per a totes les afirmacions (en lloc de searchChunks × N)
  const tops: Array<Array<Scored & { nodeId: string }>> = vecs.map(() => []);
  let cursor: string | undefined;
  let scanned = 0;
  while (scanned < DRIVE_MAX_SCANNED) {
    const page = await prisma.driveChunk.findMany({
      where: { nodeId: { in: nodeIds } },
      select: { id: true, nodeId: true, embedding: true },
      orderBy: { id: "asc" },
      take: DRIVE_PAGE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (!page.length) break;
    for (const r of page) {
      if (!Array.isArray(r.embedding)) continue;
      const e = r.embedding as number[];
      vecs.forEach((v, i) => {
        const score = cosineSimilarity(v, e);
        if (score < MIN_SCORE) return;
        const t = tops[i];
        // Com a molt un fragment per fitxer i afirmació
        const same = t.findIndex((x) => x.nodeId === r.nodeId);
        if (same !== -1) {
          if (t[same].score >= score) return;
          t.splice(same, 1);
        }
        if (t.length < TOP_DRIVE || score > t[t.length - 1].score) {
          t.push({ id: r.id, nodeId: r.nodeId, score });
          t.sort((a, b) => b.score - a.score);
          if (t.length > TOP_DRIVE) t.pop();
        }
      });
    }
    scanned += page.length;
    cursor = page[page.length - 1].id;
    if (page.length < DRIVE_PAGE) break;
  }
  const chunkIds = Array.from(new Set(tops.flat().map((t) => t.id)));
  if (!chunkIds.length) return vecs.map(() => []);
  const chunks = await prisma.driveChunk.findMany({
    where: { id: { in: chunkIds } },
    select: { id: true, idx: true, text: true, node: { select: { id: true, nom: true, updatedAt: true } } },
  });
  const byId = new Map(chunks.map((c) => [c.id, c]));
  return tops.map((t) =>
    t.flatMap((s) => {
      const c = byId.get(s.id);
      if (!c) return [];
      return [{
        clau: "", tipus: "drive" as const, id: c.node.id, idx: c.idx, score: s.score,
        titol: c.node.nom, data: c.node.updatedAt.toISOString(), text: c.text,
      }];
    })
  );
}

// ─── Pipeline ─────────────────────────────────────────────────────────────────

/** Executa l'anàlisi `analisiId` (fila PENDENT). Mai llança: desa ERROR si falla. */
export async function runAnalisiCompromisos(analisiId: string, depsIn?: CompromisosDeps): Promise<void> {
  const analisi = await prisma.driveAnalisiCompromisos.findUnique({
    where: { id: analisiId },
    select: { id: true, nodeId: true, estat: true, solicitantId: true },
  });
  if (!analisi || analisi.estat !== "PENDENT") return;
  let deps = depsIn;
  if (!deps) {
    const { allowExternalAIForNodes } = await import("./drive-classificacio-server");
    deps = defaultDeps(!(await allowExternalAIForNodes([analisi.nodeId])));
  }

  try {
    const resultat = await analitza(analisi.id, analisi.nodeId, analisi.solicitantId, deps);
    await prisma.driveAnalisiCompromisos.update({
      where: { id: analisi.id },
      data: {
        estat: "FET",
        resultat: resultat as unknown as Prisma.InputJsonValue,
        error: null,
        model: `${deps.models.extraccio} / ${deps.models.classificacio}`,
      },
    });
    const contradiccions = resultat.totals.CONTRADICCIO;
    await notify([analisi.solicitantId], {
      tipus: "SISTEMA",
      titol: `Compromisos i coherència: «${resultat.node.nom}» analitzat`,
      cos: `${resultat.afirmacions.length} afirmacions${contradiccions ? `, ${contradiccions} possibles contradiccions` : ""}. Cal revisió humana.`,
      url: `/arxius?obrir=${encodeURIComponent(resultat.node.id)}`,
      entitatId: resultat.node.id,
    });
  } catch (err) {
    logger.error({ err, analisiId }, "[drive-compromisos] Error a l'anàlisi");
    await prisma.driveAnalisiCompromisos
      .update({
        where: { id: analisi.id },
        data: { estat: "ERROR", error: (err instanceof Error ? err.message : String(err)).slice(0, 500), resultat: Prisma.DbNull },
      })
      .catch(() => null);
  }
}

async function analitza(
  analisiId: string,
  nodeId: string,
  solicitantId: string | null,
  deps: CompromisosDeps
): Promise<CompromisosResultat> {
  if (!solicitantId) throw new Error("Anàlisi sense sol·licitant");
  const user = await prisma.user.findUnique({ where: { id: solicitantId }, select: { id: true, role: true } });
  if (!user) throw new Error("Sol·licitant inexistent");
  const acc = await getNodeAccess(user, nodeId);
  if (!acc.canView) throw new Error("Sense accés al fitxer");

  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { id: true, nom: true, textExtret: true },
  });
  if (!node) throw new Error("Fitxer no trobat");

  // Fragments: els indexats (DriveChunk) o, si no n'hi ha, el text extret fragmentat
  const indexats = await prisma.driveChunk.findMany({
    where: { nodeId },
    select: { idx: true, text: true },
    orderBy: { idx: "asc" },
    take: MAX_CHUNKS_EXTRACCIO,
  });
  const chunks = indexats.length
    ? indexats
    : chunkText(node.textExtret ?? "", { maxChunks: MAX_CHUNKS_EXTRACCIO }).map((text, idx) => ({ idx, text }));
  if (!chunks.length) throw new Error("El fitxer no té text extret. Processa'l amb IA primer.");

  const avisos: string[] = [];

  // ── Pas 1: extracció ──────────────────────────────────────────────────────
  let fets = 0, descartades = 0, fallits = 0;
  await desaProgres(analisiId, { fase: "extraccio", fet: 0, total: chunks.length });
  const perChunk = await mapLimit(chunks, EXTRACCIO_CONCURRENCIA, async (c) => {
    try {
      const raw = await deps.llm(EXTRACCIO_SYSTEM, buildExtraccioPrompt(node.nom, c.idx, c.text), { tier: "rapid", maxTokens: 2000 });
      const r = parseExtraccio(raw, c.text, c.idx);
      descartades += r.descartades;
      return r.afirmacions;
    } catch (err) {
      fallits++;
      logger.warn({ err: String(err), nodeId, idx: c.idx }, "[drive-compromisos] Extracció fallida en un fragment");
      return [];
    } finally {
      fets++;
      if (fets % 3 === 0 || fets === chunks.length) await desaProgres(analisiId, { fase: "extraccio", fet: fets, total: chunks.length });
    }
  });
  if (fallits === chunks.length) throw new Error("No s'ha pogut extreure cap afirmació (error del model)");
  if (fallits) avisos.push(`${fallits} fragments no s'han pogut analitzar.`);
  if (descartades) avisos.push(`${descartades} afirmacions descartades per no tenir una cita literal del document.`);
  const brutes = perChunk.flat();
  const afirmacions = dedupeAfirmacions(brutes, MAX_AFIRMACIONS);
  if (brutes.length > afirmacions.length && afirmacions.length === MAX_AFIRMACIONS) {
    avisos.push(`S'han analitzat les primeres ${MAX_AFIRMACIONS} afirmacions del document.`);
  }
  if (indexats.length === MAX_CHUNKS_EXTRACCIO) {
    avisos.push(`Document llarg: només s'han llegit els primers ${MAX_CHUNKS_EXTRACCIO} fragments.`);
  }

  let avaluades: AfirmacioAvaluada[] = [];
  if (afirmacions.length) {
    // ── Pas 2a: recuperació ─────────────────────────────────────────────────
    await desaProgres(analisiId, { fase: "recuperacio", fet: 0, total: afirmacions.length });
    const vecs: number[][] = [];
    for (let i = 0; i < afirmacions.length; i += 4) {
      const out = await Promise.all(afirmacions.slice(i, i + 4).map((a) => deps.embed(`${a.text}\n${a.cita}`)));
      vecs.push(...out);
    }
    const role = user.role as Role;
    const [potIntervencions, potConeixement] = await Promise.all([
      hasPermission(user.id, role, "intervencions", "VIEW"),
      hasPermission(user.id, role, "coneixement", "VIEW"),
    ]);
    if (!potIntervencions) avisos.push("No s'han consultat les intervencions (sense permís).");
    if (!potConeixement) avisos.push("No s'ha consultat la base de coneixement (sense permís).");
    let driveIds = await driveNodesVisiblesAmbChunks(user, nodeId);
    // Amb IA externa, no s'envien fragments de fitxers CONFIDENCIAL/SECRET
    if (!isLocalOnly() && (process.env.ANTHROPIC_API_KEY || process.env.DEEPSEEK_API_KEY) && driveIds.length) {
      const { getEffectiveClassificacions } = await import("./drive-classificacio-server");
      const { allowExternalAI } = await import("./drive-classificacio");
      const map = await getEffectiveClassificacions(driveIds);
      driveIds = driveIds.filter((id) => { const c = map.get(id); return !c || allowExternalAI(c); });
    }
    const [fi, fc, fd] = await Promise.all([
      potIntervencions ? fontsIntervencions(afirmacions, vecs) : afirmacions.map(() => []),
      potConeixement ? fontsConeixement(afirmacions, vecs) : afirmacions.map(() => []),
      fontsDrive(driveIds, vecs),
    ]);
    const items = afirmacions.map((afirmacio, i) => ({
      afirmacio,
      fonts: [...fi[i], ...fc[i], ...fd[i]].map((f, k) => ({ ...f, clau: `F${k + 1}` })),
    }));

    // ── Pas 2b: classificació ───────────────────────────────────────────────
    const lots: (typeof items)[] = [];
    for (let i = 0; i < items.length; i += CLASSIFICACIO_LOT) lots.push(items.slice(i, i + CLASSIFICACIO_LOT));
    let lotsFets = 0;
    await desaProgres(analisiId, { fase: "classificacio", fet: 0, total: items.length });
    for (const lot of lots) {
      // Afirmacions sense cap font: NOVA directament (no cal gastar crida)
      const senseFonts = lot.filter((x) => !x.fonts.length);
      const ambFonts = lot.filter((x) => x.fonts.length);
      avaluades.push(
        ...senseFonts.map((x) => ({
          ...x.afirmacio,
          veredicte: "NOVA" as const,
          explicacio: "No s'ha trobat cap intervenció, document de coneixement ni fitxer relacionat.",
          fonts: [],
          requereixRevisioHumana: true as const,
        }))
      );
      if (ambFonts.length) {
        let raw = "";
        try {
          raw = await deps.llm(CLASSIFICACIO_SYSTEM, buildClassificacioPrompt(ambFonts), { tier: "bo", maxTokens: 4000 });
        } catch (err) {
          logger.warn({ err: String(err), nodeId }, "[drive-compromisos] Classificació fallida en un lot");
          avisos.push("Alguna classificació ha fallat; aquestes afirmacions queden com a no verificables.");
        }
        avaluades.push(...aplicaClassificacio(raw, ambFonts));
      }
      lotsFets += lot.length;
      await desaProgres(analisiId, { fase: "classificacio", fet: lotsFets, total: items.length });
    }
    // Ordre original
    const ordre = new Map(afirmacions.map((a, i) => [a.id, i]));
    avaluades = avaluades.sort((a, b) => ordre.get(a.id)! - ordre.get(b.id)!);
  }

  return {
    versio: 1,
    generatAt: new Date().toISOString(),
    node: { id: node.id, nom: node.nom },
    models: deps.models,
    afirmacions: avaluades,
    totals: comptaVeredictes(avaluades),
    avisos,
  };
}

// ─── Lectura per a un usuari ──────────────────────────────────────────────────

/** Resultat amb les fonts que `user` no pot veure amagades (vegeu filtraPerLector). */
export async function resultatPerLector(
  user: { id: string; role: string },
  r: CompromisosResultat
): Promise<CompromisosResultat> {
  const role = user.role as Role;
  const ids = driveIdsCitats(r);
  const [intervencions, coneixement, acc] = await Promise.all([
    hasPermission(user.id, role, "intervencions", "VIEW"),
    hasPermission(user.id, role, "coneixement", "VIEW"),
    ids.length ? getNodesAccess(user, ids) : Promise.resolve(new Map<string, { canView: boolean }>()),
  ]);
  const driveVisibles = new Set(ids.filter((id) => acc.get(id)?.canView));
  return filtraPerLector(r, { intervencions, coneixement, driveVisibles });
}
