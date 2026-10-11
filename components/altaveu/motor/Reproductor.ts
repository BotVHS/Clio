/**
 * Reproductor: orquestra el motor de previsualització (docs/altaveu/v2-pla.md §10).
 *
 *   Rellotge ─► t ─► avaluaEscena / avaluaAudio (lib/altaveu/escena.ts)
 *                    │                 │
 *      GestorMedia ◄─┤                 └─► MotorAudio (guanys, ducking)
 *      Sincronitzador (vídeos al temps esperat)
 *      Compositor WebGL2 (o Reserva2D) ◄─ escena
 *   i avisa els subscriptors (capçal, CapaGrafics) a cada fotograma.
 *
 * En pausa només es repinta quan cal (seek, canvi d'edició, fotograma nou).
 * Pausa automàtica en `visibilitychange` (mòbil).
 */

import type { FormatClip } from "@/lib/altaveu/base";
import { expandeixEdicio } from "@/lib/altaveu/expansors";
import { trobaSequencia, vistaSequencia, type Edicio, type MarcaV2, type ValorParam } from "@/lib/altaveu/edicio";
import { aplanaPerMitjans } from "@/lib/altaveu/muntatge/aplana";
import { avaluaAudio, avaluaEscena, type CapaVisual, type Escena, type RecursMeta } from "@/lib/altaveu/escena";
import { duradaProjecte } from "@/lib/altaveu/temps";
import { Compositor, type FontCapa } from "./Compositor";
import { GestorMedia, type ResolUrl } from "./GestorMedia";
import { MotorAudio } from "./MotorAudio";
import { Rellotge } from "./Rellotge";
import { Reserva2D } from "./Reserva2D";
import { Sincronitzador } from "./Sincronitzador";

export interface EstatReproductor {
  reproduint: boolean;
  rate: number;
  bucle: boolean;
  /** Canvas 2D (sense WebGL2): previsualització aproximada */
  aproximada: boolean;
  /** Mòbil: capes de vídeo simplificades per límit de descodificadors */
  simplificat: boolean;
  /** Àudio sense WebAudio (iOS antic): sense ducking ni efectes */
  audioReserva: boolean;
  esperant: boolean;
}

export interface OpcionsReproductor {
  resolUrl: ResolUrl;
  mobil: boolean;
}

type Oient = (t: number, escena: Escena | null) => void;

export class Reproductor {
  private rellotge = new Rellotge();
  private gestor: GestorMedia;
  private sincro: Sincronitzador;
  private audio = new MotorAudio();
  private compositor: Compositor | null = null;
  private reserva: Reserva2D | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private e: Edicio | null = null;
  /** v3 (C4, P3): `e` amb els clips de les seqüències niades (mitjans, sincronia i àudio) */
  private eMitjans: Edicio | null = null;
  private vistesSeq = new Map<string, Edicio>();
  private original: Edicio | null = null;
  private recursos = new Map<string, RecursMeta>();
  private format: FormatClip = "9:16";
  private marca: MarcaV2 | null = null;
  private raf = 0;
  private brut = true;
  private fotograma = 0;
  private oients = new Set<Oient>();
  private oientsEstat = new Set<(e: EstatReproductor) => void>();
  private prova: { clipId: string; efecte: string; params: Record<string, ValorParam> } | null = null;
  private ultimaEscena: Escena | null = null;
  private estat: EstatReproductor;
  private destruit = false;

  constructor(private op: OpcionsReproductor) {
    this.gestor = new GestorMedia({ resolUrl: op.resolUrl, mobil: op.mobil, avisa: () => this.invalida() });
    this.sincro = new Sincronitzador(op.mobil ? 2 : 6);
    this.estat = { reproduint: false, rate: 1, bucle: false, aproximada: false, simplificat: false, audioReserva: this.audio.reserva, esperant: false };
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.onVisibilitat);
  }

  private onVisibilitat = () => {
    if (document.visibilityState === "hidden") this.pausa();
  };

  // ─── Configuració ───────────────────────────────────────────────────────────

  /** Assigna el llenç (WebGL2 o, si no n'hi ha, Canvas 2D) */
  setCanvas(canvas: HTMLCanvasElement | null): void {
    if (canvas === this.canvas) return;
    this.compositor?.destrueix();
    this.compositor = null;
    this.reserva = null;
    this.canvas = canvas;
    if (!canvas) return;
    try {
      this.compositor = new Compositor(canvas);
      this.compositor.onCanvi = () => this.invalida();
      this.compositor.resolSequencia = (id, t) => this.escenaSequencia(id, t);
    } catch {
      try {
        this.reserva = new Reserva2D(canvas);
      } catch {
        /* sense llenç */
      }
    }
    this.canviaEstat({ aproximada: !this.compositor });
    this.invalida();
  }

  setEdicio(e: Edicio): void {
    this.original = e;
    this.reexpandeix();
  }

  setRecursos(r: Map<string, RecursMeta>): void {
    this.recursos = r;
    this.reexpandeix();
  }

  /** v3: edició efectiva amb els expansors de previsualització (lib/altaveu/expansors) */
  private reexpandeix(): void {
    const e = this.original;
    if (!e) return;
    this.e = expandeixEdicio(e, { ambit: "previsualitzacio", recursos: this.recursos, marca: this.marca });
    this.eMitjans = aplanaPerMitjans(this.e);
    this.vistesSeq.clear();
    this.rellotge.durada = duradaProjecte(this.e);
    this.audio.setMaster(this.e.audioMaster);
    this.invalida();
  }

  setFormat(f: FormatClip): void {
    this.format = f;
    this.invalida();
  }

  setMarca(m: MarcaV2 | null): void {
    this.marca = m;
    this.invalida();
  }

  /** Efecte provisional (hover a la galeria) */
  setProva(p: { clipId: string; efecte: string; params: Record<string, ValorParam> } | null): void {
    this.prova = p;
    this.invalida();
  }

  // ─── Transport ──────────────────────────────────────────────────────────────

  get t(): number {
    return this.rellotge.t();
  }
  get durada(): number {
    return this.rellotge.durada;
  }
  get estatActual(): EstatReproductor {
    return this.estat;
  }
  get escena(): Escena | null {
    return this.ultimaEscena;
  }

  reprodueix(): void {
    const font = this.audio.activa();
    if (font) this.rellotge.setFont(font);
    this.rellotge.play();
    this.canviaEstat({ reproduint: true });
    this.invalida();
  }

  pausa(): void {
    this.rellotge.pause();
    this.audio.silencia();
    for (const f of this.gestor.fonts()) f.font.pause();
    this.canviaEstat({ reproduint: false });
    this.invalida();
  }

  alterna(): void {
    if (this.rellotge.enMarxa) this.pausa();
    else this.reprodueix();
  }

  seek(t: number): void {
    this.rellotge.seek(t);
    this.invalida();
  }

  /** Avança o retrocedeix n fotogrames (en pausa) */
  pas(n: number): void {
    const fps = this.e?.fps ?? 30;
    if (this.rellotge.enMarxa) this.pausa();
    const t = Math.round(this.rellotge.t() * fps + n) / fps;
    this.seek(t);
  }

  setRate(r: number): void {
    this.rellotge.setRate(r);
    this.canviaEstat({ rate: r });
    this.invalida();
  }

  /** Sense so (gravació de veu en off sense auriculars) */
  setSilenci(si: boolean): void {
    this.audio.setSilenci(si);
  }

  setBucle(b: { de: number; a: number } | null): void {
    this.rellotge.bucle = b;
    this.canviaEstat({ bucle: !!b });
  }

  // ─── Subscripcions ──────────────────────────────────────────────────────────

  subscriu(f: Oient): () => void {
    this.oients.add(f);
    f(this.rellotge.t(), this.ultimaEscena);
    return () => this.oients.delete(f);
  }

  subscriuEstat(f: (e: EstatReproductor) => void): () => void {
    this.oientsEstat.add(f);
    f(this.estat);
    return () => this.oientsEstat.delete(f);
  }

  private canviaEstat(p: Partial<EstatReproductor>): void {
    let canvi = false;
    for (const [k, v] of Object.entries(p)) if ((this.estat as unknown as Record<string, unknown>)[k] !== v) canvi = true;
    if (!canvi) return;
    this.estat = { ...this.estat, ...p };
    for (const f of Array.from(this.oientsEstat)) f(this.estat);
  }

  // ─── Bucle de pintat ────────────────────────────────────────────────────────

  invalida(): void {
    this.brut = true;
    if (!this.raf && !this.destruit && typeof window !== "undefined") this.raf = window.requestAnimationFrame(this.fotogramaRaf);
  }

  private fontCapa = (capa: CapaVisual): FontCapa | null => {
    const f = capa.font;
    let font = null;
    let w = 0;
    let h = 0;
    if (f.tipus === "adhesiu") {
      font = this.gestor.emoji(f.emoji);
      w = 160;
      h = 160;
    } else if (f.tipus === "imatge") {
      font = this.gestor.imatge(f.recursId);
      const r = this.recursos.get(f.recursId);
      w = r?.amplada || font?.amplada || 1;
      h = r?.alcada || font?.alcada || 1;
    } else if (f.tipus === "video" || f.tipus === "fotograma") {
      font = this.gestor.deClip(capa.clipId);
      const r = this.recursos.get(f.recursId);
      w = r?.amplada || font?.amplada || 1;
      h = r?.alcada || font?.alcada || 1;
    }
    const pintable = font?.pintable;
    if (!font || !pintable) return null;
    return { font: pintable, versio: font.versio, dinamica: font.tipus === "video" && font.enMarxa, w, h };
  };

  /** v3 (C4, P3): escena d'una seqüència niada (vista expandida, memoritzada per edició) */
  private escenaSequencia(id: string, t: number): Escena | null {
    const e = this.e;
    if (!e || !trobaSequencia(e, id)) return null;
    let v = this.vistesSeq.get(id);
    if (!v) {
      v = expandeixEdicio(vistaSequencia(e, id), { ambit: "previsualitzacio", recursos: this.recursos });
      this.vistesSeq.set(id, v);
    }
    return avaluaEscena(v, Math.max(0, t), this.format, this.recursos);
  }

  private fotogramaRaf = () => {
    this.raf = 0;
    if (this.destruit || !this.e) return;
    const { t, salt, acabat } = this.rellotge.tic();
    const reproduint = this.rellotge.enMarxa;
    if (acabat) {
      this.audio.silencia();
      for (const f of this.gestor.fonts()) f.font.pause();
      this.canviaEstat({ reproduint: false });
    }
    const em = this.eMitjans ?? this.e;
    this.gestor.actualitza(em, t);
    const fonts = this.gestor.fonts();
    const sinc = this.sincro.sincronitza(em, fonts, this.recursos, t, reproduint, this.rellotge.rate, salt);
    this.canviaEstat({ simplificat: sinc.simplificat, esperant: sinc.esperant });
    if (reproduint || this.brut || sinc.esperant) {
      const escena = avaluaEscena(this.e, t, this.format, this.recursos, { marca: this.marca });
      this.ultimaEscena = escena;
      this.fotograma++;
      try {
        if (this.compositor) this.compositor.pinta(escena, this.fontCapa, { fotograma: Math.round(t * (this.e.fps || 30)), prova: this.prova });
        else this.reserva?.pinta(escena, this.fontCapa);
      } catch (err) {
        // Un shader que no compila no ha de tombar l'editor: es passa a la reserva 2D
        console.error(err);
        if (this.compositor && this.canvas) {
          this.compositor = null;
        }
      }
      this.audio.actualitza(em, fonts, reproduint ? avaluaAudio(em, t, this.recursos) : [], reproduint);
      for (const f of Array.from(this.oients)) f(t, escena);
      this.brut = false;
    }
    if (reproduint || sinc.esperant) this.raf = window.requestAnimationFrame(this.fotogramaRaf);
  };

  /** Miniatura d'un efecte o d'una transició sobre el fotograma actual (galeria) */
  miniatura(desti: HTMLCanvasElement, quin: { efecte: string; params: Record<string, ValorParam> } | { transicio: string; p: number }): boolean {
    if (!this.compositor || !this.ultimaEscena) return false;
    const escala = desti.width / this.ultimaEscena.w;
    return this.compositor.miniatura(desti, quin, escala);
  }

  destrueix(): void {
    this.destruit = true;
    if (this.raf) window.cancelAnimationFrame(this.raf);
    document.removeEventListener("visibilitychange", this.onVisibilitat);
    this.gestor.allibera();
    this.compositor?.destrueix();
    this.audio.destrueix();
    this.oients.clear();
    this.oientsEstat.clear();
  }
}
