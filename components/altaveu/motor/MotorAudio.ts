/**
 * Motor d'àudio de la previsualització (WebAudio, docs/altaveu/v2-pla.md §10.1).
 *
 * Graf: MediaElementAudioSourceNode (un per element) → efectes d'àudio del
 * clip (EFECTES_WEBAUDIO) → GainNode del clip → v3 (P4): GrafMescla
 * (panoràmica del clip → pista: efectes, pan → bus: efectes, volum, mut/solo,
 * pan) → màster (DynamicsCompressor com a limitador aproximat) → sortida
 * (+ tap del mesurador de sonoritat).
 *
 * El guany de cada clip el dona `avaluaAudio` (lib/altaveu/escena.ts): volum i
 * fotogrames clau «volum», bus de la pista, foses, encadenat de transicions i la
 * corba de DUCKING determinista (la mateixa que fa servir el render), així la
 * previsualització i l'exportació sonen igual.
 *
 * Reserva (sense AudioContext o iOS < 17): `element.volume`, sense ducking per
 * sobre de 0 dB ni efectes.
 */

import type { AudioMaster, Clip, Edicio, EfecteAplicat, Pista } from "@/lib/altaveu/edicio";
import type { EscenaAudio } from "@/lib/altaveu/escena";
import type { NodeEfecteAudio } from "./audio-base";
import type { FontMedia } from "./GestorMedia";
import { nodeAudio } from "./registre";
import { GrafMescla } from "./audio/GrafMescla";

export { EFECTES_WEBAUDIO, type ConstructorEfecteAudio, type NodeEfecteAudio } from "./audio-base";

interface NodeClip {
  element: HTMLMediaElement;
  font: MediaElementAudioSourceNode;
  guany: GainNode;
  efectes: NodeEfecteAudio[];
  clauEfectes: string;
  rol: EscenaAudio["rol"];
}

/** iOS < 17 té problemes coneguts amb MediaElementSource de vídeo */
function iosAntic(): boolean {
  if (typeof navigator === "undefined") return false;
  const m = /OS (\d+)_\d+(?:_\d+)? like Mac OS X/.exec(navigator.userAgent);
  return !!m && parseInt(m[1], 10) < 17;
}

export class MotorAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private limitador: DynamicsCompressorNode | null = null;
  /** v3 (P4): pistes, busos i mesuradors */
  private graf: GrafMescla | null = null;
  private perElement = new WeakMap<HTMLMediaElement, NodeClip>();
  private actius = new Set<NodeClip>();
  readonly reserva: boolean;
  private silenci = false;

  constructor() {
    this.reserva = typeof window === "undefined" || !(window.AudioContext || (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext) || iosAntic();
  }

  /** Crea o reprèn l'AudioContext (cal un gest de l'usuari). Retorna la font de temps del rellotge. */
  activa(): (() => number) | null {
    if (this.reserva) return null;
    if (!this.ctx) {
      const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new C({ latencyHint: "interactive" });
      this.master = this.ctx.createGain();
      this.limitador = this.ctx.createDynamicsCompressor();
      this.limitador.threshold.value = -1.5;
      this.limitador.knee.value = 0;
      this.limitador.ratio.value = 20;
      this.limitador.attack.value = 0.003;
      this.limitador.release.value = 0.1;
      this.master.connect(this.limitador);
      this.limitador.connect(this.ctx.destination);
      this.graf = new GrafMescla(this.ctx, this.master);
      this.limitador.connect(this.graf.tap);
    }
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => undefined);
    const ctx = this.ctx;
    return () => ctx.currentTime;
  }

  get enMarxa(): boolean {
    return !!this.ctx && this.ctx.state === "running";
  }

  setMaster(m: AudioMaster): void {
    if (!this.ctx || !this.master || !this.limitador) return;
    this.master.disconnect();
    // v3 (D9): el sostre del limitador de la previsualització segueix el pic màxim del màster
    this.limitador.threshold.value = m.picMaxim ?? -1.5;
    if (m.limitador) this.master.connect(this.limitador);
    else {
      this.master.connect(this.ctx.destination);
      if (this.graf) this.master.connect(this.graf.tap);
    }
  }

  private node(el: HTMLMediaElement, rol: EscenaAudio["rol"]): NodeClip | null {
    if (!this.ctx) return null;
    let n = this.perElement.get(el);
    if (!n) {
      try {
        const font = this.ctx.createMediaElementSource(el);
        const guany = this.ctx.createGain();
        guany.gain.value = 0;
        font.connect(guany);
        // v3: GrafMescla.encamina el connecta a la pista o al bus
        n = { element: el, font, guany, efectes: [], clauEfectes: "", rol };
        this.perElement.set(el, n);
      } catch {
        return null;
      }
    }
    n.rol = rol;
    return n;
  }

  private cadena(n: NodeClip, efectes: EfecteAplicat[]): void {
    const ctx = this.ctx!;
    const actius = efectes.filter((x) => x.actiu && nodeAudio(x.efecte));
    const clau = actius.map((x) => `${x.id}:${x.efecte}`).join("|");
    if (clau !== n.clauEfectes) {
      n.font.disconnect();
      for (const ef of n.efectes) ef.desconnecta();
      n.efectes = actius.map((x) => nodeAudio(x.efecte)!.crea(ctx, x.params));
      let anterior: AudioNode = n.font;
      for (const ef of n.efectes) {
        anterior.connect(ef.entrada);
        anterior = ef.sortida;
      }
      anterior.connect(n.guany);
      n.clauEfectes = clau;
    } else actius.forEach((x, i) => n.efectes[i]?.actualitza(x.params));
  }

  /**
   * Aplica els guanys del fotograma. `fonts`: clip → font; `audio`: resultat
   * d'avaluaAudio al capçal. Els clips sense entrada queden a guany 0.
   */
  actualitza(e: Edicio, fonts: Array<{ clipId: string; font: FontMedia }>, audio: EscenaAudio[], reproduint: boolean): void {
    const perClip = new Map(audio.map((a) => [a.clipId, a]));
    const clips = new Map<string, Clip>();
    const pistes = new Map<string, Pista>();
    for (const p of e.pistes)
      for (const c of p.clips as Clip[]) {
        clips.set(c.id, c);
        pistes.set(c.id, p);
      }
    this.graf?.sincronitza(e);
    const vistos = new Set<NodeClip>();
    for (const { clipId, font } of fonts) {
      const el = font.media;
      if (!el) continue;
      const a = perClip.get(clipId);
      const c = clips.get(clipId);
      const objectiu = reproduint && a ? a.guanyLineal : 0;
      if (!this.ctx) {
        el.volume = this.silenci ? 0 : Math.min(1, Math.max(0, objectiu));
        continue;
      }
      const n = this.node(el, a?.rol ?? (c && "audio" in c ? c.audio.rol : "veu"));
      if (!n) {
        el.volume = Math.min(1, Math.max(0, objectiu));
        continue;
      }
      if (c && (c.tipus === "video" || c.tipus === "audio")) this.cadena(n, c.audio.efectes);
      this.graf?.encamina(n.guany, pistes.get(clipId) ?? null, n.rol, c && (c.tipus === "video" || c.tipus === "audio") ? (c.audio.pan ?? 0) : 0);
      n.guany.gain.setTargetAtTime(objectiu, this.ctx.currentTime, 0.012);
      vistos.add(n);
    }
    for (const n of Array.from(this.actius)) if (!vistos.has(n)) n.guany.gain.setTargetAtTime(0, this.ctx?.currentTime ?? 0, 0.012);
    this.actius = vistos;
  }

  /** Silencia la sortida (gravació de veu sense auriculars) */
  setSilenci(si: boolean): void {
    this.silenci = si;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(si ? 0 : 1, this.ctx.currentTime, 0.01);
  }

  /** Silencia-ho tot (pausa) */
  silencia(): void {
    if (!this.ctx) return;
    for (const n of Array.from(this.actius)) n.guany.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01);
  }

  destrueix(): void {
    this.graf?.destrueix();
    this.graf = null;
    this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}
