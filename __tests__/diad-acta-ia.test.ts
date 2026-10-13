import { describe, expect, it } from "vitest";
import { campsBaixaConfianca, interpretaRespostaIA, promptActa, promptDesDeText, SISTEMA_ACTA, valorsActaDeIA } from "@/lib/diad-acta-ia-core";
import { aRecompteComparable, comparaRecomptes, estatActaResultant, validaAritmetica } from "@/lib/diad-core";
import { safeParseJson } from "@/lib/llm";

const CANDS = [
  { id: "ac", sigles: "AC", nom: "Aliança Catalana", propia: true },
  { id: "psc", sigles: "PSC", nom: "Partit dels Socialistes de Catalunya" },
  { id: "erc", sigles: "ERC", nom: "Esquerra Republicana" },
];

// Resposta típica d'un model (amb tanques, separadors de milers i una fila amb nom llarg)
const FIXTURE_OK = '```json\n{"electors": "1.204", "certificacions": 0, "votants": 812, "nuls": 9, "blanc": 14,\n "candidatures": [{"sigles":"AC","vots":180,"confianca":0.97},{"sigles":"Partit dels Socialistes de Catalunya","vots":"402","confianca":0.92},{"sigles":"ERC","vots":207,"confianca":0.6}],\n "confianca": {"electors":0.99,"votants":0.95,"nuls":0.8,"blanc":0.9}, "observacions": null}\n```';

const FIXTURE_ERRONIA = '{"electors":600,"votants":431,"nuls":11,"blanc":12,"candidatures":[{"sigles":"AC","vots":74},{"sigles":"PSC","vots":200},{"sigles":"ERC","vots":82}],"confianca":{}}';

describe("lectura IA de l'acta", () => {
  it("el prompt demana JSON i no inventar xifres", () => {
    expect(SISTEMA_ACTA).toMatch(/JSON/);
    expect(SISTEMA_ACTA).toMatch(/null/);
    const p = promptActa(CANDS, "08-019-01-001-A");
    expect(p).toContain("1. AC (Aliança Catalana)");
    expect(p).toContain("08-019-01-001-A");
    expect(promptDesDeText("V 812", CANDS, "x")).toContain("V 812");
  });

  it("interpreta una resposta vàlida i associa les files", () => {
    const v = interpretaRespostaIA(safeParseJson(FIXTURE_OK), CANDS)!;
    expect(v).toMatchObject({ electors: 1204, votants: 812, nuls: 9, blanc: 14 });
    expect(v.candidatures.map((c) => c.candidaturaId)).toEqual(["ac", "psc", "erc"]);
    expect(v.candidatures[1].vots).toBe(402);
    expect(campsBaixaConfianca(v)).toEqual(["nuls", "candidatura:erc"]);
    const val = validaAritmetica(valorsActaDeIA(v), { candidatures: CANDS, electorsOficial: 1204 });
    expect(val.ok).toBe(true);
    // La IA mai valida
    expect(estatActaResultant({ validacio: val })).toBe("PENDENT_REVISIO");
  });

  it("acta que no quadra i discrepància amb el recompte paral·lel → AMB_DISCREPANCIES", () => {
    const v = interpretaRespostaIA(safeParseJson(FIXTURE_ERRONIA), CANDS)!;
    const valors = valorsActaDeIA(v);
    const val = validaAritmetica(valors, { candidatures: CANDS, electorsOficial: 612 });
    expect(val.errors.map((e) => e.id)).toEqual(expect.arrayContaining(["V-02", "V-10"]));
    const comp = comparaRecomptes(aRecompteComparable(valors), { votants: 431, nuls: 11, blanc: 12, vots: { ac: 76, psc: 200, erc: 80 } }, { propiaId: "ac", candidatures: CANDS });
    expect(comp.problemes.map((p) => p.id)).toContain("C-02");
    expect(estatActaResultant({ validacio: val, comparacions: [comp] })).toBe("AMB_DISCREPANCIES");
  });

  it("resposta il·legible o amb xifres no numèriques", () => {
    expect(interpretaRespostaIA(null, CANDS)).toBeNull();
    expect(interpretaRespostaIA("text", CANDS)).toBeNull();
    const v = interpretaRespostaIA({ votants: "molts", nuls: -3, blanc: 2.6, candidatures: [{ sigles: "XYZ", vots: 1 }] }, CANDS)!;
    expect(v).toMatchObject({ votants: null, nuls: null, blanc: 3 });
    expect(v.candidatures[0].candidaturaId).toBeNull();
    expect(validaAritmetica(valorsActaDeIA(v), { candidatures: CANDS }).errors[0].id).toBe("V-01");
  });
});
