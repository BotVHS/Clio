/**
 * Gestor de mitjans de la previsualització (docs/altaveu/v2-pla.md §10.1-10.2).
 *
 *   - Un element `<video>`/`<audio>` per CLIP de mitjà actiu o que comença
 *     d'aquí a ≤ 3 s (el clip següent de la principal ja és en pausa i
 *     posicionat: canvi sense salt). Màxim 6 a escriptori i 3 a mòbil.
 *   - Imatges i fotogrames: una font per recurs (compartida).
 *   - Adhesius emoji: PNG de public/altaveu/adhesius o, si no hi és, l'emoji
 *     dibuixat en un canvas.
 *   - S'alliberen els elements fora de ±10 s del capçal.
 *
 * Fonts sintètiques (`sintetic:…`): canvas animats per al mode de
 * desenvolupament (`?mock=1`) i les captures, sense fitxers.
 */

import { codiEmoji } from "@/lib/altaveu/cataleg";
import type { Clip, Edicio } from "@/lib/altaveu/edicio";
import { fiClip } from "@/lib/altaveu/temps";
import { FontWebCodecs } from "./FontWebCodecs";

export type TipusFont = "video" | "audio" | "imatge";

/** Una font de mitjà que el compositor pot pintar i el sincronitzador pot moure */
export interface FontMedia {
  readonly tipus: TipusFont;
  /** element pintable (null si encara no hi ha fotograma) */
  readonly pintable: TexImageSource | null;
  /** element amb àudio (per a WebAudio) */
  readonly media: HTMLMediaElement | null;
  /** temps del fitxer (s) */
  readonly temps: number;
  readonly enMarxa: boolean;
  /** hi ha fotograma decodificat per pintar */
  readonly llest: boolean;
  readonly error: boolean;
  /** identificador estable per a la caché de textures (canvia quan canvia el fotograma) */
  readonly versio: number;
  /**
   * Rendiment: `versio` canvia a CADA fotograma nou també mentre es reprodueix
   * (requestVideoFrameCallback): el compositor només puja la textura quan cal,
   * no a cada refresc de pantalla (un vídeo de 25 fps en una pantalla de 60 Hz).
   */
  readonly perQuadre?: boolean;
  /** l'element està buscant (seek en curs): no se n'ha d'encuar un altre mentre es reprodueix */
  readonly cercant?: boolean;
  /** durada (s) de l'últim seek: el sincronitzador hi apunta una mica endavant per no perseguir el capçal */
  readonly latenciaSeek?: number;
  amplada: number;
  alcada: number;
  seek(t: number): void;
  play(rate: number): void;
  pause(): void;
  setRate(rate: number): void;
  allibera(): void;
}

/**
 * Resol l'URL d'un recurs per a un tipus de font (proxy, àudio, imatge).
 * `qualitat` «alta»: el fitxer de més resolució disponible (font o proxy gran)
 * per al fotograma en pausa (docs/altaveu/rendiment.md, «Qualitat»).
 */
export type ResolUrl = (recursId: string, tipus: TipusFont, qualitat?: "reproduccio" | "alta") => string | null;

/** Avisos d'àudio dels elements (MotorAudio): bloqueig d'autoplay i alliberament */
export interface OientsAudioElement {
  /** el navegador ha refusat `play()` amb so (NotAllowedError): l'element s'ha silenciat per poder continuar */
  bloquejat?: (el: HTMLMediaElement) => void;
  /** l'element s'ha alliberat (cal desconnectar-ne el MediaElementSource) */
  alliberat?: (el: HTMLMediaElement) => void;
}

// ─── Fonts reals ──────────────────────────────────────────────────────────────

type VideoAmbRvfc = HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number; cancelVideoFrameCallback?: (id: number) => void };

class FontElement implements FontMedia {
  readonly media: HTMLMediaElement;
  error = false;
  versio = 0;
  amplada = 0;
  alcada = 0;
  private teFotograma = false;
  private objectiu = 0;
  private rvfc = 0;
  private ultimQuadre = -1e9;
  private seekPendent = false;
  private iniciSeek = 0;
  latenciaSeek = 0;

  constructor(
    readonly tipus: "video" | "audio",
    url: string,
    private avisa: () => void,
    private oients: OientsAudioElement = {},
    /** sense so (p. ex. el fotograma d'alta qualitat en pausa) */
    readonly mut = false,
  ) {
    const el = document.createElement(tipus);
    el.crossOrigin = "use-credentials";
    el.preload = "auto";
    // Àudio: estat net (un element mai no hereta silenci, volum ni velocitat d'un altre ús)
    el.muted = mut;
    el.defaultMuted = mut;
    el.volume = 1;
    el.playbackRate = 1;
    el.defaultPlaybackRate = 1;
    if (el instanceof HTMLVideoElement) {
      el.playsInline = true;
      el.disablePictureInPicture = true;
    }
    (el as HTMLMediaElement & { preservesPitch?: boolean }).preservesPitch = true;
    el.src = url;
    el.addEventListener("loadeddata", () => {
      this.teFotograma = true;
      if (el instanceof HTMLVideoElement) {
        this.amplada = el.videoWidth;
        this.alcada = el.videoHeight;
      }
      this.versio++;
      this.avisa();
    });
    el.addEventListener("seeked", () => {
      this.versio++;
      if (this.iniciSeek) this.latenciaSeek = Math.min(1, (performance.now() - this.iniciSeek) / 1000);
      this.iniciSeek = 0;
      // Scrub: mentre un seek estava en curs se n'ha demanat un altre; ara s'hi va (l'últim guanya)
      if (this.seekPendent) {
        this.seekPendent = false;
        if (Math.abs(this.media.currentTime - this.objectiu) > 0.001) this.media.currentTime = this.objectiu;
      }
      this.avisa();
    });
    el.addEventListener("error", () => {
      this.error = true;
      this.avisa();
    });
    // Fotogrames nous mentre es reprodueix (si el navegador ho permet)
    const v = el as VideoAmbRvfc;
    if (tipus === "video" && typeof v.requestVideoFrameCallback === "function") {
      const quadre = () => {
        this.versio++;
        this.ultimQuadre = performance.now();
        this.rvfc = !v.paused ? v.requestVideoFrameCallback!(quadre) : 0;
      };
      el.addEventListener("play", () => {
        if (!this.rvfc) this.rvfc = v.requestVideoFrameCallback!(quadre);
      });
    }
    this.media = el;
  }

  /** rVFC lliura fotogrames (si s'atura, el compositor torna a pujar a cada refresc) */
  get perQuadre(): boolean {
    return performance.now() - this.ultimQuadre < 120;
  }

  get pintable(): TexImageSource | null {
    return this.tipus === "video" && this.teFotograma && this.media.readyState >= 2 ? (this.media as HTMLVideoElement) : null;
  }
  get temps(): number {
    return this.media.currentTime;
  }
  get enMarxa(): boolean {
    return !this.media.paused;
  }
  get llest(): boolean {
    return this.media.readyState >= 2 && !this.media.seeking;
  }
  get cercant(): boolean {
    return this.media.seeking;
  }
  seek(t: number): void {
    this.objectiu = Math.max(0, t);
    // Rendiment (scrub): no s'encua un seek nou mentre el descodificador encara busca
    // l'anterior; en acabar («seeked») es va directament a l'últim objectiu
    if (this.media.seeking) {
      this.seekPendent = true;
      return;
    }
    if (Math.abs(this.media.currentTime - this.objectiu) > 0.001) {
      this.iniciSeek = performance.now();
      this.media.currentTime = this.objectiu;
    }
  }
  play(rate: number): void {
    this.setRate(rate);
    if (!this.media.paused) return;
    const el = this.media;
    el.play().catch((err: unknown) => {
      // Política d'autoplay: sense gest de l'usuari el navegador no deixa reproduir amb so.
      // Es continua en silenci (la imatge no es queda a salts) i el MotorAudio ho avisa
      // («Toca per activar el so»); en el gest següent es desmuta.
      if ((err as { name?: string } | null)?.name !== "NotAllowedError" || el.muted) return;
      el.muted = true;
      this.oients.bloquejat?.(el);
      el.play().catch(() => undefined);
    });
  }
  pause(): void {
    if (!this.media.paused) this.media.pause();
  }
  setRate(rate: number): void {
    const r = Math.min(16, Math.max(0.0625, rate));
    if (Math.abs(this.media.playbackRate - r) > 0.001) this.media.playbackRate = r;
  }
  allibera(): void {
    const v = this.media as VideoAmbRvfc;
    if (this.rvfc && v.cancelVideoFrameCallback) v.cancelVideoFrameCallback(this.rvfc);
    this.rvfc = 0;
    this.media.pause();
    this.oients.alliberat?.(this.media);
    this.media.removeAttribute("src");
    this.media.load();
  }
}

class FontImatge implements FontMedia {
  readonly tipus = "imatge" as const;
  readonly media = null;
  error = false;
  versio = 0;
  amplada = 0;
  alcada = 0;
  private img: HTMLImageElement | null = null;
  constructor(url: string, avisa: () => void) {
    const img = new Image();
    img.crossOrigin = "use-credentials";
    img.decoding = "async";
    img.onload = () => {
      this.img = img;
      this.amplada = img.naturalWidth;
      this.alcada = img.naturalHeight;
      this.versio++;
      avisa();
    };
    img.onerror = () => {
      this.error = true;
      avisa();
    };
    img.src = url;
  }
  get pintable() {
    return this.img;
  }
  get temps() {
    return 0;
  }
  get enMarxa() {
    return false;
  }
  get llest() {
    return !!this.img;
  }
  seek() {}
  play() {}
  pause() {}
  setRate() {}
  allibera() {
    this.img = null;
  }
}

// ─── Fonts sintètiques (desenvolupament i captures) ───────────────────────────

function hashText(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Canvas que simula un vídeo d'un ple (o una imatge): fons de sala, escó i un
 * orador estilitzat que es mou lleugerament, amb el codi de temps a la
 * cantonada. `sintetic:<tipus>:<id>:<w>x<h>[:<etiqueta>]`
 */
export class FontSintetica implements FontMedia {
  readonly media = null;
  /** `versio` canvia amb cada fotograma pintat (25 fps) */
  readonly perQuadre = true;
  error = false;
  versio = 0;
  amplada: number;
  alcada: number;
  private canvas: HTMLCanvasElement;
  private t = 0;
  private rate = 1;
  private inici: number | null = null;
  private pintat = -1;
  private llavor: number;
  private etiqueta: string;
  readonly tipus: TipusFont;

  constructor(spec: string) {
    const [, tipus, id, mida, ...resta] = spec.split(":");
    const [w, h] = (mida ?? "1280x720").split("x").map((x) => parseInt(x, 10) || 640);
    this.tipus = tipus === "imatge" ? "imatge" : "video";
    this.etiqueta = decodeURIComponent(resta.join(":") || id || "");
    this.llavor = hashText(id ?? "x");
    // Previsualització: mida reduïda (proxy) mantenint la proporció
    const k = Math.min(1, 640 / Math.max(w, h));
    this.amplada = w;
    this.alcada = h;
    this.canvas = document.createElement("canvas");
    this.canvas.width = Math.round(w * k);
    this.canvas.height = Math.round(h * k);
    this.dibuixa();
  }

  get pintable() {
    this.dibuixa();
    return this.canvas;
  }
  get temps() {
    if (this.inici != null) return this.t + ((performance.now() - this.inici) / 1000) * this.rate;
    return this.t;
  }
  get enMarxa() {
    return this.inici != null;
  }
  get llest() {
    return true;
  }
  seek(t: number) {
    this.t = Math.max(0, t);
    if (this.inici != null) this.inici = performance.now();
  }
  play(rate: number) {
    this.rate = rate;
    if (this.inici == null) this.inici = performance.now();
  }
  pause() {
    if (this.inici == null) return;
    this.t = this.temps;
    this.inici = null;
  }
  setRate(rate: number) {
    if (this.inici != null) {
      this.t = this.temps;
      this.inici = performance.now();
    }
    this.rate = rate;
  }
  allibera() {}

  private dibuixa() {
    const tt = this.tipus === "imatge" ? 0 : Math.round(this.temps * 25) / 25;
    if (tt === this.pintat) return;
    this.pintat = tt;
    this.versio++;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const hue = this.llavor % 360;
    if (this.tipus === "imatge") {
      this.dibuixaImatge(ctx, W, H, hue);
      return;
    }
    // Sala: paret, fusta i escó
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `hsl(${hue}, 18%, 30%)`);
    g.addColorStop(0.62, `hsl(${hue}, 14%, 22%)`);
    g.addColorStop(0.62, `hsl(28, 30%, 26%)`);
    g.addColorStop(1, `hsl(28, 32%, 16%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Panells de la paret
    ctx.fillStyle = `hsla(${hue}, 20%, 40%, 0.18)`;
    for (let i = 0; i < 6; i++) ctx.fillRect((i * W) / 6 + W * 0.01, H * 0.06, W / 6 - W * 0.02, H * 0.46);
    // Bandera
    const bx = W * 0.12;
    ctx.fillStyle = "#E8C547";
    ctx.fillRect(bx, H * 0.1, W * 0.06, H * 0.3);
    ctx.fillStyle = "#B8322B";
    for (let i = 0; i < 4; i++) ctx.fillRect(bx, H * 0.1 + (i * 2 + 1) * (H * 0.3) / 9, W * 0.06, (H * 0.3) / 9);
    // Orador
    const cx = W * (0.5 + ((this.llavor >> 8) % 20) / 200 - 0.05);
    const bob = Math.sin(this.temps * 2.1 + (this.llavor % 7)) * H * 0.006;
    const gest = Math.sin(this.temps * 3.3) * W * 0.004;
    ctx.fillStyle = `hsl(${(hue + 180) % 360}, 35%, 38%)`;
    ctx.beginPath();
    ctx.ellipse(cx + gest, H * 0.66, W * 0.12, H * 0.2, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#E3B999";
    ctx.beginPath();
    ctx.ellipse(cx, H * 0.4 + bob, W * 0.045, H * 0.085, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `hsl(${(this.llavor >> 4) % 40}, 30%, 18%)`;
    ctx.beginPath();
    ctx.ellipse(cx, H * 0.34 + bob, W * 0.047, H * 0.04, 0, Math.PI, 0);
    ctx.fill();
    // Escó i micròfon
    ctx.fillStyle = "hsl(28, 28%, 20%)";
    ctx.fillRect(W * 0.18, H * 0.66, W * 0.64, H * 0.34);
    ctx.fillStyle = "hsl(28, 25%, 30%)";
    ctx.fillRect(W * 0.18, H * 0.66, W * 0.64, H * 0.02);
    ctx.fillStyle = "#111";
    ctx.fillRect(cx - W * 0.003, H * 0.5, W * 0.006, H * 0.17);
    ctx.fillRect(cx - W * 0.012, H * 0.49, W * 0.024, H * 0.025);
    // Codi de temps (com un testsrc, però discret)
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(W - W * 0.2, H - H * 0.075, W * 0.19, H * 0.06);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = `${Math.round(H * 0.035)}px ui-monospace, monospace`;
    ctx.textBaseline = "middle";
    const s = this.temps;
    ctx.fillText(`${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`, W - W * 0.19, H - H * 0.045);
  }

  private dibuixaImatge(ctx: CanvasRenderingContext2D, W: number, H: number, hue: number) {
    if (/logo/i.test(this.etiqueta)) {
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      const r = H * 0.18;
      ctx.beginPath();
      ctx.roundRect(W * 0.04, H * 0.12, W * 0.92, H * 0.76, r);
      ctx.fill();
      ctx.fillStyle = "#0f4c81";
      ctx.font = `800 ${Math.round(H * 0.42)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.etiqueta.replace(/logo/i, "").trim() || "CLIO", W / 2, H / 2 + H * 0.02);
      return;
    }
    // Retall de premsa: paper, titular i text
    ctx.fillStyle = "#F4F1EA";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#1A1A1A";
    ctx.fillRect(W * 0.06, H * 0.08, W * 0.88, H * 0.012);
    ctx.font = `700 ${Math.round(H * 0.075)}px Georgia, serif`;
    ctx.textBaseline = "top";
    ctx.fillText(this.etiqueta || "El ple aprova el pressupost", W * 0.06, H * 0.13, W * 0.88);
    ctx.fillStyle = `hsl(${hue}, 25%, 55%)`;
    ctx.fillRect(W * 0.06, H * 0.3, W * 0.42, H * 0.6);
    ctx.fillStyle = "#6B6B6B";
    for (let i = 0; i < 12; i++) ctx.fillRect(W * 0.52, H * 0.3 + i * H * 0.05, W * (i % 4 === 3 ? 0.26 : 0.42), H * 0.018);
  }
}

// ─── Adhesius ─────────────────────────────────────────────────────────────────

class FontEmoji implements FontMedia {
  readonly tipus = "imatge" as const;
  readonly media = null;
  error = false;
  versio = 1;
  amplada = 160;
  alcada = 160;
  private font: HTMLCanvasElement | HTMLImageElement;
  constructor(emoji: string, avisa: () => void) {
    const cv = document.createElement("canvas");
    cv.width = 160;
    cv.height = 160;
    const ctx = cv.getContext("2d");
    if (ctx) {
      ctx.font = "128px 'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(emoji, 80, 88);
    }
    this.font = cv;
    // PNG de Twemoji (mateix fitxer que el render) si existeix
    const img = new Image();
    img.onload = () => {
      this.font = img;
      this.versio++;
      avisa();
    };
    img.src = `/altaveu/adhesius/${codiEmoji(emoji)}.png`;
  }
  get pintable() {
    return this.font;
  }
  get temps() {
    return 0;
  }
  get enMarxa() {
    return false;
  }
  get llest() {
    return true;
  }
  seek() {}
  play() {}
  pause() {}
  setRate() {}
  allibera() {}
}

// ─── Gestor ───────────────────────────────────────────────────────────────────

export interface OpcionsGestor {
  resolUrl: ResolUrl;
  mobil: boolean;
  /** cridat quan una font té un fotograma nou o un error (per repintar) */
  avisa: () => void;
  /** avisos d'àudio dels elements (MotorAudio) */
  audio?: OientsAudioElement;
}

const PRECARREGA = 3;
const ALLIBERA = 10;

/** Índex id → clip d'una edició (memòria cau per referència: abans es refeia a cada fotograma) */
const mapes = new WeakMap<Edicio, Map<string, Clip>>();
export function mapaClips(e: Edicio): Map<string, Clip> {
  let m = mapes.get(e);
  if (!m) {
    m = new Map();
    for (const p of e.pistes) for (const c of p.clips as Clip[]) m.set(c.id, c);
    mapes.set(e, m);
  }
  return m;
}

export class GestorMedia {
  private perClip = new Map<string, { font: FontMedia; recursId: string }>();
  private imatges = new Map<string, FontMedia>();
  private emojis = new Map<string, FontMedia>();
  /** Fotograma d'alta qualitat en pausa: un `<video>` mut amb el fitxer gran, per clip */
  private altes = new Map<string, { font: FontMedia; recursId: string }>();
  private max: number;

  constructor(private op: OpcionsGestor) {
    this.max = op.mobil ? 3 : 6;
  }

  private nova(recursId: string, tipus: TipusFont): FontMedia | null {
    const url = this.op.resolUrl(recursId, tipus);
    if (!url) return null;
    if (url.startsWith("sintetic:")) return new FontSintetica(url);
    if (tipus === "imatge") return new FontImatge(url, this.op.avisa);
    // v3 (F2, P6): scrub exacte i reproducció enrere amb WebCodecs (escriptori; si no n'hi ha, el <video>)
    if (tipus === "video" && !this.op.mobil && FontWebCodecs.suportat()) return new FontWebCodecs(new FontElement(tipus, url, this.op.avisa, this.op.audio), url, this.op.avisa);
    return new FontElement(tipus, url, this.op.avisa, this.op.audio);
  }

  /**
   * Font d'ALTA QUALITAT d'un clip de vídeo per al fotograma en pausa (fitxer de
   * font o proxy gran; sense so, fora del sincronitzador i de l'àudio). Null si
   * no n'hi ha cap de millor que la de reproducció. Màxim 2 (1 a mòbil).
   */
  alta(clipId: string, recursId: string): FontMedia | null {
    const ja = this.altes.get(clipId);
    if (ja && ja.recursId === recursId) return ja.font;
    const url = this.op.resolUrl(recursId, "video", "alta");
    if (!url || url.startsWith("sintetic:") || url === this.op.resolUrl(recursId, "video", "reproduccio")) return null;
    ja?.font.allibera();
    const max = this.op.mobil ? 1 : 2;
    while (this.altes.size >= max) {
      const [id, v] = this.altes.entries().next().value as [string, { font: FontMedia }];
      v.font.allibera();
      this.altes.delete(id);
    }
    const f = new FontElement("video", url, this.op.avisa, {}, true);
    this.altes.set(clipId, { font: f, recursId });
    return f;
  }

  /** Torna a crear totes les fonts de clip (p. ex. ha canviat la tria de proxy per la qualitat) */
  recarrega(): void {
    this.alliberaAltes();
    for (const v of Array.from(this.perClip.values())) v.font.allibera();
    this.perClip.clear();
    this.op.avisa();
  }

  /** Recrea la font que fa servir aquest element (p. ex. connectat a un AudioContext tancat) */
  recrea(el: HTMLMediaElement): void {
    for (const [id, v] of Array.from(this.perClip.entries()))
      if (v.font.media === el) {
        v.font.allibera();
        this.perClip.delete(id);
        this.op.avisa();
      }
  }

  /** Allibera les fonts d'alta qualitat (en reproduir: no cal descodificar dos fitxers) */
  alliberaAltes(): void {
    for (const v of Array.from(this.altes.values())) v.font.allibera();
    this.altes.clear();
  }

  /** Font d'un clip de vídeo o àudio (si està carregada) */
  deClip(clipId: string): FontMedia | null {
    return this.perClip.get(clipId)?.font ?? null;
  }

  /** Font d'una imatge (o d'un fotograma congelat: es reaprofita el vídeo) */
  imatge(recursId: string): FontMedia | null {
    let f = this.imatges.get(recursId);
    if (!f) {
      const nova = this.nova(recursId, "imatge");
      if (!nova) return null;
      f = nova;
      this.imatges.set(recursId, f);
    }
    return f;
  }

  emoji(e: string): FontMedia {
    let f = this.emojis.get(e);
    if (!f) {
      f = new FontEmoji(e, this.op.avisa);
      this.emojis.set(e, f);
    }
    return f;
  }

  /** Fonts de clip vives (per al sincronitzador i l'àudio) */
  fonts(): Array<{ clipId: string; recursId: string; font: FontMedia }> {
    return Array.from(this.perClip.entries()).map(([clipId, v]) => ({ clipId, ...v }));
  }

  /**
   * Crea les fonts dels clips actius i dels que comencen aviat i allibera les
   * llunyanes. Els clips de fotograma congelat fan servir un vídeo propi en pausa.
   */
  actualitza(e: Edicio, t: number): void {
    const necessaris: Array<{ clip: Clip; recursId: string; tipus: "video" | "audio"; prioritat: number }> = [];
    for (const p of e.pistes) {
      if (p.oculta && p.tipus !== "audio") continue;
      for (const c of p.clips as Clip[]) {
        if (c.tipus !== "video" && c.tipus !== "audio" && c.tipus !== "fotograma") continue;
        if (!c.recursId) continue;
        const fi = fiClip(c);
        const actiu = t >= c.inici && t < fi;
        const aviat = c.inici > t && c.inici - t <= PRECARREGA;
        if (!actiu && !aviat) continue;
        necessaris.push({ clip: c, recursId: c.recursId, tipus: c.tipus === "audio" ? "audio" : "video", prioritat: actiu ? 0 : c.inici - t });
      }
    }
    necessaris.sort((a, b) => a.prioritat - b.prioritat);
    const vius = new Set<string>();
    let videos = 0;
    for (const n of necessaris) {
      if (n.tipus === "video") {
        if (videos >= this.max) continue;
        videos++;
      }
      vius.add(n.clip.id);
      const ja = this.perClip.get(n.clip.id);
      if (ja && ja.recursId === n.recursId) continue;
      ja?.font.allibera();
      const f = this.nova(n.recursId, n.tipus);
      if (f) this.perClip.set(n.clip.id, { font: f, recursId: n.recursId });
    }
    // Allibera les que ja no calen (fora de ±10 s o eliminades)
    const clips = mapaClips(e);
    for (const [id, v] of Array.from(this.perClip.entries())) {
      if (vius.has(id)) continue;
      const c = clips.get(id);
      const lluny = !c || t < c.inici - ALLIBERA || t > fiClip(c) + ALLIBERA || !("recursId" in c) || c.recursId !== v.recursId;
      if (lluny || this.perClip.size > this.max + 2) {
        v.font.allibera();
        this.perClip.delete(id);
      } else v.font.pause();
    }
  }

  allibera(): void {
    this.alliberaAltes();
    for (const v of Array.from(this.perClip.values())) v.font.allibera();
    for (const f of Array.from(this.imatges.values())) f.allibera();
    this.perClip.clear();
    this.imatges.clear();
    this.emojis.clear();
  }
}
