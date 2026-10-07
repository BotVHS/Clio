import { describe, expect, it } from "vitest";
import {
  argsFfmpegVideo, configDescarrega, esCandidat, esperaReintentMs, nomSegur, normalitzaDirArrel, ordenaCua, rutaVideo, type FilaVideo,
} from "@/lib/parlament-videos-descarrega-core";

const ARA = new Date("2026-10-07T10:00:00Z");
const cfg = configDescarrega({});

function fila(p: Partial<FilaVideo> = {}): FilaVideo {
  return { id: "x", videoId: "123", data: new Date("2026-10-01T08:00:00Z"), signes: false, urlHls: "https://h/x.m3u8", ambit: "PLE", fitxerEstat: null, fitxerIntents: 0, updatedAt: null, ...p };
}

describe("rutaVideo", () => {
  it("Ple: Plens/any/mes", () => {
    const r = rutaVideo({ videoId: "999", titol: "Ple del Parlament", data: new Date("2026-03-04T09:00:00Z"), ambit: "PLE", numSessio: "53" });
    expect(r.carpetes).toEqual(["Plens", "2026", "03 - Març"]);
    expect(r.fitxer).toBe("2026-03-04 - Sessió 53 - Ple del Parlament [999].mp4");
  });
  it("Comissió: Comissions/comissió/any/mes, noms segurs", () => {
    const r = rutaVideo({ videoId: "1", titol: "Sessió 12: compareixença", data: new Date("2025-12-31T23:30:00Z"), ambit: "COMISSIONS", organNom: "Comissió d'Economia / Hisenda", numSessio: "12" });
    // 00:30 a Barcelona → 1 de gener
    expect(r.carpetes).toEqual(["Comissions", "Comissió d'Economia - Hisenda", "2026", "01 - Gener"]);
    expect(r.fitxer).toBe("2026-01-01 - Sessió 12 - compareixença [1].mp4");
  });
});

describe("utilitats", () => {
  it("nomSegur i dir arrel", () => {
    expect(nomSegur("  ..a/b:c*  ")).toBe("a-b - c");
    expect(nomSegur("")).toBe("Sense nom");
    expect(normalitzaDirArrel("../../etc")).toBe("etc");
    expect(normalitzaDirArrel(undefined)).toBe("drive/parlament");
  });
  it("ffmpeg copia sense recodificar amb faststart", () => {
    const a = argsFfmpegVideo("u", "o.mp4");
    expect(a).toContain("+faststart");
    expect(a[a.indexOf("-c") + 1]).toBe("copy");
    expect(a[a.length - 1]).toBe("o.mp4");
  });
});

describe("esCandidat", () => {
  it("nou, amb HLS i no d'avui", () => {
    expect(esCandidat(fila(), cfg, ARA)).toBe(true);
    expect(esCandidat(fila({ urlHls: null }), cfg, ARA)).toBe(false);
    expect(esCandidat(fila({ data: new Date("2026-10-07T07:00:00Z") }), cfg, ARA)).toBe(false);
    expect(esCandidat(fila({ signes: true }), cfg, ARA)).toBe(false);
  });
  it("completat només si el fitxer ha desaparegut; errors amb espera", () => {
    expect(esCandidat(fila({ fitxerEstat: "COMPLETAT" }), cfg, ARA, true)).toBe(false);
    expect(esCandidat(fila({ fitxerEstat: "COMPLETAT" }), cfg, ARA, false)).toBe(true);
    expect(esCandidat(fila({ fitxerEstat: "PENDENT" }), cfg, ARA)).toBe(false);
    expect(esCandidat(fila({ fitxerEstat: "ERROR", fitxerIntents: 2, updatedAt: new Date(ARA.getTime() - 3600_000) }), cfg, ARA)).toBe(false);
    expect(esCandidat(fila({ fitxerEstat: "ERROR", fitxerIntents: 2, updatedAt: new Date(ARA.getTime() - esperaReintentMs(2)) }), cfg, ARA)).toBe(true);
    expect(esCandidat(fila({ fitxerEstat: "ERROR", fitxerIntents: 5 }), cfg, ARA)).toBe(false);
  });
  it("àmbits configurables", () => {
    const c = configDescarrega({ PARLAMENT_VIDEOS_AMBITS: "ple" });
    expect(esCandidat(fila({ ambit: "COMISSIONS" }), c, ARA)).toBe(false);
  });
});

it("ordenaCua: més nou primer i, el mateix dia, el Ple", () => {
  const o = ordenaCua([
    { id: "a", data: new Date("2026-09-01T10:00:00Z"), ambit: "PLE" as const },
    { id: "b", data: new Date("2026-09-02T15:00:00Z"), ambit: "COMISSIONS" as const },
    { id: "c", data: new Date("2026-09-02T08:00:00Z"), ambit: "PLE" as const },
  ]);
  expect(o.map((x) => x.id)).toEqual(["c", "b", "a"]);
});
