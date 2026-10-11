import { describe, expect, it } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import recursosFixture from "../__fixtures__/altaveu/recursos.json";
import type { ClipAudio, ClipVideo, EdicioV2, PistaAudio, PistaVideo } from "@/lib/altaveu/edicio";
import {
  avaluaCorba,
  avaluaKeyframes,
  corbaDucking,
  dbALineal,
  duradaClip,
  duradaProjecte,
  easing,
  fiClip,
  intervalsVeu,
  liniesALaLiniaDeTemps,
  tLiniaDe,
  tRecursDe,
} from "@/lib/altaveu/temps";

const E = fixture as unknown as EdicioV2;
const clona = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const RECURSOS = new Map((recursosFixture as Array<{ id: string; parla?: Array<[number, number]> | null }>).map((r) => [r.id, r]));
const principal = (e: EdicioV2) => (e.pistes[0] as PistaVideo).clips;

describe("durades", () => {
  it("duradaClip, fiClip i duradaProjecte", () => {
    const [cA, cB, cD] = principal(E);
    expect(duradaClip(cA)).toBe(8.5);
    expect(fiClip(cB)).toBe(14);
    expect(duradaClip(cD)).toBe(4);
    expect(duradaProjecte(E)).toBe(20.5);
    const rapid = { ...(cA as ClipVideo), velocitat: 2 };
    expect(duradaClip(rapid)).toBe(4.25);
  });
});

describe("temps del recurs ↔ línia de temps", () => {
  it("tRecursDe i tLiniaDe són inverses (amb velocitat)", () => {
    const cB = principal(E)[1] as ClipVideo;
    expect(tRecursDe(cB, 8)).toBe(1003);
    expect(tRecursDe(cB, 10.5)).toBe(1005.5);
    expect(tLiniaDe(cB, 1005.5)).toBe(10.5);
    const lent = { ...cB, velocitat: 0.5 };
    expect(tRecursDe(lent, 10)).toBe(1004);
    expect(tLiniaDe(lent, 1004)).toBe(10);
  });

  it("un fotograma congelat sempre mostra tRecurs", () => {
    const cF = principal(E)[3] as Extract<ReturnType<typeof principal>[number], { tipus: "fotograma" }>;
    expect(tRecursDe(cF, 18)).toBe(1009);
    expect(tRecursDe(cF, 19.4)).toBe(1009);
    expect(tLiniaDe(cF, 1009)).toBe(18);
  });
});

describe("easing i fotogrames clau", () => {
  it("corbes fixes (mateixes que GLSL i ffmpeg)", () => {
    expect(easing("lineal", 0.25)).toBe(0.25);
    expect(easing("suau", 0.5)).toBe(0.5);
    expect(easing("suau", 0.25)).toBeCloseTo(0.25 * 0.25 * (3 - 0.5));
    expect(easing("entrada", 0.5)).toBe(0.25);
    expect(easing("sortida", 0.5)).toBe(0.75);
    expect(easing("constant", 0.999)).toBe(0);
    expect(easing("constant", 1)).toBe(1);
    for (const i of ["lineal", "suau", "entrada", "sortida"] as const) {
      expect(easing(i, -1)).toBe(0);
      expect(easing(i, 2)).toBe(1);
    }
  });

  it("avaluaKeyframes: base, extrems i interpolació cap al següent", () => {
    const kfs = [
      { t: 1, v: 10, interp: "lineal" as const },
      { t: 3, v: 20, interp: "constant" as const },
      { t: 5, v: 0, interp: "lineal" as const },
    ];
    expect(avaluaKeyframes(undefined, 2, 7)).toBe(7);
    expect(avaluaKeyframes([], 2, 7)).toBe(7);
    expect(avaluaKeyframes(kfs, 0, 7)).toBe(10);
    expect(avaluaKeyframes(kfs, 2, 7)).toBe(15);
    expect(avaluaKeyframes(kfs, 4.9, 7)).toBe(20);
    expect(avaluaKeyframes(kfs, 5, 7)).toBe(0);
    expect(avaluaKeyframes(kfs, 9, 7)).toBe(0);
    expect(avaluaKeyframes([{ t: 0, v: 3, interp: "suau" }], 9, 7)).toBe(3);
  });
});

describe("liniesALaLiniaDeTemps", () => {
  it("projecta les línies lligades a clips, retalla i amaga les de fora", () => {
    const l = liniesALaLiniaDeTemps(E);
    expect(l.map((x) => x.id)).toEqual(["l1", "l2", "l3", "l5"]);
    const [l1, l2, l3, l5] = l;
    // l1 comença abans de l'entrada de cA (1831.5 < 1832): es retalla a 0
    expect([l1.inici, l1.fi]).toEqual([0, 2]);
    expect(l1.paraules?.[0]).toEqual({ t: "no", inici: 0.4, fi: 0.8 });
    expect([l2.inici, l2.fi]).toEqual([2.1, 4.5]);
    // cB: entrada 1003 a inici 8
    expect([l3.inici, l3.fi]).toEqual([8.5, 11]);
    // sense clip: temps de la línia de temps
    expect([l5.inici, l5.fi]).toEqual([15.2, 17]);
  });

  it("escala per la velocitat del clip", () => {
    const e = clona(E);
    const cB = principal(e)[1] as ClipVideo;
    cB.velocitat = 2;
    const l3 = liniesALaLiniaDeTemps(e).find((x) => x.id === "l3")!;
    expect([l3.inici, l3.fi]).toEqual([8.25, 9.5]);
  });
});

describe("ducking", () => {
  it("intervals de veu fusionats (clips de rol veu i pistes de veu)", () => {
    const ivs = intervalsVeu(E, RECURSOS);
    // cA: parla [1831.5,1836.5],[1837,1840.4] → [0,4.5],[5,8.4] (buit de 0.5 > 0.4: no es fusionen)
    // cB: [1003.5,1006] → [8.5,11] (buit de 0.1 amb l'anterior: es fusiona)
    // cC (PiP, rC sense parla): tot el clip [3,8] · cG (veu en off): [15.2,19.6]
    expect(ivs).toEqual([
      [0, 11],
      [15.2, 19.6],
    ]);
  });

  it("corba amb atac, alliberament i ajustos manuals", () => {
    const sense = clona(E);
    delete sense.ducking.ajustos;
    const c = corbaDucking(sense, RECURSOS);
    expect(c).toEqual([
      { t: 0, db: -14 },
      { t: 11, db: -14 },
      { t: 11.5, db: 0 },
      { t: 15.05, db: 0 },
      { t: 15.2, db: -14 },
      { t: 19.6, db: -14 },
      { t: 20.1, db: 0 },
    ]);
    expect(avaluaCorba(c, 5)).toBe(-14);
    expect(avaluaCorba(c, 11.25)).toBe(-7);
    expect(avaluaCorba(c, 13)).toBe(0);
    // Ajust de −2 dB a t = 19: constant fora (tota la corba baixa 2 dB)
    const amb = corbaDucking(E, RECURSOS);
    expect(avaluaCorba(amb, 13)).toBe(-2);
    expect(avaluaCorba(amb, 5)).toBe(-16);
  });

  it("desactivat: corba buida; sense veu: només els ajustos manuals", () => {
    const e = clona(E);
    e.ducking.activat = false;
    expect(corbaDucking(e, RECURSOS)).toEqual([]);
    const muda = clona(E);
    for (const p of muda.pistes) for (const c of p.clips as Array<ClipVideo | ClipAudio>) if ("audio" in c) c.audio.silenciat = true;
    expect(corbaDucking(muda, RECURSOS)).toEqual([{ t: 19, db: -2 }]);
    // (memoritzada per objecte: una edició nova, no una mutació)
    const mudaSense = clona(muda);
    delete mudaSense.ducking.ajustos;
    expect(corbaDucking(mudaSense, RECURSOS)).toEqual([]);
  });

  it("respecta pistes silenciades i el solo", () => {
    const e = clona(E);
    (e.pistes.find((p) => p.id === "pA1") as PistaAudio).silenciada = true;
    expect(intervalsVeu(e, RECURSOS)).toEqual([[0, 11]]);
    const s = clona(E);
    (s.pistes.find((p) => p.id === "pA2") as PistaAudio).solo = true;
    expect(intervalsVeu(s, RECURSOS)).toEqual([]);
  });

  it("dbALineal", () => {
    expect(dbALineal(0)).toBe(1);
    expect(dbALineal(-6)).toBeCloseTo(0.501, 3);
    expect(dbALineal(-60)).toBe(0);
  });
});
