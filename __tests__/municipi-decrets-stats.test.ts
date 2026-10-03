import { describe, it, expect } from "vitest";
import { normalitzarAnalisi } from "@/lib/municipi-decrets-ia";
import {
  agregarBeneficiaris,
  agruparDecrets,
  calcularEstadistiques,
  calcularTendencies,
  clauBeneficiari,
  riscFraccionament,
  serieMensual,
  type FilaDecret,
} from "@/lib/municipi-decrets-stats";
import {
  dinsDates,
  fitxaCompacta,
  llindarAdaptatiu,
  parseEntesa,
  parseIdsVerificats,
  seleccionarCandidats,
  trossos,
  type FilaCerca,
} from "@/lib/municipi-decrets-cerca";

let seq = 0;
function fila(data: string, ia: Record<string, unknown> | null, extra: Partial<FilaCerca> = {}): FilaCerca {
  const a = ia ? normalitzarAnalisi(ia, { titol: "Decret" }) : null;
  return {
    id: `d${++seq}`,
    titol: (ia?.titol as string) ?? "Decret",
    numero: null,
    data: new Date(`${data}T00:00:00Z`),
    categoria: a?.categoria ?? null,
    importTotal: a?.importTotal ?? null,
    rellevancia: a?.rellevancia ?? null,
    numAlertes: a?.alertes.length ?? 0,
    temesPrincipals: a?.temes ?? [],
    ia: a,
    resum: a?.resum ?? null,
    tags: [],
    embedding: null,
    ...extra,
  };
}

const menor = (data: string, euros: number, nom = "Sons del Vallès SL", nif: string | null = "B12345678") =>
  fila(data, {
    titol: `Contracte menor ${data}`,
    categoria: "CONTRACTACIO",
    contracteMenor: true,
    importTotal: euros,
    beneficiaris: [{ nom, tipus: "EMPRESA", nif, euros }],
  });

describe("beneficiaris i fraccionament", () => {
  it("clau per NIF o per nom sense forma jurídica", () => {
    expect(clauBeneficiari({ nom: "Sons del Vallès, S.L.", nif: null })).toBe(clauBeneficiari({ nom: "SONS DEL VALLES SL", nif: null }));
    expect(clauBeneficiari({ nom: "x", nif: "b12345678" })).toBe("B12345678");
  });

  it("risc en finestra mòbil de 12 mesos", () => {
    expect(riscFraccionament([{ data: "2026-01-10", euros: 5000 }, { data: "2026-03-01", euros: 4000 }])).toBe(false);
    expect(riscFraccionament([{ data: "2026-01-10", euros: 9000 }, { data: "2026-03-01", euros: 9000 }])).toBe(true);
    expect(riscFraccionament([{ data: "2024-01-10", euros: 100 }, { data: "2025-03-01", euros: 100 }, { data: "2026-06-01", euros: 100 }])).toBe(false);
    expect(riscFraccionament([{ data: "2026-01-10", euros: 100 }, { data: "2026-05-01", euros: 100 }, { data: "2026-11-01", euros: 100 }])).toBe(true);
  });

  it("agrega beneficiaris i exclou persones físiques", () => {
    const rows = [
      menor("2026-01-05", 9000),
      menor("2026-02-05", 8000),
      menor("2026-03-05", 1000, "Altra SA", null),
      fila("2026-03-06", { beneficiaris: [{ nom: "Joan", tipus: "PERSONA_FISICA", euros: 50 }] }),
    ];
    const b = agregarBeneficiaris(rows);
    expect(b.map((x) => x.nom)).toEqual(["Sons del Vallès SL", "Altra SA"]);
    expect(b[0]).toMatchObject({ n: 2, euros: 17000, contractesMenors: 2, riscFraccionament: true });
    expect(b[1].riscFraccionament).toBe(false);
  });
});

describe("agrupacions, sèries i tendències", () => {
  const rows = [
    fila("2026-01-15", { categoria: "SEGURETAT_CIUTADANA", fets: [{ tipus: "furt", descripcio: "a" }], temes: ["seguretat"] }),
    fila("2026-02-15", { categoria: "SEGURETAT_CIUTADANA", fets: [{ tipus: "Furt", descripcio: "b" }] }),
    fila("2026-04-10", { categoria: "SEGURETAT_CIUTADANA", fets: [{ tipus: "furt", descripcio: "c" }, { tipus: "robatori amb violència", descripcio: "d" }] }),
    fila("2026-05-10", { categoria: "SEGURETAT_CIUTADANA", fets: [{ tipus: "furt", descripcio: "e" }] }),
    fila("2026-06-10", { categoria: "SEGURETAT_CIUTADANA", fets: [{ tipus: "furt", descripcio: "f" }] }),
    fila("2026-06-20", { categoria: "SEGURETAT_CIUTADANA", fets: [{ tipus: "furt", descripcio: "g" }] }),
    fila("2026-02-01", { categoria: "CULTURA_ESPORTS_FESTES", importTotal: 1000 }),
    fila("2026-06-01", { categoria: "CULTURA_ESPORTS_FESTES", importTotal: 2500.5 }),
  ];

  it("agrupa per mes, trimestre, any i categoria", () => {
    expect(agruparDecrets(rows, "any")).toEqual([{ clau: "2026", label: "2026", n: 8, euros: 3500.5 }]);
    expect(agruparDecrets(rows, "trimestre").map((g) => [g.clau, g.n])).toEqual([["2026-T1", 3], ["2026-T2", 5]]);
    const cat = agruparDecrets(rows, "categoria");
    expect(cat[0]).toMatchObject({ clau: "SEGURETAT_CIUTADANA", n: 6, label: "Seguretat ciutadana" });
  });

  it("sèrie mensual contínua", () => {
    const s = serieMensual(rows);
    expect(s.map((x) => x.mes)).toEqual(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"]);
    expect(s.find((x) => x.mes === "2026-03")?.n).toBe(0);
  });

  it("tendències: últims 3 mesos vs. 3 anteriors", () => {
    const { tendencies, finestres } = calcularTendencies(rows);
    expect(finestres).toEqual({ recent: ["2026-04", "2026-06"], anterior: ["2026-01", "2026-03"] });
    const furt = tendencies.find((t) => t.dimensio === "fet" && t.clau === "furt");
    expect(furt).toMatchObject({ anterior: 2, recent: 4, delta: 2, creixement: 1 });
    expect(tendencies[0].delta).toBeGreaterThanOrEqual(2);
  });

  it("estadístiques del tauler", () => {
    const s = calcularEstadistiques([...rows, fila("2026-06-30", null)]);
    expect(s.total).toBe(9);
    expect(s.analitzats).toBe(8);
    expect(s.importTotal).toBe(3500.5);
    expect(s.fetsPerTipus[0]).toMatchObject({ tipus: "furt", n: 6 });
    expect(s.periode).toEqual({ desde: "2026-01-15", fins: "2026-06-30" });
  });
});

describe("cerca: interpretació, candidats i verificació", () => {
  it("parseEntesa normalitza i completa", () => {
    const e = parseEntesa(
      { tipus: "import", criteri: "Despesa en festes", categories: ["Festes", "XYZ"], desde: "2026", fins: "2026", agruparPer: "MES", paraulesClau: ["festa"] },
      "q"
    );
    expect(e).toMatchObject({ tipus: "IMPORT", categories: ["CULTURA_ESPORTS_FESTES"], desde: "2026-01-01", fins: "2026-12-31", agruparPer: "mes" });
    const f = parseEntesa(null, "Quants robatoris amb violència hi ha hagut?");
    expect(f.tipus).toBe("RESPOSTA");
    expect(f.paraulesClau).toEqual(expect.arrayContaining(["robatoris", "violencia"]));
  });

  it("llindar adaptatiu", () => {
    expect(llindarAdaptatiu([0.1, 0.1, 0.1, 0.9])).toBeLessThanOrEqual(0.9);
    expect(llindarAdaptatiu([0.1, 0.1, 0.1, 0.9])).toBeGreaterThan(0.5);
    expect(llindarAdaptatiu([])).toBe(1);
  });

  it("selecciona per embedding, paraula clau i categoria dins les dates", () => {
    const q = [1, 0, 0];
    const a = fila("2026-03-01", { titol: "Sanció per furt al mercat", categoria: "SANCIONS" }, { embedding: [0.2, 1, 0] });
    const b = fila("2026-03-02", { titol: "Llicència d'obres" , categoria: "URBANISME_LLICENCIES" }, { embedding: [1, 0.05, 0] });
    const c = fila("2026-03-03", { titol: "Patrulla", categoria: "SEGURETAT_CIUTADANA" }, { embedding: [0, 0, 1] });
    const d = fila("2025-03-03", { titol: "Furt antic", categoria: "SEGURETAT_CIUTADANA" }, { embedding: [1, 0, 0] });
    const e = fila("2026-03-04", { titol: "Res a veure", categoria: "PADRO_ESTADISTICA" }, { embedding: [0, 1, 0] });
    const entesa = parseEntesa({ tipus: "RECOMPTE", criteri: "furts", paraulesClau: ["furt"], categories: ["SEGURETAT_CIUTADANA"], desde: "2026-01-01" }, "furts");
    const { candidats, universe } = seleccionarCandidats([a, b, c, d, e], entesa, q, { minSemantics: 1 });
    const ids = candidats.map((x) => x.fila.id);
    expect(universe).toBe(4);
    expect(ids).toContain(a.id); // literal
    expect(ids).toContain(b.id); // semàntic
    expect(ids).toContain(c.id); // categoria
    expect(ids).not.toContain(d.id); // fora de dates
    expect(ids).not.toContain(e.id);
    expect(dinsDates("2026-01-01", "2026-01-01", null)).toBe(true);
  });

  it("verificació: lots, fitxa compacta i ids vàlids", () => {
    expect(trossos([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    const f = menor("2026-01-05", 9000);
    const fitxa = fitxaCompacta(f);
    expect(fitxa).toContain(`[${f.id}]`);
    expect(fitxa).toContain("Contracte menor");
    expect(fitxa).toContain("Sons del Vallès SL");
    expect(parseIdsVerificats({ ids: ["a", "[b]", "z", 3, "a"] }, ["a", "b", "c"])).toEqual(["a", "b"]);
    expect(parseIdsVerificats(null, ["a"])).toEqual([]);
  });
});

// Evita l'avís de tipus no utilitzat
export type _F = FilaDecret;
