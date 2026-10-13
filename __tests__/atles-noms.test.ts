import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { construeixIndex, levenshtein, normalitza, resolNom, SINONIMS_MUNICIPIS, cercaNoms } from "@/lib/atles-noms";
import { cercaMunicipis, resolComarcaCodi, resolMunicipi, resolMunicipiPerNom, MUNICIPIS, vegueriaPrincipal, distanciaKm } from "@/lib/territori-catalunya";

const ROOT = path.resolve(__dirname, "..");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const seedTerritori = require(path.join(ROOT, "scripts/seed-territori.js"));

const idx = construeixIndex(MUNICIPIS.map((m) => ({ ine: m.ine, nom: m.nom, comarca: m.comarca, pob: m.pob ?? undefined, idescat: m.idescat })));

describe("normalitza()", () => {
  it.each([
    ["Garriga (la)", "garriga"],
    ["la Garriga", "garriga"],
    ["L'Hospitalet de Llobregat", "hospitalet de llobregat"],
    ["l’Hospitalet de Llobregat", "hospitalet de llobregat"],
    ["Lliçà d'Amunt", "llica d'amunt"],
    ["Ripoll", "ripoll"],
    ["Sant Martí Sarroca", "sant marti sarroca"],
    ["Castell-Platja d'Aro", "castell platja d'aro"],
    ["Besora (Santa Maria de)", "santa maria de besora"],
    ["Franqueses del Vallès (les)", "franqueses del valles"],
    ["Saus, Camallera i Llampaies", "saus camallera i llampaies"],
    ["Cal·la", "calla"],
    ["Col.legi", "collegi"],
  ])("%s → %s", (a, b) => {
    expect(normalitza(a)).toBe(b);
  });

  it("no provoca cap col·lisió entre els 947 noms oficials", () => {
    const vist = new Map<string, string>();
    const col: string[] = [];
    for (const m of MUNICIPIS) {
      const k = normalitza(m.nom);
      if (vist.has(k)) col.push(`${vist.get(k)} / ${m.nom}`);
      vist.set(k, m.nom);
    }
    expect(col).toEqual([]);
  });

  it("és idèntica a la del seed de territori (scripts/seed-territori.js)", () => {
    const mostres = [...MUNICIPIS.map((m) => m.nom), ...SINONIMS_MUNICIPIS.map((s) => s.nom), "Garriga (la)", "Besora (Santa Maria de)", "Torre de Capdella (la)", "  L’Escala ", "Cal·la"];
    for (const s of mostres) expect(seedTerritori.normalitza(s)).toBe(normalitza(s));
  });
});

describe("resolNom()", () => {
  it("resol codis INE i Idescat", () => {
    expect(resolNom(idx, "08019")).toMatchObject({ ine: "08019", metode: "INE", segur: true });
    expect(resolNom(idx, "080193")).toMatchObject({ ine: "08019", metode: "INE" });
  });

  it("resol noms oficials amb variants d'escriptura", () => {
    expect(resolNom(idx, "Garriga (la)").ine).toBe("08088");
    expect(resolNom(idx, "LLIÇÀ D'AMUNT").ine).toBe("08107");
    expect(resolNom(idx, "Hospitalet de Llobregat (l')").ine).toBe("08101");
  });

  it.each([
    ["Sant Carles de la Ràpita", "43136"],
    ["Peratallada", "17902"],
    ["Bigues i Riells", "08023"],
    ["L'Hospitalet", "08101"],
    ["Vilaseca", "43171"],
    ["les Piles", "43105"],
    ["Vielha", "25243"],
    ["Torre de Capdella (la)", "25227"],
    ["Sant Fost de Campcentellas", "08209"],
  ])("sinònim %s → %s", (text, ine) => {
    const r = resolNom(idx, text);
    expect(r.ine).toBe(ine);
    expect(r.segur).toBe(true);
  });

  it("tots els sinònims apunten a un municipi oficial", () => {
    for (const s of SINONIMS_MUNICIPIS) expect(idx.perNom.get(normalitza(s.oficial))?.length, s.oficial).toBe(1);
  });

  it("prefix únic → segur; prefix ambigu → candidats (i la comarca desambigua)", () => {
    expect(resolNom(idx, "Esplugues")).toMatchObject({ ine: "08077", metode: "PREFIX", segur: true });
    const santBoi = resolNom(idx, "Sant Boi");
    expect(santBoi.segur).toBe(false);
    expect(santBoi.candidats.map((c) => c.ine)).toContain("08200");
    expect(santBoi.candidats[0].ine).toBe("08200"); // el més poblat primer
    expect(resolNom(idx, "Sant Boi", { comarca: "24" }).ine).toBe("08201"); // Sant Boi de Lluçanès (Osona)
  });

  it("similitud: només proposta", () => {
    const r = resolNom(idx, "Ripol");
    expect(r.segur).toBe(false);
    expect(r.metode).toBe("SIMILAR");
    expect(r.candidats[0].ine).toBe("17147");
  });

  it("text buit o desconegut", () => {
    expect(resolNom(idx, "")).toMatchObject({ ine: null, metode: "CAP" });
    expect(resolNom(idx, "Valhermoso").ine).toBeNull();
  });

  it("levenshtein", () => {
    expect(levenshtein("ripoll", "ripol")).toBe(1);
    expect(levenshtein("abc", "abc")).toBe(0);
    expect(levenshtein("abcdef", "x", 2)).toBe(3);
  });

  it("cercaNoms prioritza coincidències exactes i inicials", () => {
    expect(cercaNoms(idx, "vic")[0].ine).toBe("08298");
    expect(cercaNoms(idx, "08019")[0].ine).toBe("08019");
    expect(cercaNoms(idx, "llobregat").length).toBeGreaterThan(3);
  });
});

describe("lib/territori-catalunya", () => {
  it("resolMunicipi retorna comarca, vegueria, població i demarcació", () => {
    expect(resolMunicipi("08019")).toMatchObject({
      ine: "08019",
      nom: "Barcelona",
      comarcaCodi: "13",
      comarcaNom: "Barcelonès",
      vegueriaCodi: "01",
      demarcacioCodi: "BCN",
    });
    expect(resolMunicipi("08019")!.poblacio).toBeGreaterThan(1_500_000);
    expect(resolMunicipi("17147")).toMatchObject({ nom: "Ripoll", comarcaNom: "Ripollès", vegueriaNom: "Girona" });
    expect(resolMunicipi("99999")).toBeNull();
    expect(resolMunicipi("080193")?.ine).toBe("08019");
  });

  it("resolMunicipiPerNom amb comarca per nom", () => {
    expect(resolMunicipiPerNom("Sant Boi", { comarca: "Baix Llobregat" }).municipi?.ine).toBe("08200");
    expect(resolMunicipiPerNom("Peratallada").municipi?.comarcaNom).toBe("Baix Empordà");
    expect(resolMunicipiPerNom("Inventat").municipi).toBeNull();
    expect(resolMunicipiPerNom("Nom especial", { sinonimsExtra: [{ nom: "Nom especial", ine: "08298" }] }).municipi?.nom).toBe("Vic");
  });

  it("resolComarcaCodi accepta variants", () => {
    expect(resolComarcaCodi("La Selva")).toBe("34");
    expect(resolComarcaCodi("Val d'Aran")).toBe("39");
    expect(resolComarcaCodi("Lluçanès")).toBe("43");
    expect(resolComarcaCodi("07")).toBe("07");
    expect(resolComarcaCodi("Inexistent")).toBeNull();
  });

  it("vegueria principal de l'Anoia (dues vegueries) i distàncies", () => {
    expect(["07", "08"]).toContain(vegueriaPrincipal("06"));
    const d = distanciaKm("08019", "08101")!;
    expect(d).toBeGreaterThan(3);
    expect(d).toBeLessThan(15);
    expect(cercaMunicipis("Ripoll")[0].ine).toBe("17147");
  });
});
