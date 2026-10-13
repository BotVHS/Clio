import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { ajustaBbox, aMapa, desprojecta, dinsBbox, nivellDetall, projecta, zoomAlPunt, type Bbox } from "@/lib/atles-geo";

const ROOT = path.resolve(__dirname, "..");
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, "public/maps/atles-catalunya.v1.json"), "utf8"));
const bcn = JSON.parse(fs.readFileSync(path.join(ROOT, "public/maps/atles-barcelona.v1.json"), "utf8"));
const ref = JSON.parse(fs.readFileSync(path.join(ROOT, "prisma/data/territori-catalunya.json"), "utf8"));

const PATH_RE = /^M-?\d+ -?\d+[lMz0-9 \-]*$/;

describe("Atles — fitxer de geometria de Catalunya", () => {
  it("té 947 municipis, 43 comarques (amb el Lluçanès), 9 vegueries i 44 demarcacions", () => {
    expect(cat.municipis).toHaveLength(947);
    expect(cat.comarques).toHaveLength(43);
    expect(cat.comarques.find((c: { codi: string }) => c.codi === "43").nom).toBe("Lluçanès");
    expect(cat.vegueries).toHaveLength(9);
    expect(cat.demarcacions).toHaveLength(44);
  });

  it("cada INE és únic, de 5 xifres i d'una província catalana", () => {
    const ines = cat.municipis.map((m: { ine: string }) => m.ine);
    expect(new Set(ines).size).toBe(947);
    for (const ine of ines) expect(ine).toMatch(/^(08|17|25|43)\d{3}$/);
  });

  it("els paths són vàlids i els punts d'etiqueta cauen dins el bbox", () => {
    for (const m of cat.municipis) {
      expect(m.d).toMatch(PATH_RE);
      const bb = m.bb as Bbox;
      expect(bb[0]).toBeLessThanOrEqual(bb[2]);
      expect(bb[1]).toBeLessThanOrEqual(bb[3]);
      expect(dinsBbox(bb, m.c[0], m.c[1], 1)).toBe(true);
      expect(bb[0]).toBeGreaterThanOrEqual(0);
      expect(bb[2]).toBeLessThanOrEqual(cat.viewBox[2]);
    }
  });

  it("la població total és coherent (≈ 8,1 milions)", () => {
    const pob = cat.municipis.reduce((s: number, m: { pob?: number }) => s + (m.pob ?? 0), 0);
    expect(pob).toBeGreaterThan(7_900_000);
    expect(pob).toBeLessThan(8_400_000);
  });
});

describe("Atles — subvista de Barcelona", () => {
  it("té 10 districtes i 73 barris", () => {
    expect(bcn.districtes).toHaveLength(10);
    expect(bcn.barris).toHaveLength(73);
    expect(bcn.municipi).toBe("08019");
  });

  it("el bbox dels barris ÷ factor encaixa amb el del municipi 08019 (± 3 u)", () => {
    const m = cat.municipis.find((x: { ine: string }) => x.ine === "08019");
    const f = bcn.factor;
    const xs = bcn.barris.flatMap((b: { bb: number[] }) => [b.bb[0], b.bb[2]]);
    const ys = bcn.barris.flatMap((b: { bb: number[] }) => [b.bb[1], b.bb[3]]);
    const bb = [Math.min(...xs) / f, Math.min(...ys) / f, Math.max(...xs) / f, Math.max(...ys) / f];
    for (let i = 0; i < 4; i++) expect(Math.abs(bb[i] - m.bb[i])).toBeLessThanOrEqual(3);
  });
});

describe("Atles — fitxer de referència (seed i servidor)", () => {
  it("coincideix amb el de geometria i inclou demarcació i Barcelona", () => {
    expect(ref.municipis).toHaveLength(947);
    expect(ref.municipis.map((m: { ine: string }) => m.ine).sort()).toEqual(cat.municipis.map((m: { ine: string }) => m.ine).sort());
    expect(ref.municipis.find((m: { ine: string }) => m.ine === "08019").demarcacio).toBe("BCN");
    expect(ref.municipis.find((m: { ine: string }) => m.ine === "08101").demarcacio).toBe("13");
    expect(ref.barcelona.districtes).toHaveLength(10);
    expect(ref.barcelona.barris).toHaveLength(73);
    expect(ref.kmPerUnitat).toBeGreaterThan(0.1);
    expect(ref.kmPerUnitat).toBeLessThan(0.2);
  });
});

describe("Atles — projecció i zoom", () => {
  it("la projecció anada i tornada té un error < 1e-9", () => {
    const p = cat.projeccio;
    for (const [lon, lat] of [[2.17, 41.38], [0.62, 41.61], [3.3, 42.3]]) {
      const [x, y] = projecta(lon, lat, p);
      const [lon2, lat2] = desprojecta(x, y, p);
      expect(Math.abs(lon2 - lon)).toBeLessThan(1e-9);
      expect(Math.abs(lat2 - lat)).toBeLessThan(1e-9);
    }
  });

  it("Barcelona (2,17 E 41,39 N) cau dins el bbox del municipi 08019", () => {
    const [x, y] = projecta(2.17, 41.39, cat.projeccio);
    const m = cat.municipis.find((x: { ine: string }) => x.ine === "08019");
    expect(dinsBbox(m.bb, x, y, 2)).toBe(true);
  });

  it("el zoom al cursor deixa fix el punt sota el cursor", () => {
    const t = { k: 0.4, x: 10, y: -20 };
    const abans = aMapa(t, 300, 200);
    const t2 = zoomAlPunt(t, 2.5, 300, 200);
    const despres = aMapa(t2, 300, 200);
    expect(Math.abs(abans[0] - despres[0])).toBeLessThan(1e-9);
    expect(Math.abs(abans[1] - despres[1])).toBeLessThan(1e-9);
    expect(t2.k).toBeCloseTo(1);
  });

  it("ajustaBbox centra el bbox i respecta els límits", () => {
    const t = ajustaBbox([0, 0, 2020, 1994], 1010, 997, 0);
    expect(t.k).toBeCloseTo(0.5);
    expect(ajustaBbox([0, 0, 10, 10], 1000, 1000, 0, { max: 40 }).k).toBe(40);
    expect(nivellDetall(1)).toBe("catalunya");
    expect(nivellDetall(20)).toBe("barri");
  });
});
