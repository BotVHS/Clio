/**
 * Junta de Govern Local — part de servidor (BD, fitxers, IA, embeddings i cerca).
 * NOMÉS servidor.
 *
 *   importarActa → desa el fitxer original (DRIVE_ROOT_PATH/plens/<espaiId>/juntes),
 *   n'extreu el text, el descompon en acords (parsejarActaJunta) i encua
 *   l'anàlisi IA (una crida per sessió amb tots els acords) i els embeddings
 *   de cada acord per al cercador.
 *
 * La cua és en memòria (poques sessions per setmana): en reiniciar Clio, les
 * sessions PENDENT/PROCESSANT es tornen a encuar (startJuntesIaWorker).
 */

import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { ensureDir, resolvePhysicalPath } from "./drive-storage";
import { extreureText } from "./municipi-plens-documents";
import { empremtaDecret } from "./municipi-decrets-duplicats";
import { safeParseJson } from "./llm";
import { decretsLLM, proveidorDecrets, pressupostCaracters } from "./runpod-llm";
import { preferenciaIaEspai } from "./municipi-ia-config";
import { generateEmbedding, getEmbeddingProvider } from "./embeddings";
import { cosineSimilarity } from "./vector-math";
import {
  analisiJuntaSchema,
  CATEGORIA_ACORD_IDS,
  construirPromptJunta,
  parsejarActaJunta,
  SYSTEM_ANALISI_JUNTA,
  textEmbeddingAcord,
  type AcordHit,
  type AcordJunta,
  type AnalisiJuntaIA,
  type JuntaDetall,
  type JuntaLlista,
  type PersonaJunta,
  type ResultatImportJunta,
  type VotsJunta,
} from "./municipi-juntes";

export const JUNTA_MAX_BYTES = 25 * 1024 * 1024;
const EXTENSIONS = [".pdf", ".docx", ".txt"];
const MAX_TEXT = 1_000_000;

export class JuntaError extends Error {}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// ─── Importació ───────────────────────────────────────────────────────────────

export async function importarActa(opts: { espaiId: string; autorId: string | null; nom: string; buffer: Buffer }): Promise<ResultatImportJunta> {
  const ext = path.extname(opts.nom).toLowerCase();
  if (!EXTENSIONS.includes(ext)) return { filename: opts.nom, ok: false, error: "Format no suportat (PDF, DOCX o TXT)" };
  if (!opts.buffer.length) return { filename: opts.nom, ok: false, error: "El fitxer és buit" };
  if (opts.buffer.length > JUNTA_MAX_BYTES) return { filename: opts.nom, ok: false, error: "Fitxer massa gran (màxim 25 MB)" };
  if (ext === ".pdf" && opts.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") return { filename: opts.nom, ok: false, error: "El fitxer no és un PDF vàlid" };

  let text = "";
  let pagines: number | null = null;
  try {
    const r = await extreureText(ext, opts.buffer);
    text = r.text.slice(0, MAX_TEXT);
    pagines = r.pagines;
  } catch (err) {
    logger.warn({ err: errorText(err) }, "[juntes] no s'ha pogut extreure el text de l'acta");
  }
  if (text.trim().length < 200) {
    return { filename: opts.nom, ok: false, error: "No s'ha pogut llegir el text de l'acta (PDF escanejat sense OCR?)" };
  }

  const contingutHash = empremtaDecret(text, opts.buffer);
  const existent = await prisma.municipiJunta.findFirst({ where: { espaiId: opts.espaiId, contingutHash }, select: { id: true, numero: true } });
  if (existent) return { filename: opts.nom, ok: false, duplicat: existent, error: "Ja importada" };

  const acta = parsejarActaJunta(text);
  if (!acta.acords.length) {
    return { filename: opts.nom, ok: false, error: "No s'ha reconegut cap acord: no sembla una acta de la Junta de Govern" };
  }
  if (acta.numero) {
    const mateix = await prisma.municipiJunta.findFirst({ where: { espaiId: opts.espaiId, numero: acta.numero }, select: { id: true, numero: true } });
    if (mateix) return { filename: opts.nom, ok: false, duplicat: mateix, error: `La sessió ${acta.numero} ja és a Clio` };
  }

  const rel = path.join("plens", opts.espaiId, "juntes", `${crypto.randomUUID()}${ext}`);
  const abs = resolvePhysicalPath(rel);
  await ensureDir(abs);
  await fs.writeFile(abs, opts.buffer);

  try {
    const importTotal = acta.acords.reduce((s, a) => s + (a.importTotal ?? 0), 0);
    const junta = await prisma.municipiJunta.create({
      data: {
        espaiId: opts.espaiId,
        numero: acta.numero,
        data: acta.data ?? new Date(),
        tipusConvocatoria: acta.tipusConvocatoria,
        durada: acta.durada,
        lloc: acta.lloc,
        assistents: acta.assistents as unknown as Prisma.InputJsonValue,
        excusats: acta.excusats as unknown as Prisma.InputJsonValue,
        text,
        fitxerNom: path.basename(opts.nom).slice(0, 200),
        path: rel,
        mida: opts.buffer.length,
        pagines,
        contingutHash,
        numAcords: acta.acords.length,
        importTotal: importTotal || null,
        autorId: opts.autorId,
        acords: {
          create: acta.acords.map((a) => ({
            espaiId: opts.espaiId,
            ordre: a.ordre,
            seccio: a.seccio,
            seccioTitol: a.seccioTitol,
            expedient: a.expedient,
            titol: a.titol.slice(0, 1000),
            resultat: a.resultat,
            tipusVotacio: a.tipusVotacio,
            tipusMajoria: a.tipusMajoria,
            vots: a.vots ? (a.vots as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
            text: a.text,
            resolucio: a.resolucio,
            importTotal: a.importTotal,
            beneficiaris: a.beneficiaris,
            categoria: a.categoria,
          })),
        },
      },
      select: { id: true, numero: true, numAcords: true },
    });
    return { filename: opts.nom, ok: true, id: junta.id, numero: junta.numero, acords: junta.numAcords };
  } catch (e) {
    await fs.unlink(abs).catch(() => null);
    throw e;
  }
}

export async function llegirFitxerJunta(rel: string): Promise<Buffer> {
  return fs.readFile(resolvePhysicalPath(rel));
}

export async function esborrarJunta(espaiId: string, id: string): Promise<boolean> {
  const j = await prisma.municipiJunta.findFirst({ where: { id, espaiId }, select: { id: true, path: true } });
  if (!j) return false;
  await prisma.municipiJunta.delete({ where: { id: j.id } });
  if (j.path) await fs.unlink(resolvePhysicalPath(j.path)).catch(() => null);
  return true;
}

// ─── Serialització ────────────────────────────────────────────────────────────

const SEL_LLISTA = {
  id: true, numero: true, data: true, tipusConvocatoria: true, numAcords: true, importTotal: true, resum: true,
  iaEstat: true, fitxerNom: true, createdAt: true,
} satisfies Prisma.MunicipiJuntaSelect;

export async function llistarJuntes(espaiId: string, opts: { desde?: Date | null; fins?: Date | null } = {}): Promise<JuntaLlista[]> {
  const where: Prisma.MunicipiJuntaWhereInput = { espaiId };
  if (opts.desde || opts.fins) where.data = { ...(opts.desde ? { gte: opts.desde } : {}), ...(opts.fins ? { lte: opts.fins } : {}) };
  const [rows, cats] = await Promise.all([
    prisma.municipiJunta.findMany({ where, orderBy: { data: "desc" }, select: SEL_LLISTA, take: 1000 }),
    prisma.municipiJuntaAcord.groupBy({ by: ["juntaId", "categoria"], where: { espaiId }, _count: { _all: true } }),
  ]);
  const perJunta = new Map<string, Record<string, number>>();
  for (const c of cats) {
    const m = perJunta.get(c.juntaId) ?? {};
    m[c.categoria ?? "ALTRE"] = (m[c.categoria ?? "ALTRE"] ?? 0) + c._count._all;
    perJunta.set(c.juntaId, m);
  }
  return rows.map((r) => ({
    ...r,
    data: r.data.toISOString(),
    createdAt: r.createdAt.toISOString(),
    categories: perJunta.get(r.id) ?? {},
  }));
}

type AcordRow = Prisma.MunicipiJuntaAcordGetPayload<{ select: typeof SEL_ACORD }>;
const SEL_ACORD = {
  id: true, juntaId: true, ordre: true, seccio: true, seccioTitol: true, expedient: true, titol: true, resultat: true,
  tipusVotacio: true, tipusMajoria: true, vots: true, text: true, resolucio: true, importTotal: true, beneficiaris: true,
  categoria: true, resum: true, rellevancia: true, ia: true,
} satisfies Prisma.MunicipiJuntaAcordSelect;

export function serialitzarAcord(a: AcordRow): AcordJunta {
  const ia = (a.ia && typeof a.ia === "object" ? a.ia : {}) as { alertes?: unknown; temes?: unknown };
  return {
    id: a.id,
    juntaId: a.juntaId,
    ordre: a.ordre,
    seccio: a.seccio,
    seccioTitol: a.seccioTitol,
    expedient: a.expedient,
    titol: a.titol,
    resultat: a.resultat,
    tipusVotacio: a.tipusVotacio,
    tipusMajoria: a.tipusMajoria,
    vots: (a.vots as VotsJunta | null) ?? null,
    text: a.text,
    resolucio: a.resolucio,
    importTotal: a.importTotal,
    beneficiaris: a.beneficiaris,
    categoria: a.categoria,
    resum: a.resum,
    rellevancia: a.rellevancia,
    alertes: Array.isArray(ia.alertes) ? (ia.alertes as Array<{ tipus: string; text: string }>) : [],
    temes: Array.isArray(ia.temes) ? (ia.temes as string[]) : [],
  };
}

export async function obtenirJunta(espaiId: string, id: string): Promise<JuntaDetall | null> {
  const j = await prisma.municipiJunta.findFirst({
    where: { id, espaiId },
    select: {
      ...SEL_LLISTA, durada: true, lloc: true, assistents: true, excusats: true, iaError: true, iaModel: true, pagines: true, path: true,
      acords: { orderBy: { ordre: "asc" }, select: SEL_ACORD },
    },
  });
  if (!j) return null;
  return {
    id: j.id,
    numero: j.numero,
    data: j.data.toISOString(),
    tipusConvocatoria: j.tipusConvocatoria,
    numAcords: j.numAcords,
    importTotal: j.importTotal,
    resum: j.resum,
    iaEstat: j.iaEstat,
    fitxerNom: j.fitxerNom,
    createdAt: j.createdAt.toISOString(),
    durada: j.durada,
    lloc: j.lloc,
    assistents: (j.assistents as PersonaJunta[] | null) ?? [],
    excusats: (j.excusats as PersonaJunta[] | null) ?? [],
    iaError: j.iaError,
    iaModel: j.iaModel,
    pagines: j.pagines,
    teFitxer: !!j.path,
    acords: j.acords.map(serialitzarAcord),
  };
}

export async function obtenirAcords(espaiId: string, ids: string[]): Promise<Array<AcordJunta & { juntaNumero: string | null; data: string }>> {
  if (!ids.length) return [];
  const rows = await prisma.municipiJuntaAcord.findMany({
    where: { espaiId, id: { in: ids.slice(0, 2000) } },
    select: { ...SEL_ACORD, junta: { select: { numero: true, data: true } } },
    orderBy: [{ junta: { data: "asc" } }, { ordre: "asc" }],
  });
  return rows.map((r) => ({ ...serialitzarAcord(r), juntaNumero: r.junta.numero, data: r.junta.data.toISOString() }));
}

// ─── Anàlisi IA ───────────────────────────────────────────────────────────────

const cua: string[] = [];
let actius = 0;
const CONCURRENCIA = 2;

function bombejar() {
  while (actius < CONCURRENCIA && cua.length) {
    const id = cua.shift()!;
    actius++;
    void analitzarJunta(id)
      .catch((err) => logger.error({ err: errorText(err), juntaId: id }, "[juntes] error inesperat analitzant"))
      .finally(() => {
        actius--;
        bombejar();
      });
  }
}

/** Encua l'anàlisi IA i els embeddings d'unes sessions (si no hi ha model, només els embeddings). */
export async function encuarJuntes(espaiId: string, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const ambModel = !!proveidorDecrets(await preferenciaIaEspai(espaiId));
  if (!ambModel) {
    void (async () => {
      for (const id of ids) await generarEmbeddingsJunta(id);
    })();
    return 0;
  }
  await prisma.municipiJunta.updateMany({ where: { espaiId, id: { in: ids }, NOT: { iaEstat: "PROCESSANT" } }, data: { iaEstat: "PENDENT", iaError: null } });
  for (const id of ids) if (!cua.includes(id)) cua.push(id);
  bombejar();
  return ids.length;
}

export async function analitzarJunta(id: string): Promise<void> {
  const j = await prisma.municipiJunta.findUnique({
    where: { id },
    select: { id: true, espaiId: true, numero: true, data: true, acords: { orderBy: { ordre: "asc" }, select: { id: true, ordre: true, expedient: true, titol: true, resultat: true, resolucio: true, text: true, importTotal: true, beneficiaris: true } } },
  });
  if (!j) return;
  await prisma.municipiJunta.update({ where: { id }, data: { iaEstat: "PROCESSANT", iaError: null } });
  try {
    const preferit = await preferenciaIaEspai(j.espaiId);
    const prov = proveidorDecrets(preferit);
    if (!prov) throw new Error("Cap model d'IA configurat");
    const prompt = construirPromptJunta(j, j.acords, Math.min(400_000, pressupostCaracters(prov.id, 8_000)));
    const r = await decretsLLM(SYSTEM_ANALISI_JUNTA, prompt, { json: true, maxTokens: 8_000, temperature: 0.2, preferit, timeoutMs: 20 * 60_000 });
    const parsed = analisiJuntaSchema.safeParse(safeParseJson(r.text));
    if (!parsed.success) throw new Error("La resposta del model no és un JSON vàlid");
    await aplicarAnalisiJunta(id, j.acords, parsed.data, r.model);
  } catch (err) {
    logger.warn({ err: errorText(err), juntaId: id }, "[juntes] l'anàlisi IA ha fallat");
    await prisma.municipiJunta.update({ where: { id }, data: { iaEstat: "ERROR", iaError: errorText(err).slice(0, 500) } }).catch(() => null);
  }
  await generarEmbeddingsJunta(id);
}

/**
 * Desa l'anàlisi d'una sessió (del model propi o enviada per MCP): fitxa de
 * cada acord (per número d'ordre) i resum de la sessió. Retorna els ordres
 * d'acord de l'anàlisi que no existeixen a la sessió.
 */
export async function aplicarAnalisiJunta(
  id: string,
  acords: Array<{ id: string; ordre: number; importTotal: number | null; beneficiaris: string[] }>,
  analisi: AnalisiJuntaIA,
  model: string | null
): Promise<{ aplicats: number; ordresDesconeguts: number[] }> {
  const perOrdre = new Map(analisi.acords.map((a) => [a.ordre, a]));
  let aplicats = 0;
  for (const a of acords) {
    const x = perOrdre.get(a.ordre);
    if (!x) continue;
    const categoria = (CATEGORIA_ACORD_IDS as readonly string[]).includes(x.categoria) ? x.categoria : undefined;
    await prisma.municipiJuntaAcord.update({
      where: { id: a.id },
      data: {
        resum: x.resum || null,
        ...(categoria ? { categoria } : {}),
        rellevancia: x.rellevancia,
        // L'import determinista (del text) té prioritat; la IA l'omple si no n'hi havia
        ...(a.importTotal == null && x.importTotal != null && x.importTotal > 0 ? { importTotal: x.importTotal } : {}),
        ...(x.beneficiaris.length && !a.beneficiaris.length ? { beneficiaris: x.beneficiaris.slice(0, 20) } : {}),
        ia: { alertes: x.alertes, temes: x.temes } as Prisma.InputJsonValue,
      },
    });
    aplicats++;
  }
  await prisma.municipiJunta.update({
    where: { id },
    data: { iaEstat: "COMPLETAT", resum: analisi.resum || null, iaModel: model, iaAt: new Date(), iaError: null },
  });
  const existents = new Set(acords.map((a) => a.ordre));
  return { aplicats, ordresDesconeguts: analisi.acords.map((a) => a.ordre).filter((o) => !existents.has(o)) };
}

export async function generarEmbeddingsJunta(juntaId: string): Promise<void> {
  const acords = await prisma.municipiJuntaAcord.findMany({
    where: { juntaId },
    select: { id: true, titol: true, resum: true, resolucio: true, text: true, beneficiaris: true, categoria: true },
  });
  const { model } = getEmbeddingProvider();
  for (const a of acords) {
    try {
      const v = await generateEmbedding(textEmbeddingAcord(a));
      await prisma.municipiJuntaAcord.update({ where: { id: a.id }, data: { embedding: v as unknown as Prisma.InputJsonValue, embeddingModel: model, embeddingAt: new Date() } });
    } catch (err) {
      // Sense embedding, l'acord continua sent cercable per paraules
      logger.warn({ err: errorText(err), acordId: a.id }, "[juntes] no s'ha pogut generar l'embedding");
      return;
    }
  }
}

let iniciat = false;
/** Reprèn les sessions que van quedar a mitges en reiniciar Clio. */
export function startJuntesIaWorker(): void {
  if (iniciat) return;
  iniciat = true;
  void prisma.municipiJunta
    .findMany({ where: { iaEstat: { in: ["PENDENT", "PROCESSANT"] } }, select: { id: true } })
    .then((rows) => {
      for (const r of rows) if (!cua.includes(r.id)) cua.push(r.id);
      bombejar();
    })
    .catch(() => null);
}

// ─── Cerca ────────────────────────────────────────────────────────────────────

function normalitza(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function extracte(text: string, termes: string[], max = 280): string {
  const t = text.replace(/\s+/g, " ");
  const n = normalitza(t);
  let i = -1;
  for (const x of termes) {
    i = n.indexOf(normalitza(x));
    if (i >= 0) break;
  }
  const inici = Math.max(0, i < 0 ? 0 : i - 80);
  return (inici > 0 ? "…" : "") + t.slice(inici, inici + max) + (t.length > inici + max ? "…" : "");
}

/** Cerca híbrida (semàntica + literal) als acords de la JGL d'un espai. */
export async function cercaAcords(
  espaiId: string,
  q: string,
  opts: { limit?: number; queryEmbedding?: number[] | null; desde?: Date | null; fins?: Date | null } = {}
): Promise<AcordHit[]> {
  const consulta = q.trim();
  if (!consulta) return [];
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const termes = consulta.split(/\s+/).filter((t) => t.length >= 3).slice(0, 8);
  let qEmb = opts.queryEmbedding;
  if (qEmb === undefined) qEmb = await generateEmbedding(consulta).catch(() => null);
  const dataWhere = opts.desde || opts.fins ? { junta: { data: { ...(opts.desde ? { gte: opts.desde } : {}), ...(opts.fins ? { lte: opts.fins } : {}) } } } : {};

  const sem = new Map<string, number>();
  if (qEmb?.length) {
    const { model } = getEmbeddingProvider();
    const rows = await prisma.municipiJuntaAcord.findMany({
      where: { espaiId, embeddingModel: model, NOT: { embeddingAt: null }, ...dataWhere },
      select: { id: true, embedding: true },
    });
    for (const r of rows) {
      if (!Array.isArray(r.embedding)) continue;
      const s = cosineSimilarity(qEmb, r.embedding as number[]);
      if (s >= 0.35) sem.set(r.id, s);
    }
  }
  const semIds = Array.from(sem.entries()).sort((a, b) => b[1] - a[1]).slice(0, limit * 3).map(([id]) => id);
  const orLit: Prisma.MunicipiJuntaAcordWhereInput[] = [
    { titol: { contains: consulta, mode: "insensitive" } },
    { expedient: { contains: consulta, mode: "insensitive" } },
    ...termes.map((t) => ({ OR: [{ titol: { contains: t, mode: "insensitive" as const } }, { resum: { contains: t, mode: "insensitive" as const } }, { text: { contains: t, mode: "insensitive" as const } }] })),
  ];
  const rows = await prisma.municipiJuntaAcord.findMany({
    where: { espaiId, ...dataWhere, OR: [{ id: { in: semIds } }, ...orLit] },
    select: { id: true, juntaId: true, expedient: true, titol: true, resum: true, categoria: true, importTotal: true, text: true, junta: { select: { numero: true, data: true } } },
    take: 500,
  });
  const hits: AcordHit[] = [];
  for (const r of rows) {
    const cos = normalitza(`${r.titol} ${r.resum ?? ""} ${r.expedient ?? ""} ${r.text}`);
    const trobats = termes.filter((t) => cos.includes(normalitza(t))).length;
    const lit = termes.length ? trobats / termes.length : cos.includes(normalitza(consulta)) ? 1 : 0;
    const s = sem.get(r.id) ?? 0;
    if (!s && !lit) continue;
    const score = s && lit ? Math.min(1, 0.7 * s + 0.3 * lit + 0.1) : s || lit * 0.85;
    hits.push({
      id: r.id,
      juntaId: r.juntaId,
      juntaNumero: r.junta.numero,
      data: r.junta.data.toISOString(),
      expedient: r.expedient,
      titol: r.titol,
      resum: r.resum,
      categoria: r.categoria,
      importTotal: r.importTotal,
      extracte: r.resum || extracte(r.text, termes.length ? termes : [consulta]),
      score,
      coincidencia: s && lit ? "ambdues" : s ? "semantica" : "literal",
    });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
