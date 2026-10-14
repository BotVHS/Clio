/**
 * Dia D — tests de regressió de la revisió funcional (bugs trobats i corregits).
 */
import { describe, expect, it } from "vitest";
import { comparaRecomptes, mascaraTelefon, projeccioMostra, quantilT975, saltsImpossibles } from "@/lib/diad-core";

describe("màscara de telèfon", () => {
  it("omet el prefix internacional 34 dels números desats en E.164", () => {
    expect(mascaraTelefon("34612345678")).toBe("6••••••78");
    expect(mascaraTelefon("612345678")).toBe("6••••••78");
    // Altres prefixos es mantenen (no se sap on acaba el prefix)
    expect(mascaraTelefon("33612345678")).toBe("3••••••••78");
  });
});

describe("projecció PVT", () => {
  // Dades de l'elecció de prova: 6 meses amb una quota gairebé idèntica (~20,6 %)
  const mostra = [
    [337, 70],
    [336, 69],
    [360, 74],
    [359, 74],
    [383, 79],
    [382, 79],
  ].map(([valids, vots]) => ({ valids, vots }));

  it("fa servir la t de Student (no 1,96) amb mostres petites", () => {
    expect(quantilT975(5)).toBeCloseTo(2.571, 3);
    expect(quantilT975(1000)).toBeCloseTo(1.962, 2);
    const p = projeccioMostra(mostra)!;
    const se = (p.ic95[1] - p.quota) / quantilT975(5);
    // Amb 1,96 l'interval seria un 24 % més estret
    expect(p.ic95[1] - p.quota).toBeCloseTo(se * 2.571, 6);
    expect(p.fiable).toBe(false);
  });

  it("aplica la correcció per població finita i, amb totes les meses comptades, l'interval és zero", () => {
    const sense = projeccioMostra(mostra)!;
    const amb = projeccioMostra(mostra, { totalMeses: 24 })!;
    expect(amb.ic95[1] - amb.quota).toBeCloseTo((sense.ic95[1] - sense.quota) * Math.sqrt(1 - 6 / 24), 9);
    const tot = projeccioMostra(mostra, { totalMeses: 6 })!;
    expect(tot.ic95[0]).toBeCloseTo(tot.quota, 12);
  });

  it("amb una variabilitat realista entre meses l'interval és d'uns quants punts", () => {
    const real = [0.12, 0.25, 0.18, 0.3, 0.09, 0.22].map((q) => ({ valids: 400, vots: Math.round(q * 400) }));
    const p = projeccioMostra(real)!;
    expect(p.ic95[1] - p.ic95[0]).toBeGreaterThan(0.1);
  });

  it("marca la projecció com a fiable a partir de 30 meses", () => {
    const gran = Array.from({ length: 30 }, (_, i) => ({ valids: 300 + i, vots: 60 + (i % 7) }));
    expect(projeccioMostra(gran)!.fiable).toBe(true);
  });
});

describe("comparació de recomptes: votants, nuls i blancs", () => {
  const acta = { votants: 100, nuls: 2, blanc: 3, vots: { ac: 30, psc: 40, erc: 25 } };
  it("una diferència de nuls amb el recompte paral·lel és una discrepància (C-03)", () => {
    const r = comparaRecomptes(acta, { ...acta, nuls: 5, vots: { ...acta.vots } }, { propiaId: "ac" });
    expect(r.coincideix).toBe(false);
    expect(r.problemes).toEqual([expect.objectContaining({ id: "C-03", gravetat: "S2", camp: "nuls", diferencia: -3 })]);
  });
  it("amb el provisional és C-06 i respecta la tolerància del recompte parcial", () => {
    const r = comparaRecomptes(acta, { ...acta, blanc: 4 }, { codiFont: "PROVISIONAL" });
    expect(r.problemes.map((p) => [p.id, p.camp])).toEqual([["C-06", "blanc"]]);
    expect(comparaRecomptes(acta, { ...acta, blanc: 4, parcial: true }, { propiaId: "ac" }).problemes).toEqual([]);
  });
});

describe("salts de participació", () => {
  it("compten des de l'hora d'obertura configurada", () => {
    const punts = [{ hora: "11:00", votants: 300 }];
    // Obertura a les 9:00: 300 votants en 120 min = 2,5/min (salt)
    expect(saltsImpossibles(punts, 2, { data: "2027-05-23" })).toHaveLength(1);
    // Obertura a les 8:00: 300 en 180 min = 1,67/min (possible)
    expect(saltsImpossibles(punts, 2, { data: "2027-05-23", horaObertura: "08:00" })).toHaveLength(0);
  });
});

describe("doble validació de l'acta", () => {
  it("la segona validació només compta si és de les mateixes xifres", async () => {
    const { afegeixValidacio, empremtaValorsActa } = await import("@/lib/diad-core");
    const v1 = { votants: 100, nuls: 2, blanc: 3, linies: [{ candidaturaId: "ac", vots: 30 }, { candidaturaId: "psc", vots: 65 }] };
    const v2 = { ...v1, linies: [{ candidaturaId: "ac", vots: 31 }, { candidaturaId: "psc", vots: 64 }] };
    // L'ordre de les files no canvia l'empremta
    expect(empremtaValorsActa({ ...v1, linies: [...v1.linies].reverse() })).toBe(empremtaValorsActa(v1));
    const a = afegeixValidacio([], { perUserId: "u1", at: "t1", empremta: empremtaValorsActa(v1) });
    const mateixes = afegeixValidacio(a.validacions, { perUserId: "u2", at: "t2", empremta: empremtaValorsActa(v1) });
    expect(mateixes.validacions).toHaveLength(2);
    const altres = afegeixValidacio(a.validacions, { perUserId: "u2", at: "t2", empremta: empremtaValorsActa(v2) });
    expect(altres.validacions).toHaveLength(1);
    expect(altres.descartades).toBe(1);
    // El primer revisor pot corregir les seves pròpies xifres (no és «repetida»)
    expect(afegeixValidacio(a.validacions, { perUserId: "u1", at: "t3", empremta: empremtaValorsActa(v2) }).repetida).toBe(false);
  });
});

describe("importació de CSV", () => {
  it("descodifica UTF-8 sense BOM i Windows-1252 (accents i punt volat)", async () => {
    const { textCsv, parseFilesMeses } = await import("@/lib/diad-import-core");
    const csv = "codi_mesa;col·legi;adreça;electors\n08-019-01-001-A;Escola Pública;Carrer d'Aragó 1;612\n";
    expect(textCsv(new TextEncoder().encode(csv))).toBe(csv);
    expect(textCsv(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(csv)]))).toBe(csv);
    const latin1 = Uint8Array.from(Buffer.from(csv, "latin1"));
    expect(textCsv(latin1)).toBe(csv);
    // XLSX (ZIP) no es toca
    expect(textCsv(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2]))).toBeNull();
    const { read, utils } = await import("xlsx");
    const wb = read(textCsv(new TextEncoder().encode(csv))!, { type: "string", raw: false });
    const files = utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: false });
    const r = parseFilesMeses(files);
    expect(r.valides[0]).toMatchObject({ codi: "08-019-01-001-A", colegi: "Escola Pública", adreca: "Carrer d'Aragó 1", electors: 612 });
  });
});

describe("simulació d'escons", () => {
  it("no aplica D'Hondt als municipis de llistes obertes (≤250 habitants, art. 184)", async () => {
    const { parametresRepartiment } = await import("@/lib/diad-core");
    expect(parametresRepartiment("MUNICIPALS", { poblacio: 180 })).toBeNull();
    expect(parametresRepartiment("MUNICIPALS", { poblacio: 80, regidors: 3 })).toBeNull();
    expect(parametresRepartiment("MUNICIPALS", { poblacio: 251 })).toEqual({ escons: 7, llindarPct: 5 });
  });
});
