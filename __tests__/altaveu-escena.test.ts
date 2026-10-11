import { describe, expect, it } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import recursosFixture from "../__fixtures__/altaveu/recursos.json";
import marcaFixture from "../__fixtures__/altaveu/marca.json";
import { edicioDePlantillaSistema, type EdicioV2, type MarcaV2 } from "@/lib/altaveu/edicio";
import { COLOR_RANURA, avaluaAudio, avaluaEscena, estatAnimacio, geometriaCapa, type CapaVisual, type Escena, type RecursMeta } from "@/lib/altaveu/escena";
import { dbALineal, easing } from "@/lib/altaveu/temps";

const E = fixture as unknown as EdicioV2;
const MARCA = marcaFixture as unknown as MarcaV2;
const RECURSOS = new Map((recursosFixture as unknown as RecursMeta[]).map((r) => [r.id, r]));
const clona = <T>(v: T): T => JSON.parse(JSON.stringify(v));

function simple(esc: Escena): CapaVisual {
  if (esc.principal.tipus !== "simple") throw new Error(`esperava simple, és ${esc.principal.tipus}`);
  return esc.principal.capa;
}

describe("avaluaEscena: pista principal", () => {
  it("clip de vídeo amb encaix «retall» i efectes amb fotogrames clau", () => {
    const esc = avaluaEscena(E, 2, "9:16", RECURSOS);
    expect([esc.w, esc.h, esc.fons]).toEqual([1080, 1920, "#000000"]);
    const c = simple(esc);
    expect(c.font).toEqual({ tipus: "video", recursId: "rA", tRecurs: 1834 });
    expect(c.origen).toEqual({ x: 464, y: 0, w: 608, h: 1080 });
    expect(c.desti).toEqual({ cx: 540, cy: 960, w: 1080, h: 1920, rotacio: 0 });
    expect(c.efectes).toEqual([{ efecte: "ajustos", params: { brillantor: 0, contrast: 1.08, saturacio: 1.15, gamma: 1 } }]);
    const a1 = simple(avaluaEscena(E, 1, "9:16", RECURSOS));
    expect(a1.efectes[0].params.contrast).toBeCloseTo(1 + 0.08 * easing("suau", 0.5));
  });

  it("transició: totes dues capes i el progrés", () => {
    const esc = avaluaEscena(E, 8.25, "9:16", RECURSOS);
    expect(esc.principal.tipus).toBe("transicio");
    if (esc.principal.tipus !== "transicio") return;
    expect(esc.principal.transicio).toBe("fos-negre");
    expect(esc.principal.progres).toBeCloseTo(0.5);
    expect(esc.principal.a.font).toEqual({ tipus: "video", recursId: "rA", tRecurs: 1840.25 });
    expect(esc.principal.b.font).toEqual({ tipus: "video", recursId: "rB", tRecurs: 1003.25 });
    // cB en mode «difuminat»: vídeo sencer encaixat sobre el seu retall difuminat
    expect(esc.principal.b.origen).toEqual({ x: 0, y: 0, w: 1920, h: 1080 });
    expect([esc.principal.b.desti.w, esc.principal.b.desti.h]).toEqual([1080, 608]);
    expect(esc.principal.b.fonsDifuminat).toEqual({ rect: { x: 656, y: 0, w: 608, h: 1080 } });
  });

  it("encaix per format: «encaixat» amb color de bandes en 16:9", () => {
    const c = simple(avaluaEscena(E, 10, "16:9", RECURSOS));
    expect(c.fonsColor).toBe("#101010");
    expect([c.desti.w, c.desti.h]).toEqual([1920, 1080]);
  });

  it("imatge amb Ken Burns (fotogrames clau d'escala) i LUT", () => {
    const c = simple(avaluaEscena(E, 15, "9:16", RECURSOS));
    expect(c.font).toEqual({ tipus: "imatge", recursId: "rD" });
    const k = 1 + 0.15 * easing("suau", 0.25);
    expect(c.desti.w).toBeCloseTo(1080 * k);
    expect(c.desti.h).toBeCloseTo(676 * k);
    expect(c.fonsColor).toBe("#0F172A");
    expect(c.efectes).toEqual([{ efecte: "lut", params: { lut: "cinema", intensitat: 0.8 } }]);
  });

  it("fotograma congelat, color i final del projecte", () => {
    const f = simple(avaluaEscena(E, 18.5, "9:16", RECURSOS));
    expect(f.font).toEqual({ tipus: "fotograma", recursId: "rB", tRecurs: 1009 });
    expect(f.efectes[0].efecte).toBe("bn");
    const c = simple(avaluaEscena(E, 20, "9:16", RECURSOS));
    expect(c.font).toEqual({ tipus: "color", color: "#0F172A", color2: "#1E293B" });
    expect(avaluaEscena(E, 20.5, "9:16", RECURSOS).principal).toEqual({ tipus: "buit" });
  });

  it("ranura buida o recurs sense metadades: marcador de color", () => {
    const pl = edicioDePlantillaSistema("frase-destacada", "9:16");
    const c = simple(avaluaEscena(pl, 1, "9:16", new Map()));
    expect(c.font).toEqual({ tipus: "color", color: COLOR_RANURA });
  });

  it("pista principal oculta", () => {
    const e = clona(E);
    e.pistes[0].oculta = true;
    expect(avaluaEscena(e, 2, "9:16", RECURSOS).principal).toEqual({ tipus: "buit" });
  });
});

describe("avaluaEscena: superposicions, logo i gràfics", () => {
  it("PiP amb ajust «contenir», animació d'entrada i màscara animada", () => {
    const esc = avaluaEscena(E, 3.15, "9:16", RECURSOS);
    expect(esc.superposicions).toHaveLength(1);
    const p = esc.superposicions[0];
    expect(p.font).toEqual({ tipus: "video", recursId: "rC", tRecurs: 40.15 });
    expect(p.desti.cx).toBeCloseTo(777.6);
    expect(p.desti.cy).toBeCloseTo(422.4);
    expect(p.desti.w).toBeCloseTo(486);
    expect(p.desti.h).toBeCloseTo(273.375);
    expect(p.opacitat).toBeCloseTo(0.5);
    expect(p.mascares[0].cx).toBeCloseTo(0.306);
    expect(p.z).toBe(1);
  });

  it("sobreescriptura de la transformació per format", () => {
    const p = avaluaEscena(E, 4, "16:9", RECURSOS).superposicions[0];
    expect([p.desti.cx, p.desti.cy, p.desti.w, p.desti.h]).toEqual([1536, 270, 672, 378]);
  });

  it("adhesiu emoji amb batec", () => {
    const esc = avaluaEscena(E, 12.5, "9:16", RECURSOS);
    const a = esc.superposicions.find((c) => c.clipId === "ad1")!;
    expect(a.font).toEqual({ tipus: "adhesiu", emoji: "👏" });
    expect(a.desti.w).toBeCloseTo(320 * (1 + 0.04 * Math.sin((2 * Math.PI * 0.5) / 0.9)));
    expect([a.desti.cx, a.desti.cy]).toEqual([864, 1344]);
  });

  it("logo de la marca (només amb marca i marca.logo)", () => {
    expect(avaluaEscena(E, 1, "9:16", RECURSOS).logo).toBeNull();
    const logo = avaluaEscena(E, 1, "9:16", RECURSOS, { marca: MARCA }).logo!;
    expect(logo.font).toEqual({ tipus: "imatge", recursId: "rL" });
    expect([logo.desti.w, logo.desti.h]).toEqual([180, 90]);
    expect(logo.desti.cx).toBeCloseTo(928.8);
    expect(logo.opacitat).toBe(0.9);
    const sense = clona(E);
    sense.marca.logo = false;
    expect(avaluaEscena(sense, 1, "9:16", RECURSOS, { marca: MARCA }).logo).toBeNull();
  });

  it("gràfics en ordre de pista amb l'estat de les animacions", () => {
    expect(avaluaEscena(E, 0.2, "9:16", RECURSOS).grafics.map((g) => g.clip.id)).toEqual(["tx1"]);
    const esc = avaluaEscena(E, 1, "9:16", RECURSOS);
    expect(esc.grafics.map((g) => g.clip.id)).toEqual(["rt1", "tx1"]);
    const pop = avaluaEscena(E, 0.2, "9:16", RECURSOS).grafics[0].estat;
    expect(pop.opacitat).toBe(1);
    expect(pop.escala).toBeCloseTo(0.6 + 0.48 * easing("sortida", 0.5 / 0.7));
    const puja = avaluaEscena(E, 8.2, "9:16", RECURSOS).grafics.find((g) => g.clip.id === "tx2")!.estat;
    expect(puja.opacitat).toBeCloseTo(0.5 / 0.6);
    expect(puja.dy).toBeCloseTo(0.05 * (1 - easing("sortida", 0.5)));
    expect(puja.rotacio).toBeCloseTo(-4 + 4 * easing("sortida", 0.2));
    // Sortida (fosa 0.3 s) al final de tx1 (0 → 3)
    const sortida = avaluaEscena(E, 2.85, "9:16", RECURSOS).grafics.find((g) => g.clip.id === "tx1")!.estat;
    expect(sortida.opacitat).toBeCloseTo(0.5);
  });

  it("subtítol actiu, paraula activa i barra de progrés", () => {
    const s = avaluaEscena(E, 0.9, "9:16", RECURSOS).subtitol!;
    expect(s.linia.id).toBe("l1");
    expect(s.paraulaActiva).toBe(1);
    expect(avaluaEscena(E, 12.6, "9:16", RECURSOS).subtitol).toBeNull();
    expect(avaluaEscena(E, 16, "9:16", RECURSOS).subtitol?.linia.id).toBe("l5");
    expect(avaluaEscena(E, 10.25, "9:16", RECURSOS).barra).toEqual({ progres: 0.5 });
    const sense = clona(E);
    sense.subtitols.activat = false;
    sense.barraProgres.activat = false;
    const esc = avaluaEscena(sense, 0.9, "9:16", RECURSOS);
    expect([esc.subtitol, esc.barra]).toEqual([null, null]);
  });
});

describe("primitives", () => {
  it("geometriaCapa: encaix, ajust i costat", () => {
    expect(geometriaCapa(1920, 1080, "9:16", { tipus: "encaix", encaix: { mode: "retall", cx: 0.5, cy: 0.5, zoom: 1 } })).toEqual({ origen: { x: 656, y: 0, w: 608, h: 1080 }, w: 1080, h: 1920 });
    expect(geometriaCapa(1920, 1080, "9:16", { tipus: "ajust", ajust: "cobrir" })).toMatchObject({ w: 1920 * (16 / 9), h: 1920 });
    expect(geometriaCapa(1920, 1080, "9:16", { tipus: "ajust", ajust: "original" })).toMatchObject({ w: 1920, h: 1080 });
    // Retall de la font abans d'encaixar
    expect(geometriaCapa(1000, 1000, "1:1", { tipus: "ajust", ajust: "contenir" }, { dalt: 0, baix: 0, esquerra: 0.25, dreta: 0.25 })).toEqual({ origen: { x: 250, y: 0, w: 500, h: 1000 }, w: 540, h: 1080 });
    expect(geometriaCapa(400, 200, "16:9", { tipus: "costat", costat: 180 })).toMatchObject({ w: 180, h: 90 });
  });

  it("estatAnimacio: neutre fora de les animacions", () => {
    expect(estatAnimacio({ animEntrada: { id: "fosa", durada: 0.5 }, animSortida: null }, 1, 3)).toEqual({ opacitat: 1, escala: 1, dx: 0, dy: 0, rotacio: 0, revela: 1 });
    expect(estatAnimacio({ animEntrada: { id: "escriu", durada: 1 } }, 0.25, 3).revela).toBe(0.25);
    expect(estatAnimacio({ animEntrada: { id: "difumina-entra", durada: 1 } }, 0, 3).difuminat).toBe(20);
  });
});

describe("avaluaAudio", () => {
  it("encadenat de la transició, ducking de la música i volum de la pista", () => {
    const a = avaluaAudio(E, 8.25, RECURSOS);
    expect(a.map((x) => x.clipId)).toEqual(["cA", "cB", "cM"]);
    expect(a[0]).toMatchObject({ recursId: "rA", tRecurs: 1840.25, rol: "veu", velocitat: 1 });
    expect(a[0].guanyLineal).toBeCloseTo(0.5);
    expect(a[1].guanyLineal).toBeCloseTo(0.5);
    // música: −12 dB del clip, −14 de ducking i −2 de l'ajust manual
    expect(a[2].rol).toBe("musica");
    expect(a[2].guanyLineal).toBeCloseTo(dbALineal(-28));
    // fora de la veu, la música torna a −12 (−2 de l'ajust)
    expect(avaluaAudio(E, 13, RECURSOS).find((x) => x.clipId === "cM")!.guanyLineal).toBeCloseTo(dbALineal(-14));
  });

  it("foses del clip i àudio de la superposició", () => {
    const pip = avaluaAudio(E, 3.15, RECURSOS).find((x) => x.clipId === "cC")!;
    expect(pip.guanyLineal).toBeCloseTo(dbALineal(-6) * 0.5);
    const m = avaluaAudio(E, 0.5, RECURSOS).find((x) => x.clipId === "cM")!;
    expect(m.guanyLineal).toBeCloseTo(dbALineal(-12 - 14 - 2) * 0.5);
  });

  it("transició amb àudio «tall» (glitch) i pistes silenciades", () => {
    const e = clona(E);
    e.transicions[0].tipus = "glitch";
    expect(avaluaAudio(e, 8.1, RECURSOS).map((x) => x.clipId)).toEqual(["cA", "cM"]);
    expect(avaluaAudio(e, 8.4, RECURSOS).map((x) => x.clipId)).toEqual(["cB", "cM"]);
    const s = clona(E);
    s.pistes.find((p) => p.id === "pA2")!.oculta = true;
    expect(avaluaAudio(s, 13, RECURSOS).map((x) => x.clipId)).toEqual(["cB"]);
  });
});
