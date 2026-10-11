import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import recursosFixture from "../__fixtures__/altaveu/recursos.json";
import marcaFixture from "../__fixtures__/altaveu/marca.json";
import { audioSintetic, imatgeSintetica, teFfmpeg, videoSintetic } from "../__fixtures__/altaveu/sintetic";
import type { Clip, EdicioV2, MarcaV2 } from "@/lib/altaveu/edicio";
import type { RecursMeta } from "@/lib/altaveu/escena";
import { duradaProjecte } from "@/lib/altaveu/temps";
import { argsRender, construeixFiltre } from "@/lib/altaveu/render/filtres";
import { ErrorRender, aplicaMarcaEdicio, planificaRender, transicionsPrincipal, type EntornRender } from "@/lib/altaveu/render/planificador";

const E = fixture as unknown as EdicioV2;
const MARCA = marcaFixture as unknown as MarcaV2;
const RECURSOS = new Map((recursosFixture as unknown as RecursMeta[]).map((r) => [r.id, r]));
const LUTS = resolve(__dirname, "..", "public", "altaveu", "luts");
const ENTORN: EntornRender = { fitxer: (id) => `/media/${id}`, fitxerAdhesiu: () => "/media/1f44f.png", lutsDir: LUTS, fontsDir: null, dirTmp: "/tmp/altaveu-test" };
const clona = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe("planificador: fixture rèplica", () => {
  it("entrades, segments de la principal, transicions, capes i àudio (9:16)", () => {
    const g = planificaRender(E, RECURSOS, ENTORN, { format: "9:16", marca: MARCA });
    expect(g.durada).toBe(duradaProjecte(E));
    expect([g.W, g.H, g.k]).toEqual([1080, 1920, 1]);
    expect(g.principal.map((s) => s.capa?.id ?? "buit")).toEqual(["cA", "cB", "cD", "cF", "cK"]);
    expect(transicionsPrincipal(g)).toEqual([{ tipus: "fos-negre", durada: 0.5, offset: 8, audio: "acrossfade" }]);
    expect(g.capes.map((c) => c.id)).toEqual(["cC", "ad1", "logo"]);
    // cA: entrada 1832 − offset 1820 = 12 s del fitxer, 8,5 s (+ marge)
    expect(g.entrades[0].args).toEqual(["-ss", "12.000", "-t", "8.700", "-i", "/media/rA"]);
    // L'àudio dels clips de vídeo reaprofita l'entrada del vídeo
    expect(g.audio.find((a) => a.id === "cA")!.entrada).toBe(0);
    expect(g.ass).toContain("PlayResX: 1080");
  });

  it.each(["9:16", "16:9"] as const)("snapshot del filter_complex (%s)", (format) => {
    const g = planificaRender(E, RECURSOS, ENTORN, { format, marca: MARCA });
    const f = construeixFiltre(g, ENTORN);
    expect(f.filtre).toMatchSnapshot();
    expect(f.filtre).toContain("xfade=transition=fadeblack:duration=0.5:offset=8");
    expect(f.filtre).toContain("lut3d=file=");
    expect(f.filtre).toContain("maskedmerge");
    expect(f.filtre).toContain("loudnorm=I=-14");
    expect(f.auxiliars.map((a) => a.cami.split("/").pop())).toContain("grafics.ass");
    const args = argsRender(g, f, { sortida: "/tmp/sortida.mp4", mode: "mp4", crf: 20, bitrateMax: 8000 });
    expect(args).toContain("-filter_complex");
    expect(args.slice(-1)).toEqual(["/tmp/sortida.mp4"]);
    expect(args).toEqual(expect.arrayContaining(["-maxrate", "8000k", "-t", "20.500"]));
  });

  it("previsualització: escala 1/3 (360×640)", () => {
    const g = planificaRender(E, RECURSOS, ENTORN, { format: "9:16", escala: 1 / 3, marca: MARCA });
    expect([g.W, g.H]).toEqual([360, 640]);
    expect(construeixFiltre(g, ENTORN).filtre).toContain("s=360x640");
  });

  it("finestra (fotograma): només els clips actius i, dins d'una transició, des del seu inici", () => {
    const g = planificaRender(E, RECURSOS, ENTORN, { format: "9:16", marca: MARCA, finestra: { de: 8.25, a: 8.25 + 1 / 30 }, senseAudio: true });
    expect(g.T0).toBe(8);
    expect(g.principal.map((s) => s.capa?.id)).toEqual(["cA", "cB"]);
    expect(g.principal[0].capa!.skip).toBe(8);
    expect(g.principal[1].transicio).toEqual({ tipus: "fos-negre", durada: 0.5, offset: 0 });
    expect(g.audio).toEqual([]);
    const f = construeixFiltre(g, ENTORN);
    expect(f.aout).toBeNull();
    expect(f.filtre).toContain("trim=start=8.250:end=8.283");
    const g2 = planificaRender(E, RECURSOS, ENTORN, { format: "9:16", marca: MARCA, finestra: { de: 12.5, a: 12.5 + 1 / 30 }, senseAudio: true });
    expect(g2.principal.map((s) => s.capa?.id)).toEqual(["cB"]);
    expect(g2.capes.map((c) => c.id)).toEqual(["ad1", "logo"]);
  });

  it("marca: intro i outro a la pista principal; la resta es desplaça", () => {
    const e = clona(E);
    e.marca = { logo: true, intro: true, outro: true };
    const recursos = new Map(RECURSOS);
    recursos.set("rI", { id: "rI", tipus: "VIDEO", amplada: 1920, alcada: 1080, fps: 30, fitxerOffset: 0, origenInici: null, origenFi: null, durada: 2 });
    const m = aplicaMarcaEdicio(e, { ...MARCA, introRecursId: "rI", outroRecursId: "rI" }, recursos);
    expect(duradaProjecte(m)).toBeCloseTo(duradaProjecte(e) + 4);
    const tx1 = m.pistes.flatMap((p) => p.clips as Clip[]).find((c) => c.id === "tx1")!;
    expect(tx1.inici).toBe(2);
    expect(m.marcadors[1].t).toBe(10);
  });

  it("límits: durada, entrades i recursos sense fitxer", () => {
    const e = clona(E);
    e.pistes[0].clips = e.pistes[0].clips.slice(0, 1);
    expect(() => planificaRender(e, RECURSOS, { ...ENTORN, fitxer: () => null }, { format: "9:16" })).toThrow(ErrorRender);
    process.env.ALTAVEU_MAX_DURADA = "15";
    try {
      expect(() => planificaRender(E, RECURSOS, ENTORN, { format: "9:16" })).toThrow(/màxim és 15 s/);
    } finally {
      delete process.env.ALTAVEU_MAX_DURADA;
    }
    process.env.ALTAVEU_MAX_ENTRADES = "4";
    try {
      expect(() => planificaRender(E, RECURSOS, ENTORN, { format: "9:16" })).toThrow(/fonts/);
    } finally {
      delete process.env.ALTAVEU_MAX_ENTRADES;
    }
  });
});

// ─── Integració amb ffmpeg (si n'hi ha al PATH) ───────────────────────────────

const ambFfmpeg = teFfmpeg() && spawnSync("ffmpeg", ["-hide_banner", "-h", "filter=xfade"], { stdio: "ignore" }).status === 0;

describe.skipIf(!ambFfmpeg)("integració: render de la fixture amb mitjans sintètics", () => {
  const dir = mkdtempSync(join(tmpdir(), "altaveu-render-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const fitxers: Record<string, string> = {};
  let entorn: EntornRender;

  const prepara = () => {
    if (entorn) return entorn;
    // Mitjans petits (mateix aspecte que les metadades: el retall és en fraccions)
    fitxers.rA = videoSintetic(dir, { nom: "rA.mp4", durada: 22, w: 320, h: 180, fps: 25 })!;
    fitxers.rB = videoSintetic(dir, { nom: "rB.mp4", durada: 11, w: 320, h: 180, fps: 30, freq: 660 })!;
    fitxers.rC = videoSintetic(dir, { nom: "rC.mp4", durada: 46, w: 320, h: 180, fps: 30, freq: 880 })!;
    fitxers.rD = imatgeSintetica(dir, { nom: "rD.png", w: 800, h: 500 })!;
    fitxers.rE = audioSintetic(dir, { nom: "rE.m4a", durada: 22 })!;
    fitxers.rF = audioSintetic(dir, { nom: "rF.m4a", durada: 5, freq: 330 })!;
    fitxers.rL = imatgeSintetica(dir, { nom: "rL.png", w: 400, h: 200 })!;
    const emoji = join(dir, "1f44f.png");
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=yellow:s=160x160", "-frames:v", "1", emoji]);
    const tmp = join(dir, "tmp");
    execFileSync("mkdir", ["-p", tmp]);
    entorn = { fitxer: (id) => fitxers[id] ?? null, fitxerAdhesiu: () => emoji, lutsDir: LUTS, fontsDir: resolve(__dirname, "..", "public", "fonts", "altaveu"), dirTmp: tmp };
    return entorn;
  };

  const ffprobe = (f: string) =>
    JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", f]).toString()) as {
      format: { duration: string };
      streams: Array<{ codec_type: string; width?: number; height?: number }>;
    };

  it("MP4 de 360×640 amb la durada del projecte i àudio", () => {
    const ent = prepara();
    const g = planificaRender(E, RECURSOS, ent, { format: "9:16", escala: 1 / 3, marca: MARCA });
    const f = construeixFiltre(g, ent);
    for (const a of f.auxiliars) writeFileSync(a.cami, a.contingut);
    const script = join(ent.dirTmp, "filtre.txt");
    writeFileSync(script, f.filtre);
    const sortida = join(dir, "sortida.mp4");
    execFileSync("ffmpeg", argsRender(g, f, { sortida, mode: "mp4", preset: "ultrafast", crf: 32, filtreScript: script }).filter((a) => a !== "-progress" && a !== "pipe:1"), { stdio: "ignore" });
    const info = ffprobe(sortida);
    expect(Number(info.format.duration)).toBeCloseTo(20.5, 1);
    const v = info.streams.find((s) => s.codec_type === "video")!;
    expect([v.width, v.height]).toEqual([360, 640]);
    expect(info.streams.some((s) => s.codec_type === "audio")).toBe(true);
  }, 120_000);

  it("fotograma de comprovació (PNG) dins de la transició", () => {
    const ent = prepara();
    const g = planificaRender(E, RECURSOS, ent, { format: "16:9", escala: 0.25, marca: MARCA, finestra: { de: 8.25, a: 8.25 + 1 / 30 }, senseAudio: true });
    const f = construeixFiltre(g, ent);
    for (const a of f.auxiliars) writeFileSync(a.cami, a.contingut);
    const png = execFileSync("ffmpeg", argsRender(g, f, { sortida: "-", mode: "png" }), { maxBuffer: 50e6 });
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    const p = join(dir, "f.png");
    writeFileSync(p, png);
    const v = ffprobe(p).streams[0];
    expect([v.width, v.height]).toEqual([480, 270]);
  }, 60_000);
});
