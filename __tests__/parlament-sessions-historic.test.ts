/**
 * Històric de sessions (SIAP «Consulta de sessions», DSPC, encaix entre fonts,
 * reintents per fase), estat PARCIAL de les sincronitzacions i contingut de
 * les iniciatives. Mostres reals de parlament.cat (octubre de 2026).
 */

import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import {
  anotaFase,
  calIntentar,
  dspcDeDocument,
  encaixaSessio,
  esDarreraPagina,
  esFitxaTranscripcio,
  pdfDeFitxaTranscripcio,
  faseEsgotada,
  instantDeSiap,
  ordenaDspc,
  parseSessionsSiap,
  partsDspc,
  pOd0DeSiap,
  type CandidataSessio,
} from "@/lib/parlament-sessions-historic-core";
import { organDePOd0, segmentaTranscripcio } from "@/lib/parlament-sessions-core";
import { estatFinal, llegeixConfigSync, registraFallada, resultatBuit, tempsEsgotat } from "@/lib/parlament-sync-tipus";
import { familiaUrl } from "@/lib/parlament-siap";
import { contingutDeTextos, esTramitResposta, textDePagines, tipusTextDeTramit } from "@/lib/parlament-contingut-core";

const DIR = path.join(__dirname, "fixtures", "parlament-sessions");
const utf8 = (f: string) => fs.readFileSync(path.join(DIR, f), "utf8");

describe("SIAP: consulta de sessions", () => {
  const sessions = parseSessionsSiap(utf8("siap-cerca-sessions-xv-p1.html"));

  it("llegeix les 100 files de la pàgina amb òrgan, número SIAP i data", () => {
    expect(sessions).toHaveLength(100);
    expect(sessions.every((s) => s.organCodi && s.siapNum && /^\d{4}-\d{2}-\d{2}$/.test(s.dataIso))).toBe(true);
    expect(sessions[0]).toMatchObject({ organCodi: "53", organNom: "Mesa del Parlament", siapNum: "137", legislatura: "15", caracter: "Ordinària" });
  });

  it("la data del SIAP és en UTC: es converteix a l'hora de Barcelona", () => {
    // «29/09/2026 - 14:00» (UTC) = 16:00 a Barcelona: la «sessió núm. 53» de la web
    const ple = sessions.find((s) => s.organCodi === "46");
    expect(ple).toMatchObject({ dataIso: "2026-09-29", hora: "16:00", siapNum: "58", inici: "2026-09-29T14:00:00.000Z" });
    expect(instantDeSiap("10/02/2026 - 14:00")?.toISOString()).toBe("2026-02-10T14:00:00.000Z");
  });

  it("p_od0 = òrgan + legislatura + número SIAP (coincideix amb el de l'agenda)", () => {
    expect(pOd0DeSiap("1316", "15", "45")).toBe("0131615045");
    expect(pOd0DeSiap("46", "15", "59")).toBe("0004615059");
    expect(organDePOd0(pOd0DeSiap("1316", "15", "45"))).toBe("1316");
    expect(pOd0DeSiap(null, "15", "45")).toBeNull();
    expect(sessions.find((s) => s.organCodi === "46")?.pOd0).toBe("0004615058");
  });

  it("paginació: el servidor retorna com a molt 100 files encara que se'n demanin 500", () => {
    expect(esDarreraPagina(100, 500)).toBe(false);
    expect(esDarreraPagina(100, 100)).toBe(false);
    expect(esDarreraPagina(53, 500)).toBe(true);
    expect(esDarreraPagina(0, 100)).toBe(true);
    expect(esDarreraPagina(50, 50, 100)).toBe(false);
  });
});

describe("Encaix d'una sessió entre fonts", () => {
  const c = (x: Partial<CandidataSessio> & { id: string; dataIso: string }): CandidataSessio => ({ pOd0: null, siapNum: null, numSessio: null, hora: null, ...x });

  it("per p_od0, número SIAP o número oficial", () => {
    const cands = [c({ id: "a", dataIso: "2026-09-29", pOd0: "0004615058" }), c({ id: "b", dataIso: "2026-09-23", siapNum: "66" }), c({ id: "d", dataIso: "2026-07-21", numSessio: "50" })];
    expect(encaixaSessio(cands, { pOd0: "0004615058", dataIso: "2026-09-29" })?.id).toBe("a");
    expect(encaixaSessio(cands, { siapNum: "66", dataIso: "2026-09-23" })?.id).toBe("b");
    expect(encaixaSessio(cands, { numSessio: "50", dataIso: "2026-07-21" })?.id).toBe("d");
  });

  it("el mateix dia: la lliure a la mateixa hora; mai una que ja té un altre identificador", () => {
    const cands = [
      c({ id: "web53", dataIso: "2026-09-29", numSessio: "53", hora: "16:00" }),
      c({ id: "mati", dataIso: "2026-10-01", hora: "09:30" }),
      c({ id: "tarda", dataIso: "2026-10-01", hora: "17:00" }),
    ];
    // La de la web (amb número oficial) encaixa amb la del SIAP del mateix dia (sense número SIAP)
    expect(encaixaSessio(cands, { siapNum: "58", hora: "16:00", dataIso: "2026-09-29" })?.id).toBe("web53");
    // Dues el mateix dia: decideix l'hora
    expect(encaixaSessio(cands, { siapNum: "137", hora: "17:00", dataIso: "2026-10-01" })?.id).toBe("tarda");
    // Dues el mateix dia i cap a l'hora: no s'arrisca
    expect(encaixaSessio(cands, { siapNum: "138", hora: "12:00", dataIso: "2026-10-01" })).toBeNull();
    // Una altra sessió amb número SIAP diferent el mateix dia: no encaixa (es crea nova)
    expect(encaixaSessio([c({ id: "x", dataIso: "2026-10-02", siapNum: "1" })], { siapNum: "2", dataIso: "2026-10-02" })).toBeNull();
    // Hores molt diferents amb una sola candidata: tampoc
    expect(encaixaSessio([c({ id: "y", dataIso: "2026-10-03", hora: "09:00" })], { siapNum: "3", hora: "18:00", dataIso: "2026-10-03" })).toBeNull();
  });
});

describe("DSPC: número oficial i parts", () => {
  it("parts amb caràcter", () => {
    expect(partsDspc("50.3, ordinària 51.1, específica")).toEqual([
      { sessio: "50", part: "3", caracter: "ordinària" },
      { sessio: "51", part: "1", caracter: "específica" },
    ]);
    expect(partsDspc("10.1, ordinària")).toEqual([{ sessio: "10", part: "1", caracter: "ordinària" }]);
  });

  it("fila del cercador de documents → DSPC ordenat per data", () => {
    const docs = [
      { titol: "DSPC-P 110", data: "23/07/2026", organ: "Ple del Parlament", sessions: "50.3, ordinària 51.1, específica", url: "https://www.parlament.cat/api/siapcerca/v1/document?id_document=3508751" },
      { titol: "DSPC-P 108", data: "21/07/2026", organ: "Ple del Parlament", sessions: "50.1, ordinària", url: "https://www.parlament.cat/api/siapcerca/v1/document?id_document=3508700" },
      { titol: "BOPC 600", data: "21/07/2026", organ: null, sessions: null, url: "x" },
    ].map(dspcDeDocument);
    expect(docs[2]).toBeNull();
    const ord = ordenaDspc(docs.filter((d): d is NonNullable<typeof d> => !!d));
    expect(ord.map((d) => d.numero)).toEqual(["108", "110"]);
    expect(ord[1]).toMatchObject({ serie: "P", dataIso: "2026-07-23", organNom: "Ple del Parlament" });
  });

  it("transcripcions de comissions: la fitxa HTML enllaça el PDF", () => {
    const fitxa = `<h2 class="titol_noticia">Comissió de Seguiment …, sessió núm. 7</h2><ul class="llista_simple"><li class="pdf"><a title="Vegeu" href="/document/trancripcio/451071483.pdf" target="_blank">Transcripció de la sessió </a></li></ul>`;
    expect(pdfDeFitxaTranscripcio(fitxa)).toBe("https://www.parlament.cat/document/trancripcio/451071483.pdf");
    expect(pdfDeFitxaTranscripcio("<p>res</p>")).toBeNull();
    expect(esFitxaTranscripcio("https://www.parlament.cat/web/documentacio/transcripcions/transcripcions-comissions/index.html?p_format=D&p_id=384609447")).toBe(true);
    expect(esFitxaTranscripcio("https://www.parlament.cat/document/trancripcio/451071483.pdf")).toBe(false);
  });

  it("el text d'un DSPC de comissió es parteix per torns", () => {
    const text = utf8("dspcc-517-extracte.txt");
    const torns = segmentaTranscripcio(text, ["Mario García Gómez", "Sònia Martínez i Juli", "Mónica Lora Cisquer"]);
    expect(torns.length).toBeGreaterThanOrEqual(4);
    expect(torns[0]).toMatchObject({ orador: "La presidenta", carrec: "presidenta" });
    expect(torns.find((t) => t.nom === "Mario García Gómez")?.pagina).toBe(4);
  });
});

describe("Reintents per fase i estat de les execucions", () => {
  const ara = new Date("2026-10-06T10:00:00Z");

  it("espera creixent i límit d'intents", () => {
    expect(calIntentar(undefined, ara)).toBe(true);
    let info = anotaFase(null, "acords", { ok: false, error: "503" }, ara);
    expect(info.acords).toMatchObject({ intents: 1, error: "503" });
    expect(calIntentar(info.acords, new Date(ara.getTime() + 30 * 60_000))).toBe(false);
    expect(calIntentar(info.acords, new Date(ara.getTime() + 61 * 60_000))).toBe(true);
    for (let i = 0; i < 5; i++) info = anotaFase(info, "acords", { ok: false, error: "503" }, ara);
    expect(faseEsgotada(info.acords)).toBe(true);
    expect(calIntentar(info.acords, new Date(ara.getTime() + 30 * 86_400_000))).toBe(false);
    info = anotaFase(info, "acords", { ok: true, font: "WEB" }, ara);
    expect(info.acords).toMatchObject({ intents: 0, error: null, font: "WEB" });
  });

  it("PARCIAL si algun element falla; AMB_ERRORS si només hi ha avisos", () => {
    const r = resultatBuit();
    expect(estatFinal(r)).toBe("OK");
    r.errors.push("avís");
    expect(estatFinal(r)).toBe("AMB_ERRORS");
    registraFallada(r, "Acords de CAI 37", new Error("parlament.cat ha respost 503"), "WEB");
    expect(estatFinal(r)).toBe("PARCIAL");
    expect(r.itemsFallits?.[0]).toMatchObject({ item: "Acords de CAI 37", font: "WEB" });
    expect(tempsEsgotat({ limitAt: Date.now() - 1 })).toBe(true);
    expect(tempsEsgotat({})).toBe(false);
  });

  it("legislatures anteriors configurables", () => {
    expect(llegeixConfigSync({ legislaturesHistoric: ["13", "13", "x"] }).legislaturesHistoric).toEqual(["13"]);
  });

  it("família d'URL per al circuit (la web /web i l'API es tracten per separat)", () => {
    expect(familiaUrl("https://www.parlament.cat/web/actualitat/index.html?x=1")).toBe("www.parlament.cat/web");
    expect(familiaUrl("https://www.parlament.cat/api/siapcerca/v1/document?id_document=1")).toBe("www.parlament.cat/api");
  });
});

describe("Contingut de les iniciatives (servidor)", () => {
  it("tipus de text segons el tràmit i pàgines citades", () => {
    expect(tipusTextDeTramit("Publicació de la resposta")).toBe("RESPOSTA_GOVERN");
    expect(tipusTextDeTramit("Publicació del text aprovat")).toBe("TEXT_APROVAT");
    expect(tipusTextDeTramit("Publicació")).toBe("TEXT_PRESENTAT");
    expect(esTramitResposta("Tramesa de la resposta")).toBe(true);
    expect(textDePagines(["a", "b", "c"], 2)).toBe("b\nc");
    expect(textDePagines(["a"], 3)).toBeNull();
  });

  it("sense text del BOPC no hi ha extracte (no es deriva del títol)", () => {
    expect(contingutDeTextos({ numTram: "314-01000/15", tipologia: "314", titol: "Pregunta al Govern sobre l'habitatge", textos: [] })).toBeNull();
  });
});
