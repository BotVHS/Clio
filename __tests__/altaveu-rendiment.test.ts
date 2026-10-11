/**
 * Rendiment d'Altaveu (docs/altaveu/rendiment.md): utilitats d'estructura
 * (còpia amb semàntica JSON, compartició estructural, pedaços i hash), reducers
 * amb compartició estructural, escalat adaptatiu de la previsualització i
 * pressupostos de temps de les funcions pures sobre un projecte d'1 h.
 * Els llindars de temps són generosos (CI lent); les xifres de referència són
 * al banc de proves (__tests__/altaveu-rendiment.bench.ts).
 */

import { describe, expect, it } from "vitest";
import { projecteGran, compteClips } from "@/lib/altaveu/rendiment/fixture";
import { aplicaDif, clonaJson, comparteix, difEdicio, hashJson } from "@/lib/altaveu/estructura";
import { normalitzaEdicio, trobaClip, type Clip, type Edicio } from "@/lib/altaveu/edicio";
import { actualitzaClip, eliminaClips, mouClip, retallaClip } from "@/lib/altaveu/accions-edicio";
import { avaluaEscena } from "@/lib/altaveu/escena";
import { ControlQualitat, NIVELLS_QUALITAT, esDispositiuFeble } from "@/components/altaveu/motor/Qualitat";

const { e: GRAN, recursos } = projecteGran();

function temps(n: number, fn: (i: number) => unknown): number {
  for (let i = 0; i < 2; i++) fn(i);
  const t0 = performance.now();
  for (let i = 0; i < n; i++) fn(i);
  return (performance.now() - t0) / n;
}

describe("fixture gran", () => {
  it("té la mida del banc de proves", () => {
    expect(GRAN.pistes.length).toBe(20);
    expect(compteClips(GRAN)).toBeGreaterThan(300);
    expect(GRAN.subtitols.linies.length).toBe(2000);
  });
});

describe("clonaJson", () => {
  it("equival a JSON.parse(JSON.stringify(x))", () => {
    const casos: unknown[] = [
      GRAN,
      { a: undefined, b: null, c: NaN, d: Infinity, e: [1, undefined, () => 1, -0], f: new Date(0), g: { toJSON: () => ({ z: 1 }) }, h: "txt", i: true },
      [undefined, NaN, { x: undefined }],
      { niu: { niu: { niu: [1, [2, [3]]] } } },
    ];
    for (const c of casos) expect(clonaJson(c)).toStrictEqual(JSON.parse(JSON.stringify(c)));
  });
  it("és una còpia profunda", () => {
    const x = { a: { b: [1, 2] } };
    const y = clonaJson(x);
    y.a.b.push(3);
    expect(x.a.b).toEqual([1, 2]);
  });
});

describe("comparteix", () => {
  it("retorna la mateixa referència si tot és igual", () => {
    expect(comparteix(GRAN, clonaJson(GRAN))).toBe(GRAN);
  });
  it("reaprofita els subarbres sense canvis i manté el valor nou", () => {
    const b = clonaJson(GRAN);
    (b.pistes[3].clips[2] as Clip).inici += 1;
    const r = comparteix(GRAN, b);
    expect(r).not.toBe(GRAN);
    expect(r).toStrictEqual(b);
    expect(r.subtitols).toBe(GRAN.subtitols);
    expect(r.pistes[0]).toBe(GRAN.pistes[0]);
    expect(r.pistes[3]).not.toBe(GRAN.pistes[3]);
    expect(r.pistes[3].clips[1]).toBe(GRAN.pistes[3].clips[1]);
    expect(r.pistes[3].clips[2]).not.toBe(GRAN.pistes[3].clips[2]);
  });
  it("troba per id els elements desplaçats d'un array", () => {
    const b = clonaJson(GRAN);
    b.pistes[3].clips.splice(0, 1);
    const r = comparteix(GRAN, b);
    expect(r.pistes[3].clips[0]).toBe(GRAN.pistes[3].clips[1]);
  });
  it("semàntica JSON: les claus amb undefined no hi són", () => {
    const a = { x: 1, y: { z: 2 } };
    const r = comparteix(a, { x: 1, y: { z: 2 }, w: undefined } as typeof a);
    expect(r).toBe(a);
    const r2 = comparteix<Record<string, unknown>>(a, { x: 2, y: { z: 2 }, w: undefined, n: { k: undefined, j: 1 } });
    expect(Object.keys(r2)).toEqual(["x", "y", "n"]);
    expect(r2.n).toStrictEqual({ j: 1 });
  });
});

describe("pedaços (difEdicio / aplicaDif)", () => {
  const casos: Array<[string, (e: Edicio) => Edicio]> = [
    ["mou un clip", (e) => mouClip(e, e.pistes[3].clips[4].id, { pistaId: e.pistes[3].id, t: e.pistes[3].clips[4].inici + 2 })],
    ["retalla la principal (ripple)", (e) => retallaClip(e, e.pistes[0].clips[10].id, "fi", e.pistes[0].clips[10].inici + 5)],
    ["elimina clips", (e) => eliminaClips(e, [e.pistes[0].clips[3].id, e.pistes[5].clips[1].id])],
    ["edita un text", (e) => actualitzaClip(e, e.pistes.find((p) => p.tipus === "grafics")!.clips[0].id, (c) => c.tipus === "text" && (c.text = "Nou «text»"))],
    ["subtítols", (e) => ({ ...e, subtitols: { ...e.subtitols, linies: e.subtitols.linies.map((l, i) => (i === 7 ? { ...l, text: "canvi" } : l)) } })],
    ["clau eliminada", (e) => ({ ...e, publicacio: undefined, marcadors: e.marcadors.slice(0, 10) })],
  ];
  for (const [nom, fn] of casos) {
    it(`reconstrueix el document: ${nom}`, () => {
      const despres = fn(GRAN);
      const ops = difEdicio(GRAN, despres);
      expect(ops).not.toBeNull();
      const r = aplicaDif(GRAN, ops!);
      expect(r).toStrictEqual(JSON.parse(JSON.stringify(despres)));
      expect(hashJson(r)).toBe(hashJson(despres));
      // Pedaç petit (no l'edició sencera)
      expect(JSON.stringify(ops).length).toBeLessThan(JSON.stringify(despres).length / 4);
    });
  }
  it("massa canvis → null (s'envia sencera)", () => {
    const b = clonaJson(GRAN);
    b.subtitols.linies.forEach((l, i) => (l.text = `t${i}`));
    expect(difEdicio(GRAN, b, 100)).toBeNull();
  });
  it("rebutja camins invàlids i claus reservades", () => {
    expect(() => aplicaDif({ a: 1 }, [{ c: ["x", "y"], v: 1 }])).toThrow();
    expect(() => aplicaDif({ a: 1 }, [{ c: ["__proto__"], v: { polluted: true } }])).toThrow();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it("hashJson no depèn de l'ordre de les claus", () => {
    expect(hashJson({ a: 1, b: [1, { c: 2, d: 3 }] })).toBe(hashJson({ b: [1, { d: 3, c: 2 }], a: 1 }));
    expect(hashJson({ a: 1 })).not.toBe(hashJson({ a: 2 }));
  });
});

describe("reducers amb compartició estructural", () => {
  it("mouClip només canvia la pista afectada", () => {
    const c = GRAN.pistes[3].clips[4];
    const r = mouClip(GRAN, c.id, { pistaId: GRAN.pistes[3].id, t: c.inici + 1 });
    expect(r).not.toBe(GRAN);
    expect(r.subtitols).toBe(GRAN.subtitols);
    for (let i = 0; i < GRAN.pistes.length; i++) if (i !== 3) expect(r.pistes[i]).toBe(GRAN.pistes[i]);
    expect(trobaClip(r, c.id)!.clip.inici).toBeCloseTo(c.inici + 1, 3);
  });
  it("sense canvis retorna la mateixa edició", () => {
    const c = GRAN.pistes[3].clips[4];
    expect(mouClip(GRAN, c.id, { pistaId: GRAN.pistes[3].id, t: c.inici })).toBe(GRAN);
  });
  it("el resultat és el mateix que amb la normalització clàssica", () => {
    const c = GRAN.pistes[0].clips[20];
    const r = retallaClip(GRAN, c.id, "fi", c.inici + 3);
    expect(JSON.parse(JSON.stringify(r))).toStrictEqual(normalitzaEdicio(r));
  });
});

describe("escalat adaptatiu de qualitat", () => {
  it("baixa si es perden fotogrames i torna a pujar quan va sobrat", () => {
    const q = new ControlQualitat();
    let ara = 0;
    const fotogrames = (n: number, ms: number) => {
      for (let i = 0; i < n; i++) q.registra(ms, (ara += ms));
    };
    fotogrames(200, 16.7);
    expect(q.nivell).toBe(0);
    fotogrames(200, 45);
    expect(q.nivell).toBeGreaterThan(0);
    const baix = q.nivell;
    fotogrames(1200, 16.7);
    expect(q.nivell).toBeLessThan(baix);
  });
  it("una sobrecàrrega sostinguda a 30 fps no es confon amb una pantalla de 30 Hz", () => {
    const q = new ControlQualitat();
    let ara = 0;
    for (let i = 0; i < 2000; i++) q.registra(33.4, (ara += 33.4));
    expect(q.nivell).toBe(NIVELLS_QUALITAT.length - 1);
  });
  it("tots els dispositius comencen a la màxima qualitat (només es baixa amb pèrdues mesurades)", () => {
    expect(esDispositiuFeble({ nuclis: 4, memoriaGb: 4 })).toBe(true);
    expect(esDispositiuFeble({ nuclis: 8, memoriaGb: 16 })).toBe(false);
    expect(new ControlQualitat().nivell).toBe(0);
  });
});

describe("pressupostos de temps (projecte d'1 h, 20 pistes, 2.000 subtítols)", () => {
  it("un pas d'arrossegar (mouClip) cap en un fotograma", () => {
    const c = GRAN.pistes[3].clips[5];
    expect(temps(10, (i) => mouClip(GRAN, c.id, { pistaId: GRAN.pistes[3].id, t: c.inici + i * 0.1 }))).toBeLessThan(40);
  });
  it("normalitzaEdicio", () => {
    expect(temps(10, () => normalitzaEdicio(GRAN))).toBeLessThan(30);
  });
  it("avaluaEscena (cada fotograma de reproducció)", () => {
    expect(temps(200, (i) => avaluaEscena(GRAN, (i * 13.1) % 3600, "16:9", recursos))).toBeLessThan(2);
  });
  it("el pedaç d'un gest és instantani", () => {
    const c = GRAN.pistes[3].clips[5];
    const r = mouClip(GRAN, c.id, { pistaId: GRAN.pistes[3].id, t: c.inici + 1 });
    expect(temps(50, () => difEdicio(GRAN, r))).toBeLessThan(2);
  });
});
