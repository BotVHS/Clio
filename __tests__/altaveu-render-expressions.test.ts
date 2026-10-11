import { describe, expect, it } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import recursosFixture from "../__fixtures__/altaveu/recursos.json";
import marcaFixture from "../__fixtures__/altaveu/marca.json";
import type { Clip, ClipAdhesiu, ClipVisual, EdicioV2, Interpolacio, Keyframe, MarcaV2 } from "@/lib/altaveu/edicio";
import { ADHESIU_EMOJI_PX, avaluaAudio, capaDeClip, type RecursMeta } from "@/lib/altaveu/escena";
import { avaluaKeyframes } from "@/lib/altaveu/temps";
import { TRANSICIONS } from "@/lib/altaveu/cataleg";
import { exprKeyframes, exprAnimacio, valorAnimacio, varTemps } from "@/lib/altaveu/render/expressions";
import { exprGuany, exprMascara, exprTransformCapa, valorMascara } from "@/lib/altaveu/render/filtres";
import { geoDeClip, planificaRender, type EntornRender } from "@/lib/altaveu/render/planificador";
import { TRANSICIONS_FFMPEG, exprXfade } from "@/lib/altaveu/render/transicions-ffmpeg";
import { ordresMostrejades, fitxerSendcmd } from "@/lib/altaveu/render/sendcmd";
import { avaluaExpr } from "./altaveu-render-avaluador";

const E = fixture as unknown as EdicioV2;
const MARCA = marcaFixture as unknown as MarcaV2;
const RECURSOS = new Map((recursosFixture as unknown as RecursMeta[]).map((r) => [r.id, r]));
const ENTORN: EntornRender = { fitxer: (id) => `/media/${id}`, fitxerAdhesiu: () => "/media/emoji.png", lutsDir: "/luts", fontsDir: null, dirTmp: "/tmp/x" };

function clip(id: string): { c: ClipVisual | ClipAdhesiu; pistaId: string; z: number; principal: boolean } {
  for (let z = 0; z < E.pistes.length; z++) for (const c of E.pistes[z].clips as Clip[]) {
    const p = E.pistes[z];
    if (c.id === id) return { c: c as ClipVisual, pistaId: p.id, z, principal: p.tipus === "video" && p.principal };
  }
  throw new Error(id);
}

/** 20 instants repartits per la durada del clip (inclosos els extrems de les animacions). */
function instants(inici: number, durada: number): number[] {
  return Array.from({ length: 20 }, (_, i) => inici + (durada * (i + 0.37)) / 20.5);
}

describe("expressions: fotogrames clau", () => {
  const interps: Interpolacio[] = ["lineal", "suau", "entrada", "sortida", "constant"];
  it.each(interps)("exprKeyframes coincideix amb avaluaKeyframes (%s)", (interp) => {
    const kfs: Keyframe[] = [
      { t: 0.5, v: 2, interp },
      { t: 1.25, v: -1, interp: "suau" },
      { t: 3, v: 4.5, interp },
      { t: 3.5, v: 4.5, interp: "lineal" },
      { t: 6, v: 0, interp: "entrada" },
    ];
    const ex = exprKeyframes(kfs, 9, "t");
    for (let t = -1; t <= 7; t += 0.0625) expect(avaluaExpr(ex, { t })).toBeCloseTo(avaluaKeyframes(kfs, t, 9), 9);
  });

  it("sense fotogrames clau o amb valors iguals retorna una constant", () => {
    expect(exprKeyframes(undefined, 1.5)).toBe("1.5");
    expect(exprKeyframes([{ t: 0, v: 3, interp: "lineal" }, { t: 2, v: 3, interp: "suau" }], 1)).toBe("3");
  });

  it("variable de temps desplaçada", () => {
    const kfs: Keyframe[] = [{ t: 0, v: 0, interp: "lineal" }, { t: 2, v: 1, interp: "lineal" }];
    const ex = exprKeyframes(kfs, 0, varTemps("t", -3));
    expect(avaluaExpr(ex, { t: 4 })).toBeCloseTo(0.5);
  });

  it("animacions d'entrada i sortida: expressió = valor numèric", () => {
    for (const anim of [{ id: "pop", durada: 0.4 }, { id: "puja", durada: 0.5 }, { id: "fosa", durada: 0.3 }, { id: "zoom", durada: 0.6 }] as const) {
      for (const prop of ["opacitat", "escala", "dy"] as const) {
        for (const sortida of [false, true]) {
          const ex = exprAnimacio(anim, prop, 3, sortida, "t");
          if (!ex) continue;
          for (let t = 0; t <= 3; t += 0.01) expect(avaluaExpr(ex, { t })).toBeCloseTo(valorAnimacio(anim, prop, 3, sortida, t)!, 9);
        }
      }
    }
  });
});

describe("expressions de capa vs escena (avaluaEscena / capaDeClip)", () => {
  // cC: PiP amb fosa d'entrada i sortida; cD: imatge amb Ken Burns (fotogrames clau d'escala) a la principal;
  // ad1: adhesiu amb «pop» i «batec»; cA: principal amb encaix «retall»
  it.each(["cC", "cD", "ad1", "cA", "cK"])("%s: centre, mida, rotació i opacitat en 20 instants", (id) => {
    for (const format of ["9:16", "16:9"] as const) {
      const { c, pistaId, z, principal } = clip(id);
      const dur = "durada" in c ? c.durada : (c.sortida - c.entrada) / c.velocitat;
      const r = "recursId" in c && c.recursId ? RECURSOS.get(c.recursId)! : null;
      const [sw, sh] = c.tipus === "adhesiu" ? [ADHESIU_EMOJI_PX, ADHESIU_EMOJI_PX] : [r?.amplada || 1080, r?.alcada || 1920];
      const geo = geoDeClip(c, format, sw, sh, principal);
      // Temps de l'overlay: temps de sortida (T0 = 0) → tRel = t − inici
      const ex = exprTransformCapa(c, format, principal, dur, varTemps("t", -c.inici));
      for (const t of instants(c.inici, dur)) {
        const capa = capaDeClip(c, pistaId, z, t, format, RECURSOS, principal)!;
        const v = { t };
        expect(avaluaExpr(ex.cx, v)).toBeCloseTo(capa.desti.cx, 6);
        expect(avaluaExpr(ex.cy, v)).toBeCloseTo(capa.desti.cy, 6);
        expect(avaluaExpr(ex.s, v) * geo.w).toBeCloseTo(capa.desti.w, 6);
        expect(avaluaExpr(ex.s, v) * geo.h).toBeCloseTo(capa.desti.h, 6);
        expect(avaluaExpr(ex.rot, v)).toBeCloseTo(capa.desti.rotacio, 6);
        expect(avaluaExpr(ex.op, v)).toBeCloseTo(capa.opacitat, 6);
      }
    }
  });
});

describe("àudio: corba de guany vs avaluaAudio", () => {
  const gr = planificaRender(E, RECURSOS, ENTORN, { format: "9:16", marca: MARCA });
  it("hi ha una part per clip audible", () => {
    expect(gr.audio.map((a) => a.id).sort()).toEqual(["cA", "cB", "cC", "cG", "cM"]);
  });
  it.each(["cA", "cB", "cC", "cG", "cM"])("%s: guany lineal (volum, foses, transició, ducking) en 40 instants", (id) => {
    const part = gr.audio.find((a) => a.id === id)!;
    // Cadena de l'àudio: temps local τ = tRel (sense finestra)
    const ex = exprGuany(gr.edicio, part, RECURSOS, "t");
    for (let i = 0; i < 40; i++) {
      const tRel = (part.durada * (i + 0.5)) / 40;
      const esc = avaluaAudio(gr.edicio, part.inici + tRel, RECURSOS).find((a) => a.clipId === id);
      expect(avaluaExpr(ex, { t: tRel })).toBeCloseTo(esc?.guanyLineal ?? 0, 6);
    }
  });
});

describe("màscares", () => {
  const m = { id: "m1", forma: "el·lipse" as const, cx: 0.3, cy: 0.6, w: 0.2, h: 0.15, rotacio: 20, ploma: 8, efecte: "difuminat" as const, intensitat: 20, invertida: false };
  it.each(["el·lipse", "rectangle"] as const)("geq (%s) = valorMascara", (forma) => {
    for (const invertida of [false, true]) {
      const mm = { ...m, forma, invertida };
      const ex = exprMascara(mm, { "mask:m1:cx": [{ t: 0, v: 0.3, interp: "lineal" }, { t: 5, v: 0.5, interp: "lineal" }] }, "T", 1080, 1920);
      for (const [X, Y, T] of [[30, 110, 0], [40, 120, 2.5], [10, 100, 1], [55, 115, 5], [5, 5, 3]]) {
        // Pla de 135×240 (1/8 de 1080×1920)
        const cx = 0.3 + 0.2 * Math.min(1, T / 5);
        const esperat = 255 * valorMascara({ ...mm, cx }, (X + 0.5) / 135, (Y + 0.5) / 240, 1080, 1920);
        expect(avaluaExpr(ex, { X, Y, W: 135, H: 240, T })).toBeCloseTo(esperat, 6);
      }
    }
  });
});

describe("transicions i sendcmd", () => {
  it("cada transició del catàleg té filtre xfade", () => {
    for (const id of Object.keys(TRANSICIONS) as Array<keyof typeof TRANSICIONS>) {
      const f = TRANSICIONS_FFMPEG[id].filtre(0.5, 8);
      expect(f).toMatch(/^xfade=transition=[a-z]+/);
      expect(f).toContain("duration=0.5:offset=8");
    }
  });
  it("glitch: el progrés de l'escena (0→1) passa a 1−P d'xfade", () => {
    const e = exprXfade(TRANSICIONS.glitch.expr!);
    expect(e).toContain("floor((1-P)*14)");
    expect(e).toContain("lt(ld(2),(1-P))");
    expect(e).not.toMatch(/PI/);
    // A l'inici (P d'xfade = 1) es veu A; al final (P = 0) es veu B
    const A = 10;
    const B = 20;
    expect(avaluaExpr(e, { Y: 100, P: 1, A, B })).toBe(A);
    expect(avaluaExpr(e, { Y: 100, P: 0, A, B })).toBe(B);
  });
  it("sendcmd: una ordre quan el valor canvia, una mica abans del fotograma", () => {
    const o = ordresMostrejades({ durada: 1, fps: 10, objectiu: "gblur@x", ordre: "sigma", valor: (t) => (t < 0.5 ? "0" : String(Math.round(t * 10))) });
    expect(o.map((x) => x.valor)).toEqual(["0", "5", "6", "7", "8", "9"]);
    expect(o[1].t).toBeCloseTo(0.475);
    expect(fitxerSendcmd(o).split("\n")[0]).toBe("0 gblur@x sigma 0;");
  });
});
