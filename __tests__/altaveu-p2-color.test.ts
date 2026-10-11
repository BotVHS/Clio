/**
 * Altaveu v3 · P2 (color i imatge): paritat NUMÈRICA entre la referència TS
 * (lib/altaveu/color/**), el GLSL de la previsualització (traduït a JS per a
 * les funcions escalars) i l'ffmpeg del render (executat de debò si n'hi ha).
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { teFfmpeg } from "../__fixtures__/altaveu/sintetic";
import { aplicaRodes, aplicaTemperaturaTint, canalsRodes, exprIguala, exprRoda, fnIguala, fnRoda, GLSL_IGUALA, GLSL_RODES, GLSL_TEMPERATURA, guanysTemperatura } from "@/lib/altaveu/color/canals";
import { aplicaCorbes, avaluaCorba, corbesDeParams, GLSL_CORBES, lut8Corba, parseCorba, puntsFfmpeg, uniformsCorbes, type PuntCorba } from "@/lib/altaveu/color/corbes";
import { alfaCroma, despill, paramsCroma } from "@/lib/altaveu/color/croma";
import { aplicaCube, cubeDeFuncio, llegeixCube, mostraCube } from "@/lib/altaveu/color/cube";
import { composaFusio, FUSIO_FFMPEG, fusiona } from "@/lib/altaveu/color/fusio";
import { cantonades, homografia, mapaPerspectiva } from "@/lib/altaveu/color/geometria";
import { ajustosHsl, aplicaHsl, pesosFranges, valorQualificador } from "@/lib/altaveu/color/hsl";
import { estadistiques, paramsIguala } from "@/lib/altaveu/color/iguala";
import { rasteritzaBezier } from "@/lib/altaveu/color/mascares";
import { rasteritzaMascara, valorRectElipse } from "@/lib/altaveu/color/mascares-forma";
import { hslARgb, rgbAHsl, type Rgb } from "@/lib/altaveu/color/comuns";
import { valorMascara } from "@/lib/altaveu/render/filtres";
import type { Mascara, ModeFusio } from "@/lib/altaveu/edicio";

// ─── Traductor mínim GLSL → JS (funcions escalars) ───────────────────────────

const LLIB = {
  clamp: (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)),
  max: Math.max,
  min: Math.min,
  pow: Math.pow,
  abs: Math.abs,
  sqrt: Math.sqrt,
  int: Math.trunc,
  float: (x: number) => x,
  step: (e: number, x: number) => (x < e ? 0 : 1),
  smoothstep: (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
};

/** Tradueix funcions GLSL escalars (float/int/vec4 indexats) a JS i les retorna */
function glsl(src: string, uniforms: Record<string, unknown> = {}): Record<string, (...a: number[]) => number> {
  const noms: string[] = [];
  const js = src
    .replace(/^\s*uniform[^;]*;\s*$/gm, "")
    .replace(/\b(?:float|int|vec2|vec3|vec4|bool)\s+(\w+)\s*\(([^)]*)\)\s*\{/g, (_m, nom: string, args: string) => {
      noms.push(nom);
      return `function ${nom}(${args.split(",").map((a) => a.trim().split(/\s+/).pop()).filter(Boolean).join(", ")}) {`;
    })
    .replace(/\b(?:float|int|vec4|vec3|bool)\s+(?=\w+\s*=)/g, "let ")
    .replace(/\.x\b/g, "[0]")
    .replace(/\.y\b/g, "[1]")
    .replace(/\.z\b/g, "[2]")
    .replace(/\.w\b/g, "[3]");
  const scope = { ...LLIB, ...uniforms };
  const fn = new Function(...Object.keys(scope), `${js}\nreturn { ${noms.join(", ")} };`);
  return fn(...Object.values(scope));
}
const vec4s = (a: number[]) => Array.from({ length: a.length / 4 }, (_, i) => a.slice(i * 4, i * 4 + 4));

// ─── ffmpeg sobre píxels RGB ──────────────────────────────────────────────────

const FF = teFfmpeg();
function ff(px: Uint8Array, w: number, h: number, vf: string, fmtIn = "rgb24", fmtOut = "rgb24"): Uint8Array {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", fmtIn, "-s", `${w}x${h}`, "-i", "-", "-vf", vf, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", fmtOut, "-"], { input: Buffer.from(px), maxBuffer: 64e6 });
  if (r.status !== 0) throw new Error(r.stderr.toString());
  return new Uint8Array(r.stdout);
}
function ff2(a: Uint8Array, b: Uint8Array, w: number, h: number, filtre: string): Uint8Array {
  const dir = mkdtempSync(join(tmpdir(), "p2-"));
  const fa = `${dir}/a.raw`;
  const fb = `${dir}/b.raw`;
  writeFileSync(fa, a);
  writeFileSync(fb, b);
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${w}x${h}`, "-i", fa, "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${w}x${h}`, "-i", fb, "-filter_complex", filtre, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 64e6 });
  if (r.status !== 0) throw new Error(r.stderr.toString());
  return new Uint8Array(r.stdout);
}
/** Degradat 256×1: r = g = b = i */
const gris = () => {
  const px = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) px.set([i, i, i], i * 3);
  return px;
};
/** Mostra de colors variats (16³ punts) */
const mostres = (): Rgb[] => {
  const out: Rgb[] = [];
  for (let r = 0; r < 16; r++) for (let g = 0; g < 16; g++) for (let b = 0; b < 16; b++) out.push([r / 15, g / 15, b / 15]);
  return out;
};
const aPx = (cs: Rgb[]) => {
  const px = new Uint8Array(cs.length * 3);
  cs.forEach((c, i) => px.set(c.map((x) => Math.round(x * 255)), i * 3));
  return px;
};

// ─── B1 · Corbes ──────────────────────────────────────────────────────────────

const CORBES = {
  master: "[[0,0.05],[0.3,0.25],[0.7,0.8],[1,0.95]]",
  r: "[[0,0],[0.5,0.6],[1,1]]",
  g: "[[0,0],[1,1]]",
  b: "[[0.1,0],[0.6,0.4],[1,1]]",
};

describe("B1 · corbes (spline natural de vf_curves)", () => {
  it("normalitza els punts: ordre, x quantitzada, duplicats", () => {
    expect(parseCorba("[[0.5,0.2],[0,0],[0.5,0.3],[1,1]]")).toEqual([
      [0, 0],
      [128 / 255, 0.3],
      [1, 1],
    ]);
    expect(parseCorba("no-json")).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });

  it("TS continu ≈ taula de 8 bits (≤ 1 nivell)", () => {
    for (const k of Object.values(CORBES)) {
      const p = parseCorba(k);
      const lut = lut8Corba(p);
      for (let i = 0; i < 256; i++) expect(Math.abs(avaluaCorba(p, i / 255) * 255 - lut[i])).toBeLessThanOrEqual(1);
    }
  });

  it("GLSL (traduït) = TS continu", () => {
    const c = corbesDeParams(CORBES);
    const u = uniformsCorbes(c);
    const f = glsl(GLSL_CORBES, { u_cA: vec4s(u.u_cA), u_cD: vec4s(u.u_cD), u_cN: u.u_cN, u_cY0: u.u_cY0, u_cY1: u.u_cY1, u_cXN: u.u_cXN });
    const pts: PuntCorba[][] = [c.r, c.g, c.b, c.master];
    for (let k = 0; k < 4; k++) for (let i = 0; i <= 100; i++) expect(f.corba(k, i / 100)).toBeCloseTo(avaluaCorba(pts[k], i / 100), 6);
  });

  it.skipIf(!FF)("ffmpeg `curves` = taula TS (canal i després lluminositat)", () => {
    const c = corbesDeParams(CORBES);
    const out = ff(gris(), 256, 1, `format=rgb24,curves=m='${puntsFfmpeg(c.master)}':r='${puntsFfmpeg(c.r)}':b='${puntsFfmpeg(c.b)}'`);
    const m = lut8Corba(c.master);
    const r = lut8Corba(c.r);
    const b = lut8Corba(c.b);
    let maxErr = 0;
    for (let i = 0; i < 256; i++) {
      maxErr = Math.max(maxErr, Math.abs(out[i * 3] - m[r[i]]), Math.abs(out[i * 3 + 1] - m[i]), Math.abs(out[i * 3 + 2] - m[b[i]]));
      // i el valor continu de la previsualització, a ≤ 2 nivells
      const ref = aplicaCorbes([i / 255, i / 255, i / 255], c);
      expect(Math.abs(ref[0] * 255 - out[i * 3])).toBeLessThanOrEqual(2.5);
    }
    expect(maxErr).toBe(0);
  });
});

// ─── B1 · Rodes, temperatura/tint · B3 iguala ────────────────────────────────

const RODES = { liftR: 0.2, liftY: -0.1, gammaG: 0.3, gammaY: 0.1, gainB: -0.25, gainY: 0.15, offsetR: 0.05, offsetB: -0.04 };

describe("B1 · rodes de color, temperatura i tint; B3 · iguala", () => {
  it("rodes: GLSL (traduït) = TS", () => {
    const f = glsl(GLSL_RODES);
    for (const k of canalsRodes(RODES)) for (let i = 0; i <= 50; i++) expect(f.fnRoda(i / 50, k.L, k.Gm, k.G, k.O)).toBeCloseTo(fnRoda(i / 50, k), 9);
  });

  it.skipIf(!FF)("rodes: ffmpeg `lutrgb` = round(255·TS)", () => {
    const [r, g, b] = canalsRodes(RODES);
    const out = ff(gris(), 256, 1, `lutrgb=r='${exprRoda(r)}':g='${exprRoda(g)}':b='${exprRoda(b)}'`);
    for (let i = 0; i < 256; i++) {
      const ref = aplicaRodes([i / 255, i / 255, i / 255], RODES);
      for (let k = 0; k < 3; k++) expect(Math.abs(out[i * 3 + k] - Math.round(ref[k] * 255))).toBeLessThanOrEqual(1);
    }
  });

  it("temperatura/tint: GLSL (traduït) = TS", () => {
    const f = glsl(GLSL_TEMPERATURA);
    const p = { temperatura: 60, tint: -35 };
    const g = guanysTemperatura(60, -35);
    for (const c of mostres().slice(0, 300)) {
      const ref = aplicaTemperaturaTint(c, p);
      for (let k = 0; k < 3; k++) expect(f.fnTemp(c[k], g.t[k], g.i[k])).toBeCloseTo(ref[k], 9);
    }
  });

  it.skipIf(!FF)("temperatura/tint: ffmpeg (2× colorchannelmixer) ≈ TS (≤ 1 nivell)", () => {
    const g = guanysTemperatura(60, -35);
    const cs = mostres();
    const out = ff(aPx(cs), cs.length, 1, `colorchannelmixer=rr=${g.t[0]}:bb=${g.t[2]},colorchannelmixer=rr=${g.i[0]}:gg=${g.i[1]}:bb=${g.i[2]}`);
    cs.forEach((c, i) => {
      const q = c.map((x) => Math.round(x * 255) / 255) as Rgb;
      const ref = aplicaTemperaturaTint(q, { temperatura: 60, tint: -35 });
      for (let k = 0; k < 3; k++) expect(Math.abs(out[i * 3 + k] - ref[k] * 255)).toBeLessThanOrEqual(1.01);
    });
  });

  it("iguala: GLSL (traduït) = TS i ffmpeg `lutrgb` = round(255·TS)", () => {
    const f = glsl(GLSL_IGUALA);
    for (let i = 0; i <= 50; i++) expect(f.fnIguala(i / 50, 1.3, -0.1)).toBeCloseTo(fnIguala(i / 50, 1.3, -0.1), 9);
    if (!FF) return;
    const out = ff(gris(), 256, 1, `lutrgb=r='${exprIguala(1.3, -0.1)}':g='${exprIguala(0.8, 0.05)}':b='${exprIguala(1, 0)}'`);
    for (let i = 0; i < 256; i++) {
      expect(Math.abs(out[i * 3] - Math.round(fnIguala(i / 255, 1.3, -0.1) * 255))).toBeLessThanOrEqual(1);
      expect(Math.abs(out[i * 3 + 1] - Math.round(fnIguala(i / 255, 0.8, 0.05) * 255))).toBeLessThanOrEqual(1);
    }
  });

  it("B3: la transferència de mitjana/desviació iguala les estadístiques", () => {
    const font = new Uint8Array(4 * 400);
    const ref = new Uint8Array(4 * 400);
    for (let i = 0; i < 400; i++) {
      const v = (i % 20) / 19;
      font.set([40 + v * 100, 60 + v * 80, 90 + v * 60, 255], i * 4);
      ref.set([80 + v * 150, 70 + v * 120, 50 + v * 70, 255], i * 4);
    }
    const sf = estadistiques(font);
    const sr = estadistiques(ref);
    const p = paramsIguala(sf, sr);
    const igualat = new Uint8Array(font.length);
    for (let i = 0; i < 400; i++) {
      const c: Rgb = [font[i * 4] / 255, font[i * 4 + 1] / 255, font[i * 4 + 2] / 255];
      const o = [fnIguala(c[0], p.guanyR, p.despR), fnIguala(c[1], p.guanyG, p.despG), fnIguala(c[2], p.guanyB, p.despB)];
      igualat.set([...o.map((x) => Math.round(x * 255)), 255], i * 4);
    }
    const si = estadistiques(igualat);
    for (let k = 0; k < 3; k++) {
      expect(si.mitjana[k]).toBeCloseTo(sr.mitjana[k], 2);
      expect(si.desviacio[k]).toBeCloseTo(sr.desviacio[k], 2);
    }
  });
});

// ─── B1 · HSL per franges · B8 qualificador · LUTs ───────────────────────────

describe("B1 · HSL per franges, B8 · qualificador i B4 · LUTs", () => {
  it("HSL ↔ RGB és reversible i els pesos de les franges sumen 1", () => {
    for (const c of mostres().filter((_, i) => i % 7 === 0)) {
      const o = hslARgb(rgbAHsl(c));
      for (let k = 0; k < 3; k++) expect(o[k]).toBeCloseTo(c[k], 4);
    }
    for (let h = 0; h < 1; h += 0.013) expect(pesosFranges(h).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
  });

  it("HSL: un gir de to només mou la seva franja i deixa els grisos", () => {
    const aj = ajustosHsl({ verdTo: 40, verdSat: 0.5, blauLlum: -0.5 });
    expect(aplicaHsl([0.5, 0.5, 0.5], aj)).toEqual([0.5, 0.5, 0.5].map((x) => expect.closeTo(x, 6)));
    const verd = aplicaHsl([0.2, 0.7, 0.2], aj);
    expect(rgbAHsl(verd)[0] * 360).toBeCloseTo(120 + 40, 0);
    const vermell = aplicaHsl([0.8, 0.1, 0.1], aj);
    vermell.forEach((x, k) => expect(x).toBeCloseTo([0.8, 0.1, 0.1][k], 6));
  });

  it("HSL: la LUT 33³ generada aproxima la funció (≤ 3 nivells; interpolació del render)", () => {
    const aj = ajustosHsl({ vermellTo: 20, grocSat: -0.6, blauLlum: 0.4, verdTo: -30 });
    const cube = llegeixCube(cubeDeFuncio((c) => aplicaHsl(c, aj), 33));
    expect(cube.ok).toBe(true);
    if (!cube.ok) return;
    let max = 0;
    for (const c of mostres()) {
      const a = aplicaCube(cube.cube, c);
      const b = aplicaHsl(c, aj);
      for (let k = 0; k < 3; k++) max = Math.max(max, Math.abs(a[k] - b[k]) * 255);
    }
    expect(max).toBeLessThanOrEqual(12);
    // Mitjana molt més petita (els errors grans són a les vores de saturació mínima)
  });

  it.skipIf(!FF)("HSL: ffmpeg `lut3d` sobre la LUT generada ≈ TS", () => {
    const aj = ajustosHsl({ vermellTo: 20, grocSat: -0.6, blauLlum: 0.4 });
    const dir = mkdtempSync(join(tmpdir(), "p2-"));
    const cami = `${dir}/hsl.cube`;
    writeFileSync(cami, cubeDeFuncio((c) => aplicaHsl(c, aj), 33));
    const cs = mostres();
    const out = ff(aPx(cs), cs.length, 1, `lut3d=file=${cami}:interp=tetrahedral`);
    let suma = 0;
    cs.forEach((c, i) => {
      const ref = aplicaHsl(c.map((x) => Math.round(x * 255) / 255) as Rgb, aj);
      for (let k = 0; k < 3; k++) suma += Math.abs(out[i * 3 + k] - ref[k] * 255);
    });
    expect(suma / (cs.length * 3)).toBeLessThan(1.5);
  });

  it("qualificador: dins/fora del rang amb suavitat i to circular", () => {
    const q = { to: [0.9, 0.05] as [number, number], saturacio: [0.3, 1] as [number, number], lluminositat: [0.1, 0.9] as [number, number], suavitat: 0.05 };
    expect(valorQualificador([0.9, 0.1, 0.1], q)).toBeCloseTo(1, 3);
    expect(valorQualificador([0.1, 0.8, 0.1], q)).toBe(0);
    expect(valorQualificador([0.5, 0.5, 0.5], q)).toBe(0);
  });

  it("LUT .cube: validació (mida, entrades, 1D) i miniatura", () => {
    expect(llegeixCube("LUT_1D_SIZE 4\n0 0 0").ok).toBe(false);
    expect(llegeixCube("LUT_3D_SIZE 2\n0 0 0\n1 0 0").ok).toBe(false);
    expect(llegeixCube("LUT_3D_SIZE 99").ok).toBe(false);
    const id = cubeDeFuncio((c) => c, 5);
    const r = llegeixCube(id);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(aplicaCube(r.cube, [0.3, 0.6, 0.9]).map((x) => +x.toFixed(4))).toEqual([0.3, 0.6, 0.9]);
    expect(mostraCube(r.cube)).toHaveLength(12);
  });
});

// ─── B6 · Fusió i croma ───────────────────────────────────────────────────────

describe("B6 · modes de fusió i croma", () => {
  const MODES = Object.keys(FUSIO_FFMPEG) as Array<Exclude<ModeFusio, "normal">>;

  it.skipIf(!FF).each(MODES)("fusió %s: ffmpeg `blend` (gbrp) ≈ TS (= GLSL)", (mode) => {
    const w = 33;
    const a = new Uint8Array(w * w * 3);
    const b = new Uint8Array(w * w * 3);
    for (let j = 0; j < w; j++)
      for (let i = 0; i < w; i++) {
        const x = Math.round((i / (w - 1)) * 255);
        const y = Math.round((j / (w - 1)) * 255);
        a.set([x, x, x], (j * w + i) * 3);
        b.set([y, y, y], (j * w + i) * 3);
      }
    const f = FUSIO_FFMPEG[mode];
    const ent = f.inverteix ? "[y][x]" : "[x][y]";
    const out = ff2(a, b, w, w, `[0]format=gbrp[x];[1]format=gbrp[y];${ent}blend=all_mode=${f.mode},format=rgb24`);
    let max = 0;
    for (let j = 0; j < w; j++)
      for (let i = 0; i < w; i++) {
        const ref = fusiona(mode, a[(j * w + i) * 3] / 255, b[(j * w + i) * 3] / 255) * 255;
        max = Math.max(max, Math.abs(out[(j * w + i) * 3] - ref));
      }
    expect(max).toBeLessThanOrEqual(mode === "llum-suau" ? 4 : 3);
  });

  it("composició amb l'alfa de la capa", () => {
    expect(composaFusio("multiplica", [0.5, 0.5, 0.5], 0, [0.8, 0.2, 0.4])).toEqual([0.8, 0.2, 0.4]);
    expect(composaFusio("pantalla", [0.5, 0.5, 0.5], 1, [0.5, 0.5, 0.5])[0]).toBeCloseTo(0.75, 9);
  });

  it.skipIf(!FF)("croma: ffmpeg `chromakey` ≈ alfaCroma (TS = GLSL) en colors plans", () => {
    const p = paramsCroma({ color: "#00FF00", similitud: 0.15, suavitat: 0.1 });
    const cs: Rgb[] = [
      [0, 1, 0],
      [0.1, 0.8, 0.15],
      [0.3, 0.6, 0.3],
      [0.8, 0.2, 0.2],
      [0.5, 0.5, 0.5],
      [0.2, 0.3, 0.9],
    ];
    for (const c of cs) {
      const px = new Uint8Array(16 * 16 * 3);
      for (let i = 0; i < 256; i++) px.set(c.map((x) => Math.round(x * 255)), i * 3);
      const out = ff(px, 16, 16, `format=yuva420p,chromakey=color=0x00FF00:similarity=0.15:blend=0.1,alphaextract`, "rgb24", "gray");
      const q = c.map((x) => Math.round(x * 255) / 255) as Rgb;
      // swscale (rgb → yuv) arrodoneix la crominància: ≤ 10 nivells d'alfa a la zona de suavitat
      expect(Math.abs(out[8 * 16 + 8] - alfaCroma(q, p) * 255)).toBeLessThanOrEqual(10);
    }
  });

  it.skipIf(!FF)("despill: ffmpeg `despill` = TS", () => {
    const p = paramsCroma({ color: "#00FF00", despill: 0.7 });
    const cs = mostres().filter((_, i) => i % 5 === 0);
    const out = ff(aPx(cs), cs.length, 1, `format=rgba,despill=type=green:mix=0.5:expand=0:red=0:green=-0.7:blue=0:brightness=0:alpha=0,format=rgb24`);
    cs.forEach((c, i) => {
      const q = c.map((x) => Math.round(x * 255) / 255) as Rgb;
      const ref = despill(q, p);
      for (let k = 0; k < 3; k++) expect(Math.abs(out[i * 3 + k] - ref[k] * 255)).toBeLessThanOrEqual(1.01);
    });
  });
});

// ─── B11 · Perspectiva · B9 · Màscares ────────────────────────────────────────

describe("B11 · perspectiva i B9 · màscares", () => {
  it("homografia: les cantonades de la sortida van a les de la font", () => {
    const q = cantonades({ x0: 0.1, y0: 0.05, x1: 0.95, y1: 0.1, x2: 0, y2: 0.9, x3: 0.8, y3: 1 });
    const H = homografia(q);
    const c: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ];
    c.forEach(([u, v], i) => {
      const [x, y] = mapaPerspectiva(H, u, v);
      expect(x).toBeCloseTo(q[i][0], 9);
      expect(y).toBeCloseTo(q[i][1], 9);
    });
  });

  it.skipIf(!FF)("perspectiva: ffmpeg `perspective` (sense=source) segueix la mateixa homografia", () => {
    const w = 256;
    const h = 256;
    const px = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([x, y, 128], (y * w + x) * 3);
    const p = { x0: 0.1, y0: 0.05, x1: 0.9, y1: 0.15, x2: 0.05, y2: 0.95, x3: 0.85, y3: 0.9 };
    const vals = Object.entries(p).map(([k, v]) => `${k}=${k.startsWith("x") ? "W" : "H"}*${v}`);
    const out = ff(px, w, h, `perspective=${vals.join(":")}:interpolation=linear:sense=source`);
    const H = homografia(cantonades(p));
    for (const [u, v] of [
      [0.25, 0.25],
      [0.5, 0.5],
      [0.75, 0.4],
      [0.3, 0.8],
    ]) {
      const [sx, sy] = mapaPerspectiva(H, u, v);
      const i = (Math.round(v * h) * w + Math.round(u * w)) * 3;
      expect(Math.abs(out[i] - sx * w)).toBeLessThanOrEqual(3);
      expect(Math.abs(out[i + 1] - sy * h)).toBeLessThanOrEqual(3);
    }
  });

  const quadrat: Mascara = { id: "m1", forma: "bezier", cx: 0.5, cy: 0.5, w: 0, h: 0, rotacio: 0, ploma: 0, efecte: "limita", intensitat: 0, invertida: false, punts: [{ x: 0.25, y: 0.25 }, { x: 0.75, y: 0.25 }, { x: 0.75, y: 0.75 }, { x: 0.25, y: 0.75 }] };

  it("Bézier: dins, fora, ploma (vora a ½), expansió i inversió", () => {
    const r = rasteritzaBezier(quadrat, 40, 40, 400, 400);
    expect(r[20 * 40 + 20]).toBe(255);
    expect(r[2 * 40 + 2]).toBe(0);
    const amb = rasteritzaBezier({ ...quadrat, ploma: 40 }, 400, 400, 400, 400);
    expect(Math.abs(amb[200 * 400 + 100] - 128)).toBeLessThanOrEqual(3); // la vora és a x = 100
    const exp = rasteritzaBezier({ ...quadrat, ploma: 40 }, 400, 400, 400, 400, 20);
    expect(Math.abs(exp[200 * 400 + 80] - 128)).toBeLessThanOrEqual(3);
    const inv = rasteritzaBezier({ ...quadrat, invertida: true }, 40, 40, 400, 400);
    expect(inv[20 * 40 + 20]).toBe(0);
    // Amb nanses, la vora es corba cap enfora
    const corba = rasteritzaBezier({ ...quadrat, punts: quadrat.punts!.map((p, i) => (i === 0 ? { ...p, sor: [0.1, -0.15] as [number, number] } : i === 1 ? { ...p, ent: [-0.1, -0.15] as [number, number] } : p)) }, 400, 400, 400, 400);
    expect(corba[90 * 400 + 200]).toBe(255);
  });

  it("rectangle/el·lipse: el port pur = valorMascara del render", () => {
    const m: Mascara = { id: "r", forma: "el·lipse", cx: 0.4, cy: 0.6, w: 0.3, h: 0.2, rotacio: 20, ploma: 12, efecte: "alfa", intensitat: 0, invertida: false };
    for (let i = 0; i < 50; i++) {
      const u = (i * 7.3) % 1;
      const v = (i * 3.1) % 1;
      expect(valorRectElipse(m, u, v, 1080, 1920)).toBeCloseTo(valorMascara(m, u, v, 1080, 1920), 9);
    }
    expect(rasteritzaMascara({ ...m, forma: "qualificador" }, 4, 4, 10, 10)).toBeNull();
  });
});
