/**
 * Altaveu v3 · P4 (D2, D3, D6) — graf de mescla de la previsualització.
 * El mateix model que el render (lib/altaveu/audio/mescla.ts):
 *
 *   guany del clip → panoràmica del clip → canal de pista (efectes, pan, vúmetre)
 *     → bus (efectes, volum, mut/solo, pan, vúmetre) → suma del màster
 *     (MotorAudio: limitador) → `tap` (vúmetre i mesurador de sonoritat)
 *
 * Els faders de pista (volum, silenci, solo de pista) ja són al guany del
 * clip (`avaluaAudio`); aquí hi ha el que la v2 no tenia. L'últim graf creat
 * és accessible per a la UI del mesclador amb `grafMesclaActiu()` (no cal
 * tocar el Reproductor).
 */

import type { Edicio, EfecteAplicat, Pista } from "@/lib/altaveu/edicio";
import { dbALin } from "@/lib/altaveu/audio/dinamica";
import { busAudible, busDePista, busPerId, type RolAudio } from "@/lib/altaveu/audio/mescla";
import type { NodeEfecteAudio } from "../audio-base";
import { nodeAudio } from "../registre";
import { MesuradorSonoritat, type LecturaSonoritat } from "./Mesurador";

interface Tira {
  id: string;
  entrada: GainNode;
  efectes: NodeEfecteAudio[];
  clauEfectes: string;
  volum: GainNode;
  pan: StereoPannerNode;
  an: AnalyserNode;
  desti: AudioNode | null;
}

interface Encaminament {
  pan: StereoPannerNode;
  desti: AudioNode | null;
}

export interface NivellCanal {
  /** dBFS */
  pic: number;
  rms: number;
}

let actiu: GrafMescla | null = null;

/** Graf de mescla de la previsualització en marxa (o null) */
export function grafMesclaActiu(): GrafMescla | null {
  return actiu;
}

function marcaActiu(g: GrafMescla | null): void {
  actiu = g;
}

export class GrafMescla {
  /** Punt on es connecta la sortida final (després del limitador) per mesurar-la */
  readonly tap: GainNode;
  private pistes = new Map<string, Tira>();
  private busos = new Map<string, Tira>();
  private clips = new WeakMap<AudioNode, Encaminament>();
  private anMaster: AnalyserNode;
  private mesurador: MesuradorSonoritat | null = null;
  private eActual: Edicio | null = null;
  private buf = new Float32Array(2048);

  constructor(
    private readonly ctx: AudioContext,
    /** suma del màster (GainNode de MotorAudio) */
    private readonly suma: AudioNode,
  ) {
    this.tap = ctx.createGain();
    this.anMaster = ctx.createAnalyser();
    this.anMaster.fftSize = 2048;
    this.tap.connect(this.anMaster);
    marcaActiu(this);
  }

  private novaTira(id: string): Tira {
    const ctx = this.ctx;
    const entrada = ctx.createGain();
    const volum = ctx.createGain();
    const pan = ctx.createStereoPanner();
    const an = ctx.createAnalyser();
    an.fftSize = 2048;
    entrada.connect(volum);
    volum.connect(pan);
    pan.connect(an);
    return { id, entrada, efectes: [], clauEfectes: "", volum, pan, an, desti: null };
  }

  private cadena(t: Tira, efectes: EfecteAplicat[] | undefined): void {
    const actius = (efectes ?? []).filter((x) => x.actiu && nodeAudio(x.efecte));
    const clau = actius.map((x) => `${x.id}:${x.efecte}`).join("|");
    if (clau !== t.clauEfectes) {
      t.entrada.disconnect();
      for (const ef of t.efectes) ef.desconnecta();
      t.efectes = actius.map((x) => nodeAudio(x.efecte)!.crea(this.ctx, x.params));
      let ant: AudioNode = t.entrada;
      for (const ef of t.efectes) {
        ant.connect(ef.entrada);
        ant = ef.sortida;
      }
      ant.connect(t.volum);
      t.clauEfectes = clau;
    } else actius.forEach((x, i) => t.efectes[i]?.actualitza(x.params));
  }

  private connectaTira(t: Tira, desti: AudioNode): void {
    if (t.desti === desti) return;
    t.pan.disconnect();
    t.pan.connect(t.an);
    t.pan.connect(desti);
    t.desti = desti;
  }

  private bus(id: string): Tira {
    let t = this.busos.get(id);
    if (!t) {
      t = this.novaTira(id);
      this.busos.set(id, t);
      this.connectaTira(t, this.suma);
    }
    return t;
  }

  /** Actualitza pistes i busos a partir de l'edició (barat si no ha canviat) */
  sincronitza(e: Edicio): void {
    if (e === this.eActual) return;
    this.eActual = e;
    const now = this.ctx.currentTime;
    // Busos: tots els que fan servir les pistes (els de rol sempre)
    const usats = new Set<string>(["veu", "musica", "efectes"]);
    for (const p of e.pistes) if (p.tipus === "audio") usats.add(busDePista(e, p, p.rol));
    for (const id of Array.from(usats)) {
      const t = this.bus(id);
      const b = busPerId(e, id);
      this.cadena(t, b?.efectes);
      t.volum.gain.setTargetAtTime(busAudible(e, id) ? dbALin(b?.volum ?? 0) : 0, now, 0.015);
      t.pan.pan.setTargetAtTime(b?.pan ?? 0, now, 0.015);
    }
    // Pistes d'àudio
    const vistes = new Set<string>();
    for (const p of e.pistes) {
      if (p.tipus !== "audio") continue;
      vistes.add(p.id);
      let t = this.pistes.get(p.id);
      if (!t) {
        t = this.novaTira(p.id);
        this.pistes.set(p.id, t);
      }
      this.cadena(t, p.efectes);
      t.pan.pan.setTargetAtTime(p.pan ?? 0, now, 0.015);
      this.connectaTira(t, this.bus(busDePista(e, p, p.rol)).entrada);
    }
    for (const [id, t] of Array.from(this.pistes.entries())) {
      if (vistes.has(id)) continue;
      t.entrada.disconnect();
      t.pan.disconnect();
      t.efectes.forEach((x) => x.desconnecta());
      this.pistes.delete(id);
    }
  }

  /** Encamina el guany d'un clip cap a la seva pista (o al bus del rol) amb la seva panoràmica */
  encamina(guany: AudioNode, pista: Pista | null, rol: RolAudio, pan: number): void {
    let r = this.clips.get(guany);
    if (!r) {
      const p = this.ctx.createStereoPanner();
      guany.disconnect();
      guany.connect(p);
      r = { pan: p, desti: null };
      this.clips.set(guany, r);
    }
    const desti = pista && pista.tipus === "audio" ? (this.pistes.get(pista.id)?.entrada ?? this.bus(pista.rol).entrada) : this.bus(rol).entrada;
    if (r.desti !== desti) {
      r.pan.disconnect();
      r.pan.connect(desti);
      r.desti = desti;
    }
    if (Math.abs(r.pan.pan.value - pan) > 1e-3) r.pan.pan.setTargetAtTime(pan, this.ctx.currentTime, 0.015);
  }

  private nivell(an: AnalyserNode): NivellCanal {
    if (this.buf.length !== an.fftSize) this.buf = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(this.buf);
    let pic = 0;
    let s = 0;
    for (let i = 0; i < this.buf.length; i++) {
      const x = this.buf[i];
      const a = x < 0 ? -x : x;
      if (a > pic) pic = a;
      s += x * x;
    }
    const db = (v: number) => 20 * Math.log10(Math.max(1e-6, v));
    return { pic: db(pic), rms: db(Math.sqrt(s / this.buf.length)) };
  }

  /** Nivells de cada pista, bus i del màster (vúmetres del mesclador) */
  nivells(): { pistes: Record<string, NivellCanal>; busos: Record<string, NivellCanal>; master: NivellCanal } {
    const pistes: Record<string, NivellCanal> = {};
    const busos: Record<string, NivellCanal> = {};
    for (const [id, t] of Array.from(this.pistes.entries())) pistes[id] = this.nivell(t.an);
    for (const [id, t] of Array.from(this.busos.entries())) busos[id] = this.nivell(t.an);
    return { pistes, busos, master: this.nivell(this.anMaster) };
  }

  /** Mesurador de sonoritat del màster (es crea la primera vegada que es demana) */
  sonoritat(): LecturaSonoritat {
    if (!this.mesurador) {
      this.mesurador = new MesuradorSonoritat(this.ctx);
      this.tap.connect(this.mesurador.entrada);
    }
    return this.mesurador.llegeix();
  }

  reiniciaSonoritat(): void {
    this.mesurador?.reinicia();
  }

  destrueix(): void {
    this.mesurador?.destrueix();
    this.mesurador = null;
    if (actiu === this) marcaActiu(null);
  }
}
