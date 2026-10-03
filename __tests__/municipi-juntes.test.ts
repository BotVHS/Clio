import { describe, expect, it } from "vitest";
import { beneficiarisAcord, categoriaPerTitol, importAcord, netejarTextActa, parsejarActaJunta, parseImportCa, titleCase } from "@/lib/municipi-juntes";

// Extracte (retallat) d'una acta real d'esPublico Gestiona, tal com la retorna pdf-parse
const ACTA = `ACTA
Expedient núm. Òrgan col·legiat
JGL/2026/33 La Junta de Govern Local
DADES DE CELEBRACIÓ DE LA SESSIÓ
Tipus de convocatòria:
Ordinària
Data:
7 de setembre de 2026
Durada:
Des de les 14:10 h fins a les 14:15 h
Lloc:
Sala de Consellers
Hi assisteixen:
ALBERT CASTELLS VILALTA, alcalde president, grup municipal de JxVIC
FRANCESC X. FARRÉS FABRÉ, regidor del grup municipal de ARA VIC - PL
MONTSERRAT FREIXA COSTA, secretària
SERGI SURIÑACH PERALBO, cap de comptabilitat, per substitució de la
interventora acc.
Excusa la seva assistència:
ELISABET FRANQUESA ROCA, regidora del grup municipal de JxVIC
Oberta la sessió, i un cop comprovada per la secretària l’existència de quòrum
Codi Validació: 6N2FT2YNXCMJD3HD6Q6MCNMXJ
	Verificació: https://seuelectronica.vic.cat/
	Document signat electrònicament des de la plataforma esPublico Gestiona | Pàgina 1 de 66
ACTA DE JUNTA DE GOVERN	
Número: 2026-0032
 
Data: 14/09/2026

---

A) APROVACIÓ DE L'ESBORRANY DE L'ACTA DE LA SESSIÓ ANTERIOR
APROVACIÓ DE L'ACTA DE LA SESSIÓ ANTERIOR
Favorable Tipus de votació: Ordinària Tipus de majoria: Unanimitat
A favor: 7, En contra: 0, Abstencions: 0, Absents: 0
Votació A favor En contra Abstencions Absents
Primera 7 0 0 0
Resolució:
Esborrany de l’acta de la sessió de JGL de 31 d’agost de 2026, distribuïda
B) PROPOSTES D’ACORD
Expedient 9075/2026. APROVAR ELS AJUTS D´URGÈNCIA SOCIAL DE LA
SETMANA 35 DE 2026
Favorable Tipus de votació: Ordinària Tipus de majoria: Unanimitat
A favor: 7, En contra: 0, Abstencions: 0, Absents: 0
Fets i fonaments de dret:
FONAMENTS DE DRET:Codi Validació: 6N2FT2YNXCMJD3HD6Q6MCNMXJ
L’article 25.2. e) de la Llei 7/1985.
Resolució:
PRIMER. Aprovar la concessió dels ajuts per un Import total de 782,92 € (EUROS) i amb càrrec a la partida 15 10 231 480003.
Expedient 13635/2026. APROVAR EL RECONEIXEMENT DE L’OBLIGACIÓ DE
LA 10a CERTIFICACIÓ (ABRIL 2026) DE LES OBRES DE CAN CODINA
Favorable Tipus de votació: Ordinària Tipus de majoria: Unanimitat
Resolució:
Aprovar la certificació a CONSTRUCCIONES REFORMAS Y FACHADAS CONDAL SL amb NIF B64756208 per import de 2.312,95 €.
Expedient 12475/2026. APROVAR LA SEGONA PRÒRROGA DEL CONTRACTE DEL SERVEI DE
SUPORT I MANTENIMENT DEL PROGRAMARI EUROCOP
Favorable Tipus de votació: Ordinària Tipus de majoria: Unanimitat
A favor: 7, En contra: 0, Abstencions: 0, Absents: 0
Resolució:
Aprovar la pròrroga pel preu de 15.681,60 € IVA inclòs, i la reserva de 3.920,40 €.
B) Millores que s’ofereixen:
aquesta línia no és un apartat
C) DONAR COMPTE
No hi ha assumptes
D) ASSUMPTES D'URGÈNCIA
No hi ha assumptes
ÍNDEX D'ANNEXOS ACTA JGL/2026/33
A) APROVACIÓ DE L'ESBORRANY DE L'ACTA DE LA SESSIÓ ANTERIOR
Expedient 12475/2026. APROVAR LA SEGONA PRÒRROGA`;

describe("parsejarActaJunta", () => {
  const r = parsejarActaJunta(ACTA);

  it("llegeix la capçalera", () => {
    expect(r.numero).toBe("JGL/2026/33");
    expect(r.data?.toISOString().slice(0, 10)).toBe("2026-09-07");
    expect(r.tipusConvocatoria).toBe("Ordinària");
    expect(r.lloc).toBe("Sala de Consellers");
    expect(r.durada).toContain("14:10");
    expect(r.assistents).toHaveLength(4);
    expect(r.assistents[0]).toEqual({ nom: "Albert Castells Vilalta", carrec: "alcalde president", grup: "JxVIC" });
    expect(r.assistents[1].grup).toBe("ARA VIC - PL");
    expect(r.assistents[3].carrec).toContain("interventora acc.");
    expect(r.excusats.map((e) => e.nom)).toEqual(["Elisabet Franquesa Roca"]);
  });

  it("separa els acords per apartat i ignora l'índex d'annexos", () => {
    expect(r.acords.map((a) => a.expedient)).toEqual([null, "9075/2026", "13635/2026", "12475/2026"]);
    expect(r.acords[0].seccio).toBe("A");
    expect(r.acords[1].seccio).toBe("B");
    expect(r.annexos).toContain("ÍNDEX D'ANNEXOS");
  });

  it("uneix els títols de diverses línies (amb «10a»)", () => {
    expect(r.acords[1].titol).toBe("APROVAR ELS AJUTS D´URGÈNCIA SOCIAL DE LA SETMANA 35 DE 2026");
    expect(r.acords[2].titol).toContain("10a CERTIFICACIÓ (ABRIL 2026) DE LES OBRES DE CAN CODINA");
  });

  it("extreu resultat, majoria, vots, resolució, imports, beneficiaris i categoria", () => {
    const a = r.acords[1];
    expect(a.resultat).toBe("Favorable");
    expect(a.tipusMajoria).toBe("Unanimitat");
    expect(a.vots).toEqual({ aFavor: 7, enContra: 0, abstencions: 0, absents: 0 });
    expect(a.importTotal).toBe(782.92);
    expect(a.categoria).toBe("AJUTS_SOCIALS");
    expect(a.text).not.toContain("Codi Validació");
    expect(r.acords[2].beneficiaris[0]).toContain("B64756208");
    expect(r.acords[2].categoria).toBe("URBANISME");
    expect(r.acords[3].importTotal).toBe(15681.6);
    expect(r.acords[3].categoria).toBe("CONTRACTACIO");
    expect(r.acords[3].text).toContain("Millores que s’ofereixen");
  });
});

describe("utilitats", () => {
  it("parseImportCa", () => {
    expect(parseImportCa("2.855,00")).toBe(2855);
    expect(parseImportCa("782,92")).toBe(782.92);
  });
  it("importAcord prioritza l'import total", () => {
    expect(importAcord("per un Import total de 1.000,00 € i 5.000,00 € de pressupost", "")).toBe(1000);
    expect(importAcord(null, "imports de 10,00 € i 20,50 €")).toBe(20.5);
    expect(importAcord(null, "sense imports")).toBeNull();
  });
  it("beneficiarisAcord no repeteix NIF", () => {
    const b = beneficiarisAcord("EUROCOP SECURITY SISTEMS SL amb NIF B-84137470 ... EUROCOP SECURITY SISTEMS SL amb NIF B84137470");
    expect(b).toHaveLength(1);
  });
  it("categoriaPerTitol", () => {
    expect(categoriaPerTitol("LLICÈNCIA D'OBRES PER A REFORMA HABITATGE")).toBe("LLICENCIA");
    expect(categoriaPerTitol("APROVAR EL CONVENI DE COL·LABORACIÓ AMB L'INSTITUT DEL TEATRE")).toBe("CONVENI");
    expect(categoriaPerTitol("APROVAR L'ABONAMENT DE DIETES ALS MEMBRES DEL TRIBUNAL")).toBe("PERSONAL");
  });
  it("titleCase i netejarTextActa", () => {
    expect(titleCase("NÚRIA HOMS MOLIST")).toBe("Núria Homs Molist");
    expect(netejarTextActa("Hola\nCodi Validació: X\nNúmero: 2026-0032\n---\nAdeu")).toEqual(["Hola", "Adeu"]);
  });
});

import { refluirText } from "@/lib/municipi-juntes";
describe("refluirText", () => {
  it("uneix línies tallades i respecta els paràgrafs", () => {
    expect(refluirText("PRIMER. Aprovar la\npròrroga del contracte.\nSEGON. Fixar el preu:\na) del 2026")).toBe("PRIMER. Aprovar la pròrroga del contracte.\nSEGON. Fixar el preu:\na) del 2026");
  });
});
