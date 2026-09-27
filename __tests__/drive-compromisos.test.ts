import { describe, it, expect } from "vitest";
import {
  aplicaClassificacio,
  buildClassificacioPrompt,
  buildExtraccioPrompt,
  citaLiteral,
  clauVersio,
  dedupeAfirmacions,
  extreuJson,
  filtraPerLector,
  millorFragment,
  nomInforme,
  parseExtraccio,
  agrupaPerTipus,
  comptaVeredictes,
  type Afirmacio,
  type CompromisosResultat,
  type FontCandidata,
} from "@/lib/drive-compromisos-core";

const CHUNK = "El nostre grup es compromet a abaixar l’IRPF un 5% abans del 2027. També volem 300 nous agents de policia.";

describe("citaLiteral", () => {
  it("accepta cites amb diferències de cometes, majúscules i espais", () => {
    expect(citaLiteral("abaixar l'IRPF  un 5%", CHUNK)).toBe(true);
    expect(citaLiteral("«300 NOUS agents de policia»", CHUNK)).toBe(true);
  });
  it("rebutja cites inventades o massa curtes", () => {
    expect(citaLiteral("abaixar l'IVA un 5%", CHUNK)).toBe(false);
    expect(citaLiteral("IRPF", CHUNK)).toBe(false);
  });
});

describe("extreuJson", () => {
  it("tolera fences i text al voltant", () => {
    expect(extreuJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extreuJson('Aquí tens: {"a":[1,2]} fi')).toEqual({ a: [1, 2] });
    expect(() => extreuJson("res")).toThrow();
  });
});

describe("parseExtraccio", () => {
  it("valida amb zod, normalitza el tipus i descarta cites no literals", () => {
    const raw = JSON.stringify({
      afirmacions: [
        { tipus: "promesa", text: "Abaixar l'IRPF un 5% abans del 2027", cita: "abaixar l’IRPF un 5% abans del 2027" },
        { tipus: "Xifra", text: "300 nous agents", cita: "300 nous agents de policia" },
        { tipus: "promesa", text: "Inventada", cita: "tancarem totes les mesquites" },
        { tipus: "desconegut", text: "Tipus dolent", cita: "El nostre grup es compromet" },
        { text: "Sense tipus" },
      ],
    });
    const r = parseExtraccio(raw, CHUNK, 3);
    expect(r.afirmacions).toHaveLength(2);
    expect(r.afirmacions[1]).toMatchObject({ tipus: "xifra", chunkIdx: 3 });
    expect(r.descartades).toBe(3);
  });
  it("llença si el format no és el d'extracció", () => {
    expect(() => parseExtraccio('{"x":1}', CHUNK, 0)).toThrow();
  });
});

describe("dedupeAfirmacions", () => {
  const base = { cita: "x", chunkIdx: 0 };
  it("elimina duplicats exactes i quasi-duplicats del mateix tipus, i limita", () => {
    const out = dedupeAfirmacions([
      { ...base, tipus: "promesa", text: "Abaixarem l'IRPF un 5% abans del 2027", cita: "a1" },
      { ...base, tipus: "promesa", text: "abaixarem l’IRPF un 5% abans del 2027", cita: "a2" },
      { ...base, tipus: "promesa", text: "Abaixarem l'IRPF un 5% abans del 2027 a Catalunya", cita: "a3" },
      { ...base, tipus: "xifra", text: "Abaixarem l'IRPF un 5% abans del 2027 a Catalunya", cita: "a4" },
      { ...base, tipus: "persona", text: "Altra cosa", cita: "a1" },
    ]);
    expect(out.map((o) => o.id)).toEqual(["c1", "c2"]);
    expect(out[1].tipus).toBe("xifra");
    const many = Array.from({ length: 50 }, (_, i) => ({ ...base, tipus: "xifra" as const, text: `Dada única ${i} ${"z".repeat(i)}`, cita: `c${i}` }));
    expect(dedupeAfirmacions(many, 30)).toHaveLength(30);
  });
});

describe("prompts", () => {
  it("l'extracció inclou el document i el fragment", () => {
    const p = buildExtraccioPrompt("Pla.docx", 2, "TEXT");
    expect(p).toContain("Pla.docx");
    expect(p).toContain("Fragment núm. 3");
    expect(p).toContain("TEXT");
  });
  it("la classificació inclou afirmacions i fonts amb claus", () => {
    const a: Afirmacio = { id: "c1", tipus: "xifra", text: "300 agents", cita: "300 nous agents", chunkIdx: 0 };
    const f: FontCandidata = { clau: "F1", tipus: "intervencio", id: "i1", titol: "Orriols — ple", data: "2025-03-01T00:00:00Z", text: "Demanem 200 agents més", score: 0.8 };
    const p = buildClassificacioPrompt([{ afirmacio: a, fonts: [f] }, { afirmacio: { ...a, id: "c2" }, fonts: [] }]);
    expect(p).toContain("Afirmació c1");
    expect(p).toContain("[F1] Intervenció — Orriols — ple (2025-03-01)");
    expect(p).toContain("(cap font trobada)");
  });
});

describe("aplicaClassificacio", () => {
  const a1: Afirmacio = { id: "c1", tipus: "xifra", text: "300 agents", cita: "300 nous agents", chunkIdx: 0 };
  const a2: Afirmacio = { ...a1, id: "c2" };
  const a3: Afirmacio = { ...a1, id: "c3" };
  const fonts: FontCandidata[] = [
    { clau: "F1", tipus: "intervencio", id: "i1", titol: "Ple", data: null, text: "Nosaltres demanem 200 agents més per a Ripoll.", score: 0.9 },
    { clau: "F2", tipus: "drive", id: "n9", titol: "Doc", data: null, text: "Text del drive amb una dada concreta.", score: 0.7 },
  ];
  const items = [a1, a2, a3].map((afirmacio) => ({ afirmacio, fonts }));

  it("accepta veredictes amb cita literal i rebaixa els que no en tenen", () => {
    const raw = JSON.stringify({
      resultats: [
        { id: "c1", veredicte: "CONTRADICCIO", fonts: [{ clau: "F1", cita: "demanem 200 agents més" }], explicacio: "200 vs 300" },
        { id: "c2", veredicte: "CONSISTENT", fonts: [{ clau: "F2", cita: "una frase que no hi és" }], explicacio: "x" },
        { id: "c3", veredicte: "NOVA", fonts: [], explicacio: "nou" },
        { id: "cX", veredicte: "CONSISTENT" },
      ],
    });
    const out = aplicaClassificacio(raw, items);
    expect(out[0]).toMatchObject({ veredicte: "CONTRADICCIO", requereixRevisioHumana: true });
    expect(out[0].fonts[0]).toMatchObject({ tipus: "intervencio", id: "i1", url: "/intervencio/i1", fragment: "demanem 200 agents més" });
    expect(out[1].veredicte).toBe("NO_VERIFICABLE");
    expect(out[1].fonts).toEqual([]);
    expect(out[2].veredicte).toBe("NOVA");
  });
  it("resposta invàlida → tot NO_VERIFICABLE", () => {
    const out = aplicaClassificacio("no json", items);
    expect(out.every((o) => o.veredicte === "NO_VERIFICABLE")).toBe(true);
  });
});

describe("filtraPerLector", () => {
  const r: CompromisosResultat = {
    versio: 1, generatAt: "2026-09-26T00:00:00Z", node: { id: "n1", nom: "Doc" },
    models: { extraccio: "a", classificacio: "b" }, avisos: [],
    totals: comptaVeredictes([]),
    afirmacions: [
      { id: "c1", tipus: "xifra", text: "t", cita: "c", chunkIdx: 0, veredicte: "CONTRADICCIO", explicacio: "secret", requereixRevisioHumana: true,
        fonts: [{ tipus: "drive", id: "priv", titol: "Privat", data: null, fragment: "f", url: "/arxius?obrir=priv" }] },
      { id: "c2", tipus: "posicio", text: "t", cita: "c", chunkIdx: 0, veredicte: "CONSISTENT", explicacio: "ok", requereixRevisioHumana: true,
        fonts: [
          { tipus: "intervencio", id: "i1", titol: "Ple", data: null, fragment: "f", url: "/intervencio/i1" },
          { tipus: "drive", id: "pub", titol: "Pub", data: null, fragment: "f", url: "/arxius?obrir=pub" },
        ] },
    ],
  };
  it("amaga fonts no accessibles i rebaixa veredictes sense fonts", () => {
    const out = filtraPerLector(r, { intervencions: true, coneixement: false, driveVisibles: new Set(["pub"]) });
    expect(out.afirmacions[0]).toMatchObject({ veredicte: "NO_VERIFICABLE", fonts: [] });
    expect(out.afirmacions[0].explicacio).not.toContain("secret");
    expect(out.afirmacions[1].fonts).toHaveLength(2);
    expect(out.totals.NO_VERIFICABLE).toBe(1);
    expect(out.avisos[0]).toContain("1 fonts");
  });
});

describe("utilitats", () => {
  it("millorFragment tria la finestra amb més paraules de la consulta", () => {
    const text = `${"bla ".repeat(400)} habitatge protegit lloguer social ${"bla ".repeat(400)}`;
    expect(millorFragment(text, "lloguer social habitatge", 200)).toContain("lloguer social");
  });
  it("clauVersio prefereix sha256", () => {
    const d = new Date("2026-01-01T00:00:00Z");
    expect(clauVersio({ sha256: "abc", updatedAt: d })).toBe("sha:abc");
    expect(clauVersio({ sha256: null, updatedAt: d })).toBe("upd:2026-01-01T00:00:00.000Z");
  });
  it("nomInforme i agrupaPerTipus", () => {
    expect(nomInforme("Programa/2026.pdf", new Date("2026-09-26T10:00:00Z"))).toBe("Programa_2026 - compromisos i coherència 2026-09-26.docx");
    const g = agrupaPerTipus([
      { id: "c1", tipus: "xifra", text: "", cita: "", chunkIdx: 0, veredicte: "CONSISTENT", explicacio: "", fonts: [], requereixRevisioHumana: true },
      { id: "c2", tipus: "xifra", text: "", cita: "", chunkIdx: 0, veredicte: "CONTRADICCIO", explicacio: "", fonts: [], requereixRevisioHumana: true },
      { id: "c3", tipus: "promesa", text: "", cita: "", chunkIdx: 0, veredicte: "NOVA", explicacio: "", fonts: [], requereixRevisioHumana: true },
    ]);
    expect(g.map((x) => x.tipus)).toEqual(["promesa", "xifra"]);
    expect(g[1].items[0].id).toBe("c2");
  });
});
