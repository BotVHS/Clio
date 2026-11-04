import { describe, it, expect } from "vitest";
import {
  compararPerfils, construirPromptPerfil, documentEnllacSchema, extreureObjecteJson, mostrejarTorns, nomDeUrl, normalitzaPerfil, perfilIASchema,
  type CodisPerfil, type ContextPerfil, type TornMostra,
} from "@/lib/municipi-regidor-perfil";

const codis: CodisPerfil = {
  plens: { P1: "ple-1", P2: "ple-2" },
  regidors: { R1: { id: "r1", nom: "Anna Puig", grupId: "g1" }, R2: { id: "r2", nom: "Joan Vila", grupId: "g2" } },
  grups: { ERC: { id: "g1", nom: "Esquerra" } },
};

const resposta = {
  resum: "Regidora combativa i ben preparada.",
  confianca: "72%",
  limitacions: ["Pocs plens"],
  bigFive: {
    obertura: { valor: 60, justificacio: "Accepta esmenes", evidencies: [{ ple: "P1", t: 120, cita: "Acceptem l'esmena" }, { ple: "P9", t: 3 }] },
    responsabilitat: 85,
    extraversio: { valor: 140 },
    amabilitat: { valor: -5 },
    estabilitat_emocional: { valor: 50, justificacio: "Serena" },
  },
  estilComunicatiu: { assertivitat: 80, agressivitat: 30, empatia: 55, formalitat: 70, usDades: 90, ironia: 20, emocionalitat: 35, nota: "Basa't en dades" },
  estilDebat: { atac: 30, defensa: 30, proposta: 30, evasio: 30 },
  temes: [{ tema: "Habitatge", pct: 80 }, { tema: "Neteja", pct: 80, postura: "Crítica" }],
  ideologia: { esquerraDreta: { valor: -250, confianca: 60, justificacio: "x" }, inventat: { valor: 3 } },
  fortaleses: ["Domina les xifres", { text: "Rèplica ràpida", evidencies: [{ ple: "p2", t: "45" }] }],
  puntsFebles: [],
  patrons: { contradiccions: [], temesIncomodes: [{ text: "Urbanisme" }], reaccionsPressio: [] },
  relacions: [{ regidor: "R2", tipus: "adversari", intensitat: 70, nota: "Xocs" }, { regidor: "Esquerra", tipus: "ALIAT" }, { regidor: "R1 · Anna Puig", tipus: "x" }],
  consistenciaDiscursVot: { valor: 88, nota: "Coherent" },
  predictibilitat: 65,
  recomanacions: { debatre: ["Porta dades"], negociar: [] },
  frases: [{ cita: "No acceptarem retallades", ple: "P2", t: 600 }, { cita: "" }],
};

describe("perfil IA — normalització", () => {
  it("retalla valors, resol codis i descarta referències desconegudes", () => {
    const r = normalitzaPerfil(resposta, codis)!;
    expect(r).not.toBeNull();
    const p = r.perfil;
    expect(perfilIASchema.safeParse(p).success).toBe(true);
    expect(p.confianca).toBe(72);
    expect(p.bigFive.obertura.evidencies).toEqual([{ pleId: "ple-1", inici: 120, cita: "Acceptem l'esmena" }]);
    expect(p.bigFive.responsabilitat.valor).toBe(85);
    expect(p.bigFive.extraversio.valor).toBe(100);
    expect(p.bigFive.amabilitat.valor).toBe(0);
    expect(p.bigFive.estabilitat.valor).toBe(50);
    expect(r.avisos.join(" ")).toMatch(/1 referències/);
    expect(p.fortaleses[1].evidencies[0]).toMatchObject({ pleId: "ple-2", inici: 45 });
  });

  it("seccions estratègiques: punts detallats, millora, pla, atac i defensa", () => {
    const r = normalitzaPerfil(
      {
        resum: "Perfil",
        puntsForts: [
          { titol: "Oratòria", text: "Parla bé", impacte: "baix" },
          { titol: "Dades", text: "Domina el pressupost", impacte: "Alt", comAprofitar: "Als debats de pressupost", evidencies: [{ ple: "P1", t: 10 }] },
        ],
        puntsFebles: [{ titol: "Evasiu", text: "Evita urbanisme", impacte: "mitjà" }],
        aMillorar: [
          { titol: "Rèplica", diagnostic: "Llarga", comMillorar: "Sintetitzar", prioritat: "baixa" },
          { titol: "Fiscalització", diagnostic: "Poca", comMillorar: "Preguntes", prioritat: "ALTA", evidencies: [{ ple: "P2" }] },
          { diagnostic: "sense títol" },
        ],
        plaExcellencia: { visio: "Referent del ple", accions: [{ accio: "Preparar dossiers", ambit: "preparació", prioritat: "alta", termini: "curt", indicador: "Un per ple" }, { accio: "Negociar", ambit: "inventat" }] },
        estrategiaAtac: { enfoc: "Contradiccions", linies: [{ titol: "Habitatge", argument: "Va votar en contra", quanUsar: "Mocions", evidencies: [{ ple: "P9" }] }], evitar: ["Entrar en el to"] },
        estrategiaDefensa: { enfoc: "Serenitat", amenaces: [{ titol: "Ironia", comAtaca: "Ridiculitza", resposta: "Dades", prevencio: null }], principis: ["No improvisar"] },
      },
      codis
    )!;
    const p = r.perfil;
    expect(perfilIASchema.safeParse(p).success).toBe(true);
    expect(p.fortaleses.map((x) => x.titol)).toEqual(["Dades", "Oratòria"]);
    expect(p.fortaleses[0]).toMatchObject({ impacte: "ALT", context: "Als debats de pressupost", evidencies: [{ pleId: "ple-1", inici: 10 }] });
    expect(p.puntsFebles[0].impacte).toBe("MITJA");
    expect(p.aMillorar?.map((x) => [x.titol, x.prioritat])).toEqual([["Fiscalització", "ALTA"], ["Rèplica", "BAIXA"]]);
    expect(p.plaExcellencia?.visio).toBe("Referent del ple");
    expect(p.plaExcellencia?.accions[0]).toMatchObject({ ambit: "PREPARACIO", prioritat: "ALTA", termini: "CURT", indicador: "Un per ple" });
    expect(p.plaExcellencia?.accions[1]).toMatchObject({ ambit: "PREPARACIO", prioritat: "MITJANA", termini: "MITJA" });
    expect(p.estrategiaAtac?.linies[0]).toMatchObject({ titol: "Habitatge", quanUsar: "Mocions", evidencies: [] });
    expect(p.estrategiaAtac?.evitar).toEqual(["Entrar en el to"]);
    expect(p.estrategiaDefensa?.amenaces[0]).toMatchObject({ titol: "Ironia", resposta: "Dades", prevencio: null });
    expect(p.estrategiaDefensa?.principis).toEqual(["No improvisar"]);
  });

  it("tornar a normalitzar un perfil desat el deixa igual (edició de seccions)", () => {
    const p = normalitzaPerfil({ ...resposta, aMillorar: [{ titol: "Rèplica", diagnostic: "d", comMillorar: "c", prioritat: "ALTA", evidencies: [{ ple: "P1", t: 5 }] }] }, codis)!.perfil;
    const r = normalitzaPerfil(JSON.parse(JSON.stringify(p)), codis)!;
    expect(r.avisos).toEqual([]);
    // Tot es conserva; una relació que no es va poder resoldre pel codi es resol pel nom
    const { relacions: _r1, ...resta1 } = r.perfil;
    const { relacions: _r0, ...resta0 } = p;
    expect(resta1).toEqual(resta0);
    expect(r.perfil.relacions.find((x) => x.nom === "Anna Puig")).toMatchObject({ regidorId: "r1", grupId: "g1" });
    // A partir d'aquí és estable
    expect(normalitzaPerfil(JSON.parse(JSON.stringify(r.perfil)), codis)!.perfil).toEqual(r.perfil);
    const editat = normalitzaPerfil({ ...p, estrategiaAtac: { enfoc: "Nou", linies: [{ titol: "L", argument: "a", evidencies: [{ ple: "P2", t: 9 }] }] } }, codis)!.perfil;
    expect(editat.estrategiaAtac?.linies[0].evidencies).toEqual([{ pleId: "ple-2", inici: 9, cita: null }]);
    expect(editat.bigFive).toEqual(p.bigFive);
    expect(editat.aMillorar).toEqual(p.aMillorar);
  });

  it("els perfils antics (sense seccions estratègiques) continuen sent vàlids", () => {
    const p = normalitzaPerfil(resposta, codis)!.perfil;
    const { aMillorar: _a, plaExcellencia: _p, estrategiaAtac: _at, estrategiaDefensa: _d, ...antic } = p;
    const fortalesesAntigues = antic.fortaleses.map(({ text, evidencies }) => ({ text, evidencies }));
    expect(perfilIASchema.safeParse({ ...antic, fortaleses: fortalesesAntigues }).success).toBe(true);
  });

  it("l'estil de debat suma 100 i els temes no passen de 100", () => {
    const p = normalitzaPerfil(resposta, codis)!.perfil;
    const suma = Object.values(p.estilDebat.valors).reduce((a: number, v) => a + (v ?? 0), 0);
    expect(suma).toBe(100);
    expect(p.temes.reduce((a, t) => a + t.pct, 0)).toBeLessThanOrEqual(100);
    expect(p.ideologia.esquerraDreta.valor).toBe(-100);
    expect(p.ideologia.inventat).toBeUndefined();
  });

  it("relacions per codi, per nom de grup i amb tipus normalitzat", () => {
    const p = normalitzaPerfil(resposta, codis)!.perfil;
    const joan = p.relacions.find((x) => x.regidorId === "r2");
    expect(joan).toMatchObject({ nom: "Joan Vila", tipus: "ADVERSARI", intensitat: 70, grupId: "g2" });
    expect(p.relacions.find((x) => x.grupId === "g1" && !x.regidorId)?.tipus).toBe("ALIAT");
    expect(p.relacions.find((x) => x.nom === "Anna Puig")?.tipus).toBe("AMBIVALENT");
    expect(p.frases).toHaveLength(1);
    expect(p.frases[0].ref).toMatchObject({ pleId: "ple-2", inici: 600 });
    expect(p.predictibilitat.valor).toBe(65);
  });

  it("sense resum no hi ha perfil; valors absents queden a null", () => {
    expect(normalitzaPerfil({ bigFive: {} }, codis)).toBeNull();
    expect(normalitzaPerfil(null, codis)).toBeNull();
    const p = normalitzaPerfil({ resum: "Poques dades" }, codis)!.perfil;
    expect(p.bigFive.obertura.valor).toBeNull();
    expect(Object.values(p.estilDebat.valors).every((v) => v === null)).toBe(true);
    expect(p.confianca).toBe(50);
    expect(perfilIASchema.safeParse(p).success).toBe(true);
  });

  it("compara dues versions", () => {
    const a = normalitzaPerfil(resposta, codis)!.perfil;
    const b = normalitzaPerfil({ ...resposta, confianca: 60, bigFive: { ...resposta.bigFive, obertura: { valor: 40 } } }, codis)!.perfil;
    const d = compararPerfils(a, b);
    expect(d.bigFive.obertura).toBe(20);
    expect(d.confianca).toBe(12);
    expect(d.estil.assertivitat).toBe(0);
    expect(d.ideologia.progressistaConservador).toBeNull();
  });
});

describe("perfil IA — JSON del model", () => {
  it("extreu l'objecte amb text i blocs al voltant i respecta les «»", () => {
    expect(extreureObjecteJson('Aquí tens:\n```json\n{"resum": "Diu «prou» {sic}", "a": [1,2,],}\n```')).toEqual({ resum: "Diu «prou» {sic}", a: [1, 2] });
    expect(extreureObjecteJson("<think>{no}</think>{\"x\":1}")).toEqual({ x: 1 });
    expect(extreureObjecteJson("res")).toBeNull();
  });
});

describe("perfil IA — context", () => {
  const torn = (ple: string, ordrePle: number, inici: number, paraules: number): TornMostra => ({
    ple, ordrePle, inici, text: Array.from({ length: paraules }, (_, i) => `paraula${i}`).join(" "),
  });

  it("el mostreig reparteix entre plens, respecta el pressupost i torna en ordre cronològic", () => {
    const torns = [torn("P2", 1, 50, 300), torn("P1", 0, 10, 300), torn("P1", 0, 5, 20), torn("P2", 1, 900, 10), torn("P1", 0, 1, 3)];
    const m = mostrejarTorns(torns, 5000);
    expect(m.caracters).toBeLessThanOrEqual(5000);
    expect(new Set(m.seleccionats.map((t) => t.ple))).toEqual(new Set(["P1", "P2"]));
    // Torns massa curts fora
    expect(m.seleccionats.some((t) => t.inici === 1)).toBe(false);
    const ordre = m.seleccionats.map((t) => `${t.ordrePle}:${t.inici}`);
    expect(ordre).toEqual([...ordre].sort((a, b) => Number(a.split(":")[0]) - Number(b.split(":")[0]) || Number(a.split(":")[1]) - Number(b.split(":")[1])));
    const petit = mostrejarTorns(torns, 1000);
    expect(petit.caracters).toBeLessThanOrEqual(1000);
  });

  it("el prompt inclou dades, codis, documents i mostra dins del pressupost", () => {
    const ctx: ContextPerfil = {
      seccions: [{ titol: "Identitat", cos: "Nom: Anna" }],
      plens: [{ codi: "P1", titol: "2024-01-30 · Ple" }],
      regidors: [{ codi: "R1", nom: "Anna", grup: "ERC" }],
      torns: [torn("P1", 0, 10, 2000)],
      documents: [{ tipus: "CURRICULUM", nom: "cv.pdf", data: null, url: null, notes: null, text: "Llicenciada en dret. ".repeat(500) }],
    };
    const p = construirPromptPerfil(ctx, 30_000);
    expect(p.user).toContain("P1 = 2024-01-30");
    expect(p.user).toContain("[Currículum] cv.pdf");
    expect(p.user).toContain("[P1 · t=10]");
    expect(p.system).toMatch(/diagnòstic/);
    expect(p.fonts.documents).toBe(1);
    expect(p.fonts.tornsMostrejats).toBe(1);
    expect(p.user.length).toBeLessThan(32_000);
  });
});

describe("documents adjunts", () => {
  it("valida enllaços i textos enganxats", () => {
    expect(documentEnllacSchema.safeParse({ url: "https://diari.cat/noticia" }).success).toBe(true);
    expect(documentEnllacSchema.safeParse({ text: "Notícia" }).success).toBe(true);
    expect(documentEnllacSchema.safeParse({}).success).toBe(false);
    expect(documentEnllacSchema.safeParse({ url: "javascript:alert(1)" }).success).toBe(false);
    expect(documentEnllacSchema.safeParse({ text: "x", data: "30/01/2024" }).success).toBe(false);
    expect(nomDeUrl("https://www.diari.cat/politica/noticia-1/")).toBe("diari.cat/politica/noticia-1");
  });
});
