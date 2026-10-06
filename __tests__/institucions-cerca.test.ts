import { describe, it, expect } from "vitest";
import {
  filtreMeiliInstitucions, filtresDeParams, docLicitacio, docsActa, docSubvencio, trossejaText, idDoc, mereixEmbedding, extracteAl, MAX_FRAGMENTS_ACTA,
} from "@/lib/diputacions/cerca-core";

const inst = { id: "dip1", slug: "girona", nom: "Diputació de Girona", tipus: "DIPUTACIO" };

describe("Filtres de cerca", () => {
  it("construeix el filtre Meilisearch amb llistes, rangs i cometes escapades", () => {
    const f = filtreMeiliInstitucions({
      institucions: ["girona", "barcelona"], tipus: ["licitacio"], anys: [2025], desDe: "2025-01-01", finsA: "2025-12-31",
      importMin: 15000, importMax: null, entitat: 'Empresa "X" SL', persona: null,
    });
    expect(f).toBe(
      'institucio IN ["girona", "barcelona"] AND tipus IN ["licitacio"] AND any IN [2025] AND data >= 1735689600 AND data <= 1767225599 AND import >= 15000 AND entitat = "Empresa \\"X\\" SL"'
    );
    expect(filtreMeiliInstitucions({})).toBeNull();
    expect(filtreMeiliInstitucions({ desDe: "no-data" })).toBeNull();
  });
  it("llegeix els paràmetres de la URL (llistes amb comes, tipus desconeguts fora)", () => {
    const f = filtresDeParams(new URLSearchParams("tipus=licitacio,foo&tipus=acta&institucio=girona&any=2025&any=abc&importMin=1000&entitat=Acme"));
    expect(f.tipus).toEqual(["licitacio", "acta"]);
    expect(f.institucions).toEqual(["girona"]);
    expect(f.anys).toEqual([2025]);
    expect(f.importMin).toBe(1000);
    expect(f.importMax).toBeNull();
    expect(f.entitat).toBe("Acme");
  });
});

describe("Documents de l'índex", () => {
  it("ids vàlids per a Meilisearch", () => {
    expect(idDoc("act", "abc:1", "2")).toBe("act_abc-1_2");
  });
  it("contracte → document amb deep link, entitat, NIF i import", () => {
    const d = docLicitacio(inst, {
      id: "L1", objecte: "Servei de neteja", adjudicatari: "Neteges SL", nifAdjudicatari: "B123", expedient: "2025/1", organ: "Diputació de Girona",
      procediment: "Obert", tipusContracte: "Serveis", estat: "Formalització", font: "PSCP", importAdjudicacio: "12000.5", dataAdjudicacio: new Date("2025-02-03T00:00:00Z"),
      dataPublicacio: null, url: "https://contractaciopublica.cat/x", codiCpv: "90910000", ofertesRebudes: 1,
    });
    expect(d).toMatchObject({ id: "lic_L1", tipus: "licitacio", institucio: "girona", entitat: "Neteges SL", nif: "B123", import: 12000.5, any: 2025, ruta: "/institucions/diputacions/girona/licitacions?id=L1" });
    expect(d.text).toContain("1 ofertes");
    expect(mereixEmbedding(d)).toBe(false);
    expect(mereixEmbedding({ ...d, import: 20000 })).toBe(true);
  });
  it("subvenció sense data fa servir l'any de la convocatòria", () => {
    const d = docSubvencio(inst, { id: "S1", convocatoria: "Ajuts a entitats", objecte: null, beneficiari: "Fundació", nifBeneficiari: null, organ: null, finalitat: null, instrument: null, import: 5000, dataConcessio: null, any: 2024, basesUrl: null });
    expect(d.any).toBe(2024);
    expect(d.data).toBeNull();
  });
  it("acta → capçalera (resum/acords IA) + fragments enllaçats", () => {
    const text = Array.from({ length: 30 }, (_, i) => `Paràgraf ${i}. ${"Lorem ipsum dolor sit amet. ".repeat(10)}`).join("\n\n");
    const docs = docsActa(inst, { id: "A1", titol: "Acta del Ple", organ: "Ple", tipusDocument: "ACTA", data: new Date("2025-01-30T00:00:00Z"), textExtret: text, resum: null, pdfUrl: null, iaAnalisi: { resum: "Resum IA", acords: [{ titol: "Acord 1" }] } });
    expect(docs[0].fragment).toBe(0);
    expect(docs[0].text).toContain("Resum IA");
    expect(docs[0].text).toContain("Acord 1");
    expect(docs.length).toBeGreaterThan(3);
    expect(docs[2].ruta).toBe("/institucions/diputacions/girona/actes/A1?fragment=2");
    expect(new Set(docs.map((d) => d.id)).size).toBe(docs.length);
    expect(MAX_FRAGMENTS_ACTA).toBeGreaterThan(100);
  });
});

describe("Trossejat i extractes", () => {
  it("talla per paràgrafs amb solapament i sense perdre text", () => {
    const text = Array.from({ length: 50 }, (_, i) => `Frase número ${i} de prova.`).join(" ");
    const t = trossejaText(text, 300, 50);
    expect(t.length).toBeGreaterThan(3);
    expect(t.every((x) => x.length <= 300)).toBe(true);
    expect(t[t.length - 1]).toContain("Frase número 49");
    expect(trossejaText("")).toEqual([]);
    expect(trossejaText("curt")).toEqual(["curt"]);
  });
  it("extracte al voltant de la consulta", () => {
    const e = extracteAl(`${"a ".repeat(400)}contracte de neteja${" b".repeat(400)}`, "neteja", 100);
    expect(e).toContain("neteja");
    expect(e.startsWith("…")).toBe(true);
  });
});
