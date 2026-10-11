/**
 * Altaveu v3 (F3, P6) — historial de versions d'un projecte. NOMÉS servidor.
 * Una versió és una instantània de l'edició DESADA (VideoProjecteVersio):
 * automàtica (el client la demana cada N minuts si hi ha canvis; com a màxim
 * una per revisió) o manual amb nom. Es conserven les 40 automàtiques més
 * recents i totes les manuals (màx. 100).
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import type { VersioDetall, VersioResum } from "./api";
import { parseEdicio } from "./edicio";

export const MAX_AUTOMATIQUES = 40;
export const MAX_MANUALS = 100;

export const SELECT_VERSIO = { id: true, revisio: true, nom: true, automatica: true, autorId: true, createdAt: true } satisfies Prisma.VideoProjecteVersioSelect;
type FilaVersio = Prisma.VideoProjecteVersioGetPayload<{ select: typeof SELECT_VERSIO }>;

export async function resumsVersions(files: FilaVersio[]): Promise<VersioResum[]> {
  const autors = new Map((await prisma.user.findMany({ where: { id: { in: Array.from(new Set(files.map((f) => f.autorId).filter((x): x is string => !!x))) } }, select: { id: true, name: true } })).map((u) => [u.id, { id: u.id, name: u.name ?? "" }]));
  return files.map((f) => ({ id: f.id, revisio: f.revisio, nom: f.nom, automatica: f.automatica, autor: f.autorId ? autors.get(f.autorId) ?? null : null, createdAt: f.createdAt.toISOString() }));
}

/** Crea una versió de l'edició desada actual. Null si és automàtica i ja n'hi ha una d'aquesta revisió. */
export async function creaVersio(projecteId: string, autorId: string, opcions: { nom?: string | null; automatica: boolean }): Promise<FilaVersio | null> {
  const p = await prisma.videoProjecte.findUnique({ where: { id: projecteId }, select: { edicio: true, revisio: true } });
  if (!p) return null;
  if (opcions.automatica) {
    const ja = await prisma.videoProjecteVersio.findFirst({ where: { projecteId, revisio: p.revisio }, select: { id: true } });
    if (ja) return null;
  }
  const f = await prisma.videoProjecteVersio.create({
    data: { projecteId, revisio: p.revisio, edicio: p.edicio as Prisma.InputJsonValue, nom: opcions.nom?.trim() || null, automatica: opcions.automatica, autorId },
    select: SELECT_VERSIO,
  });
  // Neteja: automàtiques més antigues que les N darreres
  const velles = await prisma.videoProjecteVersio.findMany({ where: { projecteId, automatica: opcions.automatica }, select: { id: true }, orderBy: { createdAt: "desc" }, skip: opcions.automatica ? MAX_AUTOMATIQUES : MAX_MANUALS });
  if (velles.length) await prisma.videoProjecteVersio.deleteMany({ where: { id: { in: velles.map((v) => v.id) } } });
  return f;
}

export async function detallVersio(projecteId: string, id: string): Promise<VersioDetall | null> {
  const f = await prisma.videoProjecteVersio.findFirst({ where: { id, projecteId }, select: { ...SELECT_VERSIO, edicio: true } });
  if (!f) return null;
  const [r] = await resumsVersions([f]);
  return { ...r, edicio: parseEdicio(f.edicio) };
}
