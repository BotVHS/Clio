/**
 * Altaveu v3 · P2 (color i imatge): render (registre d'efectes, màscares v3,
 * fusió, capa d'ajust, estabilització), accions i un fotograma REAL amb ffmpeg
 * d'un clip amb corbes (B1) limitades a una màscara Bézier (B9), croma i
 * mode de fusió (B6).
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import recursosFixture from "../__fixtures__/altaveu/recursos.json";
import { teFfmpeg, videoSintetic } from "../__fixtures__/altaveu/sintetic";
import {
  afegeixMascaraColor,
  afegeixPuntMascara,
  alternaAnimacioMascara,
  aplicaPredefinitColor,
  copiaAtributs,
  creaCapaAjust,
  enganxaAtributs,
  limitaEfecteAMascara,
  mouPuntMascara,
  posaExpansioMascara,
  posaFusio,
  posaParamsColor,
  treuMascara,
  treuPuntMascara,
} from "@/lib/altaveu/accions";
import { EFECTES } from "@/lib/altaveu/cataleg";
import { EFECTE_IDS_COLOR, PREDEFINITS_COLOR } from "@/lib/altaveu/cataleg/color";
import { migrarV2aV3, normalitzaEdicio, parseEdicio, trobaClip, type ClipVideo, type Edicio, type EdicioV2, type PistaVideo } from "@/lib/altaveu/edicio";
import type { RecursMeta } from "@/lib/altaveu/escena";
import { argsRender, construeixFiltre } from "@/lib/altaveu/render/filtres";
import { planificaRender, type EntornRender } from "@/lib/altaveu/render/planificador";
import { implClip, implEfecteVideo } from "@/lib/altaveu/render/registre";
import { setResolLutPropia } from "@/lib/altaveu/render/registre/efectes/lut-propia";
import { reclamaEstabilitza } from "@/lib/altaveu/render/registre/clips/estabilitza";
import { argsDetecta, argsTransforma } from "@/lib/altaveu/preparacio/estabilitza";
import { histograma, vectorscopi, formaOna } from "@/lib/altaveu/color/scopes";
import { cubeDeFuncio } from "@/lib/altaveu/color/cube";

const E = migrarV2aV3(fixture as unknown as EdicioV2);
const RECURSOS = new Map((recursosFixture as unknown as RecursMeta[]).map((r) => [r.id, r]));
const LUTS = resolve(__dirname, "..", "public", "altaveu", "luts");
const ENTORN: EntornRender = { fitxer: (id) => `/media/${id}`, fitxerAdhesiu: () => "/media/1f44f.png", lutsDir: LUTS, fontsDir: null, dirTmp: "/tmp/altaveu-test-p2" };
const clona = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const ctxEf = { ent: "a", sort: "b", id: "x", w: 320, h: 180, k: 1, lutsDir: "", anim: {}, ordre: (f: string) => f };

/** Edició de prova: corbes limitades a una Bézier al clip principal cA; croma i fusió «pantalla» a la superposició cC */
function edicioP2(): Edicio {
  let e = clona(E);
  e = afegeixMascaraColor(e, "cA", "bezier").e;
  const m = (trobaClip(e, "cA")!.clip as ClipVideo).mascares.find((x) => x.forma === "bezier")!;
  e = posaParamsColor(e, "cA", "corbes-rgb", { master: "[[0,1],[1,0]]" }).e; // inverteix
  const fx = (trobaClip(e, "cA")!.clip as ClipVideo).efectes.find((x) => x.efecte === "corbes-rgb")!;
  e = limitaEfecteAMascara(e, "cA", fx.id, m.id);
  e = posaParamsColor(e, "cC", "fusio-croma", { color: "#00FF00", similitud: 0.2, suavitat: 0.1, despill: 0.6 }).e;
  e = posaFusio(e, "cC", "pantalla");
  return e;
}

describe("P2 · catàleg i registres", () => {
  it("tots els efectes de color són «mvp» amb render i previsualització (excepte nomesRender)", async () => {
    const m = await import("@/components/altaveu/motor/registre");
    for (const id of EFECTE_IDS_COLOR) {
      expect(EFECTES[id].fase, id).toBe("mvp");
      expect(implEfecteVideo(id)?.ffmpeg, id).toBeTypeOf("function");
      if (!EFECTES[id].nomesRender) expect(m.efecteGlsl(id)?.glsl, id).toBeTruthy();
    }
  });

  it("filtres d'ffmpeg de cada efecte (fragments [a]…[b])", () => {
    const f = (id: string, p: Record<string, unknown>) => implEfecteVideo(id)!.ffmpeg(p as never, ctxEf);
    expect(f("corbes-rgb", { master: "[[0,0],[0.5,0.6],[1,1]]" })).toBe("[a]curves=m='0/0 0.501961/0.6 1/1'[b]");
    expect(f("corbes-rgb", {})).toBe("[a]null[b]");
    expect(f("rodes-color", { liftR: 0.2 })).toMatch(/^\[a\]lutrgb=r='clip\(255\*clip\(pow/);
    expect(f("temperatura-tint", { temperatura: 40, tint: 0 })).toBe("[a]colorchannelmixer=rr=1.1:bb=0.9[b]");
    expect(f("hsl", { verdTo: 30 })).toMatch(/^\[a\]lut3d=file='.+\.cube':interp=tetrahedral\[b\]$/);
    expect(f("iguala-color", { guanyR: 1.2 })).toContain("lutrgb=r='clip(val*1.2+0.5,0,255)'");
    expect(f("fusio-croma", { color: "#00FF00" })).toContain("chromakey=color=0x00FF00:similarity=0.12:blend=0.08");
    expect(f("fusio-croma", { color: "#00FF00", despill: 0.5 })).toContain("despill=type=green:mix=0.5:expand=0:red=0:green=-0.5");
    expect(f("perspectiva", { x0: 0.1 })).toContain("perspective=x0=W*0.1:y0=H*0:x1=W*1");
    expect(f("gra", { quantitat: 0.5, mida: 2 })).toContain("blend=all_mode=grainmerge");
    expect(f("redueix-soroll-imatge", {})).toBe("[a]hqdn3d=luma_spatial=4:chroma_spatial=3:luma_tmp=3:chroma_tmp=2.25[b]");
    expect(f("nitidesa-avancada", { radi: 7, quantitat: 1 })).toBe("[a]unsharp=lx=7:ly=7:la=1:cx=3:cy=3:ca=0[b]");
    expect(f("estabilitza-deshake", {})).toContain("deshake=rx=16:ry=16");
    // LUT pròpia: amb el fitxer de l'actiu (resolució substituïble), barrejada amb la intensitat
    const dir = mkdtempSync(join(tmpdir(), "p2lut-"));
    writeFileSync(join(dir, "lut.cube"), cubeDeFuncio((c) => c, 5));
    setResolLutPropia((id) => (id === "lut1" ? join(dir, "lut.cube") : null));
    expect(f("lut-propia", { actiu: "lut1", intensitat: 0.5 })).toContain("blend=all_mode=normal:all_opacity=0.5");
    expect(f("lut-propia", { actiu: "desconeguda" })).toBe("[a]null[b]");
  });

  it("temperatura i tint animats: sendcmd a dues instàncies diferents", () => {
    const ordres: string[] = [];
    const out = implEfecteVideo("temperatura-tint")!.ffmpeg({ temperatura: 20, tint: 10 }, { ...ctxEf, anim: { temperatura: "t", tint: "t" }, ordre: (fl: string, op: string) => (ordres.push(`${fl}@x ${op}`), `${fl}@x`) });
    expect(out).toContain("colorchannelmixer@x=rr=");
    expect(out).toContain("colorchannelmixer@t@x=rr=");
    expect(ordres).toEqual(["colorchannelmixer@x rr", "colorchannelmixer@x bb", "colorchannelmixer@t@x rr", "colorchannelmixer@t@x gg", "colorchannelmixer@t@x bb"]);
  });

  it("estabilització (vidstab): reclama els vídeos amb «estabilitza» a velocitat 1 i fa dues passades", () => {
    const e = posaParamsColor(clona(E), "cA", "estabilitza", { suavitat: 20, zoom: 4 }).e;
    const cA = trobaClip(e, "cA")!.clip;
    expect(reclamaEstabilitza(cA)).toBe(true);
    expect(implClip(cA)?.id).toBe("estabilitza");
    expect(reclamaEstabilitza({ ...(cA as ClipVideo), velocitat: 2 })).toBe(false);
    expect(reclamaEstabilitza({ ...(cA as ClipVideo), revers: true })).toBe(false);
    const t = { cami: "/m/a.mp4", ss: 2, tram: 3, w: 320, h: 180, fps: 30, teAudio: true };
    expect(argsDetecta(t, "/t/x.trf").join(" ")).toContain("vidstabdetect=shakiness=6:accuracy=12:result='/t/x.trf'");
    expect(argsTransforma(t, "/t/x.trf", { suavitat: 20, zoom: 4 }, "/t/o.mp4").join(" ")).toContain("vidstabtransform=input='/t/x.trf':smoothing=20:zoom=4");
  });
});

describe("P2 · graf del render (màscares v3, fusió, capa d'ajust)", () => {
  it("corbes limitades a la Bézier i croma + fusió «pantalla» a la superposició", () => {
    const e = edicioP2();
    const g = planificaRender(e, RECURSOS, ENTORN, { format: "9:16", escala: 1 / 3 });
    const f = construeixFiltre(g, ENTORN);
    // Les corbes no són a la cadena del clip sinó a l'etapa de màscares
    expect(f.filtre).toContain("curves=m='0/1 1/0'");
    expect(f.filtre).toMatch(/movie=filename='\/tmp\/altaveu-test-p2\/mq\d+\.pgm',format=gray/);
    expect(f.filtre).toContain("maskedmerge");
    expect(f.auxiliars.some((a) => a.cami.endsWith(".pgm") && a.contingut.startsWith("P2\n"))).toBe(true);
    expect(f.filtre).toContain("chromakey=color=0x00FF00");
    expect(f.filtre).toContain("blend=all_mode=screen:shortest=1");
    expect(f.filtre).toContain("alphamerge");
  });

  it("Bézier animada: seqüència de PGM; qualificador: lut3d sobre la mateixa capa", () => {
    let e = edicioP2();
    const m = (trobaClip(e, "cA")!.clip as ClipVideo).mascares.find((x) => x.forma === "bezier")!;
    e = alternaAnimacioMascara(e, "cA", m.id, 0);
    e = mouPuntMascara(e, "cA", m.id, 0, { x: 0.1, y: 0.1 }, 2);
    const g = planificaRender(e, RECURSOS, ENTORN, { format: "9:16", escala: 1 / 3, finestra: { de: 0, a: 1 }, senseAudio: true });
    const f = construeixFiltre(g, ENTORN);
    expect(f.filtre).toMatch(/movie=filename='[^']+-%05d\.pgm':f=image2/);
    expect(f.auxiliars.filter((a) => a.cami.endsWith(".pgm")).length).toBeGreaterThan(5);
    let e2 = afegeixMascaraColor(clona(E), "cA", "qualificador").e;
    const q = (trobaClip(e2, "cA")!.clip as ClipVideo).mascares[0];
    e2 = posaParamsColor(e2, "cA", "temperatura-tint", { temperatura: 50 }).e;
    const fx = (trobaClip(e2, "cA")!.clip as ClipVideo).efectes.find((x) => x.efecte === "temperatura-tint")!;
    e2 = limitaEfecteAMascara(e2, "cA", fx.id, q.id);
    const f2 = construeixFiltre(planificaRender(e2, RECURSOS, ENTORN, { format: "9:16", escala: 1 / 3 }), ENTORN);
    expect(f2.filtre).toMatch(/format=gbrp,lut3d=file='[^']+\.cube':interp=tetrahedral,format=gbrp,extractplanes=g/);
  });

  it("capa d'ajust amb una correcció limitada a una màscara", () => {
    let { e, id } = creaCapaAjust(clona(E), 2, 3, [{ efecte: "corbes-rgb", params: { master: "[[0,0.2],[1,0.8]]" } }]);
    expect(id).toBeTruthy();
    e = posaParamsColor(e, id!, "bn", { intensitat: 1 }).e;
    const r = afegeixMascaraColor(e, id!, "bezier");
    e = r.e;
    const bn = (trobaClip(e, id!)!.clip as unknown as { efectes: Array<{ id: string; efecte: string }> }).efectes.find((x) => x.efecte === "bn")!;
    e = limitaEfecteAMascara(e, id!, bn.id, r.id);
    const f = construeixFiltre(planificaRender(e, RECURSOS, ENTORN, { format: "9:16", escala: 1 / 3 }), ENTORN);
    expect(f.filtre).toContain("curves=m='0/0.2 1/0.8'");
    expect(f.filtre).toContain("hue=s=0");
    expect(f.filtre).toContain("maskedmerge");
    expect(f.filtre).toMatch(/enable='between\(t,2\.000,5\.000\)'/);
  });
});

describe("P2 · accions", () => {
  it("copiar i enganxar atributs: ids nous, màscares i animacions reanomenades", () => {
    let e = edicioP2();
    const m = (trobaClip(e, "cA")!.clip as ClipVideo).mascares.find((x) => x.forma === "bezier")!;
    e = posaExpansioMascara(e, "cA", m.id, 12);
    e = alternaAnimacioMascara(e, "cA", m.id, 0);
    const a = copiaAtributs(e, "cA")!;
    const e2 = enganxaAtributs(e, ["cB"], a);
    const cB = trobaClip(e2, "cB")!.clip as ClipVideo;
    const mb = cB.mascares.find((x) => x.forma === "bezier")!;
    expect(mb.id).not.toBe(m.id);
    expect(cB.efectes.find((x) => x.efecte === "corbes-rgb")!.mascaraId).toBe(mb.id);
    expect(Object.keys(cB.keyframes ?? {}).some((k) => k.startsWith(`mask:${mb.id}:p0x`))).toBe(true);
    expect((cB.ext?.["p2.mascares"] as Record<string, { expansio: number }>)[mb.id].expansio).toBe(12);
    // L'edició resultant és vàlida (zod + extensions registrades)
    expect(() => parseEdicio(e2)).not.toThrow();
  });

  it("predefinits de color, fusió i punts de la Bézier", () => {
    let e = aplicaPredefinitColor(clona(E), ["cA", "cB"], PREDEFINITS_COLOR[1].efectes);
    expect((trobaClip(e, "cB")!.clip as ClipVideo).efectes.find((x) => x.efecte === "temperatura-tint")!.params.temperatura).toBe(20);
    expect(posaFusio(e, "cK", "multiplica")).toBe(e); // un color no té fusió
    e = posaFusio(e, "cC", "multiplica");
    expect((trobaClip(e, "cC")!.clip as ClipVideo).fusio).toBe("multiplica");
    const r = afegeixMascaraColor(e, "cA", "bezier");
    e = afegeixPuntMascara(r.e, "cA", r.id!, 1);
    expect((trobaClip(e, "cA")!.clip as ClipVideo).mascares.find((x) => x.id === r.id)!.punts).toHaveLength(5);
    e = treuPuntMascara(e, "cA", r.id!, 0);
    expect((trobaClip(e, "cA")!.clip as ClipVideo).mascares.find((x) => x.id === r.id)!.punts).toHaveLength(4);
    e = treuMascara(e, "cA", r.id!);
    expect((trobaClip(e, "cA")!.clip as ClipVideo).mascares.some((x) => x.id === r.id)).toBe(false);
  });

  it("scopes: histograma, forma d'ona i vectorscopi d'una imatge coneguda", () => {
    const px = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < 16; i++) px.set(i < 8 ? [255, 0, 0, 255] : [128, 128, 128, 255], i * 4);
    const h = histograma(px);
    expect(h.r[255]).toBe(8);
    expect(h.g[128]).toBe(8);
    expect(formaOna(px, 4, 4, 4).reduce((a, b) => a + b, 0)).toBe(16);
    const v = vectorscopi(px, 65);
    expect(v[32 * 65 + 32]).toBe(8); // els grisos al centre
  });
});

describe.skipIf(!teFfmpeg())("P2 · integració amb ffmpeg", () => {
  const dir = mkdtempSync(join(tmpdir(), "altaveu-p2-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("fotograma amb corbes (B1) dins d'una Bézier (B9) i croma + fusió (B6)", () => {
    const fitxers: Record<string, string> = {};
    for (const id of ["rA", "rB", "rC"]) fitxers[id] = videoSintetic(dir, { nom: `${id}.mp4`, durada: 50, w: 320, h: 180, fps: 30 })!;
    const tmp = join(dir, "tmp");
    mkdirSync(tmp, { recursive: true });
    const ent: EntornRender = { fitxer: (id) => fitxers[id] ?? null, fitxerAdhesiu: () => null, lutsDir: LUTS, fontsDir: null, dirTmp: tmp };
    const prepara = (e0: Edicio) => {
      const e = clona(e0);
      for (const p of e.pistes) if (p.tipus !== "grafics") (p as PistaVideo).clips = (p as PistaVideo).clips.filter((c) => c.tipus !== "imatge" && (!("recursId" in c) || !c.recursId || fitxers[c.recursId])) as PistaVideo["clips"];
      return normalitzaEdicio(e);
    };
    const fotograma = (e: Edicio, nom: string) => {
      const g = planificaRender(prepara(e), RECURSOS, ent, { format: "9:16", escala: 0.25, finestra: { de: 4, a: 4 + 1 / 30 }, senseAudio: true });
      const f = construeixFiltre(g, ent);
      for (const a of f.auxiliars) writeFileSync(a.cami, a.contingut);
      const png = execFileSync("ffmpeg", argsRender(g, f, { sortida: "-", mode: "png" }), { maxBuffer: 50e6 });
      writeFileSync(join(process.env.ALTAVEU_P2_FOTOGRAMES ?? dir, nom), png);
      const raw = execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "png_pipe", "-i", "-", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { input: png, maxBuffer: 50e6 });
      return { png, raw: new Uint8Array(raw), w: g.W, h: g.H };
    };
    const amb = fotograma(edicioP2(), "p2-amb.png");
    const sense = fotograma(E, "p2-sense.png");
    expect(amb.png.subarray(1, 4).toString()).toBe("PNG");
    const px = (r: typeof amb, x: number, y: number) => Array.from(r.raw.subarray((Math.round(y * r.h) * r.w + Math.round(x * r.w)) * 3, (Math.round(y * r.h) * r.w + Math.round(x * r.w)) * 3 + 3));
    // Dins de la Bézier (0.3..0.7 × 0.35..0.65) la imatge del clip principal és invertida; a fora, no
    const dins = (x: number, y: number) => px(amb, x, y).reduce((s, v, k) => s + Math.abs(v - (255 - px(sense, x, y)[k])), 0);
    const fora = (x: number, y: number) => px(amb, x, y).reduce((s, v, k) => s + Math.abs(v - px(sense, x, y)[k]), 0);
    expect(fora(0.1, 0.1)).toBeLessThan(30);
    expect(dins(0.5, 0.36)).toBeLessThan(60);
    if (process.env.ALTAVEU_P2_FOTOGRAMES) expect(existsSync(join(process.env.ALTAVEU_P2_FOTOGRAMES, "p2-amb.png"))).toBe(true);
  }, 120_000);

  it("B5: pre-render estabilitzat amb vidstab (dues passades) com a vídeo del graf", async () => {
    const filtres = execFileSync("ffmpeg", ["-hide_banner", "-filters"]).toString();
    if (!/vidstabdetect/.test(filtres)) return;
    const cami = videoSintetic(dir, { nom: "tremola.mp4", durada: 2, w: 320, h: 180, fps: 30 })!;
    const tmp = join(dir, "tmp-estab");
    mkdirSync(tmp, { recursive: true });
    const e = posaParamsColor(clona(E), "cA", "estabilitza", { suavitat: 10, zoom: 2 }).e;
    const clip = { ...(trobaClip(e, "cA")!.clip as ClipVideo), entrada: 1820, sortida: 1821.5 };
    const impl = implClip(clip)!;
    const ent: EntornRender = { fitxer: () => cami, fitxerAdhesiu: () => null, lutsDir: LUTS, fontsDir: null, dirTmp: tmp };
    const pre = await impl.prerender!(clip, { dirTmp: tmp, format: "9:16", fps: 30, escala: 0.25, edicio: e, recursos: RECURSOS, entorn: ent });
    expect(existsSync(pre.cami)).toBe(true);
    expect(pre.durada).toBeCloseTo(1.5, 3);
    const info = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", pre.cami]).toString().trim();
    expect(info).toBe(`${pre.amplada},${pre.alcada}`);
  }, 120_000);
});
