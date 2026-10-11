/**
 * Altaveu v3 (F2, P6) — font de vídeo amb SCRUB EXACTE i REPRODUCCIÓ ENRERE.
 * Embolcalla la font `<video>` del GestorMedia: mentre es reprodueix endavant
 * és el `<video>` (amb l'àudio i el ritme del navegador); en pausa, en arrossegar
 * el capçal o reproduint enrere (el Sincronitzador fa un seek per fotograma),
 * serveix el fotograma exacte descodificat amb WebCodecs (./Descodificador.ts).
 * Si el descodificador falla, es comporta exactament com el `<video>`.
 */

import { Descodificador } from "./Descodificador";
import type { FontMedia } from "./GestorMedia";

export class FontWebCodecs implements FontMedia {
  readonly tipus = "video" as const;
  private dec: Descodificador | null = null;
  private exacte = false;
  private objectiu = 0;
  private frame: { frame: VideoFrame; t: number } | null = null;
  private pasFotograma = 1 / 30;
  private v = 0;

  static suportat(): boolean {
    return Descodificador.suportat();
  }

  constructor(
    private base: FontMedia,
    private url: string,
    private avisa: () => void,
  ) {}

  private actiu(): boolean {
    if (!this.dec) {
      this.dec = new Descodificador(this.url);
      void this.dec.pas().then((p) => (this.pasFotograma = p));
    }
    return !this.dec.error;
  }

  get media() {
    return this.base.media;
  }
  get error() {
    return this.base.error;
  }
  get amplada() {
    return this.base.amplada;
  }
  set amplada(v: number) {
    this.base.amplada = v;
  }
  get alcada() {
    return this.base.alcada;
  }
  set alcada(v: number) {
    this.base.alcada = v;
  }
  get pintable(): TexImageSource | null {
    if (this.exacte && this.frame && !this.dec?.error) return this.frame.frame;
    return this.base.pintable;
  }
  get temps(): number {
    return this.exacte ? this.objectiu : this.base.temps;
  }
  get enMarxa(): boolean {
    return !this.exacte && this.base.enMarxa;
  }
  get llest(): boolean {
    if (this.exacte && !this.dec?.error) return !!this.frame && Math.abs(this.frame.t - this.objectiu) <= this.pasFotograma * 0.75;
    return this.base.llest;
  }
  get versio(): number {
    return this.exacte ? 1e9 + this.v : this.base.versio;
  }
  get perQuadre(): boolean {
    return !this.exacte && !!this.base.perQuadre;
  }
  get cercant(): boolean {
    return !this.exacte && !!this.base.cercant;
  }
  get latenciaSeek(): number {
    return this.base.latenciaSeek ?? 0;
  }

  seek(t: number): void {
    this.objectiu = Math.max(0, t);
    if (!this.exacte || !this.actiu()) {
      this.base.seek(t);
      return;
    }
    void this.dec!.fotograma(this.objectiu).then((f) => {
      if (!f || !this.exacte) {
        if (this.dec?.error) {
          // Torna al <video>
          this.exacte = false;
          this.base.seek(this.objectiu);
          this.avisa();
        }
        return;
      }
      if (this.frame?.frame === f.frame) return;
      this.frame = f;
      this.v++;
      this.avisa();
    });
  }

  play(rate: number): void {
    if (this.exacte) {
      // Endavant: el <video> reprèn des de la posició exacta
      this.exacte = false;
      this.base.seek(this.objectiu);
      this.v++;
    }
    this.base.play(rate);
  }

  pause(): void {
    this.base.pause();
    if (!this.exacte && this.actiu()) {
      this.exacte = true;
      this.objectiu = this.base.temps;
      this.frame = null;
      this.v++;
      this.seek(this.objectiu);
    }
  }

  setRate(rate: number): void {
    this.base.setRate(rate);
  }

  allibera(): void {
    this.dec?.allibera();
    this.dec = null;
    this.frame = null;
    this.base.allibera();
  }
}
