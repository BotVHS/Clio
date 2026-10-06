/**
 * Configuració global d'Institucions (proveïdor d'IA, límits diaris, llindars
 * i categories temàtiques) i comptadors de consum diari. NOMÉS servidor.
 */

import { prisma } from "@/lib/prisma";
import type { InstitucionsConfig } from "@prisma/client";
import { CATEGORIES_TEMATIQUES_DEFECTE, type CategoriaTematica } from "./alertes-core";

export type { InstitucionsConfig };

export async function getConfig(): Promise<InstitucionsConfig> {
  return prisma.institucionsConfig.upsert({ where: { id: "global" }, update: {}, create: { id: "global" } });
}

export function categoriesDe(config: Pick<InstitucionsConfig, "categoriesTematiques">): CategoriaTematica[] {
  const c = config.categoriesTematiques;
  if (Array.isArray(c) && c.length) {
    return (c as unknown[])
      .filter((x): x is CategoriaTematica => !!x && typeof x === "object" && typeof (x as CategoriaTematica).id === "string" && Array.isArray((x as CategoriaTematica).paraules))
      .map((x) => ({ id: x.id, label: String(x.label || x.id), paraules: x.paraules.map(String).filter(Boolean) }));
  }
  return CATEGORIES_TEMATIQUES_DEFECTE;
}

export type TipusUs = "IA" | "EMBEDDINGS";

function avui(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function usAvui(tipus: TipusUs): Promise<number> {
  const r = await prisma.institucionsUsDiari.findUnique({ where: { dia_tipus: { dia: avui(), tipus } } });
  return r?.n ?? 0;
}

export async function sumaUs(tipus: TipusUs, n = 1): Promise<void> {
  const dia = avui();
  await prisma.institucionsUsDiari.upsert({
    where: { dia_tipus: { dia, tipus } },
    update: { n: { increment: n } },
    create: { dia, tipus, n },
  });
}

/** Quantes crides queden avui per a aquest tipus (0 si s'ha arribat al límit). */
export async function quotaRestant(tipus: TipusUs, config?: InstitucionsConfig): Promise<number> {
  const cfg = config ?? (await getConfig());
  const limit = tipus === "IA" ? cfg.limitIaDiari : cfg.limitEmbeddingsDiari;
  return Math.max(0, limit - (await usAvui(tipus)));
}
