import { describe, it, expect } from "vitest";
import {
  aplicarRelacioASeguiment,
  ambRelacionsPle,
  blocCandidatsPle,
  candidatDeCompromis,
  extreureAcordsPle,
  normalitzarRelacionsPle,
  problemesSortida,
  puntuarCandidatsPle,
  seleccionarCandidatsPle,
  tokensClau,
  type CandidatPle,
  type CandidatRef,
} from "@/lib/municipi-decrets-ple";
import { normalitzarAnalisi } from "@/lib/municipi-decrets-ia";
import { decidirVerificacio } from "@/lib/municipi-plens-ia";
import { EstadistiquesFlux, TopK } from "@/lib/top-k";
import { llindarAdaptatiu, llindarDeEstadistics, patroAccents } from "@/lib/municipi-decrets-cerca";
import {
  agregarBeneficiaris,
  agregarMencions,
  clauNomBeneficiari,
  mencionsBeneficiaris,
  serieMensualDeComptes,
  tendenciesDeComptes,
  type FilaDecret,
} from "@/lib/municipi-decrets-stats";

const acord = (clau: string, text: string, data = "2026-03-01", titol: string | null = null): CandidatPle => ({
  tipus: "ACORD", clau, pleId: `ple-${clau}`, compromisId: null, data, titol, text, estat: null, numero: null,
});

describe("candidats del ple", () => {
  it("extreu acords aprovats (punts i llista) sense duplicar ni rebutjats", () => {
    const c = extreureAcordsPle({
      id: "p1",
      titol: "Ple de març",
      dataPle: new Date("2026-03-30T18:00:00Z"),
      analisi: {
        versio: 2,
        resum: "Resum del ple",
        punts: [
          { titol: "Pressupost festa major", acord: "Aprovar 60.000 € per a la Festa Major", votacio: { resultat: "APROVAT", vots: {} } },
          { titol: "Moció piscina", acord: "Cobrir la piscina municipal", votacio: { resultat: "REBUTJAT", vots: {} } },
          { titol: "Informació", resum: "sense acord" },
        ],
        acords: [{ text: "Aprovar 60.000 € per a la Festa Major" }, { text: "Renovar l'enllumenat del barri vell", punt: "Enllumenat" }],
      },
    });
    expect(c.map((x) => x.text)).toEqual(["Aprovar 60.000 € per a la Festa Major", "Renovar l'enllumenat del barri vell"]);
    expect(c[0]).toMatchObject({ tipus: "ACORD", pleId: "p1", data: "2026-03-30", titol: "Pressupost festa major", clau: "p1#p0" });
    expect(extreureAcordsPle({ id: "x", titol: null, dataPle: null, analisi: null })).toEqual([]);
  });

  it("tokens normalitzats amb arrel", () => {
    const t = tokensClau("Il·luminació de la Festa Major i enllumenat públic 2026");
    expect(t.has("illumi")).toBe(true);
    expect(t.has("festa")).toBe(true);
    expect(t.has("2026")).toBe(false);
  });

  it("puntua lèxicament i exclou plens posteriors al decret", () => {
    const cands = [
      acord("a", "Renovar l'enllumenat públic del barri vell amb tecnologia LED"),
      acord("b", "Aprovar el conveni amb el club de futbol"),
      acord("c", "Enllumenat LED al barri vell", "2026-09-01"),
      { ...candidatDeCompromis({ id: "k1", numero: 7, pleId: "p", text: "Licitarem la substitució de l'enllumenat per LED abans de l'estiu", tema: "enllumenat", estat: "PENDENT_VERIFICACIO", dataPle: "2026-01-20" }) },
    ];
    const d = { titol: "Adjudicació del subministrament de lluminàries LED per a l'enllumenat del barri vell", resum: "Contracte d'enllumenat públic", data: "2026-05-01" };
    const p = puntuarCandidatsPle(d, cands);
    expect(p.map((x) => x.c.clau)).not.toContain("c");
    const a = p.find((x) => x.c.clau === "a")!;
    const b = p.find((x) => x.c.clau === "b")!;
    expect(a.lexic).toBeGreaterThan(b.lexic);
    const sel = seleccionarCandidatsPle(p);
    expect(sel.map((x) => x.ref)).toEqual(["A1", "C1"]);
    expect(sel[0].clau).toBe("a");
    expect(blocCandidatsPle(sel)).toContain("[C1] Compromís #7");
  });

  it("combina amb la similitud d'embeddings quan n'hi ha", () => {
    const cands = [acord("a", "Pla de mobilitat sostenible"), acord("b", "Pla de mobilitat del centre"), acord("c", "Ordenança de civisme")];
    const embs = new Map<string, number[]>([["a", [1, 0]], ["b", [0, 1]], ["c", [0.2, 1]]]);
    const p = puntuarCandidatsPle({ titol: "Carril bici i mobilitat", data: null }, cands, { embDecret: [1, 0], embs });
    const per = Object.fromEntries(p.map((x) => [x.c.clau, x]));
    expect(per.a.sim).toBeCloseTo(1);
    expect(per.a.score).toBeGreaterThan(per.b.score);
  });
});

describe("relacionsPle", () => {
  const sel: CandidatRef[] = [
    { ...acord("p1#p0", "Destinar 60.000 € a la Festa Major", "2026-03-01", "Festa Major"), ref: "A1", score: 0.5 },
    { ...candidatDeCompromis({ id: "k1", numero: 3, pleId: "p0", text: "Cobrirem la piscina", tema: "esports", estat: "PENDENT_VERIFICACIO" }), ref: "C1", score: 0.4 },
  ];

  it("valida referències, una per candidat i CONTRADIU amb explicació", () => {
    const r = normalitzarRelacionsPle(
      [
        { ref: "A1", relacio: "relacionat", explicacio: "Mateix assumpte" },
        { ref: "[A1]", relacio: "DESENVOLUPA", explicacio: "Adjudica el so de la Festa Major" },
        { ref: "A9", relacio: "CONTRADIU", explicacio: "Referència inventada pel model" },
        { compromisId: "k1", relacio: "CONTRADIU", explicacio: "curta" },
        { ref: "C1", relacio: "contradiu", explicacio: "El decret renuncia a la coberta de la piscina que el govern es va comprometre a fer", gravetat: 5 },
      ],
      sel
    );
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ tipus: "COMPROMIS", relacio: "CONTRADIU", compromisId: "k1", pleId: "p0", gravetat: 3 });
    expect(r[1]).toMatchObject({ tipus: "ACORD", relacio: "DESENVOLUPA", pleId: "ple-p1#p0", compromisId: null, gravetat: null });
    expect(r[1].referencia).toContain("Festa Major");
    expect(normalitzarRelacionsPle("x", sel)).toEqual([]);
    expect(normalitzarRelacionsPle([{ ref: "A1", relacio: "COMPLEIX", explicacio: "x" }], [])).toEqual([]);
  });

  it("afegeix l'alerta CONTRADIU_ACORD_PLE i detecta problemes per al reintent", () => {
    const a = normalitzarAnalisi({ titol: "Decret", resum: "Resum prou llarg del decret analitzat." });
    const rel = normalitzarRelacionsPle([{ ref: "C1", relacio: "CONTRADIU", explicacio: "Renuncia explícitament a cobrir la piscina compromesa", gravetat: 2 }], sel);
    const b = ambRelacionsPle(a, rel);
    expect(b.alertes).toHaveLength(1);
    expect(b.alertes[0]).toMatchObject({ tipus: "CONTRADIU_ACORD_PLE", gravetat: 2 });
    expect(ambRelacionsPle(b, rel).alertes).toHaveLength(1);

    expect(problemesSortida(null, sel)).toHaveLength(1);
    const p = problemesSortida({ titol: "x", resum: "curt", categoria: "ALTRES", rellevancia: 2, relacionsPle: [{ ref: "A7", relacio: "RELACIONAT" }, { ref: "C1", relacio: "CONTRADIU" }] }, sel);
    expect(p.join("\n")).toMatch(/resum/);
    expect(p.join("\n")).toMatch(/A7/);
    expect(p.join("\n")).toMatch(/CONTRADICCIÓ/);
    expect(problemesSortida({ relacionsPle: [] }, sel, { nomesRelacions: true })).toEqual([]);
  });
});

describe("seguiment dels compromisos (fase DECRET)", () => {
  const decret = { id: "d1", numero: "2026/12", data: "2026-05-10", titol: "Adjudicació de la coberta de la piscina" };
  const ara = new Date("2026-05-20T10:00:00Z");

  it("DESENVOLUPA: PENDENT_VERIFICACIO → EN_CURS i idempotent", () => {
    const k = { estat: "PENDENT_VERIFICACIO", seguiment: [] };
    const r = aplicarRelacioASeguiment(k, { relacio: "DESENVOLUPA", explicacio: "Adjudica l'obra" }, decret, ara);
    expect(r.estat).toBe("EN_CURS");
    expect(r.seguiment).toHaveLength(1);
    expect(r.seguiment[0]).toMatchObject({ origen: "IA", fase: "DECRET", decretId: "d1", estat: "EN_CURS" });
    const r2 = aplicarRelacioASeguiment({ estat: "EN_CURS", seguiment: r.seguiment }, { relacio: "DESENVOLUPA", explicacio: "Adjudica l'obra" }, decret, ara);
    expect(r2).toMatchObject({ canviat: false, estat: null });
    expect(r2.seguiment).toHaveLength(1);
  });

  it("COMPLEIX només suggereix (no canvia l'estat) i substitueix l'entrada del mateix decret", () => {
    const prev = aplicarRelacioASeguiment({ estat: "EN_CURS", seguiment: [] }, { relacio: "DESENVOLUPA", explicacio: "a" }, decret, ara).seguiment;
    const r = aplicarRelacioASeguiment({ estat: "EN_CURS", seguiment: prev }, { relacio: "COMPLEIX", explicacio: "Obra acabada" }, decret, ara);
    expect(r.estat).toBeNull();
    expect(r.canviat).toBe(true);
    expect(r.seguiment).toHaveLength(1);
    expect(r.seguiment[0]).toMatchObject({ estat: "COMPLERT", decretId: "d1" });
    expect(r.seguiment[0].nota).toMatch(/suggeriment/);
  });

  it("no passa per sobre d'una entrada MANUAL posterior al decret i elimina relacions desaparegudes", () => {
    const manual = { data: "2026-05-15T09:00:00Z", estat: "PENDENT_VERIFICACIO", nota: "Revisat: encara no", origen: "MANUAL" };
    const r = aplicarRelacioASeguiment({ estat: "PENDENT_VERIFICACIO", seguiment: [manual] }, { relacio: "DESENVOLUPA", explicacio: "x" }, decret, ara);
    expect(r.estat).toBeNull();
    expect(r.seguiment).toHaveLength(2);
    const fora = aplicarRelacioASeguiment({ estat: "PENDENT_VERIFICACIO", seguiment: r.seguiment }, null, decret, ara);
    expect(fora.canviat).toBe(true);
    expect(fora.seguiment).toEqual([manual]);
    expect(aplicarRelacioASeguiment({ estat: "X", seguiment: [manual] }, null, decret, ara).canviat).toBe(false);
  });

  it("les entrades de decrets no compten com a darrera verificació", () => {
    const manual = { data: "2026-06-01T00:00:00Z", estat: "INCOMPLERT", nota: "", origen: "MANUAL" };
    const sug = aplicarRelacioASeguiment({ estat: "INCOMPLERT", seguiment: [manual] }, { relacio: "COMPLEIX", explicacio: "x" }, decret, ara).seguiment;
    expect(decidirVerificacio({ estat: "INCOMPLERT", seguiment: sug }, { estat: "COMPLERT", pleId: "p" }, "2026-05-01").accio).toBe("NOMES_HISTORIAL");
  });
});

describe("memòria acotada: TopK, estadístics en línia i agregats", () => {
  it("TopK es queda amb els K millors", () => {
    const t = new TopK<number>(3);
    for (const x of [5, 1, 9, 3, 7, 7, 2, 8]) t.push(x, x);
    expect(t.size).toBe(3);
    expect(t.ordenats().map((x) => x.item)).toEqual([9, 8, 7]);
    expect(t.llindar).toBe(7);
    expect(new TopK<number>(0).push(1, 1)).toBe(false);
  });

  it("el llindar en línia coincideix amb llindarAdaptatiu", () => {
    const sims = [0.1, 0.2, 0.15, 0.9, 0.4, 0.33];
    const f = new EstadistiquesFlux();
    sims.forEach((x) => f.afegir(x));
    expect(llindarDeEstadistics(f.mitjana, f.desviacio, f.max)).toBeCloseTo(llindarAdaptatiu(sims), 10);
  });

  it("patró sense accents per a la preselecció literal", () => {
    const re = (t: string) => new RegExp(patroAccents(t).replace(/\[\[:space:\]\[:punct:\]\]\+/g, "[\\s\\p{P}]+"), "iu");
    expect(re("violencia").test("Robatori amb Violència")).toBe(true);
    expect(re("collaboracio").test("conveni de col·laboració")).toBe(true);
    expect(re("festa major").test("FESTA  MAJOR 2026")).toBe(true);
    expect(re("furt").test("fruita")).toBe(false);
  });

  it("clau de nom de beneficiari (equivalent a l'SQL)", () => {
    expect(clauNomBeneficiari("Sons del Vallès, S.L.")).toBe(clauNomBeneficiari("SONS DEL VALLES SL"));
    expect(clauNomBeneficiari("Construccions Pérez SA")).toBe("construccionsperez");
  });

  it("agregats des de comptes SQL = agregats en memòria", () => {
    expect(serieMensualDeComptes([{ mes: "2026-01", n: 2, euros: 10 }, { mes: "2026-03", n: 1, euros: 0.005 }])).toEqual([
      { mes: "2026-01", n: 2, euros: 10 },
      { mes: "2026-02", n: 0, euros: 0 },
      { mes: "2026-03", n: 1, euros: 0.01 },
    ]);
    const t = tendenciesDeComptes([
      { dimensio: "tema", clau: "festa", label: "festa", recent: 3, anterior: 0 },
      { dimensio: "tema", clau: "festa", label: "Festa", recent: 1, anterior: 2 },
      { dimensio: "fet", clau: "furt", label: "furt", recent: 1, anterior: 1 },
    ]);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ clau: "festa", recent: 4, anterior: 2, delta: 2, creixement: 1 });

    const fila = (id: string, data: string, ben: Record<string, unknown>[]): FilaDecret => {
      const ia = normalitzarAnalisi({ titol: id, categoria: "CONTRACTACIO", contracteMenor: true, importTotal: 9000, beneficiaris: ben });
      return { id, titol: id, numero: null, data, categoria: "CONTRACTACIO", importTotal: 9000, rellevancia: 2, numAlertes: 0, temesPrincipals: [], ia };
    };
    const rows = [
      fila("a", "2026-01-01", [{ nom: "Sons SL", tipus: "EMPRESA", nif: "B12345678" }]),
      fila("b", "2026-02-01", [{ nom: "Sons, S.L.", tipus: "EMPRESA", nif: "B12345678" }]),
    ];
    expect(agregarMencions(mencionsBeneficiaris(rows))).toEqual(agregarBeneficiaris(rows));
    expect(agregarBeneficiaris(rows)[0]).toMatchObject({ n: 2, euros: 18000, riscFraccionament: true });
  });
});
