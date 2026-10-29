/**
 * Accés a un espai municipal per a les eines MCP, amb una cache curta. NOMÉS servidor.
 *
 * Una sessió d'IA sol fer moltes crides seguides al mateix municipi i cada crida
 * MCP és una petició nova: sense cache, cada eina repeteix les 2-3 consultes de
 * getMunicipiAccess. La cache és per usuari (amb el rol i si és compte exclusiu
 * de municipi) i dura 10 s: un canvi de permisos triga com a molt això a aplicar-se.
 */

import { getMunicipiAccess as getMunicipiAccessBd, type MunicipiAccess } from "./municipi-access";

type UsuariMunicipi = Parameters<typeof getMunicipiAccessBd>[0];

const TTL_MS = 10_000;
const MAX = 1000;
const cache = new Map<string, { at: number; v: Promise<MunicipiAccess | null> }>();

export function getMunicipiAccess(user: UsuariMunicipi, slug: string): Promise<MunicipiAccess | null> {
  const clau = `${user.id}|${user.role}|${user.municipiOnly ? 1 : 0}|${slug}`;
  const ara = Date.now();
  const c = cache.get(clau);
  if (c && ara - c.at < TTL_MS) return c.v;
  const v = getMunicipiAccessBd(user, slug);
  cache.set(clau, { at: ara, v });
  // Un error no es queda a la cache
  v.catch(() => cache.delete(clau));
  if (cache.size > MAX) cache.delete(cache.keys().next().value as string);
  return v;
}

/** Per als tests */
export function _buidarCacheAcces(): void {
  cache.clear();
}
