/**
 * Paquet P4 (àudio) — fórmules pures compartides entre la previsualització
 * (WebAudio) i el render (ffmpeg): EQ (RBJ), dinàmica, panoràmica, sonoritat
 * BS.1770 (i l'AudioWorklet), ritme, compassos, loudnorm, mescla, fosos
 * creuats i accions.
 */

import { describe, expect, it } from "vitest";
import { actualitzaBus, actualitzaPistaAudio, afegeixEfecteAudio, afegeixPresa, ajustaMusicaACompassos, aplicaPlataforma, eliminaBus, creaBus, posaFosCreuat, posaMarcadorsRitme, posaObjectiuSonoritat, posaPanClip, posaTempoClip, treuMarcadorsRitme, triaPresa } from "@/lib/altaveu/accions";
import { bandesEq, coeficientsBiquad, filtreFfmpegBanda, magnitudDb, qWebAudio, respostaDb, tipusWebAudio } from "@/lib/altaveu/audio/biquad";
import { duradaCompas, planificaCompassos } from "@/lib/altaveu/audio/compassos";
import { compensacioWebAudioDb, compressorWebAudio, corbaCompressor, corbaWebAudio, filtreAcompressor, filtreAfftdn, filtreAlimiter, filtreDeesser, filtrePan, matriuPan, paramsCompressor, paramsSoroll } from "@/lib/altaveu/audio/dinamica";
import { avisosInforme, filtreLimitadorMaster, filtreLoudnorm, filtreLoudnormMesura, parseMesuraLoudnorm, parseResumEbur128 } from "@/lib/altaveu/audio/loudnorm";
import { AgregadorLufs, EstatMesura, coeficientsKWeighting, fasesSobremostreig, integratAmbPorta, mesuraSonoritat, textLufs, BLOC_S } from "@/lib/altaveu/audio/lufs";
import { busAudible, busDePista, busosMesclador, usaMesclaV3 } from "@/lib/altaveu/audio/mescla";
import { analitzaRitme } from "@/lib/altaveu/audio/ritme";
import { EFECTES, defEfecte } from "@/lib/altaveu/cataleg";
import { NORMALITZACIO_PLATAFORMES } from "@/lib/altaveu/cataleg/audio";
import { audioDeClipDefecte, edicioPerDefecte, normalitzaEdicio, nouClipVideo, parseEdicio, type ClipAudio, type Edicio, type PistaAudio, type PistaVideo } from "@/lib/altaveu/edicio";
import type { RecursMeta } from "@/lib/altaveu/escena";
import { avaluaAudio } from "@/lib/altaveu/escena";
import { expandeixEdicio } from "@/lib/altaveu/expansors";
import { aplicaFososCreuats } from "@/lib/altaveu/expansors/fosos-creuats";
import { construeixFiltre } from "@/lib/altaveu/render/filtres";
import { planificaRender, type EntornRender } from "@/lib/altaveu/render/planificador";
import { implEfecteAudio } from "@/lib/altaveu/render/registre";
import { FONT_WORKLET_MESURADOR } from "@/components/altaveu/motor/audio/worklet-mesurador";

const SR = 48000;

function sinus(f: number, amp: number, segons: number, sr = SR, fase = 0): Float32Array {
  const n = Math.round(segons * sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = amp * Math.sin((2 * Math.PI * f * i) / sr + fase);
  return out;
}

// ─── EQ ───────────────────────────────────────────────────────────────────────

describe("D2 · EQ paramètric (RBJ = ffmpeg = BiquadFilterNode)", () => {
  it("campana: guany exacte a f0 i 0 dB lluny", () => {
    const c = coeficientsBiquad({ tipus: "campana", f: 1000, g: 6, q: 1 }, SR);
    expect(magnitudDb(c, 1000, SR)).toBeCloseTo(6, 6);
    expect(Math.abs(magnitudDb(c, 20, SR))).toBeLessThan(0.05);
    expect(Math.abs(magnitudDb(c, 18000, SR))).toBeLessThan(0.1);
  });
  it("passa-alts Butterworth: −3 dB al tall; prestatges: meitat del guany a f0", () => {
    expect(magnitudDb(coeficientsBiquad({ tipus: "passa-alts", f: 100, g: 0, q: Math.SQRT1_2 }, SR), 100, SR)).toBeCloseTo(-3.01, 1);
    expect(magnitudDb(coeficientsBiquad({ tipus: "passa-baixos", f: 8000, g: 0, q: Math.SQRT1_2 }, SR), 8000, SR)).toBeCloseTo(-3.01, 1);
    expect(magnitudDb(coeficientsBiquad({ tipus: "prestatge-greus", f: 200, g: 6, q: 1 }, SR), 200, SR)).toBeCloseTo(3, 1);
    expect(magnitudDb(coeficientsBiquad({ tipus: "prestatge-aguts", f: 6000, g: -6, q: 1 }, SR), 20000, SR)).toBeCloseTo(-6, 0);
  });
  it("equivalències WebAudio: Q en dB als passa-alts/baixos i tipus", () => {
    expect(qWebAudio("passa-alts", Math.SQRT1_2)).toBeCloseTo(-3.0103, 3);
    expect(qWebAudio("campana", 2)).toBe(2);
    expect(tipusWebAudio("prestatge-aguts")).toBe("highshelf");
  });
  it("bandes de l'efecte: només les actives i el filtre ffmpeg de cada una", () => {
    expect(bandesEq({})).toEqual([]);
    const b = bandesEq({ passaAlts: 80, g2: -3, f2: 400, q2: 2, t4: "prestatge", g4: 4, f4: 10000, passaBaixos: 15000 });
    expect(b.map((x) => x.tipus)).toEqual(["passa-alts", "campana", "prestatge-aguts", "passa-baixos"]);
    expect(b.map(filtreFfmpegBanda)).toEqual(["highpass=f=80:t=q:w=0.7071", "equalizer=f=400:t=q:w=2:g=-3", "highshelf=f=10000:t=q:w=0.7071:g=4", "lowpass=f=15000:t=q:w=0.7071"]);
    expect(implEfecteAudio("eq-parametric")!.ffmpeg({ g1: 3 }, { ent: "a", sort: "b", id: "x", sr: SR, anim: {} })).toBe("[a]equalizer=f=120:t=q:w=1:g=3[b]");
    expect(implEfecteAudio("eq-parametric")!.ffmpeg({}, { ent: "a", sort: "b", id: "x", sr: SR, anim: {} })).toBe("[a]anull[b]");
    // La resposta de la cadena és la suma de bandes
    expect(respostaDb(b, [400])[0]).toBeLessThan(-2.5);
  });
});

// ─── Dinàmica i panoràmica ────────────────────────────────────────────────────

describe("D2 · dinàmica i D6 · panoràmica", () => {
  it("corba del compressor: lineal sota, 1/ràtio sobre, contínua al genoll", () => {
    const c = paramsCompressor({ llindar: -20, ratio: 4 });
    expect(corbaCompressor(-40, c)).toBe(-40);
    expect(corbaCompressor(0, c)).toBeCloseTo(-15, 6);
    for (const x of [-23, -23.0001, -17, -16.9999]) expect(Math.abs(corbaCompressor(x, c) - corbaCompressor(x + 1e-4, c))).toBeLessThan(1e-3);
  });
  it("WebAudio: llindar desplaçat K/2 → mateixa corba fora del genoll; compensació automàtica desfeta", () => {
    const c = paramsCompressor({ llindar: -20, ratio: 4, guany: 3 });
    const wa = compressorWebAudio(c);
    expect(wa.threshold).toBe(-23);
    const cw = { llindar: wa.threshold, ratio: c.ratio, genoll: c.genoll };
    for (const x of [-60, -30, -10, 0]) expect(corbaWebAudio(x, cw)).toBeCloseTo(corbaCompressor(x, c), 6);
    // makeup automàtic = (1/G(0 dB))^0.6 → −0.6·y(0)
    expect(compensacioWebAudioDb(cw)).toBeCloseTo(0.6 * 15, 6);
    expect(wa.correccioDb).toBeCloseTo(3 - 9, 6);
    expect(filtreAcompressor(c)).toMatch(/^acompressor=threshold=0\.1:ratio=4:attack=10:release=200:makeup=1\.412538:knee=1\.9953:detection=peak:link=maximum$/);
  });
  it("limitador, de-esser i reducció de soroll", () => {
    expect(filtreAlimiter(-1)).toBe("alimiter=limit=0.891251:attack=5:release=50:level=disabled");
    expect(filtreDeesser({ intensitat: 0.5, f: 6500 })).toBe("deesser=i=0.5:m=0.55:f=0.5:s=o");
    expect(filtreAfftdn(paramsSoroll({ nr: 18 }), "nr0")).toBe("afftdn@nr0=nr=18:nf=-50:tn=1");
    expect(filtreAfftdn(paramsSoroll({ nr: 12, perfil: "tram", tramInici: 0.2, tramFi: 1.4 }), "nr0")).toBe("asendcmd=c='0.2 afftdn@nr0 sample_noise start;1.4 afftdn@nr0 sample_noise stop',afftdn@nr0=nr=12:nf=-50");
  });
  it("panoràmica: matriu del StereoPannerNode i filtre pan", () => {
    expect(matriuPan(0)).toEqual([
      [1, expect.closeTo(0, 12)],
      [0, 1],
    ]);
    const e = matriuPan(-1);
    expect(e[0][1]).toBeCloseTo(1, 12);
    expect(e[1][1]).toBeCloseTo(0, 12);
    expect(filtrePan(0)).toBeNull();
    expect(filtrePan(0.5)).toBe("pan=stereo|c0=0.707107*c0|c1=0.707107*c0+1*c1");
  });
});

// ─── Sonoritat ────────────────────────────────────────────────────────────────

describe("D3 · sonoritat BS.1770", () => {
  it("sinus de 997 Hz a −20 dBFS en estèreo = −20 LUFS; momentani i curt iguals", () => {
    const s = sinus(997, 0.1, 5);
    const r = mesuraSonoritat([s, s], SR);
    expect(r.integrat).toBeCloseTo(-20, 1);
    expect(r.momentaniMax).toBeCloseTo(-20, 1);
    expect(r.curtMax).toBeCloseTo(-20, 1);
    expect(r.picDb).toBeCloseTo(-20, 1);
    expect(r.lra).toBeLessThan(0.2);
  });
  it("coeficients K a 48 kHz (taula de la BS.1770)", () => {
    const [s1, s2] = coeficientsKWeighting(48000);
    expect(s1.b0).toBeCloseTo(1.53512485958697, 8);
    expect(s1.a1).toBeCloseTo(-1.69065929318241, 8);
    expect(s2.a1).toBeCloseTo(-1.99004745483398, 8);
    expect(s2.a2).toBeCloseTo(0.99007225036621, 8);
  });
  it("pic real per sobre del pic de mostra (sinus a fs/4 desfasat 45°)", () => {
    const s = sinus(12000, 0.5, 1, SR, Math.PI / 4);
    const r = mesuraSonoritat([s, s], SR);
    expect(r.picDb).toBeCloseTo(-9.03, 1);
    expect(r.picRealDb).toBeGreaterThan(-6.6);
    expect(r.picRealDb).toBeLessThan(-5.5);
  });
  it("porta: el silenci no compta a l'integrat", () => {
    const s = sinus(997, 0.1, 4);
    const tot = new Float32Array(s.length * 3);
    tot.set(s, s.length);
    // Només els blocs de les vores (to parcial) baixen una mica l'integrat; el silenci no hi compta (sense porta seria −24,8)
    const i = mesuraSonoritat([tot, tot], SR).integrat;
    expect(i).toBeGreaterThan(-20.5);
    expect(i).toBeLessThan(-19.9);
    expect(integratAmbPorta([])).toBe(-Infinity);
    expect(textLufs(-14.04)).toBe("−14,0");
    expect(textLufs(-Infinity)).toBe("−∞");
  });
  it("l'AudioWorklet fa exactament el mateix càlcul que EstatMesura", () => {
    const missatges: Array<{ blocs: Array<{ potencia: number; pic: number; picReal: number }> }> = [];
    let Proc: new (o: unknown) => { process: (i: Float32Array[][]) => boolean } = null as never;
    const AudioWorkletProcessor = class {
      port = { postMessage: (m: never) => missatges.push(m), onmessage: null as unknown };
    };
    const registerProcessor = (_n: string, c: typeof Proc) => (Proc = c);
    new Function("AudioWorkletProcessor", "registerProcessor", FONT_WORKLET_MESURADOR)(AudioWorkletProcessor, registerProcessor);
    const [c1, c2] = coeficientsKWeighting(SR);
    const p = new Proc({ processorOptions: { c: [c1, c2], fases: fasesSobremostreig(), mida: Math.round(SR * BLOC_S) } });
    const l = sinus(440, 0.3, 1.3);
    const r = sinus(3000, 0.2, 1.3, SR, 1);
    for (let i = 0; i + 128 <= l.length; i += 128) p.process([[l.subarray(i, i + 128), r.subarray(i, i + 128)]]);
    const deWorklet = missatges.flatMap((m) => m.blocs);
    const pur = new EstatMesura(SR).processa([l.subarray(0, Math.floor(l.length / 128) * 128), r.subarray(0, Math.floor(l.length / 128) * 128)]);
    expect(deWorklet.length).toBe(pur.length);
    deWorklet.forEach((b, i) => {
      expect(b.potencia).toBeCloseTo(pur[i].potencia, 12);
      expect(b.picReal).toBeCloseTo(pur[i].picReal, 12);
    });
  });
  it("l'agregador fa servir els últims 4 i 30 blocs", () => {
    const a = new AgregadorLufs();
    for (let i = 0; i < 40; i++) a.afegeix({ potencia: i < 20 ? 0.01 : 0.001, pic: 0.1, picReal: 0.1 });
    expect(a.momentani()).toBeCloseTo(-0.691 - 30, 3);
    expect(a.curt()).toBeLessThan(a.integrat() + 1e-9);
  });
});

// ─── Ritme i compassos ────────────────────────────────────────────────────────

function clics(bpm: number, segons: number, sr = 22050, inici = 0.25): { senyal: Float32Array; beats: number[] } {
  const n = Math.round(segons * sr);
  const out = new Float32Array(n);
  const beats: number[] = [];
  let llavor = 1;
  const rnd = () => ((llavor = (llavor * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let t = inici, k = 0; t < segons - 0.1; t += 60 / bpm, k++) {
    beats.push(t);
    const i0 = Math.round(t * sr);
    const amp = k % 4 === 0 ? 1 : 0.6;
    for (let j = 0; j < sr * 0.05 && i0 + j < n; j++) out[i0 + j] += amp * rnd() * Math.exp(-j / (sr * 0.008));
  }
  // Fons suau
  for (let i = 0; i < n; i++) out[i] += 0.02 * Math.sin((2 * Math.PI * 110 * i) / sr);
  return { senyal: out, beats };
}

describe("D5 · ritme (flux espectral)", () => {
  for (const bpm of [120, 96, 140]) {
    it(`clics a ${bpm} BPM: tempo i beats`, () => {
      const { senyal, beats } = clics(bpm, 16);
      const r = analitzaRitme(senyal, 22050);
      expect(Math.abs(r.bpm - bpm) / bpm).toBeLessThan(0.02);
      // Cada beat detectat a prop d'un clic (≤ 30 ms)
      const dins = r.beats.filter((b) => beats.some((x) => Math.abs(x - b) < 0.03)).length;
      expect(dins / r.beats.length).toBeGreaterThan(0.9);
      expect(r.onsets.length).toBeGreaterThan(beats.length * 0.8);
      // Primers temps: els clics forts
      const forts = beats.filter((_, k) => k % 4 === 0);
      expect(r.compassos.filter((c) => forts.some((x) => Math.abs(x - c) < 0.03)).length / r.compassos.length).toBeGreaterThan(0.8);
    });
  }
  it("silenci: sense ritme", () => {
    expect(analitzaRitme(new Float32Array(22050), 22050).bpm).toBe(0);
  });
});

describe("D8 · compassos", () => {
  const base = { entrada: 0.3, fiRecurs: 120, bpm: 120, compas: 4, primerTemps: 0.5 };
  it("sobra música: es treuen compassos del mig i es conserva el final", () => {
    const p = planificaCompassos({ ...base, objectiu: 30 })!;
    const L = duradaCompas(120, 4);
    expect(L).toBe(2);
    expect(p.compassos).toBe(15);
    expect(p.trams).toHaveLength(2);
    expect(p.trams[0].entrada).toBe(0.5);
    expect(p.trams[1].sortida).toBe(118.5);
    for (const t of p.trams) expect(((t.entrada - 0.5) / L) % 1).toBeCloseTo(0, 6);
    expect(p.durada).toBe(30);
    expect(p.trams[1].inici).toBe(p.trams[0].sortida - p.trams[0].entrada);
  });
  it("falta música: es repeteixen compassos del mig", () => {
    const p = planificaCompassos({ ...base, fiRecurs: 20.5, objectiu: 41 })!;
    expect(p.durada).toBeCloseTo(41, 3);
    expect(p.trams.length).toBeGreaterThan(2);
    expect(p.trams[p.trams.length - 1].sortida).toBeLessThanOrEqual(20.5);
    expect(p.retallat).toBe(true);
  });
  it("sense cap compàs sencer: null", () => {
    expect(planificaCompassos({ ...base, fiRecurs: 1, objectiu: 10 })).toBeNull();
  });
});

// ─── Loudnorm ─────────────────────────────────────────────────────────────────

describe("D9 · loudnorm i informes", () => {
  it("una passada (= v2) i dues passades lineals", () => {
    expect(filtreLoudnorm({ lufs: -14 })).toBe("loudnorm=I=-14:TP=-1.5:LRA=11");
    expect(filtreLoudnormMesura({ lufs: -23, picMaxim: -1 })).toBe("loudnorm=I=-23:TP=-1:LRA=11:print_format=json");
    expect(filtreLoudnorm({ lufs: -16, picMaxim: -1 }, { input_i: -27.4, input_tp: -9.12, input_lra: 3.2, input_thresh: -37.9, target_offset: 0.4 })).toBe(
      "loudnorm=I=-16:TP=-1:LRA=11:measured_I=-27.4:measured_TP=-9.12:measured_LRA=3.2:measured_thresh=-37.9:offset=0.4:linear=true",
    );
    expect(filtreLimitadorMaster({})).toBe("alimiter=limit=0.95:level=disabled");
    expect(filtreLimitadorMaster({ picMaxim: -1 })).toBe("alimiter=limit=0.8913:level=disabled");
  });
  it("llegeix el JSON de loudnorm i el resum d'ebur128", () => {
    const err = `[Parsed_loudnorm_0 @ 0x1] \n{\n\t"input_i" : "-41.05",\n\t"input_tp" : "-41.07",\n\t"input_lra" : "0.00",\n\t"input_thresh" : "-51.05",\n\t"output_i" : "-14.03",\n\t"target_offset" : "0.03"\n}\n`;
    expect(parseMesuraLoudnorm(err)).toEqual({ input_i: -41.05, input_tp: -41.07, input_lra: 0, input_thresh: -51.05, target_offset: 0.03 });
    expect(parseMesuraLoudnorm(`{"input_i" : "-inf", "input_tp": "-inf", "input_lra": "0", "input_thresh": "-70", "target_offset": "0"}`)).toBeNull();
    const eb = `[Parsed_ebur128_0 @ 0x2] t: 1.0  TARGET:-23 LUFS    M: -15.2 S: -16.0     I: -16.1 LUFS\n[Parsed_ebur128_0 @ 0x2] t: 2.0  TARGET:-23 LUFS    M: -14.0 S: -15.5     I: -16.0 LUFS\n[Parsed_ebur128_0 @ 0x2] Summary:\n\n  Integrated loudness:\n    I:         -16.0 LUFS\n    Threshold: -26.1 LUFS\n\n  Loudness range:\n    LRA:         2.3 LU\n    Threshold: -36.1 LUFS\n\n  True peak:\n    Peak:       -1.2 dBFS\n`;
    const r = parseResumEbur128(eb)!;
    expect(r).toEqual({ integrat: -16, lra: 2.3, picReal: -1.2, momentaniMax: -14, curtMax: -15.5 });
    expect(avisosInforme({ ...r, objectiu: -14, picMaxim: -1, plataforma: null, mesuratAt: "" })).toEqual(["Sonoritat -16.0 LUFS (objectiu -14)"]);
  });
  it("presets de plataforma i acció", () => {
    const ids = Object.fromEntries(NORMALITZACIO_PLATAFORMES.map((p) => [p.id, p.lufs]));
    expect(ids).toMatchObject({ youtube: -14, instagram: -14, tiktok: -14, x: -16, "tv-ebu": -23 });
    expect(NORMALITZACIO_PLATAFORMES.every((p) => p.picMaxim === -1)).toBe(true);
    const e = aplicaPlataforma(edicioPerDefecte({ tipus: "buit" }), "tv-ebu");
    expect(e.audioMaster).toMatchObject({ normalitzar: true, lufs: -23, picMaxim: -1, plataforma: "tv-ebu" });
    expect(posaObjectiuSonoritat(e, { lufs: -20 }).audioMaster.plataforma).toBeNull();
    expect(() => parseEdicio(e)).not.toThrow();
  });
});

// ─── Mescla, fosos creuats i accions ──────────────────────────────────────────

const recurs = (id: string, tipus: "VIDEO" | "AUDIO" = "VIDEO", durada = 60): RecursMeta => ({ id, tipus, amplada: 1280, alcada: 720, fps: 30, fitxerOffset: 0, origenInici: 0, origenFi: durada, durada });
const RECURSOS = new Map([recurs("rA"), recurs("rB"), recurs("m", "AUDIO", 120)].map((r) => [r.id, r]));
const ENTORN: EntornRender = { fitxer: (id) => `/media/${id}`, fitxerAdhesiu: () => null, lutsDir: "/tmp", fontsDir: null, dirTmp: "/tmp/altaveu-p4" };

function clipAudio(id: string, recursId: string, inici: number, entrada: number, sortida: number): ClipAudio {
  return { id, tipus: "audio", inici, recursId, entrada, sortida, velocitat: 1, audio: audioDeClipDefecte("musica") };
}

function edicio(): Edicio {
  const e = edicioPerDefecte({ tipus: "buit", format: "16:9" });
  (e.pistes[0] as PistaVideo).clips = [nouClipVideo("rA", 10, 14, { id: "v1" }), nouClipVideo("rB", 5, 9, { id: "v2" })];
  const musica: PistaAudio = { id: "pm", nom: "Música", tipus: "audio", rol: "musica", volum: -6, clips: [clipAudio("m1", "m", 0, 20, 24), clipAudio("m2", "m", 4, 40, 48)] };
  e.pistes.push(musica);
  e.subtitols = { ...e.subtitols, linies: [] };
  return normalitzaEdicio(e);
}

describe("D6 · mescla", () => {
  it("sense funcions v3, el graf d'àudio és el de la v2", () => {
    const e = edicio();
    expect(usaMesclaV3(e)).toBe(false);
    const f = construeixFiltre(planificaRender(e, RECURSOS, ENTORN, { format: "16:9" }), ENTORN).filtre;
    expect(f).toMatch(/amix=inputs=4:normalize=0:duration=longest:dropout_transition=0\[am\d+\];\n\[am\d+\]apad=whole_dur=12\.000,atrim=duration=12\.000,loudnorm=I=-14:TP=-1\.5:LRA=11,alimiter=limit=0\.95:level=disabled,aresample=48000/);
    expect(f).not.toContain("pan=stereo");
  });
  it("pistes, busos i panoràmica al graf (efectes de pista, bus amb volum i silenci)", () => {
    let e = edicio();
    e = actualitzaPistaAudio(e, "pm", { pan: -0.5 });
    e = afegeixEfecteAudio(e, { tipus: "pista", id: "pm" }, "compressor").e;
    e = actualitzaBus(e, "musica", { volum: -3 });
    e = posaPanClip(e, "v1", 0.25);
    const r = creaBus(e, "Entrevistes");
    e = r.e;
    expect(usaMesclaV3(e)).toBe(true);
    expect(busosMesclador(e).map((b) => b.id)).toEqual(["veu", "musica", "efectes", r.id]);
    const f = construeixFiltre(planificaRender(e, RECURSOS, ENTORN, { format: "16:9" }), ENTORN).filtre;
    expect(f).toContain("acompressor=threshold=");
    expect(f).toContain("pan=stereo|c0=0.92388*c0|c1=0.382683*c0+1*c1");
    expect(f).toContain("pan=stereo|c0=1*c0+0.707107*c1|c1=0.707107*c1");
    expect(f).toMatch(/volume=0\.707946/);
    // Silenci del bus de música: la música desapareix del graf
    const s = construeixFiltre(planificaRender(actualitzaBus(e, "musica", { silenciat: true }), RECURSOS, ENTORN, { format: "16:9" }), ENTORN).filtre;
    expect(s).not.toContain("acompressor");
    expect(s).toContain("anullsink");
    expect(busAudible(actualitzaBus(e, "veu", { solo: true }), "musica")).toBe(false);
    // Pista a un bus propi i eliminació del bus
    const e2 = actualitzaPistaAudio(e, "pm", { busId: r.id! });
    expect(busDePista(e2, e2.pistes[1], "musica")).toBe(r.id);
    expect((eliminaBus(e2, r.id!).pistes[1] as PistaAudio).busId).toBeUndefined();
    expect(() => parseEdicio(e2)).not.toThrow();
  });
});

describe("D7 · fosos creuats", () => {
  it("pista d'àudio: clips que es toquen se solapen amb foses lineals (suma constant)", () => {
    let e = edicio();
    e = { ...e, pistes: e.pistes.map((p) => (p.id === "pm" ? { ...(p as PistaAudio), clips: [clipAudio("m1", "m", 0, 20, 24), clipAudio("m2", "m", 4, 40, 48)] } : p)) };
    expect(aplicaFososCreuats(e, { recursos: RECURSOS })).toBe(e);
    e = { ...e, ducking: { ...e.ducking, activat: false } };
    const amb = posaFosCreuat(e, "pm", 1);
    const x = aplicaFososCreuats(amb, { recursos: RECURSOS });
    const [a, b] = (x.pistes[1] as PistaAudio).clips;
    expect(a.sortida).toBe(24.5);
    expect(b.inici).toBe(3.5);
    expect(b.entrada).toBe(39.5);
    expect(a.audio.fosaSortida).toBe(1);
    expect(b.audio.fosaEntrada).toBe(1);
    // A meitat del fos els guanys sumen el del clip (−6 dB de la pista)
    const sona = avaluaAudio(x, 4, RECURSOS).filter((s) => s.rol === "musica");
    expect(sona).toHaveLength(2);
    expect(sona[0].guanyLineal + sona[1].guanyLineal).toBeCloseTo(Math.pow(10, -6 / 20), 6);
    // L'expansor és al registre (render i previsualització)
    expect((expandeixEdicio(amb, { ambit: "render", recursos: RECURSOS }).pistes[1] as PistaAudio).clips[0].sortida).toBe(24.5);
  });
  it("pista principal: talls sense transició → àudio a pistes sintètiques encreuades", () => {
    const e0 = edicio();
    const e = posaFosCreuat(e0, (e0.pistes[0] as PistaVideo).id, 0.2);
    expect(() => parseEdicio(e)).not.toThrow();
    const x = aplicaFososCreuats(e, { recursos: RECURSOS });
    const v = x.pistes[0] as PistaVideo;
    expect(v.clips.every((c) => c.tipus === "video" && c.audio.silenciat)).toBe(true);
    const sint = x.pistes.filter((p) => p.id.startsWith("p4-fos-")) as PistaAudio[];
    const cl = sint.flatMap((p) => p.clips);
    expect(cl.map((c) => c.id).sort()).toEqual(["v1~p4a", "v2~p4a"]);
    const a = cl.find((c) => c.id === "v1~p4a")!;
    const b = cl.find((c) => c.id === "v2~p4a")!;
    expect(a.sortida).toBe(14.1);
    expect(b.inici).toBe(3.9);
    expect(b.entrada).toBe(4.9);
    // El render el fa sense errors
    expect(construeixFiltre(planificaRender(e, RECURSOS, ENTORN, { format: "16:9" }), ENTORN).filtre).toContain("amix");
  });
});

describe("D5, D8, D10 · accions", () => {
  it("marcadors de ritme (substitueixen els anteriors; només compassos)", () => {
    let e = posaMarcadorsRitme(edicio(), [0.5, 1, 1.5, 2, 2.5], { primersTemps: [0.5, 2.5] });
    expect(e.marcadors.filter((m) => m.tipus === "ritme")).toHaveLength(5);
    expect(e.marcadors.find((m) => m.t === 2.5)?.nom).toBe("2");
    e = posaMarcadorsRitme(e, [0.5, 1], { primersTemps: [0.5], nomesCompassos: true });
    expect(e.marcadors.filter((m) => m.tipus === "ritme").map((m) => m.t)).toEqual([0.5]);
    expect(treuMarcadorsRitme(e).marcadors).toHaveLength(0);
    expect(() => parseEdicio(e)).not.toThrow();
  });
  it("ajusta la música als compassos (contigus, amb fos creuat de pista)", () => {
    let e = edicio();
    // Només un clip de música llarg
    e = { ...e, pistes: e.pistes.map((p) => (p.id === "pm" ? { ...(p as PistaAudio), clips: [clipAudio("m1", "m", 0, 0.5, 60)] } : p)) };
    expect(ajustaMusicaACompassos(e, "m1", { duradaRecurs: 120 }).error).toMatch(/ritme/);
    e = posaTempoClip(e, "m1", { bpm: 120, compas: 4, primerTemps: 0.5 });
    const r = ajustaMusicaACompassos(e, "m1", { duradaRecurs: 120 });
    expect(r.error).toBeNull();
    const p = r.e.pistes.find((x) => x.id === "pm") as PistaAudio;
    expect(p.clips.length).toBe(2);
    expect(p.clips[0].id).toBe("m1");
    expect(p.clips[1].inici).toBeCloseTo(p.clips[0].inici + p.clips[0].sortida - p.clips[0].entrada, 3);
    expect(p.clips[1].sortida).toBe(118.5);
    expect(p.fosCreuat).toBeGreaterThan(0);
    expect(() => parseEdicio(r.e)).not.toThrow();
  });
  it("preses: afegeix (la vigent queda com a presa) i tria", () => {
    let e = edicio();
    const r = afegeixPresa(e, "m1", { recursId: "m", entrada: 50, sortida: 53, nom: "presa 2" });
    e = r.e;
    const c = (e.pistes[1] as PistaAudio).clips.find((x) => x.id === "m1")!;
    expect(c.preses).toHaveLength(2);
    expect(c.entrada).toBe(50);
    e = triaPresa(e, "m1", c.preses![0].id);
    expect((e.pistes[1] as PistaAudio).clips.find((x) => x.id === "m1")!.entrada).toBe(20);
    expect(() => parseEdicio(e)).not.toThrow();
  });
  it("catàleg: els efectes de P4 són mvp i tenen render (i previsualització si no són nomesRender)", () => {
    for (const id of ["redueix-soroll-fft", "eq-parametric", "compressor", "de-esser", "limitador", "porta-soroll", "guany"] as const) {
      expect(EFECTES[id].fase).toBe("mvp");
      expect(implEfecteAudio(id), id).toBeTruthy();
      expect(defEfecte(id)?.categoria).toBe("audio");
    }
  });
});
