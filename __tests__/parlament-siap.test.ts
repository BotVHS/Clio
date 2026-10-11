/**
 * SIAP del Parlament: analitzadors amb mostres reals (__tests__/fixtures/parlament-siap/)
 * i el parser d'intervencions de lib/parlament-fetch.ts amb el format antic i l'actual.
 */

import { decodeWindows1252 } from "@/lib/cp1252";
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { parseDspc, parseParliamentTable } from "@/lib/parlament-fetch";
import { localPdfPath } from "@/lib/pdf-extract";
import {
  apexCsvAction,
  apexRegionHtml,
  dataIso,
  decodeEntities,
  normalitzaTram,
  parseApexPage,
  parseCercaExpedients,
  parseCercaExpedientsCsv,
  parseDocumentUrl,
  parseExpedientApi,
  parseFitxaExpedient,
  parseProponents,
  parsePublicacio,
  parseTermini,
  parseTramitsExpedient,
  siglesOrgan,
  slugATram,
  tramASlug,
} from "@/lib/parlament-siap-core";

const FX = path.join(__dirname, "fixtures", "parlament-siap");
const llegeix = (f: string) => fs.readFileSync(path.join(FX, f), "utf-8");

describe("Intervencions (lib/parlament-fetch.ts)", () => {
  it("format actual: DSPC-P + NUM_DSPC/DSPC_PAG_* + PDF de l'API", () => {
    const items = parseParliamentTable(llegeix("intervencions-xv-nou-format.html"));
    expect(items).toHaveLength(12);
    const [a, b] = items;
    expect(a).toMatchObject({
      expedient: "280-00004/15",
      organ: "Ple del Parlament",
      data: "23/07/2026",
      intervinent: "Rull i Andreu, Josep",
      actuacio: "ordenació del debat",
      dspcNum: 110,
      dspcStartPage: 107,
      dspcEndPage: 107,
      pdfDocId: "3508751",
      pdfType: "plenary",
    });
    expect(a.pdfUrl).toBe("https://www.parlament.cat/api/siapcerca/v1/document?id_document=3508751#page=107");
    // Text DSPC en el format antic: les etiquetes desades ("DSPC 110 - 107") no canvien
    expect(a.dspc).toBe("110 - 107");
    expect(a.expedientUrl).toContain("/ext/r/pcat_portal/siap-cerca/expedient?p15_num_expedient=280-00004%2F15");
    expect(b.dspcStartPage).toBe(108);
    // Totes amb PDF i pàgines (abans del canvi es perdien)
    expect(items.every((i) => i.pdfUrl && i.dspcNum && i.dspcStartPage && i.dspcEndPage)).toBe(true);
  });

  it("format antic: DESC_DSPC «110 - 107 108» i PDF /document/dspcc/<id>.pdf", () => {
    const html = `<table id="report_table_resultats_cerca"><tbody><tr>
      <td headers="NUM_EXPEDIENT"><a href="&#x2F;ext&#x2F;r&#x2F;pcat_portal&#x2F;siap-cerca&#x2F;expedient&#x3F;p15_num_expedient&#x3D;311-00010&#x25;2F13">311-00010&#x2F;13</a></td>
      <td headers="TITOL_TRAMITACIO">Pregunta sobre l&#x27;habitatge</td>
      <td headers="ORGAN_SESSIO">Comissió de Territori</td>
      <td headers="DATA_REUNIO">12&#x2F;03&#x2F;2023</td>
      <td headers="INTERVINENT">Garcia i Puig, Anna</td>
      <td headers="ACTUACIO">pregunta</td>
      <td headers="DESC_DSPC">110 - 107 108</td>
      <td headers="DOCUMENTS"><a href="https://www.parlament.cat/document/dspcc/123456.pdf">PDF</a></td>
    </tr></tbody></table>`;
    const [i] = parseParliamentTable(html);
    expect(i).toMatchObject({
      expedient: "311-00010/13",
      dspc: "110 - 107 108",
      dspcNum: 110,
      dspcStartPage: 107,
      dspcEndPage: 108,
      pdfUrl: "https://www.parlament.cat/document/dspcc/123456.pdf",
      pdfDocId: "123456",
      pdfType: "committee",
      descripcio: "Pregunta sobre l'habitatge",
    });
  });

  it("sense diari publicat: cap PDF ni pàgines", () => {
    const html = `<table id="report_table_resultats_cerca"><tbody><tr>
      <td headers="NUM_EXPEDIENT">300-00001&#x2F;15</td><td headers="INTERVINENT">X, Y</td><td headers="DATA_REUNIO">01&#x2F;10&#x2F;2026</td>
      <td headers="DESC_DSPC"></td><td headers="NUM_DSPC"></td><td headers="DSPC_PAG_INICI"></td><td headers="DSPC_PAG_FI"></td><td headers="DOCUMENTS"></td>
    </tr></tbody></table>`;
    const [i] = parseParliamentTable(html);
    expect(i.pdfUrl).toBeUndefined();
    expect(i.dspcNum).toBeUndefined();
    expect(i.dspc).toBe("");
  });

  it("parseDspc només entén el format antic", () => {
    expect(parseDspc("110 - 107 108")).toEqual({ num: 110, startPage: 107, endPage: 108 });
    expect(parseDspc("55 - 12")).toEqual({ num: 55, startPage: 12, endPage: 12 });
    expect(parseDspc("DSPC-P 110")).toBeNull();
  });

  it("el PDF de l'API es desa amb un nom estable (sense la query)", async () => {
    expect(path.basename(await localPdfPath("https://www.parlament.cat/api/siapcerca/v1/document?id_document=3508751#page=107"))).toBe("siap-3508751.pdf");
    expect(path.basename(await localPdfPath("https://www.parlament.cat/document/dspcp/123.pdf#page=4"))).toBe("123.pdf");
  });
});

describe("SIAP — sessió APEX", () => {
  it("llegeix instància, salt, protegits i regions (amb internalRegionId i ítems)", () => {
    const p = parseApexPage(llegeix("pagina-expedient-302-00293-15.html"));
    expect(p.flowId).toBe("300");
    expect(p.stepId).toBe("15");
    expect(p.instance).toMatch(/^\d+$/);
    expect(p.salt).toMatch(/^\d{10,}$/);
    expect(p.protectedValue).toContain("/");
    expect(p.regions.map((r) => r.staticId)).toEqual(["R1587614643826148466", "R1732716361635110331"]);
    expect(p.regions[1]).toMatchObject({ regionId: "1732716361635110331", items: ["P15_NOM_FITXER_CSV"] });
    expect(p.regions[1].ajaxId).toContain("/"); // / desfet
  });

  it("extreu la regió de la resposta AJAX i l'acció d'exportació CSV", () => {
    const html = llegeix("cerca-expedients.html");
    expect(apexRegionHtml(JSON.stringify({ regions: [{ id: "resultats_cerca", html }] }), "resultats_cerca").html).toBe(html);
    expect(apexRegionHtml('{"error":"checksum"}', "x").error).toBe("checksum");
    expect(apexCsvAction(html)).toMatchObject({ action: "FLOW_EXCEL_OUTPUT_R1586465549146060938_ca" });
  });
});

describe("SIAP — cercador d'expedients", () => {
  it("HTML", () => {
    const files = parseCercaExpedients(llegeix("cerca-expedients.html"));
    expect(files).toHaveLength(25);
    expect(files[0]).toEqual({
      numTram: "317-00313/15",
      dataObertura: "2026-10-05",
      titol: "Pregunta al president de la Generalitat a respondre oralment en el Ple sobre els darrers esdeveniments polítics",
      comissio: null,
      proponents: "Ester Capella i Farré (GP ERC)",
      url: expect.stringContaining("p15_num_expedient=317-00313%2F15"),
    });
    expect(files.find((f) => f.titol.includes("d'habitatge"))).toBeDefined();
  });

  it("CSV (Windows-1252, separador ';')", () => {
    const text = decodeWindows1252(fs.readFileSync(path.join(FX, "cerca-expedients-export-cp1252.csv")));
    const files = parseCercaExpedientsCsv(text);
    expect(files).toHaveLength(20);
    expect(files[0].numTram).toBe("317-00313/15");
    expect(files[0].dataObertura).toBe("2026-10-05");
    expect(files[0].titol).toContain("polítics");
    expect(files[0].proponents).toBe("Ester Capella i Farré (GP ERC)");
  });
});

describe("SIAP — fitxa, tràmits i API JSON", () => {
  it("fitxa (dt/dd)", () => {
    const f = parseFitxaExpedient(llegeix("fitxa-314-01000-15.html"));
    expect(f).toMatchObject({
      numTram: "314-01000/15",
      tipologia: "314",
      tipologiaNom: "Pregunta per escrit al Govern",
      dataObertura: "2024-10-01",
      numEntrada: "4748",
      proponents: "María Elisa García Fuster (GP VOX)",
      situacio: "Cloenda política",
      cloenda: "Resposta",
      dataCloenda: "2025-01-15",
      procediment: "Ordinari",
      descriptors: ["salut pública"],
    });
  });

  it("tràmits amb termini de resposta i publicació al BOPC", () => {
    const t = parseTramitsExpedient(llegeix("tramits-314-01000-15.html"));
    expect(t.map((x) => x.descripcio)).toEqual([
      "Admissió a tràmit de la iniciativa",
      "Publicació de la iniciativa",
      "Admissió a tràmit de la resposta",
      "Publicació de la resposta",
    ]);
    expect(t[1]).toMatchObject({
      data: "2024-10-18",
      termini: { dies: 15, habils: true, inici: "2024-10-21", fi: "2024-11-11", ultima: false },
      publicacio: { tipus: "BOPC", numero: "64", serie: "P" },
      document: { font: "bopc", id: "422768197", pagina: 166 },
    });
  });

  it("tràmits d'un projecte de llei: DSPC (API), DOGC i BOE", () => {
    const t = parseTramitsExpedient(llegeix("tramits-200-00012-15.html"));
    expect(t).toHaveLength(18);
    const ple = t.find((x) => x.descripcio === "Aprovació en el Ple")!;
    expect(ple).toMatchObject({ organ: "Ple del Parlament", numSessio: "28", publicacio: { tipus: "DSPC-P", numero: "055" }, document: { font: "api", id: "3286128" } });
    expect(t.find((x) => x.publicacio?.tipus === "DOGC")?.publicacio?.numero).toBe("9467,1");
    expect(t.find((x) => x.publicacio?.tipus === "BOE")?.publicacio).toMatchObject({ numero: "195", pagina: 110750 });
  });

  it("pròrrogues d'esmenes (amb i sense rang de dates)", () => {
    const t = parseTramitsExpedient(llegeix("tramits-250-00700-15.html"));
    const amb = t.filter((x) => x.termini?.fi);
    expect(amb.map((x) => x.termini!.fi)).toEqual(["2025-09-09", "2025-09-16", "2025-09-18"]);
    const ultima = t.find((x) => x.observacions === "1 dia hàbil, i última");
    expect(ultima?.termini).toMatchObject({ dies: 1, fi: null, ultima: true });
  });

  it("API JSON /api/siapcerca/v1/expedient", () => {
    const e = parseExpedientApi(JSON.parse(llegeix("expedient-api-200-00012-15.json")));
    expect(e).toMatchObject({
      numTram: "200-00012/15",
      legislatura: "15",
      tipologia: "200",
      dataObertura: "2025-02-21",
      situacioCodi: "CP",
      cloendaCodi: "11",
      dataCloenda: "2025-07-23",
      procedimentCodi: "L",
      numDefinitiu: "L0007/2025",
      tipologiaFinalitzacio: "LLEI",
      proponentsBreu: "Pres. Gralitat. (Govern)",
    });
    expect(e?.titol).toBe("Projecte de llei de canvi d'adscripció comarcal i veguerial del municipi d'Aiguafreda");
    expect(e?.descriptors).toHaveLength(5);
    expect(parseExpedientApi({ errors: [{ status: "404", code: "ERROR_NO_TROBAT" }] })).toBeNull();
    expect(() => parseExpedientApi({ errors: [{ status: "400", code: "ERROR_PARAMETRE_OPCIONAL" }] })).toThrow(/ERROR_PARAMETRE_OPCIONAL/);
  });
});

describe("SIAP — utilitats", () => {
  it("terminis en text", () => {
    expect(parseTermini("15 dies hàbils (del 01/10/2026 al 21/10/2026)")).toMatchObject({ dies: 15, habils: true, inici: "2026-10-01", fi: "2026-10-21" });
    expect(parseTermini("7 dies hàbils (del 01.09.2025 al 09.09.2025)")).toMatchObject({ dies: 7, fi: "2025-09-09" });
    expect(parseTermini("10 dies naturals (del 1.2.2026 al 10.2.2026)")).toMatchObject({ habils: false, fi: "2026-02-10" });
    expect(parseTermini("")).toBeNull();
    expect(parseTermini("Retirada pel grup")).toBeNull();
  });

  it("números de tramitació i dates", () => {
    expect(normalitzaTram("250-00700%2F15")).toBe("250-00700/15");
    expect(normalitzaTram("250-700/15")).toBe("250-00700/15");
    expect(normalitzaTram("hola")).toBeNull();
    expect(tramASlug("250-00700/15")).toBe("250-00700-15");
    expect(slugATram("250-00700-15")).toBe("250-00700/15");
    expect(slugATram("../etc")).toBeNull();
    expect(dataIso("5/10/2026")).toBe("2026-10-05");
    expect(dataIso("2025-07-23T00:00:00Z")).toBe("2025-07-23");
    expect(decodeEntities("d&#x27;Aiguafreda &amp; Sant Fost")).toBe("d'Aiguafreda & Sant Fost");
  });

  it("publicacions, documents i proponents", () => {
    expect(parsePublicacio("BOPC 590 T")).toMatchObject({ tipus: "BOPC", numero: "590", serie: "T" });
    expect(parsePublicacio("Altres")?.tipus).toBe("altre");
    expect(parseDocumentUrl("https://www.parlament.cat/api/siapcerca/v1/document?id_document=3508751#page=107")).toEqual({
      url: "https://www.parlament.cat/api/siapcerca/v1/document?id_document=3508751#page=107", id: "3508751", font: "api", pagina: 107,
    });
    expect(parseProponents("Grup Parlamentari de Junts, Francesc de Dalmases i Thió (GP Junts), Jordi Fàbrega i Sabaté (GP Junts)")).toEqual([
      { nom: "Grup Parlamentari de Junts", organ: null },
      { nom: "Francesc de Dalmases i Thió", organ: "GP Junts" },
      { nom: "Jordi Fàbrega i Sabaté", organ: "GP Junts" },
    ]);
    expect(siglesOrgan("GP PSC-Units")).toBe("PSC-Units");
    expect(siglesOrgan("G Mixt")).toBe("Mixt");
  });
});
