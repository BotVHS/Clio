import { describe, it, expect } from "vitest";
import {
  combinaComposicio,
  detectaSeparador,
  esGrupPropi,
  exempleJson,
  legislaturaRomana,
  normalitzaCapcalera,
  normalitzaColor,
  normalitzaData,
  normalitzaLegislatura,
  parseComposicio,
  parseComposicioCsv,
  parseComposicioJson,
  parseCsv,
  plantillaDiputatsCsv,
  plantillaGrupsCsv,
} from "@/lib/parlament-composicio";

const JSON_V1 = {
  versio: 1,
  legislatura: 15,
  font: "parlament.cat",
  generatAt: "2026-10-05T12:00:00Z",
  grups: [
    {
      codi: 31,
      nom: "Grup Parlamentari d'Aliança Catalana",
      sigles: "AC",
      color: "1E3A8A",
      tipus: "GRUP",
      grupPareCodi: null,
      nDiputats: 2,
      carrecs: [{ carrec: "Portaveu", diputatCodi: 1602, nom: "Sílvia Orriols Serra" }],
      dataConstitucio: "10/06/2024",
      desconeguda: "s'ignora",
    },
    { codi: "40", nom: "Grup Mixt", tipus: "mixt" },
    { codi: "41", nom: "Subgrup X", grupPareCodi: "40" },
  ],
  diputats: [
    {
      codi: "1602",
      nom: "Sílvia",
      cognoms: "Orriols Serra",
      grupCodi: "31",
      circumscripcio: "girona",
      carrecs: [{ organ: "Comissió de Justícia", carrec: "Membre", desde: "01/07/2024", fins: null }],
      dataAlta: "2024-06-10T00:00:00Z",
      xarxes: { twitter: "https://x.com/s", instagram: "", altres: "x" },
      url: "https://www.parlament.cat/web/composicio/diputats-fitxa/index.html?p_codi=1602",
      extra: { nested: true },
    },
    { codi: 1700, nomComplet: "Joan Exemple", grupCodi: "31", dataBaixa: "31/12/2025" },
    { codi: "1800", nomComplet: "Sense Grup Fitxer", grupCodi: "99" },
  ],
};

describe("normalitzadors", () => {
  it("dates ISO i dd/mm/aaaa", () => {
    expect(normalitzaData("2024-06-10")).toBe("2024-06-10");
    expect(normalitzaData("2024-06-10T12:00:00Z")).toBe("2024-06-10");
    expect(normalitzaData("10/06/2024")).toBe("2024-06-10");
    expect(normalitzaData("1-6-2024")).toBe("2024-06-01");
    expect(normalitzaData("10.06.24")).toBe("2024-06-10");
    expect(normalitzaData("")).toBeNull();
    expect(normalitzaData(null)).toBeNull();
    expect(normalitzaData("31/02/2024")).toBe(false);
    expect(normalitzaData("ahir")).toBe(false);
  });

  it("legislatura àrab i romana", () => {
    expect(normalitzaLegislatura(15)).toBe("15");
    expect(normalitzaLegislatura("XV")).toBe("15");
    expect(normalitzaLegislatura("XIV legislatura")).toBe("14");
    expect(normalitzaLegislatura("")).toBeNull();
    expect(legislaturaRomana("15")).toBe("XV");
    expect(legislaturaRomana("14")).toBe("XIV");
  });

  it("colors", () => {
    expect(normalitzaColor("#ABC")).toBe("#aabbcc");
    expect(normalitzaColor("1e3a8a")).toBe("#1e3a8a");
    expect(normalitzaColor("blau")).toBeNull();
  });

  it("capçaleres insensibles a majúscules, accents i camelCase", () => {
    expect(normalitzaCapcalera("Circumscripció")).toBe("circumscripcio");
    expect(normalitzaCapcalera(" Nom complet ")).toBe("nom_complet");
    expect(normalitzaCapcalera("nomComplet")).toBe("nom_complet");
    expect(normalitzaCapcalera("﻿CODI")).toBe("codi");
    expect(normalitzaCapcalera("Càrrec grup")).toBe("carrec_grup");
  });
});

describe("JSON v1", () => {
  const r = parseComposicioJson(JSON.stringify(JSON_V1));

  it("llegeix grups i diputats amb codis numèrics", () => {
    expect(r.errors).toEqual([]);
    expect(r.formats).toEqual(["json"]);
    expect(r.legislatura).toBe("15");
    expect(r.font).toBe("parlament.cat");
    expect(r.grups.map((g) => g.codi)).toEqual(["31", "40", "41"]);
    expect(r.diputats.map((d) => d.codi)).toEqual(["1602", "1700", "1800"]);
  });

  it("normalitza els camps del grup", () => {
    const ac = r.grups[0];
    expect(ac.color).toBe("#1e3a8a");
    expect(ac.dataConstitucio).toBe("2024-06-10");
    expect(ac.carrecs).toEqual([{ carrec: "Portaveu", diputatCodi: "1602", nom: "Sílvia Orriols Serra" }]);
    expect(ac).not.toHaveProperty("desconeguda");
    expect(r.grups[1].tipus).toBe("MIXT");
    expect(r.grups[2].tipus).toBe("SUBGRUP");
    expect(r.grups[2].grupPareCodi).toBe("40");
  });

  it("normalitza els camps del diputat", () => {
    const s = r.diputats[0];
    expect(s.nomComplet).toBe("Sílvia Orriols Serra");
    expect(s.circumscripcio).toBe("Girona");
    expect(s.dataAlta).toBe("2024-06-10");
    expect(s.xarxes).toEqual({ x: "https://x.com/s" });
    expect(s.carrecs?.[0]).toEqual({ organ: "Comissió de Justícia", carrec: "Membre", desde: "2024-07-01", fins: null });
    expect(s.actiu).toBe(true);
    const j = r.diputats[1];
    expect(j.dataBaixa).toBe("2025-12-31");
    expect(j.actiu).toBe(false);
  });

  it("avisa dels grups que no són al fitxer", () => {
    expect(r.avisos.some((a) => a.includes("Grup 99"))).toBe(true);
  });

  it("descarta files sense codi o sense nom", () => {
    const x = parseComposicioJson({ versio: 1, grups: [{ nom: "Sense codi" }], diputats: [{ codi: "1" }, "no és objecte"] });
    expect(x.grups).toHaveLength(0);
    expect(x.diputats).toHaveLength(0);
    expect(x.errors).toHaveLength(3);
  });

  it("JSON il·legible o sense llistes", () => {
    expect(parseComposicioJson("{ no").errors[0]).toMatch(/JSON no vàlid/);
    expect(parseComposicioJson("[]").errors).toHaveLength(1);
    expect(parseComposicioJson({ versio: 1 }).errors[0]).toMatch(/ni «grups» ni «diputats»/);
    expect(parseComposicioJson({ versio: 1, grups: "x" }).errors).toHaveLength(1);
  });

  it("avisa de versió desconeguda i dates no vàlides", () => {
    const x = parseComposicioJson({ versio: 2, grups: [{ codi: 1, nom: "A", dataConstitucio: "demà" }], diputats: [] });
    expect(x.grups).toHaveLength(1);
    expect(x.grups[0].dataConstitucio).toBeNull();
    expect(x.avisos.some((a) => a.includes("Versió"))).toBe(true);
    expect(x.avisos.some((a) => a.includes("data no reconeguda"))).toBe(true);
  });

  it("codis repetits: l'últim guanya", () => {
    const x = parseComposicioJson({ grups: [{ codi: 1, nom: "A" }, { codi: "1", nom: "B" }], diputats: [] });
    expect(x.grups).toEqual([expect.objectContaining({ codi: "1", nom: "B" })]);
    expect(x.avisos.some((a) => a.includes("repetit"))).toBe(true);
  });

  it("l'exemple descarregable és vàlid", () => {
    const x = parseComposicio(exempleJson("15"), "exemple.json");
    expect(x.errors).toEqual([]);
    expect(x.grups).toHaveLength(1);
    expect(x.diputats).toHaveLength(1);
  });
});

describe("CSV", () => {
  it("parser amb cometes, separadors i salts de línia a dins", () => {
    const rows = parseCsv('a;b;c\r\n"x;1";"di ""cometes""";"línia\nnova"\r\n\r\n4;5;6');
    expect(rows).toEqual([
      ["a", "b", "c"],
      ["x;1", 'di "cometes"', "línia\nnova"],
      ["4", "5", "6"],
    ]);
  });

  it("autodetecta el separador", () => {
    expect(detectaSeparador("codi;nom;sigles\n1;a,b;c")).toBe(";");
    expect(detectaSeparador('codi,nom,"a;b"\n')).toBe(",");
    expect(detectaSeparador("codi\tnom")).toBe("\t");
  });

  it("diputats amb ';', BOM i accents a les capçaleres", () => {
    const csv =
      "﻿Codi;Nom;Cognoms;Nom complet;Grup codi;Grup nom;Grup sigles;Circumscripció;Data alta;Data baixa;Twitter;Columna rara\r\n" +
      '1602;Sílvia;Orriols Serra;;31;"Grup Parlamentari d\'Aliança Catalana";AC;Girona;10/06/2024;;https://x.com/s;zzz\r\n' +
      "1700;Joan;Exemple;;31;Grup Parlamentari d'Aliança Catalana;AC;Barcelona;10/06/2024;01/01/2026;;\r\n";
    const r = parseComposicioCsv(csv);
    expect(r.formats).toEqual(["csv-diputats"]);
    expect(r.errors).toEqual([]);
    expect(r.diputats).toHaveLength(2);
    expect(r.diputats[0]).toMatchObject({ codi: "1602", nomComplet: "Sílvia Orriols Serra", grupCodi: "31", circumscripcio: "Girona", dataAlta: "2024-06-10", xarxes: { x: "https://x.com/s" } });
    expect(r.diputats[1]).toMatchObject({ actiu: false, dataBaixa: "2026-01-01" });
    // El grup es dedueix de grup_codi + grup_nom
    expect(r.grups).toEqual([expect.objectContaining({ codi: "31", nom: "Grup Parlamentari d'Aliança Catalana", sigles: "AC" })]);
    expect(r.avisos.some((a) => a.includes("Columna rara"))).toBe(true);
  });

  it("diputats amb ',' i cometes", () => {
    const csv = 'codi,nom_complet,grup_codi,partit\n1,"Pérez, Anna",5,"Partit ""A"""\n2,Bernat,5,\n';
    const r = parseComposicioCsv(csv);
    expect(r.diputats.map((d) => d.nomComplet)).toEqual(["Pérez, Anna", "Bernat"]);
    expect(r.diputats[0].partit).toBe('Partit "A"');
  });

  it("grup_nom sense grup_codi crea un grup amb codi derivat", () => {
    const r = parseComposicioCsv("codi;nom_complet;grup_codi;grup_nom\n1;Anna;;Grup Mixt\n2;Pau;;Grup Mixt\n");
    expect(r.grups).toHaveLength(1);
    expect(r.grups[0].codi).toBe("nom:grup-mixt");
    expect(r.diputats.every((d) => d.grupCodi === "nom:grup-mixt")).toBe(true);
  });

  it("diputat sense grup: avís", () => {
    const r = parseComposicioCsv("codi;nom_complet;grup_codi\n1;Anna;\n");
    expect(r.diputats[0].grupCodi).toBeNull();
    expect(r.avisos.some((a) => a.includes("sense grup"))).toBe(true);
  });

  it("grups.csv (sense grup_codi ni nom_complet)", () => {
    const r = parseComposicioCsv("codi,nom,sigles,color,tipus,grup_pare_codi,n_diputats,url,data_constitucio\n31,Grup AC,AC,#1e3a8a,GRUP,,2,,10/06/2024\n40,Grup Mixt,,,Mixt,,,,\n41,Sub,,,,40,,,\n");
    expect(r.formats).toEqual(["csv-grups"]);
    expect(r.grups.map((g) => [g.codi, g.tipus])).toEqual([["31", "GRUP"], ["40", "MIXT"], ["41", "SUBGRUP"]]);
    expect(r.grups[0].nDiputats).toBe(2);
    expect(r.grups[0].dataConstitucio).toBe("2024-06-10");
  });

  it("files sense codi o nom: error de fila", () => {
    const r = parseComposicioCsv("codi;nom;sigles\n;Sense codi;X\n7;;Y\n8;Bé;Z\n");
    expect(r.grups.map((g) => g.codi)).toEqual(["8"]);
    expect(r.errors).toHaveLength(2);
    expect(r.errors[0]).toMatch(/Fila 2/);
  });

  it("sense columna codi", () => {
    expect(parseComposicioCsv("nom;sigles\nA;B\n").errors[0]).toMatch(/codi/);
    expect(parseComposicioCsv("").errors[0]).toMatch(/buit/);
  });

  it("les plantilles descarregables són vàlides", () => {
    const d = parseComposicio(plantillaDiputatsCsv(), "diputats.csv");
    expect(d.errors).toEqual([]);
    expect(d.formats).toEqual(["csv-diputats"]);
    expect(d.diputats).toHaveLength(1);
    const g = parseComposicio(plantillaGrupsCsv(), "grups.csv");
    expect(g.errors).toEqual([]);
    expect(g.formats).toEqual(["csv-grups"]);
  });

  it("combina grups.csv + diputats.csv", () => {
    const grups = parseComposicioCsv("codi;nom;sigles;color\n31;Grup AC;AC;#123456\n");
    const dips = parseComposicioCsv("codi;nom_complet;grup_codi;grup_nom\n1;Anna;31;Grup AC\n2;Pau;32;\n");
    const r = combinaComposicio([dips, grups]);
    expect(r.grups).toHaveLength(1);
    expect(r.grups[0].color).toBe("#123456");
    expect(r.diputats).toHaveLength(2);
    expect(r.avisos.filter((a) => a.includes("Grup 32"))).toHaveLength(1);
  });
});

describe("grup propi", () => {
  const ac = { nom: "Grup Parlamentari d'Aliança Catalana", sigles: "AC" };
  it("coincideix per nom, sigles o nom curt", () => {
    expect(esGrupPropi(ac, "Aliança Catalana")).toBe(true);
    expect(esGrupPropi(ac, "AC")).toBe(true);
    expect(esGrupPropi(ac, "grup parlamentari d'alianca catalana")).toBe(true);
    expect(esGrupPropi(ac, "Grup X (AC)")).toBe(true);
    expect(esGrupPropi(ac, "Junts")).toBe(false);
    expect(esGrupPropi(ac, null)).toBe(false);
    expect(esGrupPropi({ nom: "Grup Mixt", sigles: null }, "Grup Parlamentari Socialistes")).toBe(false);
  });
});
