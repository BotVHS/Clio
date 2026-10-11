/**
 * Altaveu · «de vegades es veu però no es sent»: causes de l'àudio mut de la
 * previsualització (components/altaveu/motor/{MotorAudio,Sincronitzador}.ts,
 * motor/audio/estat-audio.ts, lib/altaveu/muntatge/aplana.ts).
 * WebAudio i els elements són dobles mínims (vitest en node).
 */

import { describe, expect, it, vi } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import { MotorAudio } from "@/components/altaveu/motor/MotorAudio";
import { Sincronitzador } from "@/components/altaveu/motor/Sincronitzador";
import type { FontMedia } from "@/components/altaveu/motor/GestorMedia";
import { GUANY_MAX, estatAudio, guanySegur, mostraAvisBloqueig } from "@/components/altaveu/motor/audio/estat-audio";
import { niaSeleccio } from "@/lib/altaveu/accions/sequencies";
import { migrarV2aV3, trobaClip, type ClipAudio, type Edicio, type EdicioV2, type PistaAudio } from "@/lib/altaveu/edicio";
import type { EscenaAudio } from "@/lib/altaveu/escena";
import { aplanaPerMitjans } from "@/lib/altaveu/muntatge/aplana";
import { pistaAudible } from "@/lib/altaveu/temps";

const E = migrarV2aV3(fixture as unknown as EdicioV2);

// ─── Dobles de WebAudio ─────────────────────────────────────────────────────

class Param {
  value: number;
  objectius: number[] = [];
  constructor(v = 1) {
    this.value = v;
  }
  setTargetAtTime(v: number) {
    if (!Number.isFinite(v)) throw new TypeError("The provided float value is non-finite.");
    this.objectius.push(v);
    this.value = v;
  }
}

class Node {
  connexions = new Set<unknown>();
  connect(n: unknown) {
    this.connexions.add(n);
    return n;
  }
  disconnect() {
    this.connexions.clear();
  }
}

class FakeCtx {
  state: AudioContextState = "suspended";
  currentTime = 0;
  sampleRate = 48000;
  destination = new Node();
  fonts = new Map<unknown, Node>();
  resumes = 0;
  /** el navegador deixa reprendre (dins d'un gest) */
  permet = true;
  private oients = new Set<() => void>();
  /** elements ja connectats a QUALSEVOL context (com al navegador) */
  static connectats = new WeakSet<object>();
  addEventListener(_: string, f: () => void) {
    this.oients.add(f);
  }
  removeEventListener(_: string, f: () => void) {
    this.oients.delete(f);
  }
  canvia(s: AudioContextState) {
    this.state = s;
    this.oients.forEach((f) => f());
  }
  resume() {
    this.resumes++;
    if (this.permet && this.state !== "closed") this.canvia("running");
    return Promise.resolve();
  }
  close() {
    this.canvia("closed");
    return Promise.resolve();
  }
  createGain() {
    return Object.assign(new Node(), { gain: new Param(1) });
  }
  createDynamicsCompressor() {
    return Object.assign(new Node(), { threshold: new Param(), knee: new Param(), ratio: new Param(), attack: new Param(), release: new Param() });
  }
  createStereoPanner() {
    return Object.assign(new Node(), { pan: new Param(0) });
  }
  createAnalyser() {
    return Object.assign(new Node(), { fftSize: 2048, getFloatTimeDomainData: (b: Float32Array) => b.fill(0) });
  }
  createBiquadFilter() {
    return Object.assign(new Node(), { type: "", frequency: new Param(), Q: new Param(), gain: new Param() });
  }
  createMediaElementSource(el: object) {
    // Com el navegador: un element només es pot connectar UNA vegada (a un sol context)
    if (FakeCtx.connectats.has(el)) throw new DOMException("already connected", "InvalidStateError");
    FakeCtx.connectats.add(el);
    const n = new Node();
    this.fonts.set(el, n);
    return n;
  }
}

function element(): HTMLMediaElement {
  return {
    volume: 1,
    muted: false,
    paused: false,
    readyState: 4,
    currentTime: 0,
    playbackRate: 1,
    currentSrc: "/m.webm",
    getAttribute: () => "/m.webm",
    play: vi.fn(() => Promise.resolve()),
  } as unknown as HTMLMediaElement;
}

function font(el: HTMLMediaElement | null, tipus: "video" | "audio" = "video"): FontMedia {
  return { tipus, media: el } as unknown as FontMedia;
}

const clipM = "cM"; // música de la pista pA2
const audio = (g: number): EscenaAudio[] => [{ clipId: clipM, recursId: "rM", tRecurs: 0, guanyLineal: g, velocitat: 1, rol: "musica" }];

function motor() {
  const ctxs: FakeCtx[] = [];
  const m = new MotorAudio({
    creaContext: () => {
      const c = new FakeCtx();
      ctxs.push(c);
      return c as unknown as AudioContext;
    },
  });
  return { m, ctxs };
}

// ─── Funcions pures ─────────────────────────────────────────────────────────

describe("guanys segurs i estat", () => {
  it("NaN, ±∞ i negatius → 0; sostre de +24 dB", () => {
    expect(guanySegur(NaN)).toBe(0);
    expect(guanySegur(-Infinity)).toBe(0);
    expect(guanySegur(Infinity)).toBe(0);
    expect(guanySegur(-0.5)).toBe(0);
    expect(guanySegur(0.5)).toBe(0.5);
    expect(guanySegur(1e6)).toBe(GUANY_MAX);
  });
  it("estat de l'àudio: inactiu, actiu, bloquejat, reserva", () => {
    expect(estatAudio({ reserva: false, ctx: null, mutsPerPolitica: 0 })).toBe("inactiu");
    expect(estatAudio({ reserva: false, ctx: "running", mutsPerPolitica: 0 })).toBe("actiu");
    expect(estatAudio({ reserva: false, ctx: "suspended", mutsPerPolitica: 0 })).toBe("bloquejat");
    expect(estatAudio({ reserva: false, ctx: "interrupted", mutsPerPolitica: 0 })).toBe("bloquejat");
    expect(estatAudio({ reserva: false, ctx: "running", mutsPerPolitica: 1 })).toBe("bloquejat");
    expect(estatAudio({ reserva: true, ctx: null, mutsPerPolitica: 0 })).toBe("reserva");
    expect(estatAudio({ reserva: true, ctx: null, mutsPerPolitica: 2 })).toBe("bloquejat");
  });
  it("l'avís «Toca per activar el so» només si es reprodueix i dura (sense parpelleig)", () => {
    expect(mostraAvisBloqueig("bloquejat", true, 100)).toBe(false);
    expect(mostraAvisBloqueig("bloquejat", true, 600)).toBe(true);
    expect(mostraAvisBloqueig("bloquejat", false, 6000)).toBe(false);
    expect(mostraAvisBloqueig("actiu", true, 6000)).toBe(false);
  });
});

// ─── MotorAudio ─────────────────────────────────────────────────────────────

describe("MotorAudio: el so arriba a la sortida", () => {
  it("un element preparat en pausa (volum 0 de la reserva) torna a volum 1 en passar per WebAudio", () => {
    const { m } = motor();
    const el = element();
    // En pausa, sense context: el camí de reserva posa el volum de l'element a 0
    m.actualitza(E, [{ clipId: clipM, font: font(el, "audio") }], [], false);
    expect(el.volume).toBe(0);
    // Play (gest): context i encaminament. Abans el volum 0 es quedava i el clip era mut.
    m.activa();
    m.actualitza(E, [{ clipId: clipM, font: font(el, "audio") }], audio(0.8), true);
    expect(el.volume).toBe(1);
    expect(el.muted).toBe(false);
    expect(m.diagnosi().elements[0].guany).toBeCloseTo(0.8);
  });

  it("createMediaElementSource una sola vegada per element (fotogrames i pauses)", () => {
    const { m, ctxs } = motor();
    m.activa();
    const el = element();
    const spy = vi.spyOn(ctxs[0], "createMediaElementSource");
    for (let i = 0; i < 30; i++) m.actualitza(E, [{ clipId: clipM, font: font(el, "audio") }], audio(1), i % 2 === 0);
    m.silencia();
    m.actualitza(E, [{ clipId: clipM, font: font(el, "audio") }], audio(1), true);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("guanys NaN o −∞ (corbes, volum −∞) no fan petar el bucle i queden a 0", () => {
    const { m } = motor();
    m.activa();
    const el = element();
    expect(() => m.actualitza(E, [{ clipId: clipM, font: font(el, "audio") }], audio(NaN), true)).not.toThrow();
    expect(m.diagnosi().elements[0].guany).toBe(0);
    expect(() => m.actualitza(E, [{ clipId: clipM, font: font(el, "audio") }], audio(Math.pow(10, -Infinity / 20)), true)).not.toThrow();
  });

  it("context suspès (autoplay, pestanya, iOS): bloquejat i sense rellotge d'àudio; un gest el reprèn", () => {
    const { m, ctxs } = motor();
    const estats: string[] = [];
    m.subscriuEstat((e) => estats.push(e));
    ctxs.length = 0;
    // Primer play fora d'un gest: el navegador no deixa reprendre
    const m2 = new MotorAudio({
      creaContext: () => {
        const c = new FakeCtx();
        c.permet = false;
        ctxs.push(c);
        return c as unknown as AudioContext;
      },
    });
    m2.activa();
    expect(m2.estat).toBe("bloquejat");
    // El rellotge NO pot dependre d'un context aturat (el vídeo es quedaria quiet)
    expect(m2.fontTemps()).toBeNull();
    // Gest de l'usuari: ara sí
    ctxs[0].permet = true;
    expect(m2.desbloqueja()).toBe(true);
    expect(m2.estat).toBe("actiu");
    expect(m2.fontTemps()).not.toBeNull();
    // El navegador el torna a suspendre (segon pla) → statechange → bloquejat; repren() el torna a engegar
    ctxs[0].canvia("suspended");
    expect(m2.estat).toBe("bloquejat");
    m2.repren();
    expect(m2.estat).toBe("actiu");
    // Ja sonant, un gest no fa res
    expect(m2.desbloqueja()).toBe(false);
  });

  it("elements silenciats per la política d'autoplay es desmuten en el gest següent", () => {
    const { m } = motor();
    m.activa();
    const el = element();
    el.muted = true;
    m.marcaBloquejat(el);
    expect(m.estat).toBe("bloquejat");
    m.desbloqueja();
    expect(el.muted).toBe(false);
    expect(m.estat).toBe("actiu");
  });

  it("un AudioContext tancat es torna a crear i els elements connectats al vell es recreen", () => {
    const { m, ctxs } = motor();
    m.activa();
    const el = element();
    m.actualitza(E, [{ clipId: clipM, font: font(el, "audio") }], audio(1), true);
    ctxs[0].canvia("closed");
    const perduts: HTMLMediaElement[] = [];
    m.onElementPerdut = (x) => perduts.push(x);
    m.activa();
    expect(ctxs).toHaveLength(2);
    expect(m.estat).toBe("actiu");
    // L'element ja no es pot connectar al context nou (com al navegador): cal recrear-lo
    m.actualitza(E, [{ clipId: clipM, font: font(el, "audio") }], audio(1), true);
    expect(perduts).toEqual([el]);
    // Un element nou (recreat pel GestorMedia) sí que sona
    const nou = element();
    m.actualitza(E, [{ clipId: clipM, font: font(nou, "audio") }], audio(1), true);
    expect(ctxs[1].fonts.has(nou)).toBe(true);
  });

  it("oblida() desconnecta l'element alliberat", () => {
    const { m, ctxs } = motor();
    m.activa();
    const el = element();
    m.actualitza(E, [{ clipId: clipM, font: font(el, "audio") }], audio(1), true);
    const n = ctxs[0].fonts.get(el)!;
    expect(n.connexions.size).toBeGreaterThan(0);
    m.oblida(el);
    expect(n.connexions.size).toBe(0);
    expect(m.diagnosi().elements).toHaveLength(0);
  });

  it("el màster desat abans del context s'aplica en crear-lo", () => {
    const { m } = motor();
    m.setMaster({ ...E.audioMaster, limitador: true, picMaxim: -3 } as Edicio["audioMaster"]);
    m.activa();
    expect(m.estat).toBe("actiu");
  });
});

// ─── Sincronitzador ─────────────────────────────────────────────────────────

class FontProva {
  temps = 0;
  enMarxa = false;
  llest = true;
  error = false;
  cercant = false;
  latenciaSeek = 0;
  seeks: number[] = [];
  constructor(readonly tipus: "video" | "audio") {}
  seek(t: number) {
    this.seeks.push(t);
    this.temps = t;
  }
  play() {
    this.enMarxa = true;
  }
  pause() {
    this.enMarxa = false;
  }
  setRate() {}
  allibera() {}
}

describe("Sincronitzador: l'àudio no queda en pausa", () => {
  it("a mòbil (2 descodificadors) la música sota dues capes de vídeo es reprodueix", () => {
    const s = new Sincronitzador(2);
    const v1 = new FontProva("video");
    const v2 = new FontProva("video");
    const m = new FontProva("audio");
    const fonts = [
      { clipId: "cA", recursId: "rA", font: v1 as unknown as FontMedia },
      { clipId: "cC", recursId: "rC", font: v2 as unknown as FontMedia },
      { clipId: "cM", recursId: "rM", font: m as unknown as FontMedia },
    ];
    // La música comença DESPRÉS dels dos vídeos (ordre de prioritat): abans quedava fora del límit
    const e: Edicio = { ...E, pistes: E.pistes.map((p) => (p.id === "pA2" ? { ...p, clips: p.clips.map((c) => ({ ...c, inici: 3.5 })) } : p)) as Edicio["pistes"] };
    s.sincronitza(e, fonts, new Map(), 4, true, 1, true);
    expect(v1.enMarxa && v2.enMarxa).toBe(true);
    expect(m.enMarxa).toBe(true);
  });

  it("un seek en curs no es persegueix a cada fotograma (l'àudio arrenca)", () => {
    const s = new Sincronitzador(6);
    const m = new FontProva("audio");
    const fonts = [{ clipId: "cM", recursId: "rM", font: m as unknown as FontMedia }];
    m.temps = 0;
    m.cercant = true;
    for (let i = 0; i < 10; i++) s.sincronitza(E, fonts, new Map(), 2 + i * 0.1, true, 1, false);
    expect(m.seeks).toHaveLength(0);
    expect(m.enMarxa).toBe(true);
    // Acabat el seek (lent: 0,4 s), si va endarrere s'apunta endavant la latència
    m.cercant = false;
    m.latenciaSeek = 0.4;
    s.sincronitza(E, fonts, new Map(), 5, true, 1, false);
    const cM = trobaClip(E, "cM")!.clip as ClipAudio;
    expect(m.seeks[0]).toBeCloseTo(5 - cM.inici + cM.entrada + 0.4, 2);
  });
});

// ─── Seqüències niades ──────────────────────────────────────────────────────

describe("seqüències niades: un solo de dins no deixa mut el projecte", () => {
  it("el solo d'una pista d'àudio niada es tradueix en silenci de les germanes", () => {
    const r = niaSeleccio(E, ["cA", "cB"]);
    const q = r.e.sequencies!.find((x) => x.tipus === "niada")!;
    const musica: PistaAudio = { id: "pNs", nom: "Solo", tipus: "audio", rol: "musica", volum: 0, solo: true, clips: [{ ...(trobaClip(E, "cM")!.clip as ClipAudio), id: "cNs", inici: 0 }] };
    const altra: PistaAudio = { id: "pNa", nom: "Altra", tipus: "audio", rol: "veu", volum: 0, clips: [{ ...(trobaClip(E, "cM")!.clip as ClipAudio), id: "cNa", inici: 0 }] };
    const e: Edicio = { ...r.e, sequencies: r.e.sequencies!.map((x) => (x.id === q.id ? { ...x, pistes: [...x.pistes, musica, altra] } : x)) };
    const pla = aplanaPerMitjans(e);
    expect(pla.pistes.some((p) => p.tipus === "audio" && p.solo)).toBe(false);
    // Les pistes de fora continuen sonant
    expect(pistaAudible(pla, pla.pistes.find((p) => p.id === "pA2")!)).toBe(true);
    // A dins, la germana sense solo queda silenciada
    const germana = pla.pistes.find((p) => p.id.startsWith("pNa~"));
    expect(germana && pistaAudible(pla, germana)).toBe(false);
    expect(pistaAudible(pla, pla.pistes.find((p) => p.id.startsWith("pNs~"))!)).toBe(true);
  });
});
