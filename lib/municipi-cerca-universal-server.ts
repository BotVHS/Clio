/**
 * Cercador universal d'un espai municipal — motor (NOMÉS servidor).
 * Reutilitza la cerca dels plens (transcripcions, ordres del dia i decrets) i
 * la dels acords de la JGL amb un sol embedding de la consulta.
 */

import { prisma } from "./prisma";
import { generateEmbedding } from "./embeddings";
import { cercaPlens } from "./municipi-plens-cerca-server";
import { cercaAcords } from "./municipi-juntes-server";
import type { FontCerca, HitUniversal } from "./municipi-cerca-universal";

export async function cercaUniversalMunicipi(
  espaiId: string,
  q: string,
  opts: { fonts: Set<FontCerca>; desde?: Date | null; fins?: Date | null; limit?: number }
): Promise<{ hits: HitUniversal[]; perFont: Partial<Record<FontCerca, number>>; mode: "hibrid" | "literal" }> {
  const consulta = q.trim();
  const limit = Math.min(Math.max(opts.limit ?? 60, 1), 150);
  if (!consulta) return { hits: [], perFont: {}, mode: "literal" };
  const qEmb = await generateEmbedding(consulta).catch(() => null);
  const ym = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 7) : null);

  const tipusPlens = [
    ...(opts.fonts.has("TRANSCRIPCIO") ? (["transcripcio"] as const) : []),
    ...(opts.fonts.has("PLE") ? (["ple"] as const) : []),
    ...(opts.fonts.has("DECRET") ? (["decret"] as const) : []),
  ];

  const [plens, acords, compromisos] = await Promise.all([
    tipusPlens.length
      ? cercaPlens(espaiId, consulta, { tipus: [...tipusPlens], limit: 100, desde: ym(opts.desde), fins: ym(opts.fins) }, { potDecrets: opts.fonts.has("DECRET"), queryEmbedding: qEmb })
      : Promise.resolve({ hits: [] }),
    opts.fonts.has("JUNTA") ? cercaAcords(espaiId, consulta, { limit: 100, queryEmbedding: qEmb, desde: opts.desde, fins: opts.fins }) : Promise.resolve([]),
    opts.fonts.has("COMPROMIS")
      ? prisma.municipiCompromis.findMany({
          where: {
            espaiId,
            OR: consulta
              .split(/\s+/)
              .filter((t) => t.length >= 3)
              .slice(0, 6)
              .flatMap((t) => [{ text: { contains: t, mode: "insensitive" as const } }, { tema: { contains: t, mode: "insensitive" as const } }, { cita: { contains: t, mode: "insensitive" as const } }]),
          },
          select: { id: true, numero: true, text: true, tema: true, estat: true, createdAt: true, pleId: true, inici: true, ple: { select: { dataPle: true } } },
          take: 50,
        })
      : Promise.resolve([]),
  ]);

  const hits: HitUniversal[] = [];
  for (const h of plens.hits) {
    const font: FontCerca = h.tipus === "decret" ? "DECRET" : h.tipus === "ple" ? "PLE" : "TRANSCRIPCIO";
    hits.push({
      font, id: h.id, titol: h.titol, text: h.text, data: h.dataPle, ruta: h.ruta, score: h.score, coincidencia: h.coincidencia,
      regidor: h.regidor ? { nom: h.regidor.nom, grupNom: h.regidor.grupNom, color: h.regidor.color } : null,
      parlant: h.parlant, inici: h.inici,
    });
  }
  for (const a of acords) {
    hits.push({
      font: "JUNTA", id: a.id, titol: a.titol, text: a.extracte, data: a.data, ruta: `/juntes/${a.juntaId}?acord=${a.id}`,
      score: a.score, coincidencia: a.coincidencia, categoria: a.categoria, importTotal: a.importTotal,
      referencia: [a.juntaNumero, a.expedient ? `Exp. ${a.expedient}` : null].filter(Boolean).join(" · ") || null,
    });
  }
  const termes = consulta.split(/\s+/).filter((t) => t.length >= 3).map((t) => t.toLowerCase());
  for (const c of compromisos) {
    const txt = `${c.text} ${c.tema ?? ""}`.toLowerCase();
    const lit = termes.length ? termes.filter((t) => txt.includes(t)).length / termes.length : 0;
    if (!lit) continue;
    hits.push({
      font: "COMPROMIS", id: c.id, titol: `Compromís #${String(c.numero).padStart(3, "0")}`, text: c.text,
      data: (c.ple.dataPle ?? c.createdAt).toISOString(), ruta: `/plens/${c.pleId}${c.inici != null ? `?t=${Math.floor(c.inici)}` : ""}`,
      score: lit * 0.8, coincidencia: "literal", estat: c.estat,
    });
  }
  const perFont: Partial<Record<FontCerca, number>> = {};
  for (const h of hits) perFont[h.font] = (perFont[h.font] ?? 0) + 1;
  hits.sort((a, b) => b.score - a.score);
  return { hits: hits.slice(0, limit), perFont, mode: qEmb ? "hibrid" : "literal" };
}
