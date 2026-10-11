/**
 * Altaveu v3 · P1 — multicàmera (C11), canvis de pla (C12) i sincronització
 * per correlació d'àudio (D4, senyals sintètics).
 */

import { describe, expect, it } from "vitest";
import {
  anglesSincronitzats,
  canviaAngle,
  creaMulticam,
  divideixPerPlans,
  marcadorsDePlans,
  multicamA,
  rellotgeComu,
  sincronitzaAngles,
  tallaAngle,
  treuMarcadorsPlans,
} from "@/lib/altaveu/accions";
import { edicioPerDefecte, edicioV3Schema, pistaPrincipal, recursosDe, trobaSequencia, vistaSequencia, type ClipMulticam, type ClipVideo, type Edicio, type PistaAudio } from "@/lib/altaveu/edicio";
import { expandeixEdicio } from "@/lib/altaveu/expansors";
import { correlacioCreuada, envolupant, fft, offsetRecurs, sincronitzaOnes } from "@/lib/altaveu/preparacio/sincronia";
import { argsPlansSelect, llindarScdet, llindarSelect, parsePlansSelect } from "@/lib/altaveu/preparacio/plans";

const LIMITS = (id: string) => ({ rA: { inici: 0, fi: 100 }, rB: { inici: 0, fi: 90 }, rC: { inici: 20, fi: 140 } } as Record<string, { inici: number; fi: number }>)[id] ?? null;

function multicam(): { e: Edicio; seq: string; clip: string } {
  const e0 = edicioPerDefecte({ tipus: "buit", format: "16:9" });
  const r = creaMulticam(e0, { nom: "Ple", angles: [{ recursId: "rA", offset: 0, nom: "General", audioMestre: true }, { recursId: "rB", offset: -5 }, { recursId: "rC", offset: 30 }], limits: LIMITS, t: 0 });
  return { e: r.e, seq: r.sequenciaId!, clip: r.clipId! };
}

describe("C11 · multicàmera", () => {
  it("rellotge comú: comença quan tots els angles tenen material", () => {
    const r = rellotgeComu([{ recursId: "rA", offset: 0 }, { recursId: "rB", offset: -5 }, { recursId: "rC", offset: 30 }], LIMITS);
    // material comú (temps de rA): [max(0, 5, -10), min(100, 95, 110)] = [5, 95]
    expect(r.durada).toBe(90);
    expect(r.angles.map((a) => a.offset)).toEqual([5, 0, 35]);
  });

  it("crea la seqüència multicàmera i n'insereix un tram a la principal", () => {
    const { e, seq, clip } = multicam();
    expect(edicioV3Schema.safeParse(e).success).toBe(true);
    const q = trobaSequencia(e, seq)!;
    expect(q.tipus).toBe("multicam");
    expect(q.angles!.map((a) => a.recursId)).toEqual(["rA", "rB", "rC"]);
    expect(q.angles![0].audioMestre).toBe(true);
    expect(vistaSequencia(e, seq).pistes.filter((p) => p.tipus === "video").length).toBe(3);
    const c = pistaPrincipal(e)!.clips[0] as ClipMulticam;
    expect([c.id, c.tipus, c.entrada, c.sortida, c.angle]).toEqual([clip, "multicam", 0, 90, q.angles![0].id]);
    expect(recursosDe(e)).toEqual(["rA", "rB", "rC"]);
    expect(multicamA(e, 10)?.id).toBe(clip);
  });

  it("tall en directe: divideix i posa l'angle al tros nou; a l'inici només canvia l'angle", () => {
    const { e, seq, clip } = multicam();
    const [a1, a2, a3] = trobaSequencia(e, seq)!.angles!;
    const r = tallaAngle(e, clip, 12, a2.id);
    const cs = pistaPrincipal(r.e)!.clips as ClipMulticam[];
    expect(cs.map((c) => [c.angle, c.entrada, c.sortida])).toEqual([
      [a1.id, 0, 12],
      [a2.id, 12, 90],
    ]);
    const r2 = tallaAngle(r.e, r.id!, 30, a3.id);
    expect((pistaPrincipal(r2.e)!.clips as ClipMulticam[]).map((c) => c.angle)).toEqual([a1.id, a2.id, a3.id]);
    expect(tallaAngle(e, clip, 0.05, a3.id).e).not.toBe(e);
    expect((pistaPrincipal(tallaAngle(e, clip, 0.05, a3.id).e)!.clips[0] as ClipMulticam).angle).toBe(a3.id);
    expect(canviaAngle(e, clip, "inexistent")).toBe(e);
    expect(edicioV3Schema.safeParse(r2.e).success).toBe(true);
  });

  it("expansor: vídeo de l'angle i àudio de l'angle mestre", () => {
    const { e, seq, clip } = multicam();
    const [, a2] = trobaSequencia(e, seq)!.angles!;
    const r = tallaAngle(e, clip, 12, a2.id);
    const x = expandeixEdicio(r.e, { ambit: "previsualitzacio", recursos: new Map() });
    const vs = pistaPrincipal(x)!.clips as ClipVideo[];
    expect(vs.map((c) => [c.tipus, c.recursId, c.entrada, c.sortida, c.audio.silenciat])).toEqual([
      ["video", "rA", 5, 17, false],
      ["video", "rB", 12, 90, true],
    ]);
    const am = x.pistes.find((p) => p.id === "p1-multicam-audio") as PistaAudio;
    expect(am.clips.map((c) => [c.id, c.recursId, c.entrada, c.sortida, c.inici])).toEqual([[`${r.id}~am`, "rA", 17, 95, 12]]);
  });

  it("D4: aplica la sincronització als angles", () => {
    const { e, seq } = multicam();
    const s = sincronitzaAngles(e, seq, "rA", { rB: 4, rC: -31 });
    const angles = trobaSequencia(s, seq)!.angles!;
    // offsetRef 5: rB → 5 − 4 = 1; rC → 5 + 31 = 36
    expect(angles.map((a) => a.offset)).toEqual([5, 1, 36]);
    expect(anglesSincronitzats([{ recursId: "rA" }, { recursId: "rB" }], "rA", { rB: 4 }).map((a) => a.offset)).toEqual([0, -4]);
  });
});

describe("C12 · canvis de pla", () => {
  it("parseja la sortida de select i calcula llindars", () => {
    const out = "frame:0    pts:120   pts_time:4.8\nlavfi.scene_score=0.5\nframe:1 pts:130 pts_time:5.2\nframe:2 pts:300 pts_time:12.04\n";
    expect(parsePlansSelect(out)).toEqual([4.8, 12.04]);
    expect(argsPlansSelect("in.mp4", 0.3).join(" ")).toContain("select='gt(scene,0.3)'");
    expect(llindarScdet(0)).toBeGreaterThan(llindarScdet(1));
    expect(llindarSelect(1)).toBeLessThan(llindarSelect(0));
  });
  it("talla als canvis de pla i hi posa marcadors", () => {
    const e = edicioPerDefecte({ tipus: "ple", recursId: "rA", inici: 100, fi: 120 });
    const c = pistaPrincipal(e)!.clips[0];
    const r = divideixPerPlans(e, c.id, [99, 104, 110.5, 119.95]);
    expect((pistaPrincipal(r.e)!.clips as ClipVideo[]).map((x) => [x.entrada, x.sortida])).toEqual([
      [100, 104],
      [104, 110.5],
      [110.5, 120],
    ]);
    const m = marcadorsDePlans(e, { rA: [104, 110.5] });
    expect(m.marcadors.filter((x) => x.tipus === "pla").map((x) => x.t)).toEqual([4, 10.5]);
    expect(marcadorsDePlans(m, { rA: [104] })).toBe(m);
    expect(treuMarcadorsPlans(m).marcadors.length).toBe(0);
  });
});

/** Ona sintètica: trams de veu i cops aleatoris (pics 0-127 a 50 Hz) */
function onaSintetica(segons: number, llavor: number): number[] {
  let x = llavor;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const hz = 50;
  const out: number[] = [];
  let nivell = 0;
  for (let i = 0; i < segons * hz; i++) {
    if (i % 7 === 0) nivell = rnd() < 0.35 ? 5 + rnd() * 10 : 40 + rnd() * 80;
    out.push(Math.min(127, Math.max(0, nivell + (rnd() - 0.5) * 10)));
  }
  return out;
}

describe("D4 · sincronització per correlació d'àudio", () => {
  it("FFT i correlació creuada", () => {
    const re = new Float64Array([1, 2, 3, 4, 0, 0, 0, 0]);
    const im = new Float64Array(8);
    fft(re, im);
    fft(re, im, true);
    expect(Array.from(re).map((v) => Math.round(v * 1e9) / 1e9)).toEqual([1, 2, 3, 4, 0, 0, 0, 0]);
    const a = new Float64Array([0, 0, 1, 0, 0, 0]);
    const b = new Float64Array([1, 0, 0]);
    const { c, zero } = correlacioCreuada(a, b);
    let millor = 0;
    for (let k = 0; k < c.length; k++) if (c[k] > c[millor]) millor = k;
    expect(millor - zero).toBe(2);
    expect(envolupant([1, 2, 3]).length).toBe(3);
  });

  it("troba el desfasament entre dues càmeres amb guany i soroll diferents", () => {
    const hz = 50;
    const llarga = onaSintetica(120, 7);
    // B comença 12,34 s més tard que A (en contingut), amb un altre guany i soroll
    const d = Math.round(12.34 * hz);
    const b = llarga.slice(d, d + 80 * hz).map((v, i) => Math.min(127, Math.max(0, v * 0.6 + ((i * 37) % 11) - 5)));
    const r = sincronitzaOnes({ hz, pics: llarga }, { hz, pics: b })!;
    expect(Math.abs(r.desfasament - 12.34)).toBeLessThan(0.03);
    expect(r.confianca).toBeGreaterThan(0.5);
    // i a l'inrevés
    const r2 = sincronitzaOnes({ hz, pics: b }, { hz, pics: llarga })!;
    expect(Math.abs(r2.desfasament + 12.34)).toBeLessThan(0.03);
    // dues ones sense relació: confiança baixa
    const r3 = sincronitzaOnes({ hz, pics: onaSintetica(60, 1) }, { hz, pics: onaSintetica(60, 99) })!;
    expect(r3.confianca).toBeLessThan(r.confianca);
    // límit de desplaçament
    const r4 = sincronitzaOnes({ hz, pics: llarga }, { hz, pics: b }, { maxDesplacament: 5 })!;
    expect(Math.abs(r4.desfasament)).toBeLessThanOrEqual(5);
    expect(offsetRecurs(12.34, 1000, 0)).toBe(1012.34);
  });
});
