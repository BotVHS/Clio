/**
 * Altaveu v3 (F2, P6) — DEMULTIPLEXOR MP4 mínim (propi, sense dependències) per
 * a la descodificació exacta amb WebCodecs: llegeix el `moov` (per rangs HTTP)
 * i en treu la taula de mostres de la pista de vídeo H.264 (offset, mida,
 * dts/cts, clau) i la configuració del descodificador (avcC → codec
 * `avc1.PPCCLL` + description). Els proxys d'Altaveu són MP4 «faststart» amb
 * GOP de 0,5 s (lib/altaveu/preparacio/ffmpeg.ts), però també es busca el
 * `moov` al final del fitxer.
 * Pur excepte `llegeixRang` (fetch); `analitzaMoov` és testable amb bytes.
 */

export interface MostraVideo {
  offset: number;
  mida: number;
  /** temps de presentació (s), ja amb la llista d'edició aplicada */
  cts: number;
  /** temps de descodificació (s) */
  dts: number;
  durada: number;
  clau: boolean;
}

export interface PistaVideoMp4 {
  codec: string;
  description: Uint8Array;
  amplada: number;
  alcada: number;
  timescale: number;
  /** en ordre de descodificació */
  mostres: MostraVideo[];
  /** índexs de `mostres` ordenats per cts */
  perCts: number[];
}

export class ErrorDemux extends Error {}

interface Caixa {
  tipus: string;
  inici: number;
  /** inici del contingut */
  dades: number;
  fi: number;
}

function caixes(v: DataView, de: number, a: number): Caixa[] {
  const out: Caixa[] = [];
  let p = de;
  while (p + 8 <= a) {
    let mida = v.getUint32(p);
    const tipus = String.fromCharCode(v.getUint8(p + 4), v.getUint8(p + 5), v.getUint8(p + 6), v.getUint8(p + 7));
    let cap = 8;
    if (mida === 1) {
      if (p + 16 > a) break;
      mida = Number(v.getBigUint64(p + 8));
      cap = 16;
    } else if (mida === 0) mida = a - p;
    if (mida < cap) break;
    out.push({ tipus, inici: p, dades: p + cap, fi: Math.min(a, p + mida) });
    p += mida;
  }
  return out;
}

const fill = (v: DataView, c: Caixa, tipus: string, salt = 0) => caixes(v, c.dades + salt, c.fi).find((x) => x.tipus === tipus);

/** Analitza un `moov` complet (bytes de la caixa sencera o del seu contingut) i en retorna la primera pista H.264 */
export function analitzaMoov(bytes: Uint8Array): PistaVideoMp4 {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let moov = caixes(v, 0, bytes.byteLength).find((c) => c.tipus === "moov");
  if (!moov) moov = { tipus: "moov", inici: 0, dades: 0, fi: bytes.byteLength };
  for (const trak of caixes(v, moov.dades, moov.fi).filter((c) => c.tipus === "trak")) {
    const mdia = fill(v, trak, "mdia");
    if (!mdia) continue;
    const hdlr = fill(v, mdia, "hdlr");
    if (!hdlr) continue;
    const handler = String.fromCharCode(v.getUint8(hdlr.dades + 8), v.getUint8(hdlr.dades + 9), v.getUint8(hdlr.dades + 10), v.getUint8(hdlr.dades + 11));
    if (handler !== "vide") continue;
    const mdhd = fill(v, mdia, "mdhd")!;
    const versio = v.getUint8(mdhd.dades);
    const timescale = versio === 1 ? v.getUint32(mdhd.dades + 20) : v.getUint32(mdhd.dades + 12);
    // Llista d'edició (ffmpeg la fa servir per compensar el retard dels fotogrames B)
    let inicial = 0;
    const edts = fill(v, trak, "edts");
    const elst = edts ? fill(v, edts, "elst") : undefined;
    if (elst) {
      const ve = v.getUint8(elst.dades);
      const n = v.getUint32(elst.dades + 4);
      for (let i = 0; i < n; i++) {
        const b = elst.dades + 8 + i * (ve === 1 ? 20 : 12);
        const mediaTime = ve === 1 ? Number(v.getBigInt64(b + 8)) : v.getInt32(b + 4);
        if (mediaTime >= 0) {
          inicial = mediaTime;
          break;
        }
      }
    }
    const minf = fill(v, mdia, "minf")!;
    const stbl = fill(v, minf, "stbl")!;
    const stsd = fill(v, stbl, "stsd")!;
    const entrada = caixes(v, stsd.dades + 8, stsd.fi)[0];
    if (!entrada || (entrada.tipus !== "avc1" && entrada.tipus !== "avc3")) throw new ErrorDemux(`Còdec no admès: ${entrada?.tipus ?? "?"}`);
    const amplada = v.getUint16(entrada.dades + 24);
    const alcada = v.getUint16(entrada.dades + 26);
    const avcC = caixes(v, entrada.dades + 78, entrada.fi).find((c) => c.tipus === "avcC");
    if (!avcC) throw new ErrorDemux("Sense avcC");
    const description = bytes.slice(avcC.dades, avcC.fi);
    const hex = (x: number) => x.toString(16).padStart(2, "0");
    const codec = `avc1.${hex(description[1])}${hex(description[2])}${hex(description[3])}`;

    // Taules
    const stts = fill(v, stbl, "stts")!;
    const ctts = fill(v, stbl, "ctts");
    const stss = fill(v, stbl, "stss");
    const stsz = fill(v, stbl, "stsz")!;
    const stsc = fill(v, stbl, "stsc")!;
    const stco = fill(v, stbl, "stco") ?? fill(v, stbl, "co64");
    if (!stco) throw new ErrorDemux("Sense stco");
    const n = v.getUint32(stsz.dades + 8);
    const midaFixa = v.getUint32(stsz.dades + 4);
    const mides = new Uint32Array(n);
    for (let i = 0; i < n; i++) mides[i] = midaFixa || v.getUint32(stsz.dades + 12 + i * 4);
    const dts = new Float64Array(n);
    const durs = new Float64Array(n);
    {
      const e = v.getUint32(stts.dades + 4);
      let i = 0;
      let t = 0;
      for (let k = 0; k < e && i < n; k++) {
        const compte = v.getUint32(stts.dades + 8 + k * 8);
        const delta = v.getUint32(stts.dades + 12 + k * 8);
        for (let j = 0; j < compte && i < n; j++, i++) {
          dts[i] = t;
          durs[i] = delta;
          t += delta;
        }
      }
    }
    const desp = new Float64Array(n);
    if (ctts) {
      const vc = v.getUint8(ctts.dades);
      const e = v.getUint32(ctts.dades + 4);
      let i = 0;
      for (let k = 0; k < e && i < n; k++) {
        const compte = v.getUint32(ctts.dades + 8 + k * 8);
        const off = vc === 1 ? v.getInt32(ctts.dades + 12 + k * 8) : v.getUint32(ctts.dades + 12 + k * 8);
        for (let j = 0; j < compte && i < n; j++, i++) desp[i] = off;
      }
    }
    const claus = new Uint8Array(n);
    if (stss) {
      const e = v.getUint32(stss.dades + 4);
      for (let k = 0; k < e; k++) {
        const idx = v.getUint32(stss.dades + 8 + k * 4) - 1;
        if (idx >= 0 && idx < n) claus[idx] = 1;
      }
    } else claus.fill(1);
    // Offsets: stsc (mostres per chunk) + stco/co64
    const nChunks = v.getUint32(stco.dades + 4);
    const chunkOff = (k: number) => (stco.tipus === "co64" ? Number(v.getBigUint64(stco.dades + 8 + k * 8)) : v.getUint32(stco.dades + 8 + k * 4));
    const offsets = new Float64Array(n);
    {
      const e = v.getUint32(stsc.dades + 4);
      const entrades: Array<{ primer: number; perChunk: number }> = [];
      for (let k = 0; k < e; k++) entrades.push({ primer: v.getUint32(stsc.dades + 8 + k * 12) - 1, perChunk: v.getUint32(stsc.dades + 12 + k * 12) });
      let i = 0;
      for (let k = 0; k < entrades.length && i < n; k++) {
        const fi = k + 1 < entrades.length ? entrades[k + 1].primer : nChunks;
        for (let ch = entrades[k].primer; ch < fi && i < n; ch++) {
          let off = chunkOff(ch);
          for (let j = 0; j < entrades[k].perChunk && i < n; j++, i++) {
            offsets[i] = off;
            off += mides[i];
          }
        }
      }
    }
    const mostres: MostraVideo[] = new Array(n);
    for (let i = 0; i < n; i++) mostres[i] = { offset: offsets[i], mida: mides[i], dts: dts[i] / timescale, cts: (dts[i] + desp[i] - inicial) / timescale, durada: durs[i] / timescale, clau: claus[i] === 1 };
    const perCts = Array.from({ length: n }, (_, i) => i).sort((a, b) => mostres[a].cts - mostres[b].cts);
    return { codec, description, amplada, alcada, timescale, mostres, perCts };
  }
  throw new ErrorDemux("No hi ha cap pista de vídeo");
}

/** Índex (ordre de descodificació) de la mostra que es veu a l'instant t (la darrera amb cts ≤ t) */
export function mostraA(p: PistaVideoMp4, t: number): number {
  const ps = p.perCts;
  if (!ps.length) return -1;
  const marge = (p.mostres[ps[0]]?.durada ?? 0.033) / 2;
  let lo = 0;
  let hi = ps.length - 1;
  if (t < p.mostres[ps[0]].cts) return ps[0];
  while (lo < hi) {
    const mig = (lo + hi + 1) >> 1;
    if (p.mostres[ps[mig]].cts <= t + marge * 0.999) lo = mig;
    else hi = mig - 1;
  }
  return ps[lo];
}

/** GOP [primer, darrer] (ordre de descodificació) que conté la mostra i */
export function gopDe(p: PistaVideoMp4, i: number): [number, number] {
  let a = i;
  while (a > 0 && !p.mostres[a].clau) a--;
  let b = i + 1;
  while (b < p.mostres.length && !p.mostres[b].clau) b++;
  return [a, b - 1];
}

/** Llegeix un rang de bytes (Range); si el servidor no en fa cas, talla la resposta */
export async function llegeixRang(url: string, de: number, a: number, signal?: AbortSignal): Promise<Uint8Array> {
  const r = await fetch(url, { headers: { Range: `bytes=${de}-${a - 1}` }, credentials: "include", signal });
  if (!r.ok) throw new ErrorDemux(`HTTP ${r.status}`);
  if (r.status === 206) return new Uint8Array(await r.arrayBuffer());
  // 200: llegeix el flux fins a tenir [de, a) i el cancel·la
  const lector = r.body?.getReader();
  if (!lector) return new Uint8Array(await r.arrayBuffer()).slice(de, a);
  const out = new Uint8Array(a - de);
  let pos = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done || !value) break;
    const ini = Math.max(0, de - pos);
    const fi = Math.min(value.length, a - pos);
    if (fi > ini) out.set(value.subarray(ini, fi), pos + ini - de);
    pos += value.length;
    if (pos >= a) {
      void lector.cancel();
      break;
    }
  }
  return out;
}

/** Troba i llegeix el `moov` (al principi o al final del fitxer) */
export async function llegeixMoov(url: string, signal?: AbortSignal): Promise<PistaVideoMp4> {
  const cap = await llegeixRang(url, 0, 65536, signal);
  const v = new DataView(cap.buffer, cap.byteOffset, cap.byteLength);
  let p = 0;
  for (let n = 0; n < 64; n++) {
    let local = p < cap.byteLength - 16 ? p : -1;
    let mida: number;
    let tipus: string;
    if (local >= 0) {
      mida = v.getUint32(local);
      tipus = String.fromCharCode(...Array.from(cap.subarray(local + 4, local + 8)));
      if (mida === 1) mida = Number(v.getBigUint64(local + 8));
    } else {
      const h = await llegeixRang(url, p, p + 16, signal);
      const hv = new DataView(h.buffer, h.byteOffset, h.byteLength);
      if (h.byteLength < 8) break;
      mida = hv.getUint32(0);
      tipus = String.fromCharCode(...Array.from(h.subarray(4, 8)));
      if (mida === 1) mida = Number(hv.getBigUint64(8));
      local = -1;
    }
    if (mida < 8) break;
    if (tipus === "moov") {
      if (mida > 64 * 1024 * 1024) throw new ErrorDemux("moov massa gran");
      const bytes = local >= 0 && local + mida <= cap.byteLength ? cap.subarray(local, local + mida) : await llegeixRang(url, p, p + mida, signal);
      return analitzaMoov(bytes);
    }
    p += mida;
  }
  throw new ErrorDemux("No s'ha trobat el moov");
}
