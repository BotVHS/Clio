/**
 * Altaveu v3 (F7, P6) — carpetes, col·leccions i etiquetes de la biblioteca de
 * mitjans. NOMÉS servidor (Prisma). Visibilitat com VideoRecurs: PRIVAT (del
 * propietari), ESPAI (tots els de l'espai municipal) o ORGANITZACIO.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "../../prisma";
import { nivellAlMenys, type ContextAltaveu } from "../acces";
import type { CarpetaResum } from "../api";

const CAP = { id: { in: [] as string[] } };

function espaisVisibles(ctx: ContextAltaveu): string[] {
  return Array.from(ctx.espais.entries()).filter(([, e]) => e.nivell !== "NONE").map(([id]) => id);
}

/** Carpetes que l'usuari veu */
export function filtreCarpetesVisibles(ctx: ContextAltaveu): Prisma.VideoCarpetaWhereInput {
  const or: Prisma.VideoCarpetaWhereInput[] = [];
  const espais = espaisVisibles(ctx);
  if (espais.length) or.push({ espaiMunicipalId: { in: espais }, OR: [{ visibilitat: { not: "PRIVAT" } }, { propietariId: ctx.userId }] });
  if (ctx.global !== "NONE") {
    const sense: Prisma.VideoCarpetaWhereInput[] = [{ propietariId: ctx.userId }];
    if (nivellAlMenys(ctx.globalOrganitzacio, "VIEW")) sense.push({ visibilitat: "ORGANITZACIO" });
    or.push({ espaiMunicipalId: null, OR: sense });
  }
  return or.length ? { OR: or } : CAP;
}

/** Pot editar (reanomenar, eliminar, afegir-hi mitjans) */
export function potEditarCarpeta(ctx: ContextAltaveu, c: { propietariId: string | null; espaiMunicipalId: string | null; visibilitat: string }): boolean {
  if (c.propietariId === ctx.userId) return true;
  if (c.espaiMunicipalId) return ctx.espais.get(c.espaiMunicipalId)?.nivell === "EDIT" && c.visibilitat !== "PRIVAT";
  return c.visibilitat === "ORGANITZACIO" && ctx.globalOrganitzacio === "EDIT";
}

export type CarpetaRow = Prisma.VideoCarpetaGetPayload<{ include: { _count: { select: { recursos: true } } } }>;

export function carpetaResum(c: CarpetaRow, ctx: ContextAltaveu): CarpetaResum {
  return { id: c.id, nom: c.nom, tipus: c.tipus === "COLLECCIO" ? "COLLECCIO" : "CARPETA", pareId: c.pareId, color: c.color, recursos: c._count.recursos, editable: potEditarCarpeta(ctx, c) };
}

/** Etiquetes netes: sense espais sobrers, sense duplicats (sense distingir majúscules), ≤ 30 */
export function normalitzaEtiquetes(xs: string[]): string[] {
  const vist = new Set<string>();
  const out: string[] = [];
  for (const x of xs) {
    const t = x.trim().replace(/\s+/g, " ").slice(0, 40);
    const k = t.toLocaleLowerCase("ca");
    if (!t || vist.has(k)) continue;
    vist.add(k);
    out.push(t);
  }
  return out.slice(0, 30);
}

/** Substitueix les carpetes d'un recurs (només les visibles i editables per l'usuari). Retorna un error o null. */
export async function assignaCarpetes(ctx: ContextAltaveu, recursId: string, carpetes: string[]): Promise<string | null> {
  const ids = Array.from(new Set(carpetes));
  const visibles = await prisma.videoCarpeta.findMany({ where: { AND: [filtreCarpetesVisibles(ctx), { id: { in: ids } }] }, select: { id: true, propietariId: true, espaiMunicipalId: true, visibilitat: true } });
  if (visibles.length !== ids.length || visibles.some((c) => !potEditarCarpeta(ctx, c))) return "Alguna carpeta no existeix o no la pots fer servir";
  // Les carpetes que l'usuari no veu (d'altres) es conserven
  const actuals = await prisma.videoCarpetaRecurs.findMany({ where: { recursId }, select: { carpetaId: true } });
  const visiblesTotes = new Set((await prisma.videoCarpeta.findMany({ where: { AND: [filtreCarpetesVisibles(ctx), { id: { in: actuals.map((a) => a.carpetaId) } }] }, select: { id: true } })).map((c) => c.id));
  const treu = actuals.map((a) => a.carpetaId).filter((id) => visiblesTotes.has(id) && !ids.includes(id));
  const afegeix = ids.filter((id) => !actuals.some((a) => a.carpetaId === id));
  await prisma.$transaction([
    prisma.videoCarpetaRecurs.deleteMany({ where: { recursId, carpetaId: { in: treu } } }),
    ...afegeix.map((carpetaId) => prisma.videoCarpetaRecurs.create({ data: { carpetaId, recursId } })),
  ]);
  return null;
}
