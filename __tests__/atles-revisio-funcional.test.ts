/**
 * Regressions de la revisió funcional de l'Atles: concordança de nombre als textos del
 * servidor, població legal (LOREG) configurable, òrgans duplicats, sincronització
 * d'organigrames amb abast parcial i distinció dels 409.
 */
import { describe, expect, it } from "vitest";
import { falten, ordinal, pl } from "@/lib/atles-text";
import { admetDiversosPerAmbit, avaluaOrgan } from "@/lib/atles-organs";
import { calculaEstat, descriuCriteri, indexa } from "@/lib/atles-estats";
import { midaLlista, regidorsPerPoblacio, validaLlista } from "@/lib/atles-candidatura";
import { parametresDe, poblacioLegalDe, poblacioLOREG, PARAMETRES_PER_DEFECTE } from "@/lib/atles-model";
import { construeixContext, indicadorsDe } from "@/lib/atles-resum";
import { calculaAlertes } from "@/lib/atles-alertes";
import { catalegPerDefecte } from "@/lib/atles-defaults";
import { fusionaDocument, generaDocument, idNodeOrgan, type OrganFont } from "@/lib/atles-organigrama";
import { AtlesApiError, missatgeError } from "@/components/atles/comu/api";
import { esConflicte, errorApi } from "@/components/atles/fitxa/base/api";
import { AVUI, candidatura, carrec, comiteComplet, dadesBuides, organ, regidor } from "./atles-fixture";

describe("concordança de nombre i ordinals", () => {
  it("pl, falten i ordinal", () => {
    expect(pl(1, "membre", "membres")).toBe("1 membre");
    expect(pl(0, "membre", "membres")).toBe("0 membres");
    expect(pl(2, "dia", "dies")).toBe("2 dies");
    expect(falten(1, "dia", "dies")).toBe("Falta 1 dia");
    expect(falten(5, "dia", "dies")).toBe("Falten 5 dies");
    expect([1, 2, 3, 4, 5, 9].map(ordinal)).toEqual(["1r", "2n", "3r", "4t", "5è", "9è"]);
  });

  it("òrgan amb 1 membre: «1 membre (mínim 3)»", () => {
    const cat = catalegPerDefecte();
    const tipus = cat.tipusOrgan.find((t) => t.clau === "COMITE_EXECUTIU_LOCAL")!;
    const o = organ("COMITE_EXECUTIU_LOCAL", "M08298", [carrec("PRESIDENT", "p1")]);
    const av = avaluaOrgan(o, tipus, cat.quadre.filter((q) => q.tipusOrganId === tipus.id), new Map(cat.tipusCarrec.map((t) => [t.id, t])), AVUI);
    expect(av.motiuNombre).toBe("1 membre (mínim 3)");
  });

  it("criteris i validació de llistes sense «(s)»", () => {
    expect(descriuCriteri({ criteri: "AFILIATS_MIN", valor: 1 })).toBe("Almenys 1 afiliat");
    expect(descriuCriteri({ criteri: "MILITANTS_JOVES_MIN", valor: 2 })).toBe("Almenys 2 militants joves");
    expect(descriuCriteri({ criteri: "REGIDORS_MIN", valor: 1 })).toBe("Almenys 1 regidor");
    const v = validaLlista([{ ordre: 1, suplent: false, sexe: "D", estat: "CONFIRMAT", personaId: "a", acceptacioSignada: false, elegibilitatVerificada: false }], 200);
    const tot = [...v.errors, ...v.avisos].join(" | ");
    expect(tot).not.toMatch(/\(s\)/);
    expect(tot).toContain("1 candidat sense acceptació signada");
    // Llistes obertes (≤ 250 hab.): n'hi ha prou amb 1 titular
    expect(v.errors.some((e) => /Calen 1 titulars/.test(e))).toBe(false);
  });

  it("alertes: «Falta 1 dia», ordinal del mandat i plurals de qualitat", () => {
    const d = dadesBuides({
      regidors: [regidor("M08298", { mandatNum: 4, nom: "Joan" })],
      qualitat: { personesSenseAmbit: 1, jovesSenseIne: 1 },
    });
    const al = calculaAlertes(construeixContext(d));
    const titols = al.map((a) => a.titol).join("\n");
    expect(titols).toContain("4t mandat consecutiu");
    expect(titols).not.toContain("4r mandat");
    expect(titols).toContain("1 persona sense àmbit assignat");
    expect(titols).toContain("1 militant jove sense municipi resolt");
  });
});

describe("LOREG — població legal configurable", () => {
  it("fórmula de l'art. 179.1: Barcelona 41 amb el padró del 2022 i 43 amb el del 2025", () => {
    expect(regidorsPerPoblacio(1636732)).toBe(41);
    expect(regidorsPerPoblacio(1731649)).toBe(43);
    expect(regidorsPerPoblacio(1700000)).toBe(41);
    expect(regidorsPerPoblacio(1700001)).toBe(43);
  });

  it("el paràmetre llista.poblacioLegal accepta INE o id d'àmbit i ignora valors no vàlids", () => {
    expect(poblacioLegalDe({ referencia: "padró 2026", municipis: { "08019": 1690000, M17079: 105000.7, x: 3, "08001": -1, "08002": "1" } })).toEqual({ M08019: 1690000, M17079: 105000 });
    expect(poblacioLegalDe({ "08019": 10 })).toEqual({ M08019: 10 });
    expect(poblacioLegalDe(null)).toEqual({});
    const p = parametresDe([{ clau: "llista.poblacioLegal", valor: { municipis: { "08019": 1650000 } } }]);
    expect(poblacioLOREG(p, "M08019", 1731649)).toBe(1650000);
    expect(poblacioLOREG(p, "M08298", 48000)).toBe(48000);
    expect(poblacioLOREG(PARAMETRES_PER_DEFECTE, "M08019", null)).toBeNull();
  });

  it("la mida del ple de l'índex segueix el paràmetre", () => {
    const sense = construeixContext(dadesBuides({ candidatures: [candidatura("M08019", 2)] }));
    expect(indicadorsDe(sense, "M08019").ple).toBe(midaLlista(sense.ambits.get("M08019")!.poblacio).ple);
    const amb = construeixContext(dadesBuides({ candidatures: [candidatura("M08019", 2)], parametres: { ...PARAMETRES_PER_DEFECTE, poblacioLegal: { M08019: 1650000 } } }));
    expect(indicadorsDe(amb, "M08019").ple).toBe(41);
  });
});

describe("òrgans duplicats al mateix àmbit", () => {
  it("només els sectorials admeten diversos òrgans del mateix tipus", () => {
    expect(admetDiversosPerAmbit("SECTORIAL")).toBe(true);
    expect(admetDiversosPerAmbit("LOCAL")).toBe(false);
  });

  it("alerta ORGAN_DUPLICAT una sola vegada per grup, sobre el més recent", () => {
    const a = comiteComplet("M08298", "a");
    const b = { ...comiteComplet("M08298", "b"), dataConstitucio: new Date(AVUI.getTime() - 5 * 86400000) };
    const dissolt = { ...comiteComplet("M08298", "c"), estat: "DISSOLT" as const };
    const al = calculaAlertes(construeixContext(dadesBuides({ organs: [a, b, dissolt] }))).filter((x) => x.regla === "ORGAN_DUPLICAT");
    expect(al).toHaveLength(1);
    expect(al[0].objecte).toEqual({ tipus: "ORGAN", id: b.id });
    expect(al[0].titol).toContain("2 òrgans vigents");
    const sol = calculaAlertes(construeixContext(dadesBuides({ organs: [a, dissolt] }))).filter((x) => x.regla === "ORGAN_DUPLICAT");
    expect(sol).toHaveLength(0);
  });
});

describe("organigrama vinculat — sincronització amb abast parcial", () => {
  const organF = (id: string, ambitId: string, nom: string): OrganFont => ({ id, nom, ambitId, ambitNom: ambitId, tipusNom: "Comitè", nivell: "LOCAL", estat: "CONSTITUIT", principal: true, carrecs: [] });
  it("conserva els nodes de l'Atles de fora de l'abast en lloc d'eliminar-los", () => {
    const total = generaDocument({ abast: "AMBIT", organs: [organF("o1", "M08298", "Vic"), organF("o2", "M17079", "Girona")] });
    const parcial = generaDocument({ abast: "AMBIT", organs: [organF("o1", "M08298", "Vic (nou nom)")] });
    const sense = fusionaDocument(total, parcial);
    expect(sense.doc.nodes.some((n) => n.id === idNodeOrgan("o2"))).toBe(false);
    const amb = fusionaDocument(total, parcial, { conserva: (m) => m.ambitId !== "M08298" });
    expect(amb.doc.nodes.some((n) => n.id === idNodeOrgan("o2"))).toBe(true);
    expect(amb.resum.eliminats).toBe(0);
    expect(amb.doc.nodes.find((n) => n.id === idNodeOrgan("o1"))!.data.nom).toBe("Vic (nou nom)");
  });
});

describe("409: revisió obsoleta vs. altres conflictes", () => {
  it("només CONFLICT és una revisió obsoleta; ORGAN_DUPLICAT porta el seu missatge", () => {
    const rev = new AtlesApiError(409, "CONFLICT", "x", {});
    const dup = new AtlesApiError(409, "ORGAN_DUPLICAT", "Ja hi ha un òrgan vigent d'aquest tipus");
    expect(rev.esConflicte).toBe(true);
    expect(dup.esConflicte).toBe(false);
    expect(missatgeError(dup)).toBe("Ja hi ha un òrgan vigent d'aquest tipus");
    expect(esConflicte(errorApi("x", 409, "JA_VINCULAT", null))).toBe(false);
    expect(esConflicte(errorApi("x", 409, "CONFLICT", null))).toBe(true);
  });
});

describe("estat d'implantació", () => {
  it("un estat sense criteris (nou al catàleg) només es fixa a mà: no es dona per assolit", () => {
    const d = dadesBuides();
    const ix = indexa(d);
    const manual = { ...ix.estatsActius[ix.estatsActius.length - 1], id: "x", clau: "MANUAL", ordre: 99, criteris: [] };
    const ind = indicadorsDe(construeixContext(d), "M08298");
    expect(calculaEstat(ind, [...ix.estatsActius, manual])?.clau).toBe("SENSE_PRESENCIA");
  });
});
