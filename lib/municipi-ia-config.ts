/**
 * Configuració municipal → Model d'IA: quin proveïdor fan servir els decrets
 * (anàlisi, creuament amb els plens i cerca IA) i les fitxes dels regidors
 * (anàlisi de personalitat). NOMÉS servidor. Vegeu resolProveidor (lib/runpod-llm.ts).
 */

import { prisma } from "./prisma";
import { esPreferenciaIA, type PreferenciaIA } from "./runpod-llm";

const TTL_MS = 15_000;
const cache = new Map<string, { valor: PreferenciaIA; fins: number }>();

/** Preferència de l'espai (AUTO si no n'hi ha o no és vàlida). Amb memòria cau curta: es crida a cada decret. */
export async function preferenciaIaEspai(espaiId: string): Promise<PreferenciaIA> {
  const c = cache.get(espaiId);
  if (c && c.fins > Date.now()) return c.valor;
  const e = await prisma.espaiMunicipal.findUnique({ where: { id: espaiId }, select: { iaProveidor: true } });
  const valor = esPreferenciaIA(e?.iaProveidor) ? e!.iaProveidor as PreferenciaIA : "AUTO";
  cache.set(espaiId, { valor, fins: Date.now() + TTL_MS });
  return valor;
}

export async function desarPreferenciaIaEspai(espaiId: string, valor: PreferenciaIA): Promise<void> {
  await prisma.espaiMunicipal.update({ where: { id: espaiId }, data: { iaProveidor: valor } });
  cache.set(espaiId, { valor, fins: Date.now() + TTL_MS });
}
