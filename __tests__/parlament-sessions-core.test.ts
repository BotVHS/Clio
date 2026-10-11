/**
 * Analitzadors d'agenda, sessions, òrgans i Canal Parlament
 * (lib/parlament-sessions-core.ts) amb mostres reals de parlament.cat
 * (octubre de 2026) a __tests__/fixtures/parlament-sessions/.
 */

import { decodeWindows1252 } from "@/lib/cp1252";
import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import {
  carrecDeText, clauNomPersona, dataCatalana, extreuVotacions, instantMadrid, organDePOd0, parseAcordsSessio, parseAgenda,
  parseComposicioOrgan, parseIntervencionsCanal, parseIntervencionsGovern, parseLlistaComissions, parseLlistaVideosCanal,
  parseOrdreDia, parseOrgansLegislatura, parsePaginaVideoCanal, parseSessionsTingudes, parseTranscripcionsComissions,
  parseTranscripcionsPle, parseVotsText, refDspc, resultatDeText, sessioPerData, sessionsDeDspc, tipusSessio, treuTractament,
  trobaGrup, trobaPerNom, parsePuntsVideoCanal, segmentaTranscripcio, alineaTorns,
} from "@/lib/parlament-sessions-core";

const DIR = path.join(__dirname, "fixtures", "parlament-sessions");
/** Pàgines /web (ISO-8859-1) */
const web = (f: string) => decodeWindows1252(fs.readFileSync(path.join(DIR, f)));
/** Respostes APEX / JSON (UTF-8) */
const utf8 = (f: string) => fs.readFileSync(path.join(DIR, f), "utf8");

describe("Agenda", () => {
  it("llegeix la setmana completa amb dies, hores, òrgans i ordres del dia", () => {
    const a = parseAgenda(web("agenda-setmana.html"));
    expect(a.length).toBe(15);
    const ple = a.find((e) => e.titol === "Ple del Parlament")!;
    expect(ple).toMatchObject({
      dataIso: "2026-10-06", hora: "15:00", pOd0: "0004615059", organCodi: "46", caracter: "Sessió ordinària", lloc: "Saló de sessions", directe: true, aparicio: "2026-10-02",
    });
    expect(ple.urlPrevisio).toBe("https://www.parlament.cat/document/agenda/454898974.pdf");
    const cefp = a.find((e) => e.pOd0 === "0131615045")!;
    expect(cefp).toMatchObject({ organCodi: "1316", lloc: "Sala de grups", hora: "11:00" });
    const pendent = a.find((e) => e.titol === "Mesa del Parlament" && !e.hora)!;
    expect(pendent.horaText).toBe("Pendent");
    expect(pendent.condicio).toMatch(/En acabar la sessió núm\. 135/);
  });

  it("agenda de sessions de la setmana següent", () => {
    const a = parseAgenda(web("agenda-sessions-setmana.html"));
    expect(a.map((e) => [e.dataIso, e.organCodi])).toEqual([
      ["2026-10-13", "1373"],
      ["2026-10-13", "721"],
      ["2026-10-14", "669"],
    ]);
  });

  it("codi d'òrgan d'un p_od0", () => {
    expect(organDePOd0("0004615059")).toBe("46");
    expect(organDePOd0("0131615045")).toBe("1316");
    expect(organDePOd0("xx")).toBeNull();
  });
});

describe("Ordre del dia", () => {
  it("Ple: capçalera, punts amb trams, proponents, tràmit, nota i documents", () => {
    const od = parseOrdreDia(web("ordre-dia-ple-0004615059.html"));
    expect(od).toMatchObject({ organNom: "Ple del Parlament", dataIso: "2026-10-06", hora: "15:00", lloc: "Saló de sessions", caracter: "Sessió ordinària" });
    expect(od.punts).toHaveLength(24);
    expect(od.punts[0]).toMatchObject({ ordre: 1, titol: "Preguntes amb resposta oral", numTrams: [], nota: "Seran substanciades el dia 7 d'octubre, a les 9:00h" });
    const p2 = od.punts[1];
    expect(p2.numTrams).toEqual(["202-00055/15"]);
    expect(p2.tramit).toBe("Debat i votació del dictamen de la Comissió");
    expect(p2.proponents).toMatch(/^Grup Parlamentari Socialistes/);
    expect(p2.refs).toHaveLength(5);
    expect(p2.refs[0]).toEqual({ etiqueta: "Text presentat", text: "BOPC, 272, 8", url: "https://www.parlament.cat/document/bopc/432865254.pdf#page=8" });
    expect(p2.refs[4].etiqueta).toBe("Dictamen del Consell de Garanties Estatutàries");
  });

  it("comissió: sessions informatives", () => {
    const od = parseOrdreDia(web("ordre-dia-cefp-0131615045.html"));
    expect(od.organNom).toBe("Comissió d'Educació i Formació Professional");
    expect(od.punts.map((p) => p.numTrams[0])).toEqual(["355-00241/15", "355-00248/15", "355-00269/15"]);
    expect(od.punts[1].tramit).toBe("Sessió informativa");
  });
});

describe("Sessions tingudes i acords", () => {
  it("llista de sessions del Ple amb paginació", () => {
    const st = parseSessionsTingudes(web("sessions-tingudes-ple-xv.html"));
    expect(st.organNom).toBe("Ple del Parlament");
    expect(st.pagines).toEqual({ actual: 1, total: 3 });
    expect(st.sessions).toHaveLength(20);
    expect(st.sessions[0]).toMatchObject({ num: "53", caracter: "específica", dataIso: "2026-09-29", hora: "16:00" });
    expect(st.sessions[0].urlAcords).toMatch(/p_codi=46&p_sessio=53$/);
  });

  it("acords del Ple: resultats i comissió assignada", () => {
    const ac = parseAcordsSessio(web("acords-ple-s50.html"));
    expect(ac).toMatchObject({ organNom: "Ple del Parlament", dataIso: "2026-07-21", hora: "15:00" });
    expect(ac.acords).toHaveLength(59);
    const r = (x: string | null) => ac.acords.filter((a) => a.resultat === x).length;
    expect(r("SUBSTANCIAT")).toBe(33);
    expect(ac.acords.some((a) => a.text === "S'aprova la Moció." && a.resultat === "APROVAT" && a.numTram?.startsWith("302-"))).toBe(true);
    const ced = ac.acords.at(-1)!;
    expect(ced).toMatchObject({ numTram: "234-00147/15", text: "S'adopta.", organSigla: "CED", resultat: "APROVAT" });
  });

  it("acords de comissió (paginats) amb la sigla", () => {
    const ac = parseAcordsSessio(web("acords-cai-s37.html"));
    expect(ac.pagines).toEqual({ actual: 1, total: 2 });
    expect(ac.acords).toHaveLength(100);
    expect(ac.acords.every((a) => a.organSigla === "CAI")).toBe(true);
    expect(ac.acords[1].resultat).toBe("TINGUDA");
  });

  it("Junta de Portaveus: vot ponderat amb grups", () => {
    const ac = parseAcordsSessio(web("acords-junta-portaveus-s88.html"));
    const cal = ac.acords[1];
    expect(cal.resultat).toBe("REBUTJAT");
    expect(cal.vots).toMatchObject({ favor: 65, contra: 68, abstencio: null });
    expect(cal.vots?.grups?.favor).toHaveLength(4);
    expect(cal.vots?.grups?.contra).toHaveLength(3);
  });

  it("classificació de resultats i totals de vots", () => {
    expect(resultatDeText("Es posposa per a una propera sessió.")).toBe("POSPOSAT");
    expect(resultatDeText("Se substancia.")).toBe("SUBSTANCIAT");
    expect(resultatDeText("Es rebutja la Moció.")).toBe("REBUTJAT");
    expect(parseVotsText("aprovat per 88 vots a favor, cap vot en contra i 46 abstencions")).toEqual({ favor: 88, contra: 0, abstencio: 46 });
    expect(parseVotsText("Se substancia.")).toBeNull();
  });
});

describe("Votacions al DSPC / transcripció", () => {
  it("extreu els totals anunciats (amb síl·labes partides)", () => {
    const v = extreuVotacions(utf8("dspcp-110-votacions-extracte.txt"));
    expect(v.length).toBeGreaterThanOrEqual(15);
    expect(v[0]).toMatchObject({ unanimitat: true, resultat: "APROVAT" });
    expect(v[1]).toMatchObject({ context: "el punt 2", favor: 99, contra: 35, abstencio: 0 });
    expect(v[2]).toMatchObject({ favor: 88, contra: 0, abstencio: 46 });
    expect(v.find((x) => x.resultat === "REBUTJAT")).toMatchObject({ favor: 29, contra: 105, abstencio: 0 });
  });
});

describe("Òrgans i composició", () => {
  it("llista de comissions per tipus", () => {
    const l = parseLlistaComissions(web("comissions-index.html"));
    expect(l).toHaveLength(36);
    expect(l.find((c) => c.codi === "474")).toMatchObject({ sigla: "CAI", tipus: "COMISSIO_LEGISLATIVA" });
    expect(l.find((c) => c.codi === "65")?.tipus).toBe("COMISSIO_REGLAMENT");
    expect(l.find((c) => c.codi === "67")?.tipus).toBe("CONTROL");
    expect(l.find((c) => c.codi === "1112")?.tipus).toBe("ESTUDI");
    expect(l.find((c) => c.codi === "1379")).toMatchObject({ tipus: "INVESTIGACIO", finalitzada: true });
  });

  it("òrgans de la legislatura amb sessions", () => {
    const o = parseOrgansLegislatura(web("organs-xv.html"));
    expect(o.slice(0, 4).map((x) => [x.codi, x.tipus])).toEqual([
      ["46", "PLE"], ["53", "MESA"], ["54", "JUNTA_PORTAVEUS"], ["147", "DIPUTACIO_PERMANENT"],
    ]);
    expect(o.find((x) => x.codi === "1406")?.sigla).toBe("CSPGG");
  });

  it("comissió: mesa, portaveus i membres per grup", () => {
    const c = parseComposicioOrgan(web("comissio-474-cai.html"));
    expect(c).toMatchObject({ titol: "Comissió d'Afers Institucionals", sigla: "CAI", dataConstitucio: "2024-09-12" });
    expect(c.ponencies).toHaveLength(3);
    expect(c.membres).toHaveLength(18);
    expect(c.membres[0]).toEqual({ codi: "1573", nom: "Albert Batet i Canadell", carrec: "PRESIDENT", carrecText: "President", grupNom: "Grup Parlamentari de Junts" });
    expect(c.membres.filter((m) => m.carrec === "PORTAVEU")).toHaveLength(8);
    expect(c.membres.find((m) => m.codi === "1602")).toMatchObject({ carrec: "MEMBRE", grupNom: "Grup Parlamentari Socialistes i Units per Avançar" });
  });

  it("Mesa, Junta de Portaveus i Diputació Permanent", () => {
    const mesa = parseComposicioOrgan(web("composicio-mesa.html"));
    expect(mesa.membres.map((m) => m.carrec)).toEqual(["PRESIDENT", "VICEPRESIDENT", "VICEPRESIDENT", "SECRETARI", "SECRETARI", "SECRETARI", "SECRETARI"]);
    const jp = parseComposicioOrgan(web("junta-portaveus.html"));
    expect(jp.membres).toHaveLength(8);
    expect(jp.membres.every((m) => m.carrec === "PORTAVEU")).toBe(true);
    const dp = parseComposicioOrgan(web("diputacio-permanent.html"));
    expect(dp.membres.length).toBeGreaterThan(20);
  });

  it("càrrecs i noms", () => {
    expect(carrecDeText("Vicepresidenta primera")).toBe("VICEPRESIDENT");
    expect(carrecDeText("Secretària tercera")).toBe("SECRETARI");
    expect(carrecDeText("Presidenta-portaveu")).toBe("PORTAVEU");
    expect(carrecDeText("")).toBe("MEMBRE");
    expect(treuTractament("M. H. Sr. Josep Rull i Andreu")).toBe("Josep Rull i Andreu");
    expect(treuTractament("Il·lma. Sra. Sílvia Orriols Serra")).toBe("Sílvia Orriols Serra");
    expect(clauNomPersona("I. Sra. Glòria Freixa i Vilardell")).toBe("gloria freixa vilardell");
  });
});

describe("Transcripcions", () => {
  it("Ple: sessions amb parts i PDF", () => {
    const t = parseTranscripcionsPle(web("transcripcions-ple-index.html"));
    expect(t.map((x) => x.num)).toEqual(["53.3", "53.2", "53.1", "52"]);
    expect(t[1]).toMatchObject({ sessio: "53", part: "2", dataIso: "2026-09-30" });
    expect(t[1].documents[0].url).toMatch(/^https:\/\/www\.parlament\.cat\/document\/trancripcio\/\d+\.pdf$/);
  });

  it("comissions: òrgan, sessió i data", () => {
    const t = parseTranscripcionsComissions(web("transcripcions-comissions.html"));
    expect(t.pagines.total).toBe(9);
    expect(t.items[0]).toMatchObject({ organNom: "Comissió de Peticions", num: "13", dataIso: "2026-09-22" });
  });
});

describe("Canal Parlament", () => {
  it("llista de vídeos de Plens i Comissions", () => {
    const plens = parseLlistaVideosCanal(utf8("canal-llista-17488.html"));
    expect(plens).toHaveLength(30);
    expect(plens[1]).toMatchObject({ videoId: "17698708", agrupacio: "17488", dataIso: "2026-10-01", hora: "14:30", signes: false, organNom: "Ple del Parlament" });
    expect(plens[0].signes).toBe(true);
    expect(plens.find((v) => v.videoId === "17682218")?.organNom).toBe("Ple del Parlament");
    const com = parseLlistaVideosCanal(utf8("canal-llista-17489.html"));
    expect(com[1]).toMatchObject({ organNom: "Comissió d'Educació i Formació Professional", duradaSeg: 5530 });
  });

  it("pàgina de vídeo: HLS i nombre d'intervencions", () => {
    const p = parsePaginaVideoCanal(utf8("canal-video-17565437.html"));
    expect(p).toMatchObject({ dataIso: "2026-07-23", hora: "09:00", numEstrats: 172, estratificat: true });
    expect(p.urlVideo).toMatch(/^https:\/\/media\.watchity\.com\/.*index\.m3u8$/);
  });

  it("intervencions amb marques de temps, orador i grup", () => {
    const it = parseIntervencionsCanal(utf8("canal-estrats-17565437.html"));
    expect(it).toHaveLength(33);
    expect(it[1]).toMatchObject({ estratId: "17565444", offsetSeg: 4, fiSeg: 581, duradaSeg: 577, inici: "09:00:04", tipus: "Exposició", orador: "Andrés Bello Sanz", grup: "Grup Parlamentari de VOX en Cataluña" });
    expect(it.at(-1)?.urlHls).toMatch(/tarda-sessio-50/);
  });
});

describe("Dades obertes: intervencions del Govern", () => {
  it("llegeix tram, sessió i vídeo", () => {
    const g = parseIntervencionsGovern(JSON.parse(utf8("socrata-intervencions-govern-7chp-hkce.json")));
    expect(g).toHaveLength(3);
    expect(g[0]).toMatchObject({ nom: "Salvador Illa Roca", numTram: "255-00014/15", sessioPlenaria: "53", dataIso: "2026-09-29", videoId: "17689085", agrupacio: "17488" });
    expect(g[1].departament).toBe("DSI");
    expect(new Set(g.map((x) => x.clau)).size).toBe(3);
  });
});

describe("Utilitats", () => {
  it("dates i hores de Barcelona", () => {
    expect(dataCatalana("Dimarts, 6 d'octubre de 2026")).toBe("2026-10-06");
    expect(dataCatalana("del 1 de juliol de 2026")).toBe("2026-07-01");
    expect(instantMadrid("2026-10-06", "15:00").toISOString()).toBe("2026-10-06T13:00:00.000Z");
    expect(instantMadrid("2026-12-01", "15:00").toISOString()).toBe("2026-12-01T14:00:00.000Z");
    expect(tipusSessio("Sessió ordinària")).toBe("ORDINARIA");
    expect(tipusSessio("específica")).toBe("ESPECIFICA");
  });

  it("DSPC i sessions", () => {
    expect(refDspc("DSPC-P 110")).toEqual({ serie: "P", numero: "110" });
    expect(sessionsDeDspc("50.3, ordinària 51.1, específica")).toEqual([{ sessio: "50", part: "3" }, { sessio: "51", part: "1" }]);
    const ss = [{ id: "53", dataIso: "2026-09-29" }, { id: "52", dataIso: "2026-09-23" }];
    expect(sessioPerData(ss, "2026-10-01")?.id).toBe("53");
    expect(sessioPerData(ss, "2026-09-24")?.id).toBe("52");
    expect(sessioPerData(ss, "2026-09-24", 0)).toBeNull();
  });

  it("encaix de diputats i grups pel nom", () => {
    const dips = [{ nomComplet: "Josep Rull i Andreu" }, { nomComplet: "Andrés Bello Sanz" }];
    expect(trobaPerNom("M. H. Sr. Josep Rull i Andreu", dips)?.nomComplet).toBe("Josep Rull i Andreu");
    expect(trobaPerNom("Andres Bello Sanz", dips)?.nomComplet).toBe("Andrés Bello Sanz");
    expect(trobaPerNom("Salvador Illa Roca", dips)).toBeNull();
    const grups = [{ nom: "Grup Parlamentari de VOX en Cataluña", sigles: "VOX" }, { nom: "Grup Mixt", sigles: "Mixt" }];
    expect(trobaGrup("Grup Parlamentari de VOX en Cataluña", grups)?.sigles).toBe("VOX");
    expect(trobaGrup("Mesa del Parlament", grups)).toBeNull();
  });
});

describe("Visor: punts del vídeo, torns i alineació", () => {
  it("punts de l'ordre del dia amb rang de temps (Canal, regio_pods)", () => {
    const p = parsePuntsVideoCanal(utf8("canal-pods-17565437.html"));
    expect(p).toHaveLength(10);
    expect(p[0]).toMatchObject({ fragmentId: "17565438", numTram: "300-00346/15", iniciSeg: 4, fiSeg: 1911, hora: "09:00" });
    expect(p[0].titol).toBe("Interpel·lació al Govern sobre el greu deteriorament de les infraestructures a Catalunya");
    expect(p.at(-1)?.fragmentId).toBe("17571140");
  });

  it("parteix la transcripció en torns per orador", () => {
    const noms = ["Mònica Sales de la Cruz", "Jordi Albert i Caballero", "Alejandro Fernández Álvarez"];
    const t = segmentaTranscripcio(utf8("transcripcio-ple-52-extracte.txt"), noms);
    expect(t[0]).toMatchObject({ orador: "El president", carrec: "president", nom: null, pagina: 3 });
    expect(t[0].text).toMatch(/^Molt bon dia\. Comença la sessió/);
    expect(t[1]).toMatchObject({ nom: "Salvador Illa Roca", carrec: "president de la generalitat" });
    expect(t.find((x) => x.nom === "Mònica Sales de la Cruz")?.text).toMatch(/^Gràcies, president\./);
    // Sense capçaleres de pàgina dins del text
    expect(t.some((x) => /TRANSCRIPCIÓ EN BRUT/.test(x.text))).toBe(false);
    expect(t.every((x) => x.text.length > 0)).toBe(true);
  });

  it("alinea intervencions del vídeo i torns per orador, en ordre", () => {
    const torns = [
      { nom: null, orador: "El president", carrec: "president" },
      { nom: "Salvador Illa Roca", orador: "El president de la Generalitat (Salvador Illa Roca)", carrec: "president de la generalitat" },
      { nom: null, orador: "El president", carrec: "president" },
      { nom: "Mònica Sales de la Cruz", orador: "Mònica Sales de la Cruz", carrec: null },
    ];
    const vid = [
      { orador: "Josep Rull i Andreu", grup: "Mesa del Parlament" },
      { orador: "Salvador Illa Roca", grup: "Presidència de la Generalitat" },
      { orador: "Josep Rull i Andreu", grup: "Mesa del Parlament" },
      { orador: "Algú altre", grup: null },
      { orador: "Mònica Sales de la Cruz", grup: "Grup Parlamentari de Junts" },
    ];
    expect(alineaTorns(vid, torns)).toEqual([0, 1, 2, null, 3]);
  });
});
