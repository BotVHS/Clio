/**
 * Motor de la Cerca Global dels plens. NOMÉS servidor.
 *
 * Híbrida: similitud semàntica (embeddings dels fragments, lib/municipi-plens-index.ts)
 * + coincidència literal dels termes de la consulta. La comparteixen la Cerca
 * ràpida (/plens/cerca), la Cerca IA (/plens/cerca-ia) i l'eina MCP `cerca_plens`.
 *
 * Els vectors d'un espai es mantenen en memòria (Float32Array) mentre l'índex no
 * canvia, per no haver de llegir i parsejar milers de JSON a cada consulta.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { generateEmbedding } from "./embeddings";
import { cosineSimilarity } from "./vector-math";
import { serialitzarRegidor } from "./municipi-grups-db";
import { dataReferenciaPle, GRUP_NO_ADSCRIT, grupEnData, mapaDe, type Regidor } from "./municipi-grups";
import { clauPeriode, nomParlant, periodeEfectiu, type Periode } from "./municipi-plens";
import { extracte, termesConsulta, type CercaHit, type CercaHitTipus } from "./municipi-plens-cerca";

export interface FiltresCerca {
  tipus?: CercaHitTipus[];
  pleId?: string | null;
  regidorId?: string | null;
  grupId?: string | null;
  /** "YYYY-MM" (inclòs) */
  desde?: string | null;
  fins?: string | null;
  limit?: number;
}

const MIN_SEMANTIC = 0.35;

interface VectorsEspai {
  signatura: string;
  ids: string[];
  vectors: Float32Array[];
}
const memoria = new Map<string, VectorsEspai>();

async function vectorsEspai(espaiId: string): Promise<VectorsEspai> {
  const [n, max] = await Promise.all([
    prisma.municipiPleFragment.count({ where: { espaiId, NOT: { embedding: { equals: Prisma.DbNull } } } }),
    prisma.municipiPle.aggregate({ where: { espaiId }, _max: { indexAt: true } }),
  ]);
  const signatura = `${n}:${max._max.indexAt?.getTime() ?? 0}`;
  const cached = memoria.get(espaiId);
  if (cached && cached.signatura === signatura) return cached;

  const rows = await prisma.municipiPleFragment.findMany({
    where: { espaiId, NOT: { embedding: { equals: Prisma.DbNull } } },
    select: { id: true, embedding: true },
  });
  const v: VectorsEspai = {
    signatura,
    ids: rows.map((r) => r.id),
    vectors: rows.map((r) => Float32Array.from(r.embedding as number[])),
  };
  memoria.set(espaiId, v);
  return v;
}

function normalitza(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function scoreLiteral(text: string, termes: string[], frase: string): number {
  if (!termes.length) return 0;
  const t = normalitza(text);
  let trobats = 0;
  for (const x of termes) if (t.includes(normalitza(x))) trobats++;
  if (!trobats) return 0;
  const base = trobats / termes.length;
  const bonusFrase = frase.length >= 6 && t.includes(normalitza(frase)) ? 0.25 : 0;
  return Math.min(1, 0.55 * base + bonusFrase + (trobats === termes.length ? 0.2 : 0));
}

function dinsPeriode(p: Periode | null, desde?: string | null, fins?: string | null): boolean {
  if (!desde && !fins) return true;
  if (!p) return false;
  const k = clauPeriode(p);
  return (!desde || k >= desde) && (!fins || k <= fins);
}

/** Cerca dins d'un espai. `potDecrets` decideix si s'inclouen els decrets. */
export async function cercaPlens(
  espaiId: string,
  q: string,
  filtres: FiltresCerca,
  opts: { potDecrets: boolean; queryEmbedding?: number[] | null }
): Promise<{ hits: CercaHit[]; mode: "hibrid" | "literal"; plensSenseIndex: number }> {
  const consulta = q.trim();
  const termes = termesConsulta(consulta);
  const tipus = new Set<CercaHitTipus>(filtres.tipus?.length ? filtres.tipus : ["transcripcio", "ple", "decret"]);
  const limit = Math.min(Math.max(filtres.limit ?? 40, 1), 100);

  // Embedding de la consulta (la Cerca IA el pot passar ja calculat)
  let qEmb: number[] | null = null;
  if (opts.queryEmbedding !== undefined) qEmb = opts.queryEmbedding;
  else if (consulta) {
    try {
      qEmb = await generateEmbedding(consulta);
    } catch {
      qEmb = null;
    }
  }

  const [plens, regidorsRaw, grups, plensSenseIndex] = await Promise.all([
    prisma.municipiPle.findMany({
      where: { espaiId, estat: "COMPLETAT", ...(filtres.pleId ? { id: filtres.pleId } : {}) },
      select: { id: true, titol: true, dataPle: true, periodeAny: true, periodeMes: true, parlants: true, parlantsRegidors: true, segmentsRegidors: true },
    }),
    prisma.municipiRegidor.findMany({ where: { espaiId }, include: { adscripcions: true } }),
    prisma.municipiGrup.findMany({ where: { espaiId }, select: { id: true, nom: true, sigles: true, color: true } }),
    prisma.municipiPle.count({ where: { espaiId, estat: "COMPLETAT", indexAt: null } }),
  ]);
  const regidors = new Map<string, Regidor>(regidorsRaw.map((r) => [r.id, serialitzarRegidor(r)]));
  const grupPerId = new Map(grups.map((g) => [g.id, g]));
  const plePerId = new Map(
    plens
      .map((p) => {
        const dataPle = p.dataPle?.toISOString() ?? null;
        const periode = periodeEfectiu({ periodeAny: p.periodeAny, periodeMes: p.periodeMes, dataPle });
        return [p.id, { ...p, dataIso: dataPle, periode, ref: dataReferenciaPle({ dataPle, periodeAny: periode?.any, periodeMes: periode?.mes }) }] as const;
      })
      .filter(([, p]) => dinsPeriode(p.periode, filtres.desde, filtres.fins))
  );

  // Semàntica: tots els vectors de l'espai (en memòria)
  const semPerId = new Map<string, number>();
  if (qEmb && (tipus.has("transcripcio") || tipus.has("ple"))) {
    const v = await vectorsEspai(espaiId);
    const q32 = Float32Array.from(qEmb);
    for (let i = 0; i < v.ids.length; i++) {
      const s = cosineSimilarity(q32 as unknown as number[], v.vectors[i] as unknown as number[]);
      if (s >= MIN_SEMANTIC) semPerId.set(v.ids[i], s);
    }
  }

  // Literal: fragments que contenen algun terme (filtre a la BD) + candidats semàntics
  const orTermes = termes.slice(0, 6).map((t) => ({ text: { contains: t, mode: "insensitive" as const } }));
  const candidats = await prisma.municipiPleFragment.findMany({
    where: {
      espaiId,
      pleId: { in: Array.from(plePerId.keys()) },
      tipus: { in: [...(tipus.has("transcripcio") ? ["TRANSCRIPCIO"] : []), ...(tipus.has("ple") ? ["META"] : [])] },
      OR: [{ id: { in: Array.from(semPerId.keys()).slice(0, 5000) } }, ...(orTermes.length ? orTermes : [])],
    },
    select: { id: true, pleId: true, tipus: true, segInici: true, segFi: true, speaker: true, inici: true, fi: true, text: true },
    take: 3000,
  });

  const hits: CercaHit[] = [];
  for (const f of candidats) {
    const ple = plePerId.get(f.pleId);
    if (!ple) continue;
    const sem = semPerId.get(f.id) ?? 0;
    const lit = scoreLiteral(f.text, termes, consulta);
    if (!sem && !lit) continue;
    const score = sem && lit ? Math.min(1, 0.7 * sem + 0.3 * lit + 0.1) : sem ? sem : lit * 0.85;
    const coincidencia: CercaHit["coincidencia"] = sem && lit ? "ambdues" : sem ? "semantica" : "literal";

    let regidor: CercaHit["regidor"] = null;
    let parlant: string | null = null;
    if (f.tipus === "TRANSCRIPCIO") {
      const forcat = mapaDe(ple.segmentsRegidors)[String(f.segInici)];
      const rid = forcat !== undefined ? forcat || null : f.speaker ? mapaDe(ple.parlantsRegidors)[f.speaker] || null : null;
      const r = rid ? regidors.get(rid) : undefined;
      if (r) {
        const g = grupEnData(r, ple.ref);
        const grup = g && g !== GRUP_NO_ADSCRIT ? grupPerId.get(g) : undefined;
        regidor = {
          id: r.id,
          nom: r.nom,
          grupId: g,
          grupNom: g === GRUP_NO_ADSCRIT ? "No adscrit/a" : grup ? grup.sigles || grup.nom : null,
          color: grup?.color ?? null,
        };
      } else {
        parlant = nomParlant(f.speaker, mapaDe(ple.parlants));
      }
      if (filtres.regidorId && regidor?.id !== filtres.regidorId) continue;
      if (filtres.grupId && regidor?.grupId !== filtres.grupId) continue;
    } else if (filtres.regidorId || filtres.grupId) {
      continue;
    }

    hits.push({
      tipus: f.tipus === "META" ? "ple" : "transcripcio",
      id: f.id,
      pleId: f.pleId,
      titol: ple.titol || "Ple sense títol",
      text: extracte(f.text, termes),
      inici: f.tipus === "META" ? null : f.inici,
      fi: f.tipus === "META" ? null : f.fi,
      regidor,
      parlant,
      dataPle: ple.dataIso,
      periodeAny: ple.periode?.any ?? null,
      periodeMes: ple.periode?.mes ?? null,
      ruta: f.tipus === "META" ? `/plens/${f.pleId}` : `/plens/${f.pleId}?t=${Math.floor(f.inici)}`,
      score,
      coincidencia,
    });
  }

  // Decrets (embeddings existents + coincidència literal al títol/resum)
  if (opts.potDecrets && tipus.has("decret") && !filtres.pleId && !filtres.regidorId && !filtres.grupId) {
    const decrets = await prisma.municipiDecret.findMany({
      where: { espaiId },
      select: { id: true, titol: true, numero: true, data: true, resum: true, embedding: true },
    });
    for (const d of decrets) {
      const k = `${d.data.getUTCFullYear()}-${String(d.data.getUTCMonth() + 1).padStart(2, "0")}`;
      if ((filtres.desde && k < filtres.desde) || (filtres.fins && k > filtres.fins)) continue;
      const sem = qEmb && Array.isArray(d.embedding) ? cosineSimilarity(qEmb, d.embedding as number[]) : 0;
      const lit = scoreLiteral(`${d.numero ?? ""} ${d.titol} ${d.resum ?? ""}`, termes, consulta);
      if (sem < MIN_SEMANTIC && !lit) continue;
      const s = sem >= MIN_SEMANTIC && lit ? Math.min(1, 0.7 * sem + 0.3 * lit + 0.1) : sem >= MIN_SEMANTIC ? sem : lit * 0.85;
      hits.push({
        tipus: "decret", id: d.id, pleId: null, titol: d.numero ? `${d.numero} · ${d.titol}` : d.titol,
        text: extracte(d.resum ?? d.titol, termes), inici: null, fi: null, regidor: null, parlant: null,
        dataPle: d.data.toISOString(), periodeAny: null, periodeMes: null, ruta: `/decrets/${d.id}`,
        score: s, coincidencia: sem >= MIN_SEMANTIC && lit ? "ambdues" : sem >= MIN_SEMANTIC ? "semantica" : "literal",
      });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return { hits: hits.slice(0, limit), mode: qEmb ? "hibrid" : "literal", plensSenseIndex };
}
