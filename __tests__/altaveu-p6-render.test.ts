/**
 * Altaveu v3 · P6 — render: camí GL per CPU (altaveu-gl) per a les transicions de
 * la biblioteca i `glitch`, reserva sense GL, efectes GL, i render per trossos (F1).
 * Els tests d'integració compilen tools/altaveu-gl/altaveu-gl.c (gcc + libEGL/libGLESv2)
 * i fan servir ffmpeg; si no n'hi ha, se salten.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { teFfmpeg, videoSintetic } from "../__fixtures__/altaveu/sintetic";
import { llistaBiblioteca } from "@/lib/altaveu/cataleg/biblioteca";
import { fsRenderEntrada, fsRenderTransicio } from "@/lib/altaveu/biblioteca/glsl";
import { edicioPerDefecte, normalitzaEdicio, nouClipVideo, type ClipVideo, type Edicio, type PistaVideo, type Transicio } from "@/lib/altaveu/edicio";
import type { RecursMeta } from "@/lib/altaveu/escena";
import { argsRender, construeixFiltre } from "@/lib/altaveu/render/filtres";
import { preparaRenderGl, transicionsAmbFinestra } from "@/lib/altaveu/render/finestres-gl";
import { reiniciaEstatGl, estatGl } from "@/lib/altaveu/render/gl";
import { planificaRender, type EntornRender } from "@/lib/altaveu/render/planificador";
import { implTransicio } from "@/lib/altaveu/render/registre";
import { GLSL_GLITCH } from "@/lib/altaveu/render/registre/transicions/gl";
import { clauFinestra, marcaCaptura } from "@/lib/altaveu/render/transicions-gl";
import { planTrossos, renderitzaPerTrossos } from "@/lib/altaveu/render/trossos";

const W = 320;
const H = 180;
const recurs = (id: string): RecursMeta => ({ id, tipus: "VIDEO", amplada: W, alcada: H, fps: 30, fitxerOffset: 0, origenInici: 0, origenFi: 40, durada: 40 });
const RECURSOS = new Map(["rA", "rB", "rC"].map((id) => [id, recurs(id)]));

/** Edició 16:9 amb clips consecutius a la principal i transicions entre cada parell */
function edicio(durades: number[], transicions: Array<string | null>, D = 0.5): Edicio {
  const e = edicioPerDefecte({ tipus: "buit", format: "16:9" });
  let t = 0;
  const clips = durades.map((d, i) => {
    const c = nouClipVideo(["rA", "rB", "rC"][i % 3], 0, d, { id: `c${i}`, inici: t });
    t += d - (transicions[i] ? D : 0);
    return c;
  });
  (e.pistes[0] as PistaVideo).clips = clips;
  e.transicions = transicions.flatMap((tr, i) => (tr && clips[i + 1] ? [{ id: `t${i}`, clipA: clips[i].id, clipB: clips[i + 1].id, tipus: tr as Transicio["tipus"], durada: D }] : []));
  e.subtitols = { ...e.subtitols, linies: [] };
  return normalitzaEdicio(e);
}

const ENTORN: EntornRender = { fitxer: (id) => `/media/${id}.mp4`, fitxerAdhesiu: () => null, lutsDir: "/tmp", fontsDir: null, dirTmp: "/tmp/altaveu-p6" };

describe("transicions GL al graf (pur)", () => {
  it("bib:* amb render GL i glitch van pel camí «prerender»", () => {
    expect(implTransicio("bib:remoli")?.cami).toBe("prerender");
    expect(implTransicio("glitch")?.cami).toBe("prerender");
    expect(implTransicio("bib:fos-lineal-exemple")?.cami).toBe("xfade");
    expect(implTransicio("fos")?.cami).toBe("xfade");
  });

  it("sense finestra: reserva dins del graf (fos; glitch: l'expressió custom de sempre)", () => {
    const f = construeixFiltre(planificaRender(edicio([4, 4], ["bib:remoli"]), RECURSOS, ENTORN, { format: "16:9" }), ENTORN).filtre;
    expect(f).toContain("xfade=transition=fade:duration=0.5");
    const g = construeixFiltre(planificaRender(edicio([4, 4], ["glitch"]), RECURSOS, ENTORN, { format: "16:9" }), ENTORN).filtre;
    expect(g).toContain("xfade=transition=custom");
  });

  it("amb finestra: A fins a l'offset + finestra (movie) + B des de D (concat)", () => {
    const ent: EntornRender = { ...ENTORN, prerender: (id) => (id === clauFinestra("c1") ? { cami: "/tmp/finestra.mkv", amplada: W, alcada: H, durada: 0.5, teAudio: false } : null) };
    const f = construeixFiltre(planificaRender(edicio([4, 4], ["bib:remoli"]), RECURSOS, ent, { format: "16:9" }), ent).filtre;
    expect(f).toContain("movie=filename='/tmp/finestra.mkv'");
    expect(f).toMatch(/trim=end=3\.500/);
    expect(f).toMatch(/trim=start=0\.500/);
    expect(f).toContain("concat=n=3:v=1:a=0");
    expect(f).not.toContain("xfade=transition=fade");
  });

  it("en mode captura treu la cua d'A i el cap de B", () => {
    const ent = marcaCaptura({ ...ENTORN });
    const g = planificaRender(edicio([4, 4], ["bib:cub"]), RECURSOS, ent, { format: "16:9", finestra: { de: 3.5, a: 4 }, senseAudio: true });
    const f = construeixFiltre(g, ent).filtre;
    expect(f).toContain("[trA_c1]");
    expect(f).toContain("[trB_c1]");
    expect(transicionsAmbFinestra(edicio([4, 4, 4], ["bib:cub", "fos"]), RECURSOS, ENTORN, { format: "16:9", escala: 1, marca: null })).toEqual([{ clipB: "c1", tipus: "bib:cub", t: 3.5, durada: 0.5, params: {} }]);
  });
});

describe("F1: pla de trossos (pur)", () => {
  it("parteix a la graella de fotogrames, fora de les transicions i amb trossos ≥ mínim/2", () => {
    const e = edicio([10, 10, 10, 10], ["fos", null, "fos"]);
    const gr = planificaRender(e, RECURSOS, ENTORN, { format: "16:9" });
    const t = planTrossos(gr, 4, 8)!;
    expect(t.length).toBeGreaterThan(1);
    expect(t[0].de).toBe(0);
    expect(t.at(-1)!.a).toBeCloseTo(gr.durada, 3);
    for (let i = 1; i < t.length; i++) expect(t[i].de).toBe(t[i - 1].a);
    const zones = gr.principal.filter((s) => s.transicio).map((s) => [s.transicio!.offset, s.transicio!.offset + s.transicio!.durada]);
    for (const x of t.slice(1)) {
      expect(Math.abs(x.de * 30 - Math.round(x.de * 30))).toBeLessThan(1e-6);
      for (const [a, b] of zones) expect(x.de <= a || x.de >= b).toBe(true);
    }
    // El límit de clip sense transició (19,5 s) es prefereix si és a prop del punt ideal
    expect(t.some((x) => Math.abs(x.de - 19.5) < 1e-6)).toBe(true);
  });
  it("no s'aplica amb 1 fil, vídeos curts ni finestres", () => {
    const gr = planificaRender(edicio([5, 5], [null]), RECURSOS, ENTORN, { format: "16:9" });
    expect(planTrossos(gr, 1, 8)).toBeNull();
    expect(planTrossos(gr, 4, 8)).toBeNull();
  });
});

// ─── Integració ───────────────────────────────────────────────────────────────

const dir = mkdtempSync(join(tmpdir(), "altaveu-p6-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Compila altaveu-gl al directori temporal (si hi ha gcc i les capçaleres d'EGL/GLES) */
function compilaGl(): string | null {
  const font = resolve(__dirname, "..", "tools", "altaveu-gl", "altaveu-gl.c");
  const bin = join(dir, "altaveu-gl");
  const r = spawnSync("gcc", ["-O2", "-o", bin, font, "-lEGL", "-lGLESv2"], { encoding: "utf8" });
  if (r.status !== 0 || !existsSync(bin)) return null;
  const ok = spawnSync(bin, ["--info", "--w", "2", "--h", "2"], { env: { ...process.env, GALLIUM_DRIVER: "llvmpipe", LIBGL_ALWAYS_SOFTWARE: "1" } });
  return ok.status === 0 ? bin : null;
}

const FFMPEG = teFfmpeg();
const GL = FFMPEG ? compilaGl() : null;

function ffprobe(f: string): { durada: number; fotogrames: number } {
  const out = execFileSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames:format=duration", "-of", "json", f], { encoding: "utf8" });
  const j = JSON.parse(out) as { streams: Array<{ nb_read_frames: string }>; format: { duration: string } };
  return { durada: Number(j.format.duration), fotogrames: Number(j.streams[0].nb_read_frames) };
}

/** Fotograma i (RGB24 W×H) d'un vídeo */
function fotograma(f: string, t: number): Buffer {
  return execFileSync("ffmpeg", ["-v", "error", "-ss", t.toFixed(3), "-i", f, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1e8 });
}
const diferencia = (a: Buffer, b: Buffer) => {
  let s = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) s += Math.abs(a[i] - b[i]);
  return s / Math.min(a.length, b.length);
};

describe.skipIf(!FFMPEG)("integració: render amb ffmpeg", () => {
  const fitxers: Record<string, string> = {};
  beforeAll(() => {
    for (const id of ["rA", "rB", "rC"]) fitxers[id] = videoSintetic(dir, { nom: `${id}.mp4`, durada: 40, w: W, h: H, fps: 30, freq: 300 + id.charCodeAt(1) })!;
  });
  const entorn = (sub: string): EntornRender => {
    const d = join(dir, sub);
    mkdirSync(d, { recursive: true });
    return { fitxer: (id) => fitxers[id] ?? null, fitxerAdhesiu: () => null, lutsDir: "/tmp", fontsDir: null, dirTmp: d };
  };
  async function renderitza(e: Edicio, sub: string): Promise<string> {
    const ent = entorn(sub);
    const recursos = new Map(RECURSOS);
    const e2 = await preparaRenderGl(e, recursos, ent, { format: "16:9", escala: 0.25, marca: null, dirTmp: join(ent.dirTmp, "gl") });
    const gr = planificaRender(e2, recursos, ent, { format: "16:9", escala: 0.25 });
    const f = construeixFiltre(gr, ent);
    for (const a of f.auxiliars) writeFileSync(a.cami, a.contingut);
    const script = join(ent.dirTmp, "filtre.txt");
    writeFileSync(script, f.filtre);
    const sortida = join(ent.dirTmp, "out.mp4");
    execFileSync("ffmpeg", argsRender(gr, f, { sortida, mode: "mp4", preset: "ultrafast", crf: 28, filtreScript: script }), { stdio: "ignore" });
    return sortida;
  }

  it("sense altaveu-gl (ALTAVEU_GL=0) l'exportació no es trenca: fos de reserva", async () => {
    process.env.ALTAVEU_GL = "0";
    reiniciaEstatGl();
    try {
      const out = await renderitza(edicio([3, 3], ["bib:remoli"]), "reserva");
      const p = ffprobe(out);
      expect(p.fotogrames).toBe(165); // (3 + 3 − 0,5) s × 30
    } finally {
      delete process.env.ALTAVEU_GL;
      reiniciaEstatGl();
    }
  }, 120_000);

  describe.skipIf(!GL)("amb altaveu-gl (EGL surfaceless + llvmpipe)", () => {
    beforeAll(() => {
      process.env.ALTAVEU_GL_PATH = GL!;
      reiniciaEstatGl();
    });
    afterAll(() => {
      delete process.env.ALTAVEU_GL_PATH;
      reiniciaEstatGl();
    });

    it("arrenca amb llvmpipe i compila TOTES les entrades de la biblioteca i el glitch", async () => {
      const estat = await estatGl();
      expect(estat.ok).toBe(true);
      expect(estat.renderer).toMatch(/llvmpipe|softpipe|Mesa|Gallium/i);
      const fonts = [...llistaBiblioteca().map((e) => ({ id: e.id, fs: fsRenderEntrada(e), efecte: e.tipus === "efecte" })), { id: "glitch", fs: fsRenderTransicio(GLSL_GLITCH, "gl-transitions"), efecte: false }];
      for (const x of fonts) {
        const frag = join(dir, `${x.id}.frag`);
        writeFileSync(frag, x.fs);
        const r = spawnSync(GL!, ["--w", "64", "--h", "36", "--frag", frag, "--comprova", "--mode", x.efecte ? "efecte" : "transicio"], { encoding: "utf8", env: { ...process.env, GALLIUM_DRIVER: "llvmpipe", LIBGL_ALWAYS_SOFTWARE: "1" } });
        expect(r.status, `${x.id}: ${r.stderr}`).toBe(0);
      }
    }, 120_000);

    it("transició de biblioteca (Remolí) pel camí GL: mateixa durada i diferent del fos de reserva", async () => {
      const e = edicio([3, 3], ["bib:remoli"]);
      const gl = await renderitza(e, "gl");
      expect(ffprobe(gl).fotogrames).toBe(165);
      process.env.ALTAVEU_GL = "0";
      reiniciaEstatGl();
      const fos = await renderitza(e, "fos");
      delete process.env.ALTAVEU_GL;
      reiniciaEstatGl();
      // A meitat de la transició (2,75 s) el remolí deforma la imatge; abans, idèntics
      expect(diferencia(fotograma(gl, 2.75), fotograma(fos, 2.75))).toBeGreaterThan(4);
      expect(diferencia(fotograma(gl, 1.0), fotograma(fos, 1.0))).toBeLessThan(2);
    }, 180_000);

    it("glitch pel camí GL és molt més ràpid que xfade=custom", async () => {
      const e = edicio([3, 3], ["glitch"]);
      const t0 = Date.now();
      await renderitza(e, "glitch-gl");
      const ms = Date.now() - t0;
      // xfade=custom a 1080p: ~26 s només la finestra; amb GL, uns pocs segons tot el vídeo
      expect(ms).toBeLessThan(20_000);
    }, 120_000);

    it("efecte GL de la biblioteca (pixelat hexagonal) aplicat al clip", async () => {
      const e = edicio([3, 3], [null]);
      ((e.pistes[0] as PistaVideo).clips[1] as ClipVideo).efectes = [{ id: "fx1", efecte: "bib:pixelat-hexagonal", params: { mida: 24 }, actiu: true }];
      const amb = await renderitza(normalitzaEdicio(e), "efecte");
      const sense = await renderitza(edicio([3, 3], [null]), "sense-efecte");
      expect(diferencia(fotograma(amb, 4.5), fotograma(sense, 4.5))).toBeGreaterThan(3);
      expect(diferencia(fotograma(amb, 1.5), fotograma(sense, 1.5))).toBeLessThan(2);
      expect(ffprobe(amb).fotogrames).toBe(180);
    }, 180_000);
  });

  it("F1: render per trossos en paral·lel + concat sense recodificar", async () => {
    process.env.ALTAVEU_RENDER_FILS = "3";
    process.env.ALTAVEU_RENDER_TROS_MIN = "4";
    try {
      const e = edicio([8, 8, 8], ["fos", null]);
      const ent = entorn("trossos");
      const gr = planificaRender(e, RECURSOS, ent, { format: "16:9", escala: 0.25 });
      const sortida = join(ent.dirTmp, "trossos.mp4");
      const executa = (bin: string, args: string[]) => Promise.resolve(execFileSync(bin, args, { stdio: "ignore" }));
      const ok = await renderitzaPerTrossos({
        edicio: e,
        recursos: RECURSOS,
        entorn: ent,
        pla: { format: "16:9", escala: 0.25, marca: null },
        gr,
        sortida: { sortida, mode: "mp4", preset: "ultrafast", crf: 28, audioKbps: 96, metadades: { titol: "Prova" } },
        dirTmp: ent.dirTmp,
        bin: "ffmpeg",
        executa,
        parseProgres: () => null,
      });
      expect(ok).toBe(true);
      const p = ffprobe(sortida);
      expect(p.fotogrames).toBe(Math.round(gr.durada * 30));
      expect(Math.abs(p.durada - gr.durada)).toBeLessThan(0.1);
      const a = execFileSync("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0", sortida], { encoding: "utf8" }).trim();
      expect(a).toBe("aac");
    } finally {
      delete process.env.ALTAVEU_RENDER_FILS;
      delete process.env.ALTAVEU_RENDER_TROS_MIN;
    }
  }, 180_000);
});
