/**
 * Altaveu · qualitat de la previsualització (components/altaveu/motor/Qualitat.ts):
 * comença alt, només baixa amb pèrdues reals, torna a pujar, modes fixos,
 * mida del llenç (DPR) i tria de fitxer (font / 540p / 360p), també a mòbil.
 */

import { describe, expect, it } from "vitest";
import { ControlQualitat, MAX_DPR, MAX_PIXELS_LLENC, NIVELLS_QUALITAT, midaLlenc, triaUrlVideo } from "@/components/altaveu/motor/Qualitat";

function reprodueix(q: ControlQualitat, n: number, ms: number, ara = { v: 0 }) {
  for (let i = 0; i < n; i++) q.registra(ms, (ara.v += ms));
  return ara;
}

describe("escalat adaptatiu (mode Auto)", () => {
  it("comença a la màxima qualitat, també en dispositius modestos", () => {
    const q = new ControlQualitat();
    expect(q.nivell).toBe(0);
    expect(q.actual).toEqual({ escala: 1, simplifica: false });
  });
  it("una pantalla de 120 Hz amb algun fotograma a 60 no és una pèrdua", () => {
    const q = new ControlQualitat();
    const ara = { v: 0 };
    for (let i = 0; i < 2000; i++) q.registra(i % 3 === 0 ? 16.7 : 8.3, (ara.v += 10));
    expect(q.nivell).toBe(0);
  });
  it("pauses, seeks i la pestanya amagada no baixen la qualitat", () => {
    const q = new ControlQualitat();
    const ara = { v: 0 };
    for (let i = 0; i < 50; i++) {
      reprodueix(q, 10, 16.7, ara);
      q.registra(2000, (ara.v += 2000)); // pestanya amagada / pausa
      q.reinicia(); // seek o espera de dades
      reprodueix(q, 3, 60, ara); // els primers fotogrames després d'un salt són lents
    }
    expect(q.nivell).toBe(0);
  });
  it("baixa amb pèrdues sostingudes, els efectes cars només a l'últim nivell, i torna a pujar", () => {
    const q = new ControlQualitat();
    const ara = reprodueix(q, 200, 16.7);
    reprodueix(q, 400, 45, ara);
    expect(q.nivell).toBeGreaterThan(0);
    expect(q.reduida).toBe(true);
    for (let i = 0; i < NIVELLS_QUALITAT.length - 1; i++) expect(NIVELLS_QUALITAT[i].simplifica).toBe(false);
    reprodueix(q, 3000, 16.7, ara);
    expect(q.nivell).toBe(0);
  });
  it("modes fixos: no s'adapten", () => {
    const q = new ControlQualitat({ mode: "completa" });
    reprodueix(q, 3000, 60);
    expect(q.actual.escala).toBe(1);
    q.setMode("baixa");
    expect(q.actual).toEqual({ escala: 0.5, simplifica: true });
    q.setMode("mitja");
    expect(q.actual.escala).toBe(0.75);
    expect(q.reduida).toBe(false);
  });
});

describe("mida del llenç", () => {
  it("respecta el DPR (fins a 2×) i la mida visible", () => {
    expect(midaLlenc(360, 640, 1, 1, MAX_PIXELS_LLENC)).toEqual({ w: 360, h: 640 });
    expect(midaLlenc(360, 640, 2, 1, MAX_PIXELS_LLENC)).toEqual({ w: 720, h: 1280 });
    // un mòbil 3×: es pinta a 2× (abans 1,5× i, a més, un nivell avall)
    expect(midaLlenc(360, 640, 3, 1, MAX_PIXELS_LLENC)).toEqual({ w: 360 * MAX_DPR, h: 640 * MAX_DPR });
  });
  it("limita els píxels totals mantenint la proporció", () => {
    const m = midaLlenc(1600, 900, 2, 1, MAX_PIXELS_LLENC);
    expect(m.w * m.h).toBeLessThanOrEqual(MAX_PIXELS_LLENC * 1.01);
    expect(m.w / m.h).toBeCloseTo(16 / 9, 2);
  });
});

describe("tria del fitxer de vídeo", () => {
  const urls = { font: "/font.mp4", proxy: "/p540.mp4", "proxy-360": "/p360.mp4" } as const;
  const tots = (t: keyof typeof urls) => urls[t];
  const base = { qualitat: "reproduccio" as const, mode: "auto" as const, rendiment: false, mobil: false, feble: false };
  it("Auto: la font a l'escriptori, el 540p a mòbil (abans 360p) i en dispositius febles", () => {
    expect(triaUrlVideo(tots, base)).toBe("/font.mp4");
    expect(triaUrlVideo(tots, { ...base, mobil: true })).toBe("/p540.mp4");
    expect(triaUrlVideo(tots, { ...base, feble: true })).toBe("/p540.mp4");
  });
  it("en pausa / zoom: el de més resolució disponible", () => {
    expect(triaUrlVideo(tots, { ...base, qualitat: "alta", mobil: true, mode: "auto" })).toBe("/font.mp4");
    expect(triaUrlVideo((t) => (t === "font" ? null : urls[t]), { ...base, qualitat: "alta" })).toBe("/p540.mp4");
  });
  it("modes i mode rendiment", () => {
    expect(triaUrlVideo(tots, { ...base, mode: "baixa" })).toBe("/p360.mp4");
    expect(triaUrlVideo(tots, { ...base, mode: "mitja" })).toBe("/p540.mp4");
    expect(triaUrlVideo(tots, { ...base, mode: "completa", mobil: true })).toBe("/font.mp4");
    expect(triaUrlVideo(tots, { ...base, rendiment: true })).toBe("/p360.mp4");
    // si falta un fitxer, el següent
    expect(triaUrlVideo((t) => (t === "proxy-360" ? null : urls[t]), { ...base, mode: "baixa" })).toBe("/p540.mp4");
  });
});
