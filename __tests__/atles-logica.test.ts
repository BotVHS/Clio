import { describe, expect, it } from "vitest";
import { construeixContext, estatDe, indicadorsDe } from "@/lib/atles-resum";
import { calculaAlertes, aplicaGestio, alertesPerAmbit, REGLES_IMPLEMENTADES } from "@/lib/atles-alertes";
import { agregats, calculaKpi, filesMapa, filesTaula, agregatDeAmbit } from "@/lib/atles-agregats";
import { avaluaOrgan, carrecsTerritorialsDeNivell, fiMandat } from "@/lib/atles-organs";
import { calculaEstat, descriuCriteri, indexa } from "@/lib/atles-estats";
import { progresObjectiu } from "@/lib/atles-objectius";
import { calculaRadar } from "@/lib/atles-radar";
import { comptador, personaRef, dadesAnonimitzacio } from "@/lib/atles-privacitat";
import { calculaAbast, construeixArbre } from "@/lib/atles-ambits";
import { ambitsOficials } from "@/lib/atles-territori";
import { ATLES_DEFAULTS, catalegPerDefecte } from "@/lib/atles-defaults";
import { parametresDe, CRITERIS_ESTAT } from "@/lib/atles-model";
import { ATLES_MAPA_COLUMNES } from "@/lib/atles-contracte";
import { regidorsPerPoblacio } from "@/lib/atles-candidatura";
import { AVUI, candidatura, carrec, comiteComplet, dadesBuides, dies, organ, PERM_BASIC, PERM_TOT, regidor } from "./atles-fixture";

const TOT = calculaAbast(construeixArbre(ambitsOficials()), []);
const opcions = (alertes = [] as ReturnType<typeof calculaAlertes>, perm = PERM_TOT) => ({ perm, abast: TOT, alertes });
const clauEstat = (ctx: ReturnType<typeof construeixContext>, id: string) => estatDe(ctx, id).estat?.clau;

describe("catàleg per defecte (estatuts)", () => {
  const cat = catalegPerDefecte();
  it("conté els tipus d'òrgan i càrrecs dels estatuts", () => {
    const claus = cat.tipusOrgan.map((t) => t.clau);
    for (const c of ["AGRUPACIO_LOCAL", "JUNTA_LOCAL", "COMITE_EXECUTIU_LOCAL", "JUNTA_COMARCAL", "COMITE_EXECUTIU_COMARCAL", "PRESIDENCIA_VEGUERIA", "COMITE_GOVERN", "COMISSIO_PERMANENT", "CONSELL_NACIONAL", "CONGRES_NACIONAL", "COMISSIO_GARANTIES", "COMISSIO_JURIDICA", "COMISSIO_ECONOMICA", "SINDIC_AFILIAT", "GERENCIA", "CLUB"]) expect(claus).toContain(c);
    const cel = cat.tipusOrgan.find((t) => t.clau === "COMITE_EXECUTIU_LOCAL")!;
    expect(cel).toMatchObject({ minMembres: 3, membresImparell: true, mandatMesos: 48, reunioCadaDies: 31, constitueixAgrupacio: true });
    expect(cat.tipusCarrec.find((t) => t.clau === "COORDINADOR_DISTRICTE")!.nivells).toEqual(["DISTRICTE"]);
  });

  it("quadres mínims: President/a i Secretari/ària obligatoris als comitès executius", () => {
    for (const o of ["COMITE_EXECUTIU_LOCAL", "COMITE_EXECUTIU_COMARCAL"]) {
      const oblig = cat.quadre.filter((q) => q.tipusOrganId === `def:${o}` && q.obligatori).map((q) => q.tipusCarrecId);
      expect(oblig.sort()).toEqual(["def:PRESIDENT", "def:SECRETARI"]);
    }
  });

  it("referències vàlides i claus úniques", () => {
    const org = new Set(cat.tipusOrgan.map((t) => t.id));
    const car = new Set(cat.tipusCarrec.map((t) => t.id));
    for (const q of cat.quadre) {
      expect(org.has(q.tipusOrganId), q.tipusOrganId).toBe(true);
      expect(car.has(q.tipusCarrecId), q.tipusCarrecId).toBe(true);
    }
    for (const l of [cat.tipusOrgan, cat.tipusCarrec, cat.estats, cat.estatsCandidatura, cat.regles]) expect(new Set(l.map((x) => x.clau)).size).toBe(l.length);
    const ec = new Set(cat.estatsCandidatura.map((e) => e.clau));
    for (const e of cat.estatsCandidatura) for (const t of e.transicions) expect(ec.has(t), `${e.clau}→${t}`).toBe(true);
    expect(new Set(cat.estats.map((e) => e.ordre)).size).toBe(cat.estats.length);
  });

  it("estats i regles només usen criteris i regles implementats", () => {
    for (const e of cat.estats) for (const c of e.criteris) expect(CRITERIS_ESTAT).toContain(c.criteri);
    for (const r of cat.regles) expect(REGLES_IMPLEMENTADES as readonly string[]).toContain(r.clau);
    expect(cat.regles.find((r) => r.clau === "VEGUERIA_SENSE_PRESIDENT")!.activa).toBe(false);
    expect(descriuCriteri({ criteri: "AFILIATS_MIN", valor: 3 })).toBe("Almenys 3 afiliat(s)");
  });

  it("paràmetres del fitxer → paràmetres tipats", () => {
    const p = parametresDe(ATLES_DEFAULTS.parametres);
    expect(p.llindarComptadors).toBe(3);
    expect(p.reglaParitat.exempcioFinsA).toBe(3000);
    expect(p.suplentsRecomanats["21"]).toBe(6);
    expect(parametresDe([{ clau: "privacitat.llindarComptadors", valor: "x" }]).llindarComptadors).toBe(3);
  });

  it("flux de candidatures dels estatuts (art. 92 i 103)", () => {
    const e = new Map(cat.estatsCandidatura.map((x) => [x.clau, x]));
    expect(e.get("PROPOSADA_JUNTA_LOCAL")!.transicions).toContain("APROVADA_COMITE_GOVERN");
    expect(e.get("APROVADA_COMITE_GOVERN")!.terminiDies).toBe(3);
    expect(e.get("APROVADA_COMITE_GOVERN")!.transicions).toEqual(expect.arrayContaining(["IMPUGNADA", "PRESENTADA_JEZ"]));
  });
});

describe("estat d'implantació calculat", () => {
  it("escala segons les dades", () => {
    const d = dadesBuides({
      persones: new Map([["M08001", { total: 2, afiliats: 0 }], ["M08002", { total: 3, afiliats: 3 }]]),
      joves: new Map([["M08003", 1]]),
      activitat: new Map([["M08002", dies(-30)]]),
      carrecsTerritorials: [carrec("RESPONSABLE_LOCAL", "p9", { ambitId: "M08005" })],
      organs: [comiteComplet("M08298")],
      candidatures: [candidatura("M17147", 17), candidatura("M08019", 2)],
      regidors: [regidor("M25905")],
    });
    const ctx = construeixContext(d);
    expect(clauEstat(ctx, "M08004")).toBe("SENSE_PRESENCIA");
    expect(clauEstat(ctx, "M08001")).toBe("CONTACTES");
    expect(clauEstat(ctx, "M08003")).toBe("AFILIATS"); // un militant jove compta com a afiliat
    expect(clauEstat(ctx, "M08002")).toBe("NUCLI_ACTIU");
    expect(clauEstat(ctx, "M08005")).toBe("RESPONSABLE");
    expect(clauEstat(ctx, "M08298")).toBe("AGRUPACIO");
    expect(clauEstat(ctx, "M17147")).toBe("LLISTA_COMPLETA"); // Ripoll: 17 regidors
    expect(clauEstat(ctx, "M08019")).toBe("CANDIDATURA");
    expect(clauEstat(ctx, "M25905")).toBe("REPRESENTACIO");
  });

  it("override manual preval i genera suggeriment", () => {
    const d = dadesBuides({ organs: [comiteComplet("M08298")], implantacions: new Map([["M08298", { ambitId: "M08298", estatManualClau: "CONTACTES", motiuManual: "x", estatClau: null, prioritat: "ALTA", etiquetes: [], cobertPerAmbitId: null, responsableUserId: null, revisio: 1, updatedAt: null }]]) });
    const ctx = construeixContext(d);
    const e = estatDe(ctx, "M08298");
    expect(e.manual).toBe(true);
    expect(e.estat?.clau).toBe("CONTACTES");
    expect(e.calculat?.clau).toBe("AGRUPACIO");
    expect(e.suggeriment).toMatch(/Agrupació/);
  });

  it("comitè amb vacant obligatòria no compta com a agrupació; estats desactivats no s'usen", () => {
    const o = organ("COMITE_EXECUTIU_LOCAL", "M08298", [carrec("PRESIDENT", "a"), carrec("TRESORER", "b"), carrec("VOCAL", "c")]);
    const d = dadesBuides({ organs: [o], persones: new Map([["M08298", { total: 5, afiliats: 5 }]]), activitat: new Map([["M08298", dies(-1)]]) });
    expect(clauEstat(construeixContext(d), "M08298")).toBe("NUCLI_ACTIU");
    const d2 = dadesBuides({ persones: new Map([["M08001", { total: 2, afiliats: 2 }]]) });
    d2.cataleg.estats = d2.cataleg.estats.map((e) => (e.clau === "AFILIATS" ? { ...e, actiu: false } : e));
    const ix = indexa(d2);
    expect(calculaEstat(indicadorsDe(construeixContext(d2), "M08001"), ix.estatsActius)?.clau).toBe("CONTACTES");
  });
});

describe("òrgans", () => {
  const cat = catalegPerDefecte();
  const tipus = cat.tipusOrgan.find((t) => t.clau === "COMITE_EXECUTIU_LOCAL")!;
  const tc = new Map(cat.tipusCarrec.map((t) => [t.id, t]));
  const quadre = cat.quadre.filter((q) => q.tipusOrganId === tipus.id);

  it("detecta vacants obligatòries, nombre parell i mandat", () => {
    const o = organ("COMITE_EXECUTIU_LOCAL", "M08298", [carrec("PRESIDENT", "a"), carrec("TRESORER", "b"), carrec("SECRETARI", null)], { dataEleccio: new Date("2022-09-01T00:00:00Z") });
    const av = avaluaOrgan(o, tipus, quadre, tc, AVUI);
    expect(av.vacantsObligatoris).toEqual(["Secretari/ària"]);
    expect(av.pctObligatoris).toBe(50);
    expect(av.membres).toBe(2);
    expect(av.nombreOk).toBe(false);
    expect(av.mandatCaducat).toBe(true); // 4 anys des del 9/2022
    expect(av.salut).toBe(4);
    expect(fiMandat(o, tipus)!.toISOString().slice(0, 10)).toBe("2026-09-01");
  });

  it("complet: salut 3", () => {
    const av = avaluaOrgan(comiteComplet("M08298"), tipus, quadre, tc, AVUI);
    expect(av).toMatchObject({ salut: 3, nombreOk: true, pctObligatoris: 100, reunioVencuda: false });
  });

  it("càrrecs territorials de districte: coordinador/a vacant per defecte", () => {
    const r = carrecsTerritorialsDeNivell("DISTRICTE", cat.tipusCarrec, []);
    expect(r.map((x) => x.tipus.clau)).toEqual(expect.arrayContaining(["COORDINADOR_DISTRICTE"]));
    expect(r.every((x) => x.vacant)).toBe(true);
  });
});

describe("alertes", () => {
  it("comitè: obligatoris, nombre, mandat i reunions", () => {
    const o = organ("COMITE_EXECUTIU_LOCAL", "M08298", [carrec("PRESIDENT", "a"), carrec("VOCAL", "b")], { dataEleccio: new Date("2022-11-01T00:00:00Z"), ultimaReunio: dies(-60) });
    const al = calculaAlertes(construeixContext(dadesBuides({ organs: [o] })));
    const regles = al.filter((a) => a.objecte.id === o.id).map((a) => a.regla).sort();
    expect(regles).toEqual(["COMITE_NOMBRE_MEMBRES", "MANDAT_CADUCAT", "ORGAN_CARRECS_OBLIGATORIS", "ORGAN_SENSE_REUNIO"]);
    const mandat = al.find((a) => a.regla === "MANDAT_CADUCAT")!;
    expect(mandat.severitat).toBe("AVIS"); // acaba d'aquí a menys de 90 dies (1/11/2026)
    expect(al.find((a) => a.regla === "ORGAN_CARRECS_OBLIGATORIS")!.severitat).toBe("CRITICA");
  });

  it("afiliats sense agrupació, prioritari sense cap, representant general (desactivada la de vegueria)", () => {
    const d = dadesBuides({
      persones: new Map([["M08298", { total: 6, afiliats: 6 }]]),
      implantacions: new Map([["M17147", { ambitId: "M17147", estatManualClau: null, motiuManual: null, estatClau: null, prioritat: "ALTA", etiquetes: [], cobertPerAmbitId: null, responsableUserId: null, revisio: 1, updatedAt: null }]]),
    });
    const al = calculaAlertes(construeixContext(d));
    expect(al.some((a) => a.regla === "AFILIATS_SENSE_AGRUPACIO" && a.ambitId === "M08298")).toBe(true);
    const p = al.find((a) => a.regla === "PRIORITARI_SENSE_CAP")!;
    expect(p).toMatchObject({ ambitId: "M17147", severitat: "CRITICA", dataLimit: "2027-04-14" });
    expect(al.some((a) => a.regla === "VEGUERIA_SENSE_PRESIDENT")).toBe(false);
    // A l'octubre del 2026 encara no és la finestra del representant general
    expect(al.some((a) => a.regla === "REPRESENTANT_GENERAL")).toBe(false);
    const prop = calculaAlertes(construeixContext({ ...d, avui: new Date("2027-03-20T00:00:00Z") }));
    expect(prop.some((a) => a.regla === "REPRESENTANT_GENERAL")).toBe(true);
  });

  it("comarca sense comitè comarcal i comitè comarcal sense representant local", () => {
    const local = comiteComplet("M08298", "vic");
    const d1 = dadesBuides({ organs: [local] });
    const a1 = calculaAlertes(construeixContext(d1));
    expect(a1.some((a) => a.regla === "DEMARCACIO_SENSE_COMITE" && a.ambitId === "D24")).toBe(true);
    const comarcal = organ("COMITE_EXECUTIU_COMARCAL", "D24", [carrec("PRESIDENT", "x1"), carrec("SECRETARI", "x2"), carrec("VOCAL", "x3")]);
    const a2 = calculaAlertes(construeixContext(dadesBuides({ organs: [local, comarcal] })));
    expect(a2.some((a) => a.regla === "DEMARCACIO_SENSE_COMITE" && a.ambitId === "D24")).toBe(false);
    expect(a2.some((a) => a.regla === "COMARCAL_SENSE_REPRESENTANT_LOCAL" && a.objecte.id === local.id)).toBe(true);
    const comarcal2 = organ("COMITE_EXECUTIU_COMARCAL", "D24", [carrec("PRESIDENT", "vic-p1"), carrec("SECRETARI", "x2"), carrec("VOCAL", "x3")]);
    const a3 = calculaAlertes(construeixContext(dadesBuides({ organs: [local, comarcal2] })));
    expect(a3.some((a) => a.regla === "COMARCAL_SENSE_REPRESENTANT_LOCAL")).toBe(false);
  });

  it("agrupació de municipis amb més d'un municipi > 1.000 hab. (art. 25)", () => {
    const o = organ("COMITE_EXECUTIU_LOCAL", "M08298", [carrec("PRESIDENT", "a"), carrec("SECRETARI", "b"), carrec("VOCAL", "c")], { ambitsCoberts: ["M08298", "M08100"] });
    const al = calculaAlertes(construeixContext(dadesBuides({ organs: [o] })));
    expect(al.some((a) => a.regla === "AGRUPACIO_MUNICIPIS_MIDA")).toBe(true);
  });

  it("candidatures: incompleta, paritat, militància, duplicats, primàries, pendent d'aprovació", () => {
    const tarragona = candidatura("M43148", 10, { primaries: null, estatClau: "PROPOSADA_JUNTA_LOCAL" });
    tarragona.candidats[1].sexe = "D"; // trenca la cremallera
    const reus = candidatura("M43123", 2);
    reus.candidats[1].personaId = tarragona.candidats[2].personaId; // la mateixa persona a dues llistes
    const d = dadesBuides({
      avui: new Date("2027-03-01T00:00:00Z"),
      candidatures: [tarragona, reus],
      personesInfo: new Map([
        [tarragona.candidats[0].personaId, { id: tarragona.candidats[0].personaId, ambitId: null, afiliat: true, dataAfiliacio: new Date("2027-01-01T00:00:00Z"), quotaAlDia: true, baixa: null }],
        [tarragona.candidats[3].personaId, { id: tarragona.candidats[3].personaId, ambitId: null, afiliat: false, dataAfiliacio: null, quotaAlDia: null, baixa: null }],
      ]),
    });
    const al = calculaAlertes(construeixContext(d));
    const r = (k: string) => al.filter((a) => a.regla === k);
    expect(r("LLISTA_INCOMPLETA").find((a) => a.ambitId === "M43148")?.severitat).toBe("AVIS"); // 44 dies
    expect(r("LLISTA_PARITAT").map((a) => a.ambitId)).toContain("M43148");
    expect(r("CANDIDAT_MILITANCIA")).toHaveLength(2);
    expect(r("CANDIDAT_DUPLICAT")).toHaveLength(1);
    expect(r("PRIMARIES_RECORDATORI").map((a) => a.ambitId).sort()).toEqual(["M43123", "M43148"]);
    expect(r("LLISTA_PENDENT_APROVACIO").map((a) => a.ambitId)).toEqual(["M43148"]);
    const critic = calculaAlertes(construeixContext({ ...d, avui: new Date("2027-04-01T00:00:00Z") }));
    expect(critic.find((a) => a.regla === "LLISTA_INCOMPLETA" && a.ambitId === "M43148")?.severitat).toBe("CRITICA");
  });

  it("càrrecs electes: límit de mandats, acumulació i situació", () => {
    const d = dadesBuides({
      regidors: [
        regidor("M17147", { personaId: "so", mandatNum: 3, tipusCarrecClau: "ALCALDE" }),
        regidor("M25905", { estat: "EXPULSAT" }),
        regidor("M17147", { personaId: "pp", tipusCarrecClau: "REGIDOR" }),
        regidor("M17148", { personaId: "pp", tipusCarrecClau: "REGIDOR" }),
        regidor("CAT", { personaId: "pp", tipusCarrecClau: "DIPUTAT" }),
        regidor("D31", { personaId: "pp", tipusCarrecClau: "CONSELLER_COMARCAL" }),
      ],
    });
    const al = calculaAlertes(construeixContext(d));
    expect(al.find((a) => a.regla === "LIMIT_MANDATS")?.severitat).toBe("INFO");
    expect(al.some((a) => a.regla === "REGIDOR_SITUACIO")).toBe(true);
    expect(al.filter((a) => a.regla === "MULTIPLES_CARRECS_ELECTES").map((a) => a.objecte.id)).toEqual(["pp"]);
  });

  it("activitat, retrocés, objectius i qualitat", () => {
    const d = dadesBuides({
      persones: new Map([["M08298", { total: 4, afiliats: 4 }]]),
      activitat: new Map([["M08298", dies(-200)]]),
      estatAnterior: new Map([["M08298", "AGRUPACIO"]]),
      objectius: [{ id: "ob1", ambitId: "M08298", eleccioId: null, tipus: "CAP_DE_LLISTA", valorObjectiu: 1, dataLimit: dies(-1), assolitAt: null }],
      qualitat: { personesSenseAmbit: 2, jovesSenseIne: 5 },
    });
    const al = calculaAlertes(construeixContext(d));
    expect(al.find((a) => a.regla === "SENSE_ACTIVITAT")?.severitat).toBe("AVIS");
    expect(al.some((a) => a.regla === "ESTAT_RETROCEDIT")).toBe(true);
    expect(al.some((a) => a.regla === "OBJECTIU_VENCUT")).toBe(true);
    expect(al.filter((a) => a.regla === "QUALITAT_DADES")).toHaveLength(2);
  });

  it("les regles desactivades no generen alertes; la gestió amaga descartades i ajornades", () => {
    const d = dadesBuides({ persones: new Map([["M08298", { total: 6, afiliats: 6 }]]) });
    d.cataleg.regles = d.cataleg.regles.map((r) => (r.clau === "AFILIATS_SENSE_AGRUPACIO" ? { ...r, activa: false } : r));
    expect(calculaAlertes(construeixContext(d)).some((a) => a.regla === "AFILIATS_SENSE_AGRUPACIO")).toBe(false);
    const al = calculaAlertes(construeixContext(dadesBuides({ persones: new Map([["M08298", { total: 6, afiliats: 6 }], ["M17147", { total: 6, afiliats: 6 }]]) })));
    const [a, b] = al.filter((x) => x.regla === "AFILIATS_SENSE_AGRUPACIO");
    const g = aplicaGestio(al, [
      { clau: a.clau, estat: "DESCARTADA", assignadaA: null, ajornadaFins: null, motiu: "no" },
      { clau: b.clau, estat: "AJORNADA", assignadaA: null, ajornadaFins: dies(7), motiu: "després" },
    ], AVUI);
    expect(g.some((x) => x.clau === a.clau || x.clau === b.clau)).toBe(false);
    expect(aplicaGestio(al, [{ clau: b.clau, estat: "AJORNADA", assignadaA: null, ajornadaFins: dies(-1), motiu: null }], AVUI).some((x) => x.clau === b.clau)).toBe(true);
    expect(alertesPerAmbit(al).get("M08298")?.n).toBe(2); // + sense activitat
  });
});

describe("agregats, KPI, mapa i taula", () => {
  const d = dadesBuides({
    organs: [comiteComplet("M08298"), comiteComplet("M08019-B07")],
    candidatures: [candidatura("M17147", 17), candidatura("M08298", 3)],
    regidors: [regidor("M17147", { tipusCarrecClau: "ALCALDE", govern: true }), regidor("M17147")],
    joves: new Map([["M08298", 2], ["M17147", 7]]),
    resultats: new Map([["M17147", { ambitId: "M17147", vots: 1401, percentatge: 30.8, regidors: 6 }]]),
  });
  const ctx = construeixContext(d);
  const alertes = calculaAlertes(ctx);

  it("KPI", () => {
    const k = calculaKpi(ctx, opcions(alertes));
    expect(k.municipis).toBe(947);
    expect(k.ambCapDeLlista).toBe(2);
    expect(k.regidors).toBe(2);
    expect(k.alcaldies).toBe(1);
    expect(k.llistesCompletes).toBe(1);
    expect(k.agrupacionsConstituides).toBe(1);
    expect(k.militantsJoves).toBe(9);
    expect(k.eleccio?.data).toBe("2027-05-23");
    expect(k.candidatsNecessaris).toBe(17 + regidorsPerPoblacio(ctx.ambits.get("M08298")!.poblacio));
    expect(k.pctPoblacioCoberta).toBeGreaterThan(0);
  });

  it("agregats per comarca, vegueria, demarcació i districte", () => {
    const com = agregats(ctx, "comarca", opcions(alertes));
    expect(com).toHaveLength(43);
    const osona = com.find((c) => c.codi === "24")!;
    expect(osona.agrupacions).toBe(1);
    expect(osona.ambCapDeLlista).toBe(1);
    expect(agregats(ctx, "vegueria", opcions(alertes))).toHaveLength(9);
    const dem = agregats(ctx, "demarcacio", opcions(alertes));
    expect(dem).toHaveLength(44);
    expect(dem.find((x) => x.codi === "BCN")!.unitats).toBe(1);
    const dis = agregats(ctx, "districte", opcions(alertes));
    expect(dis).toHaveLength(10);
    expect(dis.find((x) => x.codi === "02")!.agrupacions).toBe(1); // barri 07 és a l'Eixample
    expect(agregatDeAmbit(ctx, "M08019-D02", opcions(alertes))!.unitats).toBeGreaterThan(3);
  });

  it("fila del mapa: 21 columnes i emmascarament", () => {
    const files = filesMapa(ctx, opcions(alertes, PERM_BASIC));
    expect(files).toHaveLength(947 + 10 + 73);
    expect(files[0]).toHaveLength(ATLES_MAPA_COLUMNES.length);
    const ripoll = files.find((f) => f[0] === "17147")!;
    expect(ripoll[10]).toBe(2); // regidors
    expect(ripoll[11]).toBe(2); // alcaldia
    expect(ripoll[12]).toBe(7); // joves (≥ llindar)
    expect(ripoll[19]).toBe(308); // 30,8 % ×10
    const vic = files.find((f) => f[0] === "08298")!;
    expect(vic[12]).toBe(-2); // 2 joves < 3 → emmascarat
    expect(filesMapa(ctx, opcions(alertes, PERM_TOT)).find((f) => f[0] === "08298")![12]).toBe(2);
    expect(files.find((f) => f[0] === "08019-B07")![8]).toBe(3); // comitè de barri complet
  });

  it("fora d'abast: gris i sense dades", () => {
    const arbre = construeixArbre(ambitsOficials());
    const abast = calculaAbast(arbre, [{ ambitId: "D24", edicio: true }]);
    const files = filesMapa(ctx, { perm: PERM_TOT, abast, alertes });
    expect(files.find((f) => f[0] === "17147")![20]).toBe(1);
    expect(files.find((f) => f[0] === "17147")![10]).toBe(0);
    expect(files.find((f) => f[0] === "08298")![20]).toBe(0);
    const t = filesTaula(ctx, ["M17147", "M08298"], { perm: PERM_TOT, abast, alertes });
    expect(t[0].fora).toBe(true);
    expect(t[0].estat).toBeNull();
    expect(t[1].organ?.salut).toBe(3);
  });

  it("taula: caps de llista minimitzats segons permís", () => {
    const persones = new Map([["M17147-k1", { id: "M17147-k1", nom: "Sílvia", cognoms: "Orriols", sexe: "D" }]]);
    const amb = filesTaula(ctx, ["M17147"], { ...opcions(alertes, PERM_TOT), persones })[0];
    expect(amb.capDeLlista?.nom).toBe("Sílvia Orriols");
    const sense = filesTaula(ctx, ["M17147"], { ...opcions(alertes, PERM_BASIC), persones })[0];
    expect(sense.capDeLlista).toEqual({ id: "M17147-k1", nom: null, sexe: null });
  });

  it("objectius: progrés unitari i agregat", () => {
    const p = progresObjectiu(ctx, { id: "o", ambitId: "D24", eleccioId: null, tipus: "CAP_DE_LLISTA", valorObjectiu: 4, dataLimit: dies(30), assolitAt: null });
    expect(p).toMatchObject({ actual: 1, objectiu: 4, pct: 25, assolit: false, vencut: false, diesRestants: 30 });
    expect(progresObjectiu(ctx, { id: "o2", ambitId: "M17147", eleccioId: null, tipus: "PERCENTATGE_VOT", valorObjectiu: 30, dataLimit: null, assolitAt: null }).assolit).toBe(true);
  });
});

describe("radar d'oportunitat i privacitat", () => {
  it("puntuació 0-100 amb factors i veïns", () => {
    const r = calculaRadar(
      [
        { ambitId: "A", poblacio: 50000, pctVot: 10, estatOrdre: 0, militancia: 20, c: [0, 0] },
        { ambitId: "B", poblacio: 500, pctVot: null, estatOrdre: 0, militancia: 0, c: [500, 500] },
        { ambitId: "F", poblacio: 30000, pctVot: 20, estatOrdre: 8, militancia: 100, c: [10, 10] },
      ],
      { pesos: { poblacio: 0.2, vot: 0.3, veins: 0.2, militancia: 0.2, presencia: 0.1 }, radiKm: 15, kmPerUnitat: 0.132, ordreMax: 8 }
    );
    const a = r.find((x) => x.ambitId === "A")!;
    const b = r.find((x) => x.ambitId === "B")!;
    expect(a.veinsForts).toBe(1);
    expect(b.veinsForts).toBe(0);
    expect(a.puntuacio).toBeGreaterThan(b.puntuacio);
    for (const x of r) {
      expect(x.puntuacio).toBeGreaterThanOrEqual(0);
      expect(x.puntuacio).toBeLessThanOrEqual(100);
    }
  });

  it("comptadors i noms", () => {
    expect(comptador(2, 3, PERM_BASIC)).toBe("<3");
    expect(comptador(0, 3, PERM_BASIC)).toBe(0);
    expect(comptador(2, 3, PERM_TOT)).toBe(2);
    expect(personaRef({ id: "x", nom: "Joan", cognoms: "Soler", sexe: "H" }, "ORGAN", { ...PERM_BASIC, organs: "VIEW" })).toEqual({ id: "x", nom: "Joan Soler", sexe: null });
    expect(personaRef({ id: "x", nom: "Joan", visibilitat: "PUBLICA" }, "PERSONA", PERM_BASIC)?.nom).toBe("Joan");
    expect(personaRef({ id: "x", nom: "Joan", anonimitzada: true }, "PERSONA", PERM_TOT)?.nom).toBe("Persona eliminada");
    expect(dadesAnonimitzacio()).toMatchObject({ telefon: null, email: null, anonimitzada: true });
  });
});
