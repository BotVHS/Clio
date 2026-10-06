/**
 * Pool de peticions a parlament.cat — part pura (sense xarxa ni BD), provable.
 *
 * Substitueix la cua global d'una petició alhora de lib/parlament-siap.ts per
 * un pool concurrent PER CANAL (www/ext, www/web i www3, API JSON, mèdia…):
 *  - cada canal té un límit de peticions simultànies (adaptatiu, entre 1 i el
 *    màxim configurat) i una pausa mínima entre sortides;
 *  - hi ha un sostre global de peticions simultànies (tots els canals);
 *  - control adaptatiu (AIMD): un 429, 5xx de saturació o temps d'espera
 *    esgotat divideix el límit del canal per dos, dobla la pausa i, si n'hi ha,
 *    respecta el Retry-After; cada tanda de respostes correctes el torna a
 *    pujar d'un en un (i la pausa torna a poc a poc a la base).
 *  - prioritat: les peticions interactives (prioritat "alta") passen davant
 *    de les de la càrrega de l'històric.
 *
 * També hi ha `perCadaConcurrent`, el repartidor de cues per sessió/vídeo/
 * document entre N treballadors, i `canalDeUrl`, que decideix el canal.
 */

export type ResultatPeticio = "OK" | "SATURAT" | "ERROR";

export interface ConfigCanal {
  /** Màxim de peticions simultànies del canal */
  max: number;
  /** Pausa mínima (ms) entre dues sortides del canal */
  espaiatMs: number;
}

export interface OpcionsPool {
  /** Sostre global de peticions simultànies (tots els canals) */
  total: number;
  /** Configuració de cada canal */
  config: (canal: string) => ConfigCanal;
  /** Rellotge (proves) */
  ara?: () => number;
  /** Pausa màxima adaptativa (ms) */
  espaiatMaxMs?: number;
  /** Respostes correctes seguides (per unitat de límit) abans de pujar el límit */
  okPerPujar?: number;
}

export interface EstatCanal {
  canal: string;
  limit: number;
  max: number;
  actives: number;
  enCua: number;
  espaiatMs: number;
  /** Instant (ms) fins al qual el canal està en pausa (Retry-After / saturació) */
  pausaFins: number | null;
  peticions: number;
  saturacions: number;
  errors: number;
  /** Peticions iniciades els darrers 60 s */
  perMinut: number;
}

interface Espera {
  prioritat: number;
  resol: () => void;
  rebutja: (e: Error) => void;
  treu?: () => void;
}

interface Canal {
  nom: string;
  limit: number;
  max: number;
  espaiatBase: number;
  espaiat: number;
  actives: number;
  cua: Espera[];
  darreraSortida: number;
  pausaFins: number;
  okSeguits: number;
  peticions: number;
  saturacions: number;
  errors: number;
  sortides: number[];
}

export class PoolPeticions {
  private canals = new Map<string, Canal>();
  private actives = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private timerAt = 0;
  private readonly ara: () => number;

  constructor(private opts: OpcionsPool) {
    this.ara = opts.ara ?? Date.now;
  }

  private canal(nom: string): Canal {
    let c = this.canals.get(nom);
    if (!c) {
      const cfg = this.opts.config(nom);
      const max = Math.max(1, Math.floor(cfg.max));
      c = {
        nom, limit: max, max, espaiatBase: Math.max(0, cfg.espaiatMs), espaiat: Math.max(0, cfg.espaiatMs), actives: 0, cua: [],
        darreraSortida: 0, pausaFins: 0, okSeguits: 0, peticions: 0, saturacions: 0, errors: 0, sortides: [],
      };
      this.canals.set(nom, c);
    }
    return c;
  }

  /** Total de peticions en curs (tots els canals). */
  get enCurs(): number {
    return this.actives;
  }

  /**
   * Espera torn al canal, executa `fn` i allibera el torn. `fn` rep una funció
   * per informar del resultat (control adaptatiu); si no se'n informa, compta com a OK
   * si `fn` no llança i com a ERROR (sense frenar) si llança.
   */
  async executa<T>(nom: string, fn: (informa: (r: ResultatPeticio, retryAfterMs?: number | null) => void) => Promise<T>, o: { signal?: AbortSignal; prioritat?: "alta" | "normal" } = {}): Promise<T> {
    const c = this.canal(nom);
    await this.entra(c, o.prioritat === "alta" ? 1 : 0, o.signal);
    let informat = false;
    const informa = (r: ResultatPeticio, retryAfterMs?: number | null) => {
      if (informat) return;
      informat = true;
      this.informa(nom, r, retryAfterMs);
    };
    try {
      const v = await fn(informa);
      informa("OK");
      return v;
    } catch (e) {
      if (!o.signal?.aborted) informa("ERROR");
      throw e;
    } finally {
      c.actives--;
      this.actives--;
      this.bomba();
    }
  }

  private entra(c: Canal, prioritat: number, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.reject(motiu(signal));
    return new Promise<void>((resol, rebutja) => {
      const e: Espera = { prioritat, resol, rebutja };
      if (signal) {
        const onAbort = () => {
          const i = c.cua.indexOf(e);
          if (i >= 0) c.cua.splice(i, 1);
          rebutja(motiu(signal));
        };
        signal.addEventListener("abort", onAbort, { once: true });
        e.treu = () => signal.removeEventListener("abort", onAbort);
      }
      // Les d'alta prioritat passen davant de totes les normals (FIFO dins de cada nivell)
      const i = c.cua.findIndex((x) => x.prioritat < prioritat);
      if (i >= 0) c.cua.splice(i, 0, e);
      else c.cua.push(e);
      this.bomba();
    });
  }

  /** Dona sortida a totes les esperes que poden sortir ara; programa la propera. */
  private bomba(): void {
    const ara = this.ara();
    let propera = Infinity;
    // Ordre: primer els canals amb esperes d'alta prioritat, després la resta
    const canals = Array.from(this.canals.values()).sort((a, b) => (b.cua[0]?.prioritat ?? -1) - (a.cua[0]?.prioritat ?? -1));
    for (const c of canals) {
      while (c.cua.length && c.actives < c.limit && this.actives < this.opts.total) {
        const quan = Math.max(c.pausaFins, c.darreraSortida + c.espaiat);
        if (quan > ara) {
          propera = Math.min(propera, quan);
          break;
        }
        const e = c.cua.shift()!;
        e.treu?.();
        c.actives++;
        this.actives++;
        c.darreraSortida = ara;
        c.peticions++;
        c.sortides.push(ara);
        if (c.sortides.length > 4000) c.sortides.splice(0, c.sortides.length - 2000);
        e.resol();
      }
    }
    if (propera < Infinity && (!this.timer || propera < this.timerAt)) {
      if (this.timer) clearTimeout(this.timer);
      this.timerAt = propera;
      this.timer = setTimeout(() => {
        this.timer = null;
        this.bomba();
      }, Math.max(1, propera - ara));
      (this.timer as { unref?: () => void }).unref?.();
    }
  }

  /** Control adaptatiu del canal segons el resultat d'una petició. */
  informa(nom: string, r: ResultatPeticio, retryAfterMs?: number | null): void {
    const c = this.canal(nom);
    const ara = this.ara();
    if (r === "SATURAT") {
      c.saturacions++;
      c.okSeguits = 0;
      c.limit = Math.max(1, Math.floor(c.limit / 2));
      c.espaiat = Math.min(this.opts.espaiatMaxMs ?? 10_000, Math.max(c.espaiatBase * 2, c.espaiat * 2, 250));
      const pausa = retryAfterMs && retryAfterMs > 0 ? Math.min(retryAfterMs, 120_000) : c.espaiat;
      c.pausaFins = Math.max(c.pausaFins, ara + pausa);
    } else if (r === "ERROR") {
      c.errors++;
    } else {
      c.okSeguits++;
      if (c.espaiat > c.espaiatBase) c.espaiat = Math.max(c.espaiatBase, Math.floor(c.espaiat * 0.8));
      if (c.limit < c.max && c.okSeguits >= (this.opts.okPerPujar ?? 5) * c.limit) {
        c.limit++;
        c.okSeguits = 0;
      }
    }
    this.bomba();
  }

  estat(): EstatCanal[] {
    const ara = this.ara();
    return Array.from(this.canals.values()).map((c) => ({
      canal: c.nom,
      limit: c.limit,
      max: c.max,
      actives: c.actives,
      enCua: c.cua.length,
      espaiatMs: c.espaiat,
      pausaFins: c.pausaFins > ara ? c.pausaFins : null,
      peticions: c.peticions,
      saturacions: c.saturacions,
      errors: c.errors,
      perMinut: c.sortides.filter((t) => t > ara - 60_000).length,
    }));
  }
}

function motiu(signal: AbortSignal): Error {
  const r = signal.reason;
  return r instanceof Error ? r : new Error("Sincronització cancel·lada");
}

// ─── Canals ──────────────────────────────────────────────────────────────────

/**
 * Canal d'una URL: «ext» (APEX del SIAP i del Canal a www.parlament.cat/ext),
 * «web» (/web, /document i www3, servidors lents), «api» (API JSON i
 * descàrregues de documents de /api), «media» (vídeo, Watchity, CDN) o el host.
 */
export function canalDeUrl(url: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "altres";
  }
  const h = u.hostname.toLowerCase();
  if (h === "www.parlament.cat" || h === "parlament.cat") {
    if (u.pathname.startsWith("/api/")) return "api";
    if (u.pathname.startsWith("/ext/")) return "ext";
    return "web";
  }
  if (h === "www3.parlament.cat") return "web";
  if (/watchity|media|video|cdn|akamai|streaming/.test(h)) return "media";
  return h;
}

/** Valor enter d'una variable d'entorn (o el per defecte). */
export function enterEnv(env: Record<string, string | undefined>, nom: string, perDefecte: number, min = 1, max = 64): number {
  const n = parseInt(env[nom] ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : perDefecte;
}

/**
 * Configuració dels canals a partir de l'entorn:
 *  - PARLAMENT_CONCURRENCIA (6): www/ext i www/web/www3
 *  - PARLAMENT_CONCURRENCIA_API (8): API JSON i documents
 *  - PARLAMENT_CONCURRENCIA_MEDIA (4): vídeo/Watchity
 *  - PARLAMENT_CONCURRENCIA_TOTAL (10): sostre global
 *  - PARLAMENT_ESPAIAT_MS (100): pausa mínima entre sortides d'un canal. Amb
 *    PARLAMENT_CONCURRENCIA=1 i sense PARLAMENT_ESPAIAT_MS es respecta l'antic
 *    PARLAMENT_SYNC_INTERVAL_MS (una petició alhora i espaiada).
 */
export function configPool(env: Record<string, string | undefined>): { total: number; config: (canal: string) => ConfigCanal } {
  const www = enterEnv(env, "PARLAMENT_CONCURRENCIA", 6);
  const api = enterEnv(env, "PARLAMENT_CONCURRENCIA_API", 8);
  const media = enterEnv(env, "PARLAMENT_CONCURRENCIA_MEDIA", 4);
  const total = enterEnv(env, "PARLAMENT_CONCURRENCIA_TOTAL", 10);
  const legacy = www === 1 && env.PARLAMENT_ESPAIAT_MS === undefined ? enterEnv(env, "PARLAMENT_SYNC_INTERVAL_MS", 1200, 200, 60_000) : null;
  const espaiat = legacy ?? enterEnv(env, "PARLAMENT_ESPAIAT_MS", 100, 0, 60_000);
  return {
    total,
    config: (canal) => {
      const max = canal === "ext" || canal === "web" ? www : canal === "api" ? api : canal === "media" ? media : Math.min(2, www);
      return { max: Math.min(max, total), espaiatMs: espaiat };
    },
  };
}

/** Cert si un estat HTTP indica saturació del servidor (cal frenar). */
export function esSaturacio(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504 || status === 408;
}

/** Retry-After (segons o data HTTP) en ms; null si no n'hi ha o no s'entén. */
export function retryAfterMs(valor: string | null | undefined, ara = Date.now()): number | null {
  if (!valor) return null;
  const s = Number(valor.trim());
  if (Number.isFinite(s)) return s >= 0 ? s * 1000 : null;
  const d = Date.parse(valor);
  return Number.isFinite(d) ? Math.max(0, d - ara) : null;
}

// ─── Repartidor de cues ──────────────────────────────────────────────────────

/**
 * Processa `items` amb com a molt `n` treballadors alhora (ordre d'inici =
 * ordre de la llista). `atura()` es consulta abans de començar cada element
 * (temps esgotat, circuit obert…). Si `fn` llança, no se'n comencen més,
 * s'esperen els que corren i es rellança el primer error. Retorna quants
 * elements s'han començat.
 */
export async function perCadaConcurrent<T>(items: readonly T[], n: number, fn: (item: T, i: number) => Promise<void>, atura?: () => boolean): Promise<number> {
  let seguent = 0;
  let error: unknown = null;
  let parat = false;
  const treballador = async () => {
    while (!parat && seguent < items.length) {
      if (atura?.()) {
        parat = true;
        break;
      }
      const i = seguent++;
      try {
        await fn(items[i], i);
      } catch (e) {
        if (!parat) error = e;
        parat = true;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, items.length)) }, treballador));
  if (error) throw error;
  return Math.min(seguent, items.length);
}

/**
 * Pàgines d'un cercador paginat per offset llegides en paral·lel per tandes de
 * `n`: s'atura a la primera pàgina incompleta (menys de `mida` files).
 * Retorna les files en ordre d'offset i si s'ha arribat al final.
 */
export async function paginesConcurrents<T>(
  pagina: (offset: number) => Promise<T[]>,
  o: { mida: number; n: number; maxPagines: number; offsetInicial?: number }
): Promise<{ files: T[]; complet: boolean; pagines: number }> {
  const files: T[] = [];
  let offset = o.offsetInicial ?? 0;
  let pagines = 0;
  while (pagines < o.maxPagines) {
    const tanda = Math.min(o.n, o.maxPagines - pagines);
    const offsets = Array.from({ length: tanda }, (_, i) => offset + i * o.mida);
    const res = await Promise.all(offsets.map((off) => pagina(off)));
    for (const r of res) {
      pagines++;
      files.push(...r);
      if (r.length < o.mida) return { files, complet: true, pagines };
    }
    offset += tanda * o.mida;
  }
  return { files, complet: false, pagines };
}
