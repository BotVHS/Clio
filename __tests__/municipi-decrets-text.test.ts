import { describe, it, expect } from "vitest";
import { corregeixDataIA, datesEnLletres, extreuDataDecret, extreuNumeroDecret } from "@/lib/municipi-decrets-text";

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

// Decret real de Vic (esPublico Gestiona), retallat
const VIC = `RESOLUCIÓ
12989/2026	Expedient núm.:
Vista la proposta de resolució PR/2026/882 de 8 / de juny / 2026.
Qui subscriu, donant compliment als arts. 172.1 i 175 del Reial Decret 2568/1986,
de 28 de novembre, pel qual s’aprova el Reglament
Vist que la Junta de Govern Local, en la sessió del 20 d’octubre de 2025, va aprovar
PRIMER. Donar-se per assabentat de la inscripció ... amb codi 2025/11/183.
Codi Validació: 74CECKQHNRXQDNPL54TGS7H3E
DECRET	
Número: 2026-5085
 
Data: 10/06/2026
---
No obstant això, l’ alcalde resoldrà el que consideri més escaient.
DECRET	
Número: 2026-5085
 
Data: 10/06/2026`;

describe("extreuDataDecret", () => {
  it("fa servir la data de signatura del peu (DD/MM/AAAA), no la d'un acord anterior", () => {
    expect(iso(extreuDataDecret(VIC))).toBe("2026-06-10");
  });
  it("sense peu, agafa la darrera data en lletres (també amb apòstrof tipogràfic)", () => {
    expect(iso(extreuDataDecret("Vic, 3 de juliol de 2026. Aprovat el 20 d’octubre de 2025 i signat l'1 d’agost del 2026"))).toBe("2026-08-01");
  });
  it("com a últim recurs, dates numèriques en DD/MM/AAAA", () => {
    expect(iso(extreuDataDecret("Signat el 03/07/2026"))).toBe("2026-07-03");
  });
  it("no s'inventa cap data", () => {
    expect(extreuDataDecret("sense dates")).toBeNull();
    expect(extreuDataDecret("Data: 31/02/2026")).toBeNull();
  });
  it("dates en lletres", () => {
    expect(datesEnLletres("10 de març de 2026").map(iso)).toEqual(["2026-03-10"]);
  });
});

describe("extreuNumeroDecret", () => {
  it("prioritza el número del peu i ignora el Reial Decret citat", () => {
    expect(extreuNumeroDecret(VIC)).toBe("2026-5085");
    expect(extreuNumeroDecret("Segons el Reial Decret 2568/1986, DECRET núm. 245/2026")).toBe("245/2026");
  });
});

describe("corregeixDataIA", () => {
  it("la data de signatura explícita mana sobre la de la IA", () => {
    expect(corregeixDataIA("2026-10-06", VIC)).toBe("2026-06-10");
  });
  it("desgira dia i mes si la IA ha llegit DD/MM com MM/DD", () => {
    expect(corregeixDataIA("2026-10-06", "Signat a Vic el 10/06/2026")).toBe("2026-06-10");
  });
  it("respecta una data correcta o ambigua", () => {
    expect(corregeixDataIA("2026-06-10", "Signat a Vic el 10/06/2026")).toBe("2026-06-10");
    expect(corregeixDataIA("2026-10-06", "Signat el 06/10/2026 (proposta del 10/06/2026)")).toBe("2026-10-06");
    expect(corregeixDataIA(null, "sense dates")).toBeNull();
  });
});
