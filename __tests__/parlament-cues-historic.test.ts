/**
 * Cues de l'històric del Parlament: vídeos del Canal sense torns de paraula
 * (estrats), acords de les sessions (web + resolucions i mocions del SIAP) i
 * prioritat de les cues. Mostres reals de parlament.cat (octubre de 2026).
 */

import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import {
  anotaFase,
  assignaAcordsSiap,
  docAcordSiap,
  esperaIndexCanal,
  estratsPendents,
  ordenaCua,
  presidentEnData,
  resolPresidencia,
  reutilitzaIdsTorns,
  sessioDeVideoPerData,
  urlAcordsSessio,
} from "@/lib/parlament-sessions-historic-core";
import { parseAcordsSessio, parsePaginaVideoCanal, segmentaTranscripcio, urlAcords } from "@/lib/parlament-sessions-core";
import { parseApexPage, parseApexReport } from "@/lib/parlament-siap-core";
import { documentsDeInforme } from "@/lib/parlament-siap";

const DIR = path.join(__dirname, "fixtures", "parlament-sessions");
const utf8 = (f: string) => fs.readFileSync(path.join(DIR, f), "utf8");
const latin1 = (f: string) => fs.readFileSync(path.join(DIR, f), "latin1");
const DIA = 86_400_000;
const ara = new Date("2026-10-06T10:00:00Z");
const fa = (dies: number) => new Date(ara.getTime() - dies * DIA);

describe("Canal: vídeos que encara no tenen torns de paraula", () => {
  it("la pàgina d'un vídeo de comissió recent no té estrats ni la regió regio_estrats", () => {
    const html = utf8("canal-video-17692472-sense-indexar.html");
    const p = parsePaginaVideoCanal(html);
    expect(p.estratificat).toBe(true);
    expect(p.numEstrats).toBe(0);
    expect(p.urlVideo).toMatch(/index\.m3u8$/);
    expect(parseApexPage(html).regions.some((r) => r.staticId === "regio_estrats")).toBe(false);
  });

  it("mai llegits → pendents; llegits amb torns → no (passats 3 dies)", () => {
    expect(estratsPendents({ data: fa(100), estratsAt: null, numEstrats: null }, ara)).toBe(true);
    expect(estratsPendents({ data: fa(100), estratsAt: fa(10), numEstrats: 40 }, ara)).toBe(false);
  });

  it("els recents (< 3 dies) es tornen a llegir cada 12 h", () => {
    expect(estratsPendents({ data: fa(1), estratsAt: new Date(ara.getTime() - 6 * 3_600_000), numEstrats: 12 }, ara)).toBe(false);
    expect(estratsPendents({ data: fa(1), estratsAt: new Date(ara.getTime() - 13 * 3_600_000), numEstrats: 12 }, ara)).toBe(true);
  });

  it("els que el Canal no havia indexat es tornen a mirar (2 dies el primer mes, 7 després, fins a un any)", () => {
    const v = (edat: number, llegit: number) => ({ data: fa(edat), estratsAt: fa(llegit), numEstrats: 0 });
    expect(estratsPendents(v(20, 1), ara)).toBe(false);
    expect(estratsPendents(v(20, 3), ara)).toBe(true);
    expect(estratsPendents(v(120, 5), ara)).toBe(false);
    expect(estratsPendents(v(120, 8), ara)).toBe(true);
    expect(estratsPendents(v(400, 30), ara)).toBe(false);
    expect(esperaIndexCanal(v(120, 8))).toBe(true);
    // Les emissions en llengua de signes no es tornen a mirar
    expect(estratsPendents({ ...v(120, 8), signes: true }, ara)).toBe(false);
  });

  it("els fallits esperen (backoff) i no bloquegen la cua", () => {
    const syncInfo = anotaFase(null, "estrats", { ok: false, error: "temps d'espera" }, new Date(ara.getTime() - 30 * 60_000));
    expect(estratsPendents({ data: fa(50), estratsAt: null, numEstrats: null, syncInfo }, ara)).toBe(false);
    const vell = anotaFase(null, "estrats", { ok: false, error: "x" }, new Date(ara.getTime() - 2 * 3_600_000));
    expect(estratsPendents({ data: fa(50), estratsAt: null, numEstrats: null, syncInfo: vell }, ara)).toBe(true);
  });

  it("encaixa el vídeo amb la sessió del mateix òrgan per data i hora", () => {
    const sessions = [
      { id: "mati", dataIso: "2026-09-22", hora: "09:00" },
      { id: "tarda", dataIso: "2026-09-22", hora: "15:00" },
      { id: "ple", dataIso: "2026-09-29", hora: "16:00" },
    ];
    expect(sessioDeVideoPerData(sessions, "2026-09-22", "15:10")?.id).toBe("tarda");
    expect(sessioDeVideoPerData(sessions, "2026-09-22", "09:05")?.id).toBe("mati");
    expect(sessioDeVideoPerData(sessions, "2026-09-22", "08:30")?.id).toBe("mati");
    // El Ple dura diversos dies: el vídeo del 1/10 és de la sessió que va començar el 29/9
    expect(sessioDeVideoPerData(sessions, "2026-10-01", "09:00", 4)?.id).toBe("ple");
    expect(sessioDeVideoPerData(sessions, "2026-10-01", "09:00", 0)).toBeNull();
  });
});

describe("Prioritat de les cues", () => {
  it("primer els mai provats; Ple i òrgans de la cambra, després els rellevants, després la resta; del més nou al més antic", () => {
    const items = [
      { id: "a", organCodi: "1316", data: fa(5) },
      { id: "b", organCodi: "474", data: fa(50) },
      { id: "c", organCodi: "46", data: fa(100) },
      { id: "d", organCodi: "474", data: fa(10) },
      { id: "e", organCodi: "46", data: fa(1), provat: true },
    ];
    expect(ordenaCua(items, new Set(["474"])).map((x) => x.id)).toEqual(["c", "d", "b", "a", "e"]);
  });
});

describe("Acords de les sessions", () => {
  it("URL: número oficial, URL de la web o número SIAP (mai al Ple)", () => {
    const u = (codi: string, l: string, n: string) => urlAcords(codi, l, n);
    expect(urlAcordsSessio({ organCodi: "46", numSessio: "53", urlAcords: null, siapNum: "58" }, "15", u)).toEqual({ url: u("46", "15", "53"), siap: false });
    expect(urlAcordsSessio({ organCodi: "46", numSessio: null, urlAcords: null, siapNum: "58" }, "15", u)).toBeNull();
    expect(urlAcordsSessio({ organCodi: "474", numSessio: null, urlAcords: null, siapNum: "37" }, "15", u)).toEqual({ url: u("474", "15", "37"), siap: true });
  });

  it("la pàgina d'acords del número SIAP del Ple no existeix («contingut no disponible»)", () => {
    const a = parseAcordsSessio(latin1("acords-no-disponible.html"));
    expect(a.acords).toHaveLength(0);
    expect(a.dataIso).toBeNull();
  });

  it("resolucions i mocions aprovades del cercador de documents del SIAP", () => {
    const resl = documentsDeInforme(parseApexReport(utf8("siap-documents-resl.html"))).map((d) => docAcordSiap("RESL", d)).filter((x) => x !== null);
    const moc = documentsDeInforme(parseApexReport(utf8("siap-documents-moc.html"))).map((d) => docAcordSiap("MOC", d)).filter((x) => x !== null);
    expect(resl.length).toBeGreaterThanOrEqual(10);
    expect(resl[0]).toMatchObject({ tipus: "RESL", numTram: "250-00760/15", dataIso: "2026-09-29" });
    expect(resl[0]!.titol).toMatch(/^Resolució 858\/XV del Parlament de Catalunya/);
    expect(moc[0]).toMatchObject({ tipus: "MOC", numTram: "302-00284/15", dataIso: "2026-07-23" });

    const sessions = [
      { id: "cefp", organCodi: "1316", dataIso: "2026-09-29", trams: new Set(["250-00760/15", "250-00767/15"]) },
      { id: "ple-23-7", organCodi: "46", dataIso: "2026-07-21", trams: new Set<string>() },
      { id: "altra", organCodi: "474", dataIso: "2026-09-29", trams: new Set<string>() },
    ];
    const m = assignaAcordsSiap([...resl, ...moc].filter((x): x is NonNullable<typeof x> => !!x), sessions);
    // Les resolucions van a la comissió que tenia el tram a l'ordre del dia aquell dia
    expect(m.get("cefp")?.map((a) => a.numTram)).toEqual(["250-00760/15", "250-00767/15"]);
    expect(m.get("cefp")?.[0]).toMatchObject({ resultat: "APROVAT", text: "S'aprova la Resolució 858/XV.", font: "SIAP" });
    expect(m.has("altra")).toBe(false);
    // Les mocions, al Ple d'aquells dies (el Ple de juliol va començar el 21/7)
    expect(m.get("ple-23-7")?.length).toBeGreaterThanOrEqual(6);
    expect(m.get("ple-23-7")?.[0].text).toBe("S'aprova la Moció 221/XV.");
  });
});

describe("Torns: el DSPC substitueix la transcripció en brut", () => {
  const brut = ["El president", "Bon dia. Comença la sessió.", "Sílvia Orriols Serra", "Gràcies, president.", "El president", "Té la paraula el diputat.", "Joan Garcia Puig", "Moltes gràcies."].join("\n");
  const dspc = ["El president", "Bon dia, comença la sessió.", "Sílvia Orriols Serra", "Gràcies, senyor president.", "El president", "Té la paraula el senyor Garcia.", "Joan Garcia Puig", "Moltes gràcies, president.", "El president", "S'aixeca la sessió."].join("\n");
  const noms = ["Sílvia Orriols Serra", "Joan Garcia Puig"];

  it("conserva l'id dels torns que es corresponen (mateix orador en ordre) i en crea de nous per als que sobren", () => {
    const vells = segmentaTranscripcio(brut, noms).map((t, i) => ({ ...t, id: `t${i}` }));
    expect(vells).toHaveLength(4);
    const nous = segmentaTranscripcio(dspc, noms);
    expect(reutilitzaIdsTorns(vells, nous)).toEqual(["t0", "t1", "t2", "t3", null]);
    // Un torn de més al mig no desplaça la resta
    const ambExtra = [nous[0], { orador: "Pere Roig", nom: "Pere Roig", carrec: null }, ...nous.slice(1)];
    expect(reutilitzaIdsTorns(vells, ambExtra)).toEqual(["t0", null, "t1", "t2", "t3", null]);
  });

  it("resol «El president» / «La presidenta» a qui presidia l'òrgan aquell dia", () => {
    const presidents = [
      { nom: "Anna Puig Soler", diputatCodi: "100", desde: new Date("2024-06-10"), fins: new Date("2025-12-31") },
      { nom: "Josep Rull i Andreu", diputatCodi: "200", desde: new Date("2026-01-01"), fins: null },
    ];
    const p = presidentEnData(presidents, new Date("2026-09-29"));
    expect(p?.nom).toBe("Josep Rull i Andreu");
    expect(presidentEnData(presidents, new Date("2025-03-01"))?.diputatCodi).toBe("100");
    const [t] = segmentaTranscripcio("La presidenta\nBon dia.", []);
    expect(resolPresidencia(t, p)).toMatchObject({ nom: "Josep Rull i Andreu", diputatCodi: "200" });
    // Ni els vicepresidents ni el president de la Generalitat
    const [v] = segmentaTranscripcio("El vicepresident primer\nBon dia.", []);
    expect(resolPresidencia(v, p).nom).toBeNull();
    const [g] = segmentaTranscripcio("El president de la Generalitat\nBon dia.", []);
    expect(resolPresidencia(g, p).nom).toBeNull();
    expect(resolPresidencia(t, null).nom).toBeNull();
  });
});
