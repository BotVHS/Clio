/**
 * Cursors de represa de la càrrega de l'històric (ParlamentSyncCursor). NOMÉS servidor.
 *
 * Cada font hi desa, per espai + clau + legislatura, fins on ha arribat
 * (offset, pàgina, data...). Les execucions successives continuen des d'allà
 * fins que el cursor és complet; a partir d'aleshores la font només fa
 * l'incremental. El mode HISTORIC («Recarrega l'històric») els reinicia.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import type { CursorSalut } from "./parlament-sync-tipus";

export interface CursorSync<T = Record<string, unknown>> {
  cursor: T;
  complet: boolean;
  pendents: number | null;
  total: number | null;
}

type Clau = { espaiId: string; font: string; clau: string; legislatura: string };

const unic = (k: Clau) => ({ espaiId_font_clau_legislatura: { espaiId: k.espaiId, font: k.font, clau: k.clau, legislatura: k.legislatura } });

export async function llegeixCursor<T extends Record<string, unknown>>(k: Clau, inicial: T): Promise<CursorSync<T>> {
  const c = await prisma.parlamentSyncCursor.findUnique({ where: unic(k) });
  if (!c) return { cursor: inicial, complet: false, pendents: null, total: null };
  const v = c.cursor && typeof c.cursor === "object" && !Array.isArray(c.cursor) ? (c.cursor as T) : inicial;
  return { cursor: { ...inicial, ...v }, complet: c.complet, pendents: c.pendents, total: c.total };
}

/** Desa l'avanç d'un cursor (i neteja l'error). */
export async function desaCursor(
  k: Clau,
  d: { cursor?: Record<string, unknown>; complet?: boolean; pendents?: number | null; total?: number | null }
): Promise<void> {
  const data = {
    ...(d.cursor !== undefined && { cursor: d.cursor as Prisma.InputJsonValue }),
    ...(d.complet !== undefined && { complet: d.complet }),
    ...(d.pendents !== undefined && { pendents: d.pendents }),
    ...(d.total !== undefined && { total: d.total }),
    okAt: new Date(),
    error: null,
    errorAt: null,
  };
  await prisma.parlamentSyncCursor.upsert({ where: unic(k), create: { ...k, ...data }, update: data });
}

/** Anota un error al cursor (sense moure'l). */
export async function errorCursor(k: Clau, error: unknown): Promise<void> {
  const missatge = (error instanceof Error ? error.message : String(error)).slice(0, 500);
  await prisma.parlamentSyncCursor
    .upsert({ where: unic(k), create: { ...k, error: missatge, errorAt: new Date() }, update: { error: missatge, errorAt: new Date() } })
    .catch(() => null);
}

/** Reinicia tots els cursors d'una font d'un espai (mode HISTORIC). */
export async function reiniciaCursors(espaiId: string, font: string): Promise<number> {
  const r = await prisma.parlamentSyncCursor.updateMany({
    where: { espaiId, font },
    data: { cursor: Prisma.DbNull, complet: false, pendents: null, error: null, errorAt: null },
  });
  return r.count;
}

export async function cursorsFont(espaiId: string, font: string): Promise<CursorSalut[]> {
  const cs = await prisma.parlamentSyncCursor.findMany({ where: { espaiId, font }, orderBy: [{ legislatura: "desc" }, { clau: "asc" }] });
  return cs.map((c) => ({
    clau: c.clau,
    legislatura: c.legislatura,
    complet: c.complet,
    pendents: c.pendents,
    actualitzat: (c.okAt ?? c.updatedAt).toISOString(),
    error: c.error,
  }));
}
