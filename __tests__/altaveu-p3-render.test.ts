/**
 * Altaveu v3 · P3 — render: registre de clips (rampa, revers, seqüència niada),
 * pre-renders (ordre, memòria cau), àudio dels clips pre-renderitzats i vora
 * (C14). Integració amb ffmpeg: render real d'una rampa de velocitat i d'una
 * seqüència niada.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import recursosFixture from "../__fixtures__/altaveu/recursos.json";
import { teFfmpeg, videoSintetic } from "../__fixtures__/altaveu/sintetic";
import { niaSeleccio } from "@/lib/altaveu/accions/sequencies";
import { posaRampa } from "@/lib/altaveu/accions/muntatge";
import { migrarV2aV3, normalitzaEdicio, trobaClip, type ClipVideo, type Edicio, type EdicioV2, type PistaVideo } from "@/lib/altaveu/edicio";
import type { RecursMeta } from "@/lib/altaveu/escena";
import { argsRender, construeixFiltre } from "@/lib/altaveu/render/filtres";
import { planificaRender, type EntornRender } from "@/lib/altaveu/render/planificador";
import { clipsAPrerenderitzar, ordrePrerender, preparaPrerenders } from "@/lib/altaveu/render/prerender";
import { implClip } from "@/lib/altaveu/render/registre";
import { filtreAudioRetemps, filtreVideoRetemps } from "@/lib/altaveu/render/registre/clips/retemps";
import { duradaClip, duradaProjecte } from "@/lib/altaveu/temps";

const E = migrarV2aV3(fixture as unknown as EdicioV2);
const RECURSOS = new Map((recursosFixture as unknown as RecursMeta[]).map((r) => [r.id, r]));
const LUTS = resolve(__dirname, "..", "public", "altaveu", "luts");
const ENTORN: EntornRender = { fitxer: (id) => `/media/${id}`, fitxerAdhesiu: () => null, lutsDir: LUTS, fontsDir: null, dirTmp: "/tmp/altaveu-p3" };

/** Edició de prova: només vídeo (sense imatges, àudios ni gràfics de la fixture) */
function nomesVideo(e0: Edicio): Edicio {
  const e = JSON.parse(JSON.stringify(e0)) as Edicio;
  e.pistes = e.pistes.filter((p) => p.tipus === "video");
  for (const p of e.pistes) (p as PistaVideo).clips = (p as PistaVideo).clips.filter((c) => c.tipus === "video");
  e.subtitols.linies = [];
  e.transicions = [];
  return normalitzaEdicio(e);
}

describe("registre de clips del P3", () => {
  it("reclama rampes, revers i seqüències niades en mode prerender, en ordre de dins cap a fora", () => {
    const e1 = posaRampa(nomesVideo(E), "cB", [{ p: 0, v: 0.5 }, { p: 1, v: 2 }]);
    expect(implClip(trobaClip(e1, "cB")!.clip)?.id).toBe("rampa");
    const rev = { ...trobaClip(e1, "cA")!.clip, revers: true } as ClipVideo;
    expect(implClip(rev)?.id).toBe("revers");
    const n = niaSeleccio(e1, ["cB", "cC"]);
    expect(clipsAPrerenderitzar(n.e)).toEqual(expect.arrayContaining(["cB", n.clipId!]));
    expect(ordrePrerender(n.e).map((c) => c.id).at(-1)).toBe(n.clipId);
  });

  it("el planificador fa servir el pre-render per al vídeo i l'àudio (velocitat 1)", () => {
    const e = posaRampa(nomesVideo(E), "cB", [{ p: 0, v: 0.5 }, { p: 1, v: 2 }]);
    const d = duradaClip(trobaClip(e, "cB")!.clip);
    const ent: EntornRender = { ...ENTORN, prerender: (id) => (id === "cB" ? { cami: "/tmp/pre-cB.mp4", amplada: 960, alcada: 540, durada: d, teAudio: true } : null) };
    const g = planificaRender(e, RECURSOS, ent, { format: "9:16" });
    const a = g.audio.find((x) => x.id === "cB")!;
    expect(a.velocitat).toBe(1);
    expect(g.entrades[a.entrada].cami).toBe("/tmp/pre-cB.mp4");
    expect(() => planificaRender(e, RECURSOS, ENTORN, { format: "9:16" })).toThrow(/pre-renderitzar/);
  });

  it("filtres de retemporització: setpts per expressió i atempo per trams (silenci fora de 0,25-4×)", () => {
    const v = filtreVideoRetemps({ velocitat: 1, rampa: [{ p: 0, v: 1 }, { p: 1, v: 3 }] }, 4, 2, 640, 360, 30);
    expect(v).toContain("setpts='(if(lt(T,");
    const a = filtreAudioRetemps({ velocitat: 1, rampa: [{ p: 0, v: 0.1 }, { p: 1, v: 3 }] }, 4, 3);
    expect(a).toContain("concat=n=16:v=0:a=1");
    expect(a).toContain("volume=0");
    expect(a).toContain("atempo=");
    expect(filtreAudioRetemps({ velocitat: 2, to: "cap" }, 4, 2)).toContain("asetrate=96000");
  });

  it("vora (C14): màscares estàtiques un sol cop i marc amb alphamerge", () => {
    const e = nomesVideo(E);
    const c = (e.pistes.find((p) => p.id === "pV2") as PistaVideo).clips[0] as ClipVideo;
    c.vora = { gruix: 8, color: "#FFFFFF", radi: 24 };
    c.transform = { ...c.transform, escala: 0.5 };
    const f = construeixFiltre(planificaRender(e, RECURSOS, ENTORN, { format: "9:16" }), ENTORN).filtre;
    expect(f).toContain("alphamerge");
    expect(f).toContain("loop=loop=-1:size=1");
    c.keyframes = { "vora:gruix": [{ t: 0, v: 0, interp: "lineal" }, { t: 1, v: 8, interp: "lineal" }] };
    const fa = construeixFiltre(planificaRender(e, RECURSOS, ENTORN, { format: "9:16" }), ENTORN).filtre;
    expect(fa).toMatch(/geq=lum='[^']*T/);
  });
});

describe.skipIf(!teFfmpeg())("integració: render amb rampa de velocitat i seqüència niada", () => {
  const dir = mkdtempSync(join(tmpdir(), "altaveu-p3-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("pre-renderitza la rampa i la seqüència niada i en renderitza l'MP4 amb la durada exacta", async () => {
    const fitxers: Record<string, string> = {};
    // els recursos de la fixture tenen fitxerOffset: el fitxer comença a l'offset
    for (const [id, freq] of [["rA", 440], ["rB", 660], ["rC", 880]] as const) fitxers[id] = videoSintetic(dir, { nom: `${id}.mp4`, durada: 50, w: 320, h: 180, fps: 30, freq })!;
    const tmp = join(dir, "tmp");
    const cache = join(dir, "cache");
    execFileSync("mkdir", ["-p", tmp]);
    const ent: EntornRender = { fitxer: (id) => fitxers[id] ?? null, fitxerAdhesiu: () => null, lutsDir: LUTS, fontsDir: null, dirTmp: tmp };
    let e = nomesVideo(E);
    // Rampa a cA (lent → ràpid) i niada amb cB + la superposició cC
    e = posaRampa(e, "cA", [{ p: 0, v: 0.5 }, { p: 0.5, v: 1 }, { p: 1, v: 3 }]);
    const n = niaSeleccio(e, ["cB", "cC"], "Niada");
    e = n.e;
    const D = duradaProjecte(e);
    const pre = await preparaPrerenders(e, { dirTmp: tmp, format: "9:16", escala: 0.25, recursos: RECURSOS, entorn: ent, dirCache: cache });
    expect(pre.get("cA")!.durada).toBeCloseTo(duradaClip(trobaClip(e, "cA")!.clip), 2);
    expect(pre.get(n.clipId!)).toBeTruthy();
    expect(readdirSync(cache).length).toBeGreaterThanOrEqual(2);
    ent.prerender = (id) => pre.get(id) ?? null;
    const g = planificaRender(e, RECURSOS, ent, { format: "9:16", escala: 0.25 });
    const f = construeixFiltre(g, ent);
    for (const a of f.auxiliars) writeFileSync(a.cami, a.contingut);
    const out = join(dir, "render.mp4");
    execFileSync("ffmpeg", argsRender(g, f, { sortida: out, mode: "mp4", preset: "ultrafast", crf: 30 }).filter((x, i, arr) => x !== "-progress" && arr[i - 1] !== "-progress"), { stdio: "pipe" });
    expect(existsSync(out)).toBe(true);
    const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString().trim());
    expect(dur).toBeCloseTo(D, 0);
    // Segona vegada: tot surt de la memòria cau (mateixos camins)
    const pre2 = await preparaPrerenders(e, { dirTmp: join(dir, "tmp2"), format: "9:16", escala: 0.25, recursos: RECURSOS, entorn: { ...ent, dirTmp: join(dir, "tmp2") }, dirCache: cache });
    expect(pre2.get("cA")!.cami).toBe(pre.get("cA")!.cami);
  }, 180_000);

  it("fotograma amb vora estàtica i animada (pantalla dividida)", () => {
    const f = videoSintetic(dir, { nom: "vo.mp4", durada: 4, w: 320, h: 180, fps: 30 })!;
    const tmp = join(dir, "tmp-vo");
    execFileSync("mkdir", ["-p", tmp]);
    const ent: EntornRender = { fitxer: () => f, fitxerAdhesiu: () => null, lutsDir: LUTS, fontsDir: null, dirTmp: tmp };
    const rec = new Map<string, RecursMeta>([["rX", { id: "rX", tipus: "VIDEO", amplada: 320, alcada: 180, fps: 30, fitxerOffset: 0, origenInici: 0, origenFi: 4, durada: 4, parla: null }]]);
    for (const anim of [false, true]) {
      const e = nomesVideo(E);
      const p0 = e.pistes[0] as PistaVideo;
      const base = { ...(p0.clips[0] as ClipVideo), recursId: "rX", entrada: 0, sortida: 3, inici: 0 };
      p0.clips = [base];
      const sobre: ClipVideo = { ...base, id: "sobre", ajust: "contenir", transform: { ...base.transform, escala: 0.5, x: 0.5, y: 0.3 }, vora: { gruix: 10, color: "#FFCC00", radi: 30 }, ...(anim ? { keyframes: { "vora:gruix": [{ t: 0, v: 0, interp: "lineal" as const }, { t: 1, v: 10, interp: "lineal" as const }] } } : {}) };
      (e.pistes[1] as PistaVideo).clips = [sobre];
      const g = planificaRender(normalitzaEdicio(e), rec, ent, { format: "9:16", escala: 0.25, finestra: { de: 1.5, a: 1.5 + 1 / 30 }, senseAudio: true });
      const fl = construeixFiltre(g, ent);
      for (const a of fl.auxiliars) writeFileSync(a.cami, a.contingut);
      const png = execFileSync("ffmpeg", argsRender(g, fl, { sortida: "-", mode: "png" }), { maxBuffer: 50e6 });
      expect(png.subarray(1, 4).toString()).toBe("PNG");
    }
  }, 60_000);

  it("revers per trossos", async () => {
    const f = videoSintetic(dir, { nom: "rv.mp4", durada: 12, w: 160, h: 90, fps: 30 })!;
    const tmp = join(dir, "tmp-rv");
    execFileSync("mkdir", ["-p", tmp]);
    const ent: EntornRender = { fitxer: () => f, fitxerAdhesiu: () => null, lutsDir: LUTS, fontsDir: null, dirTmp: tmp };
    let e = nomesVideo(E);
    e = { ...e, pistes: [(e.pistes[0] as PistaVideo)].map((p) => ({ ...p, clips: [{ ...(p.clips[0] as ClipVideo), recursId: "rX", entrada: 1, sortida: 6, revers: true }] })) } as Edicio;
    const rec = new Map<string, RecursMeta>([["rX", { id: "rX", tipus: "VIDEO", amplada: 160, alcada: 90, fps: 30, fitxerOffset: 0, origenInici: 0, origenFi: 12, durada: 12, parla: null }]]);
    const pre = await preparaPrerenders(normalitzaEdicio(e), { dirTmp: tmp, format: "16:9", escala: 0.25, recursos: rec, entorn: ent });
    const p = Array.from(pre.values())[0];
    expect(p.durada).toBeCloseTo(5, 2);
    const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p.cami]).toString().trim());
    expect(dur).toBeCloseTo(5, 0);
  }, 120_000);
});
