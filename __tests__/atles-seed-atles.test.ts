import path from "path";
import { describe, expect, it } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const seed = require(path.resolve(__dirname, "../scripts/seed-atles.js"));

describe("seed-atles — catàlegs per versió, sense sobreescriure", () => {
  const defaults = seed.carregaDefaults();

  it("a una BD nova ho insereix tot marcat com a sistema", () => {
    const pla = seed.planificaSeedAtles(defaults, 0);
    expect(pla.versio).toBe(defaults.versio);
    expect(pla.tipusOrgan.length).toBe(defaults.tipusOrgan.length);
    expect(pla.tipusOrgan.every((o: { sistema: boolean }) => o.sistema)).toBe(true);
    expect(pla.reglesAlerta.find((r: { clau: string }) => r.clau === "VEGUERIA_SENSE_PRESIDENT").activa).toBe(false);
    expect(pla.eleccions.find((e: { nom: string }) => e.nom === "Municipals 2027")).toMatchObject({ data: "2027-05-23", activa: true });
    expect(pla.tipusCarrec.find((c: { clau: string }) => c.clau === "COORDINADOR_DISTRICTE")).toBeTruthy();
  });

  it("si la versió ja està aplicada no fa res (els canvis de l'usuari es respecten)", () => {
    expect(seed.planificaSeedAtles(defaults, defaults.versio)).toBeNull();
  });

  it("en una versió nova només insereix els elements marcats amb `des`", () => {
    const d2 = { ...defaults, versio: defaults.versio + 1, tipusCarrec: [...defaults.tipusCarrec, { clau: "NOU", nom: "Nou", categoria: "ALTRE", des: defaults.versio + 1 }] };
    const pla = seed.planificaSeedAtles(d2, defaults.versio);
    expect(pla.tipusCarrec.map((c: { clau: string }) => c.clau)).toEqual(["NOU"]);
    expect(pla.tipusCarrec[0].des).toBeUndefined();
    expect(pla.tipusOrgan).toEqual([]);
  });
});
