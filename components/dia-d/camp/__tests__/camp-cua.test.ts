import { describe, expect, it } from "vitest";
import { backoff, candidatFusio, classificaError, creaElement, despresDeIntent, fusiona, idServidor, resolUrl, resum, seguent, type ElementSortida, type NouElement } from "../cuaCore";
import { CuaSortida, type MagatzemSortida, type Transport } from "../CuaSortida";

const nou = (o: Partial<NouElement> & { id: string }): NouElement => ({ tipus: "checkin", etiqueta: o.id, metode: "POST", url: "/api/x", ...o });

function memoria(): MagatzemSortida & { m: Map<string, ElementSortida> } {
  const m = new Map<string, ElementSortida>();
  return {
    m,
    totes: async () => Array.from(m.values()),
    desa: async (e) => void m.set(e.id, structuredClone({ ...e, multipart: undefined }) as ElementSortida),
    esborra: async (id) => void m.delete(id),
  };
}

describe("cuaCore", () => {
  it("backoff creix fins a 5 minuts", () => {
    expect(backoff(1, 0.5)).toBe(5000);
    expect(backoff(2, 0.5)).toBe(10000);
    expect(backoff(20, 0.5)).toBe(300000);
  });

  it("classifica errors", () => {
    expect(classificaError(0)).toBe("XARXA");
    expect(classificaError(401)).toBe("SESSIO");
    expect(classificaError(503)).toBe("REINTENTA");
    expect(classificaError(429)).toBe("REINTENTA");
    expect(classificaError(409, "JA_OBERTA")).toBe("CONFLICTE");
    expect(classificaError(409, "TANCAT")).toBe("DEFINITIU");
    expect(classificaError(400)).toBe("DEFINITIU");
  });

  it("no envia un element dependent fins que el pare s'ha enviat, i en resol l'URL", () => {
    const pare = creaElement(nou({ id: "inc-1", tipus: "incidencia" }), 0);
    const fill = creaElement(nou({ id: "foto-1", tipus: "incidencia-fotos", url: "/api/inc/{id}/fotos", dependeixDe: "inc-1" }), 1);
    expect(seguent([fill, pare], 10)?.id).toBe("inc-1");
    const enviat = despresDeIntent(pare, { status: 201, cos: { element: { id: "srv-9" } } }, 20);
    expect(enviat.estat).toBe("ENVIAT");
    expect(idServidor(enviat)).toBe("srv-9");
    expect(seguent([fill, enviat], 30)?.id).toBe("foto-1");
    expect(resolUrl(fill, [fill, enviat])).toBe("/api/inc/srv-9/fotos");
  });

  it("els elements lleugers passen davant de les fotos", () => {
    const foto = creaElement(nou({ id: "f", multipart: { camps: [], fitxers: [{ camp: "fotos", blob: new Blob(["x"]), nom: "a.jpg" }] } }), 0);
    const xifra = creaElement(nou({ id: "x" }), 5);
    expect(seguent([foto, xifra], 10)?.id).toBe("x");
  });

  it("fusiona les respostes de checklist per ítem", () => {
    const a = creaElement(nou({ id: "c1", tipus: "checklist", fusio: "chk:m", cos: { mesaId: "m", respostes: [{ itemId: "CON-01", valor: "SI" }, { itemId: "CON-02", valor: "NO" }] } }), 0);
    const b = nou({ id: "c2", tipus: "checklist", fusio: "chk:m", cos: { mesaId: "m", respostes: [{ itemId: "CON-02", valor: "SI" }], fita: { tipus: "CONSTITUIDA", at: "x" } } });
    expect(candidatFusio([a], b)?.id).toBe("c1");
    const f = fusiona(a, b, 5);
    const cos = f.cos as { respostes: { itemId: string; valor: string }[]; fita?: unknown };
    expect(cos.respostes).toEqual([
      { itemId: "CON-01", valor: "SI" },
      { itemId: "CON-02", valor: "SI" },
    ]);
    expect(cos.fita).toBeTruthy();
    expect(f.id).toBe("c1");
  });

  it("un error de xarxa torna a pendent amb espera; un 400 queda en error", () => {
    const e = creaElement(nou({ id: "a" }), 0);
    const x = despresDeIntent(e, { status: 0, cos: null }, 100, 0.5);
    expect(x.estat).toBe("PENDENT");
    expect(x.properIntentAt).toBe(5100);
    const y = despresDeIntent(e, { status: 400, cos: { error: "malament", code: "VALIDATION_ERROR" } }, 100);
    expect(y.estat).toBe("ERROR");
    expect(y.error?.missatge).toBe("malament");
    expect(resum([x, y]).requereixenAccio).toBe(1);
  });
});

describe("CuaSortida", () => {
  it("envia en sèrie, persisteix i és idempotent en reintentar", async () => {
    const mag = memoria();
    const crides: string[] = [];
    let falla = true;
    const transport: Transport = async (e, url) => {
      crides.push(`${e.id}@${url}`);
      if (e.id === "inc" && falla) {
        falla = false;
        return { status: 0, cos: null };
      }
      return { status: 201, cos: e.tipus === "incidencia" ? { element: { id: "S1" } } : { ok: true } };
    };
    let t = 1000;
    const programats: (() => void)[] = [];
    const cua = new CuaSortida({ magatzem: mag, transport, ara: () => t, atzar: () => 0.5, programa: (fn) => programats.push(fn), cancella: () => undefined });
    await cua.encua(nou({ id: "inc", tipus: "incidencia", url: "/inc" }));
    await cua.encua(nou({ id: "det", tipus: "incidencia-detalls", url: "/inc/{id}", dependeixDe: "inc", metode: "PATCH" }));
    await cua.processa();
    expect(cua.get("inc")?.estat).toBe("PENDENT");
    expect(mag.m.get("inc")?.intents).toBe(1);
    t += 6000;
    await cua.processa();
    expect(cua.get("inc")?.estat).toBe("ENVIAT");
    expect(cua.get("det")?.estat).toBe("ENVIAT");
    expect(crides).toEqual(["inc@/inc", "inc@/inc", "det@/inc/S1"]);
  });

  it("un 401 atura la cua fins que es reprèn", async () => {
    const mag = memoria();
    let status = 401;
    const cua = new CuaSortida({ magatzem: mag, transport: async () => ({ status, cos: null }), programa: () => 0, cancella: () => undefined });
    await cua.encua(nou({ id: "a" }));
    await cua.processa();
    expect(cua.pausadaPerSessio).toBe(true);
    status = 200;
    await cua.reintenta();
    await cua.processa();
    expect(cua.get("a")?.estat).toBe("ENVIAT");
  });

  it("eliminar un element també elimina els que en depenen", async () => {
    const mag = memoria();
    const cua = new CuaSortida({ magatzem: mag, transport: async () => ({ status: 0, cos: null }), programa: () => 0, cancella: () => undefined });
    await cua.encua(nou({ id: "p" }));
    await cua.encua(nou({ id: "f", dependeixDe: "p", url: "/x/{id}" }));
    await cua.processa();
    expect(await cua.elimina("p")).toBe(true);
    expect(cua.llista()).toHaveLength(0);
    expect(mag.m.size).toBe(0);
  });

  it("recupera com a pendents els elements que s'estaven enviant en tancar l'app", async () => {
    const mag = memoria();
    const e = { ...creaElement(nou({ id: "z" }), 0), estat: "ENVIANT" as const };
    await mag.desa(e);
    const cua = new CuaSortida({ magatzem: mag, transport: async () => ({ status: 200, cos: {} }), programa: () => 0, cancella: () => undefined });
    await cua.carrega();
    expect(cua.get("z")?.estat).toBe("PENDENT");
  });
});
