import { describe, it, expect } from "vitest";
import {
  ajustarParaulesDivisions,
  argsConversio,
  argsRetall,
  desplacarParaules,
  desplacarTranscripcio,
  errorRetall,
  midaEsperadaPart,
  nombreParts,
  nomPart,
  paraulesCompatibles,
  partsQueFalten,
  partsRebudes,
  pistaParlants,
  planConversio,
  resoldreParlantsExport,
  type ParaulesReunio,
} from "@/lib/municipi-reunions-audio";
import { aplicarCorreccions } from "@/lib/municipi-plens-correccions";
import { correccioTranscripcioSchema } from "@/lib/municipi-plens-ia";
import { transcripcioATxt } from "@/lib/municipi-plens";
import type { PleTranscripcio } from "@/lib/municipi-plens";

const t = (): PleTranscripcio => ({
  idioma: "ca", model: "large-v3", diaritzat: true,
  segments: [
    { start: 0, end: 4, speaker: "SPEAKER_00", text: "Bon dia a tothom." },
    { start: 4.5, end: 10, speaker: "SPEAKER_01", text: "Gràcies. Parlem del pressupost. Sí, d'acord." },
  ],
});

describe("pistaParlants", () => {
  it("sense participants: cap pista", () => {
    expect(pistaParlants(0)).toEqual({ min: null, max: null });
  });
  it("per defecte [n-1, n+2], mínim 1", () => {
    expect(pistaParlants(4)).toEqual({ min: 3, max: 6 });
    expect(pistaParlants(1)).toEqual({ min: 1, max: 3 });
  });
  it("nombre exacte", () => {
    expect(pistaParlants(5, { exacte: true })).toEqual({ min: 5, max: 5 });
  });
  it("els valors explícits sobreescriuen i max ≥ min", () => {
    expect(pistaParlants(4, { min: 2, max: 8 })).toEqual({ min: 2, max: 8 });
    expect(pistaParlants(4, { min: 7 })).toEqual({ min: 7, max: 7 });
    expect(pistaParlants(0, { max: 3 })).toEqual({ min: null, max: 3 });
  });
});

describe("desplaçament pel retall", () => {
  it("suma l'offset a segments i paraules", () => {
    const d = desplacarTranscripcio(t(), 120.5);
    expect(d.segments[0]).toMatchObject({ start: 120.5, end: 124.5 });
    expect(d.segments[1]).toMatchObject({ start: 125, end: 130.5 });
    const p: ParaulesReunio = { versio: 1, segments: [[[0, 0.5, "Bon"], [0.5, 1, "dia"]], null] };
    expect(desplacarParaules(p, 120.5)!.segments).toEqual([[[120.5, 121, "Bon"], [121, 121.5, "dia"]], null]);
  });
  it("offset 0 no toca res", () => {
    const x = t();
    expect(desplacarTranscripcio(x, 0)).toBe(x);
    expect(desplacarParaules(null, 10)).toBeNull();
  });
});

describe("paraules", () => {
  it("compatibles només si s'alineen amb els segments", () => {
    const p: ParaulesReunio = { versio: 1, segments: [[[0, 0.5, "Bon"]], [[5, 6, "Gràcies"]]] };
    expect(paraulesCompatibles(p, t())).toBe(true);
    expect(paraulesCompatibles({ versio: 1, segments: [null] }, t())).toBe(false);
    expect(paraulesCompatibles({ versio: 1, segments: [[[50, 51, "x"]], null] }, t())).toBe(false);
    expect(paraulesCompatibles(null, t())).toBe(false);
  });
  it("una divisió parteix les paraules pel tall", () => {
    const e = { transcripcio: t(), parlantsRegidors: {}, segmentsRegidors: {} };
    const correccions = correccioTranscripcioSchema.parse({
      versio: 1,
      correccions: [{ tipus: "DIVIDIR", segment: 1, textPrimer: "Gràcies. Parlem del pressupost.", textSegon: "Sí, d'acord.", regidorIdSegon: "p2", tallSegons: 8.5 }],
    }).correccions;
    const r = aplicarCorreccions(e, correccions);
    const p: ParaulesReunio = { versio: 1, segments: [[[0, 1, "Bon"]], [[4.6, 5, "Gràcies."], [6, 7, "Parlem"], [8.6, 9, "Sí,"], [9, 9.5, "d'acord."]]] };
    const q = ajustarParaulesDivisions(p, r.transcripcio, correccions)!;
    expect(q.segments).toHaveLength(3);
    expect(q.segments[1]!.map((w) => w[2])).toEqual(["Gràcies.", "Parlem"]);
    expect(q.segments[2]!.map((w) => w[2])).toEqual(["Sí,", "d'acord."]);
    expect(paraulesCompatibles(q, r.transcripcio)).toBe(true);
  });
});

describe("planConversio", () => {
  const f = (id: string, disponible = true) => ({ id, disponible });
  it("primera conversió: tots els originals", () => {
    expect(planConversio([f("a"), f("b")], null, false)).toEqual({ tipus: "SENCER", ids: ["a", "b"] });
  });
  it("ja convertit i sense canvis", () => {
    expect(planConversio([f("a", false), f("b", false)], ["a", "b"], true)).toEqual({ tipus: "CAP" });
  });
  it("fitxer nou afegit després de convertir (originals esborrats)", () => {
    expect(planConversio([f("a", false), f("c")], ["a"], true)).toEqual({ tipus: "AFEGIR", ids: ["c"] });
  });
  it("originals conservats i ordre canviat: es reconstrueix", () => {
    expect(planConversio([f("b"), f("a")], ["a", "b"], true)).toEqual({ tipus: "SENCER", ids: ["b", "a"] });
  });
  it("errors: originals perduts o reordenats", () => {
    expect(planConversio([f("a", false)], null, false).tipus).toBe("ERROR");
    expect(planConversio([f("c"), f("a", false)], ["a"], true).tipus).toBe("ERROR");
    expect(planConversio([], null, false).tipus).toBe("ERROR");
  });
});

describe("arguments d'ffmpeg", () => {
  it("un fitxer: mono 16 kHz mp3 amb normalització opcional", () => {
    const a = argsConversio(["/in.m4a"], "/out.mp3.part", true);
    expect(a).toEqual(expect.arrayContaining(["-i", "/in.m4a", "-vn", "-ac", "1", "-ar", "16000", "-af", "highpass=f=80,dynaudnorm=f=250:g=15", "libmp3lame", "64k"]));
    expect(a.at(-1)).toBe("/out.mp3.part");
    expect(argsConversio(["/in.m4a"], "/o", false)).not.toContain("-af");
  });
  it("diversos fitxers: concat", () => {
    const a = argsConversio(["/a.mp3", "/b.wav"], "/o", false);
    const fc = a[a.indexOf("-filter_complex") + 1];
    expect(fc).toContain("[a0][a1]concat=n=2:v=0:a=1[a]");
    expect(a).toEqual(expect.arrayContaining(["-map", "[a]"]));
  });
  it("retall sense recodificar", () => {
    expect(argsRetall("/t.mp3", "/e.mp3", 60, 3600)).toEqual(expect.arrayContaining(["-ss", "60.000", "-to", "3600.000", "-c", "copy"]));
    expect(argsRetall("/t.mp3", "/e.mp3", null, 100)).not.toContain("-ss");
  });
  it("validació del retall", () => {
    expect(errorRetall(10, 5, null)).toBeTruthy();
    expect(errorRetall(-1, null, null)).toBeTruthy();
    expect(errorRetall(500, null, 400)).toBeTruthy();
    expect(errorRetall(10, 100, 400)).toBeNull();
  });
});

describe("pujades per parts", () => {
  const MB8 = 8 * 1024 * 1024;
  it("nombre i mida de les parts", () => {
    expect(nombreParts(1, MB8)).toBe(1);
    expect(nombreParts(MB8, MB8)).toBe(1);
    expect(nombreParts(MB8 + 1, MB8)).toBe(2);
    expect(midaEsperadaPart(0, MB8 + 1, MB8)).toBe(MB8);
    expect(midaEsperadaPart(1, MB8 + 1, MB8)).toBe(1);
    expect(midaEsperadaPart(2, MB8 + 1, MB8)).toBeNull();
    expect(midaEsperadaPart(-1, 10, MB8)).toBeNull();
    expect(midaEsperadaPart(0.5, 10, MB8)).toBeNull();
  });
  it("marcadors rebuts i pendents", () => {
    expect(nomPart(12)).toBe("part-000012");
    const rebudes = partsRebudes(["meta.json", "data", nomPart(0), nomPart(2), nomPart(9), ".lock"], 4);
    expect(rebudes).toEqual([0, 2]);
    expect(partsQueFalten(rebudes, 4)).toEqual([1, 3]);
  });
});

describe("exportació amb participants", () => {
  it("resol per segment > per veu i deixa les veus sense assignar", () => {
    const x: PleTranscripcio = {
      ...t(),
      segments: [...t().segments, { start: 11, end: 12, speaker: "SPEAKER_02", text: "Hola." }, { start: 13, end: 14, speaker: "SPEAKER_00", text: "Fins ara." }],
    };
    const r = resoldreParlantsExport(x, { SPEAKER_00: "p1", SPEAKER_01: "p2" }, { "1": "p1", "3": "" }, new Map([["p1", "Anna"], ["p2", "Joan"]]));
    const txt = transcripcioATxt(r.transcripcio, r.parlants);
    expect(txt).toContain("Anna:\nBon dia a tothom. Gràcies.");
    expect(txt).toContain("Parlant 3:\nHola.");
    expect(txt).toContain("No identificat:\nFins ara.");
    expect(txt).not.toContain("Joan");
  });
});
