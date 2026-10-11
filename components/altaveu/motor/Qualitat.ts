/**
 * Escalat adaptatiu de la qualitat de la previsualització (docs/altaveu/rendiment.md).
 *
 * Pensat per a gràfiques integrades: mentre es reprodueix, es mesura l'interval
 * entre fotogrames (rAF). Si se'n perden massa, es baixa un nivell (menys
 * resolució del llenç; als nivells alts, també es desactiven els efectes cars,
 * com el mode rendiment F13); si va sobrat una estona, es torna a pujar.
 * En dispositius febles (pocs nuclis, poca memòria) es comença un nivell avall.
 *
 * Pur (sense DOM): el Reproductor l'alimenta i el Visor n'aplica l'escala.
 */

export interface NivellQualitat {
  /** factor sobre la resolució del llenç (mida × dpr) */
  escala: number;
  /** desactiva els efectes cars a la previsualització (expansor «rendiment») */
  simplifica: boolean;
}

export const NIVELLS_QUALITAT: NivellQualitat[] = [
  { escala: 1, simplifica: false },
  { escala: 0.8, simplifica: false },
  { escala: 0.65, simplifica: true },
  { escala: 0.5, simplifica: true },
];

/** Píxels màxims del llenç de previsualització (≈ 1080p; 0,9 MP en dispositius febles) */
export const MAX_PIXELS_LLENC = 1920 * 1080;
export const MAX_PIXELS_LLENC_FEBLE = 1280 * 720;

export interface InfoDispositiu {
  nuclis?: number;
  memoriaGb?: number;
  mobil?: boolean;
}

/** Dispositiu feble: ≤ 4 nuclis i ≤ 4 GB (o mòbil amb ≤ 4 GB) */
export function esDispositiuFeble(d: InfoDispositiu): boolean {
  const nuclis = d.nuclis ?? 8;
  const mem = d.memoriaGb ?? 8;
  return (nuclis <= 4 && mem <= 4) || (!!d.mobil && mem <= 4) || nuclis <= 2;
}

export function infoDispositiu(): InfoDispositiu {
  if (typeof navigator === "undefined") return {};
  const n = navigator as Navigator & { deviceMemory?: number };
  return { nuclis: n.hardwareConcurrency, memoriaGb: n.deviceMemory, mobil: /Mobi|Android|iPhone|iPad/i.test(n.userAgent ?? "") };
}

/** Finestra de mesura (fotogrames) i llindars */
const FINESTRA = 45;
const TARD = 1.6; // un fotograma és «tard» si triga > 1,6 × l'interval de refresc
const BAIXA_SI = 0.25; // > 25 % de fotogrames tard a la finestra → baixa
const PUJA_SI = 0.04; // < 4 % durant PUJA_FINESTRES finestres seguides → puja
const PUJA_FINESTRES = 4;
const ESPERA_MS = 1500; // temps mínim entre canvis

export class ControlQualitat {
  nivell: number;
  private minNivell: number;
  private refresc = 1000 / 60;
  private tard = 0;
  private n = 0;
  private bones = 0;
  private ultimCanvi = -Infinity;
  private oients = new Set<(n: NivellQualitat) => void>();

  constructor(op: { feble?: boolean } = {}) {
    // En un dispositiu feble es comença un nivell avall (es pot tornar a pujar si va sobrat)
    this.nivell = op.feble ? 1 : 0;
    this.minNivell = 0;
  }

  get actual(): NivellQualitat {
    return NIVELLS_QUALITAT[this.nivell];
  }

  subscriu(f: (n: NivellQualitat) => void): () => void {
    this.oients.add(f);
    return () => this.oients.delete(f);
  }

  /**
   * Registra l'interval (ms) d'un fotograma de reproducció. `ara` = temps
   * (ms) per a la histèresi. Retorna true si ha canviat el nivell.
   */
  registra(intervalMs: number, ara: number): boolean {
    if (!(intervalMs > 0) || intervalMs > 1000) return false; // pestanya amagada, pausa…
    // Estimació de l'interval de refresc: el mínim recent (60, 120, 144 Hz). Pot pujar
    // a poc a poc però mai per sobre de 20 ms: una sobrecàrrega sostinguda a 30 fps no
    // s'ha de confondre amb una pantalla de 30 Hz
    this.refresc = Math.min(Math.min(20, Math.max(this.refresc * 1.002, 4)), Math.max(4, intervalMs));
    if (intervalMs > this.refresc * TARD) this.tard++;
    this.n++;
    if (this.n < FINESTRA) return false;
    const proporcio = this.tard / this.n;
    this.n = 0;
    this.tard = 0;
    if (ara - this.ultimCanvi < ESPERA_MS) return false;
    if (proporcio > BAIXA_SI && this.nivell < NIVELLS_QUALITAT.length - 1) {
      this.bones = 0;
      return this.canvia(this.nivell + 1, ara);
    }
    if (proporcio < PUJA_SI) {
      if (++this.bones >= PUJA_FINESTRES && this.nivell > this.minNivell) {
        this.bones = 0;
        return this.canvia(this.nivell - 1, ara);
      }
    } else this.bones = 0;
    return false;
  }

  /** Nova mesura (p. ex. en tornar a reproduir): oblida les finestres a mitges */
  reinicia(): void {
    this.n = 0;
    this.tard = 0;
    this.bones = 0;
  }

  private canvia(n: number, ara: number): boolean {
    if (n === this.nivell) return false;
    this.nivell = n;
    this.ultimCanvi = ara;
    const nv = this.actual;
    this.oients.forEach((f) => f(nv));
    return true;
  }
}
