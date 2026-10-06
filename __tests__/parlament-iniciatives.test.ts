/**
 * Iniciatives parlamentàries (part pura): proponents, estat, claus de tràmits,
 * terminis automàtics, idempotència del llistat, filtres, configuració de la
 * sincronització i port de la composició des de parlament.cat (mostres reals).
 */

import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { parseTramitsExpedient, type ExpedientLlista } from "@/lib/parlament-siap-core";
import {
  clausTramits,
  estatIniciativa,
  externalIdTermini,
  hashTramits,
  identificaProponents,
  llegeixFiltresRadar,
  prefixExternalIniciativa,
  publicacionsDeTramits,
  terminisDeTramits,
  tipusTermini,
  type GrupRef,
} from "@/lib/parlament-iniciatives-core";
import { canvisFilaLlistat } from "@/lib/parlament-iniciatives-sync";
import { llegeixConfigSync, volTerminis, afegeixError, resultatBuit, estatFinal } from "@/lib/parlament-sync-tipus";
import { carrecActual, decodeHtml, diputatV1, grupV1, parseFitxa, parseGrup, parseGrupsIndex, parsePeriodes, parsePle, splitNom } from "@/lib/parlament-composicio-web";
import { parseComposicioJson } from "@/lib/parlament-composicio";
import { tornFitxa } from "@/lib/parlament-sync-composicio";

const SIAP = path.join(__dirname, "fixtures", "parlament-siap");
const COMP = path.join(__dirname, "fixtures", "parlament-composicio");
const tramits = (f: string) => parseTramitsExpedient(fs.readFileSync(path.join(SIAP, f), "utf-8"));
const html = (f: string) => decodeHtml(new Uint8Array(fs.readFileSync(path.join(COMP, f))));

const GRUPS: GrupRef[] = [
  { codi: "31", nom: "Grup Parlamentari Socialistes i Units per Avançar", sigles: "PSC-Units" },
  { codi: "1302", nom: "Grup Parlamentari de Junts", sigles: "Junts" },
  { codi: "39", nom: "Grup Parlamentari d'Esquerra Republicana de Catalunya", sigles: "ERC", propi: true },
  { codi: "271", nom: "Grup Parlamentari del Partit Popular de Catalunya", sigles: "PPC" },
  { codi: "36", nom: "Grup Parlamentari de VOX en Cataluña", sigles: "VOX" },
  { codi: "52", nom: "Grup Mixt", sigles: "Mixt" },
];

describe("Proponents", () => {
  it("per sigles entre parèntesis, pel nom complet del grup i pel nom del diputat", () => {
    const diputats = [{ codi: "2700", nomComplet: "Ester Capella i Farré", grupCodi: "39" }];
    expect(identificaProponents("Ester Capella i Farré (GP ERC)", GRUPS, diputats)).toEqual({ grups: ["39"], diputats: ["2700"] });
    expect(identificaProponents("Grup Parlamentari de Junts, Francesc de Dalmases i Thió (GP Junts)", GRUPS, []).grups).toEqual(["1302"]);
    expect(
      identificaProponents(
        "Grup Parlamentari Socialistes i Units per Avançar, Grup Parlamentari d'Esquerra Republicana de Catalunya, Ana Balsera i Marín (GP ERC)",
        GRUPS,
        []
      ).grups
    ).toEqual(["31", "39"]);
    expect(identificaProponents("Xavier X (G Mixt)", GRUPS, []).grups).toEqual(["52"]);
    expect(identificaProponents("Comissió d'Agricultura, Ramaderia, Pesca i Alimentació", GRUPS, []).grups).toEqual([]);
    expect(identificaProponents("Pres. Gralitat. (Govern)", GRUPS, []).grups).toEqual([]);
  });
});

describe("Estat derivat", () => {
  it("cobreix obertes, tancades i sense detall", () => {
    expect(estatIniciativa({})).toBe("SENSE_DETALL");
    expect(estatIniciativa({ detallAt: new Date() })).toBe("TRAMITACIO");
    expect(estatIniciativa({ situacioCodi: "CP", cloendaCodi: "11" })).toBe("APROVADA");
    expect(estatIniciativa({ situacio: "Cloenda política", cloenda: "Resposta", dataCloenda: "2025-01-15" })).toBe("RESPOSTA");
    expect(estatIniciativa({ detallAt: new Date(), darrerTramit: "Publicació de la retirada per escrit (iniciativa)" })).toBe("RETIRADA");
    expect(estatIniciativa({ situacioCodi: "CP", cloenda: "Rebuig" })).toBe("REBUTJADA");
    expect(estatIniciativa({ situacioCodi: "CP" })).toBe("TANCADA");
  });
});

describe("Tràmits: claus estables i idempotència", () => {
  it("les claus són estables i distingeixen tràmits repetits", () => {
    const t = tramits("tramits-250-00700-15.html");
    const a = clausTramits(t);
    const b = clausTramits(tramits("tramits-250-00700-15.html"));
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
    expect(hashTramits(t)).toBe(hashTramits(tramits("tramits-250-00700-15.html")));
    expect(hashTramits(t)).not.toBe(hashTramits(t.slice(0, -1)));
    // Afegir un tràmit al final no canvia les claus dels anteriors
    expect(clausTramits([...t, { data: "2026-10-06", descripcio: "Nou", publicacio: null }]).slice(0, t.length)).toEqual(a);
  });

  it("publicacions úniques amb enllaç", () => {
    const p = publicacionsDeTramits(tramits("tramits-200-00012-15.html"));
    expect(p[0]).toEqual({ text: "BOPC 166 T", url: "https://www.parlament.cat/document/bopc/427297846.pdf#page=5", data: "2025-03-03" });
    expect(p.filter((x) => x.text === "BOPC 166 T")).toHaveLength(1);
    expect(p.some((x) => x.text.startsWith("DOGC"))).toBe(true);
  });

  it("una mateixa fila del cercador dues vegades no genera canvis", () => {
    const f: ExpedientLlista = { numTram: "317-00313/15", dataObertura: "2026-10-05", titol: "Pregunta", comissio: null, proponents: "Ester Capella i Farré (GP ERC)", url: null };
    const prop = { proponentsGrups: ["39"], proponentsDiputats: [], propia: true };
    const desada = { titol: "Pregunta", organ: null, proponents: f.proponents, dataObertura: new Date("2026-10-05T00:00:00Z"), propia: true, proponentsGrups: ["39"] };
    expect(canvisFilaLlistat(desada, f, prop)).toBeNull();
    expect(canvisFilaLlistat({ ...desada, titol: "Antic" }, f, prop)).toEqual({ titol: "Pregunta" });
    expect(canvisFilaLlistat({ ...desada, propia: false, proponentsGrups: [] }, f, prop)).toMatchObject({ propia: true, proponentsGrups: ["39"] });
    // Una fila sense proponents no esborra els desats
    expect(canvisFilaLlistat(desada, { ...f, proponents: null }, { proponentsGrups: [], proponentsDiputats: [], propia: false })).toBeNull();
  });
});

describe("Terminis automàtics", () => {
  it("«15 dies hàbils (del … al …)» → termini a les 23:59 de Madrid de l'últim dia", () => {
    const t = terminisDeTramits({ numTram: "314-01000/15", titol: "Pregunta sobre hepatitis", tipologia: "314" }, tramits("tramits-314-01000-15.html"));
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ n: 1, tipus: "RESPOSTA_GOVERN" });
    expect(t[0].data.toISOString()).toBe("2024-11-11T22:59:00.000Z"); // hivern: UTC+1
    expect(t[0].titol).toBe("Resposta del Govern · 314-01000/15 · Pregunta sobre hepatitis");
    expect(t[0].descripcio).toContain("15 dies hàbils (del 21.10.2024 al 11.11.2024)");
  });

  it("esmenes i pròrrogues, amb ordinal estable i títol ≤ 300", () => {
    const t = terminisDeTramits({ numTram: "250-00700/15", titol: "x".repeat(400), tipologia: "250" }, tramits("tramits-250-00700-15.html"));
    expect(t.map((x) => [x.n, x.tipus])).toEqual([[1, "ESMENES"], [2, "PRORROGA"], [3, "PRORROGA"]]);
    expect(t[0].data.toISOString()).toBe("2025-09-09T21:59:00.000Z"); // estiu: UTC+2
    expect(t.every((x) => x.titol.length <= 300)).toBe(true);
  });

  it("text lliure del termini i identificadors externs", () => {
    const [t] = terminisDeTramits({ numTram: "250-00001/15", titol: "PR", tipologia: "250" }, [
      { data: "2026-09-30", descripcio: "Obertura del termini de presentació d'esmenes", publicacio: null, termini: { dies: 15, habils: true, inici: "2026-10-01", fi: "2026-10-21", ultima: false, text: "15 dies hàbils (del 01/10/2026 al 21/10/2026)" } },
    ]);
    expect(t.data.toISOString()).toBe("2026-10-21T21:59:00.000Z");
    expect(externalIdTermini("esp1", "250-00001/15", 1)).toBe("parl:esp1:250-00001/15:1");
    expect(externalIdTermini("esp1", "250-00001/15", 1).startsWith(prefixExternalIniciativa("esp1", "250-00001/15"))).toBe(true);
    expect(tipusTermini("Publicació de la iniciativa", "320")).toBe("RESPOSTA_GOVERN");
  });

  it("configuració: de quines iniciatives es creen terminis", () => {
    expect(llegeixConfigSync(null)).toEqual({ auto: true, terminis: "PROPIES_I_SEGUIDES", legislaturesHistoric: [] });
    expect(llegeixConfigSync({ auto: false, terminis: "XYZ" })).toEqual({ auto: false, terminis: "PROPIES_I_SEGUIDES", legislaturesHistoric: [] });
    expect(llegeixConfigSync({ legislaturesHistoric: ["13", 12, "xx", "13"] }).legislaturesHistoric).toEqual(["13", "12"]);
    const cfg = llegeixConfigSync({ terminis: "SEGUIDES" });
    expect(volTerminis(cfg, { propia: true, seguida: false })).toBe(false);
    expect(volTerminis(cfg, { propia: false, seguida: true })).toBe(true);
    expect(volTerminis({ terminis: "CAP" }, { propia: true, seguida: true })).toBe(false);
  });
});

describe("Filtres del radar i resultat de sincronització", () => {
  it("llegeix i acota els filtres", () => {
    const f = llegeixFiltresRadar(new URLSearchParams("q=habitatge&tipologia=314,abc,250&estat=OBERTES&propies=1&mida=9999&pagina=-3&ordre=xx"));
    expect(f).toMatchObject({ q: "habitatge", tipologia: ["314", "250"], estat: "OBERTES", propies: true, seguides: false, mida: 100, pagina: 1, ordre: "recents" });
    expect(llegeixFiltresRadar(new URLSearchParams("estat=INVENTAT")).estat).toBeNull();
  });

  it("errors limitats i estat final", () => {
    const r = resultatBuit();
    expect(estatFinal(r)).toBe("OK");
    for (let i = 0; i < 80; i++) afegeixError(r, "e".repeat(500));
    expect(r.errors).toHaveLength(50);
    expect(r.errors[0].length).toBeLessThanOrEqual(301);
    expect(estatFinal(r)).toBe("AMB_ERRORS");
  });
});

describe("Composició des de parlament.cat (port de scripts/parlament-composicio.py)", () => {
  const esperat = JSON.parse(fs.readFileSync(path.join(COMP, "esperat-python.json"), "utf-8"));

  it("grups i membres coincideixen amb la sortida de l'script", () => {
    const idx = parseGrupsIndex(html("grups.html"), "15");
    expect(idx.map((g) => [g.codi, g.sigles])).toEqual([
      ["31", "PSC-Units"], ["1302", "Junts"], ["39", "ERC"], ["271", "PPC"], ["36", "VOX"], ["1301", "Comuns"], ["1347", "CUP-DT"], ["52", "Mixt"],
    ]);
    expect(parseGrupsIndex(html("grups.html"), "14")).toEqual([]);
    const g31 = grupV1(idx[0], parseGrup(html("grup-31.html")), "15");
    const e31 = esperat.grups.find((g: { codi: string }) => g.codi === "31");
    for (const k of ["codi", "nom", "sigles", "color", "tipus", "nDiputats", "carrecs", "url"]) expect((g31 as unknown as Record<string, unknown>)[k], k).toEqual(e31[k]);
    const g52 = grupV1(idx[7], parseGrup(html("grup-52.html")), "15");
    expect(g52).toMatchObject({ tipus: "MIXT", nDiputats: esperat.grups.find((g: { codi: string }) => g.codi === "52").nDiputats });
    expect(parsePle(html("ple.html")).size).toBe(esperat.nDiputats);
  });

  it("fitxa del diputat igual que l'script (camps del format v1)", () => {
    const info = parseGrup(html("grup-31.html"));
    const d = diputatV1("1602", "31", info.membres.find((m) => m.codi === "1602")!, parseFitxa(html("diputat-1602.html"), "1602"));
    const e = esperat.diputats[0];
    for (const k of ["codi", "nom", "cognoms", "nomComplet", "grupCodi", "circumscripcio", "partit", "carrecGrup", "dataAlta", "email", "web", "xarxes", "biografia", "url"]) {
      expect((d as unknown as Record<string, unknown>)[k], k).toEqual(e[k]);
    }
    expect(d.carrecs).toEqual(e.carrecs.map((c: Record<string, unknown>) => ({ organ: c.organ, carrec: c.carrec, desde: c.desde, fins: c.fins })));
    // El resultat passa la validació de la importació
    const parsed = parseComposicioJson({ versio: 1, legislatura: 15, grups: [], diputats: [d] });
    expect(parsed.errors).toEqual([]);
    expect(parsed.diputats[0]).toMatchObject({ codi: "1602", grupCodi: "31", circumscripcio: "Barcelona" });
  });

  it("utilitats: períodes, càrrec actual, noms i torns", () => {
    const p = parsePeriodes("Membre. Alta: 10.06.2024, BOPC, 3. Baixa: 19.08.2024. President. Alta: 19.08.2024.");
    expect(p).toEqual([
      { carrec: "Membre", desde: "2024-06-10", fins: "2024-08-19" },
      { carrec: "President", desde: "2024-08-19", fins: null },
    ]);
    expect(carrecActual(p)).toEqual({ carrec: "President", alta: "2024-06-10" });
    expect(splitNom("Ferran Pedret i Santos")).toEqual({ nom: "Ferran", cognoms: "Pedret i Santos" });
    expect(splitNom("M. Àngels Planas i Crous")).toEqual({ nom: "M. Àngels", cognoms: "Planas i Crous" });
    const torns = new Set(Array.from({ length: 200 }, (_, i) => tornFitxa(String(1000 + i))));
    expect(torns.size).toBe(7);
  });
});
