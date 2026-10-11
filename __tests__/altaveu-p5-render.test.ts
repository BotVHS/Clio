/**
 * Altaveu v3 · P5 (títols i gràfics) — render amb ffmpeg de text ric, formes
 * animades i gràfics de dades, i PARITAT amb la previsualització: el fotograma
 * compost per ffmpeg ha de coincidir amb el que dibuixa el mateix pintor
 * (Canvas 2D) que fa servir el navegador.
 */

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { teFfmpeg, videoSintetic } from "../__fixtures__/altaveu/sintetic";
import { FORMATS } from "@/lib/altaveu/base";
import { propsFormaDe } from "@/lib/altaveu/capes/forma";
import { propsGraficDe } from "@/lib/altaveu/capes/grafic-dades";
import { pintorCapa } from "@/lib/altaveu/capes/pintura";
import { propsTargetaDe } from "@/lib/altaveu/capes/targeta";
import { edicioPerDefecte, normalitzaEdicio, nouClipText, transformDefecte, type ClipCapa, type ClipColor, type ClipText, type Edicio, type PistaGrafics, type PistaVideo } from "@/lib/altaveu/edicio";
import type { RecursMeta } from "@/lib/altaveu/escena";
import { expandeixEdicio } from "@/lib/altaveu/expansors";
import { argsRender, construeixFiltre } from "@/lib/altaveu/render/filtres";
import { planificaRender, type EntornRender } from "@/lib/altaveu/render/planificador";
import { preparaPrerenders } from "@/lib/altaveu/render/prerender";
import { generarAssV2 } from "@/lib/altaveu/render/ass";
import { registraFontActiu } from "@/lib/altaveu/grafics/fonts";
import { implClip } from "@/lib/altaveu/render/registre";
import { llenc, napi, preparaCanvas } from "@/lib/altaveu/render/registre/clips/canvas-node";
import { midaLlencCapa } from "@/lib/altaveu/render/registre/clips/capa-canvas";

const LUTS = resolve(__dirname, "..", "public", "altaveu", "luts");

function edicioBase(durada = 4): Edicio {
  const e = edicioPerDefecte({ tipus: "buit", format: "9:16" });
  const fons: ClipColor = { id: "fons", tipus: "color", inici: 0, durada, color: "#000000" };
  (e.pistes[0] as PistaVideo).clips.push(fons);
  e.pistes.push({ id: "pg", nom: "Gràfics", tipus: "grafics", clips: [] });
  e.subtitols.activat = false;
  return e;
}

function capa(id: string, tipus: string, props: Record<string, unknown>, extra: Partial<ClipCapa> = {}): ClipCapa {
  return { id, tipus: "capa", capa: tipus, inici: 0, durada: 4, transform: { ...transformDefecte(), x: 0.5, y: 0.5 }, props, ...extra };
}

function textRic(): ClipText {
  const t = nouClipText("Hola Altaveu", 0, 4, "9:16", { id: "tr1", transform: { x: 0.5, y: 0.2, escala: 1, rotacio: 0, opacitat: 1 }, animEntrada: null, animSortida: null });
  t.estil = { ...t.estil, mida: 110, color: "#FFFFFF", caixa: null, contorn: 0, ombra: 0 };
  t.trams = [{ inici: 0, fi: 4, estil: { color: "#FACC15", font: "montserrat" } }];
  t.estilRic = { degradat: null, contorns: [{ color: "#E5484D", gruix: 6 }, { color: "#000000", gruix: 12 }], ombres: [{ color: "#000000", dx: 6, dy: 6, difuminat: 8, opacitat: 0.6 }] };
  t.animLletra = { id: "onada", unitat: "lletra", retard: 0.04, durada: 0.4 };
  return t;
}

/** PNG → píxels RGBA */
async function pixels(png: Buffer): Promise<{ w: number; h: number; d: Uint8ClampedArray }> {
  const m = await napi();
  const im = await m.loadImage(png);
  const c = m.createCanvas(im.width, im.height);
  const ctx = c.getContext("2d");
  ctx.drawImage(im, 0, 0);
  return { w: im.width, h: im.height, d: ctx.getImageData(0, 0, im.width, im.height).data as unknown as Uint8ClampedArray };
}

function compta(p: { w: number; h: number; d: Uint8ClampedArray }, rgb: [number, number, number], tol = 40, zona?: { x0: number; y0: number; x1: number; y1: number }): number {
  let n = 0;
  const z = zona ?? { x0: 0, y0: 0, x1: p.w, y1: p.h };
  for (let y = z.y0; y < z.y1; y++)
    for (let x = z.x0; x < z.x1; x++) {
      const i = (y * p.w + x) * 4;
      if (Math.abs(p.d[i] - rgb[0]) < tol && Math.abs(p.d[i + 1] - rgb[1]) < tol && Math.abs(p.d[i + 2] - rgb[2]) < tol) n++;
    }
  return n;
}

async function renderFotograma(e: Edicio, dir: string, t: number, escala: number): Promise<Buffer> {
  const tmp = join(dir, `tmp-${Math.round(t * 1000)}-${Math.random().toString(36).slice(2, 7)}`);
  execFileSync("mkdir", ["-p", tmp]);
  const recursos = new Map<string, RecursMeta>();
  const ent: EntornRender = { fitxer: () => null, fitxerAdhesiu: () => null, lutsDir: LUTS, fontsDir: resolve(__dirname, "..", "public", "fonts", "altaveu"), dirTmp: tmp };
  const pre = await preparaPrerenders(e, { dirTmp: tmp, format: "9:16", escala, recursos, entorn: ent });
  ent.prerender = (id) => pre.get(id) ?? null;
  const g = planificaRender(e, recursos, ent, { format: "9:16", escala, finestra: { de: t, a: t + 1 / 30 }, senseAudio: true });
  const f = construeixFiltre(g, ent);
  for (const a of f.auxiliars) writeFileSync(a.cami, a.contingut);
  return execFileSync("ffmpeg", argsRender(g, f, { sortida: "-", mode: "png" }), { maxBuffer: 80e6 });
}

describe("fonts pujades a l'ASS (E11)", () => {
  it("els subtítols amb una font pujada TTF fan servir la seva família i mètriques; WOFF2 → reserva", () => {
    const e = edicioBase();
    e.subtitols.activat = true;
    e.subtitols.estil = { ...e.subtitols.estil, fontActiu: "fpujada" };
    registraFontActiu({ id: "fpujada", fitxer: resolve(__dirname, "..", "public", "fonts", "altaveu", "AtkinsonHyperlegible-Bold.ttf"), format: "ttf", familia: "Atkinson Hyperlegible", subfamilia: "Bold", pes: 700, factorAss: 1.24 });
    const ass = generarAssV2(normalitzaEdicio(e), "9:16");
    expect(ass).toMatch(/Style: [^,]+,Atkinson Hyperlegible,/);
    registraFontActiu({ id: "fpujada", fitxer: "/no/existeix.woff2", format: "woff2", familia: "Una Altra", subfamilia: "", pes: 400, factorAss: 1.2 });
    expect(generarAssV2(normalitzaEdicio(e), "9:16")).not.toContain("Una Altra");
  });
});

describe("registre del render P5", () => {
  it("text ric, formes noves i capes P5 van per pre-render; les formes v2 continuen pel geq", () => {
    const e = edicioBase();
    // El text ric surt de l'ASS: l'expansor de render el converteix en una capa «text-ric»
    const e2 = edicioBase();
    (e2.pistes[1] as PistaGrafics).clips.push(textRic(), nouClipText("Simple", 5, 2, "9:16", { id: "simple" }));
    const x = expandeixEdicio(normalitzaEdicio(e2), { ambit: "render", recursos: new Map() });
    const [a, b] = (x.pistes[1] as PistaGrafics).clips;
    expect(a).toMatchObject({ id: "tr1", tipus: "capa", capa: "text-ric" });
    expect(implClip(a)?.id).toBe("capa:text-ric");
    expect(b).toMatchObject({ id: "simple", tipus: "text" });
    expect(implClip(b)).toBeUndefined();
    expect(expandeixEdicio(normalitzaEdicio(e2), { ambit: "previsualitzacio", recursos: new Map() }).pistes[1]).toEqual(normalitzaEdicio(e2).pistes[1]);
    expect(implClip(capa("a", "forma", { ...propsFormaDe("rectangle") }))?.mode).toBe("font");
    expect(implClip(capa("b", "forma", { ...propsFormaDe("estrella") }))?.mode).toBe("prerender");
    expect(implClip(capa("c", "forma", { ...propsFormaDe("el·lipse"), dibuixa: { durada: 1, retard: 0, farcimentDespres: true } }))?.mode).toBe("prerender");
    for (const id of ["grafic-dades", "lottie", "document", "targeta"]) expect(implClip(capa("x", id, {}))?.mode).toBe("prerender");
    expect(e.pistes.length).toBe(2);
  });
});

describe.skipIf(!teFfmpeg())("render P5 amb ffmpeg", () => {
  const dir = mkdtempSync(join(tmpdir(), "altaveu-p5-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("fotograma amb text ric, forma animada i gràfic de dades", async () => {
    const e = edicioBase();
    // Una pista per gràfic (els clips d'una mateixa pista no es poden encavalcar)
    e.pistes.push({ id: "pg2", nom: "G2", tipus: "grafics", clips: [] }, { id: "pg3", nom: "G3", tipus: "grafics", clips: [] });
    (e.pistes[1] as PistaGrafics).clips.push(textRic());
    (e.pistes[2] as PistaGrafics).clips.push(capa("estr", "forma", { ...propsFormaDe("estrella"), farciment: "#3FA37A", contorn: "#FFFFFF", gruix: 8, dibuixa: { durada: 1, retard: 0, farcimentDespres: true } }, { transform: { ...transformDefecte(), x: 0.25, y: 0.45, escala: 0.8 } }));
    (e.pistes[3] as PistaGrafics).clips.push(capa("graf", "grafic-dades", { ...propsGraficDe("columnes"), fons: null, durAnim: 0.6, retard: 0.1 }, { transform: { ...transformDefecte(), x: 0.5, y: 0.72 } }));
    const n = normalitzaEdicio(e);
    const sortida = await renderFotograma(n, dir, 2, 0.5);
    writeFileSync(join(dir, "p5.png"), sortida);
    if (process.env.ALTAVEU_P5_DESA) writeFileSync(process.env.ALTAVEU_P5_DESA, sortida);
    const p = await pixels(sortida);
    expect(p.w).toBe(540);
    expect(p.h).toBe(960);
    // Text: groc (tram) i vermell (contorn) a la meitat de dalt
    expect(compta(p, [250, 204, 21], 50, { x0: 0, y0: 100, x1: 540, y1: 300 })).toBeGreaterThan(300);
    expect(compta(p, [229, 72, 77], 50, { x0: 0, y0: 100, x1: 540, y1: 300 })).toBeGreaterThan(100);
    // Estrella verda a l'esquerra
    expect(compta(p, [63, 163, 122], 40, { x0: 0, y0: 300, x1: 270, y1: 560 })).toBeGreaterThan(1000);
    // Columnes (paleta: #4C8BD9, #E2B93B, #E5484D) a baix
    expect(compta(p, [76, 139, 217], 40, { x0: 0, y0: 560, x1: 540, y1: 960 })).toBeGreaterThan(500);
    expect(compta(p, [226, 185, 59], 40, { x0: 0, y0: 560, x1: 540, y1: 960 })).toBeGreaterThan(500);
  }, 120_000);

  it("la forma «dibuixa» s'anima: al principi només hi ha part del traç i al final, el farciment", async () => {
    const e = edicioBase();
    (e.pistes[1] as PistaGrafics).clips.push(capa("el", "forma", { ...propsFormaDe("el·lipse"), w: 600, h: 600, farciment: "#4C8BD9", contorn: "#FACC15", gruix: 20, dibuixa: { durada: 2, retard: 0, farcimentDespres: true } }));
    const n = normalitzaEdicio(e);
    const a = await pixels(await renderFotograma(n, dir, 0.5, 0.5));
    const b = await pixels(await renderFotograma(n, dir, 3, 0.5));
    expect(compta(a, [250, 204, 21], 50)).toBeLessThan(compta(b, [250, 204, 21], 50));
    expect(compta(a, [76, 139, 217], 30)).toBe(0);
    expect(compta(b, [76, 139, 217], 30)).toBeGreaterThan(10_000);
  }, 120_000);

  it("PARITAT: el fotograma d'ffmpeg coincideix amb el pintor del navegador (targeta i gràfic)", async () => {
    for (const [id, props] of [
      ["targeta", { ...propsTargetaDe("titular"), titol: "El pressupost, aprovat", text: "Amb els vots a favor de tres grups", mitja: "Diari", entrada: 0 }],
      ["grafic-dades", { ...propsGraficDe("barres"), durAnim: 0, fons: "#202020" }],
      ["lottie", { origen: "coleccio", ref: "no", w: 400, h: 400, velocitat: 1, bucle: false, color: null }],
      ["forma", { ...propsFormaDe("fletxa"), w: 600, h: 140 }],
    ] as const) {
      const e = edicioBase();
      const c = capa("cp", id, props as unknown as Record<string, unknown>);
      (e.pistes[1] as PistaGrafics).clips.push(c);
      const n = normalitzaEdicio(e);
      const escala = 0.5;
      const out = await pixels(await renderFotograma(n, dir, 2, escala));
      // Referència: el mateix pintor sobre negre, a la mateixa mida, centrat
      const { w, h, escala: s } = midaLlencCapa(c, "9:16", escala);
      const ent: EntornRender = { fitxer: () => null, fitxerAdhesiu: () => null, lutsDir: LUTS, fontsDir: null, dirTmp: dir };
      const { m, entorn } = await preparaCanvas(ent, []);
      const L = llenc(m, w, h);
      pintorCapa(id)!.pinta(L.ctx, c, { tRel: 2, w, h, escala: s, durada: 4 }, entorn);
      const ref = m.createCanvas(FORMATS["9:16"].w * escala, FORMATS["9:16"].h * escala);
      const rc = ref.getContext("2d");
      rc.fillStyle = "#000";
      rc.fillRect(0, 0, ref.width, ref.height);
      rc.drawImage(m.createCanvas(1, 1), 0, 0);
      const im = await m.loadImage(L.png());
      rc.drawImage(im, (ref.width - w) / 2, (ref.height - h) / 2);
      const r = { w: ref.width, h: ref.height, d: rc.getImageData(0, 0, ref.width, ref.height).data as unknown as Uint8ClampedArray };
      let dif = 0;
      for (let i = 0; i < r.d.length; i += 4) dif += Math.abs(r.d[i] - out.d[i]) + Math.abs(r.d[i + 1] - out.d[i + 1]) + Math.abs(r.d[i + 2] - out.d[i + 2]);
      const mitjana = dif / (r.w * r.h * 3);
      // yuv420p (croma a mitja resolució) i el reescalat donen petites diferències a les vores
      expect(mitjana, id).toBeLessThan(4);
    }
  }, 180_000);

  it("text amb màscara de vídeo (E7): el vídeo es veu dins de les lletres", async () => {
    const video = videoSintetic(dir, { nom: "v.mp4", durada: 4, w: 320, h: 180 })!;
    const e = edicioBase();
    const t = nouClipText("VÍDEO", 0, 4, "9:16", { id: "vm", transform: { x: 0.5, y: 0.5, escala: 1, rotacio: 0, opacitat: 1 }, animEntrada: null, animSortida: null });
    t.estil = { ...t.estil, mida: 200, font: "archivo-black", color: "#FFFFFF", caixa: null, contorn: 0, ombra: 0 };
    t.farcimentRecurs = { recursId: "rv", entrada: 1 };
    (e.pistes[1] as PistaGrafics).clips.push(t);
    const n = normalitzaEdicio(e);
    const tmp = join(dir, "tmp-video");
    execFileSync("mkdir", ["-p", tmp]);
    const recursos = new Map<string, RecursMeta>([["rv", { id: "rv", tipus: "VIDEO", durada: 4, amplada: 320, alcada: 180, fitxerOffset: 0, teAudio: true } as unknown as RecursMeta]]);
    const ent: EntornRender = { fitxer: (id) => (id === "rv" ? video : null), fitxerAdhesiu: () => null, lutsDir: LUTS, fontsDir: null, dirTmp: tmp };
    const pre = await preparaPrerenders(n, { dirTmp: tmp, format: "9:16", escala: 0.5, recursos, entorn: ent });
    ent.prerender = (id) => pre.get(id) ?? null;
    const g = planificaRender(n, recursos, ent, { format: "9:16", escala: 0.5, finestra: { de: 1, a: 1 + 1 / 30 }, senseAudio: true });
    const f = construeixFiltre(g, ent);
    for (const a of f.auxiliars) writeFileSync(a.cami, a.contingut);
    const p = await pixels(execFileSync("ffmpeg", argsRender(g, f, { sortida: "-", mode: "png" }), { maxBuffer: 80e6 }));
    // Dins de les lletres hi ha colors del testsrc2 (no blanc pur ni negre)
    const zona = { x0: 0, y0: 380, x1: 540, y1: 580 };
    let colors = 0;
    for (let y = zona.y0; y < zona.y1; y += 2)
      for (let x = zona.x0; x < zona.x1; x += 2) {
        const i = (y * p.w + x) * 4;
        const [r, gg, b] = [p.d[i], p.d[i + 1], p.d[i + 2]];
        if (Math.max(r, gg, b) - Math.min(r, gg, b) > 60) colors++;
      }
    expect(colors).toBeGreaterThan(200);
    expect(compta(p, [255, 255, 255], 8, zona)).toBeLessThan(200);
  }, 120_000);
});
