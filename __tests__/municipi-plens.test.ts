import { describe, it, expect } from "vitest";
import {
  agruparTorns,
  esUrlPublica,
  formatTemps,
  formatTempsSrt,
  nomParlant,
  normalitzarSortidaRunpod,
  parseYoutubeUrls,
  transcripcioASrt,
  youtubeIdFromUrl,
} from "@/lib/municipi-plens";

describe("youtubeIdFromUrl", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtube.com/watch?v=dQw4w9WgXcQ&t=120s&list=PL1", "dQw4w9WgXcQ"],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?si=abc", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/live/dQw4w9WgXcQ?feature=share", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
  ])("%s", (url, id) => {
    expect(youtubeIdFromUrl(url)).toBe(id);
  });

  it.each([
    "https://vimeo.com/123",
    "https://www.youtube.com/channel/UC123",
    "https://evil.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ",
    "javascript:alert(1)",
    "https://youtu.be/curt",
    "",
  ])("rebutja %s", (url) => {
    expect(youtubeIdFromUrl(url)).toBeNull();
  });
});

describe("parseYoutubeUrls", () => {
  it("separa vàlids (sense repetits) i invàlids", () => {
    const r = parseYoutubeUrls("https://youtu.be/dQw4w9WgXcQ\nhola\n https://www.youtube.com/watch?v=dQw4w9WgXcQ , https://youtu.be/aaaaaaaaaaa");
    expect(r.ids).toEqual(["dQw4w9WgXcQ", "aaaaaaaaaaa"]);
    expect(r.invalids).toEqual(["hola"]);
  });
});

describe("temps", () => {
  it("formatTemps", () => {
    expect(formatTemps(65)).toBe("1:05");
    expect(formatTemps(3725)).toBe("1:02:05");
    expect(formatTemps(-3)).toBe("0:00");
  });
  it("formatTempsSrt", () => {
    expect(formatTempsSrt(3725.5)).toBe("01:02:05,500");
  });
});

describe("transcripció", () => {
  const segs = [
    { start: 0, end: 2, speaker: "SPEAKER_00", text: "Bon dia." },
    { start: 2.5, end: 5, speaker: "SPEAKER_00", text: "Comencem el ple." },
    { start: 5.2, end: 8, speaker: "SPEAKER_01", text: "Gràcies." },
    { start: 20, end: 22, speaker: "SPEAKER_01", text: "Una altra intervenció." },
  ];

  it("agrupa segments consecutius del mateix parlant", () => {
    const t = agruparTorns(segs);
    expect(t).toHaveLength(3);
    expect(t[0]).toMatchObject({ speaker: "SPEAKER_00", start: 0, end: 5, text: "Bon dia. Comencem el ple.", segments: [0, 1] });
    expect(t[2].start).toBe(20);
  });

  it("noms de parlants", () => {
    expect(nomParlant("SPEAKER_00", {})).toBe("Parlant 1");
    expect(nomParlant("SPEAKER_01", { SPEAKER_01: "Alcaldessa" })).toBe("Alcaldessa");
    expect(nomParlant(null, {})).toBe("Parlant desconegut");
  });

  it("exporta SRT amb el nom del parlant", () => {
    const srt = transcripcioASrt({ idioma: "ca", model: "large-v3", diaritzat: true, segments: segs.slice(0, 1) }, { SPEAKER_00: "Alcalde" });
    expect(srt).toBe("1\n00:00:00,000 --> 00:00:02,000\nAlcalde: Bon dia.");
  });

  it("normalitza la sortida del worker", () => {
    const t = normalitzarSortidaRunpod({
      language: "ca",
      model: "large-v3",
      segments: [{ start: 0, end: 1, text: " Hola ", speaker: "SPEAKER_00" }, { start: "x", end: 1, text: "mal" }, { start: 1, end: 2, text: "  " }],
    });
    expect(t).toEqual({ idioma: "ca", model: "large-v3", diaritzat: true, segments: [{ start: 0, end: 1, text: "Hola", speaker: "SPEAKER_00" }] });
    expect(normalitzarSortidaRunpod({ error: "x" })).toBeNull();
  });
});

describe("esUrlPublica", () => {
  it.each([
    ["https://clio.exemple.cat", true],
    ["http://8.8.8.8:3000", true],
    ["http://192.168.1.50:3638", false],
    ["http://10.0.0.2", false],
    ["http://172.20.1.1", false],
    ["http://localhost:3000", false],
    ["http://nas.local", false],
    ["ftp://clio.exemple.cat", false],
    ["", false],
  ])("%s → %s", (url, ok) => {
    expect(esUrlPublica(url)).toBe(ok);
  });
});
