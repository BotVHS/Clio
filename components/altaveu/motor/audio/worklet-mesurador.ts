/**
 * Altaveu v3 · P4 (D3) — font de l'AudioWorkletProcessor del mesurador de
 * sonoritat. És EXACTAMENT el bucle de `EstatMesura.processa`
 * (lib/altaveu/audio/lufs.ts): K-weighting en dues etapes biquad (forma
 * directa I), suma de quadrats per blocs de 100 ms, pic de mostra i pic real
 * amb interpolació ×4. Els coeficients es calculen al fil principal
 * (`coeficientsKWeighting`, `fasesSobremostreig`) i arriben per
 * `processorOptions`. El test __tests__/altaveu-p4-mesurador.test.ts executa
 * aquesta font i la compara amb la implementació pura.
 *
 * Missatges al fil principal: `{ blocs: [{ potencia, pic, picReal }, …] }`.
 */

export const NOM_PROCESSADOR_MESURADOR = "altaveu-mesurador-lufs";

export const FONT_WORKLET_MESURADOR = `
class MesuradorLufs extends AudioWorkletProcessor {
  constructor(opcions) {
    super();
    const p = opcions.processorOptions;
    this.s1 = p.c[0];
    this.s2 = p.c[1];
    this.fases = p.fases;
    this.taps = p.fases[0].length;
    this.mida = p.mida;
    this.z = [new Float64Array(6), new Float64Array(6)];
    this.h = [new Float64Array(this.taps), new Float64Array(this.taps)];
    this.pos = 0;
    this.suma = [0, 0];
    this.nc = 1;
    this.n = 0;
    this.pic = 0;
    this.picReal = 0;
    this.pendents = [];
    this.actiu = true;
    this.port.onmessage = (ev) => {
      if (ev.data === "atura") this.actiu = false;
    };
  }
  process(inputs) {
    const inp = inputs[0] || [];
    const nc = Math.min(2, inp.length);
    const n = nc ? inp[0].length : 128;
    if (nc) this.nc = nc;
    const s1 = this.s1, s2 = this.s2, F = this.fases, T = this.taps;
    for (let i = 0; i < n; i++) {
      for (let ch = 0; ch < nc; ch++) {
        const x = inp[ch][i];
        const z = this.z[ch];
        const y = s1.b0 * x + s1.b1 * z[0] + s1.b2 * z[1] - s1.a1 * z[2] - s1.a2 * z[3];
        const v = s2.b0 * y + s2.b1 * z[2] + s2.b2 * z[3] - s2.a1 * z[4] - s2.a2 * z[5];
        z[1] = z[0];
        z[0] = x;
        z[3] = z[2];
        z[2] = y;
        z[5] = z[4];
        z[4] = v;
        this.suma[ch] += v * v;
        const ax = x < 0 ? -x : x;
        if (ax > this.pic) this.pic = ax;
        const h = this.h[ch];
        h[this.pos] = x;
        for (let p = 0; p < F.length; p++) {
          const f = F[p];
          let acc = 0;
          for (let k = 0; k < f.length; k++) acc += f[k] * h[(this.pos - k + T) % T];
          const a = acc < 0 ? -acc : acc;
          if (a > this.picReal) this.picReal = a;
        }
      }
      this.pos = (this.pos + 1) % T;
      this.n++;
      if (this.n >= this.mida) {
        let pot = 0;
        for (let ch = 0; ch < this.nc; ch++) {
          pot += this.suma[ch] / this.n;
          this.suma[ch] = 0;
        }
        this.pendents.push({ potencia: pot, pic: this.pic, picReal: Math.max(this.pic, this.picReal) });
        this.n = 0;
        this.pic = 0;
        this.picReal = 0;
      }
    }
    if (this.pendents.length) {
      this.port.postMessage({ blocs: this.pendents });
      this.pendents = [];
    }
    return this.actiu;
  }
}
registerProcessor("${"altaveu-mesurador-lufs"}", MesuradorLufs);
`;
