import { describe, expect, it } from "vitest";
import { filtraHistorialPotencial, filtraPotencial, veuPotencial } from "@/lib/jovent-potencial";

describe("Jovent — potencial polític només per a admins", () => {
  it("només ADMIN i MASTER el veuen", () => {
    expect(veuPotencial("ADMIN")).toBe(true);
    expect(veuPotencial("MASTER")).toBe(true);
    expect(veuPotencial("ASSESSOR")).toBe(false);
    expect(veuPotencial("COLLABORADOR")).toBe(false);
    expect(veuPotencial(undefined)).toBe(false);
  });

  it("treu el camp de la fitxa si no es pot veure", () => {
    const m = { id: "1", nom: "A", potencial: "ALT" };
    expect(filtraPotencial(m, true)).toEqual(m);
    expect(filtraPotencial(m, false)).toEqual({ id: "1", nom: "A" });
    expect("potencial" in filtraPotencial(m, false)).toBe(false);
  });

  it("treu de l'historial els canvis de potencial", () => {
    const h = [{ camp: "estat" }, { camp: "potencial" }, { camp: null }];
    expect(filtraHistorialPotencial(h, true)).toHaveLength(3);
    expect(filtraHistorialPotencial(h, false)).toEqual([{ camp: "estat" }, { camp: null }]);
  });
});
