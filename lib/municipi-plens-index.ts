/**
 * Índex de la Cerca Global dels plens: fragments de transcripció + embeddings.
 * NOMÉS servidor.
 *
 * Cada transcripció es talla en fragments de ~1-3 frases (respectant els canvis
 * de parlant) i se'n genera l'embedding amb el mateix servei que les
 * intervencions (lib/embeddings.ts: Ollama o OpenAI-compatible). Un fragment
 * META recull el títol, la descripció i l'ordre del dia del ple.
 *
 * La indexació és en segon pla i en sèrie (una crida d'embedding rere l'altra)
 * per no saturar el proveïdor local. Si el proveïdor falla, els fragments es
 * desen igualment sense embedding (la cerca literal continua funcionant) i un
 * nou "Genera l'índex" completa els que falten.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { generateEmbedding, getEmbeddingProvider } from "./embeddings";
import { formatPeriode, periodeEfectiu, type PleSegment, type PleTranscripcio } from "./municipi-plens";

const OBJECTIU_CHARS = 600;
const MAX_CHARS = 900;
const PAUSA_TALL = 8;

export interface FragmentNou {
  ordre: number;
  segInici: number;
  segFi: number;
  speaker: string | null;
  inici: number;
  fi: number;
  text: string;
}

/** Talla els segments en fragments (part pura, testejada). */
export function fragmentarSegments(segments: PleSegment[]): FragmentNou[] {
  const out: FragmentNou[] = [];
  let actual: FragmentNou | null = null;
  let speaker: string | null = null;
  const tanca = () => {
    if (actual && actual.text.trim()) out.push({ ...actual, text: actual.text.trim() });
    actual = null;
  };
  segments.forEach((s, i) => {
    const text = s.text.trim();
    if (!text) return;
    if (actual) {
      const cur: FragmentNou = actual;
      const canviParlant = s.speaker !== speaker;
      const pausa = s.start - cur.fi > PAUSA_TALL;
      const llarg = cur.text.length >= OBJECTIU_CHARS;
      const excedeix = cur.text.length + text.length > MAX_CHARS;
      // Un fragment no barreja parlants ni salta pauses llargues
      if (excedeix || llarg || canviParlant || pausa) tanca();
    }
    if (!actual) {
      actual = { ordre: out.length, segInici: i, segFi: i, speaker: s.speaker, inici: s.start, fi: s.end, text };
      speaker = s.speaker;
    } else {
      const cur: FragmentNou = actual;
      cur.text += ` ${text}`;
      cur.segFi = i;
      cur.fi = Math.max(cur.fi, s.end);
    }
  });
  tanca();
  return out.map((f, i) => ({ ...f, ordre: i }));
}

/** Text del fragment META (títol, descripció, ordre del dia). */
export function textMeta(p: { titol: string | null; descripcio: string | null; ordreDia: string | null }): string | null {
  const parts = [p.titol && `Títol: ${p.titol}`, p.descripcio && `Descripció: ${p.descripcio}`, p.ordreDia && `Ordre del dia:\n${p.ordreDia}`].filter(Boolean);
  return parts.length ? (parts.join("\n") as string).slice(0, 8000) : null;
}

function prefixPle(p: { titol: string | null; dataPle: Date | null; periodeAny: number | null; periodeMes: number | null }): string {
  const periode = periodeEfectiu({ periodeAny: p.periodeAny, periodeMes: p.periodeMes, dataPle: p.dataPle });
  return `Ple municipal${periode ? ` de ${formatPeriode(periode)}` : ""}${p.titol ? ` — ${p.titol}` : ""}`;
}

async function embed(text: string): Promise<{ v: number[] | null; model: string }> {
  const { model } = getEmbeddingProvider();
  try {
    return { v: await generateEmbedding(text.slice(0, 4000)), model };
  } catch (err) {
    logger.warn({ err: String(err) }, "[plens-index] No s'ha pogut generar l'embedding");
    return { v: null, model };
  }
}

/**
 * (Re)indexa un ple: si la transcripció ha canviat des de l'última indexació,
 * refà els fragments; si no, només completa els embeddings que falten.
 */
export async function indexarPle(pleId: string): Promise<{ fragments: number; ambEmbedding: number }> {
  const ple = await prisma.municipiPle.findUnique({
    where: { id: pleId },
    select: {
      id: true, espaiId: true, estat: true, titol: true, descripcio: true, ordreDia: true, dataPle: true,
      periodeAny: true, periodeMes: true, transcripcio: true, completatAt: true, indexAt: true,
    },
  });
  if (!ple || ple.estat !== "COMPLETAT") return { fragments: 0, ambEmbedding: 0 };
  const t = ple.transcripcio as unknown as PleTranscripcio | null;
  if (!t?.segments?.length) return { fragments: 0, ambEmbedding: 0 };

  const desfasat = !ple.indexAt || (ple.completatAt && ple.completatAt > ple.indexAt);
  if (desfasat) {
    const frags = fragmentarSegments(t.segments);
    await prisma.$transaction([
      prisma.municipiPleFragment.deleteMany({ where: { pleId, tipus: "TRANSCRIPCIO" } }),
      prisma.municipiPleFragment.createMany({
        data: frags.map((f) => ({ ...f, pleId, espaiId: ple.espaiId, tipus: "TRANSCRIPCIO" })),
      }),
    ]);
  }
  await actualitzarMeta(pleId, { senseEmbedding: true });

  const prefix = prefixPle(ple);
  const pendents = await prisma.municipiPleFragment.findMany({
    where: { pleId, embedding: { equals: Prisma.DbNull } },
    select: { id: true, text: true },
    orderBy: { ordre: "asc" },
  });
  let fallades = 0;
  for (const f of pendents) {
    const { v, model } = await embed(`${prefix}\n${f.text}`);
    if (!v) {
      // Proveïdor caigut: no insistim fragment rere fragment
      if (++fallades >= 3) break;
      continue;
    }
    await prisma.municipiPleFragment.update({ where: { id: f.id }, data: { embedding: v as unknown as Prisma.InputJsonValue, embeddingModel: model } });
  }

  await prisma.municipiPle.update({ where: { id: pleId }, data: { indexAt: new Date() } });
  const [fragments, ambEmbedding] = await Promise.all([
    prisma.municipiPleFragment.count({ where: { pleId } }),
    prisma.municipiPleFragment.count({ where: { pleId, NOT: { embedding: { equals: Prisma.DbNull } } } }),
  ]);
  return { fragments, ambEmbedding };
}

/** Refà el fragment META (títol, descripció, ordre del dia) d'un ple. */
export async function actualitzarMeta(pleId: string, opts: { senseEmbedding?: boolean } = {}): Promise<void> {
  const ple = await prisma.municipiPle.findUnique({
    where: { id: pleId },
    select: { id: true, espaiId: true, titol: true, descripcio: true, ordreDia: true, dataPle: true, periodeAny: true, periodeMes: true, duradaSegons: true },
  });
  if (!ple) return;
  const text = textMeta(ple);
  await prisma.municipiPleFragment.deleteMany({ where: { pleId, tipus: "META" } });
  if (!text) return;
  const e = opts.senseEmbedding ? { v: null, model: null } : await embed(`${prefixPle(ple)}\n${text}`);
  await prisma.municipiPleFragment.create({
    data: {
      pleId, espaiId: ple.espaiId, tipus: "META", ordre: -1, segInici: -1, segFi: -1, inici: 0, fi: ple.duradaSegons ?? 0, text,
      ...(e.v ? { embedding: e.v as unknown as Prisma.InputJsonValue, embeddingModel: e.model } : {}),
    },
  });
}

// ─── Cua en sèrie (en memòria) ────────────────────────────────────────────────

const cua: string[] = [];
let corrent = false;

async function bombejar(): Promise<void> {
  if (corrent) return;
  corrent = true;
  try {
    while (cua.length) {
      const id = cua.shift()!;
      try {
        const r = await indexarPle(id);
        logger.info({ pleId: id, ...r }, "[plens-index] Ple indexat");
      } catch (err) {
        logger.warn({ err, pleId: id }, "[plens-index] Error indexant el ple");
      }
    }
  } finally {
    corrent = false;
  }
}

/** Encua la indexació d'un ple (idempotent). */
export function encuarIndexacio(pleId: string): void {
  if (!cua.includes(pleId)) cua.push(pleId);
  void bombejar();
}

/** Plens completats sense índex (o amb fragments sense embedding) d'un espai. */
export async function plensPerIndexar(espaiId?: string): Promise<string[]> {
  const [senseIndex, ambForats] = await Promise.all([
    prisma.municipiPle.findMany({
      where: { ...(espaiId ? { espaiId } : {}), estat: "COMPLETAT", OR: [{ indexAt: null }] },
      select: { id: true },
    }),
    prisma.municipiPleFragment.findMany({
      where: { ...(espaiId ? { espaiId } : {}), embedding: { equals: Prisma.DbNull } },
      select: { pleId: true },
      distinct: ["pleId"],
    }),
  ]);
  return Array.from(new Set([...senseIndex.map((p) => p.id), ...ambForats.map((f) => f.pleId)]));
}
