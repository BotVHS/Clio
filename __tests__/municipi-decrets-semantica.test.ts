import { describe, it, expect } from "vitest";
import { BONUS_LITERAL, combinaResultats, SIM_MINIMA } from "@/lib/municipi-decrets-semantica";

describe("combinaResultats", () => {
  it("ordena per similitud i descarta els semàntics febles", () => {
    const r = combinaResultats([{ id: "a", sim: 0.4 }, { id: "b", sim: 0.8 }, { id: "c", sim: 0.1 }], [], 10);
    expect(r.map((x) => x.id)).toEqual(["b", "a"]);
  });
  it("la coincidència literal suma i rescata els febles", () => {
    const r = combinaResultats([{ id: "a", sim: 0.5 }, { id: "c", sim: 0.1 }], ["c"], 10);
    expect(r.find((x) => x.id === "c")).toMatchObject({ literal: true, sim: 0.1, score: 0.1 + BONUS_LITERAL });
  });
  it("inclou literals sense embedding, en l'ordre rebut, i respecta el límit", () => {
    const r = combinaResultats([{ id: "a", sim: 0.9 }], ["x", "y", "a"], 3);
    expect(r.map((x) => x.id)).toEqual(["a", "x", "y"]);
    expect(r[1]).toMatchObject({ sim: null, literal: true });
    expect(r[1].score).toBeCloseTo(BONUS_LITERAL + SIM_MINIMA);
    expect(combinaResultats([{ id: "a", sim: 0.9 }], ["x", "y"], 2).map((x) => x.id)).toEqual(["a", "x"]);
  });
});
