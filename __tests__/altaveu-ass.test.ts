import { describe, expect, it } from "vitest";
import { edicioPerDefecte, type EdicioClip, type SegmentContext } from "@/lib/altaveu";
import { escapaAss, generarAss, hexAAss, midaAss, paraulesDeLinia, srtDe, tempsAss, vttDe } from "@/lib/altaveu-ass";

const segs: SegmentContext[] = [
  { idx: 0, start: 100, end: 104, text: "Això no és cert, senyora", speaker: "S0", regidorId: "r1", paraules: [[100, 100.4, "Això"], [100.5, 100.8, "no"], [100.9, 101.2, "és"], [101.3, 102, "cert,"], [102.2, 104, "senyora"]] },
  { idx: 1, start: 106, end: 109, text: "Doncs sí que ho és.", speaker: "S1", regidorId: "r2" },
];

function edicio(over: Partial<EdicioClip> = {}, plantilla: "ressaltat" | "caixa" | "classic" | "paraula" = "ressaltat"): EdicioClip {
  const e = edicioPerDefecte({
    inici: 99, fi: 110, format: "9:16", plantilla, segments: segs, ganxo: "Títol {amb} claus",
    regidors: [{ id: "r1", nom: "Maria Puig", linia2: "Portaveu · ERC", color: "#F59E0B" }],
  });
  return { ...e, ...over };
}

describe("Altaveu ASS — utilitats", () => {
  it("colors en &HAABBGGRR amb alfa invertit", () => {
    expect(hexAAss("#FFE500")).toBe("&H0000E5FF");
    expect(hexAAss("#000000", 0.5)).toBe("&H80000000");
    expect(hexAAss("#0F172A", 0)).toBe("&HFF2A170F");
  });
  it("temps en centisegons", () => {
    expect(tempsAss(0)).toBe("0:00:00.00");
    expect(tempsAss(3723.456)).toBe("1:02:03.46");
  });
  it("escapa claus, barres invertides i salts de línia", () => {
    expect(escapaAss("a{b}c\\d\ne")).toBe("a\\{b\\}c＼d\\Ne");
  });
  it("mida ASS = mida × factorAss de la font", () => {
    expect(midaAss(64, "inter", "9:16")).toBeCloseTo(64 * 1.21, 1);
    expect(midaAss(64, "montserrat", "16:9")).toBeCloseTo(64 * 1.562, 1);
  });
  it("paraulesDeLinia usa els temps reals si quadren amb el text", () => {
    const l = { id: "l", inici: 100, fi: 104, text: "Això no\nés cert", paraules: [{ t: "Això", inici: 100, fi: 100.4 }, { t: "no", inici: 100.5, fi: 100.8 }, { t: "és", inici: 101, fi: 101.2 }, { t: "cert", inici: 101.3, fi: 102 }] };
    const r = paraulesDeLinia(l);
    expect(r.mots).toEqual([["Això", "no"], ["és", "cert"]]);
    expect(r.temps[2].inici).toBe(101);
    // Text editat (no quadra): proporcional
    expect(paraulesDeLinia({ ...l, text: "Text diferent" }).temps).toHaveLength(2);
  });
});

describe("Altaveu ASS — fitxer", () => {
  it("capçalera amb la resolució de sortida i sense ajust automàtic", () => {
    const ass = generarAss(edicio(), "9:16");
    expect(ass).toContain("PlayResX: 1080");
    expect(ass).toContain("PlayResY: 1920");
    expect(ass).toContain("WrapStyle: 2");
    const h = generarAss(edicio(), "16:9");
    expect(h).toContain("PlayResX: 1920");
    expect(h).toContain("PlayResY: 1080");
  });

  it("karaoke: un event per paraula amb la paraula activa acolorida, en temps de sortida", () => {
    const e = edicio({ trams: [{ id: "t", inici: 100, fi: 110 }] });
    const ass = generarAss(e, "9:16");
    // La primera paraula comença al segon 0 de la sortida i va en majúscules
    expect(ass).toMatch(/Dialogue: 0,0:00:00\.00,[^,]+,Sub,,0,0,0,,\{\\an5\\pos\(540,\d+\)\}\{\\1c&H15CCFA&\}AIXÒ\{\\r\}/);
    expect(ass).not.toMatch(/Dialogue: [^\n]*,-/);
  });

  it("caixa: BorderStyle 4 amb el color de la caixa a BackColour", () => {
    const ass = generarAss(edicio({}, "caixa"), "9:16");
    const sub = ass.split("\n").find((l) => l.startsWith("Style: Sub,"))!;
    const camps = sub.split(",");
    expect(camps[15]).toBe("4");
    expect(camps[6]).toBe(hexAAss("#0F172A", 0.85));
  });

  it("els elements que cauen en un buit entre trams es divideixen o desapareixen", () => {
    const e = edicio({ trams: [{ id: "a", inici: 100, fi: 102 }, { id: "b", inici: 106, fi: 109 }] });
    const ass = generarAss(e, "9:16");
    for (const l of ass.split("\n").filter((x) => x.startsWith("Dialogue:"))) {
      const [, ini, fi] = l.split(",");
      const s = (t: string) => t.split(":").reduce((acc, p) => acc * 60 + parseFloat(p), 0);
      expect(s(fi)).toBeLessThanOrEqual(5.0001);
      expect(s(fi)).toBeGreaterThan(s(ini));
    }
  });

  it("rètol amb barra del color del grup i ganxo amb el text escapat", () => {
    const ass = generarAss(edicio(), "9:16");
    expect(ass).toContain("Maria Puig");
    expect(ass).toContain("Portaveu · ERC");
    // Color del grup #F59E0B → &H0B9EF5&
    expect(ass).toMatch(/\\1c&H0B9EF5&[^\n]*\\p1\}m 0 0/);
    expect(ass).toContain("Títol \\{amb\\} claus");
  });

  it("barra de progrés animada amb \\clip de tota la durada", () => {
    const e = edicio({ trams: [{ id: "t", inici: 100, fi: 110 }] });
    e.barraProgres = { activat: true, posicio: "baix", color: "#FFFFFF", gruix: 12 };
    const ass = generarAss(e, "9:16");
    expect(ass).toContain("\\t(0,10000,\\clip(0,0,1080,1920))");
  });

  it("subtítols desactivats: cap event de subtítol", () => {
    const e = edicio();
    e.subtitols.activat = false;
    expect(generarAss(e, "9:16")).not.toMatch(/,Sub,,/);
  });
});

describe("Altaveu — SRT i VTT", () => {
  it("temps de sortida i salts de línia conservats", () => {
    const e = edicio({ trams: [{ id: "a", inici: 100, fi: 104 }, { id: "b", inici: 106, fi: 109 }] });
    const srt = srtDe(e);
    expect(srt.startsWith("1\n00:00:00,000 --> ")).toBe(true);
    expect(srt).toContain("Doncs sí que ho és.");
    const vtt = vttDe(e);
    expect(vtt.startsWith("WEBVTT\n\n00:00:00.000 --> ")).toBe(true);
    // La segona frase comença en acabar el primer tram (4 s de sortida)
    expect(vtt).toMatch(/00:00:04\.000 --> /);
  });
});
