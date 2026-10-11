/**
 * Paquet P4 (àudio) — paritat amb ffmpeg: els filtres que genera el render
 * fan el que calculen les fórmules compartides amb la previsualització
 * (EQ RBJ, corba del compressor, panoràmica, sonoritat BS.1770 = ebur128) i
 * un render real amb EQ, compressor i normalització en dues passades
 * mesurat amb `ebur128`. Se salta si no hi ha ffmpeg.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { audioSintetic, teFfmpeg, videoSintetic } from "../__fixtures__/altaveu/sintetic";
import { actualitzaPistaAudio, afegeixEfecteAudio, aplicaPlataforma } from "@/lib/altaveu/accions";
import { bandesEq, respostaDb } from "@/lib/altaveu/audio/biquad";
import { corbaCompressor, filtreAcompressor, filtreAfftdn, filtrePan, matriuPan, paramsCompressor, paramsSoroll } from "@/lib/altaveu/audio/dinamica";
import { mesuraSonoritat } from "@/lib/altaveu/audio/lufs";
import { camiInformeSonoritat, desaInformeSonoritat, mesuraFitxer, mesuraPrimeraPassada } from "@/lib/altaveu/audio/sonoritat-server";
import { audioDeClipDefecte, edicioPerDefecte, normalitzaEdicio, nouClipVideo, type Edicio, type PistaAudio, type PistaVideo } from "@/lib/altaveu/edicio";
import type { RecursMeta } from "@/lib/altaveu/escena";
import { argsRender, construeixFiltre } from "@/lib/altaveu/render/filtres";
import { planificaRender, type EntornRender } from "@/lib/altaveu/render/planificador";
import { implEfecteAudio } from "@/lib/altaveu/render/registre";

const ambFfmpeg = teFfmpeg();
const SR = 48000;

/** Executa ffmpeg amb una font lavfi i un filtre i retorna les mostres f32 (entrellaçades) */
function processa(font: string, filtre: string | null, canals = 1): Float32Array {
  const args = ["-hide_banner", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", font];
  if (filtre) args.push("-af", filtre);
  args.push("-f", "f32le", "-ac", String(canals), "-ar", String(SR), "-");
  const buf = execFileSync("ffmpeg", args, { maxBuffer: 256 * 1024 * 1024 });
  return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
}

function rmsDb(x: Float32Array, de = 0, pas = 1, offset = 0): number {
  let s = 0;
  let n = 0;
  for (let i = de * pas + offset; i < x.length; i += pas, n++) s += x[i] * x[i];
  return 10 * Math.log10(s / Math.max(1, n));
}

/** Filtre del registre sense etiquetes ([a]…[b] → …) */
function sensEtiquetes(id: string, p: Record<string, number | string>): string {
  return implEfecteAudio(id)!
    .ffmpeg(p, { ent: "a", sort: "b", id: "x0", sr: SR, anim: {} })
    .replace(/^\[a\]/, "")
    .replace(/\[b\]$/, "");
}

describe.skipIf(!ambFfmpeg)("P4 · paritat de fórmules amb ffmpeg", () => {
  it("D2 · EQ: el guany d'ffmpeg (equalizer/highpass/lowshelf…) = respostaDb (≤ 0,2 dB)", () => {
    const p = { passaAlts: 120, f1: 250, g1: 5, t1: "prestatge", f2: 900, g2: -6, q2: 2, f3: 3500, g3: 4, q3: 0.7, f4: 9000, g4: -3, passaBaixos: 14000 };
    const filtre = sensEtiquetes("eq-parametric", p);
    for (const f of [60, 250, 900, 2000, 3500, 9000, 15000]) {
      const font = `sine=frequency=${f}:sample_rate=${SR}:duration=1`;
      const g = rmsDb(processa(font, filtre), Math.round(SR * 0.3)) - rmsDb(processa(font, null), Math.round(SR * 0.3));
      expect(Math.abs(g - respostaDb(bandesEq(p), [f])[0]), `${f} Hz`).toBeLessThan(0.2);
    }
  });

  it("D2 · compressor: el guany estàtic d'acompressor segueix corbaCompressor (≤ 1 dB)", () => {
    const c = paramsCompressor({ llindar: -24, ratio: 4, guany: 0, atac: 5, alliberament: 100 });
    for (const ampDb of [-30, -12, -3]) {
      const amp = Math.pow(10, ampDb / 20);
      const font = `sine=frequency=1000:sample_rate=${SR}:duration=1.5,volume=${(amp * 8).toFixed(6)}`;
      const g = rmsDb(processa(font, filtreAcompressor(c)), SR) - rmsDb(processa(font, null), SR);
      expect(Math.abs(g - (corbaCompressor(ampDb, c) - ampDb)), `${ampDb} dBFS`).toBeLessThan(1);
    }
  });

  it("D6 · panoràmica: el filtre pan aplica la matriu del StereoPannerNode", () => {
    const pan = 0.6;
    const font = `sine=frequency=500:sample_rate=${SR}:duration=1,aformat=channel_layouts=mono,pan=stereo|c0=c0|c1=0.5*c0`;
    const ent = processa(font, null, 2);
    const sort = processa(font, filtrePan(pan), 2);
    const [[ll, lr], [rl, rr]] = matriuPan(pan);
    const k = Math.round(SR * 0.1);
    for (let i = k; i < k + 200; i++) {
      const l = ent[2 * i];
      const r = ent[2 * i + 1];
      expect(sort[2 * i]).toBeCloseTo(ll * l + lr * r, 4);
      expect(sort[2 * i + 1]).toBeCloseTo(rl * l + rr * r, 4);
    }
  });

  it("D1 · afftdn: redueix el soroll (perfil automàtic i après d'un tram amb asendcmd)", () => {
    const font = `anoisesrc=color=white:amplitude=0.05:sample_rate=${SR}:duration=3:seed=7`;
    const base = rmsDb(processa(font, null), SR);
    // El nivell del soroll (nf ≈ RMS del tram en dBFS; l'editor el mesura) és imprescindible:
    // afftdn no redueix res si nf queda molt per sota del soroll real; amb un tram n'aprèn a més l'espectre
    const nivell = Math.round(rmsDb(processa(font, "atrim=start=0.1:end=1")));
    expect(nivell).toBe(-31);
    const casos: Array<Record<string, number | string>> = [{ nr: 20, nf: nivell }, { nr: 20, nf: nivell, perfil: "tram", tramInici: 0.1, tramFi: 1 }];
    for (const p of casos) {
      const sort = processa(font, filtreAfftdn(paramsSoroll(p), "nr0"));
      expect(rmsDb(sort, Math.round(SR * 1.5)), JSON.stringify(p)).toBeLessThan(base - 6);
    }
  });

  it("D3 · sonoritat pura = ebur128 d'ffmpeg (soroll rosa + to, ≤ 0,2 LU; pic real ≤ 0,5 dB)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "altaveu-p4-lufs-"));
    try {
      const f = join(dir, "senyal.wav");
      execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `anoisesrc=color=pink:amplitude=0.3:sample_rate=${SR}:duration=8:seed=3`, "-f", "lavfi", "-i", `sine=frequency=3000:sample_rate=${SR}:duration=8`, "-filter_complex", "[0][1]amix=inputs=2:normalize=0,pan=stereo|c0=c0|c1=0.7*c0,volume=0.8", "-c:a", "pcm_f32le", f]);
      const raw = execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", f, "-f", "f32le", "-"], { maxBuffer: 64 * 1024 * 1024 });
      const x = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
      const l = new Float32Array(x.length / 2);
      const r = new Float32Array(x.length / 2);
      for (let i = 0; i < l.length; i++) {
        l[i] = x[2 * i];
        r[i] = x[2 * i + 1];
      }
      const pur = mesuraSonoritat([l, r], SR);
      const ff = await mesuraFitxer("ffmpeg", f, { durada: 8 });
      expect(ff).not.toBeNull();
      expect(Math.abs(pur.integrat - ff!.integrat)).toBeLessThan(0.2);
      expect(Math.abs(pur.picRealDb - ff!.picReal)).toBeLessThan(0.5);
      expect(Math.abs(pur.lra - ff!.lra)).toBeLessThan(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe.skipIf(!ambFfmpeg)("P4 · render amb EQ, compressor i normalització en dues passades", () => {
  const dir = mkdtempSync(join(tmpdir(), "altaveu-p4-render-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const W = 320;
  const H = 180;
  const meta = (id: string, tipus: "VIDEO" | "AUDIO", durada: number): RecursMeta => ({ id, tipus, amplada: W, alcada: H, fps: 25, fitxerOffset: 0, origenInici: 0, origenFi: durada, durada });
  const RECURSOS = new Map([meta("v", "VIDEO", 8), meta("m", "AUDIO", 12)].map((r) => [r.id, r]));

  function edicio(): Edicio {
    let e = edicioPerDefecte({ tipus: "buit", format: "16:9" });
    (e.pistes[0] as PistaVideo).clips = [nouClipVideo("v", 0, 6, { id: "v1" })];
    const musica: PistaAudio = { id: "pm", nom: "Música", tipus: "audio", rol: "musica", volum: -4, clips: [{ id: "m1", tipus: "audio", inici: 0, recursId: "m", entrada: 0, sortida: 6, velocitat: 1, audio: audioDeClipDefecte("musica") }] };
    e.pistes.push(musica);
    e.subtitols = { ...e.subtitols, linies: [] };
    e = normalitzaEdicio(e);
    // EQ al clip de vídeo (veu), EQ + compressor a la pista de música, X: −16 LUFS / −1 dBTP
    e = afegeixEfecteAudio(e, { tipus: "clip", id: "v1" }, "eq-parametric", { passaAlts: 100, g3: 4, f3: 3000 }).e;
    e = afegeixEfecteAudio(e, { tipus: "pista", id: "pm" }, "eq-parametric", { g1: -6, f1: 200 }).e;
    e = afegeixEfecteAudio(e, { tipus: "pista", id: "pm" }, "compressor", { llindar: -24, ratio: 3, guany: 2 }).e;
    e = actualitzaPistaAudio(e, "pm", { pan: 0.3 });
    return aplicaPlataforma(e, "x");
  }

  it("el resultat té −16 LUFS integrats (±0,5) i el pic real per sota de −1 dBTP; l'informe es desa", async () => {
    const fitxers: Record<string, string> = { v: videoSintetic(dir, { nom: "v.mp4", durada: 8, w: W, h: H, fps: 25, freq: 440 })!, m: audioSintetic(dir, { nom: "m.m4a", durada: 12, freq: 196 })! };
    const tmp = join(dir, "tmp");
    execFileSync("mkdir", ["-p", tmp]);
    const ent: EntornRender = { fitxer: (id) => fitxers[id] ?? null, fitxerAdhesiu: () => null, lutsDir: "/tmp", fontsDir: null, dirTmp: tmp };
    const e = edicio();
    const gr = planificaRender(e, RECURSOS, ent, { format: "16:9", escala: 0.25 });
    // Primera passada (mesura)
    const mesura = await mesuraPrimeraPassada(gr, ent, { bin: "ffmpeg", dirTmp: tmp });
    expect(mesura).not.toBeNull();
    expect(mesura!.input_i).toBeLessThan(-10);
    // Segona passada: render
    const f = construeixFiltre(gr, ent, { loudnorm: mesura });
    expect(f.filtre).toContain("linear=true");
    expect(f.filtre).toContain("acompressor=");
    expect(f.filtre).toContain("equalizer=f=3000");
    expect(f.filtre).toContain("TP=-1");
    for (const a of f.auxiliars) writeFileSync(a.cami, a.contingut);
    const script = join(tmp, "filtre.txt");
    writeFileSync(script, f.filtre);
    const mp4 = join(dir, "sortida.mp4");
    execFileSync("ffmpeg", argsRender(gr, f, { sortida: mp4, mode: "mp4", preset: "ultrafast", crf: 35, filtreScript: script }).filter((a) => a !== "-progress" && a !== "pipe:1"), { stdio: "ignore" });
    // Mesura amb ebur128 i informe al costat
    const inf = await desaInformeSonoritat("ffmpeg", mp4, e.audioMaster, { durada: gr.durada });
    expect(inf).not.toBeNull();
    expect(Math.abs(inf!.integrat - -16)).toBeLessThan(0.5);
    expect(inf!.picReal).toBeLessThan(-0.5);
    expect(inf!.objectiu).toBe(-16);
    expect(existsSync(camiInformeSonoritat(mp4))).toBe(true);
    expect(JSON.parse(readFileSync(camiInformeSonoritat(mp4), "utf8")).plataforma).toBe("x");
    // eslint-disable-next-line no-console
    console.log(`[P4] render X: ${inf!.integrat} LUFS, ${inf!.picReal} dBTP, LRA ${inf!.lra} (1a passada: ${mesura!.input_i} LUFS)`);
  }, 120_000);
});
