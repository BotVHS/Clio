import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  blocsIniciativa, clauContingut, extracte, extreuCos, paragrafs, temaDeTitol, textBloc, trossosDestacats,
} from "@/components/parlament/ui/contingut/cos";

const fx = (f: string) => readFileSync(join(__dirname, "fixtures/parlament-contingut", f), "utf8");

describe("Contingut d'iniciatives (BOPC)", () => {
  it("resposta del Govern real (BOPC 595): ignora el sumari i retalla la secció", () => {
    const c = extreuCos(fx("bopc-595-resposta.txt"), "314-07552/15")!;
    expect(c.esResposta).toBe(true);
    expect(c.proponent).toBe("Jordi Munell i Garcia, del GP Junts");
    expect(c.titol).toMatch(/^Pregunta al Govern a respondre per escrit sobre la presentació d’al·legacions/);
    expect(c.paragrafs).toHaveLength(1);
    expect(c.paragrafs[0]).toMatch(/us informo que el Departament de Territori, Habitatge i Transició Ecològica ha presentat al·legacions/);
    expect(c.paragrafs[0]).toContain("Catalunya");
    expect(c.signatura).toEqual({ lloc: "Barcelona", data: "23 de setembre de 2026", signants: ["Sílvia Paneque i Sureda, consellera de Territori, Habitatge i Transició Ecològica"] });
  });

  it("resposta llarga amb capçaleres de pàgina enganxades al títol", () => {
    const c = extreuCos(fx("bopc-595-resposta.txt"), "314-07625/15")!;
    expect(c.titol).toBe("Pregunta al Govern a respondre per escrit sobre el projecte de la variant de la carretera C-63 a Riudarenes");
    expect(c.paragrafs.length).toBeGreaterThanOrEqual(4);
    expect(c.paragrafs.join(" ")).not.toMatch(/BOPC 595|fascicle/);
    expect(c.paragrafs[3]).toMatch(/^Aquests factors han reduït/);
  });

  it("moció: fórmula, encapçalament i punts d'acord", () => {
    const c = extreuCos(fx("bopc-mocio-text-presentat.txt"), "302-00293/15")!;
    expect(c.proponent).toBe("Grup Parlamentari de Junts per Catalunya");
    expect(c.introduccio).toMatch(/presenta la Moció subsegüent/);
    expect(c.encapcalament).toBe("El Parlament de Catalunya insta el Govern a:");
    expect(c.punts.map((p) => p.marca)).toEqual(["1", "2", "3", "4"]);
    expect(c.punts[1].text).toBe("Reforçar el cos d’inspectors del Departament de Territori, Habitatge i Transició Ecològica i publicar trimestralment el nombre d’inspeccions i sancions.");
    expect(c.punts[3].text).toContain("a habitatge protegit de lloguer");
    expect(c.signatura?.data).toBe("18 de setembre de 2026");
  });

  it("pregunta: les preguntes concretes surten com a punts", () => {
    const c = extreuCos(fx("bopc-pregunta-text-presentat.txt"), "314-06675/15")!;
    expect(c.proponent).toBe("Jordi Munell i Garcia, del Grup Parlamentari de Junts per Catalunya");
    expect(c.punts).toHaveLength(2);
    expect(c.punts[0]).toEqual({ marca: null, text: "Quines àrees ha identificat el Govern per a construir els 214.000 habitatges anunciats pel president de la Generalitat?" });
  });

  it("blocs: text presentat + resposta, o el tema del títol si no hi ha text", () => {
    const b = blocsIniciativa({
      numTram: "314-07552/15",
      tipologia: "314",
      titol: "Pregunta al Govern a respondre per escrit sobre la presentació d'al·legacions",
      textos: [{ tipus: "RESPOSTA_GOVERN", text: fx("bopc-595-resposta.txt"), publicacio: "BOPC 595", url: "https://www.parlament.cat/document/bopc/1.pdf", pagina: 11 }],
    });
    expect(b.map((x) => [x.tipus, x.etiqueta, x.derivat])).toEqual([
      ["pregunta", "Què es pregunta", true],
      ["resposta", "Resposta del Govern", false],
    ]);
    expect(b[0].paragrafs[0]).toBe("La presentació d'al·legacions");
    expect(b[1].font).toEqual({ label: "BOPC 595, pàg. 11", href: "https://www.parlament.cat/document/bopc/1.pdf#page=11" });
    expect(textBloc(b[1])).toContain("Barcelona, 23 de setembre de 2026");
    expect(extracte(b[1], 60)).toMatch(/…$/);
  });

  it("tipologies i tema", () => {
    expect(clauContingut("302-00293/15")).toBe("PROPOSTA");
    expect(clauContingut("320")).toBe("SOLLICITUD");
    expect(clauContingut("300")).toBe("INTERPELLACIO");
    expect(temaDeTitol("Interpel·lació al Govern sobre la política d'habitatge", "300")).toBe("La política d'habitatge");
  });

  it("destaca càrrecs, departaments, el Govern i trams", () => {
    const t = trossosDestacats("La consellera de Territori, Habitatge i Transició Ecològica i el Departament d’Empresa i Treball responen al Govern (314-07552/15).");
    expect(t.filter((x) => x.entitat).map((x) => [x.entitat, x.text])).toEqual([
      ["carrec", "consellera de Territori, Habitatge i Transició Ecològica"],
      ["departament", "Departament d’Empresa i Treball"],
      ["govern", "Govern"],
      ["tram", "314-07552/15"],
    ]);
    expect(t.map((x) => x.text).join("")).toBe("La consellera de Territori, Habitatge i Transició Ecològica i el Departament d’Empresa i Treball responen al Govern (314-07552/15).");
  });

  it("paràgrafs: uneix els guionets de partició", () => {
    expect(paragrafs(["   Una car-", "retera nova", "", "   Segon"])).toEqual(["Una carretera nova", "Segon"]);
  });
  it("tema: no deixa prefixos genèrics a mitges", () => {
    expect(temaDeTitol("Sol·licitud d'informació sobre la C-63", "320")).toBe("Sol·licitud d'informació sobre la C-63");
  });
});
