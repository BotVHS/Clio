import { describe, expect, it } from "vitest";
import {
  clauRender,
  edicioPerDefecte,
  generarLinies,
  geometriaEncaixat,
  geometriaRetall,
  intervalASortida,
  migrarEdicio,
  nomFitxerExport,
  paraulaActiva,
  paraulesDelRang,
  paraulesProporcionals,
  pleASortida,
  regenerarSubtitols,
  sortidaAPle,
  type SegmentContext,
} from "@/lib/altaveu";
import { extreureParaules, normalitzarSortidaRunpod } from "@/lib/municipi-plens";

describe("Altaveu — geometria del retall", () => {
  it("9:16 sobre 1920×1080 amb zoom 1,25 (exemple provat del document)", () => {
    // cw = 1080·(1080/1920) = 607,5 → /1,25 = 486; ch = 1080/1,25 = 864
    expect(geometriaRetall(1920, 1080, "9:16", { cx: 0.5, cy: 0.5, zoom: 1.25 })).toEqual({ x: 717, y: 108, w: 486, h: 864 });
  });

  it("limita el retall dins de la font", () => {
    const r = geometriaRetall(1920, 1080, "9:16", { cx: 1, cy: 0, zoom: 1 });
    expect(r.x + r.w).toBe(1920);
    expect(r.y).toBe(0);
    expect(r.h).toBe(1080);
    const l = geometriaRetall(1920, 1080, "9:16", { cx: 0, cy: 0.5, zoom: 1 });
    expect(l.x).toBe(0);
  });

  it("16:9 sobre font 16:9 amb zoom 1 és la font sencera", () => {
    expect(geometriaRetall(1920, 1080, "16:9", { cx: 0.5, cy: 0.5, zoom: 1 })).toEqual({ x: 0, y: 0, w: 1920, h: 1080 });
  });

  it("dimensions parelles i zoom limitat a 3", () => {
    const r = geometriaRetall(1280, 720, "4:5", { cx: 0.3, cy: 0.5, zoom: 9 });
    expect(r.w % 2).toBe(0);
    expect(r.h % 2).toBe(0);
    expect(r.h).toBe(240);
  });

  it("encaixat: vídeo sencer centrat amb bandes", () => {
    expect(geometriaEncaixat(1920, 1080, "9:16")).toEqual({ x: 0, y: 656, w: 1080, h: 608 });
    expect(geometriaEncaixat(1920, 1080, "16:9")).toEqual({ x: 0, y: 0, w: 1920, h: 1080 });
  });
});

describe("Altaveu — temps ple ↔ sortida", () => {
  const trams = [
    { inici: 100, fi: 105 },
    { inici: 110, fi: 112 },
  ];
  it("pleASortida i sortidaAPle", () => {
    expect(pleASortida(trams, 102)).toBe(2);
    expect(pleASortida(trams, 107)).toBeNull();
    expect(pleASortida(trams, 111)).toBe(6);
    expect(sortidaAPle(trams, 6)).toBe(111);
  });
  it("intervalASortida divideix els elements que travessen un buit", () => {
    expect(intervalASortida(trams, 104, 111)).toEqual([
      { inici: 4, fi: 5 },
      { inici: 5, fi: 6 },
    ]);
    expect(intervalASortida(trams, 106, 109)).toEqual([]);
  });
});

describe("Altaveu — subtítols", () => {
  const segs: SegmentContext[] = [
    { idx: 0, start: 10, end: 14, text: "Això no és cert. La l.lei és clara", speaker: "S0", regidorId: "r1", paraules: null },
    { idx: 1, start: 15, end: 17, text: "Doncs no", speaker: "S1", regidorId: "r2", paraules: [[15, 15.5, "Doncs"], [15.6, 16.2, "no"]] },
  ];

  it("repartiment proporcional: comença i acaba amb el segment", () => {
    const ws = paraulesProporcionals(10, 14, "Això no és cert.");
    expect(ws[0].inici).toBe(10);
    expect(ws[ws.length - 1].fi).toBe(14);
    for (let i = 1; i < ws.length; i++) expect(ws[i].inici).toBeCloseTo(ws[i - 1].fi, 3);
  });

  it("paraulesDelRang barreja paraules reals i proporcionals", () => {
    const { paraules, reals } = paraulesDelRang(segs, 0, 100);
    expect(reals).toBe(false);
    expect(paraules.find((p) => p.t === "Doncs")).toMatchObject({ inici: 15, fi: 15.5, parlant: "r2" });
  });

  it("generarLinies talla per frase i per parlant i neteja la ela geminada", () => {
    const { paraules } = paraulesDelRang(segs, 0, 100);
    const linies = generarLinies(paraules, [{ inici: 0, fi: 100 }], { maxCaractersLinia: 26, maxLinies: 2 });
    expect(linies.map((l) => l.text.replace(/\n/g, " "))).toEqual(["Això no és cert.", "La l·lei és clara", "Doncs no"]);
    expect(linies[2].parlant).toBe("r2");
    for (const l of linies) expect(l.fi).toBeGreaterThan(l.inici);
  });

  it("generarLinies respecta la llargada i parteix en dues línies equilibrades", () => {
    const text = "Aquest és un text prou llarg perquè calgui partir-lo en dues línies equilibrades";
    const { paraules } = paraulesDelRang([{ idx: 0, start: 0, end: 5, text, speaker: null, regidorId: null }], 0, 10);
    const linies = generarLinies(paraules, [{ inici: 0, fi: 10 }], { maxCaractersLinia: 26, maxLinies: 2 });
    for (const l of linies) {
      for (const fila of l.text.split("\n")) expect(fila.length).toBeLessThanOrEqual(30);
      expect(l.text.split("\n").length).toBeLessThanOrEqual(2);
    }
  });

  it("paraula a paraula: grups de N paraules", () => {
    const { paraules } = paraulesDelRang(segs, 0, 100);
    const linies = generarLinies(paraules, [{ inici: 0, fi: 100 }], { maxCaractersLinia: 26, maxLinies: 1, paraulesPerGrup: 2 });
    for (const l of linies) expect(l.text.split(" ").length).toBeLessThanOrEqual(2);
  });

  it("paraulaActiva", () => {
    const l = { id: "l", inici: 0, fi: 2, text: "a b", paraules: [{ t: "a", inici: 0, fi: 1 }, { t: "b", inici: 1, fi: 2 }] };
    expect(paraulaActiva(l, 0.5)).toBe(0);
    expect(paraulaActiva(l, 1.2)).toBe(1);
    expect(paraulaActiva(l, -1)).toBe(-1);
  });
});

describe("Altaveu — edició", () => {
  const segs: SegmentContext[] = [{ idx: 0, start: 10, end: 14, text: "Això no és cert", speaker: "S0", regidorId: "r1" }];
  const e = edicioPerDefecte({
    inici: 9, fi: 15, format: "9:16", segments: segs,
    regidors: [{ id: "r1", nom: "Maria Puig", linia2: "ERC", color: "#F59E0B" }], ganxo: "Ganxo",
  });

  it("edicioPerDefecte genera subtítols, rètol i ganxo, i és vàlida", () => {
    expect(e.subtitols.linies.length).toBeGreaterThan(0);
    expect(e.retols[0]).toMatchObject({ nom: "Maria Puig", regidorId: "r1" });
    expect(e.textos[0].tipus).toBe("ganxo");
    expect(() => migrarEdicio(JSON.parse(JSON.stringify(e)))).not.toThrow();
  });

  it("migrarEdicio rebutja edicions no vàlides i ordena els trams", () => {
    expect(() => migrarEdicio({ ...e, versio: 2 })).toThrow();
    const m = migrarEdicio({ ...e, trams: [{ id: "b", inici: 20, fi: 25 }, { id: "a", inici: 9, fi: 15 }] });
    expect(m.trams.map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("clauRender és canònica i depèn del format i de la font", () => {
    const copia = JSON.parse(JSON.stringify(e));
    expect(clauRender(copia, "9:16", 0)).toBe(clauRender(e, "9:16", 0));
    expect(clauRender(e, "9:16", 0)).not.toBe(clauRender(e, "16:9", 0));
    expect(clauRender(e, "9:16", 0)).not.toBe(clauRender(e, "9:16", 5));
  });

  it("regenerarSubtitols conserva les línies manuals", () => {
    const amb = { ...e, subtitols: { ...e.subtitols, linies: [{ id: "m", inici: 9.5, fi: 9.9, text: "Manual", manual: true }] } };
    const s = regenerarSubtitols(amb, segs, true);
    expect(s.linies.some((l) => l.id === "m")).toBe(true);
  });

  it("nomFitxerExport", () => {
    expect(nomFitxerExport({ data: "2026-09-30T10:00:00Z", regidor: "Maria Puig", titol: "Això no és cert!", format: "9:16" })).toBe(
      "2026-09-30-maria-puig-aixo-no-es-cert-9x16.mp4",
    );
  });
});

describe("Plens — temps per paraula del worker", () => {
  const output = {
    segments: [
      { start: 0, end: 1, text: "Hola a tots", speaker: "S0", words: [{ word: "Hola", start: 0, end: 0.4 }, { word: "a", start: 0.45, end: 0.5 }, { word: "tots", start: 0.55, end: 1 }] },
      { start: 1, end: 2, text: "  ", speaker: "S0", words: [] },
      { start: 2, end: 3, text: "Sense paraules", speaker: "S1" },
    ],
  };
  it("alinea els índexs amb normalitzarSortidaRunpod (segments buits descartats)", () => {
    const t = normalitzarSortidaRunpod(output)!;
    const p = extreureParaules(output)!;
    expect(p.segments.length).toBe(t.segments.length);
    expect(p.segments[0]).toEqual([[0, 0.4, "Hola"], [0.45, 0.5, "a"], [0.55, 1, "tots"]]);
    expect(p.segments[1]).toBeNull();
  });
  it("retorna null si el worker no envia paraules", () => {
    expect(extreureParaules({ segments: [{ start: 0, end: 1, text: "Hola" }] })).toBeNull();
  });
});
