import { describe, it, expect } from "vitest";
import {
  detectaFragmentacio, detectaMenorsLlindar, detectaAdjudicatarisRecurrents, detectaLicitadorUnic, detectaSensePublicitat, detectaModificacions,
  detectaIncrementsRetribucio, detectaConcentracioSubvencions, detectaDespesaTematica, detectaDesviacionsPressupost, compilaCategoria,
  normalitzaEntitat, esEntitatPublica, clauAlerta, CATEGORIES_TEMATIQUES_DEFECTE, type ContracteDetector,
} from "@/lib/diputacions/alertes-core";
import { normalitzaAnalisiActa } from "@/lib/diputacions/ia-analisi";

let n = 0;
const menor = (adj: string, imp: number, d: string, extra: Partial<ContracteDetector> = {}): ContracteDetector => ({
  id: `c${++n}`, font: "RPC", estat: "menor", objecte: `Servei ${n}`, adjudicatari: adj, nifAdjudicatari: null, importAdjudicacio: imp, importSenseIva: imp,
  ofertesRebudes: null, procediment: "Menor", tipusContracte: "SERVEIS", codiCpv: "79000000-4", dataAdjudicacio: new Date(`${d}T00:00:00Z`), ...extra,
});

describe("Normalització", () => {
  it("agrupa variants de noms d'empresa", () => {
    expect(normalitzaEntitat("ACME, S.L.")).toBe(normalitzaEntitat("Acme SL"));
    expect(normalitzaEntitat("Sociedad General de Aguas de Barcelona, SA Unipersonal")).toBe("SOCIEDAD GENERAL DE AGUAS DE BARCELONA");
  });
  it("reconeix entitats públiques (també amb els sufixos del RAISC)", () => {
    expect(esEntitatPublica("Ajuntament de Vic")).toBe(true);
    expect(esEntitatPublica("AJ. DE BANYOLES (AJ)")).toBe(true);
    expect(esEntitatPublica("FUNDACIO NOIMA")).toBe(false);
  });
  it("clau d'alerta estable", () => {
    expect(clauAlerta("d", "R", "a", 1)).toBe(clauAlerta("d", "R", "a", 1));
    expect(clauAlerta("d", "R", "a", 1)).not.toBe(clauAlerta("d", "R", "a", 2));
  });
});

describe("Contractació", () => {
  it("fraccionament: ≥3 menors al mateix proveïdor, tipus i any que superen el llindar", () => {
    const cs = [menor("Acme SL", 9000, "2025-01-10"), menor("ACME, S.L.", 8000, "2025-03-10"), menor("Acme SL", 7000, "2025-06-10"), menor("Altra SL", 14000, "2025-06-10")];
    const a = detectaFragmentacio("d1", cs);
    expect(a).toHaveLength(1);
    expect(a[0].regla).toBe("FRAGMENTACIO");
    expect(a[0].import).toBe(24000);
    expect(a[0].refs).toHaveLength(3);
    expect(a[0].severitat).toBe("MITJANA");
  });
  it("fraccionament: no compta anys diferents ni subministraments regulats", () => {
    expect(detectaFragmentacio("d1", [menor("A", 9000, "2024-01-01"), menor("A", 9000, "2025-01-01"), menor("A", 9000, "2026-01-01")])).toHaveLength(0);
    const aigua = [1, 2, 3].map(() => menor("Aigües SA", 9000, "2025-02-01", { codiCpv: "65100000-4" }));
    expect(detectaFragmentacio("d1", aigua)).toHaveLength(0);
  });
  it("menors arran del llindar (90-100%)", () => {
    const a = detectaMenorsLlindar("d1", [menor("B", 14500, "2025-01-01"), menor("B", 14900, "2025-05-01"), menor("B", 5000, "2025-05-01")]);
    expect(a).toHaveLength(1);
    expect(a[0].dades).toMatchObject({ n: 2 });
    // obres: llindar de 40.000
    expect(detectaMenorsLlindar("d1", [menor("C", 14500, "2025-01-01", { tipusContracte: "OBRES" }), menor("C", 14900, "2025-01-01", { tipusContracte: "OBRES" })])).toHaveLength(0);
  });
  it("adjudicatari recurrent per quota d'import", () => {
    const ara = new Date("2026-06-01T00:00:00Z");
    const cs = [
      ...Array.from({ length: 6 }, (_, i) => menor("Gran SL", 50_000, `202${4 + (i % 2)}-02-0${i + 1}`, { font: "PSCP", estat: "Adjudicació", procediment: "Obert" })),
      ...Array.from({ length: 20 }, (_, i) => menor(`Petita ${i}`, 10_000, "2025-01-01", { font: "PSCP", estat: "Adjudicació", procediment: "Obert" })),
    ];
    const a = detectaAdjudicatarisRecurrents("d1", cs, ara);
    expect(a.map((x) => x.entitat)).toEqual(["Gran SL"]);
    expect(a[0].severitat).toBe("ALTA");
  });
  it("una sola oferta, sense publicitat i modificacions", () => {
    const base = { font: "PSCP", estat: "Formalització" } as const;
    expect(detectaLicitadorUnic("d", [menor("X", 600_000, "2025-01-01", { ...base, ofertesRebudes: 1, procediment: "Obert" })])[0].severitat).toBe("ALTA");
    expect(detectaLicitadorUnic("d", [menor("X", 600_000, "2025-01-01", { ...base, ofertesRebudes: 3 })])).toHaveLength(0);
    expect(detectaSensePublicitat("d", [menor("X", 80_000, "2025-01-01", { ...base, procediment: "Negociat sense publicitat" })])).toHaveLength(1);
    expect(detectaModificacions("d", [menor("X", 80_000, "2025-01-01", { estat: "modificació" }), menor("X", 900_000, "2025-01-01", { estat: "pròrroga" })])).toHaveLength(1);
  });
});

describe("Retribucions, subvencions, pressupost", () => {
  it("increments de retribució interanuals", () => {
    const a = detectaIncrementsRetribucio("d", [
      { id: "1", any: 2025, nom: "Maria Puig", carrec: "Presidenta", importAnualBrut: 80_000 },
      { id: "2", any: 2026, nom: "Maria Puig", carrec: "Presidenta", importAnualBrut: 95_000 },
      { id: "3", any: 2025, nom: "Pere Roca", carrec: null, importAnualBrut: 50_000 },
      { id: "4", any: 2026, nom: "Pere Roca", carrec: null, importAnualBrut: 51_000 },
    ]);
    expect(a).toHaveLength(1);
    expect(a[0].severitat).toBe("ALTA");
    expect(a[0].dades).toMatchObject({ pct: 18.8 });
  });
  it("concentració de subvencions en beneficiaris privats", () => {
    const s = (id: string, b: string, imp: number) => ({ id, beneficiari: b, nifBeneficiari: null, import: imp, any: 2025, convocatoria: "C", objecte: null, dataConcessio: new Date("2025-05-01T00:00:00Z") });
    const a = detectaConcentracioSubvencions("d", [s("1", "Fundació X", 300_000), s("2", "Ajuntament de Vic", 2_000_000), ...Array.from({ length: 30 }, (_, i) => s(`p${i}`, `Assoc ${i}`, 20_000))]);
    expect(a.map((x) => x.entitat)).toEqual(["Fundació X"]);
  });
  it("categories temàtiques: sigles sensibles a majúscules i paraules sense accents", () => {
    const ent = compilaCategoria(CATEGORIES_TEMATIQUES_DEFECTE.find((c) => c.id === "entitats-politiques")!);
    expect(ent("Quota anual AMI 2025")).toBe(true);
    expect(ent("Servei de camí amical")).toBe(false);
    const ling = compilaCategoria(CATEGORIES_TEMATIQUES_DEFECTE.find((c) => c.id === "politica-linguistica")!);
    expect(ling("Pla de NORMALITZACIO LINGUISTICA")).toBe(true);
    const a = detectaDespesaTematica("d", [
      { tipus: "subvencio", id: "1", text: "Subvenció a la Plataforma per la Llengua", import: 40_000, any: 2025, entitat: "Plataforma per la Llengua", data: null },
      { tipus: "licitacio", id: "2", text: "Neteja d'edificis", import: 90_000, any: 2025, entitat: "N SL", data: null },
    ], CATEGORIES_TEMATIQUES_DEFECTE, new Date("2026-01-01T00:00:00Z"));
    expect(a).toHaveLength(1);
    expect(a[0].dades).toMatchObject({ categoria: "politica-linguistica", total: 40_000 });
  });
  it("desviacions pressupostàries (liquidat vs aprovat i creixement)", () => {
    const ara = new Date("2026-06-01T00:00:00Z");
    const a = detectaDesviacionsPressupost("d", [
      { anyExercici: 2024, fase: "APROVAT", classificacioCodi: "7", concepte: "Transferències de capital", import: 10_000_000 },
      { anyExercici: 2024, fase: "LIQUIDAT", classificacioCodi: "7", concepte: "Transferències de capital", import: 17_000_000 },
      { anyExercici: 2025, fase: "APROVAT", classificacioCodi: "7", concepte: "Transferències de capital", import: 14_000_000 },
      { anyExercici: 2015, fase: "APROVAT", classificacioCodi: "1", concepte: "Personal", import: 1_000_000 },
      { anyExercici: 2016, fase: "APROVAT", classificacioCodi: "1", concepte: "Personal", import: 9_000_000 },
    ], ara);
    expect(a.map((x) => x.dades.pct)).toEqual([70, 40]);
  });
});

describe("Resposta IA d'actes", () => {
  it("valida i normalitza el JSON", () => {
    const r = normalitzaAnalisiActa({ resum: "Es va aprovar el pressupost.", acords: [{ titol: "Pressupost 2026", import: "210467600" }, { foo: 1 }], temes: ["pressupost"], alertes: [{ titol: "Reconeixement extrajudicial", descripcio: "Factures sense contracte", severitat: "XX" }] });
    expect(r?.acords).toHaveLength(1);
    expect(r?.acords[0].import).toBe(210467600);
    expect(r?.alertes[0].severitat).toBe("BAIXA");
    expect(normalitzaAnalisiActa({ acords: [] })).toBeNull();
    expect(normalitzaAnalisiActa("text")).toBeNull();
  });
});
