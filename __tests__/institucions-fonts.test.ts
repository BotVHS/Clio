/**
 * Parsers i mapejos de les fonts d'Institucions amb fixtures REALS capturades
 * el 2026-10 (__tests__/fixtures/institucions/).
 */
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { mapejaPscp, mapejaRpc, mapejaRaisc, mapejaConveni, mapejaPressupost, esPscpImportable, divideix } from "@/lib/diputacions/mapeig";
import { num, data, soqlText, urlConsulta } from "@/lib/diputacions/socrata";
import { parseRetribucions, parseImport } from "@/lib/diputacions/retribucions-scraper";
import { parseDibaSessions, parsePrimefacesFiles, fragmentPartial, infoPrimefaces, parseTaulerLlistat, anuncisActa, pdfAnunci, parseDataText, tipusDocument } from "@/lib/diputacions/actes-scraper";
import { mapejaAgenda, parseDataInici, inferPersona } from "@/lib/diputacions/agenda-barcelona";
import { CATALEG, DIPUTACIONS, fontsHtml } from "@/lib/diputacions/cataleg";

const F = path.join(__dirname, "fixtures", "institucions");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = <T = Array<Record<string, any>>>(f: string): T => JSON.parse(fs.readFileSync(path.join(F, f), "utf-8"));
const html = (f: string) => fs.readFileSync(path.join(F, f), "utf-8");

describe("Socrata: conversions", () => {
  it("números en format català i anglès", () => {
    expect(num("403500,00")).toBe(403500);
    expect(num("1.234,56")).toBe(1234.56);
    expect(num("97687.21")).toBe(97687.21);
    expect(num("")).toBeNull();
    expect(num("-")).toBeNull();
  });
  it("dates floating_timestamp en UTC i descarta anys absurds", () => {
    expect(data("2022-03-15T00:00:00.000")?.toISOString()).toBe("2022-03-15T00:00:00.000Z");
    expect(data("9202-06-15T00:00:00.000")).toBeNull();
  });
  it("escapa literals SoQL i construeix la URL", () => {
    expect(soqlText("Consell d'Aran")).toBe("'Consell d''Aran'");
    const u = new URL(urlConsulta("ybgg-dgi6", { where: "codi_ine10 = '8001760009'", q: "x", limit: 10, offset: 20 }));
    expect(u.pathname).toBe("/resource/ybgg-dgi6.json");
    expect(u.searchParams.get("$where")).toBe("codi_ine10 = '8001760009'");
    expect(u.searchParams.get("$q")).toBe("x");
    expect(u.searchParams.get("$offset")).toBe("20");
  });
});

describe("Contractació (PSCP + RPC)", () => {
  it("mapeja publicacions PSCP reals", () => {
    const rows = json("pscp-girona.json");
    const m = rows.filter(esPscpImportable).flatMap(mapejaPscp);
    expect(m.length).toBe(5);
    const primer = m[0];
    expect(primer.font).toBe("PSCP");
    expect(primer.adjudicatari).toBe("IB2 Seguretat Catalunya SL");
    expect(primer.nifAdjudicatari).toBe("B17631698");
    expect(primer.importAdjudicacio).toBeCloseTo(118201.52);
    expect(primer.importSenseIva).toBeCloseTo(97687.21);
    expect(primer.procediment).toBe("Obert");
    expect(primer.estat).toBe("Execució");
    expect(primer.url).toMatch(/^https:\/\/contractaciopublica\.cat\//);
    expect(primer.dataAdjudicacio?.toISOString().slice(0, 10)).toBe("2022-03-15");
    expect(new Set(m.map((x) => x.externalId)).size).toBe(m.length);
    // Sense els camps url_json pesats
    expect(primer.raw.codi_expedient).toBe("2021/8591");
  });
  it("divideix publicacions amb diversos adjudicataris («||»)", () => {
    const r = {
      codi_organ: "1", codi_expedient: "E1", numero_lot: "1", objecte_contracte: "Subministrament d'aigua",
      denominacio_adjudicatari: "Proveïments d'Aigua, SA (Lot 1A)||Proveïments d'Aigua, SA (Lot 1B)",
      import_adjudicacio_amb_iva: "107476.44||216385.83", identificacio_adjudicatari: "A17063579||A17063579", fase_publicacio: "Adjudicació",
    };
    const m = mapejaPscp(r);
    expect(m).toHaveLength(2);
    expect(m[0].adjudicatari).toBe("Proveïments d'Aigua, SA");
    expect(m[1].importAdjudicacio).toBeCloseTo(216385.83);
    expect(m[1].lot).toBe("1 · 1B");
    expect(m[0].externalId).not.toBe(m[1].externalId);
    expect(divideix("a||b|| c")).toEqual(["a", "b", "c"]);
  });
  it("descarta les publicacions agregades de menors", () => {
    expect(esPscpImportable({ es_agregada: "SÍ", codi_expedient: "x" })).toBe(false);
    expect(esPscpImportable({ es_agregada: "NO", codi_expedient: "x" })).toBe(true);
  });
  it("mapeja contractes del RPC (menors)", () => {
    const m = json("rpc-girona.json").map(mapejaRpc);
    expect(m[0].font).toBe("RPC");
    expect(m[0].estat).toBe("menor");
    expect(m[0].importAdjudicacio).toBe(11800);
    expect(m[0].procediment).toBe("Menor");
    expect(m[0].tipusContracte).not.toMatch(/^\d/);
    expect(m.find((x) => x.estat === "adjudicació")?.adjudicatari).toBe("Girona Futbol Club SAD");
  });
});

describe("Subvencions, convenis, pressupost", () => {
  it("mapeja concessions del RAISC i amaga beneficiaris no publicables", () => {
    const m = json("raisc-girona.json").map(mapejaRaisc);
    expect(m[0].beneficiari).toBe("FUNDACIO NOIMA");
    expect(m[0].import).toBe(100000);
    expect(m[0].externalId).toBe("DPGIR-26-423-1 [20261002]-1");
    expect(m[0].organ).toBe("Diputació de Girona");
    expect(m[0].any).toBeGreaterThan(2020);
    const raw = json("raisc-girona.json")[0];
    expect(mapejaRaisc({ ...raw, ra_social_del_beneficiari: "Benef. no publicable" }).beneficiari).toBeNull();
  });
  it("mapeja convenis", () => {
    const m = json("convenis-barcelona.json").map(mapejaConveni);
    const c = m.find((x) => x.externalId === "2026/11/0188")!;
    expect(c.aportacio).toBeCloseTo(656784.15);
    expect(c.vigent).toBe(true);
    expect(c.signants).toContain("Diputació de Barcelona");
    expect(c.pdfUrl).toMatch(/\.pdf$/);
  });
  it("mapeja pressupost aprovat i liquidació (nivells i claus úniques)", () => {
    const noNul = <T,>(x: T | null): x is T => x !== null;
    const ap = json("pressupost-girona-2026.json").map((r) => mapejaPressupost(r, "APROVAT")).filter(noNul);
    expect(ap.length).toBeGreaterThan(0);
    expect(ap.every((p) => p.anyExercici === 2026)).toBe(true);
    expect(new Set(ap.map((p) => p.clau)).size).toBe(ap.length);
    const liq = json("liquidacio-girona-2024.json").map((r) => mapejaPressupost(r, "LIQUIDAT")).filter(noNul);
    expect(liq[0].fase).toBe("LIQUIDAT");
    expect(liq[0].importPrevist).not.toBeNull();
    expect(["economica", "funcional"]).toContain(liq[0].classificacioTipus);
  });
});

describe("Retribucions (HTML real)", () => {
  it("parseja imports catalans, també amb errades de la font", () => {
    expect(parseImport("93.810,42 €")).toBeCloseTo(93810.42);
    expect(parseImport("76.476.49 €")).toBeCloseTo(76476.49);
    expect(parseImport("75.500 €")).toBe(75500);
    expect(parseImport("No aplica")).toBeNull();
  });
  it("Girona: capçalera després d'una fila de títol i Nom + Cognoms", () => {
    const r = parseRetribucions(html("retribucions-girona.html"), "https://seu-e.cat/x");
    expect(r.length).toBeGreaterThan(20);
    const pres = r.find((x) => x.nom === "Miquel Noguer Planas")!;
    expect(pres.carrec).toBe("President");
    expect(pres.importAnualBrut).toBeCloseTo(91526.82);
    expect(r.some((x) => x.nom === "Nom")).toBe(false);
  });
  it("Tarragona: grup polític i dedicació", () => {
    const r = parseRetribucions(html("retribucions-tarragona.html"), "https://seu-e.cat/x");
    const p = r.find((x) => x.nom.startsWith("Noemí Llauradó"))!;
    expect(p.grupPolitic).toBe("ERC");
    expect(p.importAnualBrut).toBeCloseTo(93810.42);
    expect(p.dedicacioPct).toBe(100);
  });
  it("Lleida: dedicació a partir del títol de la taula", () => {
    const r = parseRetribucions(html("retribucions-lleida.html"), "https://seu-e.cat/x");
    expect(r.find((x) => x.nom === "Joan Talarn Gilabert")?.regimDedicacio).toBe("exclusiva");
    const parcial = r.find((x) => x.nom === "Jaume Ars Bosch")!;
    expect(parcial.dedicacioPct).toBe(75);
    expect(parcial.importAnualBrut).toBeCloseTo(57357.36);
  });
  it("Barcelona: codis retributius mensuals × 14 i % de dedicació parcial", () => {
    const r = parseRetribucions(html("retribucions-barcelona.html"), "https://www.diba.cat/ca/web/ladiputacio/retribucions-electes");
    const pres = r.find((x) => x.nom === "Lluïsa Moret Sabidó")!;
    expect(pres.importAnualBrut).toBeCloseTo(8472.9 * 14);
    expect(pres.notes).toMatch(/× 14/);
    const parcial = r.find((x) => x.nom === "Antoni Vélez i Barajas")!;
    expect(parcial.dedicacioPct).toBe(51);
    expect(parcial.importAnualBrut).toBeCloseTo(3446.57 * 14);
    expect(r.length).toBeGreaterThan(40);
  });
});

describe("Actes (HTML real)", () => {
  it("dates de títols", () => {
    expect(parseDataText("Acta del Ple celebrat el dia 26-06-2026")?.toISOString().slice(0, 10)).toBe("2026-06-26");
    expect(parseDataText("Acta del ple ordinari d'abril de 2018")?.toISOString().slice(0, 10)).toBe("2018-04-01");
    expect(parseDataText("18 de desembre", 2025)?.toISOString().slice(0, 10)).toBe("2025-12-18");
    expect(tipusDocument("Ordre del dia de la Sessió ordinària del Ple de juny de 2026")).toBe("ORDRE_DIA");
    expect(tipusDocument("Acta del Ple ordinari de juny de 2026")).toBe("ACTA");
  });
  it("Barcelona: sessions del Ple amb acta i ordre del dia (sense videoactes)", () => {
    const r = parseDibaSessions(html("actes-barcelona-2025.html"), "https://seuelectronica.diba.cat/ca/sessions-ple-2025", 2025);
    expect(r.length).toBeGreaterThanOrEqual(20);
    const acta = r.find((x) => x.pdfUrl.endsWith("ple251218_acta"))!;
    expect(acta.tipusDocument).toBe("ACTA");
    expect(acta.data?.toISOString().slice(0, 10)).toBe("2025-12-18");
    expect(r.some((x) => /plens\.diba\.cat/.test(x.pdfUrl))).toBe(false);
  });
  it("Girona: títols reals (no «pdf») a la pàgina i a la resposta AJAX de paginació", () => {
    const r = parsePrimefacesFiles(html("actes-girona.html"), "https://seu.ddgi.cat/web/nivell/330/s-1/x", "Ple");
    expect(r).toHaveLength(15);
    expect(r.every((x) => x.titol.toLowerCase() !== "pdf")).toBe(true);
    expect(r.find((x) => x.titol === "Acta del Ple ordinari de juliol de 2026")?.data?.toISOString().slice(0, 7)).toBe("2026-07");
    const ajax = parsePrimefacesFiles(fragmentPartial(html("actes-girona-ajax.xml"), "formDocumentacio:documentFiltratList"), "https://seu.ddgi.cat/", "Ple");
    expect(ajax.length).toBe(8);
    expect(ajax[0].data?.getUTCFullYear()).toBe(2018);
  });
  it("Girona: llegeix ViewState i nombre de files del giny PrimeFaces", () => {
    const info = infoPrimefaces(
      '<input type="hidden" name="javax.faces.ViewState" id="j_id__v_0:javax.faces.ViewState:1" value="ABC" />' +
        'PrimeFaces.cw("DataTable","w",{id:"formDocumentacio:documentFiltratList",paginator:{id:[],rows:15,rowCount:233,page:0}})'
    );
    expect(info).toMatchObject({ viewState: "ABC", rowCount: 233, rows: 15, tableId: "formDocumentacio:documentFiltratList", formId: "formDocumentacio" });
  });
  it("Tarragona: anuncis d'actes del tauler i PDF de l'anunci", () => {
    const { anuncis, plantillaPagina } = parseTaulerLlistat(html("tauler-tarragona.html"), "https://seuelectronica.dipta.cat/tauler-d-anuncis");
    expect(anuncis.length).toBe(20);
    const actes = anuncisActa(anuncis);
    expect(actes.length).toBeGreaterThanOrEqual(2);
    expect(actes.every((a) => /acta/i.test(a.titol))).toBe(true);
    expect(plantillaPagina).toContain("_cur={n}");
    expect(pdfAnunci(html("anunci-tarragona.html"), "https://seuelectronica.dipta.cat/x")).toMatch(/\.pdf/);
  });
});

describe("Agenda de la Diputació de Barcelona", () => {
  it("descarta dates absurdes de la font", () => {
    expect(mapejaAgenda(json<{ elements: Parameters<typeof mapejaAgenda>[0] }>("agenda-diba.json").elements)).toHaveLength(0);
    expect(parseDataInici("9202-06-15 11:00:00")).toBeNull();
  });
  it("mapeja actes normals amb persona i títol net", () => {
    const r = mapejaAgenda(json<{ elements: Parameters<typeof mapejaAgenda>[0] }>("agenda-diba-normal.json").elements);
    expect(r.length).toBe(5);
    const e = r.find((x) => x.externalId === "agendadiba431427755")!;
    expect(e.persona).toBe("Josep Pena Sant");
    expect(e.activitat).toBe("Entrevista Ràdio Rubí");
    expect(e.horaInici).toBe("09:00");
    expect(inferPersona(["Agenda"])).toBe("Diputació de Barcelona");
  });
});

describe("Catàleg", () => {
  it("4 diputacions + AMB + consells comarcals, slugs i codis únics", () => {
    expect(DIPUTACIONS).toHaveLength(4);
    expect(CATALEG.length).toBe(48);
    expect(new Set(CATALEG.map((c) => c.slug)).size).toBe(CATALEG.length);
    expect(new Set(CATALEG.map((c) => c.codiEns)).size).toBe(CATALEG.length);
    expect(CATALEG.find((c) => c.slug === "amb")?.tipus).toBe("AREA_METROPOLITANA");
  });
  it("fonts HTML: catàleg i sobreescriptura", () => {
    expect(fontsHtml("barcelona").agendaDiba).toBe(true);
    expect(fontsHtml("cc-bages").actes).toBeUndefined();
    expect(fontsHtml("girona", { retribucions: ["https://x"] }).retribucions).toEqual(["https://x"]);
  });
});

describe("Actes: dates amb «març» i URL de la Diba", () => {
  it("reconeix el mes de març (ç) i dates a la URL", async () => {
    const { parseDataText: p, dataDeUrlDiba } = await import("@/lib/diputacions/actes-scraper");
    expect(p("25 març", 2021)?.toISOString().slice(0, 10)).toBe("2021-03-25");
    expect(p("Acta del ple ordinari de març de 2026")?.toISOString().slice(0, 10)).toBe("2026-03-01");
    expect(dataDeUrlDiba("https://seuelectronica.diba.cat/documents/d/seu-electronica/ple251218_acta")?.toISOString().slice(0, 10)).toBe("2025-12-18");
    expect(dataDeUrlDiba("https://x/260326-pdf")?.toISOString().slice(0, 10)).toBe("2026-03-26");
  });
});
