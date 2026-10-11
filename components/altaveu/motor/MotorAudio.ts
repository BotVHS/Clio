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
 *
 * «Es veu però no es sent» (vegeu ./audio/estat-audio.ts): l'AudioContext es
 * crea i es reprèn dins d'un gest (`desbloqueja`, que el Reproductor crida en
 * qualsevol toc, clic o tecla), s'escolta `statechange` (pestanya amagada, iOS
 * «interrupted») i els elements silenciats per la política d'autoplay es
 * desmuten en el gest següent. Cada element es connecta UNA sola vegada
 * (createMediaElementSource llença si es repeteix) i es desconnecta en
 * alliberar-lo; si l'AudioContext s'ha tancat, es torna a crear el graf.
 */

import type { AudioMaster, Clip, Edicio, EfecteAplicat, Pista } from "@/lib/altaveu/edicio";
import type { EscenaAudio } from "@/lib/altaveu/escena";
import type { NodeEfecteAudio } from "./audio-base";
import type { FontMedia } from "./GestorMedia";
import { nodeAudio } from "./registre";
import { GrafMescla } from "./audio/GrafMescla";
import { estatAudio, guanySegur, type EstatAudio } from "./audio/estat-audio";

export { EFECTES_WEBAUDIO, type ConstructorEfecteAudio, type NodeEfecteAudio } from "./audio-base";
export type { EstatAudio } from "./audio/estat-audio";

interface NodeClip {
  element: HTMLMediaElement;
  font: MediaElementAudioSourceNode;
  guany: GainNode;
  efectes: NodeEfecteAudio[];
  clauEfectes: string;
  rol: EscenaAudio["rol"];
  /** últim guany demanat (diagnosi) */
  objectiu: number;
}

/** iOS < 17 té problemes coneguts amb MediaElementSource de vídeo */
function iosAntic(): boolean {
  if (typeof navigator === "undefined") return false;
  const m = /OS (\d+)_\d+(?:_\d+)? like Mac OS X/.exec(navigator.userAgent);
  return !!m && parseInt(m[1], 10) < 17;
}

function constructorContext(): (new (o?: AudioContextOptions) => AudioContext) | null {
  if (typeof window === "undefined") return null;
  return window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext || null;
}

export interface OpcionsMotorAudio {
  /** fàbrica de l'AudioContext (tests); per defecte, el del navegador */
  creaContext?: () => AudioContext;
  /** força el mode reserva (tests) */
  reserva?: boolean;
}

export interface DiagnosiAudio {
  estat: EstatAudio;
  context: string | null;
  frequencia: number | null;
  silenci: boolean;
  /** pic del màster (dBFS), si hi ha graf */
  picMaster: number | null;
  elements: Array<{ src: string; muted: boolean; volume: number; paused: boolean; readyState: number; temps: number; rate: number; guany: number; perPolitica: boolean }>;
}

export class MotorAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private limitador: DynamicsCompressorNode | null = null;
  /** v3 (P4): pistes, busos i mesuradors */
  private graf: GrafMescla | null = null;
  private perElement = new WeakMap<HTMLMediaElement, NodeClip>();
  private actius = new Set<NodeClip>();
  /** elements coneguts (diagnosi i desmutat): vius fins que s'alliberen */
  private elements = new Set<HTMLMediaElement>();
  /** elements silenciats per la política d'autoplay (es desmuten en un gest) */
  private mutsPerPolitica = new Set<HTMLMediaElement>();
  private masterCfg: AudioMaster | null = null;
  private oients = new Set<(e: EstatAudio) => void>();
  private ultimEstat: EstatAudio;
  readonly reserva: boolean;
  private silenci = false;
  /**
   * Un element que no es pot encaminar (ja connectat a un context anterior, tancat):
   * el Reproductor el fa recrear (si no, el so aniria a un graf mort).
   */
  onElementPerdut: ((el: HTMLMediaElement) => void) | null = null;
  private perduts = new WeakSet<HTMLMediaElement>();
  private nPerduts = 0;

  constructor(private op: OpcionsMotorAudio = {}) {
    this.reserva = op.reserva ?? (!op.creaContext && (!constructorContext() || iosAntic()));
    this.ultimEstat = this.estat;
  }

  // ─── Estat i desbloqueig ──────────────────────────────────────────────────

  get estat(): EstatAudio {
    return estatAudio({ reserva: this.reserva, ctx: this.ctx ? (this.ctx.state as AudioContextState) : null, mutsPerPolitica: this.mutsPerPolitica.size });
  }

  subscriuEstat(f: (e: EstatAudio) => void): () => void {
    this.oients.add(f);
    return () => this.oients.delete(f);
  }

  private notifica = (): void => {
    const e = this.estat;
    if (e === this.ultimEstat) return;
    this.ultimEstat = e;
    for (const f of Array.from(this.oients)) f(e);
  };

  private creaContext(): AudioContext | null {
    if (this.op.creaContext) return this.op.creaContext();
    const C = constructorContext();
    return C ? new C({ latencyHint: "interactive" }) : null;
  }

  /** Crea o reprèn l'AudioContext (cal un gest de l'usuari). Retorna la font de temps del rellotge. */
  activa(): (() => number) | null {
    this.desmuta();
    if (this.reserva) return null;
    // Un context tancat (destruït o tancat pel navegador) no es pot reprendre: graf nou
    if (this.ctx && this.ctx.state === "closed") this.oblidaGraf();
    if (!this.ctx) {
      const ctx = this.creaContext();
      if (!ctx) return null;
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.limitador = ctx.createDynamicsCompressor();
      this.limitador.threshold.value = -1.5;
      this.limitador.knee.value = 0;
      this.limitador.ratio.value = 20;
      this.limitador.attack.value = 0.003;
      this.limitador.release.value = 0.1;
      this.master.connect(this.limitador);
      this.limitador.connect(ctx.destination);
      this.graf = new GrafMescla(ctx, this.master);
      this.limitador.connect(this.graf.tap);
      this.master.gain.value = this.silenci ? 0 : 1;
      ctx.addEventListener?.("statechange", this.notifica);
      // El màster de l'edició (limitador, pic) es va desar abans que hi hagués context
      if (this.masterCfg) this.setMaster(this.masterCfg);
    }
    this.repren();
    this.notifica();
    return this.fontTemps();
  }

  /**
   * Gest de l'usuari (toc, clic, tecla): crea o reprèn el context i desmuta
   * els elements bloquejats. Barat si ja sona. Retorna true si ha canviat res.
   */
  desbloqueja(): boolean {
    const abans = this.estat;
    if (abans === "actiu" || (abans === "reserva" && !this.mutsPerPolitica.size)) return false;
    this.activa();
    return true;
  }

  /** Reprèn el context si el navegador l'ha suspès (iOS «interrupted», pestanya) */
  repren(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state === "running" || ctx.state === "closed") return;
    try {
      void ctx.resume().then(this.notifica, this.notifica);
    } catch {
      /* navegadors antics: resume() sense promesa */
    }
  }

  private desmuta(): void {
    for (const el of Array.from(this.mutsPerPolitica)) {
      el.muted = false;
      // L'element continua reproduint: el desmutat dins del gest el deixa sonar
      if (!el.paused) el.play().catch(() => undefined);
    }
    this.mutsPerPolitica.clear();
    this.notifica();
  }

  /** El navegador ha refusat reproduir amb so (GestorMedia l'ha silenciat per continuar) */
  marcaBloquejat(el: HTMLMediaElement): void {
    this.mutsPerPolitica.add(el);
    this.notifica();
  }

  /** Font de temps del rellotge: només mentre el context SONA (suspès, el temps no avança) */
  fontTemps(): (() => number) | null {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return null;
    return () => ctx.currentTime;
  }

  get enMarxa(): boolean {
    return !!this.ctx && this.ctx.state === "running";
  }

  setMaster(m: AudioMaster): void {
    this.masterCfg = m;
    if (!this.ctx || !this.master || !this.limitador) return;
    this.master.disconnect();
    // v3 (D9): el sostre del limitador de la previsualització segueix el pic màxim del màster
    const pic = m.picMaxim ?? -1.5;
    this.limitador.threshold.value = Number.isFinite(pic) ? pic : -1.5;
    if (m.limitador) this.master.connect(this.limitador);
    else {
      this.master.connect(this.ctx.destination);
      if (this.graf) this.master.connect(this.graf.tap);
    }
  }

  // ─── Elements ─────────────────────────────────────────────────────────────

  private node(el: HTMLMediaElement, rol: EscenaAudio["rol"]): NodeClip | null {
    if (!this.ctx) return null;
    let n = this.perElement.get(el);
    if (!n) {
      let font: MediaElementAudioSourceNode;
      try {
        // Una sola vegada per element (la segona llença InvalidStateError)
        font = this.ctx.createMediaElementSource(el);
      } catch {
        return null;
      }
      const guany = this.ctx.createGain();
      guany.gain.value = 0;
      font.connect(guany);
      // Dins de WebAudio el guany el porta el graf: el volum de l'element ha de ser 1
      // (el camí de reserva l'havia pogut deixar a 0 en pausa, abans de crear el context)
      el.volume = 1;
      if (!this.mutsPerPolitica.has(el)) el.muted = false;
      // v3: GrafMescla.encamina el connecta a la pista o al bus
      n = { element: el, font, guany, efectes: [], clauEfectes: "", rol, objectiu: 0 };
      this.perElement.set(el, n);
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

  /** L'element s'ha alliberat (GestorMedia): fora del graf */
  oblida(el: HTMLMediaElement): void {
    this.elements.delete(el);
    this.mutsPerPolitica.delete(el);
    const n = this.perElement.get(el);
    if (!n) return;
    try {
      n.font.disconnect();
      n.guany.disconnect();
      n.efectes.forEach((x) => x.desconnecta());
    } catch {
      /* ja desconnectat */
    }
    this.actius.delete(n);
    this.perElement.delete(el);
    this.notifica();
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
      this.elements.add(el);
      const a = perClip.get(clipId);
      const c = clips.get(clipId);
      const objectiu = reproduint && a ? guanySegur(a.guanyLineal) : 0;
      if (!this.ctx) {
        // Reserva (o encara sense context): el volum de l'element fa de guany
        el.volume = this.silenci ? 0 : Math.min(1, objectiu);
        continue;
      }
      const n = this.node(el, a?.rol ?? (c && "audio" in c ? c.audio.rol : "veu"));
      if (!n) {
        el.volume = this.silenci ? 0 : Math.min(1, objectiu);
        if (!this.perduts.has(el) && this.nPerduts < 24) {
          this.perduts.add(el);
          this.nPerduts++;
          this.onElementPerdut?.(el);
        }
        continue;
      }
      if (c && (c.tipus === "video" || c.tipus === "audio")) this.cadena(n, c.audio.efectes);
      this.graf?.encamina(n.guany, pistes.get(clipId) ?? null, n.rol, c && (c.tipus === "video" || c.tipus === "audio") ? (c.audio.pan ?? 0) : 0);
      n.objectiu = objectiu;
      n.guany.gain.setTargetAtTime(objectiu, this.ctx.currentTime, 0.012);
      vistos.add(n);
    }
    for (const n of Array.from(this.actius))
      if (!vistos.has(n)) {
        n.objectiu = 0;
        n.guany.gain.setTargetAtTime(0, this.ctx?.currentTime ?? 0, 0.012);
      }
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
    for (const n of Array.from(this.actius)) {
      n.objectiu = 0;
      n.guany.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01);
    }
  }

  /** Estat complet per a la diagnosi (mode desenvolupament: `window.__altaveuAudio()`) */
  diagnosi(): DiagnosiAudio {
    let pic: number | null = null;
    try {
      pic = this.graf ? this.graf.nivells().master.pic : null;
    } catch {
      pic = null;
    }
    return {
      estat: this.estat,
      context: this.ctx?.state ?? null,
      frequencia: this.ctx?.sampleRate ?? null,
      silenci: this.silenci,
      picMaster: pic,
      elements: Array.from(this.elements).map((el) => {
        const n = this.perElement.get(el);
        return {
          src: (el.currentSrc || el.getAttribute?.("src") || "").slice(-60),
          muted: el.muted,
          volume: el.volume,
          paused: el.paused,
          readyState: el.readyState,
          temps: el.currentTime,
          rate: el.playbackRate,
          guany: n ? n.objectiu : el.volume,
          perPolitica: this.mutsPerPolitica.has(el),
        };
      }),
    };
  }

  /** Oblida el graf (context tancat): els elements ja connectats no es poden tornar a fer servir amb WebAudio */
  private oblidaGraf(): void {
    this.graf?.destrueix();
    this.graf = null;
    this.ctx?.removeEventListener?.("statechange", this.notifica);
    this.ctx = null;
    this.master = null;
    this.limitador = null;
    this.actius.clear();
    this.perElement = new WeakMap();
  }

  destrueix(): void {
    const ctx = this.ctx;
    this.oblidaGraf();
    ctx?.close().catch(() => undefined);
    this.elements.clear();
    this.mutsPerPolitica.clear();
    this.oients.clear();
  }
}
