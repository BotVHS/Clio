/**
 * Mètriques de les eines MCP: crides, errors (per codi) i latència per eina i
 * per dia. NOMÉS servidor. Les registra l'embolcall comú (lib/mcp-registre.ts).
 *
 * Amb Redis: un hash per dia (`mcp:m:YYYYMMDD`, 35 dies) compartit entre
 * instàncies. Sense Redis (o si falla): comptadors en memòria del procés.
 * Mai bloqueja ni fa fallar una crida.
 */

import { getRedis } from "./redis";

export interface MetricaEina {
  eina: string;
  crides: number;
  errors: number;
  /** Errors per codi (RATE_LIMITED, FORBIDDEN, NOT_FOUND, BAD_INPUT, INTERNAL...) */
  perCodi: Record<string, number>;
  msMitjana: number;
  msMax: number;
}

const DIES_RETENCIO = 35;
const memoria = new Map<string, Map<string, number>>();

const dia = (d = new Date()) => d.toISOString().slice(0, 10).replace(/-/g, "");

function incrMemoria(clau: string, camps: Array<[string, number]>, maxim?: [string, number]) {
  let h = memoria.get(clau);
  if (!h) {
    h = new Map();
    memoria.set(clau, h);
    // Només els darrers dies
    const claus = Array.from(memoria.keys()).sort();
    while (claus.length > DIES_RETENCIO) memoria.delete(claus.shift()!);
  }
  for (const [k, v] of camps) h.set(k, (h.get(k) ?? 0) + v);
  if (maxim) h.set(maxim[0], Math.max(h.get(maxim[0]) ?? 0, maxim[1]));
}

/** Registra una crida (fire-and-forget). */
export function registrarCrida(eina: string, ms: number, codiError: string | null): void {
  const clau = `mcp:m:${dia()}`;
  const camps: Array<[string, number]> = [[`${eina}|n`, 1], [`${eina}|ms`, Math.round(ms)]];
  if (codiError) camps.push([`${eina}|err`, 1], [`${eina}|e:${codiError}`, 1]);
  const redis = getRedis();
  if (!redis) {
    incrMemoria(clau, camps, [`${eina}|max`, Math.round(ms)]);
    return;
  }
  const m = redis.multi();
  for (const [k, v] of camps) m.hincrby(clau, k, v);
  m.expire(clau, DIES_RETENCIO * 86_400);
  void m
    .exec()
    .then(async () => {
      // Màxim aproximat (sense script Lua): només s'actualitza si és més gran
      const actual = Number((await redis.hget(clau, `${eina}|max`)) ?? 0);
      if (ms > actual) await redis.hset(clau, `${eina}|max`, Math.round(ms));
    })
    .catch(() => incrMemoria(clau, camps, [`${eina}|max`, Math.round(ms)]));
}

/** Mètriques agregades dels darrers `dies` dies, ordenades per nombre de crides. */
export async function llegirMetriques(dies = 7): Promise<{ desde: string; fins: string; eines: MetricaEina[]; font: "redis" | "memoria" }> {
  const n = Math.min(Math.max(1, Math.round(dies)), DIES_RETENCIO);
  const claus = Array.from({ length: n }, (_, i) => `mcp:m:${dia(new Date(Date.now() - i * 86_400_000))}`);
  const redis = getRedis();
  let hashes: Array<Record<string, string>> = [];
  let font: "redis" | "memoria" = "memoria";
  if (redis) {
    try {
      hashes = await Promise.all(claus.map((k) => redis.hgetall(k)));
      font = "redis";
    } catch {
      hashes = [];
    }
  }
  if (font === "memoria") hashes = claus.map((k) => Object.fromEntries(Array.from(memoria.get(k)?.entries() ?? []).map(([a, b]) => [a, String(b)])));

  const perEina = new Map<string, MetricaEina & { msTotal: number }>();
  for (const h of hashes) {
    for (const [k, v] of Object.entries(h)) {
      const [eina, camp] = k.split("|");
      const x = perEina.get(eina) ?? { eina, crides: 0, errors: 0, perCodi: {}, msMitjana: 0, msMax: 0, msTotal: 0 };
      const num = Number(v) || 0;
      if (camp === "n") x.crides += num;
      else if (camp === "err") x.errors += num;
      else if (camp === "ms") x.msTotal += num;
      else if (camp === "max") x.msMax = Math.max(x.msMax, num);
      else if (camp?.startsWith("e:")) x.perCodi[camp.slice(2)] = (x.perCodi[camp.slice(2)] ?? 0) + num;
      perEina.set(eina, x);
    }
  }
  const eines = Array.from(perEina.values())
    .map(({ msTotal, ...x }) => ({ ...x, msMitjana: x.crides ? Math.round(msTotal / x.crides) : 0 }))
    .sort((a, b) => b.crides - a.crides);
  return { desde: claus[claus.length - 1].slice(6), fins: claus[0].slice(6), eines, font };
}

/** Per als tests */
export function _buidarMetriques(): void {
  memoria.clear();
}
