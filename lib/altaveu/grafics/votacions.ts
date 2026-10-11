/**
 * Altaveu v3 (P5, E2) — LECTOR DE VOTACIONS de l'anàlisi del ple
 * (`MunicipiPle.analisi.votacions`, PleAnalisiIA a lib/municipi-grups.ts) amb
 * els colors dels grups municipals, per omplir la capa «grafic-dades» de tipus
 * «votacio». NOMÉS servidor. Només els plens dels espais on l'usuari té Altaveu.
 */

import { prisma } from "../../prisma";
import type { PleAnalisiIA } from "../../municipi-grups";
import type { ContextAltaveu } from "../acces";
import type { PropsGraficDades } from "../capes/grafic-dades";

export interface VotacioPle {
  index: number;
  punt: string;
  resultat: "APROVAT" | "REBUTJAT" | "RETIRAT" | "ALTRE";
  /** temps del ple (s), si l'anàlisi el té */
  inici: number | null;
  votacio: NonNullable<PropsGraficDades["votacio"]>;
}

export interface PleAmbVotacions {
  id: string;
  titol: string;
  data: string | null;
  slug: string;
  n: number;
}

function votacionsDe(analisi: unknown): PleAnalisiIA["votacions"] {
  const a = analisi as Partial<PleAnalisiIA> | null;
  return Array.isArray(a?.votacions) ? a!.votacions.filter((v) => v && typeof v.punt === "string" && v.vots && typeof v.vots === "object") : [];
}

/** Plens recents (dels espais de l'usuari) que tenen votacions a l'anàlisi */
export async function plensAmbVotacions(ctx: ContextAltaveu): Promise<PleAmbVotacions[]> {
  const espais = Array.from(ctx.espais.entries());
  if (!espais.length) return [];
  const slugs = new Map(espais.map(([id, e]) => [id, e.slug]));
  const rows = await prisma.municipiPle.findMany({
    where: { espaiId: { in: espais.map(([id]) => id) }, analisiAt: { not: null } },
    orderBy: [{ dataPle: "desc" }],
    take: 60,
    select: { id: true, titol: true, dataPle: true, espaiId: true, analisi: true },
  });
  return rows
    .map((p) => ({ id: p.id, titol: p.titol ?? "Ple", data: p.dataPle?.toISOString().slice(0, 10) ?? null, slug: slugs.get(p.espaiId) ?? "", n: votacionsDe(p.analisi).length }))
    .filter((p) => p.n > 0)
    .slice(0, 30);
}

/** Votacions d'un ple, amb els grups (nom curt, color i vots per regidors actius) */
export async function votacionsDePle(ctx: ContextAltaveu, pleId: string): Promise<VotacioPle[] | null> {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(pleId)) return null;
  const ple = await prisma.municipiPle.findUnique({ where: { id: pleId }, select: { espaiId: true, analisi: true } });
  if (!ple || !ctx.espais.has(ple.espaiId)) return null;
  const [grups, regidors] = await Promise.all([
    prisma.municipiGrup.findMany({ where: { espaiId: ple.espaiId }, select: { id: true, nom: true, sigles: true, color: true, ordre: true }, orderBy: { ordre: "asc" } }),
    prisma.municipiRegidor.findMany({ where: { espaiId: ple.espaiId, actiu: true, noAdscrit: false }, select: { grupId: true } }),
  ]);
  const escons = new Map<string, number>();
  for (const r of regidors) if (r.grupId) escons.set(r.grupId, (escons.get(r.grupId) ?? 0) + 1);
  const perId = new Map(grups.map((g) => [g.id, g]));
  return votacionsDe(ple.analisi).map((v, index) => ({
    index,
    punt: v.punt.slice(0, 200),
    resultat: v.resultat,
    inici: typeof v.inici === "number" ? v.inici : null,
    votacio: {
      punt: v.punt.slice(0, 200),
      resultat: v.resultat,
      grups: Object.entries(v.vots)
        .filter(([gid]) => perId.has(gid))
        .sort(([a], [b]) => (perId.get(a)!.ordre ?? 0) - (perId.get(b)!.ordre ?? 0))
        .slice(0, 20)
        .map(([gid, vot]) => {
          const g = perId.get(gid)!;
          return { nom: (g.sigles || g.nom).slice(0, 60), color: /^#[0-9a-fA-F]{6}$/.test(g.color) ? g.color : "#64748B", vot, vots: Math.min(100, escons.get(gid) ?? 1) };
        }),
    },
  }));
}
