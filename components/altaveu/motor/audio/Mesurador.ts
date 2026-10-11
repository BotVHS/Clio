/**
 * Altaveu v3 · P4 (D3) — mesurador de sonoritat en directe (navegador).
 *
 * AudioWorklet (worklet-mesurador.ts) amb K-weighting BS.1770 → blocs de
 * 100 ms → `AgregadorLufs` (momentani, curt termini, integrat amb porta, LRA,
 * pic de mostra i pic real). Sense AudioWorklet (navegadors antics): reserva
 * amb IIRFilterNode (mateixos coeficients) + AnalyserNode mostrejat cada 100 ms
 * (aproximada: depèn del rellotge del fil principal).
 */

import { AgregadorLufs, BLOC_S, coeficientsKWeighting, fasesSobremostreig, lufsDePotencia, type BlocMesura } from "@/lib/altaveu/audio/lufs";
import { FONT_WORKLET_MESURADOR, NOM_PROCESSADOR_MESURADOR } from "./worklet-mesurador";

export interface LecturaSonoritat {
  momentani: number;
  curt: number;
  integrat: number;
  lra: number;
  /** dBFS */
  pic: number;
  /** dBTP */
  picReal: number;
  /** pic dels últims 100 ms (dBFS) per al vúmetre */
  picAra: number;
  /** "worklet" | "reserva" */
  mode: "worklet" | "reserva";
}

const modulsCarregats = new WeakMap<BaseAudioContext, Promise<void>>();

function carregaModul(ctx: AudioContext): Promise<void> {
  let p = modulsCarregats.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([FONT_WORKLET_MESURADOR], { type: "application/javascript" }));
    p = ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    modulsCarregats.set(ctx, p);
  }
  return p;
}

export class MesuradorSonoritat {
  readonly entrada: GainNode;
  private agregat = new AgregadorLufs();
  private node: AudioWorkletNode | null = null;
  private reserva: { filtres: AudioNode[]; an: AnalyserNode; timer: number; buf: Float32Array[] } | null = null;
  private sink: GainNode;
  private picAra = 0;
  private destruit = false;
  mode: LecturaSonoritat["mode"] = "worklet";

  constructor(private readonly ctx: AudioContext) {
    this.entrada = ctx.createGain();
    // El node s'ha de connectar al destí perquè el navegador el processi (sortida muda)
    this.sink = ctx.createGain();
    this.sink.gain.value = 0;
    this.sink.connect(ctx.destination);
    if (ctx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
      carregaModul(ctx)
        .then(() => {
          if (this.destruit) return;
          const [s1, s2] = coeficientsKWeighting(ctx.sampleRate);
          this.node = new AudioWorkletNode(ctx, NOM_PROCESSADOR_MESURADOR, {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [1],
            channelCount: 2,
            channelCountMode: "explicit",
            processorOptions: { c: [s1, s2], fases: fasesSobremostreig(), mida: Math.round(ctx.sampleRate * BLOC_S) },
          });
          this.node.port.onmessage = (ev: MessageEvent<{ blocs: BlocMesura[] }>) => {
            for (const b of ev.data.blocs ?? []) this.afegeix(b);
          };
          this.entrada.connect(this.node);
          this.node.connect(this.sink);
        })
        .catch(() => this.iniciaReserva());
    } else this.iniciaReserva();
  }

  private afegeix(b: BlocMesura): void {
    this.agregat.afegeix(b);
    this.picAra = b.pic;
  }

  /** Reserva: IIR K-weighting + analitzador mostrejat cada 100 ms */
  private iniciaReserva(): void {
    if (this.destruit || this.reserva) return;
    this.mode = "reserva";
    const ctx = this.ctx;
    const [s1, s2] = coeficientsKWeighting(ctx.sampleRate);
    let filtres: AudioNode[];
    try {
      filtres = [ctx.createIIRFilter([s1.b0, s1.b1, s1.b2], [1, s1.a1, s1.a2]), ctx.createIIRFilter([s2.b0, s2.b1, s2.b2], [1, s2.a1, s2.a2])];
    } catch {
      filtres = [ctx.createGain()];
    }
    const an = ctx.createAnalyser();
    an.fftSize = 8192;
    this.entrada.connect(filtres[0]);
    for (let i = 0; i + 1 < filtres.length; i++) filtres[i].connect(filtres[i + 1]);
    filtres[filtres.length - 1].connect(an);
    an.connect(this.sink);
    const buf = [new Float32Array(an.fftSize)];
    const n = Math.min(an.fftSize, Math.round(ctx.sampleRate * BLOC_S));
    const timer = window.setInterval(() => {
      an.getFloatTimeDomainData(buf[0]);
      let s = 0;
      let pic = 0;
      for (let i = buf[0].length - n; i < buf[0].length; i++) {
        const x = buf[0][i];
        s += x * x;
        if (Math.abs(x) > pic) pic = Math.abs(x);
      }
      // L'analitzador barreja els canals a mono (mitjana): ×2 per a la suma de dos canals
      this.afegeix({ potencia: (2 * s) / n, pic, picReal: pic });
    }, BLOC_S * 1000);
    this.reserva = { filtres, an, timer, buf };
  }

  llegeix(): LecturaSonoritat {
    const p = this.agregat.pics();
    return {
      momentani: this.agregat.momentani(),
      curt: this.agregat.curt(),
      integrat: this.agregat.integrat(),
      lra: this.agregat.lra(),
      pic: p.picDb,
      picReal: p.picRealDb,
      picAra: 20 * Math.log10(Math.max(1e-6, this.picAra)),
      mode: this.mode,
    };
  }

  /** Torna a començar la integració (en reproduir des del principi) */
  reinicia(): void {
    this.agregat.reinicia();
  }

  destrueix(): void {
    this.destruit = true;
    this.node?.port.postMessage("atura");
    this.node?.disconnect();
    if (this.reserva) {
      window.clearInterval(this.reserva.timer);
      this.reserva.filtres.forEach((f) => f.disconnect());
      this.reserva.an.disconnect();
    }
    this.entrada.disconnect();
    this.sink.disconnect();
  }
}

export { lufsDePotencia };
