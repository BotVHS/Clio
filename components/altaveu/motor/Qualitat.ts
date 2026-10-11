/**
 * Qualitat de la previsualització (docs/altaveu/rendiment.md, «Qualitat»).
 *
 * Modes (selector del visor, desat a les preferències):
 *   - Auto: es comença a la MÀXIMA qualitat i només es baixa si es perden
 *     fotogrames DE VERITAT mentre es reprodueix (no compten les pauses, els
 *     seeks, l'scrub, els moments d'espera de dades ni la pestanya amagada);
 *     quan torna a anar sobrat, es torna a pujar. Els efectes cars (mode
 *     rendiment automàtic) només es desactiven a l'últim nivell, és a dir, en
 *     una màquina que realment no pot.
 *   - Completa / Mitja / Baixa: escala fixa (sense adaptació).
 *
 * Pur (sense DOM): el Reproductor l'alimenta i el Visor n'aplica l'escala.
 */

export interface NivellQualitat {
  /** factor sobre la resolució del llenç (mida visible × dpr) */
  escala: number;
  /** desactiva els efectes cars a la previsualització (expansor «rendiment») */
  simplifica: boolean;
}

export type ModeQualitat = "auto" | "completa" | "mitja" | "baixa";

export const MODES_QUALITAT: Array<{ id: ModeQualitat; nom: string; descripcio: string }> = [
  { id: "auto", nom: "Auto", descripcio: "Màxima qualitat; baixa només si es perden fotogrames" },
  { id: "completa", nom: "Completa", descripcio: "Resolució completa i fitxer original en pausa" },
  { id: "mitja", nom: "Mitja", descripcio: "Llenç a 3/4 i proxy de 540p" },
  { id: "baixa", nom: "Baixa", descripcio: "Llenç a 1/2, proxy de 360p i sense efectes cars" },
];

/** Nivells del mode Auto (0 = màxim) */
export const NIVELLS_QUALITAT: NivellQualitat[] = [
  { escala: 1, simplifica: false },
  { escala: 0.85, simplifica: false },
  { escala: 0.7, simplifica: false },
  { escala: 0.55, simplifica: true },
];

export const NIVELL_MODE: Record<Exclude<ModeQualitat, "auto">, NivellQualitat> = {
  completa: { escala: 1, simplifica: false },
  mitja: { escala: 0.75, simplifica: false },
  baixa: { escala: 0.5, simplifica: true },
};

/** Píxels màxims del llenç de previsualització (≈ 1440p; 1080p en dispositius febles) */
export const MAX_PIXELS_LLENC = 2560 * 1440;
export const MAX_PIXELS_LLENC_FEBLE = 1920 * 1080;
/** Densitat de píxels màxima del llenç (una pantalla 3× es pinta a 2×: no es nota i costa la meitat) */
export const MAX_DPR = 2;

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

/**
 * Mida del llenç (px) per a un visor de `w`×`h` px CSS: respecta el DPR fins a
 * MAX_DPR, aplica l'escala de qualitat i limita els píxels totals.
 */
export function midaLlenc(w: number, h: number, dpr: number, escala: number, maxPixels: number): { w: number; h: number } {
  let k = Math.min(Math.max(1, dpr || 1), MAX_DPR) * escala;
  const px = w * k * h * k;
  if (px > maxPixels) k *= Math.sqrt(maxPixels / px);
  return { w: Math.max(2, Math.round(w * k)), h: Math.max(2, Math.round(h * k)) };
}

export type TipusFitxerVideo = "font" | "proxy" | "proxy-360";

/**
 * Tria del fitxer de vídeo de la previsualització (pura):
 *   - «alta» (fotograma en pausa / zoom): el de més resolució (font ≤ 1080p, si no el proxy);
 *   - reproducció: Baixa o mode rendiment → 360p; Mitja → 540p; Completa → font;
 *     Auto → font a l'escriptori (proxy 540p si el dispositiu és feble) i 540p a mòbil
 *     (abans el mòbil sempre feia servir el de 360p: es veia borrós).
 */
export function triaUrlVideo(
  url: (t: TipusFitxerVideo) => string | null,
  op: { qualitat: "reproduccio" | "alta"; mode: ModeQualitat; rendiment: boolean; mobil: boolean; feble: boolean },
): string | null {
  const ordre: TipusFitxerVideo[] =
    op.qualitat === "alta"
      ? ["font", "proxy", "proxy-360"]
      : op.mode === "baixa" || (op.rendiment && op.mode === "auto")
        ? ["proxy-360", "proxy", "font"]
        : op.mode === "mitja"
          ? ["proxy", "proxy-360", "font"]
          : op.mode === "completa"
            ? ["font", "proxy", "proxy-360"]
            : op.mobil || op.feble
              ? ["proxy", "proxy-360", "font"]
              : ["font", "proxy", "proxy-360"];
  for (const t of ordre) {
    const u = url(t);
    if (u) return u;
  }
  return null;
}

/** Finestra de mesura (fotogrames) i llindars */
const FINESTRA = 45;
const TARD = 1.5; // un fotograma és «tard» si triga > 1,5 × l'interval de refresc…
const TARD_MIN_MS = 20; // …i més de 20 ms (< 50 fps): en una pantalla de 120 Hz, un fotograma a 60 no és una pèrdua
const BAIXA_SI = 0.25; // > 25 % de fotogrames tard a la finestra → baixa
const PUJA_SI = 0.05; // < 5 % durant PUJA_FINESTRES finestres seguides → puja
const PUJA_FINESTRES = 3;
const ESPERA_MS = 1500; // temps mínim entre canvis
const ESCALFAMENT = 20; // fotogrames que no compten en començar a reproduir o després d'un salt
const MAX_INTERVAL = 250; // més: pestanya amagada, pausa, GC… (no és un fotograma perdut de reproducció)

export class ControlQualitat {
  nivell: number;
  private modeActual: ModeQualitat = "auto";
  private refresc = 1000 / 60;
  private tard = 0;
  private n = 0;
  private bones = 0;
  private escalfament = ESCALFAMENT;
  private ultimCanvi = -Infinity;
  private oients = new Set<(n: NivellQualitat) => void>();

  constructor(op: { mode?: ModeQualitat } = {}) {
    // Sempre es comença alt: només es baixa amb pèrdues mesurades
    this.nivell = 0;
    if (op.mode) this.modeActual = op.mode;
  }

  get mode(): ModeQualitat {
    return this.modeActual;
  }

  get actual(): NivellQualitat {
    return this.modeActual === "auto" ? NIVELLS_QUALITAT[this.nivell] : NIVELL_MODE[this.modeActual];
  }

  /** L'escalat automàtic ha rebaixat la qualitat (mode Auto) */
  get reduida(): boolean {
    return this.modeActual === "auto" && this.nivell > 0;
  }

  subscriu(f: (n: NivellQualitat) => void): () => void {
    this.oients.add(f);
    return () => this.oients.delete(f);
  }

  setMode(m: ModeQualitat): void {
    if (m === this.modeActual) return;
    this.modeActual = m;
    this.nivell = 0;
    this.reinicia();
    const nv = this.actual;
    this.oients.forEach((f) => f(nv));
  }

  /**
   * Registra l'interval (ms) d'un fotograma de REPRODUCCIÓ fluida. `ara` = temps
   * (ms) per a la histèresi. Retorna true si ha canviat el nivell.
   */
  registra(intervalMs: number, ara: number): boolean {
    if (this.modeActual !== "auto") return false;
    if (!(intervalMs > 0) || intervalMs > MAX_INTERVAL) return false;
    if (this.escalfament > 0) {
      this.escalfament--;
      return false;
    }
    // Estimació de l'interval de refresc: el mínim recent (60, 120, 144 Hz). Pot pujar
    // a poc a poc però mai per sobre de 20 ms: una sobrecàrrega sostinguda a 30 fps no
    // s'ha de confondre amb una pantalla de 30 Hz
    this.refresc = Math.min(Math.min(20, Math.max(this.refresc * 1.002, 4)), Math.max(4, intervalMs));
    if (intervalMs > this.refresc * TARD && intervalMs > TARD_MIN_MS) this.tard++;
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
      if (++this.bones >= PUJA_FINESTRES && this.nivell > 0) {
        this.bones = 0;
        return this.canvia(this.nivell - 1, ara);
      }
    } else this.bones = 0;
    return false;
  }

  /**
   * Nova mesura (en tornar a reproduir, després d'un seek o d'una espera de
   * dades): oblida les finestres a mitges i ignora els primers fotogrames.
   */
  reinicia(): void {
    this.n = 0;
    this.tard = 0;
    this.bones = 0;
    this.escalfament = ESCALFAMENT;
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
