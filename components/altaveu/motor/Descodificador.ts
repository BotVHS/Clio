/**
 * Altaveu v3 (F2, P6) — DESCODIFICADOR EXACTE amb WebCodecs.
 *
 * Per a l'scrub fotograma a fotograma i la reproducció enrere: `<video>` fa
 * cada seek des del fotograma clau i és lent i inexacte; aquí es demultiplexa
 * el proxy (./demux-mp4.ts, rangs HTTP), es descodifica el GOP sencer amb
 * `VideoDecoder` i es guarden els fotogrames (els 2 GOP darrers: ~30 fotogrames
 * de 540p) per servir qualsevol instant al moment, també enrere.
 * Si el navegador no té WebCodecs, o el fitxer no és H.264/MP4, `suportat`
 * és fals i el GestorMedia continua amb el `<video>` de sempre.
 */

import { gopDe, llegeixMoov, llegeixRang, mostraA, type PistaVideoMp4 } from "./demux-mp4";

const MAX_GOPS = 2;
const MAX_SPAN = 12 * 1024 * 1024;

export class Descodificador {
  private pista: Promise<PistaVideoMp4 | null>;
  private dec: VideoDecoder | null = null;
  /** GOPs descodificats: primer índex → fotogrames per índex de mostra */
  private gops = new Map<number, Map<number, VideoFrame>>();
  private ordre: number[] = [];
  private cua: Promise<unknown> = Promise.resolve();
  private demanat = -1;
  private tancat = false;
  /** ha fallat: el GestorMedia torna al `<video>` */
  error = false;

  static suportat(): boolean {
    return typeof window !== "undefined" && typeof window.VideoDecoder === "function" && typeof window.EncodedVideoChunk === "function";
  }

  constructor(private url: string) {
    this.pista = llegeixMoov(url)
      .then(async (p) => {
        const s = await VideoDecoder.isConfigSupported({ codec: p.codec, description: p.description, codedWidth: p.amplada, codedHeight: p.alcada });
        if (!s.supported) throw new Error("config no admesa");
        return p;
      })
      .catch(() => {
        this.error = true;
        return null;
      });
  }

  /** Durada d'un fotograma (s) */
  async pas(): Promise<number> {
    const p = await this.pista;
    return p?.mostres[0]?.durada || 1 / 30;
  }

  /**
   * Fotograma a l'instant t del fitxer (o null si falla). El VideoFrame és del
   * descodificador: no s'ha de tancar (es tanca en sortir de la memòria cau).
   * Les peticions es serialitzen; si n'arriben de noves mentrestant, les velles
   * es descarten (només importa la darrera posició del capçal).
   */
  fotograma(t: number): Promise<{ frame: VideoFrame; t: number } | null> {
    const id = ++this.demanat;
    const r = this.cua.then(async () => {
      if (id !== this.demanat || this.tancat) return null;
      const p = await this.pista;
      if (!p) return null;
      const i = mostraA(p, t);
      if (i < 0) return null;
      const [a, b] = gopDe(p, i);
      let gop: Map<number, VideoFrame> | null | undefined = this.gops.get(a);
      if (!gop) {
        gop = await this.descodifica(p, a, b);
        if (!gop) return null;
      }
      const f = gop.get(i);
      return f ? { frame: f, t: p.mostres[i].cts } : null;
    });
    this.cua = r.catch(() => null);
    return r.catch(() => {
      this.error = true;
      return null;
    });
  }

  private configura(p: PistaVideoMp4, sortida: (f: VideoFrame) => void): VideoDecoder {
    const d = new VideoDecoder({
      output: sortida,
      error: () => {
        this.error = true;
      },
    });
    d.configure({ codec: p.codec, description: p.description, codedWidth: p.amplada, codedHeight: p.alcada, optimizeForLatency: true });
    return d;
  }

  private async descodifica(p: PistaVideoMp4, a: number, b: number): Promise<Map<number, VideoFrame> | null> {
    const ms = p.mostres.slice(a, b + 1);
    const de = Math.min(...ms.map((m) => m.offset));
    const fi = Math.max(...ms.map((m) => m.offset + m.mida));
    if (fi - de > MAX_SPAN) return null;
    const bytes = await llegeixRang(this.url, de, fi);
    // timestamp (µs) → índex de mostra
    const perTs = new Map<number, number>();
    for (let i = a; i <= b; i++) perTs.set(Math.round(p.mostres[i].cts * 1e6), i);
    const gop = new Map<number, VideoFrame>();
    this.dec?.close();
    this.dec = this.configura(p, (f) => {
      const i = perTs.get(f.timestamp);
      if (i == null || this.tancat) f.close();
      else gop.set(i, f);
    });
    try {
      for (let i = a; i <= b; i++) {
        const m = p.mostres[i];
        this.dec.decode(new EncodedVideoChunk({ type: m.clau ? "key" : "delta", timestamp: Math.round(m.cts * 1e6), duration: Math.round(m.durada * 1e6), data: bytes.subarray(m.offset - de, m.offset - de + m.mida) }));
      }
      await this.dec.flush();
    } catch (err) {
      // Error de descodificació: els VideoFrame ja rebuts retenen memòria de vídeo fins que es tanquen
      gop.forEach((f) => f.close());
      throw err;
    }
    if (this.tancat) {
      gop.forEach((f) => f.close());
      return null;
    }
    this.gops.set(a, gop);
    this.ordre.push(a);
    while (this.ordre.length > MAX_GOPS) {
      const vell = this.ordre.shift()!;
      this.gops.get(vell)?.forEach((f) => f.close());
      this.gops.delete(vell);
    }
    return gop;
  }

  allibera(): void {
    this.tancat = true;
    this.gops.forEach((g) => g.forEach((f) => f.close()));
    this.gops.clear();
    this.ordre = [];
    try {
      this.dec?.close();
    } catch {
      /* ja tancat */
    }
    this.dec = null;
  }
}
