/**
 * Rellotge mestre de la previsualització (docs/altaveu/v2-pla.md §10.1).
 *
 * Base de temps: `AudioContext.currentTime` mentre es reprodueix amb àudio (així
 * vídeo i àudio comparteixen rellotge) o `performance.now()` si no n'hi ha.
 * Estats: pausa, reproducció, scrub (seek en pausa) i bucle [de, a).
 */

export type FontTemps = () => number;

const ara: FontTemps = () => (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;

export interface TicRellotge {
  t: number;
  /** hi ha hagut un salt (bucle o seek): cal resincronitzar els mitjans */
  salt: boolean;
  /** s'ha arribat al final i s'ha aturat */
  acabat: boolean;
}

export class Rellotge {
  private font: FontTemps = ara;
  private tAncora = 0;
  private realAncora = 0;
  private reproduint = false;
  private saltPendent = false;
  rate = 1;
  durada = 0;
  bucle: { de: number; a: number } | null = null;

  /** Canvia la font de temps (p. ex. a l'AudioContext) sense salt */
  setFont(f: FontTemps | null): void {
    const t = this.t();
    this.font = f ?? ara;
    this.ancora(t);
  }

  private ancora(t: number): void {
    this.tAncora = t;
    this.realAncora = this.font();
  }

  get enMarxa(): boolean {
    return this.reproduint;
  }

  t(): number {
    if (!this.reproduint) return this.tAncora;
    return this.tAncora + (this.font() - this.realAncora) * this.rate;
  }

  play(): void {
    if (this.reproduint) return;
    let t = this.tAncora;
    if (this.bucle && (t < this.bucle.de || t >= this.bucle.a)) t = this.bucle.de;
    else if (this.durada > 0 && t >= this.durada - 0.01) t = 0;
    if (t !== this.tAncora) this.saltPendent = true;
    this.ancora(t);
    this.reproduint = true;
  }

  pause(): void {
    if (!this.reproduint) return;
    this.ancora(this.t());
    this.reproduint = false;
  }

  seek(t: number): void {
    const max = this.durada > 0 ? this.durada : Infinity;
    this.ancora(Math.min(max, Math.max(0, t)));
    this.saltPendent = true;
  }

  setRate(r: number): void {
    const t = this.t();
    this.rate = r;
    this.ancora(t);
  }

  /** Avança el rellotge (un cop per fotograma): aplica bucle i final */
  tic(): TicRellotge {
    let t = this.t();
    let salt = this.saltPendent;
    let acabat = false;
    this.saltPendent = false;
    if (this.reproduint) {
      if (this.bucle && this.bucle.a > this.bucle.de && t >= this.bucle.a) {
        t = this.bucle.de + ((t - this.bucle.de) % (this.bucle.a - this.bucle.de));
        this.ancora(t);
        salt = true;
      } else if (this.durada > 0 && t >= this.durada) {
        t = this.durada;
        this.ancora(t);
        this.reproduint = false;
        acabat = true;
      } else if (t < 0) {
        t = 0;
        this.ancora(0);
        this.reproduint = false;
        acabat = true;
      }
    }
    return { t, salt, acabat };
  }
}
