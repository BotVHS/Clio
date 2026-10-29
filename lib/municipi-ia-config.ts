/**
 * Configuració municipal → Model d'IA: quin proveïdor fa servir cada ús.
 *  - DECRETS: anàlisi, creuament amb els plens i cerca IA (milers de crides: barat).
 *  - PERFILS: anàlisi de personalitat de les fitxes dels regidors (poques: qualitat).
 *  - PREPARACIO: informe i xat de la preparació del ple.
 *  - REUNIONS: anàlisi prèvia i conclusions de les reunions (sensible: primer el model propi).
 * NOMÉS servidor. Vegeu resolProveidor (lib/runpod-llm.ts).
 */

import { prisma } from "./prisma";
import { esPreferenciaIA, type PreferenciaIA, type UsIA } from "./runpod-llm";

/** Columna de l'espai on es desa la preferència de cada ús */
export const CAMP_US: Record<UsIA, "iaProveidor" | "iaProveidorPerfils" | "iaProveidorPreparacio" | "iaProveidorReunions"> = {
  DECRETS: "iaProveidor",
  PERFILS: "iaProveidorPerfils",
  PREPARACIO: "iaProveidorPreparacio",
  REUNIONS: "iaProveidorReunions",
};

const TTL_MS = 15_000;
const cache = new Map<string, { valor: Record<UsIA, PreferenciaIA>; fins: number }>();

async function preferencies(espaiId: string): Promise<Record<UsIA, PreferenciaIA>> {
  const c = cache.get(espaiId);
  if (c && c.fins > Date.now()) return c.valor;
  const e = await prisma.espaiMunicipal.findUnique({ where: { id: espaiId }, select: { iaProveidor: true, iaProveidorPerfils: true, iaProveidorPreparacio: true, iaProveidorReunions: true } });
  const valor: Record<UsIA, PreferenciaIA> = {
    DECRETS: esPreferenciaIA(e?.iaProveidor) ? (e!.iaProveidor as PreferenciaIA) : "AUTO",
    PERFILS: esPreferenciaIA(e?.iaProveidorPerfils) ? (e!.iaProveidorPerfils as PreferenciaIA) : "AUTO",
    PREPARACIO: esPreferenciaIA(e?.iaProveidorPreparacio) ? (e!.iaProveidorPreparacio as PreferenciaIA) : "AUTO",
    REUNIONS: esPreferenciaIA(e?.iaProveidorReunions) ? (e!.iaProveidorReunions as PreferenciaIA) : "AUTO",
  };
  cache.set(espaiId, { valor, fins: Date.now() + TTL_MS });
  return valor;
}

/** Preferència de l'espai per a un ús (AUTO si no n'hi ha). Amb memòria cau curta: es crida a cada decret. */
export async function preferenciaIaEspai(espaiId: string, us: UsIA = "DECRETS"): Promise<PreferenciaIA> {
  return (await preferencies(espaiId))[us];
}

export async function preferenciesIaEspai(espaiId: string): Promise<Record<UsIA, PreferenciaIA>> {
  return { ...(await preferencies(espaiId)) };
}

export async function desarPreferenciaIaEspai(espaiId: string, us: UsIA, valor: PreferenciaIA): Promise<void> {
  const camp = CAMP_US[us];
  await prisma.espaiMunicipal.update({ where: { id: espaiId }, data: { [camp]: valor } });
  cache.delete(espaiId);
}
