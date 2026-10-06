/**
 * Pool de peticions a parlament.cat (lib/parlament-pool-core.ts), siapFetch
 * (circuit per família i control adaptatiu) i el planificador de la «càrrega
 * completa» (lib/parlament-sync-carrega-core.ts).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PoolPeticions,
  canalDeUrl,
  configPool,
  esSaturacio,
  paginesConcurrents,
  perCadaConcurrent,
  retryAfterMs,
} from "@/lib/parlament-pool-core";
import {
  CARRILS_CARREGA,
  afegeixMostra,
  calculaProgres,
  carrilBuit,
  decideixCarril,
  estatInicial,
  llegeixEstatCarrega,
  potComencar,
} from "@/lib/parlament-sync-carrega-core";

const dorm = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Tasca que compta la concurrència màxima observada per canal i global. */
function comptador() {
  const actius = new Map<string, number>();
  const maxim = new Map<string, number>();
  let global = 0;
  let maxGlobal = 0;
  return {
    async tasca(canal: string, ms: number) {
      actius.set(canal, (actius.get(canal) ?? 0) + 1);
      global++;
      maxim.set(canal, Math.max(maxim.get(canal) ?? 0, actius.get(canal)!));
      maxGlobal = Math.max(maxGlobal, global);
      await dorm(ms);
      actius.set(canal, actius.get(canal)! - 1);
      global--;
    },
    max: (c: string) => maxim.get(c) ?? 0,
    get maxGlobal() {
      return maxGlobal;
    },
  };
}

describe("PoolPeticions", () => {
  it("respecta el límit per canal i el sostre global", async () => {
    const pool = new PoolPeticions({ total: 5, config: (c) => ({ max: c === "a" ? 3 : 4, espaiatMs: 0 }) });
    const k = comptador();
    await Promise.all([
      ...Array.from({ length: 12 }, () => pool.executa("a", () => k.tasca("a", 15))),
      ...Array.from({ length: 12 }, () => pool.executa("b", () => k.tasca("b", 15))),
    ]);
    expect(k.max("a")).toBe(3);
    expect(k.max("b")).toBeLessThanOrEqual(4);
    expect(k.maxGlobal).toBe(5);
    const e = pool.estat();
    expect(e.find((x) => x.canal === "a")?.peticions).toBe(12);
    expect(pool.enCurs).toBe(0);
  });

  it("espaia les sortides d'un canal", async () => {
    const pool = new PoolPeticions({ total: 10, config: () => ({ max: 10, espaiatMs: 30 }) });
    const sortides: number[] = [];
    await Promise.all(Array.from({ length: 4 }, () => pool.executa("a", async () => void sortides.push(Date.now()))));
    for (let i = 1; i < sortides.length; i++) expect(sortides[i] - sortides[i - 1]).toBeGreaterThanOrEqual(25);
  });

  it("frena en saturar (meitat del límit, pausa més llarga) i es recupera a poc a poc", () => {
    let ara = 0;
    const pool = new PoolPeticions({ total: 10, config: () => ({ max: 8, espaiatMs: 100 }), ara: () => ara, okPerPujar: 2 });
    pool.informa("a", "OK");
    pool.informa("a", "SATURAT");
    let e = pool.estat()[0];
    expect(e.limit).toBe(4);
    expect(e.espaiatMs).toBeGreaterThanOrEqual(250);
    expect(e.pausaFins).not.toBeNull();
    pool.informa("a", "SATURAT", 5_000);
    e = pool.estat()[0];
    expect(e.limit).toBe(2);
    expect(e.pausaFins).toBe(5_000);
    expect(e.saturacions).toBe(2);
    // Recuperació: cada 2×límit respostes correctes, +1
    for (let i = 0; i < 4; i++) pool.informa("a", "OK");
    expect(pool.estat()[0].limit).toBe(3);
    for (let i = 0; i < 200; i++) pool.informa("a", "OK");
    e = pool.estat()[0];
    expect(e.limit).toBe(8);
    expect(e.espaiatMs).toBe(100);
    ara = 10_000;
    expect(pool.estat()[0].pausaFins).toBeNull();
    // Mai per sota d'1
    for (let i = 0; i < 10; i++) pool.informa("a", "SATURAT");
    expect(pool.estat()[0].limit).toBe(1);
  });

  it("els errors normals (404, 500) no frenen", () => {
    const pool = new PoolPeticions({ total: 10, config: () => ({ max: 6, espaiatMs: 0 }) });
    pool.informa("a", "ERROR");
    expect(pool.estat()[0]).toMatchObject({ limit: 6, errors: 1, saturacions: 0 });
  });

  it("les peticions d'alta prioritat passen davant", async () => {
    const pool = new PoolPeticions({ total: 1, config: () => ({ max: 1, espaiatMs: 0 }) });
    const ordre: string[] = [];
    let allibera!: () => void;
    const primera = pool.executa("a", () => new Promise<void>((r) => (allibera = r)));
    const normals = [1, 2].map((i) => pool.executa("a", async () => void ordre.push(`n${i}`)));
    const alta = pool.executa("a", async () => void ordre.push("alta"), { prioritat: "alta" });
    await dorm(5);
    allibera();
    await Promise.all([primera, ...normals, alta]);
    expect(ordre).toEqual(["alta", "n1", "n2"]);
  });

  it("una espera cancel·lada surt de la cua", async () => {
    const pool = new PoolPeticions({ total: 1, config: () => ({ max: 1, espaiatMs: 0 }) });
    let allibera!: () => void;
    const primera = pool.executa("a", () => new Promise<void>((r) => (allibera = r)));
    const ctrl = new AbortController();
    const fn = vi.fn(async () => undefined);
    const segona = pool.executa("a", fn, { signal: ctrl.signal });
    ctrl.abort(new Error("prou"));
    await expect(segona).rejects.toThrow("prou");
    allibera();
    await primera;
    expect(fn).not.toHaveBeenCalled();
    expect(pool.estat()[0].enCua).toBe(0);
  });

  it("si fn llança, allibera el torn", async () => {
    const pool = new PoolPeticions({ total: 1, config: () => ({ max: 1, espaiatMs: 0 }) });
    await expect(pool.executa("a", async () => { throw new Error("x"); })).rejects.toThrow("x");
    await expect(pool.executa("a", async () => 7)).resolves.toBe(7);
  });
});

describe("canals i configuració", () => {
  it("canalDeUrl", () => {
    expect(canalDeUrl("https://www.parlament.cat/ext/r/pcat_portal/siap-cerca/expedient?x=1")).toBe("ext");
    expect(canalDeUrl("https://www.parlament.cat/api/siapcerca/v1/document?id_document=1")).toBe("api");
    expect(canalDeUrl("https://www.parlament.cat/web/activitat/index.html")).toBe("web");
    expect(canalDeUrl("https://www3.parlament.cat/web/x")).toBe("web");
    expect(canalDeUrl("https://media.watchity.net/x.m3u8")).toBe("media");
    expect(canalDeUrl("https://analisi.transparenciacatalunya.cat/resource/x.json")).toBe("analisi.transparenciacatalunya.cat");
    expect(canalDeUrl("no és una url")).toBe("altres");
  });

  it("configPool: valors per defecte, variables i mode antic", () => {
    const d = configPool({});
    expect(d.total).toBe(10);
    expect(d.config("ext")).toEqual({ max: 6, espaiatMs: 100 });
    expect(d.config("api").max).toBe(8);
    expect(d.config("media").max).toBe(4);
    expect(d.config("altre.host").max).toBe(2);
    const c = configPool({ PARLAMENT_CONCURRENCIA: "3", PARLAMENT_CONCURRENCIA_API: "20", PARLAMENT_CONCURRENCIA_TOTAL: "5", PARLAMENT_ESPAIAT_MS: "0" });
    expect(c.config("web")).toEqual({ max: 3, espaiatMs: 0 });
    expect(c.config("api").max).toBe(5); // mai per sobre del sostre global
    const antic = configPool({ PARLAMENT_CONCURRENCIA: "1", PARLAMENT_SYNC_INTERVAL_MS: "1500" });
    expect(antic.config("ext")).toEqual({ max: 1, espaiatMs: 1500 });
  });

  it("esSaturacio i retryAfterMs", () => {
    expect([429, 502, 503, 504, 408].every(esSaturacio)).toBe(true);
    expect([200, 404, 500].some(esSaturacio)).toBe(false);
    expect(retryAfterMs("12")).toBe(12_000);
    expect(retryAfterMs(new Date(10_000).toUTCString(), 4_000)).toBe(6_000);
    expect(retryAfterMs(null)).toBeNull();
    expect(retryAfterMs("demà")).toBeNull();
  });
});

describe("perCadaConcurrent i paginesConcurrents", () => {
  it("limita els treballadors i processa tots els elements", async () => {
    const k = comptador();
    const vistos: number[] = [];
    const n = await perCadaConcurrent([1, 2, 3, 4, 5, 6, 7], 3, async (x) => {
      await k.tasca("q", 5);
      vistos.push(x);
    });
    expect(n).toBe(7);
    expect(k.max("q")).toBe(3);
    expect(vistos.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("atura() deixa de començar-ne de nous; els errors es rellancen després d'esperar els que corren", async () => {
    let fets = 0;
    const n = await perCadaConcurrent(Array.from({ length: 20 }, (_, i) => i), 2, async () => {
      fets++;
      await dorm(1);
    }, () => fets >= 5);
    expect(n).toBeLessThanOrEqual(6);
    let acabats = 0;
    await expect(
      perCadaConcurrent([1, 2, 3, 4], 2, async (x) => {
        if (x === 1) throw new Error("malament");
        await dorm(5);
        acabats++;
      })
    ).rejects.toThrow("malament");
    expect(acabats).toBe(1);
    expect(await perCadaConcurrent([], 4, async () => undefined)).toBe(0);
  });

  it("paginesConcurrents s'atura a la primera pàgina incompleta i conserva l'ordre", async () => {
    const dades = Array.from({ length: 250 }, (_, i) => i);
    const demanats: number[] = [];
    const r = await paginesConcurrents(async (off) => {
      demanats.push(off);
      await dorm(Math.random() * 5);
      return dades.slice(off, off + 100);
    }, { mida: 100, n: 2, maxPagines: 50 });
    expect(r.complet).toBe(true);
    expect(r.files).toEqual(dades);
    expect(demanats.sort((a, b) => a - b)).toEqual([0, 100, 200, 300]);
    const parcial = await paginesConcurrents(async (off) => dades.slice(off, off + 100), { mida: 100, n: 4, maxPagines: 2 });
    expect(parcial).toMatchObject({ complet: false, pagines: 2 });
  });
});

describe("siapFetch (pool + circuit)", () => {
  const fetchOriginal = globalThis.fetch;
  beforeEach(async () => {
    vi.stubEnv("PARLAMENT_ESPAIAT_MS", "0");
    vi.stubEnv("PARLAMENT_RAW_DESACTIVAT", "1");
    const m = await import("@/lib/parlament-siap");
    m.reiniciaPool();
    m.reiniciaCircuits();
  });
  afterEach(() => {
    globalThis.fetch = fetchOriginal;
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("fa diverses peticions alhora al mateix canal (fins al límit)", async () => {
    vi.stubEnv("PARLAMENT_CONCURRENCIA", "4");
    const m = await import("@/lib/parlament-siap");
    m.reiniciaPool();
    let actives = 0;
    let max = 0;
    globalThis.fetch = vi.fn(async () => {
      actives++;
      max = Math.max(max, actives);
      await dorm(10);
      actives--;
      return new Response("ok", { status: 200 });
    }) as typeof fetch;
    await Promise.all(Array.from({ length: 10 }, (_, i) => m.siapFetch(`https://www.parlament.cat/web/p${i}.html`)));
    expect(max).toBe(4);
  });

  it("un 404 no es reintenta ni frena; un 503 frena el canal i, esgotats els reintents, obre el circuit", async () => {
    vi.useFakeTimers();
    const m = await import("@/lib/parlament-siap");
    let crides = 0;
    globalThis.fetch = vi.fn(async (u: string | URL | Request) => {
      crides++;
      return new Response("x", { status: String(u).includes("404") ? 404 : 503 });
    }) as typeof fetch;
    await expect(m.siapFetch("https://www.parlament.cat/web/404.html")).rejects.toMatchObject({ status: 404 });
    expect(crides).toBe(1);
    expect(m.estatPool().find((c) => c.canal === "web")?.saturacions).toBe(0);

    const espera = async (p: Promise<unknown>) => {
      let fet = false;
      p.catch(() => null).finally(() => (fet = true));
      for (let i = 0; i < 200 && !fet; i++) await vi.advanceTimersByTimeAsync(5_000);
      return p;
    };
    for (let i = 0; i < 3; i++) await expect(espera(m.siapFetch(`https://www.parlament.cat/ext/a${i}`))).rejects.toMatchObject({ status: 503 });
    const ext = m.estatPool().find((c) => c.canal === "ext")!;
    expect(ext.saturacions).toBeGreaterThan(0);
    expect(ext.limit).toBeLessThan(ext.max);
    // Circuit obert per a la família: falla a l'instant sense cap petició
    const abans = crides;
    await expect(m.siapFetch("https://www.parlament.cat/ext/b")).rejects.toBeInstanceOf(m.CircuitObertError);
    expect(crides).toBe(abans);
    expect(m.estatCircuits()[0]).toMatchObject({ familia: "www.parlament.cat/ext", obert: true });
  });
});

describe("planificador de la càrrega completa", () => {
  it("els carrils comencen quan les dependències han acabat", () => {
    const e = estatInicial("MANUAL", "u1", new Date(0));
    const def = (k: string) => CARRILS_CARREGA.find((c) => c.clau === k)!;
    expect(potComencar(def("composicio"), e.carrils)).toBe(true);
    expect(potComencar(def("govern"), e.carrils)).toBe(true);
    expect(potComencar(def("sessions"), e.carrils)).toBe(false);
    e.carrils.composicio.estat = "ERROR";
    expect(potComencar(def("sessions"), e.carrils)).toBe(true);
    expect(potComencar(def("documents"), e.carrils)).toBe(false);
    e.carrils.iniciatives.estat = "COMPLET";
    expect(potComencar(def("documents"), e.carrils)).toBe(true);
    expect(potComencar(def("videos-iniciatives"), e.carrils)).toBe(false);
  });

  it("decideixCarril: complet, continua, sense avanç i màxim d'execucions", () => {
    const def = { clau: "x", titol: "X", font: "x", maxExecucions: 5 };
    const r = (o: Partial<{ complet: boolean; pendents: number | null; alimentadorsActius: boolean; progres: boolean }>) => ({
      complet: false, pendents: 10, alimentadorsActius: false, progres: true, ...o,
    });
    expect(decideixCarril(def, { execucions: 1, historialPendents: [] }, r({ complet: true, pendents: 0 }))).toBe("COMPLET");
    expect(decideixCarril(def, { execucions: 1, historialPendents: [] }, r({ complet: true, alimentadorsActius: true }))).toBe("CONTINUA");
    expect(decideixCarril(def, { execucions: 2, historialPendents: [50] }, r({ pendents: 20 }))).toBe("CONTINUA");
    expect(decideixCarril(def, { execucions: 3, historialPendents: [20, 20] }, r({ pendents: 20, progres: false }))).toBe("AMB_PENDENTS");
    // Amb progrés (creats/actualitzats) continua encara que els pendents no baixin (cues noves)
    expect(decideixCarril(def, { execucions: 3, historialPendents: [20, 25] }, r({ pendents: 30, progres: true }))).toBe("CONTINUA");
    expect(decideixCarril(def, { execucions: 5, historialPendents: [] }, r({}))).toBe("AMB_PENDENTS");
  });

  it("progrés: percentatge, ritme i ETA", () => {
    expect(calculaProgres([])).toEqual({ pendents: null, fets: null, percent: null, ritme: null, eta: null });
    let m = afegeixMostra([], { t: 0, pendents: 1000, fets: 0 });
    m = afegeixMostra(m, { t: 10_000, pendents: 990, fets: 10 }); // < 20 s: substitueix
    expect(m).toHaveLength(1);
    m = afegeixMostra(m, { t: 5 * 60_000, pendents: 500, fets: 500 });
    const p = calculaProgres(m, 5 * 60_000);
    expect(p.percent).toBe(50);
    expect(p.ritme).toBeCloseTo(101.4, 1); // (500 − 10) / 4,83 min
    // 500 pendents a ~101/min → ~5 min
    const etaMin = (new Date(p.eta!).getTime() - 5 * 60_000) / 60_000;
    expect(etaMin).toBeGreaterThan(4.5);
    expect(etaMin).toBeLessThan(5.5);
    // Massa poques mostres: sense ritme
    expect(calculaProgres([{ t: 0, pendents: 10, fets: 0 }]).eta).toBeNull();
  });

  it("llegeixEstatCarrega tolera estats parcials o invàlids", () => {
    expect(llegeixEstatCarrega(null)).toBeNull();
    expect(llegeixEstatCarrega({ foo: 1 })).toBeNull();
    const e = llegeixEstatCarrega({ inici: "2026-10-06T10:00:00Z", actiu: true, carrils: { sessions: { estat: "EN_CURS", execucions: 2 } }, mostres: [{ t: 1 }, null] });
    expect(e?.carrils.sessions).toMatchObject({ estat: "EN_CURS", execucions: 2 });
    expect(e?.carrils.canal).toEqual(carrilBuit());
    expect(e?.mostres).toHaveLength(1);
    expect(e?.motiu).toBe("MANUAL");
  });
});
