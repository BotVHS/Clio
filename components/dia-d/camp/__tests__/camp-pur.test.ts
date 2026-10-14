import { describe, expect, it } from "vitest";
import { parseMissatgeCurt } from "@/lib/diad-core";
import { checklistPerEleccio } from "@/lib/diad-checklists";
import { faseHoraria, fasesAmbCriticsPendents, faseVisible, progresPerFase, seguentPendent } from "../fases";
import { missatgeCurt, siglesCurtes } from "../missatgeCurt";
import { seguentPas, type ContextPapereta, type Respostes } from "../paperetaFlux";
import { durada, enllacosTelefon, fa, franjaArribada, hora, nouClientId } from "../format";

describe("fases", () => {
  const e = { diesFins: 0, horaObertura: "09:00", horaTancament: "20:00" };
  it("fase segons l'hora", () => {
    expect(faseHoraria({ ...e, diesFins: 3 }, "10:00")).toBe("PREPARACIO");
    expect(faseHoraria(e, "07:50")).toBe("CONSTITUCIO");
    expect(faseHoraria(e, "09:10")).toBe("OBERTURA");
    expect(faseHoraria(e, "13:00")).toBe("VOTACIO");
    expect(faseHoraria(e, "20:05")).toBe("TANCAMENT");
    expect(faseHoraria(e, "21:00")).toBe("ESCRUTINI");
    expect(faseHoraria({ ...e, diesFins: -1 }, "10:00")).toBe("POSTERIOR");
  });

  it("progrés, crítics pendents i següent ítem", () => {
    const items = checklistPerEleccio("MUNICIPALS");
    const p = progresPerFase(items, { "CON-01": "SI", "CON-02": "NO" });
    const con = p.find((x) => x.fase === "CONSTITUCIO")!;
    expect(con.fets).toBe(2);
    expect(con.no).toBe(1);
    expect(fasesAmbCriticsPendents(p, "VOTACIO").map((x) => x.fase)).toContain("CONSTITUCIO");
    expect(seguentPendent(items, { "CON-01": "SI" }, "CONSTITUCIO")?.critic).toBe(true);
    expect(faseVisible(p, "VOTACIO")).toBe("VOTACIO");
  });
});

describe("missatge curt (pla C)", () => {
  it("el war room l'interpreta igual (ida i tornada amb parseMissatgeCurt)", () => {
    const text = missatgeCurt("08-019-01-001-A", { electors: 612, votants: 431, nuls: 11, blanc: 12, linies: [{ sigles: "AC", vots: 74 }, { sigles: "PSC", vots: 120 }, { sigles: "En Comú 2", vots: 30 }, { sigles: "C", vots: 5 }] });
    expect(text).toBe("M 08-019-01-001-A E:612 V:431 N:11 B:12 AC:74 PSC:120 EnComú:30 C.:5");
    const r = parseMissatgeCurt(text);
    expect(r.errors).toEqual([]);
    expect(r.mesa?.codi).toBe("08-019-01-001-A");
    expect([r.electors, r.votants, r.nuls, r.blanc]).toEqual([612, 431, 11, 12]);
    expect(r.candidatures).toEqual([
      { sigles: "AC", vots: 74 },
      { sigles: "PSC", vots: 120 },
      { sigles: "EnComú", vots: 30 },
      { sigles: "C.", vots: 5 },
    ]);
  });
  it("omet les xifres buides", () => {
    expect(missatgeCurt("08-019-01-001-A", { votants: 10, nuls: null, blanc: 1, linies: [{ sigles: "AC", vots: null }] })).toBe("M 08-019-01-001-A V:10 B:1");
    expect(siglesCurtes("V")).toBe("V.");
  });
});

describe("assistent de paperetes", () => {
  const ctx: ContextPapereta = { tipusEleccio: "MUNICIPALS", llistaOberta: null, senat: false };
  const fins = (r: Respostes, c = ctx) => seguentPas(r, c);

  it("sense sobre → nul de seguida", () => {
    const p = fins({ teSobre: false });
    expect(p.tipus).toBe("RESULTAT");
    if (p.tipus === "RESULTAT") expect(p.resultat.qualificacio).toBe("NUL");
  });
  it("sobre buit → en blanc", () => {
    const p = fins({ teSobre: true, sobreOficial: true, sobreAlterat: false, paperetes: 0 });
    expect(p.tipus === "RESULTAT" && p.resultat.qualificacio).toBe("BLANC");
  });
  it("papereta neta → vàlid després de totes les preguntes", () => {
    const r: Respostes = { teSobre: true, sobreOficial: true, sobreAlterat: false, paperetes: 1, paperetaOficial: true, altraEleccioOCircumscripcio: false, candidaturaRetirada: false, nomsModificats: false, llegendes: false, trencada: false, senyal: "CAP" };
    const p = fins(r);
    expect(p.tipus === "RESULTAT" && p.resultat.qualificacio).toBe("VALID");
  });
  it("trencada pregunta si és accidental abans de decidir", () => {
    const base: Respostes = { teSobre: true, sobreOficial: true, sobreAlterat: false, paperetes: 1, paperetaOficial: true, altraEleccioOCircumscripcio: false, candidaturaRetirada: false, nomsModificats: false, llegendes: false, trencada: true, senyal: "CAP" };
    const p = fins(base);
    expect(p.tipus === "PREGUNTA" && p.pregunta.camp).toBe("alteracioAccidental");
    const q = fins({ ...base, alteracioAccidental: true });
    expect(q.tipus === "RESULTAT" && q.resultat.qualificacio).toBe("VALID");
  });
  it("llista oberta ≤100 hab.: més de 2 marques és nul", () => {
    const c: ContextPapereta = { ...ctx, llistaOberta: "FINS_100" };
    const r: Respostes = { teSobre: true, sobreOficial: true, sobreAlterat: false, paperetes: 1, paperetaOficial: true, altraEleccioOCircumscripcio: false, candidaturaRetirada: false, llegendes: false, trencada: false, marques: 3 };
    const p = fins(r, c);
    expect(p.tipus === "RESULTAT" && p.resultat.regla).toBe("MASSA_MARQUES");
  });
});

describe("format", () => {
  it("hores a Catalunya i temps relatiu", () => {
    expect(hora("2027-05-23T05:42:00Z")).toBe("07:42");
    const ara = Date.parse("2027-05-23T10:00:00Z");
    expect(fa(ara - 4 * 60_000, ara)).toBe("fa 4 min");
    expect(fa(ara - 10_000, ara)).toBe("ara mateix");
    expect(durada(75)).toBe("1 h 15 min");
  });
  it("clientId vàlid per a l'API", () => {
    expect(nouClientId("inc")).toMatch(/^[A-Za-z0-9_:.-]{8,80}$/);
  });
  it("enllaços de telèfon", () => {
    const t = enllacosTelefon("34600111222")!;
    expect(t.tel).toBe("tel:+34600111222");
    expect(t.whatsapp("Hola")).toBe("https://wa.me/34600111222?text=Hola");
    expect(enllacosTelefon(null)).toBeNull();
  });
});

describe("franges de participació", () => {
  // 2026-10-13 a les 12:30 (hora de Catalunya, CEST = UTC+2)
  const migdia = Date.parse("2026-10-13T10:30:00Z");
  it("el dia de l'elecció compta l'hora", () => {
    expect(franjaArribada("11:00", "2026-10-13", migdia)).toBe(true);
    expect(franjaArribada("14:00", "2026-10-13", migdia)).toBe(false);
  });
  it("la vigília no toca cap franja i l'endemà ja han passat totes", () => {
    expect(franjaArribada("11:00", "2026-10-14", migdia)).toBe(false);
    expect(franjaArribada("20:00", "2026-10-12", migdia)).toBe(true);
    // 01:30 de l'endemà (escrutini de matinada)
    expect(franjaArribada("20:00", "2026-10-13T00:00:00.000Z", Date.parse("2026-10-13T23:30:00Z"))).toBe(true);
  });
});
